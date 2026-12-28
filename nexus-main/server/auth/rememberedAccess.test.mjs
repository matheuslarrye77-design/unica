import assert from 'node:assert/strict';
import test from 'node:test';
import { accessCookie, keepPersonalPasswordCookie, passwordCookie, passwordCookieMatches, passwordToken, passwordTokenMatches, readAccessCookie } from './rememberedAccess.mjs';
import { fallbackLogin, rememberedPasswordLogin } from './fallbackLogin.mjs';
import { passwordRecordMatches, savePasswordRecord } from '../passwordVault.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function cookieHeader(setCookie) {
  return String(setCookie).split(';')[0];
}

test('o primeiro acesso e a senha ficam no cookie assinado', () => {
  const previous = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_example';
  try {
    const access = accessCookie('1', '2000-06-15');
    const password = passwordCookie('matheus.larrie@unica.local', 'Senha123@');
    assert.equal(readAccessCookie(cookieHeader(access), '1')?.birthDate, '2000-06-15');
    assert.equal(readAccessCookie(cookieHeader(access), '2'), null);
    const named = accessCookie('uuid-9', '2000-06-15', process.env, 'matheus.larrie@unica.local');
    assert.equal(readAccessCookie(cookieHeader(named), '1', process.env, 'matheus.larrie@unica.local')?.birthDate, '2000-06-15');
    assert.equal(passwordCookieMatches(cookieHeader(password), 'matheus.larrie@unica.local', 'Senha123@'), true);
    assert.equal(passwordCookieMatches(cookieHeader(password), 'matheus.larrie@unica.local', 'outra'), false);
    const personal = passwordCookie('matheus.larrie@unica.local', 'MinhaSenha1');
    assert.equal(keepPersonalPasswordCookie(cookieHeader(personal), 'matheus.larrie@unica.local', 'Senha123@', ['Senha123@', '12345']), true);
    assert.equal(keepPersonalPasswordCookie(cookieHeader(personal), 'matheus.larrie@unica.local', 'MinhaSenha1', ['Senha123@', '12345']), false);
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = previous;
  }
});

test('a senha guardada no cookie entra de novo quando o banco esquece', () => {
  const previous = process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_example';
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-remember-'));
    const password = passwordCookie('matheus.larrie@unica.local', 'MinhaSenha1');
    const denied = rememberedPasswordLogin(dir, { email: 'matheus.larrie@unica.local', password: 'MinhaSenha1' }, '');
    assert.equal(denied, null);
    const login = fallbackLogin(dir, { email: 'matheus.larrie@unica.local', password: 'MinhaSenha1' }, cookieHeader(password));
    assert.equal(login.status, 200);
    assert.equal(login.body.user.email, 'matheus.larrie@unica.local');
    const blocked = fallbackLogin(dir, { email: 'matheus.larrie@unica.local', password: 'Senha123@' }, cookieHeader(password));
    assert.equal(blocked, null);
    const token = passwordToken('matheus.larrie@unica.local', 'MinhaSenha1');
    assert.equal(passwordTokenMatches(token, 'matheus.larrie@unica.local', 'MinhaSenha1'), true);
    const tokenLogin = rememberedPasswordLogin(dir, { email: 'matheus.larrie@unica.local', password: 'MinhaSenha1', remember: token }, '');
    assert.equal(tokenLogin.status, 200);
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = previous;
  }
});

test('a senha pessoal fica no registro do e-mail depois de sumir o arquivo local', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unica-vault-'));
  process.env.UNICA_MEMORY_STORE = '1';
  const { resetMemoryStore } = await import('../durable.mjs');
  resetMemoryStore();
  assert.equal(await savePasswordRecord(dir, 'matheus.larrie@unica.local', 'MinhaSenha1'), true);
  fs.writeFileSync(path.join(dir, 'account-passwords.json'), '{}');
  fs.rmSync(path.join(dir, 'account-passwords.json'));
  assert.equal(await passwordRecordMatches(dir, 'matheus', 'MinhaSenha1'), true);
  assert.equal(await passwordRecordMatches(dir, 'matheus.larrie@unica.local', 'Senha123@'), false);
});
