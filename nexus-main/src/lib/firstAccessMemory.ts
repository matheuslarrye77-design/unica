const KEY = 'unica-first-access';

function storageKey(userId: string) {
  return userId ? `${KEY}:${userId}` : '';
}

function emailKey(email: string) {
  const login = email.trim().toLowerCase();
  return login ? `${KEY}:email:${login}` : '';
}

function readKey(key: string) {
  if (!key) return '';
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeKey(key: string, birthDate: string) {
  if (!key) return;
  try {
    localStorage.setItem(key, birthDate || 'done');
  } catch {
    /* o primeiro acesso continua pela sessão se o navegador recusar o armazenamento */
  }
}

export function rememberFirstAccess(userId: string, birthDate: string, email = '') {
  writeKey(storageKey(userId), birthDate);
  writeKey(emailKey(email), birthDate);
}

export function readRememberedFirstAccess(userId: string, email = '') {
  return readKey(storageKey(userId)) || readKey(emailKey(email));
}
