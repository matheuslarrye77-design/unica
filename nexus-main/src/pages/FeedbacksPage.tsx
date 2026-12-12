import { FeedbackDialog } from '@/components/FeedbackDialog';
import { AudioTrim } from '@/components/social/AudioTrim';
import { ComposerExtras } from '@/components/social/ComposerExtras';
import { PageHero } from '@/components/social/LilacWash';
import { WaveAudio } from '@/components/social/WaveAudio';
import { PageFrame } from '@/components/shell/PageFrame';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { uploadMedia } from '@/lib/feed';
import { isLeader, loadFeedback, replyToFeedback, updateFeedbackStatus, type FeedbackItem, type SuggestionAttachment, type SuggestionStatus } from '@/lib/institution';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { actor, useDemoProfile } from '@/lib/session';
import { cn } from '@/lib/utils';
import { ChevronDown, ChevronRight, FileText, Film, Filter, Image as ImageIcon, ImagePlay, MessageSquare, Mic, Paperclip, Plus, Send, Smile, Sticker } from 'lucide-react';
import { usePageSearch } from '@/lib/pageSearch';
import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';

const STATUS: Record<SuggestionStatus, { label: string; dot: string }> = {
  novo: { label: 'Novo', dot: '#d6336c' },
  analise: { label: 'Análise', dot: '#d98a14' },
  respondido: { label: 'Respondido', dot: '#17a58b' },
};
const TYPE_LABEL: Record<FeedbackItem['type'], string> = {
  feedback: 'Feedback',
  sugestao: 'Sugestão de melhoria',
};
const STATUS_FILTERS: { id: SuggestionStatus | 'todos'; label: string; dot: string }[] = [
  { id: 'todos', label: 'Todos', dot: '#7c5cf5' },
  { id: 'novo', label: 'Novo', dot: '#ec6fb0' },
  { id: 'analise', label: 'Análise', dot: '#f2a33a' },
  { id: 'respondido', label: 'Respondido', dot: '#22b8a0' },
];

function initials(name: string) {
  const parts = name.split(' ').filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || 'AN';
}

function whenLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((start - day) / 86_400_000);
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return `Hoje, ${time}`;
  if (diff === 1) return `Ontem, ${time}`;
  return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${time}`;
}

function replyLabel(count: number) {
  return count === 1 ? '1 resposta' : `${count} respostas`;
}

export const FeedbacksPage: FC = () => {
  const demo = useDemoProfile();
  const user = actor();
  const gestao = LOGIN_REQUIRED ? isLeader(user) : demo === 'helena';
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { query, setQuery } = usePageSearch();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<SuggestionStatus | 'todos'>('todos');
  const [authorFilter, setAuthorFilter] = useState('');
  const [period, setPeriod] = useState<'todos' | '7' | '30'>('todos');
  const [openId, setOpenId] = useState<string | null>(null);
  const [statusItem, setStatusItem] = useState<FeedbackItem | null>(null);
  const [savingStatus, setSavingStatus] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const listTicket = useRef(0);
  const filterRef = useRef<HTMLDivElement>(null);

  function holdList() {
    listTicket.current += 1;
  }

  useEffect(() => {
    let active = true;
    const load = (first: boolean) => {
      const ticket = ++listTicket.current;
      if (first) {
        setLoading(true);
        setFailed(false);
      }
      loadFeedback()
        .then((data) => {
          if (!active || ticket !== listTicket.current) return;
          setItems(data.feedback);
          setFailed(false);
        })
        .catch(() => {
          if (active && first) setFailed(true);
        })
        .finally(() => {
          if (active && first) setLoading(false);
        });
    };
    load(true);
    const refresh = () => load(false);
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [demo, gestao]);

  useEffect(() => {
    if (!filtersOpen) return;
    const close = (event: MouseEvent) => {
      if (!filterRef.current?.contains(event.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [filtersOpen]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const author = authorFilter.trim().toLowerCase();
    const limit = period === 'todos' ? null : Date.now() - Number(period) * 86_400_000;
    return items.filter((item) => {
      if (statusFilter !== 'todos' && item.status !== statusFilter) return false;
      if (gestao && author && !(item.anonymous ? 'anônimo' : item.authorName ?? '').toLowerCase().includes(author)) return false;
      if (limit !== null && new Date(item.createdAt).getTime() < limit) return false;
      if (!term) return true;
      return `${item.title} ${item.message}`.toLowerCase().includes(term);
    });
  }, [items, query, statusFilter, authorFilter, period, gestao]);

  function clearFilters() {
    setStatusFilter('todos');
    setAuthorFilter('');
    setPeriod('todos');
    setQuery('');
  }

  async function changeStatus(item: FeedbackItem, status: SuggestionStatus) {
    setStatusItem(null);
    if (!gestao || item.status === status || savingStatus) return;
    setSavingStatus(item.id);
    try {
      const saved = await updateFeedbackStatus(item.id, status);
      holdList();
      setItems((current) => current.map((entry) => (entry.id === item.id ? saved.feedback : entry)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar o status.');
    } finally {
      setSavingStatus(null);
    }
  }

  function openReply(id: string) {
    setOpenId(id);
    window.setTimeout(() => document.getElementById(`resposta-${id}`)?.focus(), 0);
  }

  return (
    <PageFrame>
      <div className="w-full">
        <PageHero
          align="start"
          icon={<MessageSquare className="h-5 w-5" strokeWidth={1.75} />}
          title="Sugestões"
          subtitle="Sua opinião também constrói o nosso futuro. Deixe aqui suas ideias, comentários e sugestões."
          aside={
            <button type="button" onClick={() => setComposer(true)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500">
              <Plus className="h-4 w-4" /> Nova sugestão
            </button>
          }
        />

        <div className="mt-5 flex justify-end px-[3px]">
          <div className="relative" ref={filterRef}>
            <button type="button" className={cn('inline-flex h-[42px] items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-sm font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]', filtersOpen && 'text-[#4f33b8]')} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-haspopup="true">
              <Filter className="h-4 w-4" />
              Filtros
              <span className="inline-flex items-center rounded-full bg-[#f6f3ff] px-3 py-1 text-[12.5px] font-semibold text-[#4f33b8]">{statusFilter === 'todos' ? 'Todos' : STATUS[statusFilter].label}</span>
              <ChevronDown className={cn('h-4 w-4 text-[#8a85a0] transition-transform', filtersOpen && 'rotate-180')} />
            </button>
            {filtersOpen ? (
              <div className="absolute right-0 z-20 mt-2.5 flex w-[236px] flex-col gap-2 rounded-[22px] bg-white p-2.5 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]">
                {STATUS_FILTERS.map((item) => {
                  const count = item.id === 'todos' ? items.length : items.filter((entry) => entry.status === item.id).length;
                  const on = statusFilter === item.id;
                  return (
                    <button key={item.id} type="button" className={cn('flex h-10 items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]', on && 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]')} onClick={() => { setStatusFilter(item.id); setFiltersOpen(false); }}>
                      <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.dot }} />
                      {item.label}
                      <em className={cn('ml-auto grid h-6 min-w-6 place-items-center rounded-xl bg-[#f6f5fa] px-1.5 text-[11.5px] not-italic text-[#8a85a0]', on && 'bg-[#6644e0] text-white')}>{count}</em>
                    </button>
                  );
                })}
                {gestao ? (
                  <>
                    <label className="mt-1 block text-[12px] font-medium text-[#6B5A7A]">
                      Colaborador
                      <input className="mt-1 h-9 w-full rounded-lg border border-[#EFE6F4] bg-white px-2 text-[13px]" value={authorFilter} onChange={(event) => setAuthorFilter(event.target.value)} placeholder="Nome do autor" />
                    </label>
                    <label className="mt-3 block text-[12px] font-medium text-[#6B5A7A]">
                      Período
                      <select className="mt-1 h-9 w-full rounded-lg border border-[#EFE6F4] bg-white px-2 text-[13px]" value={period} onChange={(event) => setPeriod(event.target.value as 'todos' | '7' | '30')}>
                        <option value="todos">Todo o período</option>
                        <option value="7">Últimos 7 dias</option>
                        <option value="30">Últimos 30 dias</option>
                      </select>
                    </label>
                  </>
                ) : null}
                <button type="button" className="mt-1 text-[12px] font-medium text-[#6644e0]" onClick={clearFilters}>Limpar filtros</button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-[18px] px-[3px]">
          {loading ? <p className="rounded-2xl border border-[#EFE6F4] bg-white px-4 py-8 text-center text-sm text-[#8A7C98]">Carregando sugestões...</p> : null}
          {failed ? <p className="rounded-2xl border border-[#F8D0E3] bg-white px-4 py-8 text-center text-sm text-[#9D174D]">Não foi possível carregar as sugestões.</p> : null}
          {!loading && !failed && filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#EFE6F4] bg-white px-4 py-10 text-center">
              <p className="text-sm text-[#8A7C98]">{items.length === 0 ? 'Nenhuma sugestão ainda.' : 'Nenhuma sugestão encontrada para esta busca.'}</p>
              {items.length === 0 ? (
                <Button className="mt-4 rounded-full" onClick={() => setComposer(true)}>Criar a primeira sugestão</Button>
              ) : (
                <button type="button" className="mt-3 text-sm font-medium text-[#4600F3]" onClick={clearFilters}>Limpar pesquisa</button>
              )}
            </div>
          ) : null}
          {!loading && !failed ? filtered.map((item) => {
            const name = item.anonymous ? 'Anônimo' : item.authorName || 'Colaborador';
            const open = openId === item.id;
            const count = item.replies?.length ?? 0;
            return (
              <article key={item.id} className="rounded-[22px] bg-white px-5 py-4 shadow-[10px_10px_24px_#d8d2ee,-6px_-6px_18px_#fff,0_0_0_1px_#e8e4f4]">
                <div className="flex items-start gap-3.5">
                  <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#ece6ff] text-xs font-bold text-[#4f33b8]">{initials(name)}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15px] font-semibold break-words text-[#1f1b2e]">{item.title || item.message}</h3>
                    <p className="mt-1 text-[13px] leading-[1.45] break-words whitespace-pre-wrap text-[#5f5a78]">{item.message}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2">
                      <span className="text-[12.5px] text-[#8a85a0]"><b className="mr-2 font-semibold text-[#4a4560]">{name}</b>{whenLabel(item.createdAt)}</span>
                      <span className="rounded-full bg-[#f6f5fa] px-2.5 py-1 text-[12px] font-semibold text-[#4a4560]">{TYPE_LABEL[item.type] || 'Feedback'}</span>
                      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
                        <div className="relative">
                          {gestao ? (
                            <button
                              type="button"
                              className={cn('inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]', savingStatus === item.id && 'opacity-60')}
                              style={{ color: STATUS[item.status].dot }}
                              onClick={() => setStatusItem(item)}
                              disabled={savingStatus === item.id}
                              aria-label={`Alterar status de ${item.title || 'sugestão'}`}
                            >
                              <i className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[item.status].dot }} />
                              {STATUS[item.status].label}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]" style={{ color: STATUS[item.status].dot }}>
                              <i className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[item.status].dot }} />
                              {STATUS[item.status].label}
                            </span>
                          )}
                        </div>
                        <button type="button" className="rounded-[9px] px-2.5 py-1.5 text-[13px] font-semibold text-[#6644e0] hover:bg-[#f6f3ff]" onClick={() => openReply(item.id)}>Responder</button>
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#8a85a0]">
                          <MessageSquare className="h-3.5 w-3.5" /> {replyLabel(count)}
                        </span>
                        <button type="button" aria-label={open ? 'Fechar' : 'Abrir'} onClick={() => setOpenId(open ? null : item.id)} className="grid h-[30px] w-[30px] place-items-center rounded-full text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">
                          <ChevronRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                {open ? (
                  <div className="mt-3.5 border-t border-[#e8e4f4] pt-3.5">
                    {(item.replies ?? []).map((reply) => {
                      const replyName = reply.authorName || 'Anônimo';
                      return (
                        <div key={reply.id} className="mb-2.5 flex gap-2.5">
                          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{initials(replyName)}</span>
                          <div className="min-w-0 max-w-full rounded-[6px_18px_18px_18px] bg-[#f6f5fa] px-3.5 pt-2 pb-[9px] text-[13px] leading-[1.45] text-[#4a4560]">
                            <b className="block text-[13px] font-bold text-[#1f1b2e]">{replyName} <span className="text-[11.5px] font-normal text-[#8a85a0]">{whenLabel(reply.createdAt)}</span></b>
                            <ReplyBody reply={reply} />
                          </div>
                        </div>
                      );
                    })}
                    <ReplyComposer item={item} onSent={(saved) => { holdList(); setItems((current) => current.map((entry) => (entry.id === item.id ? saved : entry))); }} />
                  </div>
                ) : null}
              </article>
            );
          }) : null}
        </div>
      </div>
      <Dialog open={Boolean(statusItem)} onOpenChange={(open) => { if (!open) setStatusItem(null); }}>
        <DialogContent showCloseButton={false} className="w-[min(420px,calc(100%-2rem))] gap-0 rounded-[22px] border-0 bg-white p-0">
          <div className="flex items-center justify-between px-6 pt-5 pb-2">
            <DialogTitle className="text-lg font-bold text-[#1f1b2e]">Status da sugestão</DialogTitle>
            <button type="button" aria-label="Fechar" onClick={() => setStatusItem(null)} className="grid h-8 w-8 place-items-center rounded-full text-lg text-[#8a85a0] hover:bg-[#f6f3ff]">×</button>
          </div>
          <p className="px-6 text-sm text-[#6b6682]">{statusItem?.title || 'Escolha o novo status.'}</p>
          <div className="flex flex-col gap-2 px-6 py-5">
            {(['analise', 'respondido'] as SuggestionStatus[]).map((status) => (
              <button key={status} type="button" className={cn('flex h-11 items-center gap-2 rounded-2xl px-4 text-left text-sm font-semibold', statusItem?.status === status ? 'bg-blue-600 text-white' : 'bg-white text-[#4a4560] shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')} onClick={() => { if (statusItem) void changeStatus(statusItem, status); }}>
                <i className="h-2 w-2 rounded-full" style={{ background: statusItem?.status === status ? '#fff' : STATUS[status].dot }} />
                {STATUS[status].label}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <FeedbackDialog
        open={composer}
        onOpenChange={(open) => {
          setComposer(open);
          if (!open) {
            void loadFeedback().then((data) => setItems(data.feedback)).catch(() => undefined);
          }
        }}
      />
    </PageFrame>
  );
};

type ReplyFile = SuggestionAttachment & { id: string };
type ReplyPanel = 'emoji' | 'sticker' | 'gif' | null;

function kindOf(file: File): SuggestionAttachment['kind'] {
  const name = file.name.toLowerCase();
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type === 'image/gif' || name.endsWith('.gif')) return 'gif';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name)) return 'image';
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv|3gp|avi|mpeg|mpg)$/i.test(name)) return 'video';
  return 'document';
}

function ReplyBody({ reply }: { reply: FeedbackItem['replies'][number] }) {
  const files = reply.attachments ?? [];
  const stickers = files.filter((file) => file.kind === 'sticker' || file.kind === 'gif');
  const photos = files.filter((file) => file.kind === 'image');
  const videos = files.filter((file) => file.kind === 'video');
  const audios = files.filter((file) => file.kind === 'audio');
  const docs = files.filter((file) => file.kind === 'document');
  return (
    <div className="min-w-0">
      {reply.text ? <p className="whitespace-pre-wrap break-words">{reply.text}</p> : null}
      {stickers.length ? (
        <div className="mt-2 flex w-full flex-wrap gap-2">
          {stickers.map((file) => <img key={file.url} src={file.url} alt={file.kind === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 shrink-0 rounded-xl bg-[#F5F1FF] object-contain" />)}
        </div>
      ) : null}
      {photos.map((file) => <img key={file.url} src={file.url} alt={file.name || 'Foto'} className="mt-2 block h-auto w-full rounded-xl" />)}
      {videos.map((file) => <video key={file.url} src={file.url} controls playsInline preload="metadata" className="mt-2 block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />)}
      {audios.map((file) => <div key={file.url} className="mt-2"><WaveAudio url={file.url} /></div>)}
      {docs.map((file) => <a key={file.url} href={file.url} download={file.name} className="mt-2 inline-flex max-w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-[0_0_0_1px_#e8e4f4]"><FileText className="h-4 w-4 shrink-0 text-[#6644e0]" />{file.name || 'Arquivo'}</a>)}
    </div>
  );
}

function MenuButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 items-center gap-3 rounded-full bg-white px-4 text-left text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">
      <span className="text-[#7c5cf5]">{icon}</span>{label}
    </button>
  );
}

const ReplyComposer: FC<{ item: FeedbackItem; onSent: (item: FeedbackItem) => void }> = ({ item, onSent }) => {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<ReplyFile[]>([]);
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<ReplyPanel>(null);
  const [busy, setBusy] = useState(false);
  const [audio, setAudio] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [menuPlace, setMenuPlace] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    if (!menu && !panel) return;
    function outside(event: MouseEvent) {
      const target = event.target instanceof Node ? event.target : null;
      if (!target || boxRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-composer-menu]')) return;
      setMenu(false);
      setPanel(null);
    }
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [menu, panel]);

  function push(file: ReplyFile) {
    setFiles((current) => {
      if (current.length >= 8) {
        toast.error('É possível anexar até 8 arquivos.');
        return current;
      }
      return [...current, file];
    });
  }

  async function place(file: File, kind: SuggestionAttachment['kind']) {
    const limit = kind === 'video' ? 200 : kind === 'audio' ? 80 : 40;
    if (file.size > limit * 1024 * 1024) {
      toast.error(kind === 'video' ? 'O vídeo passa de 200 MB.' : kind === 'audio' ? 'O áudio passa de 80 MB.' : 'O arquivo passa de 40 MB.');
      return;
    }
    try {
      const uploaded = await uploadMedia(file);
      push({ id: `${Date.now()}-${file.name}`, kind, url: uploaded.url, name: uploaded.name || file.name });
    } catch {
      toast.error('Não foi possível enviar o arquivo.');
    }
  }

  async function onFiles(list: File[]) {
    for (const file of list) {
      const kind = kindOf(file);
      if (kind === 'audio') {
        setAudio(file);
        continue;
      }
      await place(file, kind);
    }
  }

  function choose(accept: string) {
    setMenu(false);
    const input = fileRef.current;
    if (!input) return;
    input.accept = accept;
    input.click();
  }

  function placeMenu() {
    const rect = plusRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 220;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const upward = below < 360 && above > below;
    const maxHeight = Math.min(440, Math.max(180, upward ? above : below));
    const top = upward ? Math.max(8, rect.top - 8 - maxHeight) : rect.bottom + 8;
    setMenuPlace({ top, left, maxHeight });
  }

  function toggleMenu() {
    setPanel(null);
    if (menu) {
      setMenu(false);
      return;
    }
    placeMenu();
    setMenu(true);
  }

  async function toggleRecord() {
    setMenu(false);
    if (recording) {
      recorder.current?.stop();
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
      rec.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 0) setAudio(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      setRecording(false);
      toast.error('Não foi possível gravar o áudio.');
    }
  }

  async function send() {
    const message = text.trim();
    const attachments = files.map(({ kind, url, name }) => ({ kind, url, name }));
    if ((!message && !attachments.length) || busy) return;
    setBusy(true);
    try {
      const saved = await replyToFeedback(item.id, message, attachments);
      setText('');
      setFiles([]);
      setMenu(false);
      setPanel(null);
      onSent(saved.feedback);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar a resposta.');
    } finally {
      setBusy(false);
    }
  }

  const stickers = files.filter((file) => file.kind === 'sticker' || file.kind === 'gif');
  const rest = files.filter((file) => file.kind !== 'sticker' && file.kind !== 'gif');
  const ready = Boolean(text.trim() || files.length);

  return (
    <div ref={boxRef} className="mt-2 w-full">
      {stickers.length ? (
        <div className="mb-2 flex w-full flex-wrap gap-2">
          {stickers.map((file) => (
            <span key={file.id} className="relative h-24 w-24 shrink-0">
              <img src={file.url} alt={file.kind === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" />
              <button type="button" aria-label="Remover" className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white text-sm text-[#1f1b2e]" onClick={() => setFiles((current) => current.filter((entry) => entry.id !== file.id))}>×</button>
            </span>
          ))}
        </div>
      ) : null}
      {rest.map((file) => (
        <div key={file.id} className="relative mb-2">
          {file.kind === 'audio' ? <WaveAudio url={file.url} onRemove={() => setFiles((current) => current.filter((entry) => entry.id !== file.id))} /> : null}
          {file.kind === 'video' ? <video src={file.url} controls playsInline preload="metadata" className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" /> : null}
          {file.kind === 'image' ? <img src={file.url} alt="" className="max-h-40 w-full rounded-xl object-contain" /> : null}
          {file.kind === 'document' ? <span className="inline-flex max-w-full items-center gap-2 rounded-xl bg-white px-3 py-2 pr-8 text-sm shadow-[0_0_0_1px_#e8e4f4]"><FileText className="h-4 w-4 shrink-0 text-[#6644e0]" />{file.name || 'Arquivo'}</span> : null}
          {file.kind === 'audio' ? null : <button type="button" aria-label="Remover" className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white text-sm" onClick={() => setFiles((current) => current.filter((entry) => entry.id !== file.id))}>×</button>}
        </div>
      ))}
      <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => { const picked = [...(event.target.files ?? [])]; event.target.value = ''; void onFiles(picked); }} />
      <div className="relative flex w-full items-center gap-1 rounded-full border-[1.5px] border-[#e6e3f0] bg-white py-1 pr-1.5 pl-1.5 focus-within:border-[#9b82ff] focus-within:shadow-[0_0_0_4px_rgba(124,92,245,.12)]">
        <button ref={plusRef} type="button" aria-label="Anexar" aria-expanded={menu} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#6b6682] hover:bg-[#f6f3ff] hover:text-[#6644e0]" onClick={toggleMenu}>
          <Plus className="h-5 w-5" />
        </button>
        {recording ? (
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 px-2 text-left text-sm font-semibold text-[#e5484d]" onClick={() => recorder.current?.stop()}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#e5484d]" /> Gravando… toque para parar
          </button>
        ) : (
          <input id={`resposta-${item.id}`} value={text} maxLength={10000} placeholder="Escreva sua resposta…" aria-label={`Resposta para ${item.title || 'sugestão'}`} className="min-w-0 flex-1 bg-transparent px-1 text-sm text-[#1f1b2e] outline-none placeholder:text-[#b4b0c6]" onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} />
        )}
        <button type="button" aria-label="Enviar resposta" disabled={!ready || busy || recording} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,.8)] hover:bg-[#4f33b8] disabled:cursor-default disabled:bg-[#d9ccff] disabled:shadow-none" onClick={() => void send()}>
          <Send className="h-[18px] w-[18px]" />
        </button>
      </div>
      {menu && menuPlace ? createPortal(
        <div data-composer-menu className="fixed z-[80] flex w-[220px] flex-col gap-1.5 overflow-y-auto rounded-[22px] bg-white p-2.5 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]" style={{ top: menuPlace.top, left: menuPlace.left, maxHeight: menuPlace.maxHeight }}>
          <MenuButton icon={<Smile className="h-4 w-4" />} label="Emojis" onClick={() => { setMenu(false); setPanel('emoji'); }} />
          <MenuButton icon={<Sticker className="h-4 w-4" />} label="Figurinhas" onClick={() => { setMenu(false); setPanel('sticker'); }} />
          <MenuButton icon={<ImagePlay className="h-4 w-4" />} label="GIFs" onClick={() => { setMenu(false); setPanel('gif'); }} />
          <MenuButton icon={<ImageIcon className="h-4 w-4" />} label="Foto" onClick={() => choose('image/jpeg,image/png,image/webp,image/gif')} />
          <MenuButton icon={<Film className="h-4 w-4" />} label="Vídeo" onClick={() => choose('video/*')} />
          <MenuButton icon={<Mic className="h-4 w-4" />} label="Áudio" onClick={() => choose('audio/*')} />
          <MenuButton icon={<Mic className="h-4 w-4" />} label="Gravar áudio" onClick={() => void toggleRecord()} />
          <MenuButton icon={<FileText className="h-4 w-4" />} label="Documento" onClick={() => choose('.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt')} />
          <MenuButton icon={<Paperclip className="h-4 w-4" />} label="Arquivo" onClick={() => choose('*/*')} />
        </div>,
        document.body,
      ) : null}
      <ComposerExtras
        hideTrigger
        panel={panel}
        onPanel={setPanel}
        onEmoji={(emoji) => setText((current) => `${current}${emoji}`.slice(0, 10000))}
        onSticker={(url) => { push({ id: `stk-${Date.now()}`, kind: 'sticker', url, name: 'Figurinha' }); setPanel(null); }}
        onGif={(url) => { push({ id: `gif-${Date.now()}`, kind: 'gif', url, name: 'GIF' }); setPanel(null); }}
      />
      {audio ? <AudioTrim file={audio} onCancel={() => setAudio(null)} onConfirm={(file) => { setAudio(null); void place(file, 'audio'); }} /> : null}
    </div>
  );
};
