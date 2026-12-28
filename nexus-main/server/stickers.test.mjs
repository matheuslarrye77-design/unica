import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { detectImage, saveSticker, stickerMediaUrl } from './stickers.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('only real images become stickers', () => {
  assert.equal(detectImage(png), 'image/png');
  assert.equal(detectImage(Buffer.from('<html></html>')), '');
  assert.equal(stickerMediaUrl('https://evil.example/stk-0123456789abcdef'), '');
  assert.equal(stickerMediaUrl('/api/stickers/stk-0123456789abcdef'), '/api/stickers/stk-0123456789abcdef');
});

test('a saved sticker is refused when supabase is unavailable', async () => {
  const previous = process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-stickers-'));
  try {
    const first = await saveSticker(dir, '1', png);
    assert.equal(first.status, 503);
    assert.equal(fs.existsSync(path.join(dir, 'stickers.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    if (previous === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previous;
  }
});
