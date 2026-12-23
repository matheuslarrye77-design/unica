import assert from 'node:assert/strict';
import test from 'node:test';
import { blobAvailable, noteBlobFailure, noteSupabaseFailure, resetRemoteGate, supabaseAvailable, withTimeout } from './remoteGate.mjs';

test('a hung remote call fails within the timeout', async () => {
  const started = Date.now();
  await assert.rejects(() => withTimeout(new Promise(() => {}), 40), { code: 'timeout' });
  assert.ok(Date.now() - started < 500);
});

test('a supabase timeout pauses further remote reads', () => {
  resetRemoteGate();
  assert.equal(supabaseAvailable(), true);
  noteSupabaseFailure('timeout');
  assert.equal(supabaseAvailable(), false);
  resetRemoteGate();
  assert.equal(supabaseAvailable(), true);
});

test('a blocked blob store pauses further blob reads', () => {
  resetRemoteGate();
  noteBlobFailure('403');
  assert.equal(blobAvailable(), false);
  resetRemoteGate();
  assert.equal(blobAvailable(), true);
});
