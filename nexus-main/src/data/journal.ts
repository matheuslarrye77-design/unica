import { uploadMedia } from '@/lib/feed';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { actor, authHeaders, getDemoId } from '@/lib/session';
import { generateId } from '@/lib/utils';


export type JournalCategory = 'processos' | 'urgente' | 'social' | 'treinamentos';
export type JournalStatus = 'published' | 'draft' | 'removed';
export type JournalMediaKind = 'image' | 'audio' | 'video' | 'document';

export type JournalMedia = {
  id: string;
  name: string;
  kind: JournalMediaKind;
  url: string;
  start?: number;
  duration?: number;
};

export type JournalCommentMedia = {
  kind: 'gif' | 'sticker' | 'image' | 'video' | 'audio' | 'document';
  url: string;
  name?: string;
};

export type JournalCommentBlock =
  | { type: 'text'; text: string }
  | { type: JournalCommentMedia['kind']; url: string; name?: string };

export type JournalComment = {
  id: string;
  author: string;
  text: string;
  date: string;
  replyTo?: string;
  likes?: number;
  likedBy?: string[];
  media?: JournalCommentMedia[];
  blocks?: JournalCommentBlock[];
};

export type JournalArticle = {
  id: string;
  title: string;
  content: string;
  category: JournalCategory;
  cover: string;
  date: string;
  author: string;
  authorId?: string;
  status: JournalStatus;
  pinned: boolean;
  pinnedAt?: string;
  media: JournalMedia[];
  comments: JournalComment[];
  reactions: number;
  reactedBy: string[];
};

export type JournalDraft = {
  title: string;
  content: string;
  category: JournalCategory;
  cover: string;
  date: string;
  author: string;
  authorId?: string;
  status: JournalStatus;
  pinned: boolean;
  media: JournalMedia[];
};

export const JOURNAL_CATEGORIES: { id: JournalCategory; label: string; description: string }[] = [
  { id: 'processos', label: 'Processos', description: 'Procedimentos, mudanças operacionais e orientações' },
  { id: 'urgente', label: 'Urgente', description: 'Avisos que pedem atenção imediata' },
  { id: 'social', label: 'Social', description: 'Reuniões, eventos e ações internas' },
  { id: 'treinamentos', label: 'Treinamentos', description: 'Cursos, workshops e materiais de aprendizagem' },
];

export const COVER_LIBRARY = [
  { id: 'reuniao', label: 'Reunião', src: '/jornal/capas/reuniao.jpg' },
  { id: 'treinamento', label: 'Treinamento', src: '/jornal/capas/treinamento.jpg' },
  { id: 'palestra', label: 'Palestra', src: '/jornal/capas/palestra.jpg' },
  { id: 'processos', label: 'Processos', src: '/jornal/capas/processos.jpg' },
  { id: 'urgente', label: 'Urgente', src: '/jornal/capas/urgente.jpg' },
  { id: 'evento', label: 'Evento', src: '/jornal/capas/evento.jpg' },
  { id: 'equipe', label: 'Equipe', src: '/jornal/capas/equipe.jpg' },
  { id: 'tecnologia', label: 'Tecnologia', src: '/jornal/capas/tecnologia.jpg' },
  { id: 'calendario', label: 'Calendário', src: '/jornal/capas/calendario.jpg' },
] as const;

const LEGACY_COVERS: Record<string, string> = {
  '/jornal/evento.svg': '/jornal/capas/evento.jpg',
  '/jornal/processos.svg': '/jornal/capas/processos.jpg',
  '/jornal/aviso.svg': '/jornal/capas/urgente.jpg',
  '/jornal/reuniao.svg': '/jornal/capas/reuniao.jpg',
  '/jornal/treinamento.svg': '/jornal/capas/treinamento.jpg',
  '/jornal/palestra.svg': '/jornal/capas/palestra.jpg',
  '/jornal/equipe.svg': '/jornal/capas/equipe.jpg',
  '/jornal/calendario.svg': '/jornal/capas/calendario.jpg',
  '/jornal/tecnologia.svg': '/jornal/capas/tecnologia.jpg',
  '/jornal/megafone.svg': '/jornal/capas/evento.jpg',
};

export const PIN_LIMIT = 3;
export const SAVE_LIMIT = 200;
export const TITLE_LIMIT = 150;
export const CONTENT_LIMIT = 10000;
const STORAGE_KEY = 'unica-journal';
const SAVED_KEY = 'unica-journal-saved';
const COVERS_KEY = 'unica-journal-covers';
const INLINE_KEY = 'unica-journal-inline';
const JOURNAL_VERSION = 'foto-2026-10-15';

export function categoryLocksDate(category: JournalCategory) {
  return category === 'processos' || category === 'urgente';
}

export function canManageJournal(user: { role: string; department?: string }) {
  return /admin|líder|lider|supervis|coordena|diret|vp\b|chief|head|gerente/i.test(user.role)
    || /comunica/i.test(user.department ?? '');
}

export function categoryLabel(category: JournalCategory) {
  return JOURNAL_CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

// Capas antigas da biblioteca não entram como foto enviada.
const LIBRARY_COVER = /^\/jornal\/(?:capas\/|[^/]+\.svg$)/i;

export type JournalCoverAsset = { id: string; url: string; createdAt: string };

function readAssets(key: string): JournalCoverAsset[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]') as JournalCoverAsset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function journalCovers(): JournalCoverAsset[] {
  return readAssets(COVERS_KEY);
}

export function resolveJournalAsset(value: string) {
  if (!value.startsWith('lib:')) return value;
  const id = value.slice(4);
  return journalCovers().find((item) => item.id === id)?.url
    ?? readAssets(INLINE_KEY).find((item) => item.id === id)?.url
    ?? '';
}

function writeCovers(next: JournalCoverAsset[]) {
  localStorage.setItem(COVERS_KEY, JSON.stringify(next.slice(0, 40)));
  notify();
}

export function saveJournalCover(url: string) {
  const asset: JournalCoverAsset = { id: generateId(), url, createdAt: new Date().toISOString() };
  writeCovers([asset, ...journalCovers()]);
  pushJournal();
  return asset;
}

function replaceCoverUrl(id: string, url: string) {
  writeCovers(journalCovers().map((item) => (item.id === id ? { ...item, url } : item)));
}

function durableCover(url: string) {
  return url.startsWith('/api/') || url.startsWith('/jornal/') || url.startsWith('https://') || url.startsWith('http://');
}

function shareableCovers() {
  return journalCovers().filter((item) => durableCover(item.url));
}

function adoptRemoteCovers(remote: JournalCoverAsset[]) {
  const map = new Map<string, JournalCoverAsset>();
  [...journalCovers(), ...remote].forEach((item) => {
    if (!item.id || !item.url) return;
    const current = map.get(item.id);
    if (!current || (!durableCover(current.url) && durableCover(item.url))) map.set(item.id, item);
  });
  writeCovers([...map.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt)));
}

export function saveJournalInline(url: string) {
  const asset: JournalCoverAsset = { id: generateId(), url, createdAt: new Date().toISOString() };
  const next = [asset, ...readAssets(INLINE_KEY)].slice(0, 200);
  localStorage.setItem(INLINE_KEY, JSON.stringify(next));
  notify();
  return asset;
}

export function deleteJournalCover(id: string) {
  writeCovers(journalCovers().filter((item) => item.id !== id));
  pushJournal();
}

export function isUserCover(cover: string) {
  const value = resolveJournalAsset(cover.trim());
  if (!value || LIBRARY_COVER.test(value)) return false;
  return value.startsWith('data:image/') || value.startsWith('blob:') || value.startsWith('/api/') || value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/');
}

export function articleCover(article: Pick<JournalArticle, 'cover' | 'media'>) {
  const cover = resolveJournalAsset(article.cover);
  if (isUserCover(cover)) return cover;
  const image = article.media.find((item) => item.kind === 'image' && isUserCover(item.url));
  return image ? resolveJournalAsset(image.url) : '';
}

const PIECE_MARK = /\{\{(?:img:lib:[a-z0-9]+|file:(?:video|audio|document):[^}]+)\}\}/g;

export function journalPlainText(content: string) {
  return content.replace(PIECE_MARK, ' ').replace(/\s+/g, ' ').trim();
}

export type JournalPiece =
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'image'; ref: string }
  | { id: string; kind: 'video' | 'audio' | 'document'; url: string; name: string; start?: number; duration?: number };

function isFilePiece(piece: JournalPiece): piece is Extract<JournalPiece, { kind: 'video' | 'audio' | 'document' }> {
  return piece.kind === 'video' || piece.kind === 'audio' || piece.kind === 'document';
}

export function parseJournalPieces(content: string): JournalPiece[] {
  const parts = content.split(/(\{\{img:lib:[a-z0-9]+\}\}|\{\{file:(?:video|audio|document):[^}]+\}\})/g).filter((part) => part !== '');
  if (parts.length === 0) return [{ id: 'texto', kind: 'text', text: '' }];
  const pieces: JournalPiece[] = [];
  parts.forEach((part, index) => {
    const mark = part.match(/^\{\{img:(lib:[a-z0-9]+)\}\}$/);
    if (mark?.[1]) {
      const previous = pieces[pieces.length - 1];
      if (!previous || previous.kind !== 'text') pieces.push({ id: `gap-${index}`, kind: 'text', text: '' });
      pieces.push({ id: `img-${index}`, kind: 'image', ref: mark[1] });
      return;
    }
    const file = part.match(/^\{\{file:(video|audio|document):([^}]+)\}\}$/);
    if (file?.[1] === 'video' || file?.[1] === 'audio' || file?.[1] === 'document') {
      const previous = pieces[pieces.length - 1];
      if (!previous || previous.kind !== 'text') pieces.push({ id: `gap-${index}`, kind: 'text', text: '' });
      pieces.push({ id: `file-${index}`, kind: file[1], url: file[2] ?? '', name: '' });
      return;
    }
    pieces.push({ id: `texto-${index}`, kind: 'text', text: part });
  });
  if (pieces[0]?.kind !== 'text') pieces.unshift({ id: 'texto-inicio', kind: 'text', text: '' });
  if (pieces[pieces.length - 1]?.kind !== 'text') pieces.push({ id: 'texto-fim', kind: 'text', text: '' });
  return pieces;
}

export function serializeJournalPieces(pieces: JournalPiece[]) {
  return pieces
    .map((piece) => {
      if (piece.kind === 'text') return piece.text.replace(/\u200B/g, '');
      if (piece.kind === 'image') return `{{img:${piece.ref}}}`;
      return piece.url ? `{{file:${piece.kind}:${piece.url}}}` : '';
    })
    .join('');
}

export function hydrateJournalPieces(content: string, media: JournalMedia[]) {
  return parseJournalPieces(content).map((piece) => {
    if (!isFilePiece(piece)) return piece;
    const known = media.find((item) => item.kind === piece.kind && item.url === piece.url);
    if (!known) return piece;
    return { ...piece, name: known.name || piece.name, start: known.start, duration: known.duration };
  });
}

export function readingMinutes(content: string) {
  const words = journalPlainText(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

export function articleSummary(content: string) {
  const clean = journalPlainText(content);
  return clean.length > 160 ? `${clean.slice(0, 157)}…` : clean;
}

export function mediaKind(file: File): JournalMediaKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('video/')) return 'video';
  return 'document';
}

const THREAD_LINES = ['Combinado.', 'Vou avisar a equipe.', 'Ficou claro.', 'Pode seguir assim.'];
const THREAD_VOICES = ['Ana Santos', 'Caio Mendes', 'João Ferreira', 'Lívia Ramos'];

function thread(prefix: string, count: number): JournalComment[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index + 1}`,
    author: THREAD_VOICES[index % THREAD_VOICES.length],
    text: THREAD_LINES[index % THREAD_LINES.length],
    date: '2026-10-14T15:00:00.000Z',
  }));
}

const seed: JournalArticle[] = [
  {
    id: 'j-roteiro',
    title: 'Roteiro da integração de novos colaboradores',
    content: 'O roteiro de integração apresenta a Única, as áreas e o primeiro mês de quem chega.\n\nA visita começa na recepção, segue pela Comunicação e termina com o time de destino. O material de apoio fica nesta publicação.',
    category: 'social',
    cover: '/jornal/capas/integracao.jpg',
    date: '2026-10-14T18:00:00.000Z',
    author: 'Helena Duarte',
    status: 'published',
    pinned: true,
    pinnedAt: '2026-10-14T09:00:00.000Z',
    media: [],
    comments: thread('roteiro', 24),
    reactions: 1,
    reactedBy: [],
  },
  {
    id: 'j-atualizacao',
    title: 'Atualização dos processos internos',
    content: 'Os processos internos foram revisados para deixar cada etapa com um responsável e um prazo visível.\n\nA planilha de acompanhamento passa a ser a referência única. A orientação anterior deixa de valer.',
    category: 'processos',
    cover: '/jornal/capas/teclado.jpg',
    date: '2026-10-13T18:00:00.000Z',
    author: 'João Ferreira',
    status: 'published',
    pinned: true,
    pinnedAt: '2026-10-13T18:00:00.000Z',
    media: [],
    comments: thread('atualizacao', 11),
    reactions: 0,
    reactedBy: [],
  },
  {
    id: 'j-manutencao',
    title: 'Manutenção no sistema de acesso',
    content: 'O sistema de acesso entra em manutenção para atualizar as credenciais e o registro de entrada.\n\nDurante a janela, use a recepção para liberar visitantes. O retorno previsto é no mesmo dia.',
    category: 'urgente',
    cover: '/jornal/capas/monitores.jpg',
    date: '2026-10-13T16:00:00.000Z',
    author: 'Helena Duarte',
    status: 'published',
    pinned: true,
    pinnedAt: '2026-10-13T16:00:00.000Z',
    media: [],
    comments: thread('manutencao', 18),
    reactions: 1,
    reactedBy: [],
  },
  {
    id: 'j-endo',
    title: 'Campanha de Endomarketing — Juntos somos mais fortes',
    content: 'A campanha de endomarketing começa nesta semana. A ideia é celebrar o que a equipe já construiu e deixar visível o que vem pela frente.\n\nParticipe das ações no auditório, acompanhe os comunicados e compartilhe um registro do seu time. As peças oficiais ficam disponíveis para quem for publicar nos canais internos.\n\nQuem quiser sugerir uma história da própria área pode falar com a Comunicação.',
    category: 'social',
    cover: '/jornal/fotos/equipe.jpg',
    date: '2026-10-14T12:00:00.000Z',
    author: 'Helena Duarte',
    status: 'published',
    pinned: false,
    media: [],
    comments: [{ id: 'c1', author: 'Ana Santos', text: 'A equipe de Design já separou os registros da semana.', date: '2026-10-14T12:00:00.000Z' }],
    reactions: 24,
    reactedBy: [],
  },
  {
    id: 'j-matricula',
    title: 'Novo procedimento de matrícula',
    content: 'O fluxo de matrícula muda a partir desta segunda. O registro da aluna ou do aluno passa a ser conferido em duas etapas antes da confirmação.\n\nA primeira etapa continua na secretaria. A segunda é a validação acadêmica, que precisa estar concluída no mesmo dia.\n\nO passo a passo completo está descrito abaixo e substitui a orientação anterior.',
    category: 'processos',
    cover: '/jornal/fotos/processos.jpg',
    date: '2026-10-13T14:00:00.000Z',
    author: 'João Ferreira',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 11,
    reactedBy: [],
  },
  {
    id: 'j-sistemas',
    title: 'Interrupção programada dos sistemas',
    content: 'Na quinta-feira, das 22h às 23h30, o ambiente acadêmico ficará indisponível para manutenção.\n\nSalve os registros em andamento antes desse horário. Atendimentos presenciais seguem normalmente.\n\nSe algo continuar fora depois das 23h30, avise a coordenação imediatamente.',
    category: 'urgente',
    cover: '/jornal/capas/urgente.jpg',
    date: '2026-10-13T12:00:00.000Z',
    author: 'Helena Duarte',
    status: 'published',
    pinned: false,
    media: [],
    comments: [{ id: 'c2', author: 'Caio Mendes', text: 'Vou avisar o atendimento da noite.', date: '2026-10-13T12:00:00.000Z' }],
    reactions: 18,
    reactedBy: [],
  },
  {
    id: 'j-reuniao',
    title: 'Reunião geral na sexta',
    content: 'Na sexta, às 14h, a reunião geral acontece no auditório principal. A pauta cobre a campanha interna, o calendário do semestre e um ponto trazido por cada área.\n\nLevem uma decisão que o time precisa tomar junto. A duração prevista é de uma hora.',
    category: 'social',
    cover: '/jornal/capas/reuniao.jpg',
    date: '2026-10-12T15:00:00.000Z',
    author: 'Helena Duarte',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 9,
    reactedBy: [],
  },
  {
    id: 'j-produto',
    title: 'Treinamento de produto para quem entrou neste semestre',
    content: 'O treinamento de produto acontece no dia 17 de outubro, das 14h às 16h, na Sala 2 do bloco acadêmico.\n\nÉ voltado para quem entrou neste semestre. As vagas são limitadas e a presença precisa ser confirmada no calendário.\n\nO material de apoio fica nesta publicação depois do encontro.',
    category: 'treinamentos',
    cover: '/jornal/capas/treinamento.jpg',
    date: '2026-10-11T15:00:00.000Z',
    author: 'Lívia Ramos',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 7,
    reactedBy: [],
  },
  {
    id: 'j-palestra',
    title: 'Palestra de integração das áreas acadêmicas',
    content: 'Na próxima terça, a palestra de integração reúne secretaria, coordenação e comunicação. O tema é como uma informação sai da área e chega ao restante da empresa sem se perder.\n\nO encontro é aberto. Chegue alguns minutos antes para acomodar a equipe.',
    category: 'processos',
    cover: '/jornal/capas/palestra.jpg',
    date: '2026-10-10T15:00:00.000Z',
    author: 'Marina Costa',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 6,
    reactedBy: [],
  },
  {
    id: 'j-workshop',
    title: 'Workshop de atendimento ao aluno',
    content: 'O workshop cobre as conversas mais comuns do balcão: rematrícula, documentos pendentes e mudança de turma.\n\nHaverá exercícios curtos e um roteiro para levar de volta à equipe. Quem já participou da edição anterior pode ir só ao segundo horário.',
    category: 'treinamentos',
    cover: '/jornal/capas/treinamento.jpg',
    date: '2026-10-09T15:00:00.000Z',
    author: 'Lívia Ramos',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 4,
    reactedBy: [],
  },
  {
    id: 'j-fechamento',
    title: 'Orientações para o fechamento do mês',
    content: 'Antes do fechamento, cada área confere pendências abertas e registra o que ficou para o mês seguinte.\n\nO prazo interno é a última sexta útil. Documentos sem responsável não entram no fechamento e voltam para a área de origem.',
    category: 'processos',
    cover: '/jornal/capas/processos.jpg',
    date: '2026-10-08T15:00:00.000Z',
    author: 'João Ferreira',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 5,
    reactedBy: [],
  },
  {
    id: 'j-confraternizacao',
    title: 'Confraternização da equipe no fim do mês',
    content: 'A confraternização será na área comum, depois do expediente, no último dia útil do mês.\n\nA presença é livre. Quem tiver restrição alimentar pode avisar a Comunicação até a semana anterior.',
    category: 'social',
    cover: '/jornal/capas/equipe.jpg',
    date: '2026-10-07T15:00:00.000Z',
    author: 'Ana Santos',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 15,
    reactedBy: [],
  },
  {
    id: 'j-calendario',
    title: 'Calendário acadêmico do semestre',
    content: 'O calendário do semestre foi atualizado com feriados, recessos e as datas de conselho. A versão anterior deixa de valer.\n\nUse esta publicação como referência quando for marcar reunião ou treinamento em cima de um dia letivo.',
    category: 'processos',
    cover: '/jornal/capas/calendario.jpg',
    date: '2026-10-06T15:00:00.000Z',
    author: 'Matheus Larrie',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 8,
    reactedBy: [],
  },
  {
    id: 'j-tecnologia',
    title: 'Canal único para chamados de tecnologia',
    content: 'Pedidos de acesso, equipamento e sistema passam a entrar por um único canal. Mensagens soltas no chat deixam de valer como abertura de chamado.\n\nDescreva o que parou, quem é afetado e desde quando. Isso encurta o retorno.',
    category: 'urgente',
    cover: '/jornal/capas/tecnologia.jpg',
    date: '2026-10-05T15:00:00.000Z',
    author: 'Caio Mendes',
    status: 'published',
    pinned: false,
    media: [],
    comments: [],
    reactions: 3,
    reactedBy: [],
  },
];

const RETIRED_DRAFT_IDS = ['j-rascunho'];

const DELETED_KEY = 'unica-journal-deleted';
const READY_KEY = 'unica-journal-ready';

function readDeleted(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DELETED_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function rememberDeleted(id: string) {
  const next = [...new Set([...readDeleted(), id])];
  localStorage.setItem(DELETED_KEY, JSON.stringify(next));
}

function foldAuthor(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function restorePublishedAuthors(list: JournalArticle[]) {
  if (typeof window === 'undefined') return list;
  const me = actor();
  const mine = me.name.trim();
  if (!mine || foldAuthor(mine) === foldAuthor('Matheus Larrie') || !canManageJournal(me)) return list;
  const seedIds = new Set(seed.map((article) => article.id));
  let changed = false;
  const next = list.map((article) => {
    if (seedIds.has(article.id) || foldAuthor(article.author) !== foldAuthor('Matheus Larrie')) return article;
    changed = true;
    return { ...article, author: mine, authorId: me.id };
  });
  return changed ? next : list;
}

let articles = readStored();
const restoredAtStart = restorePublishedAuthors(articles);
if (restoredAtStart !== articles) {
  articles = restoredAtStart;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(articles));
    localStorage.setItem(READY_KEY, '1');
  } catch {
    /* a lista restaurada continua na memória */
  }
}

function parkDescriptionImages() {
  const covers = readAssets(COVERS_KEY);
  if (!covers.length) return;
  const coverIds = new Set(articles.flatMap((article) => (article.cover.startsWith('lib:') ? [article.cover.slice(4)] : [])));
  const descriptionIds = new Set<string>();
  articles.forEach((article) => {
    for (const match of article.content.matchAll(/\{\{img:lib:([a-z0-9]+)\}\}/g)) {
      if (match[1]) descriptionIds.add(match[1]);
    }
  });
  const moveIds = new Set([...descriptionIds].filter((id) => !coverIds.has(id)));
  if (!moveIds.size) return;
  const moving = covers.filter((item) => moveIds.has(item.id));
  if (!moving.length) return;
  const inline = readAssets(INLINE_KEY);
  const known = new Set(inline.map((item) => item.id));
  localStorage.setItem(COVERS_KEY, JSON.stringify(covers.filter((item) => !moveIds.has(item.id))));
  localStorage.setItem(INLINE_KEY, JSON.stringify([...moving.filter((item) => !known.has(item.id)), ...inline]));
}

parkDescriptionImages();
const listeners = new Set<() => void>();

function readStored(): JournalArticle[] {
  try {
    const ready = localStorage.getItem(READY_KEY) === '1';
    if (localStorage.getItem('unica-journal-version') !== JOURNAL_VERSION) {
      localStorage.setItem('unica-journal-version', JOURNAL_VERSION);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return ready ? [] : seed;
    const parsed = JSON.parse(raw) as JournalArticle[];
    if (!Array.isArray(parsed)) return ready ? [] : seed;
    if (parsed.length === 0) return [];
    let changed = false;
    const migrated = parsed.map((article) => {
      let next = article;
      const cover = article.id === 'j-atualizacao' && article.cover === '/jornal/fotos/processos.jpg'
        ? '/jornal/capas/teclado.jpg'
        : article.cover === '/jornal/capas/evento.jpg'
          ? '/jornal/fotos/equipe.jpg'
          : article.id === 'j-matricula' && article.cover === '/jornal/capas/processos.jpg'
            ? '/jornal/fotos/processos.jpg'
            : LEGACY_COVERS[article.cover];
      if (cover && cover !== article.cover) next = { ...next, cover };
      if (next.pinned && !next.pinnedAt) next = { ...next, pinnedAt: next.date };
      if (next.id === 'j-rascunho' && next.title === 'Roteiro da integração de novos colaboradores') next = { ...next, title: 'Rascunho do roteiro de boas-vindas' };
      if (next !== article) changed = true;
      return next;
    });
    const blocked = new Set([...readDeleted(), ...RETIRED_DRAFT_IDS]);
    const kept = migrated.filter((article) => !blocked.has(article.id));
    if (changed || kept.length !== migrated.length) {
      const deleted = [...new Set([...readDeleted(), ...RETIRED_DRAFT_IDS.filter((id) => migrated.some((article) => article.id === id))])];
      localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
      localStorage.setItem(READY_KEY, '1');
    }
    return kept;
  } catch {
    return seed;
  }
}

function commit(next: JournalArticle[]) {
  const previous = articles;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem(READY_KEY, '1');
  } catch {
    articles = previous;
    throw new Error('storage');
  }
  articles = next;
  listeners.forEach((listener) => listener());
  pushJournal();
}

function notify() {
  articles = articles.slice();
  listeners.forEach((listener) => listener());
}

export function getJournalArticles() {
  return articles;
}

export function subscribeJournal(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function pinnedArticles(list = articles) {
  return list
    .filter((article) => article.status === 'published' && article.pinned)
    .sort((a, b) => (b.pinnedAt ?? b.date).localeCompare(a.pinnedAt ?? a.date))
    .slice(0, PIN_LIMIT);
}

function withPin(list: JournalArticle[], id: string, pinned: boolean, stamp?: string) {
  if (!pinned) {
    return { list: list.map((article) => (article.id === id ? { ...article, pinned: false, pinnedAt: undefined } : article)), replacedId: undefined as string | undefined };
  }
  let next = list;
  const current = next.find((article) => article.id === id);
  const already = Boolean(current?.pinned && stamp);
  let replacedId: string | undefined;
  if (!already) {
    const pinnedOnes = next.filter((article) => article.pinned && article.status === 'published' && article.id !== id);
    if (pinnedOnes.length >= PIN_LIMIT) {
      const oldest = [...pinnedOnes].sort((a, b) => (a.pinnedAt ?? a.date).localeCompare(b.pinnedAt ?? b.date))[0];
      replacedId = oldest?.id;
      if (oldest) next = next.map((article) => (article.id === oldest.id ? { ...article, pinned: false, pinnedAt: undefined } : article));
    }
  }
  const pinnedAt = stamp ?? new Date().toISOString();
  next = next.map((article) => (article.id === id ? { ...article, pinned: true, pinnedAt } : article));
  return { list: next, replacedId };
}

function fitJournalContent(content: string) {
  if (journalPlainText(content).length <= CONTENT_LIMIT) return content;
  let used = 0;
  const pieces = parseJournalPieces(content).map((piece) => {
    if (piece.kind !== 'text') return piece;
    const text = piece.text.slice(0, Math.max(0, CONTENT_LIMIT - used));
    used += text.length;
    return { ...piece, text };
  });
  return serializeJournalPieces(pieces);
}

function localToday() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function localDay(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function publicationDate(category: JournalCategory, value: string, previous?: string) {
  const today = localToday();
  const day = localDay(value);
  if (categoryLocksDate(category)) return `${today}T12:00:00`;
  if (day < today) {
    if (previous && localDay(previous) === day) return previous.includes('T') ? previous : `${day}T12:00:00`;
    return `${today}T12:00:00`;
  }
  return value.includes('T') ? value : `${value}T12:00:00`;
}

export function saveJournalArticle(draft: JournalDraft, id?: string) {
  const current = id ? articles.find((article) => article.id === id) : undefined;
  const articleId = id ?? generateId();
  const next: JournalArticle = {
    id: articleId,
    title: draft.title.trim().slice(0, TITLE_LIMIT),
    content: fitJournalContent(draft.content),
    category: draft.category,
    cover: resolveJournalAsset(draft.cover) || draft.cover,
    date: new Date(publicationDate(draft.category, draft.date, current?.date)).toISOString(),
    author: draft.author.trim(),
    authorId: draft.authorId || current?.authorId,
    status: draft.status,
    pinned: false,
    pinnedAt: current?.pinnedAt,
    media: draft.media,
    comments: current?.comments ?? [],
    reactions: current?.reactions ?? 0,
    reactedBy: current?.reactedBy ?? [],
  };
  const listed = id ? articles.map((article) => (article.id === id ? next : article)) : [next, ...articles];
  const pinned = withPin(listed, articleId, draft.pinned && draft.status === 'published', current?.pinned ? current.pinnedAt : undefined);
  commit(pinned.list);
  return { article: pinned.list.find((article) => article.id === articleId) ?? next, replacedId: pinned.replacedId };
}

function writeSaved(ids: string[]) {
  const next = [...new Set(ids.filter((item) => typeof item === 'string' && item))].slice(0, SAVE_LIMIT);
  localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  notify();
  return next;
}

function pushSaved(ids: string[]) {
  if (typeof window === 'undefined') return;
  void fetch('/api/journal/saved', {
    method: 'PUT',
    credentials: 'include',
    headers: journalHeaders(),
    body: JSON.stringify({ ids }),
  }).catch(() => undefined);
}

function dropSaved(id: string) {
  const saved = writeSaved(savedJournalIds().filter((item) => item !== id));
  pushSaved(saved);
}

export function deleteJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'draft') return false;
  rememberDeleted(id);
  commit(articles.filter((article) => article.id !== id));
  dropSaved(id);
  return true;
}

export function archiveJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'published') return false;
  commit(articles.map((article) => (article.id === id ? { ...article, status: 'removed' as const, pinned: false, pinnedAt: undefined } : article)));
  return true;
}

export function restoreJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'removed') return false;
  commit(articles.map((article) => (article.id === id ? { ...article, status: 'published' as const, pinned: false, pinnedAt: undefined } : article)));
  return true;
}

export function purgeJournalArticle(id: string) {
  const current = articles.find((article) => article.id === id);
  if (!current || current.status !== 'removed') return false;
  rememberDeleted(id);
  commit(articles.filter((article) => article.id !== id));
  dropSaved(id);
  return true;
}

export function toggleJournalPin(id: string) {
  const article = articles.find((item) => item.id === id);
  if (!article || article.status !== 'published') return { ok: false as const };
  const pinned = withPin(articles, id, !article.pinned, article.pinned ? article.pinnedAt : undefined);
  commit(pinned.list);
  return { ok: true as const, pinned: !article.pinned, replacedId: pinned.replacedId };
}

function readSavedIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as string[];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function savedJournalIds() {
  return readSavedIds().slice(0, SAVE_LIMIT);
}

export function trimSavedJournal() {
  const ids = readSavedIds();
  if (ids.length <= SAVE_LIMIT) return ids;
  const next = ids.slice(0, SAVE_LIMIT);
  localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  notify();
  return next;
}

export function toggleJournalSave(id: string) {
  const current = readSavedIds();
  const next = writeSaved(current.includes(id) ? current.filter((item) => item !== id) : [id, ...current]);
  pushSaved(next);
  return next.includes(id);
}

export function toggleJournalReaction(id: string, name: string) {
  commit(articles.map((article) => {
    if (article.id !== id) return article;
    const reacted = article.reactedBy.includes(name);
    return {
      ...article,
      reactedBy: reacted ? article.reactedBy.filter((person) => person !== name) : [...article.reactedBy, name],
      reactions: Math.max(0, article.reactions + (reacted ? -1 : 1)),
    };
  }));
}

export function addJournalComment(id: string, author: string, text: string, replyTo?: string, media?: JournalCommentMedia[], blocks?: JournalCommentBlock[]) {
  const pieces = (media ?? []).filter((item) => item.url && !item.url.startsWith('blob:')).slice(0, 8);
  const saved: JournalCommentBlock[] = [];
  (blocks ?? []).forEach((block) => {
    if (saved.length >= 24) return;
    if (block.type === 'text') {
      const text = block.text.slice(0, 2000);
      if (text.trim() || text.includes('\n')) saved.push({ type: 'text', text });
      return;
    }
    if (block.url && !block.url.startsWith('blob:')) saved.push(block);
  });
  const comment: JournalComment = {
    id: generateId(),
    author,
    text: text.trim(),
    date: new Date().toISOString(),
    replyTo,
    likes: 0,
    likedBy: [],
    media: pieces,
    ...(saved.length ? { blocks: saved } : {}),
  };
  if (!comment.text && pieces.length === 0 && saved.length === 0) return;
  commit(articles.map((article) => (article.id === id ? { ...article, comments: [...article.comments, comment] } : article)));
}

export function deleteJournalComment(articleId: string, commentId: string) {
  commit(articles.map((article) => (article.id === articleId ? { ...article, comments: article.comments.filter((comment) => comment.id !== commentId && comment.replyTo !== commentId) } : article)));
}

export function toggleJournalCommentLike(articleId: string, commentId: string, name: string) {
  commit(articles.map((article) => {
    if (article.id !== articleId) return article;
    return {
      ...article,
      comments: article.comments.map((comment) => {
        if (comment.id !== commentId) return comment;
        const likedBy = comment.likedBy ?? [];
        const liked = likedBy.includes(name);
        const next = liked ? likedBy.filter((person) => person !== name) : [...likedBy, name];
        return { ...comment, likedBy: next, likes: next.length };
      }),
    };
  }));
}

let remoteReady = false;
let coversReady = false;
let dirty = false;
let pushing = false;
let pushTries = 0;

function journalHeaders() {
  return { ...authHeaders(), ...(LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() }) };
}

function isArticle(value: unknown): value is JournalArticle {
  if (!value || typeof value !== 'object') return false;
  const item = value as JournalArticle;
  return typeof item.id === 'string' && typeof item.title === 'string' && typeof item.status === 'string';
}

function pushJournal() {
  if (typeof window === 'undefined') return;
  if (!remoteReady || pushing) {
    dirty = true;
    return;
  }
  dirty = false;
  pushing = true;
  const snapshot = articles;
  const deletedIds = readDeleted();
  void fetch('/api/journal', {
    method: 'PUT',
    credentials: 'include',
    headers: journalHeaders(),
    body: JSON.stringify({ articles: snapshot, deletedIds, ...(coversReady ? { covers: shareableCovers() } : {}) }),
  }).then((response) => {
    pushing = false;
    if (!response.ok) {
      if (response.status >= 500) {
        pushTries += 1;
        dirty = true;
        if (pushTries < 3) window.setTimeout(() => { if (dirty) pushJournal(); }, 2000);
      }
      return;
    }
    pushTries = 0;
    if (dirty || articles !== snapshot) pushJournal();
  }).catch(() => {
    pushing = false;
    pushTries += 1;
    dirty = true;
    if (pushTries >= 3) return;
    window.setTimeout(() => { if (dirty) pushJournal(); }, 2000);
  });
}

function adoptJournal(list: JournalArticle[]) {
  articles = list;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    localStorage.setItem(READY_KEY, '1');
  } catch {
    /* the screen keeps the list even if the browser cache is full */
  }
  listeners.forEach((listener) => listener());
}

async function hydrateJournal() {
  if (typeof window === 'undefined') return;
  try {
    const response = await fetch('/api/journal', { credentials: 'include', headers: journalHeaders() });
    if (!response.ok) return;
    const data = await response.json() as { initialized?: boolean; articles?: unknown[]; deletedIds?: unknown[]; savedIds?: unknown[]; covers?: unknown[] };
    const remoteSaved = Array.isArray(data.savedIds) ? data.savedIds.filter((id): id is string => typeof id === 'string') : [];
    const localSaved = readSavedIds();
    if (!remoteSaved.length && localSaved.length) pushSaved(localSaved);
    else if (!localSaved.length && remoteSaved.length) writeSaved(remoteSaved);
    else if (localSaved.join('|') !== remoteSaved.join('|')) {
      const merged = writeSaved([...localSaved, ...remoteSaved]);
      pushSaved(merged);
    }
    const remoteCovers = Array.isArray(data.covers) ? data.covers.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as { id?: unknown; url?: unknown; createdAt?: unknown };
      const id = typeof row.id === 'string' ? row.id : '';
      const url = typeof row.url === 'string' ? row.url : '';
      const createdAt = typeof row.createdAt === 'string' ? row.createdAt : '';
      if (!id || !durableCover(url)) return [];
      return [{ id, url, createdAt }];
    }) : [];
    adoptRemoteCovers(remoteCovers);
    coversReady = true;
    const remoteDeleted = Array.isArray(data.deletedIds) ? data.deletedIds.filter((id): id is string => typeof id === 'string') : [];
    const localIds = new Set(articles.map((article) => article.id));
    const trackDeletions = localStorage.getItem(STORAGE_KEY) !== null || localStorage.getItem(READY_KEY) === '1';
    const remoteDrafts = Array.isArray(data.articles) ? data.articles.filter(isArticle).filter((article) => article.status === 'draft').map((article) => article.id) : [];
    const droppedDrafts = trackDeletions ? remoteDrafts.filter((id) => !localIds.has(id)) : [];
    const deleted = [...new Set([...readDeleted(), ...remoteDeleted, ...RETIRED_DRAFT_IDS, ...droppedDrafts])];
    localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
    const blocked = new Set(deleted);
    const seedIds = new Set(seed.map((article) => article.id));
    if (data.initialized && Array.isArray(data.articles)) {
      const remote = data.articles.filter(isArticle).filter((article) => !blocked.has(article.id));
      const remoteIds = new Set(remote.map((article) => article.id));
      const localById = new Map(articles.map((article) => [article.id, article]));
      const extras = articles.filter((article) => !remoteIds.has(article.id) && !blocked.has(article.id) && (dirty || !seedIds.has(article.id)));
      const merged = dirty || extras.length
        ? [...extras, ...remote.map((article) => (dirty && localById.has(article.id) ? localById.get(article.id)! : article))]
        : remote;
      const restored = restorePublishedAuthors(merged);
      adoptJournal(restored);
      remoteReady = true;
      const remoteCoverIds = new Set(remoteCovers.map((item) => item.id));
      const localCoverPending = shareableCovers().some((item) => !remoteCoverIds.has(item.id));
      if (dirty || extras.length || restored !== merged || deleted.length !== remoteDeleted.length || localCoverPending) pushJournal();
      void promoteLocalCovers();
      return;
    }
    remoteReady = true;
    const seedIdsOnly = articles.every((article) => seedIds.has(article.id));
    if (!seedIdsOnly || readDeleted().some((id) => !RETIRED_DRAFT_IDS.includes(id))) pushJournal();
    void promoteLocalCovers();
  } catch {
    /* keep the copy already on this browser */
  }
}

async function promoteLocalCovers() {
  const pending = journalCovers().filter((item) => item.url.startsWith('data:image/'));
  let changed = false;
  for (const item of pending) {
    try {
      const blob = await (await fetch(item.url)).blob();
      const file = new File([blob], 'capa.jpg', { type: blob.type || 'image/jpeg' });
      const uploaded = await uploadMedia(file);
      if (!uploaded.url) continue;
      replaceCoverUrl(item.id, uploaded.url);
      changed = true;
    } catch {
      /* a cópia local continua até a próxima visita */
    }
  }
  if (changed) pushJournal();
}

if (typeof window !== 'undefined') {
  void hydrateJournal();
  window.setInterval(() => { void hydrateJournal(); }, 10000);
}
