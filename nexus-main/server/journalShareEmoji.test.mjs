import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('ao publicar notícia no mural os emojis usam a mesma imagem do restante do app', () => {
  const dialog = fs.readFileSync(new URL('../src/components/social/MuralPublishDialog.tsx', import.meta.url), 'utf8');
  const post = fs.readFileSync(new URL('../src/components/social/AnnouncementPost.tsx', import.meta.url), 'utf8');
  const card = fs.readFileSync(new URL('../src/components/social/JournalNewsCard.tsx', import.meta.url), 'utf8');
  const poll = fs.readFileSync(new URL('../src/components/social/PollPost.tsx', import.meta.url), 'utf8');
  assert.equal(dialog.includes("import { ComposerEmojiText, EmojiText } from '@/components/Emoji';"), true);
  assert.equal(dialog.includes('<ComposerEmojiText text={piece.text}'), true);
  assert.equal(dialog.includes('<EmojiText text={pollQuestion}'), true);
  assert.equal(dialog.includes('text-base leading-7 text-gray-800 outline-none'), false);
  assert.equal(post.includes("import { EmojiText } from '@/components/Emoji';"), true);
  assert.equal(post.includes('<EmojiText text={shown}'), true);
  assert.equal(post.includes('text-[#3C3148]">{shown}</p>'), false);
  assert.equal(card.includes('<EmojiText text={title}'), true);
  assert.equal(card.includes('<EmojiText text={text}'), true);
  assert.equal(poll.includes('<EmojiText text={option.label}'), true);
});

test('a legenda da notícia no mural preserva a quebra de linha entre emojis', () => {
  const post = fs.readFileSync(new URL('../src/components/social/AnnouncementPost.tsx', import.meta.url), 'utf8');
  assert.equal(post.includes('journalPlainText(value.replace'), false);
  assert.equal(post.includes(".replace(/\\r\\n?/g, '\\n')"), true);
  assert.equal(post.includes(".replace(/[^\\S\\n]+/g, ' ')"), true);
});

test('emojis estreitos, bandeiras e tons de pele ficam no mesmo tamanho', () => {
  const emoji = fs.readFileSync(new URL('../src/components/Emoji.tsx', import.meta.url), 'utf8');
  const image = fs.readFileSync(new URL('../src/lib/emojiImage.ts', import.meta.url), 'utf8');
  assert.equal(emoji.includes('\\p{Regional_Indicator}{2}'), true);
  assert.equal(emoji.includes('\\p{Emoji_Modifier}'), true);
  assert.equal(emoji.includes("emojiAdvance('😀', font)"), true);
  assert.equal(emoji.includes('watchComposerCaret'), true);
  const caret = fs.readFileSync(new URL('../src/lib/emojiCaret.ts', import.meta.url), 'utf8');
  assert.equal(caret.includes('syncComposerCaret'), true);
  const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.equal(css.includes('[data-composer-caret]'), true);
  assert.equal(image.includes("padStart(4, '0')"), true);
  assert.equal(image.includes('emojiImageCandidates'), true);
});
