export function nextRate(rate: number) {
  if (rate === 1) return 1.5;
  if (rate === 1.5) return 2;
  return 1;
}

export function rateLabel(rate: number) {
  return rate === 1 ? '1x' : `${rate}x`;
}
