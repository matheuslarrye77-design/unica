import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('o botão de enviar anonimamente fica preso ao próprio rótulo', () => {
  const dialog = fs.readFileSync(new URL('../src/components/FeedbackDialog.tsx', import.meta.url), 'utf8');
  assert.equal(dialog.includes('relative flex w-fit cursor-pointer items-center gap-2'), true);
  assert.equal(dialog.includes('Enviar anonimamente'), true);
  assert.equal(dialog.includes('<label className="flex w-fit cursor-pointer items-center gap-2'), false);
});
