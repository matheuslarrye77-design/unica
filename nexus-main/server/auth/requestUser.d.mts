import type { IncomingMessage } from 'node:http';
import type { PublicUser } from './flow.mjs';

export function resolveRequestUser(
  req: IncomingMessage,
  file: string,
  accounts: PublicUser[],
): Promise<PublicUser | null>;
