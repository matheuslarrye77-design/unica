import { Emoji } from '@/components/Emoji';
import { Apple, ArrowUp, Car, Clock, Flag, Hash, Heart, ImagePlay, Lightbulb, PawPrint, Plus, Smile, Sticker, Trophy, User, X } from 'lucide-react';
import { useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { MURAL_FIGURINES } from '@/data/muralStickers';
import { fitSticker } from '@/lib/cutout';
import { forgetSticker, listStickers, markStickerUsed, prioritizeSticker, saveSticker, subscribeStickerLibrary, type SavedSticker } from '@/lib/stickers';
import { StickerImage } from './StickerImage';
import { EMOJI_LIBRARY } from '@/data/emojiLibrary';
import { GifPicker } from './GifPicker';

type Panel = 'emoji' | 'sticker' | 'gif' | null;

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const EMOJI_ORDER = ['smileys_emotion', 'hearts', 'people_body', 'animals_nature', 'food_drink', 'activities', 'travel_places', 'objects', 'symbols', 'flags'];
const HEART_EMOJI = ['❤️', '🧡', '💛', '💚', '💙', '🩵', '💜', '🖤', '🤍', '🤎', '🩷', '🩶', '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '♥️', '💌', '❤️‍🔥', '❤️‍🩹', '🫶'];
const CATEGORY_ICON = {
  recent: Clock,
  smileys_emotion: Smile,
  hearts: Heart,
  people_body: User,
  animals_nature: PawPrint,
  food_drink: Apple,
  activities: Trophy,
  travel_places: Car,
  objects: Lightbulb,
  symbols: Hash,
  flags: Flag,
} as const;

function readRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem('unica-emoji-recent') || '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 32) : [];
  } catch {
    return [];
  }
}

function rememberEmoji(emoji: string) {
  const next = [emoji, ...readRecent().filter((item) => item !== emoji)].slice(0, 32);
  localStorage.setItem('unica-emoji-recent', JSON.stringify(next));
}

const EmojiLibrary: FC<{ query: string; onQuery: (value: string) => void; onEmoji: (emoji: string) => void; fill?: boolean }> = ({ query, onQuery, onEmoji, fill = false }) => {
  const [category, setCategory] = useState('smileys_emotion');
  const [recent, setRecent] = useState<string[]>(() => readRecent());
  const needle = fold(query.trim());
  const named = new Map(EMOJI_LIBRARY.flatMap((group) => group.items.map((item) => [item.e, item])));
  const hearts = { id: 'hearts', label: 'Corações', items: HEART_EMOJI.map((emoji) => named.get(emoji) ?? { e: emoji, n: 'coração', s: 'coracao heart' }) };
  const ordered = EMOJI_ORDER.map((id) => (id === 'hearts' ? hearts : EMOJI_LIBRARY.find((group) => group.id === id))).filter((group): group is (typeof EMOJI_LIBRARY)[number] => !!group);
  const tabs = [{ id: 'recent', label: 'Recentes' }, ...ordered];
  const active = ordered.find((group) => group.id === category) ?? ordered[0];
  const items = needle
    ? EMOJI_LIBRARY.flatMap((group) => group.items.filter((item) => item.s.includes(needle) || item.e.includes(query.trim())))
    : category === 'recent'
      ? recent.map((emoji) => named.get(emoji) ?? { e: emoji, n: emoji, s: '' })
      : active?.items ?? [];
  return (
    <div className={fill ? 'flex h-full min-h-0 flex-col' : 'flex h-[340px] flex-col'}>
      <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Buscar Emoji" aria-label="Buscar emoji" className="mb-2 h-9 w-full shrink-0 rounded-full bg-[#F2F2F4] px-4 text-[14px] text-[#1F1B2E] outline-none placeholder:text-[#8E8E93]" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.length ? (
          <div className="grid grid-cols-8 gap-0.5">
            {items.map((item) => (
              <button key={`${category}-${item.e}`} type="button" title={item.n} aria-label={item.n} className="grid aspect-square place-items-center rounded-lg hover:bg-[#F2F2F4]" onClick={() => { rememberEmoji(item.e); setRecent(readRecent()); onEmoji(item.e); }}>
                <Emoji emoji={item.e} className="h-8 w-8" />
              </button>
            ))}
          </div>
        ) : <p className="px-1 py-6 text-center text-[13px] text-[#8E8E93]">{category === 'recent' && !needle ? 'Nenhum emoji usado recentemente' : 'Nenhum emoji encontrado'}</p>}
      </div>
      {needle ? null : (
        <div className="mt-1 flex shrink-0 items-center justify-between border-t border-[#ECECF1] pt-1">
          {tabs.map((tab) => {
            const Icon = CATEGORY_ICON[tab.id as keyof typeof CATEGORY_ICON] ?? Smile;
            const on = tab.id === category;
            return (
              <button key={tab.id} type="button" aria-label={tab.label} aria-pressed={on} className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${on ? 'bg-[#E8E8ED] text-[#1C1C1E]' : 'text-[#8E8E93] hover:bg-[#F2F2F4]'}`} onClick={() => { setCategory(tab.id); onQuery(''); }}>
                <Icon className="h-[16px] w-[16px]" strokeWidth={1.8} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ComposerExtras: FC<{
  onEmoji: (emoji: string) => void;
  onSticker?: (url: string) => void;
  onGif?: (url: string) => void;
  embedded?: 'emoji' | 'sticker' | 'gif';
  onPicked?: () => void;
  panel?: Panel;
  onPanel?: (panel: Panel) => void;
  hideTrigger?: boolean;
}> = ({ onEmoji, onSticker, onGif, embedded, onPicked, panel: panelProp, onPanel, hideTrigger = false }) => {
  const [localPanel, setLocalPanel] = useState<Panel>(embedded ?? null);
  const controlled = panelProp !== undefined;
  const panel = embedded ?? (controlled ? panelProp : localPanel);
  function setPanel(next: Panel) {
    if (!controlled) setLocalPanel(next);
    onPanel?.(next);
  }
  const [emojiQuery, setEmojiQuery] = useState('');
  const [savedStickers, setSavedStickers] = useState<SavedSticker[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [editing, setEditing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);

  useEffect(() => subscribeStickerLibrary(setSavedStickers), []);

  const active = panel;

  useEffect(() => {
    if (active !== 'sticker') return;
    let current = true;
    listStickers().then((items) => { if (current) setSavedStickers(items); }).catch(() => { if (current) setUploadError('Não foi possível carregar suas figurinhas.'); });
    return () => { current = false; };
  }, [active]);

  async function uploadSticker(file: File | undefined) {
    if (!file || uploading) return;
    setUploadError('');
    const looksLikeImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name);
    if (!looksLikeImage) {
      setUploadError('Escolha uma imagem.');
      return;
    }
    setUploading(true);
    try {
      const ready = await fitSticker(file).catch(() => file);
      const sticker = await saveSticker(ready);
      setSavedStickers((current) => [sticker, ...current.filter((item) => item.id !== sticker.id)]);
      onSticker?.(sticker.url);
      setPanel(null);
      onPicked?.();
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const unreadable = /canvas|png|decode|empty/i.test(code);
      setUploadError(unreadable ? 'Não foi possível abrir essa imagem.' : code === 'limit' ? 'Você chegou ao limite de 40 figurinhas salvas.' : code === 'file' ? 'Essa imagem não coube no envio. Tente uma menor.' : 'Não foi possível salvar a figurinha.');
    } finally {
      setUploading(false);
    }
  }

  function placeBox() {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(360, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const openAbove = below < 320 && above > below;
    setBox({
      top: openAbove ? undefined : rect.bottom + 8,
      bottom: openAbove ? window.innerHeight - rect.top + 8 : undefined,
      left,
      width,
      maxHeight: Math.min(360, Math.max(0, openAbove ? above : below)),
    });
  }

  function toggle(next: 'emoji' | 'sticker' | 'gif') {
    placeBox();
    setPanel(panel === next ? null : next);
  }

  useEffect(() => {
    if (embedded || !panel) return;
    function place(event?: Event) {
      if (event?.target instanceof Element && event.target.closest('[data-composer-menu]')) return;
      placeBox();
    }
    function outside(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
      if (!target) return;
      if (barRef.current?.contains(target)) return;
      if (target.closest('[data-composer-menu], [data-composer-tool], [data-comment-tool], [data-comment-chat]')) return;
      if (document.activeElement instanceof HTMLElement && document.activeElement.closest('[data-composer-tool], [data-comment-tool]')) document.activeElement.blur();
      setPanel(null);
    }
    place();
    document.addEventListener('mousedown', outside);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [embedded, panel]);

  const body = (
    <>
      {active === 'emoji' ? (
        <EmojiLibrary query={emojiQuery} onQuery={setEmojiQuery} onEmoji={onEmoji} fill />
      ) : null}
      {active === 'sticker' ? (
        <>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => { void uploadSticker(event.target.files?.[0]); event.target.value = ''; }} />
          {uploadError ? <p className="mb-2 px-1 text-center text-[12px] text-[#9D174D]">{uploadError}</p> : null}
          <p className="mb-1 px-1 text-[12px] font-medium text-[#3600C2]">Figurinhas</p>
          <div className="mb-2 grid grid-cols-[repeat(auto-fill,3.5rem)] justify-start gap-1.5">
            {MURAL_FIGURINES.map((item) => (
              <button key={item.id} type="button" aria-label={item.label} className="h-14 w-14 overflow-hidden rounded-xl bg-[#FBF7FD] p-1" onClick={() => { onSticker?.(item.src); setPanel(null); onPicked?.(); }}>
                <img src={item.src} alt="" className="h-12 w-12 object-contain" draggable={false} />
              </button>
            ))}
          </div>
          <div className="mb-2 flex justify-end px-1">
            <button type="button" className="text-[12px] font-semibold text-[#4600F3]" aria-pressed={editing} onClick={() => setEditing((current) => !current)}>{editing ? 'Concluir' : 'Editar'}</button>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,3.5rem)] justify-start gap-1.5">
            <button type="button" disabled={uploading} aria-label="Enviar figurinha" className="grid h-14 w-14 place-items-center rounded-xl border border-dashed border-[#D4C8FC] bg-[#FBF7FD] text-[#4600F3] disabled:opacity-50" onClick={() => fileRef.current?.click()}>
              <Plus className="h-4 w-4" />
            </button>
            {savedStickers.map((item) => (
              <div key={item.id} className="relative h-14 w-14 rounded-xl bg-[#FBF7FD] p-1">
                <StickerImage url={item.url} className="pointer-events-none h-12 w-12 rounded-lg object-contain" />
                {editing ? (
                  <button type="button" aria-label="Colocar figurinha em primeiro" className="absolute left-0.5 top-0.5 z-20 grid h-5 w-5 place-items-center rounded-full bg-white text-[#4600F3] shadow" onClick={() => { void prioritizeSticker(item.url).catch(() => setUploadError('Não foi possível priorizar a figurinha.')); }}>
                    <ArrowUp className="h-3 w-3" />
                  </button>
                ) : (
                  <button type="button" className="absolute inset-0 z-10" aria-label="Minha figurinha" onClick={() => { void markStickerUsed(item.url).catch(() => undefined); onSticker?.(item.url); setPanel(null); onPicked?.(); }} />
                )}
                <button type="button" aria-label="Excluir figurinha" className="absolute right-0.5 top-0.5 z-20 grid h-5 w-5 place-items-center rounded-full bg-white text-[#9D174D] shadow" onClick={() => { void forgetSticker(item.url).then(() => setSavedStickers((current) => current.filter((entry) => entry.url !== item.url))).catch(() => setUploadError('Não foi possível remover a figurinha.')); }}>
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </>
      ) : null}
      {active === 'gif' ? <GifPicker onPick={(url) => { onGif?.(url); setPanel(null); onPicked?.(); }} /> : null}
    </>
  );

  if (embedded) return <div className={embedded === 'gif' || embedded === 'emoji' ? 'flex h-full min-h-0 flex-col' : 'min-w-0'}>{body}</div>;

  return (
    <div className="min-w-0" ref={barRef}>
      {hideTrigger ? null : (
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Emojis" aria-expanded={panel === 'emoji'} className="grid h-9 w-9 place-items-center rounded-full text-[#3600C2] hover:bg-[#F5F1FF]" onClick={() => toggle('emoji')}><Smile className="h-4 w-4" /></button>
        {onSticker ? <button type="button" aria-label="Figurinhas" aria-expanded={panel === 'sticker'} className="grid h-9 w-9 place-items-center rounded-full text-[#3600C2] hover:bg-[#F5F1FF]" onClick={() => toggle('sticker')}><Sticker className="h-4 w-4" /></button> : null}
        {onGif ? <button type="button" aria-label="GIFs" aria-expanded={panel === 'gif'} className="grid h-9 w-9 place-items-center rounded-full text-[#3600C2] hover:bg-[#F5F1FF]" onClick={() => toggle('gif')}><ImagePlay className="h-4 w-4" /></button> : null}
      </div>
      )}
      {panel && box ? createPortal(
        <div data-composer-menu className={`fixed z-[80] flex flex-col overscroll-contain rounded-2xl border border-[#EFE6F4] bg-white p-2 shadow-lg ${panel === 'emoji' ? 'overflow-hidden' : 'overflow-y-auto'}`} style={{ top: box.top, bottom: box.bottom, left: box.left, width: box.width, maxHeight: box.maxHeight, height: panel === 'emoji' ? box.maxHeight : undefined }}>
          {body}
        </div>,
        document.body,
      ) : null}
    </div>
  );
};
