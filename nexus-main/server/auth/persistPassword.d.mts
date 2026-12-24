export function persistAccountPassword(
  account: { id?: string; email?: string } | null | undefined,
  password: string,
  dir: string,
): Promise<boolean>;
