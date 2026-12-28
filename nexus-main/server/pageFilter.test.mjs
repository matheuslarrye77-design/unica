import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const pages = [
  '../src/pages/ResourcesPage.tsx',
  '../src/pages/FeedbacksPage.tsx',
  '../src/pages/CompanyAnnouncementsPage.tsx',
  '../src/pages/EmployeeDirectoryPage.tsx',
];

test('documentos, sugestões, jornal e equipe usam o mesmo filtro', () => {
  const filter = fs.readFileSync(new URL('../src/components/shell/PageFilter.tsx', import.meta.url), 'utf8');
  assert.equal(filter.includes('Filtros'), true);
  assert.equal(filter.includes('rounded-full bg-[#f6f3ff]'), true);
  assert.equal(filter.includes('rounded-[22px] bg-white p-2.5'), true);
  assert.equal(filter.includes('shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]'), true);
  assert.equal(filter.includes('-8px_-8px_22px_#fff'), false);
  for (const file of pages) {
    const page = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.equal(page.includes('PageFilterButton'), true, file);
    assert.equal(page.includes('PageFilterOption'), true, file);
    assert.equal(page.includes('shadow-[14px_14px_30px_#d8d2ee'), false, file);
    assert.equal(page.includes('-8px_-8px_22px_#fff'), false, file);
  }
  const documents = fs.readFileSync(new URL('../src/pages/ResourcesPage.tsx', import.meta.url), 'utf8');
  const suggestions = fs.readFileSync(new URL('../src/pages/FeedbacksPage.tsx', import.meta.url), 'utf8');
  const journal = fs.readFileSync(new URL('../src/pages/CompanyAnnouncementsPage.tsx', import.meta.url), 'utf8');
  const team = fs.readFileSync(new URL('../src/pages/EmployeeDirectoryPage.tsx', import.meta.url), 'utf8');
  assert.equal(documents.includes('ORIGIN_SYSTEMS.map'), true);
  assert.equal(documents.includes('label="Todos"'), true);
  assert.equal(documents.includes('h-7 w-7'), true);
  assert.equal(documents.includes('Limpar filtros'), false);
  assert.equal(journal.includes('Limpar filtros'), false);
  assert.equal(team.includes('Limpar filtros'), false);
  assert.equal(suggestions.includes("{ id: 'todos', label: 'Todos'"), true);
  assert.equal(suggestions.includes("{ id: 'novo', label: 'Novo'"), true);
  assert.equal(suggestions.includes("{ id: 'analise', label: 'Análise'"), true);
  assert.equal(suggestions.includes("{ id: 'respondido', label: 'Respondido'"), true);
  assert.equal(journal.includes("{ id: 'processos', label: 'Processos'"), true);
  assert.equal(journal.includes("{ id: 'urgente', label: 'Urgente'"), true);
  assert.equal(journal.includes("{ id: 'social', label: 'Social'"), true);
  assert.equal(journal.includes("{ id: 'treinamentos', label: 'Treinamentos'"), true);
  assert.equal(team.includes("items: ['Líder', 'Supervisor']"), true);
  assert.equal(team.includes("items: ['Chat', 'E-mail', 'Ligação']"), true);
});

test('a equipe fica lado a lado na ordem supervisor, líder, e-mail, ligação e chat, sem subtítulos', () => {
  const team = fs.readFileSync(new URL('../src/pages/EmployeeDirectoryPage.tsx', import.meta.url), 'utf8');
  assert.equal(team.includes("const GROUP_ORDER: TeamFuncao[] = ['Supervisor', 'Líder', 'E-mail', 'Ligação', 'Chat'];"), true);
  assert.equal(team.includes('GROUP_ORDER.flatMap'), true);
  assert.equal(team.includes('Supervisores'), false);
  assert.equal(team.includes('Líderes'), false);
  assert.equal(team.includes('tracking-[0.08em] text-[#8a85a0] uppercase">{group.funcao'), false);
});
