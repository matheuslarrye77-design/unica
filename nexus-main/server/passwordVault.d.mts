export function readPasswordRecords(dir: string): Promise<Record<string, { salt: string; hash: string }>>;
export function readPasswordRecord(dir: string, email: string): Promise<{ salt: string; hash: string } | null>;
export function hasPasswordRecord(dir: string, email: string): Promise<boolean>;
export function passwordRecordMatches(dir: string, email: string, password: string): Promise<boolean>;
export function savePasswordRecord(dir: string, email: string, password: string): Promise<boolean>;
