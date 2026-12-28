import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('feedbacks mostram data e hora abaixo do nome', () => {
  const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');
  const chat = fs.readFileSync(new URL('../public/feedbacks.js', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../public/feedbacks.html', import.meta.url), 'utf8');
  assert.equal(api.includes('createdAt: new Date().toISOString()'), true);
  assert.equal(api.includes('createdAt: old.createdAt'), true);
  assert.equal(api.includes('function cleanCreatedAt(value: unknown)'), true);
  assert.equal(chat.includes('function whenLabel(iso)'), true);
  assert.equal(chat.includes("day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'"), true);
  assert.equal(chat.includes('function headHTML(m)'), true);
  assert.equal(chat.includes('createdAt:new Date().toISOString()'), true);
  assert.equal(page.includes('.mh time{font-size:12.5px;color:#8a85a0'), true);
});
