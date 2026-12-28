import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let cached = '';

export function dataDir() {
  if (cached) return cached;
  if (!process.env.VERCEL) {
    cached = path.resolve(process.cwd(), 'data');
    return cached;
  }
  const writable = path.join(os.tmpdir(), 'unica-scratch');
  fs.mkdirSync(writable, { recursive: true });
  cached = writable;
  return cached;
}
