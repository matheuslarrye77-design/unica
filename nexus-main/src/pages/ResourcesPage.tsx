import { ImageCrop } from '@/components/journal/ImageCrop';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SystemMark } from '@/components/documents/SystemMark';
import { PageFrame } from '@/components/shell/PageFrame';
import {
  DOCUMENT_CATEGORIES,
  canManageDocuments,
  categoryLabel,
  deleteDocument,
  downloadDocument,
  loadDocuments,
  newDocumentId,
  registerDownload,
  saveDocument,
  ORIGIN_SYSTEMS,
  systemLabel,
  toggleFavorite,
  type CompanyDocument,
  type DocumentCategory,
  type DocumentSystem,
} from '@/data/documents';
import { pasteFieldText } from '@/lib/fieldPaste';
import { actor, authHeaders } from '@/lib/session';
import { assertPermission, useInstitution } from '@/lib/institution';
import { cn } from '@/lib/utils';
import { Bookmark, CalendarDays, ChevronRight, Download, FileText, Filter, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FC, type FocusEvent } from 'react';
import { toast } from 'sonner';

type SortMode = 'az' | 'za' | 'recent' | 'old' | 'accessed';
type CategoryFilter = 'todos' | DocumentCategory;

function fileSize(bytes: number) {
  if (bytes < 1024) return `${Math.max(0, bytes)} B`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;
}

function pinAge(item: CompanyDocument) {
  return item.pinnedAt || item.publishedAt;
}

function withPinLimit(next: CompanyDocument, all: CompanyDocument[]) {
  if (!next.featured) return [{ ...next, pinnedAt: undefined }];
  const marked = { ...next, pinnedAt: next.pinnedAt || new Date().toISOString() };
  const others = all.filter((item) => item.featured && item.id !== marked.id).sort((a, b) => pinAge(a).localeCompare(pinAge(b)));
  const drop = others.slice(0, Math.max(0, others.length - 2));
  return [marked, ...drop.map((item) => ({ ...item, featured: false, pinnedAt: undefined }))];
}

function fold(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR');
}

export const ResourcesPage: FC = () => {
  const [documents, setDocuments] = useState<CompanyDocument[]>([]);
  const [category, setCategory] = useState<CategoryFilter>('todos');
  const [system, setSystem] = useState<'todos' | DocumentSystem>('todos');
  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [sort, setSort] = useState<SortMode>('recent');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<CompanyDocument | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyDocument | null>(null);
  const user = actor();
  const { canUploadDocuments: canSend } = useInstitution();
  const canManage = canManageDocuments(user);
  const canEdit = canSend || canManage;
  function canTouch(document: CompanyDocument) {
    return canManage || Boolean(document.authorId && document.authorId === user.id) || fold(document.author) === fold(user.name);
  }

  useEffect(() => {
    const refresh = () => { loadDocuments().then(setDocuments).catch(() => toast.error('Não foi possível abrir a central de documentos.')); };
    refresh();
    const timer = window.setInterval(refresh, 8000);
    window.addEventListener('focus', refresh);
    void fetch('/api/document-favorites', { credentials: 'include', headers: authHeaders() })
      .then((response) => response.json() as Promise<{ ids: string[] }>)
      .then((data) => setFavoriteIds(data.ids ?? []))
      .catch(() => undefined);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    if (!filterOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-doc-filter]')) return;
      setFilterOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [filterOpen]);

  useEffect(() => {
    if (!selected) return;
    if (selected.fileUrl) {
      setPreviewUrl(selected.fileUrl);
      if (selected.fileType.startsWith('text/')) {
        void fetch(selected.fileUrl).then((response) => response.text()).then(setPreviewText).catch(() => setPreviewText(''));
      } else {
        setPreviewText('');
      }
      return;
    }
    const url = URL.createObjectURL(selected.file);
    setPreviewUrl(url);
    if (selected.file.type.startsWith('text/') || selected.fileType.startsWith('text/')) {
      selected.file.text().then(setPreviewText).catch(() => setPreviewText(''));
    } else {
      setPreviewText('');
    }
    return () => URL.revokeObjectURL(url);
  }, [selected]);

  const visible = useMemo(() => {
    const text = fold(search.trim());
    const list = documents.filter((document) => {
      if (!document.published) return false;
      if (category !== 'todos' && document.category !== category) return false;
      if (system !== 'todos' && document.system !== system) return false;
      if (!text) return true;
      const haystack = fold(`${document.title} ${document.subtitle} ${document.description} ${document.author} ${document.fileName} ${systemLabel(document.system)} ${categoryLabel(document.category)}`);
      return haystack.includes(text);
    });
    return list.sort((a, b) => {
      if (sort === 'az') return a.title.localeCompare(b.title, 'pt-BR');
      if (sort === 'za') return b.title.localeCompare(a.title, 'pt-BR');
      if (sort === 'old') return a.publishedAt.localeCompare(b.publishedAt);
      if (sort === 'accessed') return b.downloads - a.downloads;
      return b.publishedAt.localeCompare(a.publishedAt);
    });
  }, [documents, category, system, search, sort]);

  const featured = documents.filter((document) => document.featured && document.published && (category === 'todos' || document.category === category) && (system === 'todos' || document.system === system)).sort((a, b) => pinAge(b).localeCompare(pinAge(a))).slice(0, 3);
  const drafts = documents.filter((document) => !document.published && canTouch(document)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const showingDrafts = drafts.length > 0 && !search.trim() && !savedOnly && category === 'todos' && system === 'todos';

  function upsert(document: CompanyDocument) {
    setDocuments((current) => {
      const exists = current.some((item) => item.id === document.id);
      return (exists ? current.map((item) => (item.id === document.id ? document : item)) : [document, ...current]);
    });
    setSelected((current) => (current?.id === document.id ? document : current));
  }

  async function favorite(document: CompanyDocument) {
    const previousIds = favoriteIds;
    let next: CompanyDocument;
    try {
      next = await toggleFavorite(document, user.id);
    } catch {
      toast.error('Não foi possível salvar.');
      return;
    }
    const ids = next.favorites.includes(user.id)
      ? [...new Set([...favoriteIds, next.id])]
      : favoriteIds.filter((id) => id !== next.id);
    upsert(next);
    setFavoriteIds(ids);
    const response = await fetch('/api/document-favorites', { method: 'PUT', credentials: 'include', headers: authHeaders(), body: JSON.stringify({ ids }) }).catch(() => null);
    if (!response?.ok) {
      await toggleFavorite(next, user.id).catch(() => undefined);
      upsert(document);
      setFavoriteIds(previousIds);
      toast.error('Não foi possível salvar.');
    }
  }

  function isSaved(document: CompanyDocument) {
    return favoriteIds.includes(document.id) || document.favorites.includes(user.id);
  }

  async function download(document: CompanyDocument) {
    downloadDocument(document);
    upsert(await registerDownload(document));
  }

  async function remove(document: CompanyDocument) {
    await deleteDocument(document.id);
    setDocuments((current) => current.filter((item) => item.id !== document.id));
    setSelected((current) => (current?.id === document.id ? null : current));
  }

  function openEditor(document?: CompanyDocument) {
    setEditing(document ?? null);
    setEditorOpen(true);
  }

  const filtering = category !== 'todos' || system !== 'todos' || sort !== 'recent';
  const listed = savedOnly ? visible.filter(isSaved) : visible;

  return (
    <>
    <PageFrame>
          <div className="mb-6">
            <div className="flex items-center justify-between gap-4">
              <h1 className="text-4xl font-bold tracking-tight text-gray-800">Documentos</h1>
              {canEdit ? (
                <button type="button" onClick={() => openEditor()} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500">
                  <Plus className="h-4 w-4" />
                  Adicionar documento
                </button>
              ) : null}
            </div>
            <p className="mt-3 max-w-2xl text-base leading-7 text-gray-500">Encontre procedimentos, requerimentos, orientações e documentos internos.</p>
          </div>

          <div className="relative mb-5 flex items-center gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-gray-100 bg-white px-3 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <Search className="h-4 w-4 shrink-0 text-gray-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar documentos" className="h-full w-full bg-transparent text-base text-gray-800 outline-none placeholder:text-gray-400" />
            </label>
            <button type="button" data-doc-filter aria-expanded={filterOpen} aria-label="Filtrar documentos" onClick={() => setFilterOpen((value) => !value)} className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', filtering || filterOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')}>
              <Filter className="h-4 w-4" />
            </button>
            {filterOpen ? (
              <div data-doc-filter className="absolute top-12 right-0 z-20 max-h-80 w-56 overflow-y-auto rounded-2xl border border-gray-100 bg-white p-1 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <button type="button" onClick={() => { setCategory('todos'); setSystem('todos'); setSort('recent'); setFilterOpen(false); }} className="block w-full rounded-xl px-3 py-2 text-left text-base font-semibold text-gray-600 hover:text-blue-600">Limpar filtros</button>
                {ORIGIN_SYSTEMS.map((item) => (
                  <button key={item.id} type="button" onClick={() => { setSystem(item.id); setFilterOpen(false); }} className={cn('block w-full rounded-xl px-3 py-2 text-left text-base font-semibold', system === item.id ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-blue-600')}>{item.label}</button>
                ))}
              </div>
            ) : null}
          </div>

          {showingDrafts ? (
            <section className="unica-surface mb-4 px-5 py-5">
              <h2 className="text-lg font-bold text-gray-800">Rascunhos</h2>
              <div className="mt-4 flex flex-col gap-2">
                {drafts.map((document) => (
                  <div key={document.id} className="flex items-center gap-2">
                    <button type="button" onClick={() => openEditor(document)} className="flex h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white px-4 text-left text-base text-gray-800 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
                      <span className="truncate">{document.title || 'Sem título'}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                    </button>
                    <button type="button" aria-label={`Excluir rascunho ${document.title}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-[#DB2777]" onClick={() => { if (window.confirm('Excluir este rascunho?')) void remove(document); }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {featured.length > 0 && !search.trim() && !savedOnly ? (
            <section className="mb-8">
              <h2 className="mb-4 text-lg font-bold text-gray-800">Fixados</h2>
              <div className="grid gap-3 md:grid-cols-3">
                {featured.map((document) => {
                  const saved = isSaved(document);
                  return (
                    <article key={document.id} className="document-card flex items-start gap-3 rounded-2xl border border-gray-100 bg-white p-4 text-left">
                      <button type="button" onClick={() => setSelected(document)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                        <SystemMark system={document.system} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-gray-500">{categoryLabel(document.category)} · {systemLabel(document.system)}</span>
                          <span className="mt-1 block text-base font-bold leading-6 text-gray-800">{document.title}</span>
                          <span className="mt-1 block text-sm leading-6 text-gray-500">{document.subtitle}</span>
                          <span className="mt-3 flex items-center gap-1.5 text-sm text-gray-400"><CalendarDays className="h-3.5 w-3.5" />{formatDate(document.updatedAt)}</span>
                        </span>
                      </button>
                      <button type="button" aria-label={saved ? 'Remover dos salvos' : 'Salvar'} aria-pressed={saved} onClick={() => void favorite(document)} className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]', saved ? 'text-blue-600' : 'text-gray-400 hover:text-blue-600')}>
                        <Bookmark className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section id="todos-documentos">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-gray-800">{savedOnly ? 'Salvos' : 'Todos os documentos'}</h2>
              <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)} className={cn('inline-flex h-11 items-center rounded-2xl px-4 text-base font-semibold', savedOnly ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')}>Salvos</button>
            </div>
            {listed.length === 0 ? (
              <p className="rounded-2xl border border-gray-100 bg-white px-4 py-10 text-center text-base text-gray-500 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">{savedOnly ? 'Nenhum documento salvo.' : 'Nenhum documento encontrado.'}</p>
            ) : (
              <div className="flex flex-col gap-3">
                {listed.map((document) => {
                  const saved = isSaved(document);
                  return (
                    <article key={document.id} className="document-card flex items-center gap-4 rounded-2xl border border-gray-100 bg-white px-4 py-4">
                      <button type="button" onClick={() => setSelected(document)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <SystemMark system={document.system} />
                        <span className="min-w-0">
                          <span className="block text-base font-bold text-gray-800">{document.title}</span>
                          <span className="mt-0.5 block text-sm text-gray-500">{categoryLabel(document.category)} · {systemLabel(document.system)}</span>
                          <span className="mt-0.5 block text-sm text-gray-500">{document.subtitle}</span>
                          <span className="mt-1.5 block text-sm text-gray-400">Atualizado em {formatDate(document.updatedAt)}</span>
                        </span>
                      </button>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={saved ? 'Remover dos salvos' : 'Salvar'} aria-pressed={saved} onClick={() => void favorite(document)} className={cn('grid h-11 w-11 place-items-center rounded-2xl bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]', saved ? 'text-blue-600' : 'text-gray-400 hover:text-blue-600')}>
                          <Bookmark className="h-4 w-4" fill={saved ? 'currentColor' : 'none'} />
                        </button>
                        {canTouch(document) ? <button type="button" aria-label="Editar documento" onClick={() => openEditor(document)} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600"><Pencil className="h-4 w-4" /></button> : null}
                        <button type="button" aria-label="Baixar" onClick={() => void download(document)} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
                          <Download className="h-4 w-4" />
                        </button>
                        {canTouch(document) || canManage ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button type="button" aria-label="Mais ações" className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600"><MoreHorizontal className="h-4 w-4" /></button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {canTouch(document) ? <DropdownMenuItem onClick={() => openEditor(document)}>Editar</DropdownMenuItem> : null}
                              {canManage ? <DropdownMenuItem onClick={() => { const saved = withPinLimit({ ...document, featured: !document.featured }, documents); void Promise.all(saved.map(saveDocument)).then(() => saved.forEach(upsert)); }}>{document.featured ? 'Desafixar' : 'Fixar'}</DropdownMenuItem> : null}
                              {canTouch(document) ? <DropdownMenuItem onClick={() => { if (window.confirm('Excluir este documento?')) void remove(document); }}>Excluir</DropdownMenuItem> : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
    </PageFrame>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent showCloseButton={false} overlayClassName="bg-[rgba(31,27,46,0.38)]" className="!flex w-[min(520px,calc(100%-2rem))] !max-w-none !flex-col !gap-0 !overflow-hidden !rounded-[22px] !border-0 !bg-white !p-0 text-[#1f1b2e] shadow-[0_30px_80px_-20px_rgba(79,51,184,0.35),0_2px_6px_rgba(31,27,46,0.06)]">
          {selected ? (
            <div className="px-6 pt-5 pb-[18px]">
              <div className="relative mb-3 flex items-center justify-center px-[34px]">
                <DialogTitle className="text-center text-[18px] font-bold tracking-[-0.01em] text-[#1f1b2e]">{selected.title}</DialogTitle>
                <DialogDescription className="sr-only">{selected.subtitle}</DialogDescription>
                <button type="button" aria-label="Fechar" onClick={() => setSelected(null)} className="absolute top-1/2 right-0 grid h-[30px] w-[30px] -translate-y-1/2 place-items-center rounded-full text-lg leading-none text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
              </div>
              <div className="mb-2.5 flex flex-wrap justify-center gap-2 p-[3px]">
                <span className="inline-flex items-center rounded-full bg-white px-3 py-[5px] text-[12.5px] font-semibold text-[#4f33b8] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">{systemLabel(selected.system)}</span>
                <span className="inline-flex items-center gap-[7px] rounded-full bg-white py-[5px] pr-3 pl-1.5 text-[12.5px] font-semibold text-[#4f33b8] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">
                  <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[#ece6ff] text-[9px] font-bold">{selected.author.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
                  {selected.author}
                </span>
                <span className="inline-flex items-center gap-[7px] rounded-full bg-white py-[5px] pr-3 pl-1.5 text-[12.5px] font-semibold text-[#4f33b8] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]">
                  <CalendarDays className="h-3.5 w-3.5 text-[#7c5cf5]" />
                  {formatDate(selected.publishedAt)}
                </span>
              </div>
              <div className="m-[3px] max-h-[150px] overflow-y-auto rounded-[22px] bg-white px-[18px] py-3.5 shadow-[10px_10px_24px_#d8d2ee,-6px_-6px_18px_#fff,0_0_0_1px_#e8e4f4] [scrollbar-color:#d9ccff_transparent] [scrollbar-width:thin]">
                {(previewText || selected.description).split(/\n+/).map((part) => part.trim()).filter(Boolean).map((part, index) => (
                  <p key={`${index}-${part.slice(0, 24)}`} className={cn('text-[13.5px] leading-[1.55] text-[#4a4560]', index > 0 && 'mt-2')}>{part}</p>
                ))}
              </div>
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#e8e4f4] pt-3.5">
                <span className="inline-flex min-w-0 items-center gap-[7px] text-[12.5px] font-medium text-[#8a85a0]">
                  <FileText className="h-[15px] w-[15px] shrink-0 text-[#9b82ff]" />
                  <span className="truncate">{selected.fileName}</span>
                </span>
                <div className="ml-auto flex gap-2 p-[3px]">
                  {previewUrl ? <button type="button" className="rounded-[11px] bg-white px-[18px] py-2.5 text-sm font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]" onClick={() => window.open(previewUrl, '_blank')}>Abrir</button> : null}
                  <button type="button" className="rounded-[11px] bg-white px-[18px] py-2.5 text-sm font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]" onClick={() => void download(selected)}>Baixar</button>
                  {selected && canTouch(selected) ? <button type="button" aria-label="Editar" className="grid h-[42px] w-[42px] place-items-center rounded-[11px] bg-white text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-[#4f33b8]" onClick={() => { const current = selected; setSelected(null); openEditor(current); }}><Pencil className="h-4 w-4" /></button> : null}
                  <button type="button" aria-pressed={isSaved(selected)} className={cn('inline-flex items-center gap-[7px] rounded-[11px] px-[18px] py-2.5 text-sm font-semibold', isSaved(selected) ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500' : 'bg-white text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff,0_0_0_1px_#e8e4f4] hover:bg-[#f6f3ff] hover:text-blue-600')} onClick={() => void favorite(selected)}>
                    <Bookmark className="h-3.5 w-3.5" fill={isSaved(selected) ? 'currentColor' : 'none'} />
                    {isSaved(selected) ? 'Salvo' : 'Salvar'}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <DocumentEditor
        open={editorOpen}
        document={editing}
        canPin={canManage}
        onOpenChange={setEditorOpen}
        documents={documents}
        onSaved={(saved) => { saved.forEach(upsert); setEditorOpen(false); }}
      />
    </>
  );
};

const SOURCE_SYSTEMS: { id: DocumentSystem; label: string }[] = [
  { id: 'pincel', label: 'Pincel' },
  { id: 'prominas', label: 'Prominas' },
];

const DocumentEditor: FC<{
  open: boolean;
  document: CompanyDocument | null;
  documents: CompanyDocument[];
  canPin: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (documents: CompanyDocument[]) => void;
}> = ({ open, document, documents, canPin, onOpenChange, onSaved }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('procedimentos');
  const [system, setSystem] = useState<DocumentSystem>('pincel');
  const [file, setFile] = useState<File | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [over, setOver] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [featured, setFeatured] = useState(false);
  const [grown, setGrown] = useState<'title' | 'desc' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const draftId = useRef(document?.id ?? newDocumentId());
  const [busy, setBusy] = useState(false);
  const attached = file
    ? { fileName: file.name, size: file.size }
    : !replacing && document
      ? { fileName: document.fileName, size: document.fileSize || document.file.size }
      : null;

  useEffect(() => {
    if (!open) return;
    setTitle(document?.title ?? '');
    setDescription(document?.description ?? '');
    setCategory(document?.category ?? 'procedimentos');
    setSystem(document?.system ?? 'pincel');
    setFile(null);
    setReplacing(false);
    setOver(false);
    setFeatured(document?.featured ?? false);
    setGrown(null);
    setBusy(false);
    saving.current = false;
    draftId.current = document?.id ?? newDocumentId();
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [open, document]);

  function revealField(event: FocusEvent<HTMLTextAreaElement>) {
    const node = event.currentTarget;
    window.setTimeout(() => node.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 340);
  }

  function takeFile(next: File | null) {
    if (!next) return;
    if (next.type.startsWith('image/') && next.type !== 'image/gif') {
      setCropFile(next);
      return;
    }
    setFile(next);
    setReplacing(false);
  }

  function clearFile() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
    if (document) setReplacing(true);
  }

  async function submit(published: boolean) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await assertPermission('documents');
    } catch {
      toast.error('Você não tem permissão para enviar documentos.');
      saving.current = false;
      setBusy(false);
      return;
    }
    if (system !== 'pincel' && system !== 'prominas') {
      toast.error('Selecione Pincel ou Prominas.');
      saving.current = false;
      setBusy(false);
      return;
    }
    if (!title.trim() || !description.trim()) {
      toast.error('Preencha o título e a descrição.');
      saving.current = false;
      setBusy(false);
      return;
    }
    if ((!document || replacing) && !file) {
      toast.error('Envie o arquivo do documento.');
      saving.current = false;
      setBusy(false);
      return;
    }
    const storedFile = file ? new Blob([await file.arrayBuffer()], { type: file.type || 'application/octet-stream' }) : document!.file;
    const next: CompanyDocument = {
      id: document?.id ?? draftId.current,
      title: title.trim(),
      subtitle: description.trim().split('\n')[0].slice(0, 120),
      description: description.trim(),
      category,
      system,
      author: document?.author?.trim() || actor().name,
      authorId: document?.authorId || actor().id || undefined,
      publishedAt: document?.publishedAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      published,
      featured: canPin ? featured : Boolean(document?.featured),
      pinnedAt: (canPin ? featured : document?.featured) ? (document?.featured ? document.pinnedAt || document.publishedAt : new Date().toISOString()) : undefined,
      fileName: file?.name ?? document!.fileName,
      fileType: file?.type || document?.fileType || 'application/octet-stream',
      file: storedFile,
      thumbnail: system === 'prominas' ? '/marcas/prominas.png' : '/marcas/pincel.png',
      downloads: document?.downloads ?? 0,
      favorites: document?.favorites ?? [],
    };
    try {
      const saved = withPinLimit(next, documents);
      const stored = await Promise.all(saved.map(saveDocument));
      toast.success(published ? 'Documento publicado.' : 'Documento salvo como rascunho.');
      onSaved(stored);
    } catch {
      toast.error('Não foi possível salvar o documento.');
      saving.current = false;
      setBusy(false);
    }
  }

  const legend = 'mb-1.5 block text-[13.5px] font-semibold text-[#1f1b2e]';
  const pinLabel = featured ? 'Fixado na central' : 'Fixar na central';

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && cropFile) return; onOpenChange(next); }}>
      <DialogContent showCloseButton={false} overlayClassName="bg-slate-900/25 backdrop-blur-md" className="flex h-[min(590px,calc(100vh-32px))] min-h-[420px] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 p-0 shadow-[0_30px_70px_-20px_rgba(31,27,46,0.45),0_0_0_1px_#e8e4f4] sm:max-w-[560px]" onEscapeKeyDown={(event) => { if (cropFile) event.preventDefault(); }} onPointerDownOutside={(event) => { if ((event.target as HTMLElement | null)?.closest('[data-journal-overlay]')) event.preventDefault(); }} onInteractOutside={(event) => { if ((event.target as HTMLElement | null)?.closest('[data-journal-overlay]')) event.preventDefault(); }}>
        <div className="relative shrink-0 px-[26px] pt-5 pb-1">
          <DialogTitle className="text-[21px] font-bold tracking-[-0.015em] text-[#1f1b2e]">{document ? 'Editar documento' : 'Enviar documento'}</DialogTitle>
          <DialogDescription className="mt-1 text-[13.5px] text-[#6b6682]">Categoria, sistema e arquivo ficam disponíveis para a equipe.</DialogDescription>
          <button type="button" aria-label="Fechar" onClick={() => onOpenChange(false)} className="absolute top-4 right-4 grid h-8 w-8 place-items-center rounded-full text-xl text-[#8a85a0] hover:bg-[#f6f3ff] hover:text-[#6644e0]">×</button>
        </div>
        <div ref={bodyRef} className="document-sheet min-h-0 flex-1 overflow-y-auto px-[26px] pt-0.5 pb-2">
          <label className={`${legend} mt-2`} htmlFor="doc-titulo">Título</label>
          <textarea id="doc-titulo" className={cn('activity-field document-title', grown === 'title' && 'is-open')} value={title} placeholder="Digite o título do documento…" onChange={(event) => setTitle(event.target.value)} onFocus={(event) => { setGrown('title'); revealField(event); }} onBlur={() => setGrown(null)} />
          <label className={`${legend} mt-2`} htmlFor="doc-desc">Descrição</label>
          <textarea id="doc-desc" className={cn('activity-field document-desc', grown === 'desc' && 'is-open')} value={description} placeholder="Escreva uma descrição…" onChange={(event) => setDescription(event.target.value)} onPaste={(event) => { pasteFieldText(event); }} onFocus={(event) => { setGrown('desc'); revealField(event); }} onBlur={() => setGrown(null)} />
          <span className={`${legend} mt-2`}>Categoria</span>
          <div className="flex min-h-[46px] items-center gap-1.5" role="group" aria-label="Categoria">
            {DOCUMENT_CATEGORIES.map((item) => {
              const on = category === item.id;
              return <button key={item.id} type="button" aria-pressed={on} onClick={() => setCategory(item.id)} className={cn('choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] outline-none', on ? 'border-transparent bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'border border-[#e8e4f4] bg-white text-[#4a4560]')}>{item.label}</button>;
            })}
          </div>
          <span className={`${legend} mt-2`}>Sistema de origem</span>
          <div className="flex min-h-[46px] items-center gap-1.5" role="group" aria-label="Sistema de origem">
            {SOURCE_SYSTEMS.map((item) => {
              const on = system === item.id;
              return <button key={item.id} type="button" aria-pressed={on} onClick={() => setSystem(item.id)} className={cn('choice-chip flex items-center justify-center gap-1.5 rounded-[11px] text-[13px] outline-none', on ? 'border-transparent bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'border border-[#e8e4f4] bg-white text-[#4a4560]')}>{item.label}</button>;
            })}
          </div>
          <span className={`${legend} mt-2`}>Arquivo</span>
          <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*,.txt" className="hidden" onChange={(event) => { takeFile(event.target.files?.[0] ?? null); event.target.value = ''; }} />
          {attached ? (
            <div className="flex min-h-16 items-center gap-3 rounded-2xl border-[1.5px] border-[#d9ccff] bg-white py-2.5 pr-3 pl-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#ece6ff] text-[#6644e0]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" /></svg>
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[13.5px] font-semibold">{attached.fileName}</b>
                <small className="text-xs text-[#8a85a0]">{fileSize(attached.size)}</small>
              </span>
              <button type="button" aria-label="Remover arquivo" onClick={clearFile} className="grid h-8 w-8 place-items-center rounded-full bg-[#f6f5fa] text-lg text-[#8a85a0] hover:bg-[#fff1f1] hover:text-[#e5484d]">×</button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragEnter={(event) => { event.preventDefault(); setOver(true); }}
              onDragOver={(event) => { event.preventDefault(); setOver(true); }}
              onDragLeave={(event) => { event.preventDefault(); setOver(false); }}
              onDrop={(event) => { event.preventDefault(); setOver(false); takeFile(event.dataTransfer.files?.[0] ?? null); }}
              className={cn('flex min-h-16 w-full items-center gap-3.5 rounded-2xl border-[1.5px] border-dashed border-[#d9ccff] bg-[#fbf9ff] px-4 py-2.5 text-left transition hover:border-[#9b82ff] hover:bg-[#f6f3ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9b82ff]', over && 'border-[#9b82ff] bg-[#f6f3ff]')}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#ece6ff] text-[#6644e0]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
              </span>
              <span className="min-w-0">
                <b className="block text-[13.5px] font-semibold">Arraste o arquivo aqui</b>
                <small className="text-xs text-[#8a85a0]">ou clique para procurar no computador</small>
              </span>
              <span className="ml-auto inline-flex h-[34px] shrink-0 items-center rounded-full bg-white px-3.5 text-[12.5px] font-bold text-[#4f33b8] shadow-[3px_3px_8px_#d8d2ee,-3px_-3px_8px_#fff,0_0_0_1px_#e8e4f4]">Escolher arquivo</span>
            </button>
          )}
        </div>
        {cropFile ? <ImageCrop file={cropFile} onCancel={() => setCropFile(null)} onConfirm={(ready) => { setCropFile(null); setFile(ready); setReplacing(false); }} /> : null}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-[#e8e4f4] bg-white px-[26px] pt-3 pb-3.5">
          <button type="button" disabled={busy} onClick={() => void submit(false)} className="h-11 rounded-full px-4 text-sm font-semibold text-[#4a4560] hover:bg-[#f6f3ff] hover:text-[#4f33b8] disabled:cursor-not-allowed disabled:opacity-50">Rascunho</button>
          <span className="flex-1" />
          {canPin ? <div className="group relative">
            <button type="button" aria-pressed={featured} aria-label={pinLabel} onClick={() => setFeatured((value) => !value)} className={cn('grid h-11 w-11 place-items-center rounded-full', featured ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-[#6b6682] shadow-[5px_5px_12px_#d8d2ee,-4px_-4px_10px_#fff,0_0_0_1px_#e8e4f4] hover:text-blue-600')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z" /></svg>
            </button>
            <span role="tooltip" className="pointer-events-none invisible absolute right-[-4px] bottom-[calc(100%+12px)] z-20 w-[min(300px,78vw)] translate-y-1.5 rounded-[14px] bg-[#1f1b2e] px-3.5 py-3 text-[12.5px] leading-snug text-white opacity-0 shadow-[0_16px_32px_-12px_rgba(31,27,46,0.5)] transition group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
              <b className="mb-1 block text-[13px]">{pinLabel}</b>
              É possível manter até três documentos fixados. Ao atingir esse limite, o documento fixado há mais tempo será desafixado automaticamente. Para escolher qual será removido, desafixe-o manualmente antes de fixar um novo.
              <span className="absolute top-full right-[18px] border-[7px] border-transparent border-t-[#1f1b2e]" />
            </span>
          </div> : null}
          <button type="button" disabled={busy} onClick={() => void submit(true)} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></svg>
            {busy ? 'Publicando...' : 'Publicar'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
