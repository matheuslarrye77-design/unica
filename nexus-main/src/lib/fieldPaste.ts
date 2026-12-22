const BULLET = /^[\u2022\u00b7\u25cf\u25cb\u25aa\u25e6\u2043\-*]\s*/;

function plainOf(data: DataTransfer | null) {
  return (data?.getData('text/plain') || data?.getData('text') || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function listScore(text: string) {
  return (text.match(/(^|\n)\s*(?:[•●○▪▫‣⁃*-]|\d+[.)])\s+\S/g) || []).length;
}

function ownText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof HTMLElement)) return '';
  if (node.tagName === 'BR') return '\n';
  if (node.tagName === 'UL' || node.tagName === 'OL') return '';
  return [...node.childNodes].map(ownText).join('');
}

function walkLists(node: Node, depth: number, lines: string[]) {
  if (node.nodeType === Node.TEXT_NODE) return;
  if (!(node instanceof HTMLElement)) {
    node.childNodes.forEach((child) => walkLists(child, depth, lines));
    return;
  }
  if (node.tagName === 'UL' || node.tagName === 'OL') {
    let index = 1;
    [...node.children].forEach((child) => {
      if (child.tagName !== 'LI') {
        walkLists(child, depth, lines);
        return;
      }
      const nested = [...child.children].filter((item) => item.tagName === 'UL' || item.tagName === 'OL');
      const body = [...child.childNodes]
        .filter((item) => !(item instanceof HTMLElement && (item.tagName === 'UL' || item.tagName === 'OL')))
        .map(ownText)
        .join('')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(BULLET, '');
      const mark = node.tagName === 'OL' ? `${index}. ` : '• ';
      index += 1;
      lines.push(`${'  '.repeat(depth)}${mark}${body}`);
      nested.forEach((list) => walkLists(list, depth + 1, lines));
    });
    return;
  }
  const style = node.getAttribute('style') || '';
  const named = `${node.className || ''} ${style}`;
  if ((node.tagName === 'P' || node.tagName === 'DIV') && /mso-list|MsoList/i.test(named)) {
    const body = (node.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().replace(BULLET, '');
    if (body) lines.push(`• ${body}`);
    return;
  }
  node.childNodes.forEach((child) => walkLists(child, depth, lines));
}

export function topicsFromHtml(html: string) {
  if (!html || !/<(ul|ol|li)\b|mso-list|MsoList/i.test(html)) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];
  walkLists(doc.body, 0, lines);
  return lines.join('\n').trim();
}

export function pastedTopics(data: DataTransfer | null) {
  const plain = plainOf(data);
  const listed = topicsFromHtml(data?.getData('text/html') || '');
  if (listed && listScore(listed) > listScore(plain)) return listed;
  if (listed && !plain.trim()) return listed;
  return plain;
}

export function clipboardText(data: DataTransfer | null) {
  return pastedTopics(data).trim();
}

function insertUndoable(target: HTMLElement, text: string) {
  target.focus();
  if (document.execCommand('insertText', false, text)) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? start;
    target.setRangeText(text, start, end, 'end');
    target.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  if (!target.isContentEditable) return false;
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  target.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export function pasteFieldText(event: { clipboardData: DataTransfer | null; preventDefault: () => void; currentTarget: EventTarget | null }, limit?: number) {
  const target = event.currentTarget;
  if (!(target instanceof HTMLElement)) return false;
  const plain = plainOf(event.clipboardData);
  const text = pastedTopics(event.clipboardData);
  if (!text) return false;
  const editable = target.isContentEditable;
  if (!editable && text === plain) return false;
  event.preventDefault();
  const room = typeof limit === 'number' ? Math.max(0, limit) : text.length;
  const clipped = text.slice(0, room);
  if (!clipped) return true;
  insertUndoable(target, clipped);
  return true;
}
