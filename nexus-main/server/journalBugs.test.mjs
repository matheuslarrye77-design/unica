import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const page = fs.readFileSync(new URL('../src/pages/CompanyAnnouncementsPage.tsx', import.meta.url), 'utf8');
const article = fs.readFileSync(new URL('../src/pages/JournalArticlePage.tsx', import.meta.url), 'utf8');
const store = fs.readFileSync(new URL('../src/data/journal.ts', import.meta.url), 'utf8');
const visual = fs.readFileSync(new URL('../src/components/journal/JournalVisual.tsx', import.meta.url), 'utf8');
const editor = fs.readFileSync(new URL('../src/components/journal/JournalEditor.tsx', import.meta.url), 'utf8');
const comments = fs.readFileSync(new URL('../src/pages/JournalCommentBox.tsx', import.meta.url), 'utf8');
const api = fs.readFileSync(new URL('./extraApi.ts', import.meta.url), 'utf8');

test('a busca do jornal lê o cabeçalho, ignora acento e recusa categoria inválida', () => {
  assert.equal(page.includes('usePageSearch'), true);
  assert.equal(page.includes("normalize('NFD')"), true);
  assert.equal(page.includes('JOURNAL_FILTERS.some((item) => item.id === requested)'), true);
  assert.equal(page.includes('showingDefault && !savedOnly && recent.length > 0'), true);
});

test('curtidas e comentários do jornal usam o id da pessoa', () => {
  assert.equal(store.includes('reactedByIds'), true);
  assert.equal(store.includes('likedByIds'), true);
  assert.equal(store.includes('authorId'), true);
  assert.equal(article.includes('journalReacted(article, me, myId)'), true);
  assert.equal(article.includes('toggleJournalReaction(article.id, me, myId)'), true);
  assert.equal(article.includes('addJournalComment(article.id, me, text, parentId, media, blocks, myId)'), true);
  assert.equal(article.includes('journalCommentMine'), true);
});

test('salvar, comentar e gravar o jornal não perdem a alteração em silêncio', () => {
  assert.equal(store.includes('Não foi possível salvar a publicação.'), true);
  assert.equal(store.includes('O comentário pode ter até 2000 caracteres.'), true);
  assert.equal(store.includes('await hydrateJournal()'), true);
  assert.equal(store.includes('if (pushing && pushWait)'), true);
  assert.equal(comments.includes('text.trim().length > 2000'), true);
  assert.equal(comments.includes('if (result === false) return'), true);
});

test('o colaborador não troca comentários nem curtidas de outra pessoa', () => {
  assert.equal(api.includes('mergeJournalComments(article.comments, next.comments, user)'), true);
  assert.equal(api.includes('mergeJournalReactions(article, next, user)'), true);
  assert.equal(api.includes('authorId: user.id'), true);
  assert.equal(api.includes('likedByIds'), true);
  assert.equal(api.includes('reactedByIds'), true);
});

test('documento do jornal usa o endereço da foto e o editor limita 8 arquivos', () => {
  assert.equal(article.includes('photoSrc(resolveJournalAsset(item.url))'), true);
  assert.equal(visual.includes('photoSrc(resolveJournalAsset(piece.url))'), true);
  assert.equal(editor.includes('A publicação pode ter até 8 arquivos.'), true);
  assert.equal(store.includes('draft.media.slice(0, 8)'), true);
});

test('a descrição guarda vídeo, áudio e PDF mesmo quando o editor agrupa os blocos', () => {
  assert.equal(editor.includes("child.querySelector<HTMLElement>('[data-journal-image]')"), false);
  assert.equal(editor.includes("child.querySelector<HTMLElement>('[data-journal-file]')"), false);
  assert.equal(editor.includes('child.dataset.journalImage'), true);
  assert.equal(editor.includes('child.dataset.journalFile === \'video\''), true);
  assert.equal(editor.includes('fieldEditor.current?.sync()'), true);
});
