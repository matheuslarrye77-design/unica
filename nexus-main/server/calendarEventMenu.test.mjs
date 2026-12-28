import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('o card do evento mostra o menu de editar e excluir', () => {
  const calendar = fs.readFileSync(new URL('../src/pages/CalendarPage.tsx', import.meta.url), 'utf8');
  const menu = fs.readFileSync(new URL('../src/components/calendar/EventActionsMenu.tsx', import.meta.url), 'utf8');
  assert.equal(calendar.includes('EventActionsMenu'), true);
  assert.equal(calendar.includes('aria-label="Editar evento"'), false);
  assert.equal(calendar.includes("item.type === 'aniversario') return false"), false);
  assert.equal(calendar.includes("closest('.cal-event-menu')"), true);
  assert.equal(menu.includes('MoreHorizontal'), true);
  assert.equal(menu.includes('Editar'), true);
  assert.equal(menu.includes('Excluir'), true);
  assert.equal(menu.includes('rounded-[22px]'), true);
  assert.equal(menu.includes('hover:bg-[#F8F6FF]'), true);
});
