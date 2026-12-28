import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { canDeleteAnySuggestion } from './suggestionDelete.mjs';

test('só o Desenvolvedor apaga sugestão de outra pessoa', () => {
  assert.equal(canDeleteAnySuggestion({ id: 'desenvolvedor', email: 'matheuslarrye77@gmail.com' }), true);
  assert.equal(canDeleteAnySuggestion({ id: 'outro', email: 'MatheusLarrye77@Gmail.com' }), true);
  assert.equal(canDeleteAnySuggestion({ id: 'helena', email: 'helena.duarte@unica.local', role: 'Gerente' }), false);
  assert.equal(canDeleteAnySuggestion({ id: 'tm-1', email: 'alexandra.mitchell@company.com', role: 'Líder' }), false);
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  const api = fs.readFileSync(new URL('./apiPlugin.ts', import.meta.url), 'utf8');
  assert.equal(page.includes('canDeleteAnySuggestion(user)'), true);
  assert.equal(page.includes('gestao || item.authorId'), false);
  assert.equal(api.includes('!canDeleteAnySuggestion(user)'), true);
});
