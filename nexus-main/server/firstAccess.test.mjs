import assert from 'node:assert/strict';
import test from 'node:test';
import { passwordOk, personNeedsFirstAccess, validBirthDate } from './firstAccess.mjs';

test('senha do primeiro acesso exige maiúscula, 8 caracteres e número', () => {
  assert.equal(passwordOk('abcdefg1'), false);
  assert.equal(passwordOk('Abcdefgh'), false);
  assert.equal(passwordOk('Abcdefg1'), true);
});

test('data de nascimento precisa existir e já ter passado', () => {
  const now = new Date(2026, 11, 20);
  assert.equal(validBirthDate('2000-06-15', now), '2000-06-15');
  assert.equal(validBirthDate('2026-12-21', now), '');
  assert.equal(validBirthDate('2000-02-31', now), '');
});

test('quem já tem nascimento ou já concluiu o primeiro acesso entra direto', () => {
  assert.equal(personNeedsFirstAccess(undefined), true);
  assert.equal(personNeedsFirstAccess({ birthDate: '2000-06-15' }), false);
  assert.equal(personNeedsFirstAccess({ onboarded: true }), false);
});
