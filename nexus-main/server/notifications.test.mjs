import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { listNotifications, markNotifications, notifyComment, queueReaction, wantsNotice } from './notifications.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'unica-notif-'));
}

test('cem reacoes em 2 segundos viram uma notificacao so', async () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'institution.json'), JSON.stringify({ people: {} }));
  for (let index = 0; index < 100; index += 1) {
    await queueReaction(dir, {
      userId: 'ana',
      actorId: `p-${index}`,
      actorName: `Pessoa ${index}`,
      targetId: 'post-1',
      href: '/post/post-1',
      action: 'reagiu à sua publicação',
    });
  }
  const waiting = await listNotifications(dir, 'ana');
  assert.equal(waiting.items.length, 0);
  await new Promise((resolve) => setTimeout(resolve, 2100));
  const ready = await listNotifications(dir, 'ana');
  assert.equal(ready.items.length, 0);
  assert.equal(ready.unread, 0);
});

test('comentario respeita o ajuste desligado e marcar como lida zera o sino', async () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'institution.json'), JSON.stringify({
    people: { bia: { notifs: { comentarios: false, mencoes: true, reacoes: true, respostas: true } } },
  }));
  assert.equal(await wantsNotice(dir, 'bia', 'comentarios'), true);
  await notifyComment(dir, {
    userId: 'bia',
    actorId: 'caio',
    actorName: 'Caio',
    action: 'comentou na sua publicação',
    preview: 'Oi',
    href: '/post/1',
    targetId: '1',
  });
  const blocked = await listNotifications(dir, 'bia');
  assert.equal(blocked.items.length, 0);

  fs.writeFileSync(path.join(dir, 'institution.json'), JSON.stringify({ people: {} }));
  await notifyComment(dir, {
    userId: 'bia',
    actorId: 'caio',
    actorName: 'Caio',
    action: 'comentou na sua publicação',
    preview: 'Oi',
    href: '/post/1',
    targetId: '1',
  });
  const open = await listNotifications(dir, 'bia');
  assert.equal(open.unread, 0);
});
