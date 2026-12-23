import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { deleteUploadPieces, loadUploadSession, readUploadChunk, readUploadSlice, saveUploadChunk, saveUploadSession, statUploadFile, writeUploadFile } from './durable.mjs';

const CHUNK = 1536 * 1024;

const LIMITS: Record<string, number> = {
  'image/jpeg': 12 * 1024 * 1024,
  'image/png': 12 * 1024 * 1024,
  'image/webp': 12 * 1024 * 1024,
  'image/gif': 12 * 1024 * 1024,
  'audio/mpeg': 80 * 1024 * 1024,
  'audio/mp4': 80 * 1024 * 1024,
  'audio/m4a': 80 * 1024 * 1024,
  'audio/x-m4a': 80 * 1024 * 1024,
  'audio/wav': 80 * 1024 * 1024,
  'audio/wave': 80 * 1024 * 1024,
  'audio/x-wav': 80 * 1024 * 1024,
  'audio/ogg': 80 * 1024 * 1024,
  'audio/webm': 80 * 1024 * 1024,
  'audio/aac': 80 * 1024 * 1024,
  'video/mp4': 200 * 1024 * 1024,
  'video/webm': 200 * 1024 * 1024,
  'video/quicktime': 200 * 1024 * 1024,
  'video/x-m4v': 200 * 1024 * 1024,
  'video/3gpp': 200 * 1024 * 1024,
  'video/3gpp2': 200 * 1024 * 1024,
  'video/x-matroska': 200 * 1024 * 1024,
  'video/x-msvideo': 200 * 1024 * 1024,
  'video/avi': 200 * 1024 * 1024,
  'video/mpeg': 200 * 1024 * 1024,
  'video/ogg': 200 * 1024 * 1024,
  'video/x-ms-wmv': 200 * 1024 * 1024,
  'video/x-ms-asf': 200 * 1024 * 1024,
  'application/pdf': 40 * 1024 * 1024,
  'text/plain': 8 * 1024 * 1024,
  'application/msword': 40 * 1024 * 1024,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 40 * 1024 * 1024,
  'application/vnd.ms-excel': 40 * 1024 * 1024,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 40 * 1024 * 1024,
  'application/vnd.ms-powerpoint': 40 * 1024 * 1024,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 40 * 1024 * 1024,
};

type Meta = {
  id: string;
  name: string;
  mime: string;
  size: number;
  received: number;
  ownerId: string;
  done: boolean;
  parts?: number[];
};

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function safeId(value: string) {
  return /^up-[a-f0-9]{16}$/.test(value);
}

function readMeta(file: string): Meta | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Meta;
  } catch {
    return null;
  }
}

const ISO_BOX = new Set(['ftyp', 'moov', 'mdat', 'free', 'wide', 'skip', 'uuid', 'styp', 'sidx', 'pdin']);

function looksLikeIso(buf: Buffer) {
  if (buf.length < 8) return false;
  const head = buf.toString('ascii', 4, 8);
  if (ISO_BOX.has(head)) return true;
  const sample = buf.subarray(0, Math.min(buf.length, 256 * 1024)).toString('latin1');
  return sample.includes('ftyp') || sample.includes('moov') || sample.includes('mdat');
}

function imageMimeFromBytes(buf: Buffer) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}

function mimeFromName(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return '';
}

function sniff(buf: Buffer, mime: string) {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (mime === 'image/png') return buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG';
  if (mime === 'image/gif') return buf.toString('ascii', 0, 3) === 'GIF';
  if (mime === 'image/webp') return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  if (mime === 'application/pdf') return buf.toString('ascii', 0, 4) === '%PDF';
  if (mime === 'video/webm' || mime === 'audio/webm' || mime === 'video/x-matroska') return buf[0] === 0x1a && buf[1] === 0x45;
  if (mime === 'video/mp4' || mime === 'video/quicktime' || mime === 'video/x-m4v' || mime === 'video/3gpp' || mime === 'video/3gpp2' || mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') return looksLikeIso(buf);
  if (mime === 'video/x-msvideo' || mime === 'video/avi') return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'AVI ';
  if (mime === 'video/ogg') return buf.toString('ascii', 0, 4) === 'OggS';
  if (mime === 'video/mpeg') return buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01;
  if (mime === 'video/x-ms-wmv' || mime === 'video/x-ms-asf') return buf[0] === 0x30 && buf[1] === 0x26 && buf[2] === 0xb2 && buf[3] === 0x75;
  if (mime === 'audio/mpeg' || mime === 'audio/aac') return (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) || buf[0] === 0xff;
  if (mime === 'audio/wav' || mime === 'audio/wave' || mime === 'audio/x-wav') return buf.toString('ascii', 0, 4) === 'RIFF';
  if (mime === 'audio/ogg') return buf.toString('ascii', 0, 4) === 'OggS';
  if (mime === 'text/plain') return !buf.includes(0);
  if (mime === 'application/msword' || mime === 'application/vnd.ms-excel' || mime === 'application/vnd.ms-powerpoint') return buf[0] === 0xd0 && buf[1] === 0xcf;
  return buf[0] === 0x50 && buf[1] === 0x4b;
}

function readBody(req: IncomingMessage, max: number) {
  const preset = (req as IncomingMessage & { body?: unknown }).body;
  if (Buffer.isBuffer(preset)) {
    if (preset.length > max) return Promise.reject(new Error('size'));
    return Promise.resolve(preset);
  }
  if (typeof preset === 'string') {
    const body = Buffer.from(preset);
    if (body.length > max) return Promise.reject(new Error('size'));
    return Promise.resolve(body);
  }
  if (req.readableEnded) return Promise.resolve(Buffer.alloc(0));
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) {
        reject(new Error('size'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const DIRECT_CAP = 4 * 1024 * 1024;

function normalizeMime(mime: string) {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpg' || clean === 'image/pjpeg' || clean === 'image/x-citrix-jpeg') return 'image/jpeg';
  if (clean === 'image/x-png') return 'image/png';
  return clean;
}

async function finishUpload(meta: Meta, dataFile: string, metaFile: string) {
  const sample = Buffer.alloc(256 * 1024);
  const fd = fs.openSync(dataFile, 'r');
  const read = fs.readSync(fd, sample, 0, sample.length, 0);
  fs.closeSync(fd);
  meta.mime = normalizeMime(meta.mime);
  const detected = imageMimeFromBytes(sample.subarray(0, read));
  if (detected) meta.mime = detected;
  else if (!sniff(sample.subarray(0, read), meta.mime)) {
    fs.rmSync(dataFile, { force: true });
    fs.rmSync(metaFile, { force: true });
    return { error: 'type' as const, bytes: read };
  }
  meta.done = true;
  fs.writeFileSync(metaFile, JSON.stringify(meta));
  const bytes = fs.readFileSync(dataFile);
  const stored = await writeUploadFile(meta.id, bytes, meta.mime, { name: meta.name, ownerId: meta.ownerId });
  const localReady = !process.env.VERCEL && fs.existsSync(dataFile) && fs.statSync(dataFile).size === bytes.length;
  if (!stored && !localReady) {
    console.error('[unica] media write', 'upload');
    return { error: 'storage' as const };
  }
  return { url: `/api/uploads/${meta.id}`, name: meta.name, mime: meta.mime };
}

function sendFinished(res: ServerResponse, done: { url: string; name: string; mime: string } | { error: 'type' | 'storage'; bytes?: number } | null) {
  if (!done || !('url' in done)) {
    send(res, done?.error === 'storage' ? 503 : 400, { error: done?.error || 'type' });
    return false;
  }
  return done;
}

function byteSpan(header: string | undefined, size: number) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size <= 0) return { invalid: true as const };
  const startText = match[1];
  const endText = match[2];
  let start: number;
  let end: number;
  if (startText === '') {
    const tail = Number(endText);
    if (!Number.isFinite(tail) || tail <= 0) return { invalid: true as const };
    start = Math.max(0, size - tail);
    end = size - 1;
  } else {
    start = Number(startText);
    end = endText === '' ? size - 1 : Number(endText);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { invalid: true as const };
    if (end >= size) end = size - 1;
  }
  if (start < 0 || start >= size || end < start) return { invalid: true as const };
  return { start, end };
}

function playableMime(bytes: Buffer, mime: string) {
  const clean = (mime || '').split(';')[0].trim().toLowerCase();
  if (clean.startsWith('image/') || clean.startsWith('video/') || clean.startsWith('audio/') || clean === 'application/pdf' || clean.startsWith('text/') || clean.startsWith('application/vnd.') || clean === 'application/msword') return clean;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (bytes.length >= 6 && bytes.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && looksLikeIso(bytes)) return 'video/mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45) return 'video/webm';
  return clean || 'application/octet-stream';
}

async function sendMedia(req: IncomingMessage, res: ServerResponse, mime: string, name: string, size: number, read: (start: number, end: number) => Buffer | fs.ReadStream | Promise<Buffer | fs.ReadStream | null>) {
  res.setHeader('Content-Type', mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(name)}"`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  const span = byteSpan(typeof req.headers.range === 'string' ? req.headers.range : undefined, size);
  if (span && 'invalid' in span) {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${size}`);
    res.end();
    return;
  }
  const start = span ? span.start : 0;
  const end = span ? span.end : Math.max(0, size - 1);
  const length = size === 0 ? 0 : end - start + 1;
  res.statusCode = span ? 206 : 200;
  if (span) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  res.setHeader('Content-Length', String(length));
  if (length === 0) {
    res.end();
    return;
  }
  const body = await read(start, end);
  if (!body) {
    if (!res.headersSent) {
      res.statusCode = 404;
      res.end();
    }
    return;
  }
  if (Buffer.isBuffer(body)) res.end(body);
  else body.pipe(res);
}

function writeChunk(req: IncomingMessage, file: string, offset: number, max: number) {
  return new Promise<number>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let failed = false;
    const fail = (error: Error) => {
      if (failed) return;
      failed = true;
      req.destroy();
      reject(error);
    };
    req.on('data', (chunk: Buffer) => {
      received += chunk.length;
      if (offset + received > max) {
        fail(new Error('size'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      const body = Buffer.concat(chunks);
      let fd = 0;
      try {
        fd = fs.openSync(file, 'r+');
        fs.writeSync(fd, body, 0, body.length, offset);
        resolve(body.length);
      } catch (error) {
        reject(error instanceof Error ? error : new Error('chunk'));
      } finally {
        if (fd) fs.closeSync(fd);
      }
    });
    req.on('error', fail);
  });
}

export async function handleUpload(req: IncomingMessage, res: ServerResponse, url: string, userId: string, dir: string) {
  const root = path.join(dir, 'uploads');
  fs.mkdirSync(root, { recursive: true });

  if (req.method === 'POST' && url === '/api/uploads' && req.headers['x-upload-direct'] === '1') {
    let mime = normalizeMime(String(req.headers['content-type'] ?? ''));
    let rawName = 'arquivo';
    try {
      rawName = decodeURIComponent(String(req.headers['x-upload-name'] ?? 'arquivo'));
    } catch {
      rawName = 'arquivo';
    }
    const name = rawName.replace(/[^\w.\- ()]/g, '').slice(0, 180);
    if (!name) {
      send(res, 400, { error: 'file' });
      return;
    }
    if (!LIMITS[mime]) mime = mimeFromName(name) || mime;
    let bytes: Buffer;
    try {
      bytes = await readBody(req, DIRECT_CAP);
    } catch {
      send(res, 400, { error: 'file' });
      return;
    }
    mime = imageMimeFromBytes(bytes) || mime;
    const limit = LIMITS[mime];
    if (!limit || !bytes.length || bytes.length > Math.min(limit, DIRECT_CAP) || !sniff(bytes, mime)) {
      send(res, 400, { error: 'file' });
      return;
    }
    const id = `up-${randomBytes(8).toString('hex')}`;
    const meta: Meta = { id, name, mime, size: bytes.length, received: bytes.length, ownerId: userId, done: false };
    const metaFile = path.join(root, `${id}.json`);
    const dataFile = path.join(root, id);
    fs.writeFileSync(metaFile, JSON.stringify(meta));
    fs.writeFileSync(dataFile, bytes);
    const done = sendFinished(res, await finishUpload(meta, dataFile, metaFile));
    if (!done) return;
    send(res, 201, done);
    return;
  }

  if (req.method === 'POST' && url === '/api/uploads') {
    const raw = await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
    const body = JSON.parse(raw || '{}') as { name?: string; mime?: string; size?: number };
    const name = String(body.name ?? 'arquivo').replace(/[^\w.\- ()]/g, '').slice(0, 180);
    const declared = normalizeMime(String(body.mime ?? ''));
    const mime = LIMITS[declared] ? declared : (mimeFromName(name) || declared);
    const size = Number(body.size ?? 0);
    const limit = LIMITS[mime];
    if (!limit || !name || !Number.isFinite(size) || size <= 0 || size > limit) {
      send(res, 400, { error: 'file' });
      return;
    }
    const id = `up-${randomBytes(8).toString('hex')}`;
    const meta: Meta = { id, name, mime, size, received: 0, ownerId: userId, done: false, parts: [] };
    fs.writeFileSync(path.join(root, `${id}.json`), JSON.stringify(meta));
    fs.writeFileSync(path.join(root, id), Buffer.alloc(0));
    if (!await saveUploadSession(id, meta)) {
      send(res, 503, { error: 'storage' });
      return;
    }
    send(res, 201, { id, chunkSize: CHUNK });
    return;
  }

  const part = /^\/api\/uploads\/(up-[a-f0-9]{16})$/.exec(url);
  if (!part || !safeId(part[1])) {
    send(res, 404, { error: 'missing' });
    return;
  }
  const id = part[1];
  const metaFile = path.join(root, `${id}.json`);
  const dataFile = path.join(root, id);
  let meta = readMeta(metaFile);

  if (req.method === 'GET') {
    if (meta?.done && fs.existsSync(dataFile)) {
      const size = fs.statSync(dataFile).size;
      const sample = Buffer.alloc(Math.min(size, 64));
      const fd = fs.openSync(dataFile, 'r');
      fs.readSync(fd, sample, 0, sample.length, 0);
      fs.closeSync(fd);
      await sendMedia(req, res, playableMime(sample, meta.mime), meta.name, size, (start, end) => fs.createReadStream(dataFile, { start, end }));
      return;
    }
    const stored = await statUploadFile(id);
    if (!stored?.size) {
      send(res, 404, { error: 'missing' });
      return;
    }
    await sendMedia(req, res, playableMime(stored.sample, stored.mime), stored.name, stored.size, (start, end) => readUploadSlice(id, start, end));
    return;
  }

  if (!meta && (req.method === 'PUT' || req.method === 'POST')) {
    const remote = await loadUploadSession(id);
    if (remote) {
      meta = remote;
      fs.writeFileSync(metaFile, JSON.stringify(meta));
      if (!fs.existsSync(dataFile)) fs.writeFileSync(dataFile, Buffer.alloc(0));
    }
  }

  if (!meta) {
    send(res, 404, { error: 'missing' });
    return;
  }

  if (meta.ownerId !== userId) {
    send(res, 403, { error: 'forbidden' });
    return;
  }

  if (req.method === 'PUT') {
    const offset = Number(req.headers['x-upload-offset'] ?? 0);
    if (!Number.isFinite(offset) || offset !== meta.received || meta.done) {
      send(res, 409, { error: 'offset', received: meta.received });
      return;
    }
    try {
      const received = await writeChunk(req, dataFile, offset, meta.size);
      const piece = Buffer.alloc(received);
      const fd = fs.openSync(dataFile, 'r');
      fs.readSync(fd, piece, 0, received, offset);
      fs.closeSync(fd);
      if (!await saveUploadChunk(id, offset, piece)) {
        send(res, 503, { error: 'storage' });
        return;
      }
      meta.received += received;
      meta.parts = [...new Set([...(meta.parts ?? []), offset])].sort((left, right) => left - right);
      if (!await saveUploadSession(id, meta)) {
        send(res, 503, { error: 'storage' });
        return;
      }
      fs.writeFileSync(metaFile, JSON.stringify(meta));
      if (meta.received === meta.size) {
        if (process.env.VERCEL) {
          const parts: Buffer[] = [];
          for (const partOffset of meta.parts) {
            const chunk = await readUploadChunk(id, partOffset);
            if (!chunk?.length) {
              send(res, 503, { error: 'storage' });
              return;
            }
            parts.push(chunk);
          }
          const joined = Buffer.concat(parts);
          if (joined.length !== meta.size) {
            send(res, 503, { error: 'storage' });
            return;
          }
          fs.writeFileSync(dataFile, joined);
        }
        const done = sendFinished(res, await finishUpload(meta, dataFile, metaFile));
        if (!done) return;
        await deleteUploadPieces(id, meta.parts ?? []);
        send(res, 200, { received: meta.received, ...done });
        return;
      }
      send(res, 200, { received: meta.received });
    } catch {
      send(res, 400, { error: 'chunk' });
    }
    return;
  }

  if (req.method === 'POST') {
    if (meta.done && meta.received === meta.size) {
      send(res, 200, { url: `/api/uploads/${id}`, name: meta.name, mime: meta.mime });
      return;
    }
    if (meta.received !== meta.size) {
      send(res, 409, { error: 'incomplete', received: meta.received });
      return;
    }
    const done = sendFinished(res, await finishUpload(meta, dataFile, metaFile));
    if (!done) return;
    send(res, 200, done);
    return;
  }

  send(res, 405, { error: 'method' });
}

export async function handlePhoto(req: IncomingMessage, res: ServerResponse, url: string, dir: string) {
  const match = /^\/api\/photos\/(up-[a-f0-9]{16})$/.exec(url);
  if (!match || req.method !== 'GET') {
    send(res, req.method === 'GET' ? 404 : 405, { error: req.method === 'GET' ? 'missing' : 'method' });
    return;
  }
  const id = match[1];
  const root = path.join(dir, 'uploads');
  const metaFile = path.join(root, `${id}.json`);
  const dataFile = path.join(root, id);
  const meta = readMeta(metaFile);
  if (fs.existsSync(dataFile) && fs.statSync(dataFile).size > 0) {
    const size = fs.statSync(dataFile).size;
    const sample = Buffer.alloc(Math.min(size, 64));
    const fd = fs.openSync(dataFile, 'r');
    fs.readSync(fd, sample, 0, sample.length, 0);
    fs.closeSync(fd);
    await sendMedia(req, res, playableMime(sample, meta?.mime || ''), meta?.name || 'foto', size, (start, end) => fs.createReadStream(dataFile, { start, end }));
    return;
  }
  const stored = await statUploadFile(id);
  if (!stored?.size) {
    send(res, 404, { error: 'missing' });
    return;
  }
  await sendMedia(req, res, playableMime(stored.sample, stored.mime), stored.name, stored.size, (start, end) => readUploadSlice(id, start, end));
}
