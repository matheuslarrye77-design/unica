import { EmojiText } from '@/components/Emoji';
import { FeedbackDialog } from '@/components/FeedbackDialog';
import { PageFilterButton, PageFilterMenu, PageFilterOption } from '@/components/shell/PageFilter';
import { PageFrame } from '@/components/shell/PageFrame';
import { shownBesideMedia } from '@/components/social/composerBreak';
import { PageHero } from '@/components/social/LilacWash';
import { FeedPhoto, FrameVideo } from '@/components/social/PhotoGallery';
import { WaveAudio } from '@/components/social/WaveAudio';
import { photoSrc } from '@/lib/photoSrc';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { type JournalCommentBlock } from '@/data/journal';
import { canDeleteAnySuggestion, deleteFeedback, isLeader, loadFeedback, peekFeedback, rememberFeedback, replyToFeedback, updateFeedbackStatus, type FeedbackItem, type SuggestionBlock, type SuggestionStatus } from '@/lib/institution';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { usePageSearch } from '@/lib/pageSearchContext';
import { actor, useDemoProfile } from '@/lib/session';
import { cn } from '@/lib/utils';
import { JournalCommentBox } from '@/pages/JournalCommentBox';
import { ChevronRight, ChevronUp, FileText, Headset, MessageSquare, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { toast } from 'sonner';

const DESTINATION: Record<FeedbackItem['destination'], string> = {
  lideranca: 'Gestão',
  plataforma: 'Suporte da plataforma',
};

function fold(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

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
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${date.toLocaleDateString('pt-BR')}, ${time}`;
}

function AnonymousFace({ size }: { size: 40 | 48 }) {
  const icon = size === 48 ? 28 : 24;
  return (
    <span role="img" aria-label="Anônimo" className={cn('grid shrink-0 place-items-center rounded-full bg-[#6d3df0]', size === 48 ? 'h-12 w-12' : 'h-10 w-10')}>
      <svg aria-hidden="true" width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 11h18M6 11l1.6-6.2c.2-.7.8-1 1.5-.8l1.4.5c1 .3 2 .3 3 0l1.4-.5c.7-.2 1.3.1 1.5.8L18 11" />
        <circle cx="7.5" cy="16.5" r="3" />
        <circle cx="16.5" cy="16.5" r="3" />
        <path d="M10.5 16c1-.8 2-.8 3 0" />
      </svg>
    </span>
  );
}

function PersonFace({ name, anonymous, size }: { name: string; anonymous: boolean; size: 40 | 48 }) {
  if (anonymous) return <AnonymousFace size={size} />;
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-full bg-[#8b6cf0] font-bold text-white', size === 48 ? 'h-12 w-12 text-sm' : 'h-10 w-10 text-xs')}>
      {initials(name)}
    </span>
  );
}

function replyLabel(count: number) {
  return count === 1 ? '1 resposta' : `${count} respostas`;
}

function shownStatus(status: string): SuggestionStatus {
  if (status === 'analise') return 'analise';
  if (status === 'resolvido' || status === 'respondido') return 'respondido';
  return 'novo';
}

function blockText(blocks?: SuggestionBlock[]) {
  return (blocks ?? []).flatMap((block) => (block.type === 'text' ? [block.text] : [])).join(' ');
}

function recent(iso: string) {
  const time = Date.parse(iso);
  return Number.isFinite(time) && Date.now() - time < 20000;
}

function mergeSuggestions(remote: FeedbackItem[], local: FeedbackItem[]) {
  const remoteIds = new Set(remote.map((item) => item.id));
  const extras = local.filter((item) => !remoteIds.has(item.id) && recent(item.createdAt));
  const merged = remote.map((item) => {
    const mine = local.find((entry) => entry.id === item.id);
    if (!mine) return item;
    const seen = new Set((item.replies ?? []).map((reply) => reply.id));
    const extraReplies = (mine.replies ?? []).filter((reply) => !seen.has(reply.id) && recent(reply.createdAt));
    if (!extraReplies.length && (mine.replies?.length ?? 0) <= (item.replies?.length ?? 0)) return item;
    if (!extraReplies.length) return item;
    return { ...item, replies: [...(item.replies ?? []), ...extraReplies] };
  });
  return rememberFeedback([...extras, ...merged]);
}

export const FeedbacksPage: FC = () => {
  const demo = useDemoProfile();
  const user = actor();
  const gestao = LOGIN_REQUIRED ? isLeader(user) : demo === 'helena';
  const canChangeStatus = gestao;
  const cached = peekFeedback();
  const [items, setItems] = useState<FeedbackItem[]>(cached ?? []);
  const [loading, setLoading] = useState(!cached);
  const owner = `${demo}:${user.id}`;
  const [failed, setFailed] = useState(false);
  const { query, setQuery } = usePageSearch();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<SuggestionStatus | 'todos'>('todos');
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [statusItem, setStatusItem] = useState<FeedbackItem | null>(null);
  const [savingStatus, setSavingStatus] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const listTicket = useRef(0);
  const filterRef = useRef<HTMLDivElement>(null);

  function holdList() {
    listTicket.current += 1;
  }

  useEffect(() => {
    const next = peekFeedback();
    setItems(next ?? []);
    setLoading(!next);
    setFailed(false);
    setOpenId(null);
    setMenuId(null);
    setStatusItem(null);
    let active = true;
    const load = (first: boolean) => {
      const ticket = ++listTicket.current;
      if (first && !peekFeedback()) {
        setLoading(true);
        setFailed(false);
      }
      loadFeedback()
        .then((data) => {
          if (!active || ticket !== listTicket.current) return;
          setItems((current) => mergeSuggestions(data.feedback, current));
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
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    const created = (event: Event) => {
      const item = (event as CustomEvent<FeedbackItem>).detail;
      if (!item?.id) return;
      holdList();
      setItems((current) => rememberFeedback([item, ...current.filter((entry) => entry.id !== item.id)]));
      setFailed(false);
      setLoading(false);
    };
    window.addEventListener('unica-suggestion', created);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('unica-suggestion', created);
    };
  }, [demo, gestao, owner]);

  useEffect(() => {
    if (!filtersOpen) return;
    const close = (event: MouseEvent) => {
      if (!filterRef.current?.contains(event.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [filtersOpen]);

  useEffect(() => {
    if (!menuId) return;
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-suggestion-menu]')) return;
      setMenuId(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuId]);

  const searched = useMemo(() => {
    const term = fold(query.trim());
    return items.filter((item) => {
      if (!term) return true;
      const replies = (item.replies ?? []).map((reply) => `${reply.authorName ?? 'anonimo'} ${reply.text} ${blockText(reply.blocks)}`).join(' ');
      const haystack = fold(`${item.title ?? ''} ${item.message ?? ''} ${blockText(item.blocks)} ${item.anonymous ? 'anonimo' : item.authorName ?? ''} ${DESTINATION[item.destination] ?? ''} ${TYPE_LABEL[item.type] ?? ''} ${replies}`);
      return haystack.includes(term);
    });
  }, [items, query]);
  const filtered = useMemo(() => {
    return searched
      .filter((item) => statusFilter === 'todos' || shownStatus(item.status) === statusFilter)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [searched, statusFilter]);

  function clearFilters() {
    setStatusFilter('todos');
    setQuery('');
  }

  async function changeStatus(item: FeedbackItem, status: SuggestionStatus) {
    setStatusItem(null);
    if (!canChangeStatus || shownStatus(item.status) === status || savingStatus === item.id) return;
    setSavingStatus(item.id);
    try {
      const saved = await updateFeedbackStatus(item.id, status);
      holdList();
      setItems((current) => rememberFeedback(current.map((entry) => (entry.id === item.id ? saved.feedback : entry))));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar o status.');
    } finally {
      setSavingStatus(null);
    }
  }

  function openReply(id: string) {
    setOpenId(id);
    window.setTimeout(() => document.getElementById(`resposta-${id}`)?.querySelector('textarea')?.focus(), 40);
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
            <PageFilterButton open={filtersOpen} label={statusFilter === 'todos' ? 'Todos' : STATUS[statusFilter].label} onClick={() => setFiltersOpen((open) => !open)} />
            {filtersOpen ? (
              <PageFilterMenu>
                {STATUS_FILTERS.map((item) => {
                  const count = item.id === 'todos' ? searched.length : searched.filter((entry) => shownStatus(entry.status) === item.id).length;
                  return <PageFilterOption key={item.id} label={item.label} count={count} selected={statusFilter === item.id} dot={item.dot} onClick={() => { setStatusFilter(item.id); setFiltersOpen(false); }} />;
                })}
              </PageFilterMenu>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-5 px-[3px]">
          {loading ? <p className="rounded-2xl border border-[#EFE6F4] bg-white px-4 py-8 text-center text-sm text-[#8A7C98]">Carregando sugestões...</p> : null}
          {failed ? <p className="rounded-2xl border border-[#F8D0E3] bg-white px-4 py-8 text-center text-sm text-[#9D174D]">Não foi possível carregar as sugestões.</p> : null}
          {!loading && !failed && filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#EFE6F4] bg-white px-4 py-10 text-center">
              <p className="text-sm text-[#8A7C98]">{items.length === 0 ? 'Nenhuma sugestão ainda.' : 'Nenhuma sugestão encontrada com esses filtros.'}</p>
              {items.length === 0 ? (
                <Button className="mt-4 rounded-full" onClick={() => setComposer(true)}>Criar a primeira sugestão</Button>
              ) : (
                <button type="button" className="mt-3 text-sm font-medium text-[#4600F3]" onClick={clearFilters}>Limpar filtros</button>
              )}
            </div>
          ) : null}
          {!loading && !failed ? filtered.map((item) => {
            const name = item.anonymous ? 'Anônimo' : item.authorName || 'Colaborador';
            const open = openId === item.id;
            const count = item.replies?.length ?? 0;
            const canDelete = item.mine || item.authorId === user.id || canDeleteAnySuggestion(user);
            const status = shownStatus(item.status);
            return (
              <article key={item.id} className="flex flex-col gap-3.5 rounded-2xl bg-white px-6 pt-[22px] pb-2.5 shadow-[0_6px_24px_rgba(60,40,140,.09)]">
                <div className="flex flex-wrap items-center gap-3.5">
                  <PersonFace name={name} anonymous={item.anonymous} size={48} />
                  <div className="min-w-[140px] flex-1">
                    <div className="text-base font-bold text-[#211d35]">{name}</div>
                    <div className="text-[13px] text-[#6b6780]">{whenLabel(item.createdAt)}</div>
                  </div>
                  <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-[9px] text-[13px] font-semibold text-[#3b3552] shadow-[0_4px_14px_rgba(80,50,180,.16)]">
                    <MessageSquare className="h-[15px] w-[15px] text-[#7c5cf0]" strokeWidth={1.8} />
                    {TYPE_LABEL[item.type] || 'Feedback'}
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-[9px] text-[13px] font-semibold text-[#3b3552] shadow-[0_4px_14px_rgba(80,50,180,.16)]">
                    <Headset className="h-[15px] w-[15px] text-[#7c5cf0]" strokeWidth={1.8} />
                    {DESTINATION[item.destination]}
                  </span>
                  {canDelete ? (
                    <div className="relative" data-suggestion-menu>
                      <button type="button" aria-label="Mais opções" aria-expanded={menuId === item.id} className="grid h-[26px] w-[26px] place-items-center rounded-full text-[11px] font-semibold leading-none text-[#6b6780] hover:bg-[#f6f3ff]" onClick={() => setMenuId((current) => current === item.id ? null : item.id)}>•••</button>
                      {menuId === item.id ? (
                        <div className="absolute top-[26px] right-0 z-20 min-w-[140px] rounded-2xl bg-white p-1.5 shadow-[0_8px_24px_rgba(60,40,140,.16)]">
                          <button type="button" className="w-full rounded-xl px-3 py-2 text-left text-[13px] font-semibold text-[#e5484d] hover:bg-[#fff1f2]" onClick={() => { setMenuId(null); if (!window.confirm('Excluir esta sugestão?')) return; void deleteFeedback(item.id).then(() => setItems((current) => rememberFeedback(current.filter((entry) => entry.id !== item.id)))).catch(() => toast.error('Não foi possível excluir.')); }}>Excluir</button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div>
                  {item.title ? <h2 className="mb-2 text-xl font-bold break-words text-[#211d35]"><EmojiText text={item.title} className="h-[1.05em] w-[1.05em]" /></h2> : null}
                  <SuggestionBody item={item} />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-[22px] border-t border-[#e4ddf7] pt-1.5">
                  {canChangeStatus ? (
                    <button
                      type="button"
                      className={cn('inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold shadow-[0_3px_12px_rgba(80,50,180,.16)]', savingStatus === item.id && 'opacity-60')}
                      style={{ color: STATUS[status].dot }}
                      onClick={() => setStatusItem(item)}
                      disabled={savingStatus === item.id}
                      aria-label={`Alterar status de ${item.title || 'sugestão'}`}
                    >
                      <i className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[status].dot }} />
                      {STATUS[status].label}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold shadow-[0_3px_12px_rgba(80,50,180,.16)]" style={{ color: STATUS[status].dot }}>
                      <i className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[status].dot }} />
                      {STATUS[status].label}
                    </span>
                  )}
                  <button type="button" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#4a00f0]" onClick={() => openReply(item.id)}>Responder</button>
                  <button type="button" aria-expanded={open} aria-label={open ? 'Fechar respostas' : 'Abrir respostas'} onClick={() => setOpenId(open ? null : item.id)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#6b6780]">
                    <MessageSquare className="h-4 w-4" strokeWidth={1.8} />
                    {replyLabel(count)}
                    {open ? <ChevronUp className="h-4 w-4" strokeWidth={1.8} /> : <ChevronRight className="h-4 w-4" strokeWidth={1.8} />}
                  </button>
                </div>
                {open ? (
                  <div className="flex flex-col gap-3 pb-1">
                    {(item.replies ?? []).map((reply) => {
                      const replyAnonymous = !reply.authorName;
                      const replyName = reply.authorName || 'Anônimo';
                      return (
                        <div key={reply.id} className="flex gap-3">
                          <PersonFace name={replyName} anonymous={replyAnonymous} size={40} />
                          <div className="min-w-0 flex-1 rounded-[4px_16px_16px_16px] bg-[#f6f4fb] px-[18px] py-3 text-sm leading-[1.45] text-[#211d35]">
                            <b className="block text-sm font-bold text-[#211d35]">{replyName}</b>
                            <div className="mb-2 text-xs text-[#6b6780]">{whenLabel(reply.createdAt)}</div>
                            <ReplyBody reply={reply} />
                          </div>
                        </div>
                      );
                    })}
                    <div id={`resposta-${item.id}`}>
                      <ReplyComposer item={item} onSent={(saved) => { holdList(); setItems((current) => rememberFeedback(current.map((entry) => (entry.id === item.id ? saved : entry)))); }} />
                    </div>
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
            {(['novo', 'analise', 'respondido'] as SuggestionStatus[]).map((status) => (
              <button key={status} type="button" className={cn('flex h-11 items-center gap-2 rounded-2xl px-4 text-left text-sm font-semibold', statusItem && shownStatus(statusItem.status) === status ? 'bg-blue-600 text-white' : 'bg-white text-[#4a4560] shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')} onClick={() => { if (statusItem) void changeStatus(statusItem, status); }}>
                <i className="h-2 w-2 rounded-full" style={{ background: statusItem && shownStatus(statusItem.status) === status ? '#fff' : STATUS[status].dot }} />
                {STATUS[status].label}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <FeedbackDialog
        open={composer}
        onCreated={(item) => {
          holdList();
          setItems((current) => rememberFeedback([item, ...current.filter((entry) => entry.id !== item.id)]));
          setFailed(false);
          setLoading(false);
        }}
        onOpenChange={(open) => {
          setComposer(open);
          if (!open) {
            const ticket = ++listTicket.current;
            void loadFeedback().then((data) => {
              if (ticket !== listTicket.current) return;
              setItems((current) => mergeSuggestions(data.feedback, current));
              setFailed(false);
            }).catch(() => undefined);
          }
        }}
      />
    </PageFrame>
  );
};

function SuggestionBody({ item }: { item: FeedbackItem }) {
  if (item.blocks?.length) {
    const hasText = item.blocks.some((block) => block.type === 'text' && block.text.trim());
    return (
      <>
        {!hasText && item.message && !(item.message === 'Imagem' && (item.images?.length || item.blocks?.some((block) => block.type === 'image'))) ? <p className="text-[15px] leading-[1.45] break-words whitespace-pre-wrap text-[#4b4761]"><EmojiText text={item.message} className="h-[1.1em] w-[1.1em]" /></p> : null}
        <ReplyBlocks blocks={item.blocks} />
      </>
    );
  }
  return (
    <>
      {item.message && !(item.message === 'Imagem' && item.images?.length) ? <p className="text-[15px] leading-[1.45] break-words whitespace-pre-wrap text-[#4b4761]"><EmojiText text={item.message} className="h-[1.1em] w-[1.1em]" /></p> : null}
      {item.images?.length ? <div className="mt-2 grid gap-2">{item.images.filter((file) => file.kind === 'image').map((file) => <FeedPhoto key={file.url} src={file.url} alt={file.name || 'Imagem'} className="rounded-xl" />)}</div> : null}
    </>
  );
}

function ReplyBlocks({ blocks }: { blocks: SuggestionBlock[] }) {
  const rows: ReactNode[] = [];
  let pack: SuggestionBlock[] = [];
  const flush = () => {
    if (!pack.length) return;
    const items = pack;
    pack = [];
    rows.push(
      <div key={`figuras-${rows.length}`} className="flex w-full flex-wrap gap-2">
        {items.map((block, index) => block.type === 'text' ? null : (
          <img key={`${block.url}-${index}`} src={photoSrc(block.url)} alt={block.type === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 shrink-0 rounded-xl bg-[#F5F1FF] object-contain" />
        ))}
      </div>,
    );
  };
  blocks.forEach((block, index) => {
    if (block.type === 'sticker' || block.type === 'gif') {
      pack.push(block);
      return;
    }
    flush();
    if (block.type === 'text') {
      const previous = blocks[index - 1];
      const next = blocks[index + 1];
      const shown = shownBesideMedia(block.text, Boolean(next && next.type !== 'text'), Boolean(previous && previous.type !== 'text'));
      if (!shown.trim()) {
        const blanks = shown.match(/\n/g)?.length ?? 0;
        if (blanks) rows.push(<div key={`quebra-${index}`} style={{ height: blanks * 22 }} />);
        return;
      }
      rows.push(<p key={`texto-${index}`} className="text-[15px] leading-[1.45] whitespace-pre-wrap break-words text-[#4b4761]"><EmojiText text={shown} className="h-[1.1em] w-[1.1em]" /></p>);
      return;
    }
    if (block.type === 'image') {
      rows.push(<div key={`${block.url}-${index}`} className="w-full"><FeedPhoto src={block.url} alt={block.name || 'Foto'} className="rounded-xl" /></div>);
      return;
    }
    if (block.type === 'video') {
      rows.push(<FrameVideo key={`${block.url}-${index}`} src={block.url} className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />);
      return;
    }
    if (block.type === 'audio') {
      rows.push(<WaveAudio key={`${block.url}-${index}`} url={block.url} />);
      return;
    }
    rows.push(<a key={`${block.url}-${index}`} href={photoSrc(block.url)} download={block.name} className="inline-flex max-w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-[0_0_0_1px_#e8e4f4]"><FileText className="h-4 w-4 shrink-0 text-[#6644e0]" />{block.name || 'Arquivo'}</a>);
  });
  flush();
  return <div className="flex min-w-0 flex-col gap-1.5">{rows}</div>;
}

function ReplyBody({ reply }: { reply: FeedbackItem['replies'][number] }) {
  if (reply.blocks?.length) {
    const hasText = reply.blocks.some((block) => block.type === 'text' && block.text.trim());
    return (
      <>
        {!hasText && reply.text ? <p className="whitespace-pre-wrap break-words"><EmojiText text={reply.text} className="h-[1.1em] w-[1.1em]" /></p> : null}
        <ReplyBlocks blocks={reply.blocks} />
      </>
    );
  }
  const files = reply.attachments ?? [];
  const stickers = files.filter((file) => file.kind === 'sticker' || file.kind === 'gif');
  const photos = files.filter((file) => file.kind === 'image');
  const videos = files.filter((file) => file.kind === 'video');
  const audios = files.filter((file) => file.kind === 'audio');
  const docs = files.filter((file) => file.kind === 'document');
  return (
    <div className="min-w-0">
      {reply.text ? <p className="whitespace-pre-wrap break-words"><EmojiText text={reply.text} className="h-[1.1em] w-[1.1em]" /></p> : null}
      {stickers.length ? (
        <div className="mt-2 flex w-full flex-wrap gap-2">
          {stickers.map((file, index) => <img key={`${file.url}-${index}`} src={photoSrc(file.url)} alt={file.kind === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 shrink-0 rounded-xl bg-[#F5F1FF] object-contain" />)}
        </div>
      ) : null}
      {photos.map((file, index) => <div key={`${file.url}-${index}`} className="mt-2 w-full"><FeedPhoto src={file.url} alt={file.name || 'Foto'} className="rounded-xl" /></div>)}
      {videos.map((file, index) => <div key={`${file.url}-${index}`} className="mt-2"><FrameVideo src={file.url} className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" /></div>)}
      {audios.map((file, index) => <div key={`${file.url}-${index}`} className="mt-2"><WaveAudio url={file.url} /></div>)}
      {docs.map((file, index) => <a key={`${file.url}-${index}`} href={photoSrc(file.url)} download={file.name} className="mt-2 inline-flex max-w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-[0_0_0_1px_#e8e4f4]"><FileText className="h-4 w-4 shrink-0 text-[#6644e0]" />{file.name || 'Arquivo'}</a>)}
    </div>
  );
}

const ReplyComposer: FC<{ item: FeedbackItem; onSent: (item: FeedbackItem) => void }> = ({ item, onSent }) => {
  async function send(blocks: JournalCommentBlock[]) {
    const text = blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
    const attachments = blocks.flatMap((block) => (block.type === 'text' ? [] : [{ kind: block.type, url: block.url, ...(block.name ? { name: block.name } : {}) }]));
    if (text.length > 10000) {
      toast.error('A mensagem pode ter no máximo 10.000 caracteres.');
      throw new Error('A mensagem pode ter no máximo 10.000 caracteres.');
    }
    try {
      const saved = await replyToFeedback(item.id, text, attachments, blocks);
      onSent(saved.feedback);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível enviar a resposta.');
      throw error;
    }
  }

  return (
    <JournalCommentBox seed="" seedTick={0} placeholder="Escreva sua resposta…" label="Enviar resposta" onSend={send} />
  );
};
