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

export function canManageDocuments(user: { role: string; department?: string }) {
  return /admin|líder|lider|supervis|coordena|diret|vp\b|chief|head|gerente/i.test(user.role);
}

export function categoryLabel(id: DocumentCategory) {
  return DOCUMENT_CATEGORIES.find((item) => item.id === id)?.label ?? id;
}

export function systemLabel(id: DocumentSystem) {
  return DOCUMENT_SYSTEMS.find((item) => item.id === id)?.label ?? id;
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
  if (!response.ok) throw new Error('storage');
  const data = await response.json() as { documents?: CompanyDocument[]; deletedIds?: string[]; initialized?: boolean };
  return {
    documents: Array.isArray(data.documents) ? data.documents.map(fromServer) : [],
    deletedIds: Array.isArray(data.deletedIds) ? data.deletedIds.filter((id) => typeof id === 'string') : [],
    initialized: data.initialized === true,
  };
}

export async function loadDocuments(): Promise<CompanyDocument[]> {
  const library = await fetchLibrary();
  const blocked = new Set(library.deletedIds);
  return library.documents
    .filter((item) => !blocked.has(item.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function syncDocument(document: CompanyDocument) {
  let next = document;
  if (!next.fileUrl && next.file.size > 0) {
    const uploaded = await uploadMedia(new File([next.file], next.fileName, { type: next.fileType || 'application/octet-stream' }));
    next = { ...next, fileUrl: uploaded.url, fileSize: next.file.size };
  }
  if (!next.fileUrl) throw new Error('library');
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
  return next;
}

export async function saveDocument(document: CompanyDocument) {
  return syncDocument(document);
}

export async function deleteDocument(id: string) {
  const response = await fetch(`/api/library/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'include', headers: authHeaders() });
  if (!response.ok) throw new Error('library');
}

export async function toggleFavorite(document: CompanyDocument, userId: string) {
  const favorites = document.favorites.includes(userId)
    ? document.favorites.filter((id) => id !== userId)
    : [...document.favorites, userId];
  return syncDocument({ ...document, favorites });
}

export async function registerDownload(document: CompanyDocument) {
  return syncDocument({ ...document, downloads: document.downloads + 1 });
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
