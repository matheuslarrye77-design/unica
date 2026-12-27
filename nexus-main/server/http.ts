import './net.mjs';
import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import login from '../api/login.js';
import session from '../api/session.js';
import logout from '../api/logout.js';
import account from '../api/account.js';
import firstAccess from '../api/first-access.js';
import photos from '../api/photos.js';
import catchAll from '../api/[...path].js';

type Handler = (req: IncomingMessage, res: ServerResponse) => unknown;

function requestPath(req: IncomingMessage) {
  const raw = req.url ?? '/';
  const current = raw.startsWith('http') ? new URL(raw) : new URL(raw, 'http://internal');
  return current.pathname.replace(/\/+$/, '') || '/';
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function handlerFor(path: string): Handler | null {
  if (path === '/api/login') return login;
  if (path === '/api/session') return session;
  if (path === '/api/logout') return logout;
  if (path === '/api/account') return account;
  if (path === '/api/first-access') return firstAccess;
  if (path === '/api/photos' || path.startsWith('/api/photos/')) return photos;
  if (path === '/api' || path.startsWith('/api/')) return catchAll;
  return null;
}

async function dispatch(req: IncomingMessage, res: ServerResponse) {
  const path = requestPath(req);
  if (req.method === 'GET' && (path === '/' || path === '/health')) {
    sendJson(res, 200, { ok: true });
    return;
  }
  const handler = handlerFor(path);
  if (!handler) {
    sendJson(res, 404, { error: 'not-found' });
    return;
  }
  await handler(req, res);
}

const server = http.createServer((req, res) => {
  void dispatch(req, res).catch(() => {
    sendJson(res, 500, { error: 'unavailable' });
  });
});

const port = Number(process.env.PORT || 10000);
server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`unica-api listening on ${port}\n`);
});
