export const ghostAccounts = [
  {
    id: 'desenvolvedor',
    name: 'Desenvolvedor',
    role: 'Gerente',
    department: 'Gestão',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Desenvolvedor',
    email: 'matheuslarrye77@gmail.com',
  },
];

export function loginAccounts(accounts = []) {
  const seen = new Set(accounts.map((account) => String(account.email ?? '').toLowerCase()));
  return [
    ...accounts,
    ...ghostAccounts.filter((account) => !seen.has(account.email.toLowerCase())),
  ];
}
