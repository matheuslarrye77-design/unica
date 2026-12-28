export function pollCloseInPast(value, now = Date.now()) {
  const time = Date.parse(String(value ?? ''));
  return Number.isFinite(time) && time <= now;
}

export function pollCloseChangedToPast(next, previous, now = Date.now()) {
  if (!pollCloseInPast(next, now)) return false;
  const nextTime = Date.parse(String(next ?? ''));
  const previousTime = Date.parse(String(previous ?? ''));
  return !Number.isFinite(previousTime) || Math.floor(nextTime / 60000) !== Math.floor(previousTime / 60000);
}
