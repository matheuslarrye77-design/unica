const APPLE_64 = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64';
const APPLE_16 = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64';

function hex(points: number[]) {
  return points.map((point) => point.toString(16).padStart(4, '0')).join('-');
}

export function emojiImageCandidates(emoji: string) {
  const points = [...emoji].map((char) => char.codePointAt(0) ?? 0).filter((point) => point !== 0xfe0e);
  const stripped = points.filter((point) => point !== 0xfe0f);
  const codes = [hex(points), hex(stripped)];
  if (stripped.length === 1 && !points.includes(0xfe0f)) codes.push(hex([stripped[0], 0xfe0f]));
  if (stripped.at(-1) === 0x20e3 && !points.includes(0xfe0f)) codes.push(hex([...stripped.slice(0, -1), 0xfe0f, 0x20e3]));
  const unique = [...new Set(codes.filter(Boolean))];
  return unique.flatMap((code) => [`${APPLE_64}/${code}.png`, `${APPLE_16}/${code}.png`]);
}

export function emojiImage(emoji: string) {
  return emojiImageCandidates(emoji)[0] ?? `${APPLE_64}/2753.png`;
}
