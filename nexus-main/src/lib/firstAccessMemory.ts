const KEY = 'unica-first-access';

function storageKey(userId: string) {
  return userId ? `${KEY}:${userId}` : '';
}

export function rememberFirstAccess(userId: string, birthDate: string) {
  const key = storageKey(userId);
  if (!key) return;
  try {
    localStorage.setItem(key, birthDate || 'done');
  } catch {
    /* o primeiro acesso continua pela sessão se o navegador recusar o armazenamento */
  }
}

export function readRememberedFirstAccess(userId: string) {
  const key = storageKey(userId);
  if (!key) return '';
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}
