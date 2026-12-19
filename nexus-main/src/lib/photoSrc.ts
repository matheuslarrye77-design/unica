export function photoSrc(src: string) {
  const match = /^\/api\/uploads\/(up-[a-f0-9]{16})$/.exec(src);
  return match ? `/api/photos/${match[1]}` : src;
}
