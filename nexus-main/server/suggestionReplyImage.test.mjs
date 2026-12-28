import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('a imagem da resposta da sugestão ocupa a largura do cartão', () => {
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  assert.equal(page.includes('min-w-0 flex-1 rounded-[4px_16px_16px_16px]'), true);
  assert.equal(page.includes('className="w-full"><FeedPhoto src={block.url}'), true);
  assert.equal(page.includes('min-w-0 max-w-full rounded-[4px_16px_16px_16px]'), false);
});

test('emojis das respostas de sugestão usam a mesma imagem do restante do app', () => {
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  assert.equal(page.includes("import { EmojiText } from '@/components/Emoji';"), true);
  assert.equal(page.includes('<EmojiText text={shown}'), true);
  assert.equal(page.includes('<EmojiText text={reply.text}'), true);
  assert.equal(page.includes('{shown}</p>'), false);
  assert.equal(page.includes('{reply.text}</p>'), false);
});

test('enter na nova resposta quebra a linha e mantém a barra de digitar', () => {
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  const box = fs.readFileSync(new URL('../src/pages/JournalCommentBox.tsx', import.meta.url), 'utf8');
  assert.equal(page.includes('sendOnEnter'), false);
  assert.equal(box.includes('sendOnEnter'), false);
  assert.equal(box.includes('wantsSend'), false);
  assert.equal(box.includes("scrollIntoView({ block: 'end'"), true);
  assert.equal(box.includes('focusPiece(fresh.id, 0)'), true);
});

test('o envio de vídeo na resposta mostra a barra de enviando', () => {
  const box = fs.readFileSync(new URL('../src/pages/JournalCommentBox.tsx', import.meta.url), 'utf8');
  assert.equal(box.includes('uploadMedia(file, (ratio) => setProgress(ratio))'), true);
  assert.equal(box.includes("progress <= 0 ? 'Preparando...' : `Enviando ${Math.round(progress * 100)}%`"), true);
  assert.equal(box.includes('data-upload-progress'), true);
  assert.equal(box.includes('if (progress === null) return;'), true);
});
