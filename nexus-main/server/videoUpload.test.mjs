import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { resetMemoryStore, saveUploadChunk, readUploadChunk } from './durable.mjs';

process.env.UNICA_MEMORY_STORE = '1';

function mp4(size) {
  const buf = Buffer.alloc(size, 0);
  buf.writeUInt32BE(24, 0);
  buf.write('ftyp', 4);
  buf.write('isom', 8);
  buf.writeUInt32BE(0, 12);
  buf.write('isom', 16);
  buf.write('mp41', 20);
  if (size > 32) {
    buf.writeUInt32BE(size - 24, 24);
    buf.write('mdat', 28);
  }
  return buf;
}

function request(method, url, headers, body) {
  const stream = Readable.from(body ? [body] : []);
  stream.method = method;
  stream.url = url;
  stream.headers = headers;
  return stream;
}

function response() {
  return {
    statusCode: 0,
    headers: {},
    body: Buffer.alloc(0),
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(value) {
      this.body = value == null ? Buffer.alloc(0) : Buffer.from(value);
    },
  };
}

async function call(handleUpload, method, url, headers, body, dir) {
  const res = response();
  await handleUpload(request(method, url, headers, body), res, url, 'user-1', dir);
  const raw = Buffer.isBuffer(res.body) ? res.body : Buffer.from(String(res.body || ''));
  let json = null;
  try {
    json = JSON.parse(raw.toString('utf8'));
  } catch {
    json = null;
  }
  return { status: res.statusCode, json, bytes: raw.length };
}

test('pedaço de vídeo permanece legível depois de gravar', async () => {
  resetMemoryStore();
  const id = 'up-aaaaaaaaaaaaaaaa';
  const chunk = mp4(2048);
  assert.equal(await saveUploadChunk(id, 0, chunk), true);
  const stored = await readUploadChunk(id, 0);
  assert.equal(stored?.length, chunk.length);
  assert.equal(stored?.subarray(4, 8).toString('ascii'), 'ftyp');
});

test('vídeo pequeno e vídeo em pedaços podem ser enviados e lidos', async () => {
  resetMemoryStore();
  const { handleUpload } = await import('./uploads.ts');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-video-'));
  const small = mp4(64 * 1024);
  const direct = await call(handleUpload, 'POST', '/api/uploads', {
    'content-type': 'video/mp4',
    'x-upload-direct': '1',
    'x-upload-name': encodeURIComponent('clip.mp4'),
  }, small, dir);
  assert.equal(direct.status, 201);
  assert.equal(String(direct.json?.url || '').startsWith('/api/uploads/up-'), true);
  const directGet = await call(handleUpload, 'GET', direct.json.url, { range: 'bytes=0-1' }, null, dir);
  assert.equal(directGet.status, 206);
  assert.equal(directGet.bytes, 2);

  const big = mp4(5 * 1024 * 1024);
  const started = await call(handleUpload, 'POST', '/api/uploads', { 'content-type': 'application/json' }, Buffer.from(JSON.stringify({
    name: 'grande.mp4',
    mime: 'video/mp4',
    size: big.length,
  })), dir);
  assert.equal(started.status, 201);
  const chunkSize = started.json.chunkSize;
  let offset = 0;
  let last = null;
  while (offset < big.length) {
    const slice = big.subarray(offset, Math.min(big.length, offset + chunkSize));
    last = await call(handleUpload, 'PUT', `/api/uploads/${started.json.id}`, { 'x-upload-offset': String(offset) }, slice, dir);
    assert.equal(last.status, 200);
    offset += slice.length;
  }
  last = await call(handleUpload, 'POST', `/api/uploads/${started.json.id}`, {}, null, dir);
  assert.equal(last.status, 200);
  assert.equal(String(last?.json?.url || '').startsWith('/api/uploads/up-'), true);
  const chunkGet = await call(handleUpload, 'GET', last.json.url, { range: 'bytes=0-1' }, null, dir);
  assert.equal(chunkGet.status, 206);
  assert.equal(chunkGet.bytes, 2);
  const laterGet = await call(handleUpload, 'GET', last.json.url, { range: 'bytes=1572864-1572865' }, null, dir);
  assert.equal(laterGet.status, 206);
  assert.equal(laterGet.bytes, 2);
});

test('pedaço seguinte continua mesmo com sessão local atrasada', async () => {
  resetMemoryStore();
  const { handleUpload } = await import('./uploads.ts');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-video-stale-'));
  const big = mp4(5 * 1024 * 1024);
  const started = await call(handleUpload, 'POST', '/api/uploads', { 'content-type': 'application/json' }, Buffer.from(JSON.stringify({
    name: 'grande.mp4',
    mime: 'video/mp4',
    size: big.length,
  })), dir);
  assert.equal(started.status, 201);
  const chunkSize = started.json.chunkSize;
  const first = big.subarray(0, chunkSize);
  const firstPut = await call(handleUpload, 'PUT', `/api/uploads/${started.json.id}`, { 'x-upload-offset': '0' }, first, dir);
  assert.equal(firstPut.status, 200);
  const metaFile = path.join(dir, 'uploads', `${started.json.id}.json`);
  const stale = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  stale.received = 0;
  stale.parts = [];
  fs.writeFileSync(metaFile, JSON.stringify(stale));
  const second = big.subarray(chunkSize, Math.min(big.length, chunkSize * 2));
  const secondPut = await call(handleUpload, 'PUT', `/api/uploads/${started.json.id}`, { 'x-upload-offset': String(chunkSize) }, second, dir);
  assert.equal(secondPut.status, 200);
  assert.equal(secondPut.json.received, chunkSize + second.length);
});

test('envio de vídeo usa prazo maior e guarda pedaços no Storage', () => {
  const durable = fs.readFileSync(new URL('./durable.mjs', import.meta.url), 'utf8');
  assert.equal(durable.includes('function mediaTimeoutMs(size)'), true);
  assert.equal(durable.includes('uploads/chunks/${id}/${offset}'), true);
  assert.equal(durable.includes('function uploadStorageBytes(pathname, bytes, preferred)'), true);
  assert.equal(durable.includes('function mimeRejected(error)'), true);
  assert.equal(durable.includes("contentType: 'application/octet-stream'"), false);
  assert.equal(durable.includes('function storageContentType(mime)'), true);
  const feed = fs.readFileSync(new URL('../src/lib/feed.ts', import.meta.url), 'utf8');
  assert.equal(feed.includes('body.conflict'), true);
  assert.equal(durable.includes('upsert: false'), true);
  const uploads = fs.readFileSync(new URL('./uploads.ts', import.meta.url), 'utf8');
  assert.equal(uploads.includes('finishChunkedUpload'), true);
  assert.equal(uploads.includes('assembleUpload'), false);
  assert.equal(durable.includes('export async function saveChunkedUpload'), true);
  assert.equal(durable.includes('export async function readChunkedSlice'), true);
  assert.equal(uploads.includes('send(res, 200, { received: meta.received, ...done })'), false);
  assert.equal(uploads.includes("return 'video/mp4'"), true);
  assert.equal(uploads.includes('if (!meta && (req.method === \'PUT\' || req.method === \'POST\'))'), false);
  assert.equal(uploads.includes('const remote = await loadUploadSession(id);'), true);
  const chat = fs.readFileSync(new URL('../public/feedbacks.js', import.meta.url), 'utf8');
  assert.equal(chat.includes("return xhrSend('POST', `/api/uploads/${opened.id}`, null, demo);"), true);
  assert.equal(chat.includes('if(!done||!done.url) throw new Error(\'file\');'), false);
  assert.equal(chat.includes('async function confirmStored(result)'), true);
  assert.equal(chat.includes('if(body.conflict){'), true);
});
