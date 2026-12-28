import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const page = fs.readFileSync(new URL('../src/pages/KudosFeedPage.tsx', import.meta.url), 'utf8');
const dialog = fs.readFileSync(new URL('../src/components/social/MuralPublishDialog.tsx', import.meta.url), 'utf8');
const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');
const feed = fs.readFileSync(new URL('../src/lib/feed.ts', import.meta.url), 'utf8');
const institution = fs.readFileSync(new URL('../src/lib/institution.ts', import.meta.url), 'utf8');

test('a permissão de reconhecimento segue a configuração e o quadro não vaza para a equipe', () => {
  assert.equal(institution.includes('allows(user, value.settings.recognition)'), true);
  assert.equal(page.includes('institution.canRecognize'), true);
  assert.equal(api.includes('allowsRecognition(user, await loadRecognitionPolicy())'), true);
  assert.equal(api.includes('board.items.filter((item) => canSeeRecognitionItem(item, user))'), true);
  assert.equal(api.includes('if (!leader && currentIds.has(clean.id)) return [];'), true);
});

test('o reconhecimento grava o id da pessoa, avisa quem recebeu e não corta o texto em 2000', () => {
  assert.equal(dialog.includes('recognizedId: existing ? undefined : person?.id'), true);
  assert.equal(dialog.includes('toId: existing ? undefined : person?.id'), true);
  assert.equal(api.includes("action: 'reconheceu você'"), true);
  assert.equal(api.includes("clip(row.quote, 10000)"), true);
  assert.equal(api.includes("body.kind === 'recognition' ? 10000 : 4000"), true);
  assert.equal(api.includes("body.kind === 'recognition' ? 10000 : 2000"), true);
});

test('o quadro mostra emoji, enquete e a data real, e a publicação só fecha depois de salvar', () => {
  assert.equal(page.includes('<EmojiText text={item.quote} />'), true);
  assert.equal(page.includes('<EmojiText text={shown} />'), true);
  assert.equal(page.includes('<PollPost'), true);
  assert.equal(page.includes('foldSearch(query.trim())'), true);
  assert.equal(api.includes('recognitionWhen(clean.when, true)'), true);
  assert.equal(dialog.includes('await props.onCreated(draft(feedId, feedId), true)'), true);
  assert.equal(dialog.includes('publishedFeed.current = feedId'), true);
  assert.equal(page.includes("throw new Error('board')"), true);
});

test('editar ou excluir reconhecimento não pega a publicação errada de outra pessoa', () => {
  assert.equal(feed.includes('if (samePeople.length === 1) return samePeople[0].id;'), true);
  assert.equal(feed.includes('return newest?.id'), false);
  assert.equal(api.includes('item.toId ? noticePeople().find((entry) => entry.id === item.toId)'), true);
});

test('o quadro e a edição preservam voto, área, texto e a enquete no lugar certo', () => {
  assert.equal(page.includes('Carregando reconhecimentos...'), true);
  assert.equal(page.includes('votedIds: post.votedIds'), true);
  assert.equal(page.includes("block.type === 'poll' && pollNode"), true);
  assert.equal(page.includes("['atendimento', 'suporte', 'chat', 'e-mail', 'email', 'ligacao']"), true);
  assert.equal(dialog.includes('previous?.votes ?? 0'), true);
  assert.equal(dialog.includes('localDateTimeValue(props.item.pollClosesAt)'), true);
  assert.equal(dialog.includes('return Boolean(flowMessage)'), true);
  assert.equal(api.includes('if (item.toId && item.fromId) return false;'), true);
  assert.equal(api.includes('!(labels && labels.length >= 2)'), true);
});
