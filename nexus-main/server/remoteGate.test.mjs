import assert from 'node:assert/strict';
import test from 'node:test';
import { blobAvailable, noteBlobFailure, noteSupabaseFailure, resetRemoteGate, supabaseAvailable, withTimeout } from './remoteGate.mjs';

test('a hung remote call fails within the timeout', async () => {
  const started = Date.now();
  await assert.rejects(() => withTimeout(new Promise(() => {}), 40), { code: 'timeout' });
  assert.ok(Date.now() - started < 500);
});

test('a supabase timeout does not hide later remote reads', () => {
  resetRemoteGate();
  assert.equal(supabaseAvailable(), true);
  noteSupabaseFailure('timeout');
  assert.equal(supabaseAvailable(), true);
  resetRemoteGate();
  assert.equal(supabaseAvailable(), true);
});

test('a blocked blob store does not hide later blob reads', () => {
  resetRemoteGate();
  noteBlobFailure('403');
  assert.equal(blobAvailable(), true);
  resetRemoteGate();
  assert.equal(blobAvailable(), true);
});
