import type { IncomingMessage, ServerResponse } from 'node:http';
import { dataDir } from '../server/dataDir.mjs';
import { handlePhoto } from '../server/uploads.js';

function photoPath(req: IncomingMessage) {
  const raw = req.url ?? '/';
  const current = raw.startsWith('http') ? new URL(raw) : new URL(raw, 'http://internal');
  const nested = current.searchParams.get('nested');
  const queryId = current.searchParams.get('id') || '';
  if (nested) {
    const path = `/${nested.replace(/^\/+/, '')}`.replace(/\/+$/, '');
    return path.startsWith('/api/') ? path : `/api${path}`;
  }
  const path = current.pathname.replace(/\/+$/, '') || '/';
  if (/^\/api\/photos\/up-[a-f0-9]{16}$/.test(path) || /^\/photos\/up-[a-f0-9]{16}$/.test(path)) {
    return path.startsWith('/api/') ? path : `/api${path}`;
  }
  if (/^up-[a-f0-9]{16}$/.test(queryId)) return `/api/photos/${queryId}`;
  return path.startsWith('/api/') ? path : `/api${path.startsWith('/') ? path : `/${path}`}`;
}

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handlePhoto(req, res, photoPath(req), dataDir());
}
