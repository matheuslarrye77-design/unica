import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { performLogin, performSession } from './auth/flow.mjs';
import { createLocalStore } from './auth/localStore.mjs';
import { passwordToken, passwordTokenMatches } from './auth/rememberedAccess.mjs';
import { hashPassword } from './auth/credentials.mjs';
import { handleCelebrations } from './celebrations/api.mjs';
import { commitDocument, readDocument, resetMemoryStore } from './durable.mjs';
import { createFeedStore } from './feedStore.mjs';
import { createGoalsStore } from './goalsStore.mjs';
import { emptyStore } from './goals.mjs';
import os from 'node:os';
import path from 'node:path';

process.env.UNICA_MEMORY_STORE = '1';

const user = {
  id: '1',
  name: 'Matheus Larrie',
  role: 'Colaborador',
  department: 'Comunicação',
  avatar: '',
  email: 'matheus.larrie@unica.local',
};

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-sec-'));
  const file = path.join(dir, 'auth.json');
  const salt = 'test-salt';
  fs.writeFileSync(file, JSON.stringify({
    salt,
    passwordHash: hashPassword('SenhaNova1', salt),
    sessions: {},
    sessionExpiry: {},
    favorites: {},
    colleagues: [],
    passwords: {},
  }));
  return file;
}

function thenable(result) {
  const pending = Promise.resolve(result);
  pending.select = () => pending;
  pending.eq = () => pending;
  pending.maybeSingle = () => pending;
  return pending;
}

function memoryClient(rows = {}) {
  const table = { ...rows };
  return {
    table,
    from() {
      return {
        select() {
          return {
            eq(_column, id) {
              return {
                maybeSingle() {
                  return thenable({ data: table[id] ?? null, error: null });
                },
              };
            },
          };
        },
        insert(row) {
          if (table[row.id]) return thenable({ data: null, error: { code: '23505', message: 'duplicate' } });
          table[row.id] = { payload: row.payload, updated_at: row.updated_at };
          return thenable({ data: [{ id: row.id }], error: null });
        },
        update(row) {
          return {
            eq(_column, id) {
              return {
                eq(_field, version) {
                  return {
                    select() {
                      const current = table[id];
                      if (!current || current.updated_at !== version) return thenable({ data: [], error: null });
                      table[id] = { payload: row.payload, updated_at: row.updated_at };
                      return thenable({ data: [{ id }], error: null });
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

function response() {
  return {
    statusCode: 0,
    body: '',
    setHeader() {},
    end(value) {
      this.body = value;
    },
  };
}

function request(method, url, body) {
  const payload = body == null ? [] : [Buffer.from(JSON.stringify(body))];
  return {
    method,
    url,
    headers: {},
    on(event, listener) {
      if (event === 'data') payload.forEach((chunk) => listener(chunk));
      if (event === 'end') listener();
    },
  };
}

test('senha antiga e token lembrado não autenticam depois da troca', async () => {
  const previous = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_example';
  try {
    const store = createLocalStore(fixture(), [user]);
    const remembered = passwordToken(user.email, 'SenhaAntiga1');
    assert.equal(passwordTokenMatches(remembered, user.email, 'SenhaAntiga1'), true);
    const denied = await performLogin(store, { email: user.email, password: 'SenhaAntiga1' });
    assert.equal(denied.status, 401);
    const login = await performLogin(store, { email: user.email, password: 'SenhaNova1' });
    assert.equal(login.status, 200);
    assert.equal(String(login.cookie).includes('v1.'), false);
    const session = await performSession(store, login.cookie);
    assert.equal(session.status, 200);
    assert.equal(session.body.user.role, 'Colaborador');
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = previous;
  }
});

test('abrir celebrações não grava pessoa nem seed', async () => {
  resetMemoryStore();
  await commitDocument('celebrations', {
    settings: { viewMonths: 2, timezone: 'America/Sao_Paulo' },
    people: {},
    editions: [],
    ornaments: [],
  });
  const before = await readDocument('celebrations');
  const res = response();
  await handleCelebrations(
    request('GET', '/api/celebrations?scope=birthday&personId=ana&name=Ana&month=12&day=26'),
    res,
    '/api/celebrations',
    user,
    '',
    false,
  );
  assert.equal(res.statusCode, 200);
  const payload = JSON.parse(res.body);
  assert.equal(payload.edition.personId, 'ana');
  const put = response();
  await handleCelebrations(
    request('PUT', '/api/celebrations/people', { personId: 'ana', name: 'Ana', month: 12, day: 26 }),
    put,
    '/api/celebrations/people',
    user,
    '',
    false,
  );
  const after = await readDocument('celebrations');
  assert.equal(after.version, before.version);
  assert.deepEqual(after.payload.people, {});
  assert.deepEqual(after.payload.editions, []);
});

test('gravação incompleta do mural é recusada', async () => {
  const post = { id: 'post-real', body: 'permanece', createdAt: '2026-11-07T12:00:00.000Z' };
  const client = memoryClient({ feed: { payload: { posts: [post], reposts: [], deletedIds: [] }, updated_at: 'v1' } });
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client,
  });
  const refused = await mural.mutate(() => ({ store: { posts: [], reposts: [], saved: {}, deletedIds: [], deletedRepostIds: [] } }));
  assert.equal(refused.kind, 'storage');
  assert.equal(client.table.feed.payload.posts[0].id, 'post-real');
});

test('primeira escrita vazia do mural não cria documento', async () => {
  const client = memoryClient();
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client,
  });
  const refused = await mural.mutate((store) => ({ store }));
  assert.equal(refused.kind, 'storage');
  assert.equal(client.table.feed, undefined);
});

test('payload nulo do mural não vira documento vazio', async () => {
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client: memoryClient({ feed: { payload: null, updated_at: 'v1' } }),
  });
  const loaded = await mural.load();
  assert.equal(loaded.kind, 'storage');
  assert.equal(loaded.store, undefined);
});

test('gravação incompleta das metas é recusada', async () => {
  const start = { ...emptyStore(), ledger: { records: [{ id: 'ledger:a:2026-11', userId: 'tm-4', periodKey: '2026-11', values: {} }], ranking: [], applied: [] } };
  const client = memoryClient({ goals: { payload: start, updated_at: 'v1' } });
  const persist = createGoalsStore({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    remote: true,
    client,
  });
  const refused = await persist.mutate(() => ({ store: emptyStore() }));
  assert.equal(refused.kind, 'storage');
  assert.equal(client.table.goals.payload.ledger.records[0].id, 'ledger:a:2026-11');
});

test('arquivo no código prioriza o Storage e não sobrescreve upload existente', () => {
  const durable = fs.readFileSync(new URL('./durable.mjs', import.meta.url), 'utf8');
  const readAt = durable.indexOf('export async function readUploadFile');
  const blobAt = durable.indexOf('if (!blobToken()) return null;', readAt);
  const foundAt = durable.indexOf('if (found) return found;', readAt);
  assert.equal(foundAt > readAt && foundAt < blobAt, true);
  assert.equal(durable.includes('uploadStorageBytes(`uploads/${id}`, bytes, contentType)'), true);
  assert.equal(durable.includes('function mimeRejected(error)'), true);
  const celebrations = fs.readFileSync(new URL('../src/components/celebrations/CelebrationsCenter.tsx', import.meta.url), 'utf8');
  assert.equal(celebrations.includes('registerBirthday'), false);
  const login = fs.readFileSync(new URL('../api/login.ts', import.meta.url), 'utf8');
  assert.equal(login.includes('performLogin'), true);
  assert.equal(login.includes('signedAccountLogin'), false);
  assert.equal(login.includes('remembered && credential'), false);
});
