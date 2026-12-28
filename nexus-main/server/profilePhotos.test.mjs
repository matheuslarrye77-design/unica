import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { liveAvatar } from './profilePhotos.mjs';

test('foto atual do perfil substitui a foto gravada no voto da enquete', () => {
  const photos = { 'tm-1': '/api/uploads/up-aaaaaaaaaaaaaaaa' };
  assert.equal(
    liveAvatar(photos, 'tm-1', '/api/uploads/up-bbbbbbbbbbbbbbbb'),
    '/api/uploads/up-aaaaaaaaaaaaaaaa',
  );
  assert.equal(liveAvatar({}, 'tm-1', '/api/uploads/up-bbbbbbbbbbbbbbbb'), '/api/uploads/up-bbbbbbbbbbbbbbbb');
});

test('enquete lê a foto atual no servidor e na tela', () => {
  const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');
  assert.equal(api.includes('avatar: liveAvatar(photos, userId, stored)'), true);
  assert.equal(api.includes('pollVoters: post.pollShowVoters ? voterRows(post, photos) : undefined'), true);
  assert.equal(api.includes('if (stored) return stored;'), false);
  const poll = fs.readFileSync(new URL('../src/components/social/PollPost.tsx', import.meta.url), 'utf8');
  assert.equal(poll.includes('shownAvatar(person.userId, person.name, person.avatar ?? \'\')'), true);
  const chat = fs.readFileSync(new URL('../public/feedbacks.js', import.meta.url), 'utf8');
  assert.equal(chat.includes('function liveFace'), true);
  assert.equal(chat.includes('liveFace(\'\', name)'), true);
  const calendar = fs.readFileSync(new URL('../src/pages/CalendarPage.tsx', import.meta.url), 'utf8');
  assert.equal(calendar.includes('liveFace(undefined, event.personName, event.avatar)'), true);
  const team = fs.readFileSync(new URL('../src/pages/EmployeeDirectoryPage.tsx', import.meta.url), 'utf8');
  assert.equal(team.includes('shownAvatar(person.id, person.name, person.avatar)'), true);
});
