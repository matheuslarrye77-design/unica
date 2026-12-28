import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('o menu de excluir fica menor e o card de filtros não tem brilho branco', () => {
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  assert.equal(page.includes('grid h-[26px] w-[26px] place-items-center rounded-full text-[11px] font-semibold'), true);
  assert.equal(page.includes('grid h-8 w-8 place-items-center text-base font-bold'), false);
  assert.equal(page.includes('grid h-11 w-11 place-items-center text-lg font-bold'), false);
  assert.equal(page.includes('PageFilterButton'), true);
  assert.equal(page.includes('PageFilterOption'), true);
  assert.equal(page.includes('shadow-[14px_14px_30px_#d8d2ee'), false);
  assert.equal(page.includes('-8px_-8px_22px_#fff'), false);
});

test('o filtro de sugestões mostra só todos, novo, análise e respondido', () => {
  const page = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  assert.equal(page.includes("{ id: 'todos', label: 'Todos'"), true);
  assert.equal(page.includes("{ id: 'novo', label: 'Novo'"), true);
  assert.equal(page.includes("{ id: 'analise', label: 'Análise'"), true);
  assert.equal(page.includes("{ id: 'respondido', label: 'Respondido'"), true);
  assert.equal(page.includes('Nome do autor'), false);
  assert.equal(page.includes('Todo o período'), false);
  assert.equal(page.includes('Últimos 7 dias'), false);
  assert.equal(page.includes('Últimos 30 dias'), false);
  assert.equal(page.includes('placeholder="Nome do autor"'), false);
  const card = page.slice(page.indexOf('STATUS_FILTERS.map'), page.indexOf('Nenhuma sugestão ainda'));
  assert.equal(card.includes('Limpar filtros'), false);
  assert.equal(card.includes('Colaborador'), false);
  assert.equal(card.includes('Período'), false);
});
