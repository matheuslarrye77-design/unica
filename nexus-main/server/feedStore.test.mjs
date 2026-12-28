import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createFeedStore, emptyFeed, feedDocumentId, normalizeFeed } from './feedStore.mjs';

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
    from() {
      return {
        select() {
          return {
            eq(_column, id) {
              return {
                maybeSingle() {
                  return thenable({ data: table[id] ?? null, error: null });
                },
                eq() {
                  return { select: () => thenable({ data: [], error: null }) };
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
        upsert(row) {
          table[row.id] = { payload: row.payload, updated_at: row.updated_at };
          return thenable({ error: null });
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

test('production keeps the shared mural document', () => {
  assert.equal(feedDocumentId({ VERCEL: '1', VERCEL_ENV: 'production' }), 'feed');
  assert.equal(feedDocumentId({ VERCEL_ENV: 'preview' }), 'feed-preview');
  assert.equal(feedDocumentId({ VERCEL_ENV: 'development' }), 'feed-development');
});

test('a missing mural becomes empty instead of demo posts', () => {
  const store = normalizeFeed(null);
  assert.deepEqual(store.posts, []);
  assert.equal(emptyFeed().posts.length, 0);
});

test('existing mural posts are loaded from supabase', async () => {
  const post = { id: 'post-real', body: 'permanece', createdAt: '2026-11-07T12:00:00.000Z' };
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client: memoryClient({ feed: { payload: { posts: [post], reposts: [] }, updated_at: 'v1' } }),
    migrateBlob: async () => ({ ok: true, payload: null }),
  });
  const loaded = await mural.load();
  assert.equal(loaded.error, undefined);
  assert.deepEqual(loaded.store.posts.map((item) => item.id), ['post-real']);
});

test('a failed read does not write an empty mural', async () => {
  const mural = createFeedStore({
    remote: true,
    dir: 'missing-feed-dir',
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client: {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: null, error: { code: '57014' } };
                  },
                };
              },
            };
          },
        };
      },
    },
  });
  const loaded = await mural.load();
  assert.equal(loaded.kind, 'storage');
  assert.equal(loaded.store, undefined);
});

test('a failed remote read does not fall back to the local mural', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-feed-'));
  const post = { id: 'post-kept', body: 'fica', createdAt: '2026-11-07T12:00:00.000Z' };
  fs.writeFileSync(path.join(dir, 'feed.json'), JSON.stringify({ posts: [post], reposts: [], deletedIds: ['post-gone'] }));
  const mural = createFeedStore({
    remote: true,
    dir,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client: {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: null, error: { code: '57014' } };
                  },
                };
              },
            };
          },
        };
      },
    },
  });
  const loaded = await mural.load();
  assert.equal(loaded.kind, 'storage');
  assert.equal(loaded.store, undefined);
});

test('creating a post only reports success after the write', async () => {
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client: memoryClient(),
    migrateBlob: async () => ({ ok: true, payload: null }),
  });
  const saved = await mural.mutate((store) => ({
    store: { ...store, posts: [{ id: 'post-new', body: 'novo', createdAt: '2026-11-07T13:00:00.000Z' }, ...store.posts] },
  }));
  assert.equal(saved.error, undefined);
  assert.equal(saved.store.posts[0].id, 'post-new');
  const loaded = await mural.load();
  assert.equal(loaded.store.posts[0].id, 'post-new');
});

test('a blob outage does not block an empty mural in supabase', async () => {
  const mural = createFeedStore({
    remote: true,
    dir: 'missing-feed-dir',
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    migrateBlob: async () => ({ ok: false, detail: 'network' }),
    client: memoryClient(),
  });
  const loaded = await mural.load();
  assert.equal(loaded.kind, undefined);
  assert.deepEqual(loaded.store.posts, []);
});

test('demo posts from the local file are not migrated', async () => {
  let written = null;
  const mural = createFeedStore({
    remote: true,
    dir: 'missing-feed-dir',
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    migrateBlob: async () => ({ ok: true, payload: { posts: [{ id: 'post-ana', body: 'seed' }], reposts: [] } }),
    client: {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: written ? { payload: written, updated_at: 'v2' } : null, error: null };
                  },
                };
              },
            };
          },
          async upsert(row) {
            written = row.payload;
            return { error: null };
          },
          async insert(row) {
            written = row.payload;
            return { error: null, select() { return { data: [{ id: row.id }], error: null }; } };
          },
        };
      },
    },
  });
  const loaded = await mural.load();
  assert.equal(loaded.store.posts.some((post) => post.id === 'post-ana'), false);
  assert.equal(loaded.store.posts.some((post) => post.id === 'post-texto'), false);
});

test('posts without comments still accept likes and comments after reload', async () => {
  const client = memoryClient({
    feed: {
      payload: { posts: [{ id: 'post-bare', body: 'sem lista', createdAt: '2026-11-07T12:00:00.000Z' }], reposts: [] },
      updated_at: 'v1',
    },
  });
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client,
    migrateBlob: async () => ({ ok: true, payload: null }),
  });
  const liked = await mural.mutate((store) => {
    const post = store.posts.find((item) => item.id === 'post-bare');
    post.reactions = [{ userId: 'ana', name: 'Ana', kind: 'like' }];
    post.likedBy = ['ana'];
    post.likes = 1;
    post.comments = [...(post.comments ?? []), { id: 'c-1', author: 'Ana', authorId: 'ana', body: 'oi', likes: 0, likedBy: [] }];
    return { store, post };
  });
  assert.equal(liked.error, undefined);
  const loaded = await mural.load();
  const post = loaded.store.posts.find((item) => item.id === 'post-bare');
  assert.equal(post.comments.length, 1);
  assert.equal(post.comments[0].body, 'oi');
  assert.equal(post.reactions.length, 1);
  assert.equal(post.likes, 1);
});

test('gravações seguidas do mural recebem versões diferentes', async () => {
  const client = memoryClient();
  const mural = createFeedStore({
    remote: true,
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.e30', VERCEL: '1', VERCEL_ENV: 'production' },
    client,
    migrateBlob: async () => ({ ok: true, payload: null }),
  });
  const first = await mural.mutate((store) => ({
    store: { ...store, posts: [{ id: 'post-a', body: 'um', createdAt: '2026-11-07T13:00:00.000Z' }] },
  }));
  const second = await mural.mutate((store) => ({
    store: { ...store, posts: [{ id: 'post-a', body: 'um', createdAt: '2026-11-07T13:00:00.000Z' }, { id: 'post-b', body: 'dois', createdAt: '2026-11-07T13:01:00.000Z' }] },
  }));
  assert.equal(first.error, undefined);
  assert.equal(second.error, undefined);
  const loaded = await mural.load();
  assert.equal(loaded.store.posts.length, 2);
  assert.notEqual(loaded.version, '');
});
