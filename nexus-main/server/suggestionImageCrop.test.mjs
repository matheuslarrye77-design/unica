import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('anexar imagem na nova sugestão abre o editor de foto', () => {
  const dialog = fs.readFileSync(new URL('../src/components/FeedbackDialog.tsx', import.meta.url), 'utf8');
  assert.equal(dialog.includes("from '@/components/journal/ImageCrop'"), true);
  assert.equal(dialog.includes('<ImageCrop'), true);
  assert.equal(dialog.includes('setCrops((current) => [...current, ...stills])'), true);
  assert.equal(dialog.includes('void addImages(files)'), false);
});
