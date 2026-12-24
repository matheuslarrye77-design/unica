const KEY = 'unica-pass';

function storageKey(email: string) {
  const login = email.trim().toLowerCase();
  if (login === 'matheus') return `${KEY}:matheus.larrie@unica.local`;
  if (login === 'desenvolvedor') return `${KEY}:matheuslarrye77@gmail.com`;
  return login ? `${KEY}:${login}` : '';
}

export function rememberPasswordToken(email: string, token: string) {
  const key = storageKey(email);
  if (!key || !token) return;
  try {
    localStorage.setItem(key, token);
  } catch {
    /* o login continua pelo cookie se o navegador recusar o armazenamento */
  }
}

export function readPasswordToken(email: string) {
  const key = storageKey(email);
  if (!key) return '';
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}
