export function pollCloseIsPast(value: string, now = Date.now()) {
  if (!value.trim()) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time <= now;
}

export function pollCloseBlocked(value: string, original = '', now = Date.now()) {
  return pollCloseIsPast(value, now) && value !== original;
}

export function localDateTimeMin(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function localDateTimeValue(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso.slice(0, 16);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
