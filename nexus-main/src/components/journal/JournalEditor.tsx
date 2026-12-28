import { ImageCrop } from '@/components/journal/ImageCrop';
import { FeedPhoto } from '@/components/social/PhotoGallery';
import { emojiImageCandidates } from '@/lib/emojiImage';
import { photoSrc } from '@/lib/photoSrc';
import { AudioTrim } from '@/components/social/AudioTrim';
import { WaveAudio } from '@/components/social/WaveAudio';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { JournalCover, JournalRichText, categoryTone } from '@/components/journal/JournalVisual';
import { useJournalCovers } from '@/components/journal/useJournal';
import {
  CONTENT_LIMIT,
  JOURNAL_CATEGORIES,
  TITLE_LIMIT,
  categoryLabel,
  categoryLocksDate,
  deleteJournalCover,
  isUserCover,
  hydrateJournalPieces,
  journalPlainText,
  readingMinutes,
  resolveJournalAsset,
  saveJournalArticle,
  saveJournalCover,
  saveJournalInline,
  serializeJournalPieces,
  type JournalArticle,
  type JournalCategory,
  type JournalMedia,
  type JournalPiece,
  type JournalStatus,
} from '@/data/journal';
import { clipboardText, pasteFieldText } from '@/lib/fieldPaste';
import { classifyFile, uploadMedia } from '@/lib/feed';
import { actor } from '@/lib/session';
import { cn, generateId } from '@/lib/utils';
import { AudioLines, Calendar, ChevronDown, Eye, FileText, Image as ImageIcon, ImagePlus, Maximize2, Minimize2, Paperclip, Pin, Search, Send, Trash2, Upload, Video, X } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ClipboardEvent, type DragEvent, type FC, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { toast } from 'sonner';

type Props = {
  open: boolean;
  article?: JournalArticle | null;
  author: string;
  onOpenChange: (open: boolean) => void;
};

const COVER_MAX = 5 * 1024 * 1024;
const AUDIO_MAX = 80 * 1024 * 1024;
const VIDEO_MAX = 200 * 1024 * 1024;
const DOC_MAX = 40 * 1024 * 1024;

const dot: Record<JournalCategory, string> = {
  social: 'bg-[#4600F3]',
  processos: 'bg-[#3A6AAD]',
  urgente: 'bg-[#E11D48]',
  treinamentos: 'bg-[#15803D]',
};

function todayInput() {
  const date = new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function toInputDate(iso: string) {
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function compressImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const max = 1400;
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        URL.revokeObjectURL(url);
        reject(new Error('canvas'));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    image.src = url;
  });
}

const EMOJI = /(?:\p{Regional_Indicator}{2})|(?:[#*0-9]\uFE0F?\u20E3)|(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?(?:\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Component})(?:\uFE0F|\uFE0E)?\p{Emoji_Modifier}?)*)/gu;

function emojiPicture(emoji: string) {
  const image = document.createElement('img');
  image.className = 'unica-emoji';
  image.alt = emoji;
  image.draggable = false;
  image.contentEditable = 'false';
  const urls = emojiImageCandidates(emoji);
  image.dataset.emojiIndex = '0';
  image.src = urls[0] ?? '';
  image.addEventListener('error', () => {
    const next = Number(image.dataset.emojiIndex || '0') + 1;
    if (next < urls.length) {
      image.dataset.emojiIndex = String(next);
      image.src = urls[next];
      return;
    }
    const span = document.createElement('span');
    span.className = 'unica-emoji';
    span.textContent = emoji;
    image.replaceWith(span);
  });
  return image;
}

function paintEmoji(root: HTMLElement) {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  nodes.forEach((node) => {
    const parent = node.parentElement;
    if (!parent || parent.closest('[data-journal-image], [data-journal-file], img.unica-emoji')) return;
    const text = node.textContent ?? '';
    if (!text.match(EMOJI)) return;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of text.matchAll(EMOJI)) {
      const index = match.index ?? 0;
      if (index > cursor) fragment.append(text.slice(cursor, index));
      fragment.append(emojiPicture(match[0]));
      cursor = index + match[0].length;
    }
    if (cursor < text.length) fragment.append(text.slice(cursor));
    node.replaceWith(fragment);
  });
}

function keepCaret(root: HTMLElement, run: () => void) {
  const selection = window.getSelection();
  let marker: HTMLSpanElement | null = null;
  if (selection?.rangeCount && selection.anchorNode && root.contains(selection.anchorNode)) {
    marker = document.createElement('span');
    marker.dataset.caretMark = '1';
    const range = selection.getRangeAt(0).cloneRange();
    range.collapse(false);
    range.insertNode(marker);
  }
  run();
  if (!marker?.isConnected) return;
  const range = document.createRange();
  range.setStartAfter(marker);
  range.collapse(true);
  marker.remove();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function imageFile(file: File) {
  return file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp' || /\.(jpe?g|png|webp)$/i.test(file.name);
}

type DescriptionHandle = {
  insertImage: (ref: string) => void;
  insertFile: (piece: Extract<JournalPiece, { kind: 'video' | 'audio' | 'document' }>) => void;
};

function pieceSignature(pieces: JournalPiece[]) {
  return pieces.map((piece) => {
    if (piece.kind === 'text') return piece.text;
    if (piece.kind === 'image') return `{{img:${piece.ref}}}`;
    return `{{file:${piece.kind}:${piece.url}}}`;
  }).join('\u0000');
}

function limitPieces(pieces: JournalPiece[]) {
  let used = 0;
  return pieces.map((piece) => {
    if (piece.kind !== 'text') return piece;
    const text = piece.text.slice(0, Math.max(0, CONTENT_LIMIT - used));
    used += text.length;
    return { ...piece, text };
  });
}

function isJournalBlock(node: Node | null): node is HTMLElement {
  return node instanceof HTMLElement && Boolean(node.dataset.journalImage || node.dataset.journalFile);
}

function ensureTextGaps(root: HTMLElement) {
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-journal-image], [data-journal-file]')];
  blocks.forEach((span) => {
    if (!span.nextSibling) span.after(document.createTextNode('\u200B'));
  });
}

function blankNode(node: Node | null): boolean {
  if (!node) return false;
  if (node.nodeName === 'BR') return true;
  if (node.nodeType === Node.TEXT_NODE) return !(node.textContent ?? '').replace(/\u200B/g, '').length;
  if (node instanceof HTMLElement && (node.tagName === 'DIV' || node.tagName === 'P') && !node.dataset.journalImage && !node.dataset.journalFile) {
    return [...node.childNodes].every((child) => blankNode(child));
  }
  return false;
}

function trimEdge(node: Node | null) {
  if (!(node instanceof HTMLElement) || node.dataset.journalImage || node.dataset.journalFile || (node.tagName !== 'DIV' && node.tagName !== 'P')) return;
  let last = node.lastChild;
  while (blankNode(last)) {
    const older = last?.previousSibling ?? null;
    last?.remove();
    last = older;
  }
}

function settleBreaks(span: HTMLElement) {
  trimEdge(span.previousSibling);
  let node = span.previousSibling;
  while (blankNode(node)) {
    const older = node?.previousSibling ?? null;
    node?.remove();
    node = older;
  }
  trimEdge(span.nextSibling);
  let next = span.nextSibling;
  while (blankNode(next)) {
    const newer = next?.nextSibling ?? null;
    next?.remove();
    next = newer;
  }
}

function focusBeside(span: HTMLElement, side: 'before' | 'after') {
  const sibling = side === 'before' ? span.previousSibling : span.nextSibling;
  if (sibling?.nodeType === Node.TEXT_NODE) {
    const text = sibling.textContent ?? '';
    placeCaret(sibling, side === 'before' ? text.length : 0);
    return;
  }
  const created = document.createTextNode('\u200B');
  if (side === 'before') span.before(created);
  else span.after(created);
  placeCaret(created, 1);
}

function armEdges(span: HTMLElement) {
  span.addEventListener('mousedown', (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('button, video, audio, a')) return;
    const rect = span.getBoundingClientRect();
    const before = event.clientY - rect.top < 16;
    const after = rect.bottom - event.clientY < 16;
    if (!before && !after) return;
    event.preventDefault();
    focusBeside(span, before ? 'before' : 'after');
    const root = span.parentElement;
    if (root) root.dataset.edgeEnter = '1';
  });
}

function freshLineAfterBlock(root: HTMLElement) {
  const block = imageBeside(root, 'before');
  if (!block) return false;
  if (getComputedStyle(block).display.startsWith('inline')) return false;
  const caret = caretPoint(root);
  if (!caret || caret.node.nodeType !== Node.TEXT_NODE) return false;
  return !(caret.node.textContent ?? '').replace(/\u200B/g, '').length;
}

function readEditor(root: HTMLElement): JournalPiece[] {
  const pieces: JournalPiece[] = [];
  const addText = (value: string) => {
    const text = value.replace(/\u200B/g, '');
    const last = pieces[pieces.length - 1];
    if (last?.kind === 'text') last.text += text;
    else pieces.push({ id: generateId(), kind: 'text', text });
  };
  const walk = (node: Node) => {
    node.childNodes.forEach((child, index) => {
      if (child.nodeType === Node.TEXT_NODE) {
        addText(child.textContent ?? '');
        return;
      }
      if (child instanceof HTMLElement && child.dataset.caretMark) return;
      if (child instanceof HTMLImageElement && child.classList.contains('unica-emoji')) {
        addText(child.alt);
        return;
      }
      if (child instanceof HTMLBRElement) {
        let following: Node | null = child.nextSibling;
        while (following && following.nodeType === Node.TEXT_NODE && !(following.textContent ?? '').replace(/\u200B/g, '').length) following = following.nextSibling;
        if (isJournalBlock(following)) return;
        addText('\n');
        return;
      }
      if (child instanceof HTMLElement && child.dataset.journalImage) {
        const previous = pieces[pieces.length - 1];
        if (!previous || previous.kind !== 'text') pieces.push({ id: generateId(), kind: 'text', text: '' });
        pieces.push({ id: child.dataset.pieceId || generateId(), kind: 'image', ref: child.dataset.journalImage });
        return;
      }
      if (child instanceof HTMLElement && (child.dataset.journalFile === 'video' || child.dataset.journalFile === 'audio' || child.dataset.journalFile === 'document') && child.dataset.fileUrl) {
        const previous = pieces[pieces.length - 1];
        if (!previous || previous.kind !== 'text') pieces.push({ id: generateId(), kind: 'text', text: '' });
        const start = Number(child.dataset.fileStart);
        const duration = Number(child.dataset.fileDuration);
        pieces.push({
          id: child.dataset.pieceId || generateId(),
          kind: child.dataset.journalFile,
          url: child.dataset.fileUrl,
          name: child.dataset.fileName || '',
          ...(Number.isFinite(start) && child.dataset.fileStart ? { start } : {}),
          ...(Number.isFinite(duration) && child.dataset.fileDuration ? { duration } : {}),
        });
        return;
      }
      if (child instanceof HTMLElement) {
        const block = child.tagName === 'DIV' || child.tagName === 'P';
        const bareBreak = block && [...child.childNodes].every((node) => node.nodeName === 'BR' || (node.nodeType === Node.TEXT_NODE && !(node.textContent ?? '').replace(/[\u200B\n]/g, '').length));
        if (bareBreak) {
          if (index > 0 || pieces.length > 0) addText('\n');
          return;
        }
        if (block && index > 0) addText('\n');
        walk(child);
      }
    });
  };
  walk(root);
  if (!pieces.length || pieces[0]?.kind !== 'text') pieces.unshift({ id: generateId(), kind: 'text', text: '' });
  if (pieces[pieces.length - 1]?.kind !== 'text') pieces.push({ id: generateId(), kind: 'text', text: '' });
  return limitPieces(pieces);
}

function caretPoint(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.isCollapsed || !selection.anchorNode || !root.contains(selection.anchorNode)) return null;
  return { node: selection.anchorNode, offset: selection.anchorOffset };
}

function imageBeside(root: HTMLElement, direction: 'before' | 'after') {
  const caret = caretPoint(root);
  if (!caret) return null;
  const { node, offset } = caret;
  if (node === root) {
    const sibling = direction === 'before' ? root.childNodes[offset - 1] : root.childNodes[offset];
    return isJournalBlock(sibling) ? sibling : null;
  }
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent ?? '';
  const before = text.slice(0, offset).replace(/\u200B/g, '');
  const after = text.slice(offset).replace(/\u200B/g, '');
  if (direction === 'before' && before.length > 0) return null;
  if (direction === 'after' && after.length > 0) return null;
  let sibling: Node | null = direction === 'before' ? node.previousSibling : node.nextSibling;
  while (sibling && sibling.nodeType === Node.TEXT_NODE && !(sibling.textContent ?? '').replace(/\u200B/g, '').length) {
    sibling = direction === 'before' ? sibling.previousSibling : sibling.nextSibling;
  }
  return isJournalBlock(sibling) ? sibling : null;
}

function placeCaret(node: Node, offset: number) {
  const range = document.createRange();
  const max = node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '').length : node.childNodes.length;
  range.setStart(node, Math.min(offset, max));
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function placeCaretAtEnd(root: HTMLElement) {
  const last = root.lastChild;
  if (!last) return;
  if (last.nodeType === Node.TEXT_NODE) placeCaret(last, (last.textContent ?? '').length);
  else placeCaret(root, root.childNodes.length);
}

const AttachedMedia: FC<{ items: JournalMedia[]; onRemove?: (id: string) => void }> = ({ items, onRemove }) => (
  <ul className="space-y-2">
    {items.map((item) => (
      <li key={item.id} className="flex items-center gap-2 rounded-xl bg-[#FBF9FD] px-3 py-2" onPointerDown={(event) => event.stopPropagation()}>
        <span className="min-w-0 flex-1">
          {item.kind === 'audio' ? <WaveAudio url={resolveJournalAsset(item.url)} start={item.start} duration={item.duration} /> : null}
          {item.kind === 'video' ? <video controls playsInline src={resolveJournalAsset(item.url)} className="block h-auto max-h-[420px] w-full rounded-lg bg-black object-contain" /> : null}
          {item.kind === 'image' ? <img src={resolveJournalAsset(item.url)} alt="" className="max-h-28 rounded-lg object-contain" /> : null}
          {item.kind === 'document' ? <a href={resolveJournalAsset(item.url)} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-[#1f1b2e]"><span className="grid h-4 w-4 shrink-0 text-[#6644e0]"><FileText className="h-4 w-4" /></span><span className="truncate">{item.name}</span></a> : null}
        </span>
        {onRemove ? <button type="button" aria-label="Remover anexo" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#9D174D] hover:bg-white" onClick={() => onRemove(item.id)}><X className="h-4 w-4" /></button> : null}
      </li>
    ))}
  </ul>
);

function revealJournalField(node: HTMLElement) {
  window.setTimeout(() => node.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 340);
}

const DescriptionBalloon = forwardRef<DescriptionHandle, {
  pieces: JournalPiece[];
  expanded?: boolean;
  plainLength: number;
  open?: boolean;
  onActivate?: (fromPointer: boolean) => void;
  onDeactivate?: () => void;
  onPieces: (pieces: JournalPiece[]) => void;
  onImageFile: (file: File) => void;
  onAttachment?: (file: File) => void;
}>(function DescriptionBalloon({ pieces, expanded, plainLength, open, onActivate, onDeactivate, onPieces, onImageFile, onAttachment }, ref) {
  const editorRef = useRef<HTMLDivElement>(null);
  const localSerial = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const syncRef = useRef<() => void>(() => {});
  const audioRoots = useRef<Map<HTMLElement, Root>>(new Map());
  const empty = !pieces.some((piece) => piece.kind !== 'text' || piece.text.length > 0);

  function rememberCaret() {
    const root = editorRef.current;
    const selection = window.getSelection();
    if (!root || !selection?.rangeCount || !selection.anchorNode || !root.contains(selection.anchorNode)) return;
    savedRange.current = selection.getRangeAt(0).cloneRange();
  }

  function restoreCaret() {
    const root = editorRef.current;
    const range = savedRange.current;
    if (!root || !range || !root.contains(range.startContainer)) {
      if (root) placeCaretAtEnd(root);
      return;
    }
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  function syncFromDom() {
    const root = editorRef.current;
    if (!root) return;
    keepCaret(root, () => paintEmoji(root));
    ensureTextGaps(root);
    const next = readEditor(root);
    const signature = pieceSignature(next);
    if (signature === localSerial.current) return;
    localSerial.current = signature;
    rememberCaret();
    onPieces(next);
  }

  syncRef.current = syncFromDom;

  useEffect(() => {
    const onSelection = () => {
      const root = editorRef.current;
      const selection = window.getSelection();
      if (!root || !selection?.rangeCount || !selection.anchorNode || !root.contains(selection.anchorNode)) return;
      savedRange.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  function insertText(value: string) {
    const root = editorRef.current;
    if (!root || !value) return;
    root.focus();
    restoreCaret();
    const selection = window.getSelection();
    if (!selection?.rangeCount || !selection.anchorNode || !root.contains(selection.anchorNode)) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(value);
    range.insertNode(node);
    placeCaret(node, value.length);
    rememberCaret();
    syncFromDom();
  }

  function placeAfter(root: HTMLElement, span: HTMLElement) {
    rangeAfter(span);
    ensureTextGaps(root);
    const gap = span.nextSibling;
    if (gap?.nodeType === Node.TEXT_NODE) placeCaret(gap, Math.min(1, (gap.textContent ?? '').length));
    else placeCaretAtEnd(root);
    rememberCaret();
    syncFromDom();
  }

  function rangeAfter(span: HTMLElement) {
    const after = span.nextSibling && span.nextSibling.nodeType === Node.TEXT_NODE ? span.nextSibling : document.createTextNode('\u200B');
    if (after.parentNode !== span.parentNode) span.after(after);
  }

  function removalButton(root: HTMLElement, span: HTMLElement, label: string) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.tabIndex = -1;
    remove.setAttribute('aria-label', label);
    remove.className = 'absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[14px] leading-none text-[#9D174D] opacity-0 shadow transition-opacity group-hover:opacity-100';
    remove.textContent = '×';
    remove.addEventListener('mousedown', (event) => event.preventDefault());
    remove.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      span.remove();
      ensureTextGaps(root);
      syncRef.current();
    });
    armEdges(span);
    return remove;
  }

  function mountPhoto(span: HTMLElement, imageRef: string) {
    const holder = document.createElement('div');
    holder.className = 'w-full min-w-0';
    span.append(holder);
    const view = createRoot(holder);
    audioRoots.current.set(span, view);
    view.render(<FeedPhoto src={resolveJournalAsset(imageRef)} alt="Foto" className="rounded-xl" />);
  }

  function mountAudio(root: HTMLElement, span: HTMLElement, piece: { url: string; start?: number; duration?: number }) {
    const holder = document.createElement('div');
    holder.className = 'w-full min-w-0';
    span.append(holder);
    const view = createRoot(holder);
    audioRoots.current.set(span, view);
    view.render(
      <WaveAudio
        url={piece.url}
        start={piece.start}
        duration={piece.duration}
        onRemove={() => {
          view.unmount();
          audioRoots.current.delete(span);
          span.remove();
          ensureTextGaps(root);
          syncRef.current();
        }}
      />,
    );
  }

  function paintFile(root: HTMLElement, span: HTMLElement, piece: Extract<JournalPiece, { kind: 'video' | 'audio' | 'document' }>) {
    if (piece.kind === 'audio') {
      armEdges(span);
      mountAudio(root, span, piece);
      return;
    }
    const remove = removalButton(root, span, 'Remover arquivo da descrição');
    if (piece.kind === 'video') {
      const video = document.createElement('video');
      video.src = piece.url;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.className = 'block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain';
      span.append(video, remove);
      return;
    }
    span.className = 'group relative my-2 block w-full max-w-full';
    span.style.display = 'block';
    span.style.width = '100%';
    span.style.maxWidth = '100%';
    span.style.clear = 'both';
    const row = document.createElement('span');
    row.className = 'flex w-full items-center justify-between rounded-xl border border-border bg-white px-3 py-2 text-sm';
    const left = document.createElement('span');
    left.className = 'flex min-w-0 items-center gap-2';
    const icon = document.createElement('span');
    icon.className = 'grid h-4 w-4 shrink-0 text-primary';
    icon.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/></svg>';
    const name = document.createElement('span');
    name.className = 'min-w-0 truncate';
    name.textContent = piece.name || 'Arquivo';
    left.append(icon, name);
    remove.className = 'relative z-20 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[16px] leading-none text-[#9D174D] hover:bg-[#fff1f1]';
    row.append(left, remove);
    span.append(row);
  }

  function fileSpan(piece: Extract<JournalPiece, { kind: 'video' | 'audio' | 'document' }>) {
    const span = document.createElement('span');
    span.dataset.journalFile = piece.kind;
    span.dataset.fileUrl = piece.url;
    span.dataset.fileName = piece.name;
    span.dataset.pieceId = piece.id;
    if (typeof piece.start === 'number') span.dataset.fileStart = String(piece.start);
    if (typeof piece.duration === 'number') span.dataset.fileDuration = String(piece.duration);
    span.contentEditable = 'false';
    span.className = 'group relative block w-full';
    span.draggable = false;
    return span;
  }

  useImperativeHandle(ref, () => ({
    insertFile(piece) {
      const root = editorRef.current;
      if (!root || !piece.url) return;
      root.focus();
      restoreCaret();
      const selection = window.getSelection();
      if (!selection?.rangeCount || !selection.anchorNode || !root.contains(selection.anchorNode)) placeCaretAtEnd(root);
      const range = window.getSelection()?.getRangeAt(0);
      if (!range) return;
      range.deleteContents();
      const span = fileSpan(piece);
      paintFile(root, span, piece);
      range.insertNode(span);
      settleBreaks(span);
      placeAfter(root, span);
      const inserted = piece.id;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          editorRef.current?.querySelector(`[data-piece-id="${inserted}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
      });
    },
    insertImage(imageRef: string) {
      const root = editorRef.current;
      if (!root) return;
      root.focus();
      restoreCaret();
      const selection = window.getSelection();
      if (!selection?.rangeCount || !selection.anchorNode || !root.contains(selection.anchorNode)) placeCaretAtEnd(root);
      const range = window.getSelection()?.getRangeAt(0);
      if (!range) return;
      range.deleteContents();
      const span = document.createElement('span');
      span.dataset.journalImage = imageRef;
      const imageId = generateId();
      span.dataset.pieceId = imageId;
      span.contentEditable = 'false';
      span.className = 'group relative block w-full';
      span.draggable = false;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.tabIndex = -1;
      remove.setAttribute('aria-label', 'Remover imagem da descrição');
      remove.className = 'absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[14px] leading-none text-[#9D174D] opacity-0 shadow transition-opacity group-hover:opacity-100';
      remove.textContent = '×';
      remove.addEventListener('mousedown', (event) => event.preventDefault());
      remove.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        span.remove();
        ensureTextGaps(root);
        syncRef.current();
      });
      armEdges(span);
      mountPhoto(span, imageRef);
      span.append(remove);
      range.insertNode(span);
      settleBreaks(span);
      const after = span.nextSibling && span.nextSibling.nodeType === Node.TEXT_NODE ? span.nextSibling : document.createTextNode('\u200B');
      if (after.parentNode !== root) span.after(after);
      ensureTextGaps(root);
      const gap = span.nextSibling;
      if (gap?.nodeType === Node.TEXT_NODE) placeCaret(gap, Math.min(1, (gap.textContent ?? '').length));
      else placeCaretAtEnd(root);
      rememberCaret();
      syncFromDom();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          editorRef.current?.querySelector(`[data-piece-id="${imageId}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
      });
    },
  }));

  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;
    const signature = pieceSignature(pieces);
    if (localSerial.current === signature && root.childNodes.length > 0) return;
    audioRoots.current.forEach((view) => view.unmount());
    audioRoots.current.clear();
    root.replaceChildren();
    if (!pieces.length) root.append(document.createTextNode('\u200B'));
    pieces.forEach((piece, index) => {
      if (piece.kind === 'text') {
        const visible = piece.text.replace(/\u200B/g, '');
        const next = pieces[index + 1];
        if (!visible && index === 0 && next && next.kind !== 'text') return;
        root.append(document.createTextNode(visible.length ? piece.text : '\u200B'));
        paintEmoji(root);
        return;
      }
      if (piece.kind === 'video' || piece.kind === 'audio' || piece.kind === 'document') {
        const span = fileSpan(piece);
        paintFile(root, span, piece);
        root.append(span);
        return;
      }
      if (piece.kind !== 'image') return;
      const span = document.createElement('span');
      span.dataset.journalImage = piece.ref;
      span.dataset.pieceId = piece.id;
      span.contentEditable = 'false';
      span.className = 'group relative block w-full';
      span.draggable = false;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.tabIndex = -1;
      remove.setAttribute('aria-label', 'Remover imagem da descrição');
      remove.className = 'absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[14px] leading-none text-[#9D174D] opacity-0 shadow transition-opacity group-hover:opacity-100';
      remove.textContent = '×';
      remove.addEventListener('mousedown', (event) => event.preventDefault());
      remove.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        span.remove();
        ensureTextGaps(root);
        syncRef.current();
      });
      armEdges(span);
      mountPhoto(span, piece.ref);
      span.append(remove);
      root.append(span);
    });
    ensureTextGaps(root);
    localSerial.current = signature;
    if (document.activeElement === root) restoreCaret();
  }, [pieces, expanded]);

  useEffect(() => () => {
    const roots = audioRoots.current;
    window.setTimeout(() => {
      if (editorRef.current?.isConnected) return;
      roots.forEach((view) => view.unmount());
      roots.clear();
    }, 0);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    placeCaretAtEnd(root);
  }, [expanded]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const root = editorRef.current;
    if (!root) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      const fromEdge = root.dataset.edgeEnter === '1';
      delete root.dataset.edgeEnter;
      if (fromEdge && freshLineAfterBlock(root)) return;
      if (!document.execCommand('insertText', false, '\n')) insertText('\n');
      else syncFromDom();
      return;
    }
    delete root.dataset.edgeEnter;
    if (event.key !== 'Backspace' && event.key !== 'Delete') return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) {
      const selected = [...root.querySelectorAll<HTMLElement>('[data-journal-image], [data-journal-file]')].filter((node) => selection.containsNode(node, true));
      if (!selected.length) return;
      event.preventDefault();
      const range = selection.getRangeAt(0);
      selected.forEach((node) => node.remove());
      range.deleteContents();
      ensureTextGaps(root);
      placeCaretAtEnd(root);
      syncFromDom();
      return;
    }
    const target = event.key === 'Backspace' ? imageBeside(root, 'before') : imageBeside(root, 'after');
    if (!target) return;
    event.preventDefault();
    const next = event.key === 'Backspace' ? target.nextSibling : target.previousSibling;
    target.remove();
    ensureTextGaps(root);
    if (next?.nodeType === Node.TEXT_NODE && root.contains(next)) {
      placeCaret(next, event.key === 'Backspace' ? 0 : (next.textContent ?? '').length);
    }
    syncFromDom();
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    const files = [...event.clipboardData.files];
    rememberCaret();
    if (clipboardText(event.clipboardData)) {
      const room = CONTENT_LIMIT - plainLength;
      pasteFieldText(event, room);
      syncFromDom();
      return;
    }
    event.preventDefault();
    if (files.length) {
      files.forEach((file) => {
        if (imageFile(file)) onImageFile(file);
        else onAttachment?.(file);
      });
    }
  }

  return (
    <div className={cn('relative rounded-2xl border-[1.5px] border-[#d9ccff] bg-[#fbf9ff] transition focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)]', expanded && 'flex min-h-0 flex-1 flex-col')}>
      <div
        ref={editorRef}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Escreva uma descrição sobre a publicação..."
        data-placeholder="Escreva uma descrição sobre a publicação…"
        data-empty={empty ? 'true' : 'false'}
        suppressContentEditableWarning
        data-journal-editor=""
        className={cn('relative whitespace-pre-wrap break-words px-3.5 pt-[13px] pb-6 text-sm leading-snug text-[#1f1b2e] outline-none data-[empty=true]:before:pointer-events-none data-[empty=true]:before:float-left data-[empty=true]:before:h-0 data-[empty=true]:before:text-[#b4b0c6] data-[empty=true]:before:content-[attr(data-placeholder)]', expanded ? 'min-h-0 flex-1 overflow-y-auto' : cn('journal-desc', open && 'open'))}
        onPointerDown={() => { if (!expanded) onActivate?.(true); }}
        onFocus={() => { if (!expanded) onActivate?.(false); }}
        onKeyDown={onKeyDown}
        onKeyUp={rememberCaret}
        onMouseUp={rememberCaret}
        onBlur={() => { rememberCaret(); if (!expanded) onDeactivate?.(); }}
        onInput={syncFromDom}
        onPaste={onPaste}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const files = [...event.dataTransfer.files];
          if (!files.length) return;
          const point = document.caretRangeFromPoint(event.clientX, event.clientY);
          if (point && editorRef.current?.contains(point.startContainer)) savedRange.current = point;
          else rememberCaret();
          files.forEach((file) => {
            if (imageFile(file)) onImageFile(file);
            else onAttachment?.(file);
          });
        }}
      />
      <p className="pointer-events-none absolute right-3.5 bottom-2 text-[11.5px] text-[#8a85a0]">{plainLength}/{CONTENT_LIMIT}</p>
    </div>
  );
});

export const JournalEditor: FC<Props> = ({ open, article, author, onOpenChange }) => {
  const covers = useJournalCovers();
  const coverInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const documentInput = useRef<HTMLInputElement>(null);
  const filesButton = useRef<HTMLButtonElement>(null);
  const [filesMenu, setFilesMenu] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  const fieldEditor = useRef<DescriptionHandle>(null);
  const savedOnClose = useRef(false);
  const [title, setTitle] = useState('');
  const [pieces, setPieces] = useState<JournalPiece[]>([{ id: 'texto', kind: 'text', text: '' }]);
  const [category, setCategory] = useState<JournalCategory>('social');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [cover, setCover] = useState('');
  const [library, setLibrary] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryPick, setLibraryPick] = useState<string | null>(null);
  const [date, setDate] = useState(todayInput);
  const [authorName, setAuthorName] = useState(author);
  const [media, setMedia] = useState<JournalMedia[]>([]);
  const [pinned, setPinned] = useState(false);
  const [writing, setWriting] = useState(false);
  const [grown, setGrown] = useState<'title' | 'body' | null>(null);
  const allowGrow = useRef(false);
  const [preview, setPreview] = useState(false);
  const [audioQueue, setAudioQueue] = useState<File[]>([]);
  const audioFile = audioQueue[0] ?? null;
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [inlineQueue, setInlineQueue] = useState<File[]>([]);
  const inlineFile = inlineQueue[0] ?? null;
  const [attachQueue, setAttachQueue] = useState<File[]>([]);
  const attachFile = attachQueue[0] ?? null;
  const uploadChain = useRef(Promise.resolve());
  const uploads = useRef(0);
  const skipCover = useRef(0);
  const [upload, setUpload] = useState<{ label: string; ratio: number } | null>(null);
  const dateLocked = categoryLocksDate(category);
  const coverUrl = resolveJournalAsset(cover);
  const content = serializeJournalPieces(pieces);
  const plainLength = pieces.reduce((sum, piece) => sum + (piece.kind === 'text' ? piece.text.length : 0), 0);
  const canAutosave = !article || article.status === 'draft';
  const hasBody = Boolean(journalPlainText(content).trim() || pieces.some((piece) => piece.kind !== 'text'));
  const looseMedia = media.filter((item) => {
    if (item.kind === 'image') return !content.includes(`{{img:${item.url}}}`);
    return !content.includes(`{{file:${item.kind}:${item.url}}}`);
  });
  const dirty = Boolean(title.trim() || hasBody || cover || media.length);

  useEffect(() => {
    if (!open) return;
    savedOnClose.current = false;
    setTitle(article?.title ?? '');
    setPieces(hydrateJournalPieces(article?.content ?? '', article?.media ?? []));
    setCategory(article?.category ?? 'social');
    setCover(article && (article.cover.startsWith('lib:') || isUserCover(article.cover)) ? article.cover : '');
    const loadedDate = article && !categoryLocksDate(article.category) ? toInputDate(article.date) : todayInput();
    setDate(loadedDate);
    setAuthorName(article?.author ?? actor().name ?? author);
    setMedia(article?.media ?? []);
    setPinned(article?.pinned ?? false);
    setWriting(false);
    setGrown(null);
    allowGrow.current = false;
    setPreview(false);
    setLibrary(false);
    setLibraryQuery('');
    setLibraryPick(null);
    setAudioQueue([]);
    setCoverFile(null);
    setInlineQueue([]);
    setAttachQueue([]);
    setCategoryOpen(false);
    setFilesMenu(null);
  }, [open, article, author]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => { allowGrow.current = true; }, 450);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!filesMenu) return;
    function close(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-journal-files], [data-composer-menu]')) return;
      setFilesMenu(null);
    }
    function place() {
      placeFilesMenu();
    }
    document.addEventListener('pointerdown', close);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [filesMenu]);

  useEffect(() => {
    if (dateLocked) setDate(todayInput());
  }, [dateLocked]);

  async function storedImage(file: File, save: (url: string) => { id: string }) {
    if (!imageFile(file)) {
      toast.error('Use uma imagem JPG, PNG ou WEBP.');
      return '';
    }
    if (file.size > COVER_MAX) {
      toast.error('A imagem passa de 5 MB.');
      return '';
    }
    try {
      const asset = save(await compressImage(file));
      return `lib:${asset.id}`;
    } catch {
      toast.error('Não foi possível guardar a imagem.');
      return '';
    }
  }

  function queueInline(file?: File) {
    if (!file) return;
    if (!imageFile(file)) {
      toast.error('Use uma imagem JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > COVER_MAX) {
      toast.error('A imagem passa de 5 MB.');
      return;
    }
    setInlineQueue((current) => [...current, file]);
  }

  function attachDescriptionFile(file: File) {
    uploadChain.current = uploadChain.current.then(() => runAttachment(file)).catch(() => undefined);
  }

  function beginUpload(label: string) {
    uploads.current += 1;
    setUpload({ label, ratio: 0 });
  }

  function finishUpload() {
    uploads.current = Math.max(0, uploads.current - 1);
    if (uploads.current === 0) setUpload(null);
  }

  function openFile(input: HTMLInputElement | null) {
    skipCover.current = Date.now() + 800;
    input?.click();
  }

  async function runAttachment(file: File) {
    const kind = classifyFile(file);
    if (kind === 'video') {
      await addUpload(file, 'video');
      return;
    }
    if (kind === 'audio') {
      if (file.size > AUDIO_MAX) {
        toast.error('O áudio passa de 80 MB.');
        return;
      }
      setAudioQueue((current) => [...current, file]);
      return;
    }
    if (kind === 'image') {
      addImageAttachment(file);
      return;
    }
    await addUpload(file, 'document');
  }

  function onCoverFile(file?: File) {
    if (!file) return;
    if (!imageFile(file)) {
      toast.error('Use uma imagem JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > COVER_MAX) {
      toast.error('A imagem passa de 5 MB.');
      return;
    }
    setCoverFile(file);
  }

  async function confirmCover(file: File) {
    setCoverFile(null);
    beginUpload('capa');
    try {
      const uploaded = await uploadMedia(file, (ratio) => setUpload({ label: 'capa', ratio }));
      const asset = saveJournalCover(uploaded.url);
      setCover(`lib:${asset.id}`);
      setLibrary(false);
    } catch {
      const stored = await storedImage(file, saveJournalCover);
      if (stored) {
        setCover(stored);
        setLibrary(false);
      }
    } finally {
      finishUpload();
    }
  }

  function placeFilesMenu() {
    const node = filesButton.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const width = Math.min(230, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const openAbove = below < 460 && above > below;
    const maxHeight = Math.min(480, Math.max(0, openAbove ? above : below));
    setFilesMenu({
      top: openAbove ? undefined : rect.bottom + 8,
      bottom: openAbove ? window.innerHeight - rect.top + 8 : undefined,
      left,
      width,
      maxHeight,
    });
  }

  function toggleFilesMenu() {
    if (filesMenu) {
      setFilesMenu(null);
      return;
    }
    placeFilesMenu();
  }

  async function confirmInline(file: File) {
    setInlineQueue((current) => current.slice(1));
    const stored = await storedImage(file, saveJournalInline);
    if (!stored) return;
    fieldEditor.current?.insertImage(stored);
  }

  function acceptPieces(next: JournalPiece[]) {
    const urls = new Set(next.flatMap((piece) => (piece.kind === 'video' || piece.kind === 'audio' || piece.kind === 'document' ? [`${piece.kind}:${piece.url}`] : [])));
    setPieces(next);
    setMedia((current) => current.filter((item) => {
      const marked = content.includes(`{{file:${item.kind}:${item.url}}}`);
      if (!marked) return true;
      return urls.has(`${item.kind}:${item.url}`);
    }));
  }

  async function addUpload(file: File, kind: JournalMedia['kind']) {
    const limit = kind === 'video' ? VIDEO_MAX : kind === 'audio' ? AUDIO_MAX : DOC_MAX;
    if (file.size > limit) {
      toast.error(kind === 'video' ? 'O vídeo passa de 200 MB.' : kind === 'audio' ? 'O áudio passa de 80 MB.' : 'O documento passa de 40 MB.');
      return;
    }
    const label = kind === 'video' ? 'vídeo' : kind === 'audio' ? 'áudio' : 'arquivo';
    beginUpload(label);
    try {
      const uploaded = await uploadMedia(file, (ratio) => setUpload({ label, ratio }));
      const item: JournalMedia = { id: generateId(), name: uploaded.name || file.name, kind, url: uploaded.url };
      if (kind === 'image') {
        setMedia((current) => [...current, item]);
        return;
      }
      setMedia((current) => [...current, item]);
      fieldEditor.current?.insertFile({ id: item.id, kind, url: item.url, name: item.name });
    } catch {
      toast.error('Não foi possível enviar o arquivo. Tente novamente.');
    } finally {
      finishUpload();
    }
  }

  function addImageAttachment(file?: File) {
    if (!file) return;
    if (!imageFile(file)) {
      toast.error('Use uma imagem JPG, PNG ou WEBP.');
      return;
    }
    setAttachQueue((current) => [...current, file]);
  }

  async function confirmAttach(file: File) {
    setAttachQueue((current) => current.slice(1));
    const stored = await storedImage(file, saveJournalInline);
    if (!stored) return;
    fieldEditor.current?.insertImage(stored);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) onCoverFile(file);
  }

  function chooseCategory(next: JournalCategory) {
    setCategory(next);
    setCategoryOpen(false);
    if (categoryLocksDate(next)) setDate(todayInput());
  }

  function draftPayload(status: JournalStatus) {
    return {
      title: title.trim() || (status === 'draft' ? 'Sem título' : title),
      content,
      category,
      cover,
      date,
      author: (article?.author || actor().name || authorName).trim(),
      authorId: article?.authorId || actor().id,
      status,
      pinned,
      media,
    };
  }

  function saveQuietDraft() {
    if (savedOnClose.current || !canAutosave || !dirty) return;
    savedOnClose.current = true;
    try {
      saveJournalArticle(draftPayload('draft'), article?.id);
      toast.success('Rascunho salvo.');
    } catch {
      savedOnClose.current = false;
      toast.error('Não foi possível guardar o rascunho.');
    }
  }

  function publish(status: JournalStatus) {
    if (status === 'draft' && !canAutosave) return;
    if (!title.trim() || !hasBody || !authorName.trim() || !date) {
      toast.error('Preencha título, descrição e categoria.');
      return;
    }
    savedOnClose.current = true;
    try {
      const result = saveJournalArticle(draftPayload(status), article?.id);
      if (result.replacedId) toast.success('Publicação salva. A mais antiga saiu do destaque.');
      else toast.success(status === 'draft' ? 'Rascunho salvo.' : 'Publicação salva.');
      onOpenChange(false);
    } catch {
      savedOnClose.current = false;
      toast.error('Não foi possível salvar. A imagem pode ter ficado grande demais.');
    }
  }

  function activateField(which: 'title' | 'body', fromPointer: boolean) {
    if (!fromPointer && !allowGrow.current) return;
    setGrown(which);
    const node = document.querySelector(which === 'title' ? '.journal-sheet .journal-title' : '.journal-sheet .journal-desc');
    if (node instanceof HTMLElement) revealJournalField(node);
  }

  const libraryItems = covers
    .map((item, index) => ({ ...item, name: `Imagem ${index + 1}` }))
    .filter((item) => item.name.toLowerCase().includes(libraryQuery.trim().toLowerCase()));

  function overlayOpen(event: { target: EventTarget | null; detail?: { originalEvent?: Event } }) {
    if (coverFile || inlineFile || attachFile || audioFile) return true;
    const original = event.detail?.originalEvent?.target;
    const node = original instanceof Element ? original : event.target instanceof Element ? event.target : null;
    return Boolean(node?.closest('[data-journal-overlay]'));
  }

  const previewArticle = {
    title: title || 'Título da publicação',
    content,
    category,
    cover,
    media,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="bg-slate-900/25 backdrop-blur-md"
        showCloseButton={false}
        className="!fixed !flex max-h-[min(720px,calc(100dvh-1rem))] w-[min(840px,calc(100%-2rem))] max-w-none !flex-col gap-0 !overflow-hidden rounded-[28px] border border-[#e8e4f4] bg-white p-0 shadow-[0_30px_70px_-20px_rgba(31,27,46,0.45),0_0_0_1px_#e8e4f4] sm:max-w-[840px]"
        onPointerDown={(event) => {
          const target = event.target as HTMLElement | null;
          if (categoryOpen && !target?.closest('[data-category-menu]')) setCategoryOpen(false);
          if (filesMenu && !target?.closest('[data-journal-files], [data-composer-menu]')) setFilesMenu(null);
        }}
        onEscapeKeyDown={(event) => {
          if (filesMenu) {
            event.preventDefault();
            setFilesMenu(null);
            return;
          }
          if (library) {
            event.preventDefault();
            setLibrary(false);
            return;
          }
          if (writing) {
            event.preventDefault();
            setWriting(false);
            return;
          }
          if (coverFile || inlineFile || attachFile || audioFile) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (overlayOpen(event)) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (overlayOpen(event)) {
            event.preventDefault();
            return;
          }
          saveQuietDraft();
        }}
      >
        <div className="relative shrink-0 px-[26px] pt-[22px] pb-1.5">
          <DialogTitle className="text-[22px] font-bold tracking-tight text-[#1f1b2e]">{article ? 'Editar publicação' : 'Nova publicação'}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#6b6682]">Título, conteúdo, categoria e materiais da notícia. A imagem de capa é opcional.</DialogDescription>
          <button type="button" aria-label="Fechar" onClick={() => onOpenChange(false)} className="absolute top-4 right-4 grid h-8 w-8 place-items-center rounded-full text-[20px] leading-none text-[#8a85a0] transition hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
        </div>

        {preview ? (
          <div className="journal-sheet min-h-0 flex-1 px-[26px] py-3">
            <div className="rounded-[22px] border border-[#E5DDF8] bg-white p-3.5 shadow-[0_10px_28px_rgba(70,0,243,0.06)]">
              <JournalCover article={previewArticle} />
              <h3 className="mt-3.5 text-[17px] font-semibold leading-snug text-[#1A1428]">{previewArticle.title}</h3>
              <JournalRichText content={content} media={media} className="mt-2 space-y-2 text-[13px] leading-5 text-[#625C70]" />
              <p className="mt-3 text-[12.5px] text-[#948D9E]">{new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })} · {readingMinutes(content || 'texto')} min</p>
              <p className="mt-3 text-[13.5px] font-semibold text-[#3600C2]">{authorName}</p>
            </div>
            {looseMedia.length > 0 ? <div className="mt-3 space-y-2"><AttachedMedia items={looseMedia} /></div> : null}
            <button type="button" onClick={() => setPreview(false)} className="mt-4 h-10 rounded-full px-4 text-sm font-semibold text-[#3600C2] hover:bg-[#EDE7FE]">Voltar à edição</button>
          </div>
        ) : (
          <div className="journal-sheet min-h-0 flex-1 px-[26px] pt-2.5 pb-3">
            <label className="mt-1 block">
              <span className="mb-1.5 block text-[13.5px] font-semibold text-[#1f1b2e]">Título</span>
              <span className="relative block">
                <textarea value={title} maxLength={TITLE_LIMIT} rows={2} onChange={(event) => setTitle(event.target.value.slice(0, TITLE_LIMIT))} onPointerDown={() => activateField('title', true)} onFocus={() => activateField('title', false)} onBlur={() => setGrown((current) => current === 'title' ? null : current)} placeholder="Digite o título da publicação…" className={cn('journal-title block w-full resize-none rounded-2xl border-[1.5px] border-[#d9ccff] bg-[#fbf9ff] px-3.5 pt-[13px] pb-6 text-sm leading-snug text-[#1f1b2e] outline-none transition placeholder:text-[#b4b0c6] focus:border-[#9b82ff] focus:bg-white focus:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)]', grown === 'title' && 'open')} />
                <span className="pointer-events-none absolute right-3.5 bottom-2 text-[11.5px] text-[#8a85a0]">{title.length}/{TITLE_LIMIT}</span>
              </span>
            </label>
            <div className="mt-3">
              <span className="mb-1.5 flex items-center text-[13.5px] font-semibold text-[#1f1b2e]">
                Descrição
                <span className="flex-1" />
                <button type="button" aria-pressed={writing} aria-label="Ampliar descrição" onClick={() => setWriting(true)} className="grid h-[26px] w-[26px] place-items-center rounded-lg text-[#6644e0] hover:bg-[#f6f3ff]">
                  <Maximize2 className="h-4 w-4" />
                </button>
              </span>
              {writing ? <div className="h-[88px] rounded-2xl border-[1.5px] border-transparent" /> : (
                <DescriptionBalloon ref={fieldEditor} pieces={pieces} plainLength={plainLength} open={grown === 'body'} onActivate={(fromPointer) => activateField('body', fromPointer)} onDeactivate={() => setGrown((current) => current === 'body' ? null : current)} onPieces={acceptPieces} onImageFile={queueInline} onAttachment={attachDescriptionFile} />
              )}
            </div>
            <div className="mt-3.5 flex flex-col gap-3 sm:flex-row">
              <div className="relative min-w-0 flex-1" data-category-menu>
                <button type="button" aria-expanded={categoryOpen} onClick={() => setCategoryOpen((current) => !current)} className="flex h-[42px] w-full items-center gap-2.5 rounded-full border-[1.5px] border-[#d9ccff] bg-white px-4 text-left text-sm transition hover:border-[#9b82ff]">
                  <span className={cn('h-[9px] w-[9px] shrink-0 rounded-full', dot[category])} />
                  <span className="min-w-0 flex-1 truncate">{categoryLabel(category)}</span>
                  <ChevronDown className="h-4 w-4 text-[#8a85a0]" />
                </button>
                {categoryOpen ? (
                  <div className="absolute z-20 mt-1 w-full rounded-2xl border border-[#d9ccff] bg-white p-1 shadow-[0_12px_32px_rgba(70,0,243,0.12)]">
                    {JOURNAL_CATEGORIES.map((item) => (
                      <button key={item.id} type="button" onClick={() => chooseCategory(item.id)} className={cn('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm', category === item.id && categoryTone[item.id].badge)}>
                        <span className={cn('h-[9px] w-[9px] rounded-full', dot[item.id])} />
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <label className={cn('relative flex h-[42px] w-full items-center justify-between rounded-full border-[1.5px] border-[#d9ccff] bg-white px-4 text-sm text-[#6b6682] transition hover:border-[#9b82ff] sm:w-[200px]', dateLocked && 'bg-[#fbf9ff]')}>
                <Calendar className="pointer-events-none absolute right-4 h-4 w-4 text-[#8a85a0]" />
                <input type="date" value={date} min={date < todayInput() ? date : todayInput()} disabled={dateLocked} onChange={(event) => { const next = event.target.value; const kept = article && !categoryLocksDate(article.category) ? toInputDate(article.date) : ''; const fallback = kept && kept < todayInput() ? kept : todayInput(); if (!next || (next < todayInput() && next !== kept)) { setDate(fallback); return; } setDate(next); }} aria-label="Data" title={dateLocked ? 'Nesta categoria a data fica no dia de hoje.' : 'A data não pode ser anterior a hoje.'} className="h-full w-full bg-transparent pr-7 text-sm text-[#6b6682] outline-none disabled:cursor-not-allowed [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:h-4 [&::-webkit-calendar-picker-indicator]:w-4 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0" />
              </label>
            </div>
            <div className="mt-3">
              <span className="mb-1.5 flex items-center text-[13.5px] font-semibold text-[#1f1b2e]">Imagem de capa<span className="flex-1" /><button type="button" onClick={() => { setLibraryPick(cover.startsWith('lib:') ? cover.slice(4) : null); setLibraryQuery(''); setLibrary(true); }} className="rounded-full px-2 py-1 text-xs font-semibold text-[#6644e0] hover:bg-[#f6f3ff]">Biblioteca</button></span>
              <div onDragOver={(event) => event.preventDefault()} onDrop={onDrop} className={cn('flex h-[74px] items-center gap-3.5 rounded-2xl border-[1.5px] px-4', coverUrl ? 'border-solid border-[#d9ccff] bg-white' : 'cursor-pointer border-dashed border-[#d9ccff] bg-[#fbf9ff] hover:border-[#9b82ff] hover:bg-[#f6f3ff]')} onClick={() => { if (Date.now() < skipCover.current || coverUrl) return; coverInput.current?.click(); }}>
                {coverUrl ? (
                  <>
                    <button type="button" onClick={() => coverInput.current?.click()} className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
                      <img src={coverUrl} alt="Pré-visualização da capa" className="h-[52px] w-[52px] shrink-0 rounded-xl object-cover" />
                      <span className="min-w-0"><b className="block truncate text-[13px] font-semibold">Capa selecionada</b><small className="text-[11.5px] text-[#8a85a0]">Clique para trocar · JPG, PNG ou WEBP</small></span>
                    </button>
                    <button type="button" aria-label="Remover imagem" onClick={() => setCover('')} className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[#fbf9ff] text-lg text-[#8a85a0] hover:bg-[#fff1f1] hover:text-[#e5484d]">×</button>
                  </>
                ) : (
                  <>
                    <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[#6644e0]"><ImageIcon className="h-[18px] w-[18px]" /></span>
                    <span><b className="block text-[13px] font-semibold">Arraste uma imagem aqui ou clique para selecionar</b><small className="text-[11.5px] text-[#8a85a0]">Formatos: JPG, PNG, WEBP • Tamanho máximo: 5MB</small></span>
                  </>
                )}
              </div>
              <input id="capa-da-noticia" ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void onCoverFile(file); }} />
            </div>
            {looseMedia.length > 0 ? <div className="mt-3"><AttachedMedia items={looseMedia} onRemove={(id) => setMedia((current) => current.filter((file) => file.id !== id))} /></div> : null}
          </div>
        )}
        {upload && !writing ? (
          <div className="shrink-0 px-[26px] pt-2">
            <p className="mb-1 text-xs text-[#8A7C98]">Enviando {upload.label} {Math.round(upload.ratio * 100)}%</p>
            <div className="h-1 overflow-hidden rounded-full bg-[#EDE7FE]"><div className="h-full bg-[#4600F3]" style={{ width: `${Math.max(4, Math.round(upload.ratio * 100))}%` }} /></div>
          </div>
        ) : null}
        {preview ? null : (
          <>
            <div className="relative z-30 flex shrink-0 items-center gap-2.5 border-t border-[#e8e4f4] bg-white px-[26px] py-3.5 pb-[18px]">
              <button type="button" ref={filesButton} data-journal-files aria-label="Adicionar conteúdo" aria-expanded={Boolean(filesMenu)} onClick={toggleFilesMenu} className={cn('inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-[#4a4560] shadow-[5px_5px_12px_#d8d2ee,-4px_-4px_10px_#fff,0_0_0_1px_#e8e4f4] transition hover:text-[#4f33b8]', filesMenu && 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]')}>
                <Paperclip className="h-[17px] w-[17px]" /> Arquivos
              </button>
              {canAutosave ? <button type="button" onClick={() => publish('draft')} className="h-11 rounded-full px-3.5 text-sm font-semibold text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">Rascunho</button> : null}
              <span className="flex-1" />
              <span className="group relative">
                <button type="button" aria-pressed={pinned} aria-label={pinned ? 'Fixada como destaque' : 'Fixar como destaque'} onClick={() => setPinned((current) => !current)} className={cn('grid h-11 w-11 place-items-center rounded-full transition', pinned ? 'bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)]' : 'bg-white text-[#6b6682] shadow-[5px_5px_12px_#d8d2ee,-4px_-4px_10px_#fff,0_0_0_1px_#e8e4f4] hover:text-[#6644e0]')}>
                  <Pin className="h-[18px] w-[18px]" />
                </button>
                <span role="tooltip" className="pointer-events-none invisible absolute right-0 bottom-[calc(100%+12px)] z-20 w-[min(300px,78vw)] translate-y-1.5 rounded-[14px] bg-[#1f1b2e] px-3.5 py-3 text-[12.5px] leading-snug text-white opacity-0 shadow-[0_16px_32px_-12px_rgba(31,27,46,0.5)] transition group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
                  <b className="mb-1 block text-[13px]">{pinned ? 'Fixada como destaque' : 'Fixar como destaque'}</b>
                  É possível manter até três publicações fixadas. Ao atingir esse limite, a publicação fixada há mais tempo será desafixada automaticamente. Para escolher qual será removida, desafixe-a manualmente antes de fixar uma nova.
                  <span className="absolute top-full right-[11px] border-[7px] border-transparent border-t-[#1f1b2e]" />
                </span>
              </span>
              <button type="button" aria-label="Pré-visualizar" onClick={() => { setFilesMenu(null); setGrown(null); setWriting(false); setPreview(true); }} className="grid h-11 w-11 place-items-center rounded-full bg-white text-[#6b6682] shadow-[5px_5px_12px_#d8d2ee,-4px_-4px_10px_#fff,0_0_0_1px_#e8e4f4] transition hover:text-[#6644e0]">
                <Eye className="h-[18px] w-[18px]" />
              </button>
              <button type="button" onClick={() => publish('published')} className="inline-flex h-11 items-center gap-2 rounded-full bg-[#2b62e8] px-[22px] text-[15px] font-bold text-white shadow-[0_10px_20px_-10px_rgba(43,98,232,0.8)] transition hover:brightness-110">
                <Send className="h-[17px] w-[17px]" /> Publicar
              </button>
            </div>
            <input ref={audioInput} type="file" multiple accept="audio/*" className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; files.forEach((file) => { if (file.size > AUDIO_MAX) { toast.error('O áudio passa de 80 MB.'); return; } setAudioQueue((current) => [...current, file]); }); }} />
            <input ref={videoInput} type="file" multiple accept="video/*" className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; files.forEach((file) => { if (classifyFile(file) === 'video') attachDescriptionFile(file); else toast.error('Escolha um arquivo de vídeo.'); }); }} />
            <input ref={imageInput} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; files.forEach((file) => addImageAttachment(file)); }} />
            <input ref={documentInput} type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; files.forEach((file) => attachDescriptionFile(file)); }} />
          </>
        )}
        <div aria-hidden={!library} className={cn('absolute inset-0 z-10 flex flex-col bg-white transition duration-300', library ? 'visible translate-y-0 opacity-100' : 'pointer-events-none invisible translate-y-4 opacity-0')}>
          <div className="flex items-center gap-2.5 px-[26px] pt-5 pb-2.5">
            <h2 className="flex-1 text-[19px] font-bold tracking-tight">Biblioteca de imagens</h2>
            <button type="button" aria-label="Fechar biblioteca" onClick={() => setLibrary(false)} className="grid h-8 w-8 place-items-center rounded-full text-[20px] text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 px-[26px] pt-1 pb-2">
            <label className="flex h-[42px] min-w-[180px] flex-1 items-center gap-2 rounded-full border-[1.5px] border-[#d9ccff] bg-[#fbf9ff] px-3.5 text-[#8a85a0] focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)]">
              <Search className="h-4 w-4 shrink-0" />
              <input value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder="Buscar imagem…" autoComplete="off" className="min-w-0 flex-1 bg-transparent text-sm text-[#1f1b2e] outline-none" />
            </label>
            <button type="button" onClick={() => coverInput.current?.click()} className="inline-flex h-[42px] items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-[#d9ccff] bg-[#f6f3ff] px-4 text-[13px] font-semibold text-[#6644e0] hover:border-[#9b82ff] hover:bg-[#ece6ff]">
              <Upload className="h-4 w-4" /> Enviar nova
            </button>
          </div>
          <div className="journal-sheet grid min-h-0 flex-1 content-start grid-cols-2 gap-3 overflow-y-auto px-[26px] py-2 sm:grid-cols-4">
            {covers.length === 0 ? <p className="col-span-full py-8 text-center text-[13.5px] text-[#8a85a0]">Nenhuma imagem salva ainda. Envie uma para reutilizar nas próximas publicações.</p> : libraryItems.length === 0 ? <p className="col-span-full py-8 text-center text-[13.5px] text-[#8a85a0]">Nenhuma imagem encontrada.</p> : libraryItems.map((item) => (
              <div key={item.id} className="relative">
                <button type="button" onClick={() => { setLibraryPick(item.id); setCover(`lib:${item.id}`); setLibrary(false); }} className={cn('relative block w-full overflow-hidden rounded-2xl text-left shadow-[0_0_0_1px_#e8e4f4] transition hover:-translate-y-0.5 hover:shadow-[0_10px_20px_-10px_#d8d2ee,0_0_0_1px_#d9ccff]', libraryPick === item.id && 'shadow-[0_0_0_2.5px_#6644e0]')}>
                  <img src={photoSrc(item.url)} alt="" className="aspect-[4/3] w-full object-cover" />
                  <span className="block truncate px-2.5 py-2 text-xs font-semibold text-[#4a4560]">{item.name}</span>
                  {libraryPick === item.id ? <span className="absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-[#6644e0] text-[13px] text-white shadow-[0_6px_12px_-4px_rgba(102,68,224,0.7)]">✓</span> : null}
                </button>
                <button type="button" aria-label="Excluir imagem da biblioteca" className="absolute top-2 left-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[#9D174D] shadow" onClick={() => { if (!window.confirm('Tem certeza que deseja excluir esta imagem da biblioteca?')) return; deleteJournalCover(item.id); if (cover === `lib:${item.id}`) setCover(''); if (libraryPick === item.id) setLibraryPick(null); }}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2.5 border-t border-[#e8e4f4] px-[26px] py-3.5 pb-[18px]">
            <small className="flex-1 text-[12.5px] text-[#8a85a0]">{libraryPick ? (libraryItems.find((item) => item.id === libraryPick)?.name ?? 'Imagem selecionada') : 'Selecione uma imagem'}</small>
            <button type="button" onClick={() => setLibrary(false)} className="h-11 rounded-full px-4 text-sm font-semibold text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">Cancelar</button>
            <button type="button" disabled={!libraryPick} onClick={() => { if (!libraryPick) return; setCover(`lib:${libraryPick}`); setLibrary(false); }} className="h-11 rounded-full bg-[#2b62e8] px-[22px] text-[14.5px] font-bold text-white shadow-[0_10px_20px_-10px_rgba(43,98,232,0.8)] disabled:cursor-not-allowed disabled:bg-[#b9c9f5] disabled:shadow-none">Usar imagem</button>
          </div>
        </div>
        {audioFile ? createPortal(
          <AudioTrim
            file={audioFile}
            onCancel={() => setAudioQueue((current) => current.slice(1))}
            onConfirm={(file, clip) => {
              setAudioQueue((current) => current.slice(1));
              beginUpload('áudio');
              void uploadMedia(file, (ratio) => setUpload({ label: 'áudio', ratio })).then((uploaded) => {
                const item: JournalMedia = { id: generateId(), name: file.name || 'audio', kind: 'audio', url: uploaded.url, start: clip.start, duration: clip.duration };
                setMedia((current) => [...current, item]);
                fieldEditor.current?.insertFile({ id: item.id, kind: 'audio', url: item.url, name: item.name, start: clip.start, duration: clip.duration });
              }).catch(() => {
                toast.error('Não foi possível enviar o áudio. Tente novamente.');
              }).finally(() => finishUpload());
            }}
          />,
          document.body,
        ) : null}
        {coverFile ? createPortal(
          <ImageCrop file={coverFile} banner darken onCancel={() => setCoverFile(null)} onConfirm={(file) => void confirmCover(file)} />,
          document.body,
        ) : null}
        {inlineFile ? createPortal(
          <ImageCrop key={`${inlineFile.name}-${inlineFile.size}-${inlineFile.lastModified}-${inlineQueue.length}`} file={inlineFile} onCancel={() => setInlineQueue((current) => current.slice(1))} onConfirm={(file) => void confirmInline(file)} />,
          document.body,
        ) : null}
        {attachFile ? createPortal(
          <ImageCrop key={`${attachFile.name}-${attachFile.size}-${attachFile.lastModified}-${attachQueue.length}`} file={attachFile} onCancel={() => setAttachQueue((current) => current.slice(1))} onConfirm={(file) => void confirmAttach(file)} />,
          document.body,
        ) : null}
        {filesMenu ? createPortal(
          <div data-composer-menu data-journal-overlay className="composer-pop pointer-events-auto fixed z-[80] flex flex-col overflow-y-auto overscroll-contain rounded-[22px] bg-white p-3 shadow-[0_8px_20px_rgba(31,27,46,0.08),0_0_0_1px_#ece8f4]" style={{ top: filesMenu.top, bottom: filesMenu.bottom, left: filesMenu.left, width: filesMenu.width, maxHeight: filesMenu.maxHeight, pointerEvents: 'auto' }}>
            <div role="menu" aria-label="Adicionar conteúdo" className="flex flex-col gap-[7px]">
              <FileChoice icon={ImagePlus} label="Foto" onClick={() => { openFile(imageInput.current); setFilesMenu(null); }} />
              <FileChoice icon={Video} label="Vídeo" onClick={() => { openFile(videoInput.current); setFilesMenu(null); }} />
              <FileChoice icon={AudioLines} label="Áudio" onClick={() => { openFile(audioInput.current); setFilesMenu(null); }} />
              <FileChoice icon={FileText} label="Documento" onClick={() => { openFile(documentInput.current); setFilesMenu(null); }} />
            </div>
          </div>,
          document.body,
        ) : null}
        {writing && !preview ? (
          <div className="absolute inset-x-0 top-0 bottom-[76px] z-20 flex flex-col bg-white px-[26px] py-4" role="dialog" aria-label="Descrição ampliada">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-[15px] font-semibold text-[#241B33]">Descrição</p>
              <button type="button" aria-label="Reduzir descrição" onClick={() => setWriting(false)} className="grid h-8 w-8 place-items-center rounded-full text-[#3600C2] hover:bg-[#EDE7FE]"><Minimize2 className="h-4 w-4" /></button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <DescriptionBalloon ref={fieldEditor} expanded pieces={pieces} plainLength={plainLength} onPieces={acceptPieces} onImageFile={queueInline} onAttachment={attachDescriptionFile} />
            </div>
            {upload ? (
              <div className="shrink-0 pt-3">
                <p className="mb-1 text-xs text-[#8A7C98]">Enviando {upload.label} {Math.round(upload.ratio * 100)}%</p>
                <div className="h-1 overflow-hidden rounded-full bg-[#EDE7FE]"><div className="h-full bg-[#4600F3]" style={{ width: `${Math.max(4, Math.round(upload.ratio * 100))}%` }} /></div>
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

const FileChoice: FC<{ icon: FC<{ className?: string }>; label: string; onClick: () => void }> = ({ icon: Icon, label, onClick }) => (
  <button type="button" role="menuitem" onClick={onClick} className="composer-choice flex h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 text-left text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">
    <Icon className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />
    {label}
  </button>
);
