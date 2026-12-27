const GRAPHEMES = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter('pt', { granularity: 'grapheme' })
  : null;

export function snapCaret(text: string, offset: number) {
  const at = Math.max(0, Math.min(offset, text.length));
  if (at === 0 || at === text.length) return at;
  if (!GRAPHEMES) {
    const before = text.charCodeAt(at - 1);
    const after = text.charCodeAt(at);
    if (before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff) return at + 1;
    return at;
  }
  let index = 0;
  for (const part of GRAPHEMES.segment(text)) {
    const next = index + part.segment.length;
    if (at > index && at < next) return at - index <= next - at ? index : next;
    index = next;
  }
  return at;
}

export function snapFieldCaret(field: HTMLTextAreaElement) {
  const start = snapCaret(field.value, field.selectionStart);
  const end = snapCaret(field.value, field.selectionEnd);
  if (start === field.selectionStart && end === field.selectionEnd) return start;
  field.setSelectionRange(start, end, field.selectionDirection);
  return start;
}

export function emojiAdvance(emoji: string, font: string) {
  const mirror = document.createElement('span');
  mirror.style.cssText = `position:absolute;left:-9999px;top:0;white-space:pre;font:${font};`;
  mirror.textContent = emoji;
  document.body.appendChild(mirror);
  const width = mirror.getBoundingClientRect().width;
  mirror.remove();
  return width;
}

function overlayPoint(mirror: HTMLElement, index: number) {
  let left = index;
  const walk = (node: Node): { node: Node; offset: number } | null => {
    if (node instanceof HTMLElement && node.dataset.composerCaret) return null;
    if (node.nodeType === Node.TEXT_NODE) {
      const length = node.textContent?.length ?? 0;
      if (left <= length) return { node, offset: left };
      left -= length;
      return null;
    }
    if (node instanceof HTMLBRElement) {
      if (left <= 1) return { node, offset: left < 1 ? 0 : 1 };
      left -= 1;
      return null;
    }
    if (node instanceof HTMLImageElement || (node instanceof HTMLElement && node.getAttribute('role') === 'img')) {
      const length = (node.getAttribute('alt') || node.getAttribute('aria-label') || '').length;
      if (left <= length) return { node, offset: left < length ? 0 : 1 };
      left -= length;
      return null;
    }
    for (const child of node.childNodes) {
      const found = walk(child);
      if (found) return found;
    }
    return null;
  };
  return walk(mirror) ?? { node: mirror, offset: mirror.childNodes.length };
}

function hideComposerCarets(keep?: HTMLElement | null) {
  document.querySelectorAll('[data-composer-caret]').forEach((node) => {
    if (node instanceof HTMLElement && node !== keep) node.style.display = 'none';
  });
}

export function syncComposerCaret(field: HTMLTextAreaElement) {
  const host = field.closest('[data-text-field]');
  const mirror = field.previousElementSibling;
  if (!(host instanceof HTMLElement) || !(mirror instanceof HTMLElement)) return;
  const found = host.querySelector('[data-composer-caret]');
  let caret = found instanceof HTMLElement ? found : null;
  if (!caret) {
    caret = document.createElement('span');
    caret.dataset.composerCaret = '';
    caret.setAttribute('aria-hidden', 'true');
    host.appendChild(caret);
  }
  if (document.activeElement !== field || field.selectionStart !== field.selectionEnd) {
    caret.style.display = 'none';
    if (document.activeElement === field) hideComposerCarets();
    return;
  }
  const point = overlayCaretBox(mirror, field.selectionStart ?? 0);
  const hostBox = host.getBoundingClientRect();
  const style = getComputedStyle(field);
  const height = Math.max(16, parseFloat(style.lineHeight) || parseFloat(style.fontSize) || 16);
  hideComposerCarets(caret);
  caret.style.display = 'block';
  caret.style.left = `${Math.round(point.left - hostBox.left + field.scrollLeft)}px`;
  caret.style.top = `${Math.round(point.top - hostBox.top + field.scrollTop)}px`;
  caret.style.height = `${Math.round(height)}px`;
}

function overlayCaretBox(mirror: HTMLElement, index: number) {
  const point = overlayPoint(mirror, index);
  if (point.node === mirror) {
    const box = mirror.getBoundingClientRect();
    return { left: box.left, top: box.top };
  }
  if (point.node.nodeType === Node.TEXT_NODE) {
    const text = point.node.textContent ?? '';
    const range = document.createRange();
    if (!text.length) {
      const box = (point.node.parentElement ?? mirror).getBoundingClientRect();
      return { left: box.left, top: box.top };
    }
    if (point.offset < text.length) {
      range.setStart(point.node, point.offset);
      range.setEnd(point.node, Math.min(point.offset + 1, text.length));
      const box = range.getBoundingClientRect();
      return { left: box.left, top: box.top };
    }
    range.setStart(point.node, text.length - 1);
    range.setEnd(point.node, text.length);
    const box = range.getBoundingClientRect();
    return { left: box.right, top: box.top };
  }
  if (!(point.node instanceof Element)) {
    const box = mirror.getBoundingClientRect();
    return { left: box.left, top: box.top };
  }
  const box = point.node.getBoundingClientRect();
  if (point.node instanceof HTMLBRElement) return point.offset === 0 ? { left: box.left || mirror.getBoundingClientRect().left, top: box.top } : { left: mirror.getBoundingClientRect().left, top: box.bottom || box.top };
  return point.offset === 0 ? { left: box.left, top: box.top } : { left: box.right, top: box.top };
}

let watching = false;

export function watchComposerCaret() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  const sync = () => {
    const field = document.activeElement;
    if (field instanceof HTMLTextAreaElement && field.closest('[data-text-field]')) syncComposerCaret(field);
    else hideComposerCarets();
  };
  const schedule = () => requestAnimationFrame(sync);
  document.addEventListener('selectionchange', schedule);
  document.addEventListener('keyup', schedule);
  document.addEventListener('input', schedule);
  document.addEventListener('click', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('scroll', schedule, true);
  document.addEventListener('focusout', schedule);
}

if (typeof document !== 'undefined') watchComposerCaret();
