import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('a aba sugestões corrige status antigo, busca, vídeo e rascunho', () => {
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  const dialog = fs.readFileSync(new URL('../src/components/FeedbackDialog.tsx', import.meta.url), 'utf8');
  const api = fs.readFileSync(new URL('./apiPlugin.ts', import.meta.url), 'utf8');
  const institution = fs.readFileSync(new URL('../src/lib/institution.ts', import.meta.url), 'utf8');

  assert.equal(page.includes('function shownStatus'), true);
  assert.equal(page.includes("status === 'resolvido' || status === 'respondido'"), true);
  assert.equal(page.includes('STATUS[item.status]'), false);
  assert.equal(page.includes('blockText(reply.blocks)'), true);
  assert.equal(page.includes('blockText(item.blocks)'), true);
  assert.equal(page.includes('item.title || item.message'), false);
  assert.equal(page.includes('<FrameVideo'), true);
  assert.equal(page.includes('src={block.url} controls'), false);
  assert.equal(page.includes('src={file.url} controls'), false);
  assert.equal(page.includes('savingStatus === item.id'), true);

  assert.equal(dialog.includes("useState<FeedbackItem['type']>('sugestao')"), true);
  assert.equal(dialog.includes('reset();'), true);
  assert.equal(dialog.includes('<EmojiText text={title.trim()}'), true);
  assert.equal(dialog.includes('MESSAGE_LIMIT - others'), true);

  assert.equal(api.includes("if (item.authorId !== user.id) item.status = 'respondido';"), true);
  assert.equal(api.includes("if (!user || access !== 'gestao') return send(res, 403, { error: 'forbidden' });"), true);
  assert.equal(institution.includes('rememberFeedback(data.feedback);'), false);
  assert.equal(institution.includes('`${FEEDBACK_CACHE}:${actor().id || \'anon\'}`'), true);
  assert.equal(page.includes("item.message === 'Imagem'"), true);
  assert.equal(page.includes('TYPE_LABEL[item.type]'), true);
  assert.equal(api.includes("error: 'length'"), true);
  assert.equal(dialog.includes('pasteFieldText(event, room)'), true);
});
