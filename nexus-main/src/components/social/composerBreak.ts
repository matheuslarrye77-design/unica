export function plainBreaks(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/** One newline only moves to the next line. Further newlines are blank lines. */
export function onlyNewlines(text: string) {
  const normalized = plainBreaks(text);
  return normalized.length > 0 && normalized.replace(/\n/g, '').length === 0;
}

export function breakHeight(text: string, last: boolean) {
  const breaks = plainBreaks(text).match(/\n/g)?.length ?? 0;
  const blanks = Math.max(0, breaks - 1);
  return blanks * 22 + (last ? 22 : 14);
}

export function shownBesideMedia(text: string, beforeMedia: boolean, afterMedia = false) {
  const normalized = plainBreaks(text);
  if (onlyNewlines(normalized) && (beforeMedia || afterMedia)) {
    const breaks = normalized.match(/\n/g)?.length ?? 0;
    return '\n'.repeat(Math.max(0, breaks - 1));
  }
  let next = normalized;
  if (afterMedia) next = next.replace(/^\n/, '');
  if (beforeMedia) next = next.replace(/\n$/, '');
  return next;
}

export function fitComposerField(node: HTMLTextAreaElement, _beforeMedia: boolean, max = 160) {
  const start = node.selectionStart;
  const end = node.selectionEnd;
  node.style.height = 'auto';
  const height = Math.min(Math.max(node.scrollHeight, 28), max);
  if (document.activeElement === node && start !== null && end !== null) node.setSelectionRange(start, end);
  node.style.height = `${height}px`;
}

/** The text block already sits on its own line beside the file. */
export function enterBeside(current: string, visible: boolean, side: 'before' | 'after') {
  if (!visible || current === '' || onlyNewlines(current)) {
    if (side === 'before') {
      const text = `${current}\n`;
      return { text, offset: text.length };
    }
    const text = `\n${current}`;
    return { text, offset: 1 };
  }
  if (side === 'before') return { text: current, offset: current.length };
  return { text: current, offset: 0 };
}

export function textRowVisible(text: string, index: number, lastIndex: number) {
  return text.length > 0 || index === lastIndex;
}

export function revealPiece(id: string) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const node = document.querySelector(`[data-piece="${CSS.escape(id)}"]`);
      if (node instanceof HTMLElement) node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
}
