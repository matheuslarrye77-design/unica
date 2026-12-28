import assert from 'node:assert/strict';
import test from 'node:test';
import { commitDocument, readDocument, refusesIncompleteOverwrite, resetMemoryStore } from './durable.mjs';
import { isLeader } from './auth/permissions.mjs';

process.env.UNICA_MEMORY_STORE = '1';

test('gravação confirmada permanece depois de uma nova leitura', async () => {
  resetMemoryStore();
  const saved = await commitDocument('library', {
    documents: [{ id: 'doc-1', title: 'Manual' }],
    deletedIds: [],
    initialized: true,
  });
  assert.equal(saved, true);
  const loaded = await readDocument('library');
  assert.equal(loaded.ok, true);
  assert.equal(loaded.payload.documents[0].id, 'doc-1');
});

test('lista vazia não apaga documento existente', async () => {
  resetMemoryStore();
  assert.equal(await commitDocument('recognition', {
    items: [{ id: 'r-1', quote: 'ok' }],
    deletedIds: [],
    initialized: true,
  }), true);
  assert.equal(await commitDocument('recognition', {
    items: [],
    deletedIds: [],
    initialized: true,
  }), false);
  const loaded = await readDocument('recognition');
  assert.equal(loaded.payload.items.length, 1);
});

test('exclusão explícita pode remover o item', async () => {
  resetMemoryStore();
  await commitDocument('activities', {
    activities: [{ id: 'a-1', title: 'Uma' }],
    deletedIds: [],
    initialized: true,
  });
  assert.equal(await commitDocument('activities', {
    activities: [],
    deletedIds: ['a-1'],
    initialized: true,
  }), true);
  const loaded = await readDocument('activities');
  assert.equal(loaded.payload.activities.length, 0);
});

test('gravação incompleta é recusada', () => {
  assert.equal(refusesIncompleteOverwrite(
    { articles: [{ id: 'j-1' }, { id: 'j-2' }], deletedIds: [] },
    { articles: [{ id: 'j-1' }], deletedIds: [] },
  ), true);
});

test('permissão de liderança depende do cargo', () => {
  assert.equal(isLeader({ role: 'Colaborador', department: 'Comunicação' }), false);
  assert.equal(isLeader({ role: 'Líder', department: 'Chat' }), true);
});

test('falha de comunicação não confirma gravação', async () => {
  resetMemoryStore();
  process.env.UNICA_STORE_FAIL = '1';
  try {
    assert.equal(await commitDocument('library', {
      documents: [{ id: 'doc-fail', title: 'Falha' }],
      deletedIds: [],
      initialized: true,
    }), false);
    const loaded = await readDocument('library');
    assert.equal(loaded.ok, false);
  } finally {
    delete process.env.UNICA_STORE_FAIL;
  }
});

test('gravação simultânea com versão antiga é recusada', async () => {
  const { commitDocumentAtVersion } = await import('./durable.mjs');
  resetMemoryStore();
  assert.equal(await commitDocument('events', {
    events: [{ id: 'e-1', title: 'Reunião' }],
    deletedIds: [],
    initialized: true,
  }), true);
  const first = await readDocument('events');
  assert.equal(await commitDocument('events', {
    events: [{ id: 'e-1', title: 'Reunião' }, { id: 'e-2', title: 'Nova' }],
    deletedIds: [],
    initialized: true,
  }), true);
  const current = await readDocument('events');
  assert.equal(current.payload.events.length, 2);
  assert.notEqual(first.version, current.version);
  assert.equal(await commitDocumentAtVersion('events', {
    events: [{ id: 'e-1', title: 'Reunião antiga' }],
    deletedIds: [],
    initialized: true,
  }, first.version), false);
  const kept = await readDocument('events');
  assert.equal(kept.payload.events.length, 2);
});

test('duas gravações seguidas recebem versões diferentes', async () => {
  resetMemoryStore();
  assert.equal(await commitDocument('journal', {
    articles: [{ id: 'j-1', title: 'Um' }],
    deletedIds: [],
    initialized: true,
  }), true);
  const first = await readDocument('journal');
  assert.equal(await commitDocument('journal', {
    articles: [{ id: 'j-1', title: 'Dois' }],
    deletedIds: [],
    initialized: true,
  }), true);
  const second = await readDocument('journal');
  assert.notEqual(first.version, second.version);
  assert.equal(second.payload.articles[0].title, 'Dois');
});

test('leitura depois de nova sessão de memória isolada não inventa dados', async () => {
  resetMemoryStore();
  const loaded = await readDocument('library');
  assert.equal(loaded.ok, true);
  assert.equal(loaded.payload, null);
});

test('arquivo de anexo só é confirmado depois da gravação remota', async () => {
  const { writeUploadFile, readUploadFile } = await import('./durable.mjs');
  resetMemoryStore();
  assert.equal(await writeUploadFile('up-aaaaaaaaaaaaaaaa', Buffer.from('arquivo-teste'), 'text/plain', { name: 'nota.txt', ownerId: '1' }), true);
  const stored = await readUploadFile('up-aaaaaaaaaaaaaaaa');
  assert.equal(stored?.bytes?.toString('utf8'), 'arquivo-teste');
  process.env.UNICA_STORE_FAIL = '1';
  try {
    assert.equal(await writeUploadFile('up-bbbbbbbbbbbbbbbb', Buffer.from('falha'), 'text/plain', { name: 'falha.txt', ownerId: '1' }), false);
  } finally {
    delete process.env.UNICA_STORE_FAIL;
  }
});
