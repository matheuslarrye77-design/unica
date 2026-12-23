import { uploadMedia } from '@/lib/feed';
import { authHeaders } from '@/lib/session';
import { generateId } from '@/lib/utils';

export type DocumentCategory = 'procedimentos' | 'requerimentos' | 'navegacao';
export type DocumentSystem = 'pincel' | 'prominas';

export type CompanyDocument = {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: DocumentCategory;
  system: DocumentSystem;
  author: string;
  authorId?: string;
  publishedAt: string;
  updatedAt: string;
  published: boolean;
  featured: boolean;
  fileName: string;
  fileType: string;
  file: Blob;
  fileUrl?: string;
  fileSize?: number;
  thumbnail: string;
  downloads: number;
  favorites: string[];
  pinnedAt?: string;
};

export const DOCUMENT_CATEGORIES: { id: DocumentCategory; label: string }[] = [
  { id: 'procedimentos', label: 'Procedimentos' },
  { id: 'requerimentos', label: 'Requerimentos' },
  { id: 'navegacao', label: 'Navegação' },
];

export const DOCUMENT_SYSTEMS: { id: DocumentSystem; label: string }[] = [
  { id: 'prominas', label: 'Prominas' },
  { id: 'pincel', label: 'Pincel' },
];

export const ORIGIN_SYSTEMS = DOCUMENT_SYSTEMS.filter((item) => item.id === 'pincel' || item.id === 'prominas');

export const DOCUMENT_THUMBNAILS = [
  { id: 'procedimento', label: 'Procedimento', src: '/jornal/processos.svg' },
  { id: 'formulario', label: 'Formulário', src: '/jornal/megafone.svg' },
  { id: 'documento', label: 'Documento', src: '/jornal/processos.svg' },
  { id: 'pincel', label: 'Pincel', src: '/jornal/tecnologia.svg' },
  { id: 'prominas', label: 'ProMinas', src: '/jornal/treinamento.svg' },
  { id: 'treinamento', label: 'Treinamento', src: '/jornal/treinamento.svg' },
  { id: 'orientacao', label: 'Orientação', src: '/jornal/palestra.svg' },
  { id: 'importante', label: 'Importante', src: '/jornal/aviso.svg' },
  { id: 'sistema', label: 'Sistema', src: '/jornal/tecnologia.svg' },
  { id: 'calendario', label: 'Calendário', src: '/jornal/calendario.svg' },
] as const;

const DB_NAME = 'unica-documentos';
const STORE = 'documents';
const VERSION_KEY = 'unica-documentos-version';
const HIDDEN_KEY = 'unica-documentos-hidden';
const STORAGE_VERSION = 'foto-2026-10-15';
const SEED_IDS = new Set(['doc-pontividade', 'doc-certificados', 'doc-declaracao', 'doc-prominas', 'doc-boletim', 'doc-financeiro', 'doc-rematricula', 'doc-atendimento']);

export function canManageDocuments(user: { role: string; department?: string }) {
  return /admin|líder|lider|supervis|coordena|diret|vp\b|chief|head|gerente/i.test(user.role)
    || /comunica/i.test(user.department ?? '');
}

export function categoryLabel(id: DocumentCategory) {
  return DOCUMENT_CATEGORIES.find((item) => item.id === id)?.label ?? id;
}

export function systemLabel(id: DocumentSystem) {
  return DOCUMENT_SYSTEMS.find((item) => item.id === id)?.label ?? id;
}

function textFile(title: string, body: string) {
  return new Blob([`${title}\n\n${body}\n`], { type: 'text/plain' });
}

function seed(): CompanyDocument[] {
  const item = (
    partial: Omit<CompanyDocument, 'file' | 'fileType' | 'downloads' | 'favorites' | 'published' | 'publishedAt' | 'updatedAt'> & { body: string; date: string; favorite?: boolean },
  ): CompanyDocument => {
    const stamp = `${partial.date}T15:00:00.000Z`;
    return {
      id: partial.id,
      title: partial.title,
      subtitle: partial.subtitle,
      description: partial.description,
      category: partial.category,
      system: partial.system,
      author: partial.author,
      publishedAt: stamp,
      updatedAt: stamp,
      published: true,
      featured: partial.featured,
      fileName: partial.fileName,
      fileType: 'text/plain',
      file: textFile(partial.title, partial.body),
      thumbnail: partial.system === 'prominas' ? '/marcas/prominas.svg' : '/marcas/pincel.svg',
      downloads: 0,
      favorites: partial.favorite ? ['1'] : [],
      ...(partial.featured ? { pinnedAt: stamp } : {}),
    };
  };
  return [
    item({
      id: 'doc-pontividade',
      title: 'Concessão de pontividade',
      subtitle: 'Como registrar a pontividade no Pincel',
      description: 'Orientações para realização do procedimento de concessão de pontividade.',
      category: 'procedimentos',
      system: 'pincel',
      author: 'Helena Duarte',
      featured: true,
      favorite: true,
      fileName: 'concessao-de-pontividade.txt',
      thumbnail: '/marcas/pincel.svg',
      date: '2026-10-13',
      body: 'Abra o Pincel Atômico, localize o aluno e registre a pontividade conforme a autorização da coordenação. Confira o período letivo antes de salvar.',
    }),
    item({
      id: 'doc-certificados',
      title: 'Onde encontrar certificados',
      subtitle: 'Caminho dentro do Pincel',
      description: 'Passo a passo para localizar a emissão de certificados.',
      category: 'navegacao',
      system: 'pincel',
      author: 'João Ferreira',
      featured: true,
      fileName: 'onde-encontrar-certificados.txt',
      thumbnail: '/marcas/pincel.svg',
      date: '2026-10-11',
      body: 'No Pincel Atômico, entre em Acadêmico, depois Documentos e Certificados. A busca por nome do aluno abre a emissão.',
    }),
    item({
      id: 'doc-declaracao',
      title: 'Requerimento de declaração',
      subtitle: 'Formulário da secretaria',
      description: 'Modelo para solicitar declaração de matrícula ou frequência.',
      category: 'requerimentos',
      system: 'prominas',
      author: 'Ana Santos',
      featured: true,
      fileName: 'requerimento-de-declaracao.txt',
      thumbnail: '/marcas/prominas.svg',
      date: '2026-10-07',
      body: 'Preencha nome, curso e o tipo de declaração no Prominas. A devolução segue o prazo informado no próprio requerimento.',
    }),
    item({
      id: 'doc-prominas',
      title: 'Acesso ao Prominas',
      subtitle: 'Primeiro acesso e recuperação',
      description: 'Como entrar no Prominas e o que fazer quando o acesso não abre.',
      category: 'navegacao',
      system: 'prominas',
      author: 'Caio Mendes',
      featured: false,
      favorite: true,
      fileName: 'acesso-prominas.txt',
      thumbnail: '/marcas/prominas.svg',
      date: '2026-10-05',
      body: 'Use o usuário institucional. Se a senha falhar, a recuperação fica na tela inicial do Prominas, antes de abrir um chamado.',
    }),
    item({
      id: 'doc-boletim',
      title: 'Como acessar o boletim',
      subtitle: 'Consulta no Prominas',
      description: 'Orientação para consultar o boletim.',
      category: 'navegacao',
      system: 'prominas',
      author: 'Marina Costa',
      featured: false,
      favorite: true,
      fileName: 'como-acessar-boletim.txt',
      thumbnail: '/marcas/prominas.svg',
      date: '2026-10-09',
      body: 'No Prominas, o boletim fica em Vida acadêmica. A consulta usa o mesmo perfil institucional.',
    }),
    item({
      id: 'doc-financeiro',
      title: 'Fechamento financeiro do mês',
      subtitle: 'Procedimento no Prominas',
      description: 'O que conferir antes de encerrar o movimento financeiro.',
      category: 'procedimentos',
      system: 'prominas',
      author: 'Helena Duarte',
      featured: false,
      favorite: true,
      fileName: 'fechamento-financeiro.txt',
      thumbnail: '/marcas/prominas.svg',
      date: '2026-10-04',
      body: 'Confira boletos em aberto, acordos e o relatório do dia no Prominas. O fechamento só segue com a conferência registrada.',
    }),
    item({
      id: 'doc-rematricula',
      title: 'Formulário de rematrícula',
      subtitle: 'Requerimento do Prominas',
      description: 'Documento usado na rematrícula do período seguinte.',
      category: 'requerimentos',
      system: 'prominas',
      author: 'Lívia Ramos',
      featured: false,
      fileName: 'formulario-rematricula.txt',
      thumbnail: '/marcas/prominas.svg',
      date: '2026-10-02',
      body: 'O formulário reúne dados cadastrais, curso e a confirmação de continuidade. Anexe o comprovante quando houver pendência.',
    }),
    item({
      id: 'doc-atendimento',
      title: 'Orientação de atendimento',
      subtitle: 'Registro no Pincel Atômico',
      description: 'Como conduzir os pedidos mais comuns no atendimento.',
      category: 'procedimentos',
      system: 'pincel',
      author: 'João Ferreira',
      featured: false,
      fileName: 'orientacao-de-atendimento.txt',
      thumbnail: '/marcas/pincel.svg',
      date: '2026-10-01',
      body: 'Identifique o pedido no Pincel Atômico, confira o cadastro e registre o protocolo antes de encaminhar para outra área.',
    }),
  ];
}

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function readLocal(): Promise<CompanyDocument[]> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  return new Promise<CompanyDocument[]>((resolve, reject) => {
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as CompanyDocument[]);
    request.onerror = () => reject(request.error);
  });
}

function fromServer(row: CompanyDocument): CompanyDocument {
  return {
    ...row,
    file: new Blob([], { type: row.fileType || 'application/octet-stream' }),
    fileSize: row.fileSize || 0,
  };
}

async function fetchLibrary(): Promise<{ documents: CompanyDocument[]; deletedIds: string[]; initialized: boolean }> {
  const response = await fetch('/api/library', { credentials: 'include', headers: authHeaders() });
  if (!response.ok) return { documents: [], deletedIds: [], initialized: false };
  const data = await response.json() as { documents?: CompanyDocument[]; deletedIds?: string[]; initialized?: boolean };
  return {
    documents: Array.isArray(data.documents) ? data.documents.map(fromServer) : [],
    deletedIds: Array.isArray(data.deletedIds) ? data.deletedIds.filter((id) => typeof id === 'string') : [],
    initialized: data.initialized === true,
  };
}

function hiddenSeedIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]') as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

function hideSeed(id: string) {
  const next = hiddenSeedIds();
  next.add(id);
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next])); } catch { /* a exclusão ainda sai da lista desta visita */ }
}

async function dropIds(ids: string[]) {
  if (!ids.length) return;
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  ids.forEach((id) => tx.objectStore(STORE).delete(id));
  await txDone(tx);
}

function preferSavedSeed(base: CompanyDocument, saved: CompanyDocument): CompanyDocument {
  const hasFile = saved.file instanceof Blob && saved.file.size > 0;
  return {
    ...base,
    ...saved,
    file: hasFile ? saved.file : base.file,
    fileType: hasFile ? saved.fileType || base.fileType : base.fileType,
    fileName: saved.fileName || base.fileName,
    fileSize: saved.fileSize || (hasFile ? saved.file.size : base.fileSize),
  };
}

export async function loadDocuments(): Promise<CompanyDocument[]> {
  let refreshSeed = false;
  try {
    refreshSeed = localStorage.getItem(VERSION_KEY) !== STORAGE_VERSION;
    localStorage.setItem(VERSION_KEY, STORAGE_VERSION);
  } catch {
    /* the list still comes from the server */
  }
  if (refreshSeed) await dropIds([...SEED_IDS]).catch(() => undefined);
  const local = await readLocal().catch(() => [] as CompanyDocument[]);
  const library = await fetchLibrary().catch(() => ({ documents: [] as CompanyDocument[], deletedIds: [] as string[], initialized: false }));
  const hidden = hiddenSeedIds();
  const missingDeletes = [...hidden].filter((id) => !library.deletedIds.includes(id));
  if (missingDeletes.length) {
    await fetch('/api/library', {
      method: 'PUT',
      credentials: 'include',
      headers: authHeaders(),
      body: JSON.stringify({ deletedIds: missingDeletes }),
    }).catch(() => undefined);
  }
  const remote = library.documents;
  const blocked = new Set([...library.deletedIds, ...hidden, ...missingDeletes]);
  const remoteIds = new Set(remote.map((item) => item.id));
  const unsynced = local.filter((item) => !SEED_IDS.has(item.id) && !remoteIds.has(item.id) && !blocked.has(item.id) && item.file.size > 0);
  const uploaded: CompanyDocument[] = [];
  for (const item of unsynced) {
    try {
      uploaded.push(await syncDocument(item));
    } catch {
      uploaded.push(item);
    }
  }
  const localById = new Map(local.map((item) => [item.id, item]));
  const byId = new Map<string, CompanyDocument>();
  for (const item of seed()) {
    if (blocked.has(item.id)) continue;
    const saved = localById.get(item.id);
    byId.set(item.id, saved ? preferSavedSeed(item, saved) : item);
  }
  for (const item of remote) if (!blocked.has(item.id)) byId.set(item.id, item);
  for (const item of uploaded) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function put(document: CompanyDocument) {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(document);
  await txDone(tx);
}

async function syncDocument(document: CompanyDocument) {
  let next = document;
  if (!next.fileUrl && next.file.size > 0) {
    const uploaded = await uploadMedia(new File([next.file], next.fileName, { type: next.fileType || 'application/octet-stream' }));
    next = { ...next, fileUrl: uploaded.url, fileSize: next.file.size };
  }
  if (next.fileUrl) {
    const response = await fetch('/api/library', {
      method: 'PUT',
      credentials: 'include',
      headers: authHeaders(),
      body: JSON.stringify({
        document: {
          id: next.id,
          title: next.title,
          subtitle: next.subtitle,
          description: next.description,
          category: next.category,
          system: next.system,
          author: next.author,
          ...(next.authorId ? { authorId: next.authorId } : {}),
          publishedAt: next.publishedAt,
          updatedAt: next.updatedAt,
          published: next.published,
          featured: next.featured,
          fileName: next.fileName,
          fileType: next.fileType,
          fileUrl: next.fileUrl,
          fileSize: next.fileSize || next.file.size,
          thumbnail: next.thumbnail,
          downloads: next.downloads,
          favorites: next.favorites,
          ...(next.pinnedAt ? { pinnedAt: next.pinnedAt } : {}),
        },
      }),
    });
    if (!response.ok) throw new Error('library');
  }
  await put(next);
  return next;
}

export async function saveDocument(document: CompanyDocument) {
  if (SEED_IDS.has(document.id)) {
    await put(document);
    return document;
  }
  return syncDocument(document);
}

export async function deleteDocument(id: string) {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await txDone(tx);
  if (SEED_IDS.has(id)) hideSeed(id);
  await fetch(`/api/library/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'include', headers: authHeaders() }).catch(() => undefined);
}

export async function toggleFavorite(document: CompanyDocument, userId: string) {
  const favorites = document.favorites.includes(userId)
    ? document.favorites.filter((id) => id !== userId)
    : [...document.favorites, userId];
  const next = { ...document, favorites };
  await put(next);
  return next;
}

export async function registerDownload(document: CompanyDocument) {
  const next = { ...document, downloads: document.downloads + 1 };
  if (SEED_IDS.has(document.id) || !next.fileUrl) {
    await put(next);
    return next;
  }
  return syncDocument(next);
}

export function downloadDocument(document: CompanyDocument) {
  if (document.fileUrl) {
    const link = window.document.createElement('a');
    link.href = document.fileUrl;
    link.download = document.fileName;
    link.click();
    return;
  }
  const url = URL.createObjectURL(document.file);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = document.fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function newDocumentId() {
  return generateId();
}
