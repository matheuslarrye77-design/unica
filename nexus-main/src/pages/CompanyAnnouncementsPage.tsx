import { JournalEditor } from '@/components/journal/JournalEditor';
import { JournalCover } from '@/components/journal/JournalVisual';
import { journalBorder } from '@/components/social/JournalNewsCard';
import { PageFrame } from '@/components/shell/PageFrame';
import { useJournalArticles, useJournalSaved } from '@/components/journal/useJournal';
import { archiveJournalArticle, articleSummary, canManageJournal, deleteJournalArticle, journalPlainText, purgeJournalArticle, readingMinutes, restoreJournalArticle, toggleJournalPin, toggleJournalSave, type JournalArticle, type JournalCategory } from '@/data/journal';
import { currentUser } from '@/data/mockData';
import { actor } from '@/lib/session';
import { cn } from '@/lib/utils';
import { PageHero } from '@/components/social/LilacWash';
import { Bookmark, Calendar, ChevronDown, ChevronRight, Clock, Filter, Newspaper, Pin, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const JOURNAL_FILTERS: { id: 'todos' | JournalCategory; label: string; dot: string }[] = [
  { id: 'todos', label: 'Todos', dot: '#7c5cf5' },
  { id: 'processos', label: 'Processos', dot: '#3A6AAD' },
  { id: 'urgente', label: 'Urgente', dot: '#E11D48' },
  { id: 'social', label: 'Social', dot: '#7c5cf5' },
  { id: 'treinamentos', label: 'Treinamentos', dot: '#15803D' },
];

const cardMotion = 'journal-card';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : (parts[0]?.slice(0, 2) ?? '');
  return letters.toUpperCase();
}

const FeaturedCard: FC<{ article: JournalArticle; saved: boolean; onRemove?: () => void; onPin?: () => void }> = ({ article, saved, onRemove, onPin }) => {
  const minutes = readingMinutes(article.content);
  return (
    <Link to={`/announcements/${article.id}`} className={cn('group flex h-full flex-col rounded-2xl border border-gray-100 border-l-4 bg-white p-5', cardMotion, journalBorder[article.category])}>
      <div className="journal-cover-slot overflow-hidden rounded-xl">
        <JournalCover article={article} compact />
      </div>
      <h3 className="mt-2 line-clamp-2 min-h-12 text-lg font-bold leading-6 text-gray-800">{article.title}</h3>
      <p className="mt-2 line-clamp-3 min-h-[4.5rem] text-sm leading-6 text-gray-500">{articleSummary(article.content)}</p>
      <div className="mt-4 flex items-center gap-4 text-[12.5px] text-[var(--ds-muted)]">
        <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />{formatDate(article.date)}</span>
        <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" />{minutes} min</span>
      </div>
      <div className="mt-auto flex items-center gap-2 pt-4">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--ds-lavender)] text-[10px] font-medium text-[var(--ds-purple)]">{initials(article.author)}</span>
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-[var(--ds-purple)]">{article.author}</span>
        <button
          type="button"
          aria-label={saved ? 'Remover dos salvos' : 'Salvar'}
          aria-pressed={saved}
          onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleJournalSave(article.id); }}
          className={cn('grid h-9 w-9 place-items-center rounded-[14px] bg-white shadow-[0_4px_14px_rgba(60,40,140,0.12)]', saved ? 'bg-[#6D32F5] text-white' : 'text-gray-500')}
        >
          <Bookmark className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
        </button>
        {onPin ? (
          <button
            type="button"
            aria-label={article.pinned ? 'Desafixar' : 'Fixar'}
            aria-pressed={article.pinned}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); onPin(); }}
            className={cn('grid h-9 w-9 place-items-center rounded-[14px] bg-white shadow-[0_4px_14px_rgba(60,40,140,0.12)]', article.pinned ? 'bg-[#6D32F5] text-white' : 'text-gray-500')}
          >
            <Pin className="h-4 w-4" fill={article.pinned ? 'currentColor' : 'none'} />
          </button>
        ) : null}
        {onRemove ? (
          <button
            type="button"
            aria-label={`Mover ${article.title} para a lixeira`}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); onRemove(); }}
            className="grid h-7 w-7 place-items-center rounded-full text-[#C9BED6] hover:text-[#9D174D]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
        <ChevronRight className="h-4 w-4 shrink-0 text-[#C9BED6] transition-colors group-hover:text-[#4600F3]" />
      </div>
    </Link>
  );
};

export const CompanyAnnouncementsPage: FC = () => {
  const articles = useJournalArticles();
  const savedIds = useJournalSaved();
  const [params, setParams] = useSearchParams();
  const category = params.get('categoria') ?? 'todos';
  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<JournalArticle | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [seenTrash, setSeenTrash] = useState(0);
  const canManage = canManageJournal(actor());

  const published = useMemo(
    () => articles.filter((article) => article.status === 'published').sort((a, b) => b.date.localeCompare(a.date)),
    [articles],
  );
  const query = search.trim().toLowerCase();
  const showingDefault = category === 'todos' && !query;
  const visible = published.filter((article) => {
    const matchesCategory = category === 'todos' || article.category === category;
    const matchesSearch = `${article.title} ${journalPlainText(article.content)} ${article.author}`.toLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });
  const featured = [...visible.filter((article) => article.pinned)].sort((a, b) => (b.pinnedAt ?? b.date).localeCompare(a.pinnedAt ?? a.date)).slice(0, 3);
  const featuredIds = new Set(featured.map((article) => article.id));
  const cards = showingDefault ? featured : visible;
  const recent = showingDefault ? published.filter((article) => !featuredIds.has(article.id)) : [];
  const drafts = articles.filter((article) => article.status === 'draft');
  const removed = articles.filter((article) => article.status === 'removed').sort((a, b) => b.date.localeCompare(a.date));
  const savedPublished = savedIds
    .map((id) => published.find((article) => article.id === id))
    .filter((article): article is JournalArticle => Boolean(article));
  const savedArticles = savedPublished.filter((article) => (category === 'todos' || article.category === category) && `${article.title} ${journalPlainText(article.content)} ${article.author}`.toLowerCase().includes(query));

  useEffect(() => {
    if (!filterOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
      if (!target || !filterRef.current?.contains(target)) setFilterOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [filterOpen]);

  const filterLabel = JOURNAL_FILTERS.find((item) => item.id === category)?.label ?? 'Todos';

  function selectCategory(next: string) {
    if (next === 'todos') setParams({}, { replace: true });
    else setParams({ categoria: next }, { replace: true });
  }

  function openCreate() {
    setEditing(null);
    setEditorOpen(true);
  }

  function openDraft(article: JournalArticle) {
    setEditing(article);
    setEditorOpen(true);
  }

  return (
    <>
    <PageFrame>
          <div className="mb-6">
            <PageHero
              align="start"
              icon={<Newspaper className="h-5 w-5" strokeWidth={1.75} />}
              title="Jornal"
              subtitle="Notícias e comunicados internos da Única"
              aside={canManage ? (
                <div className="flex items-center gap-2">
                  <button type="button" aria-pressed={trashOpen} aria-label="Lixeira" onClick={() => { setTrashOpen((current) => !current); setSeenTrash(removed.length); }} className={cn('relative grid h-11 w-11 place-items-center rounded-2xl border bg-white text-gray-500 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600', trashOpen ? 'border-blue-600 bg-blue-600 text-white hover:text-white' : 'border-gray-100')}>
                    <Trash2 className="h-4 w-4" />
                    {removed.length > seenTrash ? <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#DB2777] px-1 text-[10px] font-semibold text-white">{removed.length - seenTrash}</span> : null}
                  </button>
                  <button type="button" onClick={openCreate} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-[0_10px_15px_-3px_rgba(37,99,235,0.25),0_4px_6px_-4px_rgba(37,99,235,0.25)] hover:bg-blue-500">
                    <Plus className="h-4 w-4" />
                    Nova publicação
                  </button>
                </div>
              ) : null}
            />
          </div>

          {canManage && trashOpen ? (
            <section className="unica-surface mb-4 px-5 py-5">
              <h2 className="text-lg font-bold text-gray-800">Lixeira</h2>
              {removed.length === 0 ? (
                <p className="mt-3 text-base text-gray-500">Nenhuma publicação removida.</p>
              ) : (
                <div className="mt-4 grid items-stretch gap-3 md:grid-cols-3">
                  {removed.map((article) => (
                    <article key={article.id} className={cn('flex flex-col rounded-2xl border border-gray-100 bg-white p-4', cardMotion)}>
                      <Link to={`/announcements/${article.id}`} className="flex flex-col">
                        <JournalCover article={article} />
                        <h3 className="mt-3 line-clamp-2 text-base font-bold leading-6 text-gray-800">{article.title}</h3>
                        <p className="mt-2 line-clamp-3 text-sm leading-6 text-gray-500">{articleSummary(article.content)}</p>
                        <p className="mt-2 text-sm text-gray-400">{formatDate(article.date)}</p>
                      </Link>
                      <div className="mt-3 flex items-center gap-2">
                        <button type="button" aria-label="Restaurar" title="Restaurar" className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600" onClick={() => { if (!window.confirm('Restaurar esta publicação?')) return; restoreJournalArticle(article.id); }}>
                          <RotateCcw className="h-4 w-4" />
                        </button>
                        <button type="button" aria-label="Excluir de vez" title="Excluir de vez" className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-[#DB2777]" onClick={() => { if (window.confirm('Excluir esta publicação de vez?')) purgeJournalArticle(article.id); }}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {canManage && drafts.length > 0 && showingDefault ? (
            <section className="unica-surface mb-4 px-5 py-5">
              <h2 className="text-lg font-bold text-gray-800">Rascunhos</h2>
              <div className="mt-4 flex flex-col gap-2">
                {drafts.map((article) => (
                  <div key={article.id} className="flex items-center gap-2">
                    <button type="button" onClick={() => openDraft(article)} className="flex h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white px-4 text-left text-base text-gray-800 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
                      <span className="truncate">{article.title}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                    </button>
                    <button type="button" aria-label={`Excluir rascunho ${article.title}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-[#DB2777]" onClick={() => { if (window.confirm('Excluir este rascunho?')) deleteJournalArticle(article.id); }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="relative mb-5 flex flex-wrap items-center gap-3.5 px-[3px]">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#8a85a0]" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar notícias" className="h-[42px] w-full rounded-full bg-white pr-4 pl-10 text-sm shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] outline-none placeholder:text-[#b4b0c6] focus:shadow-[0_0_0_1.5px_#9b82ff]" />
            </div>
            <div className="relative" ref={filterRef}>
              <button type="button" aria-expanded={filterOpen} aria-haspopup="true" onClick={() => setFilterOpen((value) => !value)} className={cn('inline-flex h-[42px] items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-sm font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]', filterOpen && 'text-[#4f33b8]')}>
                <Filter className="h-4 w-4" />
                Filtros
                <span className={cn('inline-flex items-center rounded-full px-3 py-1 text-[12.5px] font-semibold', category !== 'todos' ? 'bg-[#6644e0] text-white' : 'bg-[#f6f3ff] text-[#4f33b8]')}>{filterLabel}</span>
                <ChevronDown className={cn('h-4 w-4 text-[#8a85a0] transition-transform', filterOpen && 'rotate-180')} />
              </button>
              {filterOpen ? (
                <div className="absolute right-0 z-20 mt-2.5 flex w-[236px] flex-col gap-2 rounded-[22px] bg-white p-2.5 shadow-[14px_14px_30px_#d8d2ee,-8px_-8px_22px_#fff,0_0_0_1px_#e8e4f4]">
                  {JOURNAL_FILTERS.map((item) => {
                    const pool = savedOnly ? savedPublished : published;
                    const count = item.id === 'todos' ? pool.length : pool.filter((article) => article.category === item.id).length;
                    const on = category === item.id;
                    return (
                      <button key={item.id} type="button" onClick={() => { selectCategory(item.id); setFilterOpen(false); }} className={cn('flex h-10 items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]', on && 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]')}>
                        <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.dot }} />
                        {item.label}
                        <em className={cn('ml-auto grid h-6 min-w-6 place-items-center rounded-xl bg-[#f6f5fa] px-1.5 text-[11.5px] not-italic text-[#8a85a0]', on && 'bg-[#6644e0] text-white')}>{count}</em>
                      </button>
                    );
                  })}
                  {category !== 'todos' ? <button type="button" className="self-end rounded-[9px] px-2.5 py-1.5 text-[13px] font-semibold text-[#6644e0] hover:bg-[#f6f3ff]" onClick={() => { selectCategory('todos'); setFilterOpen(false); }}>Limpar filtros</button> : null}
                </div>
              ) : null}
            </div>
          </div>

          <section>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-gray-800">{savedOnly ? 'Salvas' : showingDefault ? 'Em destaque' : 'Publicações'}</h2>
              <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)} className={cn('inline-flex h-11 items-center rounded-2xl px-4 text-base font-semibold', savedOnly ? 'bg-blue-600 text-white shadow-[0_10px_15px_-3px_rgba(37,99,235,0.25),0_4px_6px_-4px_rgba(37,99,235,0.25)]' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')}>Salvos</button>
            </div>
            {(savedOnly ? savedArticles : cards).length === 0 ? (
              <p className="rounded-2xl border border-gray-100 bg-white px-4 py-10 text-center text-sm text-gray-500 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">{savedOnly && !query && category === 'todos' ? 'Nenhuma publicação salva.' : 'Nenhuma publicação encontrada.'}</p>
            ) : (
              <div className="grid items-stretch gap-3 md:grid-cols-3">
                {(savedOnly ? savedArticles : cards).map((article) => <FeaturedCard key={article.id} article={article} saved={savedIds.includes(article.id)} onPin={canManage ? () => { const result = toggleJournalPin(article.id); if (result.replacedId) toast.success('A publicação mais antiga saiu do destaque.'); } : undefined} onRemove={canManage ? () => { if (window.confirm('Mover esta publicação para a lixeira?')) archiveJournalArticle(article.id); } : undefined} />)}
              </div>
            )}
          </section>
          {!savedOnly && recent.length > 0 ? (
            <section className="mt-8">
              <h2 className="mb-4 text-[18px] font-medium">Publicações recentes</h2>
              <div className="grid items-stretch gap-3 md:grid-cols-3">
                {recent.map((article) => <FeaturedCard key={article.id} article={article} saved={savedIds.includes(article.id)} onPin={canManage ? () => { const result = toggleJournalPin(article.id); if (result.replacedId) toast.success('A publicação mais antiga saiu do destaque.'); } : undefined} onRemove={canManage ? () => { if (window.confirm('Mover esta publicação para a lixeira?')) archiveJournalArticle(article.id); } : undefined} />)}
              </div>
            </section>
          ) : null}
    </PageFrame>
      {canManage ? (
        <JournalEditor
          open={editorOpen}
          article={editing}
          author={currentUser.name}
          onOpenChange={setEditorOpen}
        />
      ) : null}
    </>
  );
};
