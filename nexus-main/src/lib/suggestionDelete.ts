const DEVELOPER_EMAIL = 'matheuslarrye77@gmail.com';
const DEVELOPER_ID = 'desenvolvedor';

export function canDeleteAnySuggestion(user: { id?: string; email?: string } | null | undefined) {
  const email = String(user?.email ?? '').trim().toLowerCase();
  const id = String(user?.id ?? '').trim().toLowerCase();
  return email === DEVELOPER_EMAIL || id === DEVELOPER_ID;
}
