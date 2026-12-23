import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeActivities, mergeEvents, mergeFeed, mergeLibrary, mergeRecognition, mergeRoster, preferDurablePayload } from './durable.mjs';

const seed = { id: 'post-ana', body: 'ana', likes: 56, comments: [], reactions: [], createdAt: '2026-10-09T00:30:16.917Z' };
const userPost = { id: 'post-user', body: 'meu post', likes: 0, comments: [], reactions: [], createdAt: '2026-10-18T01:00:00.000Z', updatedAt: '2026-10-18T01:00:00.000Z' };

test('an update keeps posts that already exist', () => {
  const kept = mergeFeed({ posts: [seed], reposts: [], saved: {} }, { posts: [userPost, seed], reposts: [], saved: {} });
  assert.deepEqual(kept.posts.map((post) => post.id), ['post-user', 'post-ana']);
});

test('a new post stays in front of the saved mural', () => {
  const added = mergeFeed({ posts: [{ id: 'post-new', body: 'novo', createdAt: '2026-10-18T02:00:00.000Z' }, seed], reposts: [], saved: {} }, { posts: [seed], reposts: [], saved: {} });
  assert.deepEqual(added.posts.map((post) => post.id), ['post-new', 'post-ana']);
});

test('a deleted post stays deleted after the merge', () => {
  const removed = mergeFeed(
    { posts: [seed], reposts: [], saved: {}, deletedIds: ['post-user'] },
    { posts: [userPost, seed], reposts: [], saved: {}, deletedIds: [] },
  );
  assert.deepEqual(removed.posts.map((post) => post.id), ['post-ana']);
  assert.deepEqual(removed.deletedIds, ['post-user']);
});

test('a saved reaction wins over the original copy', () => {
  const loved = { ...seed, reactions: [{ userId: 'helena', kind: 'love' }], updatedAt: '2026-10-18T03:00:00.000Z' };
  const preferred = mergeFeed({ posts: [seed], reposts: [], saved: {} }, { posts: [loved], reposts: [], saved: {} });
  assert.equal(preferred.posts[0].reactions.length, 1);
});

test('likes and comments stay after a later copy without them', () => {
  const engaged = {
    ...seed,
    comments: [{ id: 'c1', body: 'ok', likes: 1 }],
    reactions: [{ userId: 'matheus', kind: 'like' }],
    likes: 1,
    updatedAt: '2026-10-18T03:00:00.000Z',
  };
  const later = { ...seed, body: 'ana editada', updatedAt: '2026-10-18T04:00:00.000Z', comments: [], reactions: [] };
  const kept = mergeFeed({ posts: [later], reposts: [], saved: {} }, { posts: [engaged], reposts: [], saved: {} });
  assert.equal(kept.posts[0].comments.length, 1);
  assert.equal(kept.posts[0].reactions.length, 1);
});

test('the saved document wins over an older backup copy', () => {
  const saved = { articles: [{ id: 'nova' }], deletedIds: ['antiga'], updatedAt: '2026-12-22T10:00:00.000Z' };
  const backup = { articles: [{ id: 'antiga' }], deletedIds: [], updatedAt: '2026-12-01T10:00:00.000Z' };
  assert.equal(preferDurablePayload(saved, backup), saved);
  assert.equal(preferDurablePayload(null, backup), backup);
});

test('poll votes stay when a later copy omits them', () => {
  const voted = {
    ...seed,
    poll: [{ id: 'opt-1', label: 'Sim', votes: 1 }],
    votes: { matheus: 'opt-1' },
    updatedAt: '2026-10-18T03:00:00.000Z',
  };
  const later = { ...seed, body: 'ana editada', updatedAt: '2026-10-18T04:00:00.000Z' };
  const kept = mergeFeed({ posts: [later], reposts: [], saved: {} }, { posts: [voted], reposts: [], saved: {} });
  assert.equal(kept.posts[0].votes.matheus, 'opt-1');
  assert.equal(kept.posts[0].poll[0].votes, 1);
});

test('deleted library documents stay deleted and new ones remain', () => {
  const kept = mergeLibrary(
    { documents: [{ id: 'novo', title: 'Novo' }], deletedIds: ['doc-pontividade'], initialized: true },
    { documents: [{ id: 'doc-pontividade', title: 'Antigo' }, { id: 'novo', title: 'Novo' }], deletedIds: [], initialized: true },
  );
  assert.deepEqual(kept.documents.map((item) => item.id), ['novo']);
  assert.deepEqual(kept.deletedIds, ['doc-pontividade']);
});

test('deleted calendar events stay deleted and new ones remain', () => {
  const kept = mergeEvents(
    { events: [{ id: 'evt-novo', title: 'Novo' }], deletedIds: ['1'] },
    { events: [{ id: '1', title: 'Reunião geral' }, { id: 'evt-novo', title: 'Novo' }], deletedIds: [] },
  );
  assert.deepEqual(kept.events.map((item) => item.id), ['evt-novo']);
});

test('deleted activities stay deleted and new ones remain', () => {
  const kept = mergeActivities(
    { activities: [{ id: 'act-nova', title: 'Nova', updatedAt: '2026-12-22T10:00:00.000Z' }], deletedIds: ['act-estudo'], initialized: true },
    { activities: [{ id: 'act-estudo', title: 'Estudar' }], deletedIds: [], initialized: true },
  );
  assert.deepEqual(kept.activities.map((item) => item.id), ['act-nova']);
});

test('a new recognition stays when the other copy is older', () => {
  const kept = mergeRecognition(
    { items: [{ id: 'post-novo', quote: 'Parabéns' }], deletedIds: [], initialized: true },
    { items: [{ id: 'r1', quote: 'Antigo' }], deletedIds: [], initialized: true },
  );
  assert.deepEqual(kept.items.map((item) => item.id).sort(), ['post-novo', 'r1']);
});

test('a deleted recognition stays deleted after the merge', () => {
  const kept = mergeRecognition(
    { items: [{ id: 'r1', quote: 'Antigo' }], deletedIds: ['post-novo'], initialized: true },
    { items: [{ id: 'post-novo', quote: 'Parabéns' }, { id: 'r1', quote: 'Antigo' }], deletedIds: [], initialized: true },
  );
  assert.deepEqual(kept.items.map((item) => item.id), ['r1']);
  assert.deepEqual(kept.deletedIds, ['post-novo']);
});

test('hidden test users stay hidden when one copy of the roster forgets them', () => {
  const kept = mergeRoster(
    { colleagues: [], patches: {}, hidden: ['tm-1', 'col-teste'], updatedAt: '2026-12-22T10:00:00.000Z' },
    { colleagues: [{ id: 'col-teste', name: 'Bot' }], patches: {}, hidden: [], updatedAt: '2026-12-20T10:00:00.000Z' },
  );
  assert.deepEqual(kept.hidden, ['tm-1', 'col-teste']);
  assert.deepEqual(kept.colleagues, []);
});
