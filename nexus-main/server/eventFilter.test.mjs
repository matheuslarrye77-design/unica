import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('o filtro de participantes abre para cima sem soltar o formulário', () => {
  const dialog = fs.readFileSync(new URL('../src/components/calendar/EventDialog.tsx', import.meta.url), 'utf8');
  assert.equal(dialog.includes('data-event-filter'), true);
  assert.equal(dialog.includes('bottom: filterBox.bottom'), true);
  assert.equal(dialog.includes('createPortal'), true);
  assert.equal(dialog.includes('pointer-events-auto'), true);
  assert.equal(dialog.includes("closest('[data-event-filter]')"), true);
  assert.equal(dialog.includes('mt-2 flex flex-col gap-[7px]'), false);
  assert.equal(dialog.includes('peopleOpen || filterOpen || birthdayOpen'), false);
});
