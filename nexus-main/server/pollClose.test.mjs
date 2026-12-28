import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pollCloseChangedToPast, pollCloseInPast } from './pollClose.mjs';

test('enquete nova recusa encerramento no passado', () => {
  const now = Date.parse('2026-12-26T20:00:00.000Z');
  assert.equal(pollCloseInPast('2026-12-26T19:59:00.000Z', now), true);
  assert.equal(pollCloseInPast('2026-12-26T20:00:00.000Z', now), true);
  assert.equal(pollCloseInPast('2026-12-26T20:01:00.000Z', now), false);
  assert.equal(pollCloseInPast('', now), false);
});

test('edição mantém encerramento antigo e recusa nova data no passado', () => {
  const now = Date.parse('2026-12-26T20:00:00.000Z');
  assert.equal(pollCloseChangedToPast('2026-12-25T20:00:00.000Z', '2026-12-25T20:00:12.345Z', now), false);
  assert.equal(pollCloseChangedToPast('2026-12-26T19:00:00.000Z', '2026-12-25T20:00:00.000Z', now), true);
  assert.equal(pollCloseChangedToPast('2026-12-27T20:00:00.000Z', '2026-12-25T20:00:00.000Z', now), false);
});

test('criação e tela da enquete recusam data passada', () => {
  const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');
  assert.equal(api.includes("pollCloseInPast(body.pollClosesAt)"), true);
  assert.equal(api.includes('pollCloseChangedToPast(closes, post.pollClosesAt)'), true);
  const dialog = fs.readFileSync(new URL('../src/components/social/PollDraftDialog.tsx', import.meta.url), 'utf8');
  assert.equal(dialog.includes('pollCloseBlocked'), true);
  assert.equal(dialog.includes('A data de encerramento precisa ser no futuro.'), true);
  const chat = fs.readFileSync(new URL('../public/feedbacks.js', import.meta.url), 'utf8');
  assert.equal(chat.includes('A data de encerramento precisa ser no futuro'), true);
  assert.equal(chat.includes('pollClosePast'), true);
  assert.equal(api.includes('chatPollCloseBlocked'), true);
});
