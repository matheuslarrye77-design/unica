/** One newline only moves to the next line. Further newlines are blank lines. */
export function onlyNewlines(text: string) {
  return text.length > 0 && text.replace(/\n/g, '').length === 0;
}

export function breakHeight(text: string, last: boolean) {
  const breaks = text.match(/\n/g)?.length ?? 0;
  const blanks = Math.max(0, breaks - 1);
  return blanks * 22 + (last ? 22 : 14);
}

export function shownBesideMedia(text: string, beforeMedia: boolean) {
  return beforeMedia ? text.replace(/\n$/, '') : text;
}

export function fitComposerField(node: HTMLTextAreaElement, beforeMedia: boolean, max = 160) {
  const value = node.value;
  const start = node.selectionStart;
  const end = node.selectionEnd;
  const visual = shownBesideMedia(value, beforeMedia);
  if (visual !== value) node.value = visual;
  node.style.height = 'auto';
  const height = Math.min(Math.max(node.scrollHeight, 28), max);
  if (node.value !== value) node.value = value;
  if (document.activeElement === node && start !== null && end !== null) node.setSelectionRange(start, end);
  node.style.height = `${height}px`;
}

export function revealPiece(id: string) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const node = document.querySelector(`[data-piece="${CSS.escape(id)}"]`);
      if (node instanceof HTMLElement) node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
}
