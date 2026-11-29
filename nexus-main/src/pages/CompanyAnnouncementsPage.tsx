import { JournalEditor } from '@/components/journal/JournalEditor';
import { JournalCategoryArt, journalListTone } from '@/components/journal/JournalVisual';
import { PageFrame } from '@/components/shell/PageFrame';
import { useJournalArticles, useJournalSaved } from '@/components/journal/useJournal';
import { archiveJournalArticle, articleSummary, canManageJournal, categoryLabel, deleteJournalArticle, journalPlainText, purgeJournalArticle, readingMinutes, restoreJournalArticle, toggleJournalPin, toggleJournalSave, type JournalArticle, type JournalCategory } from '@/data/journal';
import { currentUser } from '@/data/mockData';
import { cn } from '@/lib/utils';
import { Bookmark, Calendar, ChevronDown, ChevronRight, Clock, Filter, Pin, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const JOURNAL_FILTERS: { id: 'todos' | JournalCategory; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'social', label: 'Social' },
  { id: 'processos', label: 'Processos' },
  { id: 'urgente', label: 'Urgente' },
  { id: 'treinamentos', label: 'Treinamentos' },
];

const softBtn = 'inline-flex items-center justify-center gap-2 rounded-[11px] bg-white font-semibold text-[#4a4560] shadow-[0_5px_12px_-5px_rgba(31,27,46,.24),0_0_0_1px_#e8e4f4] transition hover:bg-[#f6f3ff] hover:text-[#4f33b8]';
const softOn = 'bg-[#f6f3ff] text-[#4f33b8] shadow-[0_0_0_1.5px_#7c5cf5]';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function initials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

const NewsCard: FC<{ article: JournalArticle; saved: boolean; trash?: boolean; onRemove?: () => void }> = ({ article, saved, trash, onRemove }) => {
  const tone = journalListTone[article.category];
  const minutes = readingMinutes(article.content);
  return (
    <article
      className="group relative flex h-full flex-col rounded-[22px] border-l-4 bg-white px-5 pt-[22px] pb-4 shadow-[0_14px_28px_-10px_rgba(31,27,46,.22),0_4px_10px_-4px_rgba(31,27,46,.10),0_0_0_1px_rgba(31,27,46,.04)] transition duration-300 hover:z-[3] hover:-translate-y-1.5 hover:scale-[1.035] hover:shadow-[0_28px_44px_-12px_rgba(31,27,46,.32),0_10px_18px_-8px_rgba(31,27,46,.16),0_0_0_1px_rgba(31,27,46,.04)] motion-reduce:transition-none motion-reduce:hover:transform-none"
      style={{ borderLeftColor: tone.ac }}
    >
      <Link to={`/announcements/${article.id}`} className="flex min-h-0 flex-1 flex-col">
        <div className="relative mb-[18px] flex h-[78px] items-center justify-between overflow-hidden rounded-[20px] pr-5 pl-[18px]" style={{ background: `linear-gradient(110deg, ${tone.b1}, ${tone.b2})` }}>
          <span className="absolute -top-10 -right-[30px] h-[170px] w-[170px] rounded-full bg-white/30" />
          <span className="relative z-[1] rounded-full px-7 py-[11px] text-[17px] font-medium" style={{ background: 'rgba(255,255,255,.4)', color: tone.bc }}>{categoryLabel(article.category)}</span>
          <JournalCategoryArt category={article.category} />
        </div>
        <h3 className="mb-2 text-[17px] leading-snug font-bold tracking-tight text-[#1f1b2e]">{article.title}</h3>
        <p className="mb-3.5 line-clamp-3 min-h-[62px] text-[13.5px] leading-[1.55] text-[#6b6682]">{articleSummary(article.content)}</p>
        <div className="mb-4 flex gap-4 text-[12.5px] text-[#8a85a0]">
          <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />{formatDate(article.date)}</span>
          <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" />{minutes} min</span>
        </div>
        <div className={cn('mt-auto flex items-center gap-2', trash ? 'pr-40' : 'pr-[148px]')}>
          <span className="flex min-w-0 items-center gap-2.5 text-[13px] font-semibold text-[#6644e0]">
            <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{initials(article.author)}</span>
            <span className="truncate">{article.author}</span>
          </span>
        </div>
      </Link>
      <div className="absolute right-4 bottom-4 flex items-center gap-1.5">
        {trash ? (
          <>
            <button type="button" className={cn(softBtn, 'px-3.5 py-2 text-[13px]')} onClick={() => { if (!window.confirm('Restaurar esta publicação?')) return; restoreJournalArticle(article.id); }}>Restaurar</button>
            <button type="button" aria-label="Excluir de vez" title="Excluir de vez" className="grid h-9 w-9 place-items-center rounded-xl bg-transparent text-[#b4b0c6] transition hover:bg-[#fff1f1] hover:text-[#e5484d]" onClick={() => { if (window.confirm('Excluir esta publicação de vez?')) purgeJournalArticle(article.id); }}>
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              aria-label={saved ? 'Remover dos salvos' : 'Salvar'}
              aria-pressed={saved}
              onClick={() => toggleJournalSave(article.id)}
              className={cn('grid h-9 w-9 place-items-center rounded-xl bg-white text-[#4a4560] shadow-[0_5px_12px_-5px_rgba(31,27,46,.24),0_0_0_1px_#e8e4f4] transition hover:-translate-y-px hover:bg-[#f6f3ff] hover:text-[#4f33b8]', saved && 'bg-[#f6f3ff] text-[#6644e0] shadow-[0_0_0_1.5px_#7c5cf5]')}
            >
              <Bookmark className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              aria-label={article.pinned ? 'Desafixar' : 'Fixar em destaque'}
              aria-pressed={article.pinned}
              onClick={() => toggleJournalPin(article.id)}
              className={cn('grid h-9 w-9 place-items-center rounded-xl bg-white text-[#4a4560] shadow-[0_5px_12px_-5px_rgba(31,27,46,.24),0_0_0_1px_#e8e4f4] transition hover:-translate-y-px hover:bg-[#f6f3ff] hover:text-[#4f33b8]', article.pinned && 'bg-[#6644e0] text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,.8)] hover:bg-[#4f33b8] hover:text-white')}
            >
              <Pin className="h-4 w-4" fill={article.pinned ? 'currentColor' : 'none'} />
            </button>
            {onRemove ? (
              <button type="button" aria-label={`Mover ${article.title} para a lixeira`} onClick={onRemove} className="grid h-9 w-9 place-items-center rounded-xl bg-transparent text-[#b4b0c6] transition hover:bg-[#fff1f1] hover:text-[#e5484d]">
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
            <ChevronRight className="h-4 w-4 text-[#b4b0c6] transition group-hover:translate-x-0.5 group-hover:text-[#6644e0]" />
          </>
        )}
      </div>
    </article>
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
  const canManage = canManageJournal(currentUser);

  const published = useMemo(
    () => articles.filter((article) => article.status === 'published').sort((a, b) => b.date.localeCompare(a.date)),
    [articles],
  );
  const query = search.trim().toLowerCase();
  const showingDefault = category === 'todos' && !query && !savedOnly;
  const visible = published.filter((article) => {
    const matchesCategory = category === 'todos' || article.category === category;
    const matchesSearch = `${article.title} ${journalPlainText(article.content)} ${article.author}`.toLowerCase().includes(query);
    const matchesSaved = !savedOnly || savedIds.includes(article.id);
    return matchesCategory && matchesSearch && matchesSaved;
  });
  const pinned = [...visible.filter((article) => article.pinned)].sort((a, b) => (b.pinnedAt ?? b.date).localeCompare(a.pinnedAt ?? a.date));
  const pinnedIds = new Set(pinned.map((article) => article.id));
  const more = visible.filter((article) => !pinnedIds.has(article.id));
  const drafts = articles.filter((article) => article.status === 'draft');
  const removed = articles.filter((article) => article.status === 'removed').sort((a, b) => b.date.localeCompare(a.date));
  const removedVisible = removed.filter((article) => {
    const matchesCategory = category === 'todos' || article.category === category;
    const matchesSearch = `${article.title} ${journalPlainText(article.content)} ${article.author}`.toLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });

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
  const counted = trashOpen ? removed : published;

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

  function removeArticle(article: JournalArticle) {
    if (window.confirm('Mover esta publicação para a lixeira?')) archiveJournalArticle(article.id);
  }

  const showPinned = !trashOpen && pinned.length > 0;
  const showMore = !trashOpen && more.length > 0 && pinned.length > 0;
  const showLoose = !trashOpen && more.length > 0 && pinned.length === 0;

  return (
    <>
      <PageFrame canvas="lilac">
        <div className="mx-auto max-w-[1180px]">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[30px] font-bold tracking-tight text-[#1f1b2e]">Jornal</h1>
            {canManage ? (
              <div className="flex items-center gap-3">
                <button type="button" aria-pressed={trashOpen} aria-label="Lixeira" onClick={() => { setTrashOpen((current) => !current); setSeenTrash(removed.length); }} className={cn('relative grid h-11 w-11 place-items-center rounded-full', softBtn, trashOpen && softOn)}>
                  <Trash2 className="h-[18px] w-[18px]" />
                  {removed.length > seenTrash ? <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#e5484d] px-1 text-[10px] font-semibold text-white">{removed.length}</span> : null}
                </button>
                <button type="button" onClick={openCreate} className="inline-flex items-center gap-2 rounded-[11px] bg-[#6644e0] px-5 py-[11px] text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,.8)] transition hover:bg-[#4f33b8]">
                  <Plus className="h-4 w-4" strokeWidth={2.2} />
                  Nova publicação
                </button>
              </div>
            ) : null}
          </div>
          <p className="mt-1.5 mb-6 text-[14.5px] text-[#5f5a78]">Notícias e comunicados internos da Única</p>

          {canManage && drafts.length > 0 && showingDefault && !trashOpen ? (
            <section className="mb-6">
              <h2 className="mb-3 text-[18px] font-bold tracking-tight text-[#1f1b2e]">Rascunhos</h2>
              <div className="flex flex-col gap-2">
                {drafts.map((article) => (
                  <div key={article.id} className="flex items-center gap-2">
                    <button type="button" onClick={() => openDraft(article)} className={cn(softBtn, 'h-11 min-w-0 flex-1 justify-between px-4 text-left text-sm text-[#1f1b2e]')}>
                      <span className="truncate">{article.title}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#8a85a0]" />
                    </button>
                    <button type="button" aria-label={`Excluir rascunho ${article.title}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#b4b0c6] transition hover:bg-[#fff1f1] hover:text-[#e5484d]" onClick={() => { if (window.confirm('Excluir este rascunho?')) deleteJournalArticle(article.id); }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="mb-[26px] flex flex-wrap items-center gap-4 px-[3px]">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Buscar notícias</span>
              <svg className="pointer-events-none absolute top-1/2 left-[18px] -translate-y-1/2 text-[#8a85a0]" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar notícias" aria-label="Buscar notícias" className="h-[46px] w-full rounded-full border-[1.5px] border-transparent bg-white pr-5 pl-[46px] text-sm text-[#1f1b2e] shadow-[0_8px_18px_-8px_rgba(31,27,46,.22),0_0_0_1px_rgba(31,27,46,.04)] outline-none placeholder:text-[#b4b0c6] focus:border-[#9b82ff] focus:shadow-[0_0_0_4px_rgba(124,92,245,.12),0_8px_18px_-8px_rgba(31,27,46,.22)]" />
            </label>
            <div className="relative" ref={filterRef}>
              <button type="button" aria-expanded={filterOpen} aria-haspopup="true" onClick={() => setFilterOpen((value) => !value)} className={cn(softBtn, 'h-[46px] rounded-full pr-2.5 pl-[18px] text-sm', filterOpen && 'text-[#4f33b8]')}>
                <Filter className="h-4 w-4" />
                Filtros
                <span className="inline-flex items-center rounded-full bg-[#f6f3ff] px-3 py-[5px] text-[12.5px] font-semibold text-[#4f33b8]">{filterLabel}</span>
                <ChevronDown className={cn('h-4 w-4 text-[#8a85a0] transition', filterOpen && 'rotate-180')} />
              </button>
              {filterOpen ? (
                <div className="absolute right-0 z-30 mt-2.5 flex w-[236px] origin-top-right flex-col gap-2 rounded-[22px] bg-white p-2.5 shadow-[0_24px_40px_-12px_rgba(31,27,46,.30),0_8px_16px_-8px_rgba(31,27,46,.14),0_0_0_1px_rgba(31,27,46,.05)]">
                  {JOURNAL_FILTERS.map((item) => {
                    const count = item.id === 'todos' ? counted.length : counted.filter((article) => article.category === item.id).length;
                    const on = category === item.id;
                    const dot = item.id === 'todos' ? '#7c5cf5' : journalListTone[item.id].dot;
                    return (
                      <button key={item.id} type="button" onClick={() => { selectCategory(item.id); setFilterOpen(false); }} className={cn('flex h-10 items-center gap-2.5 rounded-full bg-white pr-2 pl-4 text-[13.5px] font-semibold text-[#4a4560] shadow-[0_5px_12px_-5px_rgba(31,27,46,.24)] transition hover:bg-[#f6f3ff] hover:text-[#4f33b8]', on && softOn)}>
                        <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} />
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

          {trashOpen ? <p className="-mt-2 mb-3.5 px-1 text-[13px] text-[#8a85a0]">Lixeira: itens excluídos podem ser restaurados.</p> : null}

          {trashOpen ? (
            <section>
              <h2 className="mb-[18px] text-[18px] font-bold tracking-tight text-[#1f1b2e]">Lixeira</h2>
              {removedVisible.length === 0 ? (
                <p className="py-[50px] text-center text-[14.5px] text-[#8a85a0]">A lixeira está vazia</p>
              ) : (
                <div className="-mx-2 mb-[22px] grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-4 px-2 py-2.5">
                  {removedVisible.map((article) => <NewsCard key={article.id} article={article} saved={savedIds.includes(article.id)} trash />)}
                </div>
              )}
            </section>
          ) : (
            <>
              {showPinned ? (
                <section>
                  <div className="mb-[18px] flex items-center justify-between px-[3px]">
                    <h2 className="text-[18px] font-bold tracking-tight text-[#1f1b2e]">Em destaque</h2>
                    <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)} className={cn(softBtn, 'px-5 py-2.5 text-sm', savedOnly && softOn)}>Salvos</button>
                  </div>
                  <div className="-mx-2 mb-[22px] grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-4 px-2 py-2.5">
                    {pinned.map((article) => <NewsCard key={article.id} article={article} saved={savedIds.includes(article.id)} onRemove={canManage ? () => removeArticle(article) : undefined} />)}
                  </div>
                </section>
              ) : null}
              {showMore ? (
                <section>
                  <h2 className="mb-[18px] px-[3px] text-[18px] font-bold tracking-tight text-[#1f1b2e]">Mais notícias</h2>
                  <div className="-mx-2 mb-[22px] grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-4 px-2 py-2.5">
                    {more.map((article) => <NewsCard key={article.id} article={article} saved={savedIds.includes(article.id)} onRemove={canManage ? () => removeArticle(article) : undefined} />)}
                  </div>
                </section>
              ) : null}
              {showLoose ? (
                <section>
                  <div className="mb-[18px] flex items-center justify-between px-[3px]">
                    <h2 className="text-[18px] font-bold tracking-tight text-[#1f1b2e]">{savedOnly ? 'Salvos' : query || category !== 'todos' ? 'Notícias' : 'Mais notícias'}</h2>
                    <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)} className={cn(softBtn, 'px-5 py-2.5 text-sm', savedOnly && softOn)}>Salvos</button>
                  </div>
                  <div className="-mx-2 mb-[22px] grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-4 px-2 py-2.5">
                    {more.map((article) => <NewsCard key={article.id} article={article} saved={savedIds.includes(article.id)} onRemove={canManage ? () => removeArticle(article) : undefined} />)}
                  </div>
                </section>
              ) : null}
              {!showPinned && !showMore && !showLoose ? (
                <section>
                  <div className="mb-[18px] flex items-center justify-between px-[3px]">
                    <h2 className="text-[18px] font-bold tracking-tight text-[#1f1b2e]">Em destaque</h2>
                    <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)} className={cn(softBtn, 'px-5 py-2.5 text-sm', savedOnly && softOn)}>Salvos</button>
                  </div>
                  <p className="py-[50px] text-center text-[14.5px] text-[#8a85a0]">{savedOnly ? 'Nenhuma publicação salva.' : 'Nenhuma notícia encontrada'}</p>
                </section>
              ) : null}
            </>
          )}
        </div>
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
