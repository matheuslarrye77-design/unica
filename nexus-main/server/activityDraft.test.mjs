import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('o texto da atividade permanece enquanto o quadro atualiza', () => {
  const dialog = fs.readFileSync(new URL('../src/components/missions/ActivityDialog.tsx', import.meta.url), 'utf8');
  const board = fs.readFileSync(new URL('../src/components/missions/ActivityBoard.tsx', import.meta.url), 'utf8');
  const mural = fs.readFileSync(new URL('../src/components/social/MuralTop.tsx', import.meta.url), 'utf8');
  assert.equal(dialog.includes('}, [open, activityId, mode, leadership, canMission]);'), true);
  assert.equal(dialog.includes('}, [open, activity, categories, mode, leadership, canMission]);'), false);
  assert.equal(board.includes("window.addEventListener('unica-activities', sync);"), true);
  assert.equal(board.includes("window.addEventListener('unica-activities', refresh);"), false);
  assert.equal(mural.includes("window.addEventListener('unica-activities', sync);"), true);
  assert.equal(mural.includes("window.addEventListener('unica-activities', refresh);"), false);
});
