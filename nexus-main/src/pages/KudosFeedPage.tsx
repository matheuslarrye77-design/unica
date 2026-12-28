import { EmojiText } from '@/components/Emoji';
import { MuralPublishDialog } from '@/components/social/MuralPublishDialog';
import { FeedPhoto, ZoomImage } from '@/components/social/PhotoGallery';
import { PersonFace } from '@/components/social/PersonFace';
import { PollPost } from '@/components/social/PollPost';
import { photoSrc } from '@/lib/photoSrc';
import { recognitionHeadline } from '@/lib/recognitionText';
import { PageFrame } from '@/components/shell/PageFrame';
import { foldTeam } from '@/lib/teamDirectory';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { isLeader, useInstitution } from '@/lib/institution';
import { actor, authHeaders, getDemoId, shownAvatar, useLivePhoto } from '@/lib/session';
import { usePageSearch } from '@/lib/pageSearchContext';
import { GoalsAssistant, GoalsCenter, GoalsProvider, type GoalsPayload } from '@/components/recognition/GoalsCenter';
import { PodiumStage } from '@/components/recognition/PodiumStage';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { PageHero } from '@/components/social/LilacWash';
import { WaveAudio } from '@/components/social/WaveAudio';
import { shownBesideMedia } from '@/components/social/composerBreak';
import type { PostBlock, SocialPost } from '@/components/social/types';
import { FileText, Heart, Pencil, Sparkles, Star, Target, Trash2, Trophy } from 'lucide-react';
import { deleteFeedPost, findRecognitionFeedId, loadFeed, refreshMuralFeed, voteFeedPost } from '@/lib/feed';
import { useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { toast } from 'sonner';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';

type Area = 'Gestão' | 'Suporte';

type Recognition = {
  id: string;
  from: string;
  to: string;
  area: Area;
  quote: string;
  when: string;
  likes: number;
  received?: boolean;
  caption?: string;
  comment?: string;
  photos?: string[];
  blocks?: PostBlock[];
  poll?: { id: string; label: string; votes: number }[];
  pollMultiple?: boolean;
  pollShowVoters?: boolean;
  pollClosesAt?: string;
  pollQuestion?: string;
  pollClosed?: boolean;
  pollVoters?: { optionId: string; name: string; avatar?: string; userId?: string }[];
  votedId?: string | null;
  votedIds?: string[];
  feedId?: string;
  toId?: string;
  fromId?: string;
};

function foldSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function seesRecognition(item: Recognition, user: { id: string; name: string }, gestao: boolean) {
  if (gestao) return true;
  if (item.toId === user.id || item.fromId === user.id) return true;
  if (item.toId && item.fromId) return false;
  return foldTeam(item.to) === foldTeam(user.name) || foldTeam(item.from) === foldTeam(user.name);
}

function boardPollPost(item: Recognition): SocialPost {
  return {
    id: item.feedId || item.id,
    kind: 'recognition',
    author: item.from,
    role: '',
    department: 'Reconhecimento',
    avatar: '',
    time: item.when,
    body: item.pollQuestion || item.quote,
    likes: 0,
    liked: false,
    shares: 0,
    shared: false,
    comments: [],
    commentsOpen: false,
    poll: item.poll,
    pollMultiple: item.pollMultiple,
    pollShowVoters: item.pollShowVoters,
    pollClosesAt: item.pollClosesAt,
    pollClosed: item.pollClosed,
    pollVoters: item.pollVoters,
    votedId: item.votedId,
    votedIds: item.votedIds,
    recognizedName: item.to,
    recognizedBy: item.from,
  };
}


function areaFromTag(tag: string): Area {
  const value = tag.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return ['atendimento', 'suporte', 'chat', 'e-mail', 'email', 'ligacao'].includes(value) ? 'Suporte' : 'Gestão';
}

function recognitionBoardBlocks(blocks: PostBlock[], pollNode?: ReactNode) {
  const rows: ReactNode[] = [];
  let pack: Array<{ block: Extract<PostBlock, { type: 'image' }>; index: number }> = [];
  const flush = () => {
    if (!pack.length) return;
    const items = pack;
    pack = [];
    rows.push(
      <div key={`figuras-${rows.length}`} className="mt-3 flex w-full flex-wrap gap-2">
        {items.map(({ block, index }) => (
          <span key={`${block.url}-${index}`} className="inline-grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F5F1FF]">
            <ZoomImage src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-24 w-24 object-contain" />
          </span>
        ))}
      </div>,
    );
  };
  blocks.forEach((block, index) => {
    if (block.type === 'image' && block.display) {
      pack.push({ block, index });
      return;
    }
    if (block.type === 'text') {
      const previous = blocks[index - 1];
      const next = blocks[index + 1];
      const shown = shownBesideMedia(block.text, Boolean(next && next.type !== 'text'), Boolean(previous && previous.type !== 'text'));
      if (!shown.trim()) {
        const blanks = shown.match(/\n/g)?.length ?? 0;
        if (!blanks) return;
        flush();
        rows.push(<div key={`quebra-${index}`} style={{ height: blanks * 22 }} />);
        return;
      }
      flush();
      rows.push(<p key={`texto-${index}`} className="mt-2 whitespace-pre-wrap text-base leading-7 text-gray-800"><EmojiText text={shown} /></p>);
      return;
    }
    flush();
    if (block.type === 'image') rows.push(<FeedPhoto key={`${block.url}-${index}`} src={block.url} className="mt-3 rounded-xl" />);
    if (block.type === 'video') rows.push(<video key={`${block.url}-${index}`} src={photoSrc(block.url)} controls preload="metadata" playsInline className="mt-3 block h-auto max-h-64 w-full rounded-xl bg-black object-contain" />);
    if (block.type === 'audio') rows.push(<div key={`${block.url}-${index}`} className="mt-3"><WaveAudio url={block.url} start={block.start} duration={block.duration} /></div>);
    if (block.type === 'document') rows.push(<a key={`${block.url}-${index}`} href={block.url} download={block.name} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-gray-100 px-3 py-2 text-sm"><FileText className="h-4 w-4 text-blue-600" />{block.name}</a>);
    if (block.type === 'poll' && pollNode) rows.push(<div key={`enquete-${index}`} className="mt-3">{pollNode}</div>);
  });
  flush();
  return rows;
}

function face(name: string, roster: { id?: string; name: string; avatar?: string }[]) {
  const listed = roster.find((person) => foldTeam(person.name) === foldTeam(name));
  return shownAvatar(listed?.id, name, listed?.avatar?.trim() ?? '');
}

function goalsHeaders() {
  return { ...authHeaders(), ...(LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() }) };
}

export const KudosFeedPage: FC = () => {
  const roster = useTeamDirectory();
  useLivePhoto();
  const { query } = usePageSearch();
  const institution = useInstitution();
  const [params, setParams] = useSearchParams();
  const [composer, setComposer] = useState(false);
  const [editTarget, setEditTarget] = useState<Recognition | null>(null);
  const [extra, setExtra] = useState<Recognition[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [boardReady, setBoardReady] = useState(false);
  const boardStamp = useRef(0);
  async function persistBoard(items: Recognition[], deletedIds: string[]) {
    if (!institution.canRecognize && !isLeader(actor())) return false;
    try {
      const response = await fetch('/api/recognition', {
        method: 'PUT',
        credentials: 'include',
        headers: goalsHeaders(),
        body: JSON.stringify({ items, deletedIds }),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
  useEffect(() => {
    let cancelled = false;
    const pull = () => {
      const stamp = boardStamp.current;
      void fetch('/api/recognition', { credentials: 'include', headers: goalsHeaders() })
        .then(async (response) => {
          const data = await response.json().catch(() => null) as { items?: Recognition[]; deletedIds?: string[]; initialized?: boolean } | null;
          if (cancelled || stamp !== boardStamp.current) return;
          if (!response.ok || !data) {
            setBoardReady(true);
            return;
          }
          const remoteDeleted = Array.isArray(data.deletedIds) ? data.deletedIds.filter((id) => typeof id === 'string' && id.length > 0) : [];
          const blocked = new Set(remoteDeleted);
          const remoteItems = (Array.isArray(data.items) ? data.items : []).filter((item) => item && typeof item.id === 'string' && !blocked.has(item.id));
          const feed = await loadFeed().catch(() => null);
          if (cancelled || stamp !== boardStamp.current) return;
          setExtra(remoteItems.map((item) => {
            const post = feed?.posts.find((entry) => entry.id === (item.feedId || item.id) && entry.kind === 'recognition');
            return post?.poll?.length ? {
              ...item,
              poll: post.poll,
              pollMultiple: post.pollMultiple,
              pollShowVoters: post.pollShowVoters,
              pollClosesAt: post.pollClosesAt,
              pollClosed: post.pollClosed,
              pollVoters: post.pollVoters,
              votedId: post.votedId,
              votedIds: post.votedIds,
              pollQuestion: item.pollQuestion || (post.body && post.body !== item.quote ? post.body : item.pollQuestion),
            } : item;
          }));
          setRemoved(remoteDeleted);
          setBoardReady(true);
        })
        .catch(() => {
          if (!cancelled) setBoardReady(true);
        });
    };
    pull();
    const timer = window.setInterval(pull, 20000);
    window.addEventListener('focus', pull);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', pull);
    };
  }, []);
  const me = actor().id;
  const gestao = isLeader(actor());
  const canPost = institution.canRecognize;
  const [hearts, setHearts] = useState<Record<string, string[]>>({});
  const likeQueue = useRef(Promise.resolve());
  const heartTouched = useRef(false);
  useEffect(() => {
    let cancelled = false;
    likeQueue.current = likeQueue.current.then(async () => {
      try {
        const response = await fetch('/api/recognition/likes', { credentials: 'include', headers: goalsHeaders() });
        const data = await response.json().catch(() => null) as { likes?: Record<string, string[]> } | null;
        if (cancelled || !response.ok || !data?.likes) return;
        const likes = data.likes;
        if (cancelled || heartTouched.current) return;
        setHearts(likes);
      } catch {
        /* a curtida local continua visível até o servidor responder */
      }
    });
    return () => { cancelled = true; };
  }, [me]);
  function toggleHeart(id: string) {
    heartTouched.current = true;
    const mine = (hearts[id] ?? []).includes(me);
    const previous = hearts;
    setHearts((current) => {
      const people = new Set(current[id] ?? []);
      if (mine) people.delete(me);
      else people.add(me);
      const next = { ...current, [id]: [...people] };
      if (!next[id].length) delete next[id];
      return next;
    });
    likeQueue.current = likeQueue.current.then(async () => {
      try {
        const response = await fetch('/api/recognition/likes', {
          method: 'POST',
          credentials: 'include',
          headers: goalsHeaders(),
          body: JSON.stringify({ id, on: !mine }),
        });
        const data = await response.json().catch(() => null) as { likes?: Record<string, string[]> } | null;
        if (!response.ok || !data?.likes) {
          setHearts(previous);
          return;
        }
        setHearts(data.likes);
      } catch {
        setHearts(previous);
      }
    });
  }
  const [goals, setGoals] = useState<GoalsPayload | null>(null);
  const [week, setWeek] = useState('');
  const [podiumMonth, setPodiumMonth] = useState('');
  const [assistant, setAssistant] = useState(false);
  const stamp = useRef('');
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    async function pull() {
      try {
        const response = await fetch('/api/goals', { credentials: 'include', headers: goalsHeaders() });
        const data = await response.json().catch(() => null) as (GoalsPayload & { storage?: string; kind?: string }) | null;
        if (cancelled || !data) return;
        if (data.kind === 'storage' || data.storage === 'unavailable') return;
        if (typeof data.canManage !== 'boolean') return;
        const version = String(data.updatedAt ?? '') || 'sem-versao';
        if (version === stamp.current) return;
        stamp.current = version;
        setGoals(data);
      } catch {
        /* reconecta no próximo ciclo */
      }
    }
    void pull();
    const loop = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') void pull();
        loop();
      }, 15000);
    };
    loop();
    const refresh = () => { stamp.current = ''; void pull(); };
    window.addEventListener('unica-goals-saved', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('unica-goals-saved', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const activeKey = week || goals?.currentKey || '';
  const months = [...new Set((goals?.podiums ?? []).map((item) => item.periodKey))].sort((left, right) => left.localeCompare(right));
  const podiumKey = months.includes(podiumMonth) ? podiumMonth : months.includes(goals?.currentPodiumKey ?? '') ? (goals?.currentPodiumKey ?? '') : months[months.length - 1] || '';
  const needle = foldSearch(query.trim());
  const hidden = new Set(removed);
  const items = extra.filter((item) => {
    if (hidden.has(item.id)) return false;
    if (!seesRecognition(item, actor(), gestao)) return false;
    if (!needle) return true;
    const blocks = (item.blocks ?? []).map((block) => (block.type === 'text' ? block.text : block.type === 'document' ? block.name : '')).join(' ');
    const poll = (item.poll ?? []).map((option) => option.label).join(' ');
    return foldSearch(`${item.to} ${item.from} ${item.quote} ${item.area} ${item.caption ?? ''} ${item.comment ?? ''} ${item.pollQuestion ?? ''} ${blocks} ${poll}`).includes(needle);
  });
  const canManageGoals = Boolean(goals?.canManage);
  const tab = canManageGoals && params.get('painel') === 'metas' ? 'metas' : 'mural';

  function showTab(next: 'mural' | 'metas') {
    if (next === 'metas') setParams({ painel: 'metas' }, { replace: true });
    else setParams({}, { replace: true });
  }

  const page = (
    <PageFrame fitViewport>
      <div className="grid gap-6 pb-16">
            {tab === 'metas' ? (
              <PageHero
                align="start"
                icon={<Target className="h-5 w-5" strokeWidth={1.75} />}
                title="Central Inteligente de Metas"
                subtitle="Interprete metas e resultados nos dois modos."
                aside={canManageGoals ? (
                  <button type="button" aria-label="Voltar ao reconhecimento" onClick={() => showTab('mural')} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
                    <Trophy className="h-4 w-4" />
                  </button>
                ) : null}
              />
            ) : (
              <PageHero
                align="start"
                icon={<img src="/reconhecimento/trofeu.png" alt="" className="h-7 w-7 object-contain" />}
                title="Reconhecimento"
                subtitle="Valorize quem faz a diferença!"
                aside={(
                  <div className="flex items-center gap-2">
                    {canManageGoals ? (
                      <button type="button" aria-label="Central de metas" onClick={() => showTab('metas')} className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600">
                        <Target className="h-4 w-4" />
                      </button>
                    ) : null}
                    {canPost ? (
                    <button type="button" onClick={() => setComposer(true)} className="inline-flex h-11 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500">
                      <Star className="h-4 w-4 fill-current" />
                      Postar reconhecimento
                    </button>
                    ) : null}
                  </div>
                )}
              />
            )}

            {tab === 'metas' && goals ? <GoalsCenter /> : null}

            {tab === 'mural' ? (
            <>
            <PodiumStage podiums={goals?.podiums ?? []} periodKey={podiumKey} onPeriod={setPodiumMonth} />

            <section className="unica-surface rounded-[var(--ds-radius-lg)] px-6 py-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800">
                  <Star className="h-4 w-4 text-[#6B33F6]" /> Últimos reconhecimentos
                </h2>
              </div>
              <ul className="mt-5 grid gap-3">
                {!boardReady ? <li className="rounded-2xl border border-gray-100 bg-white px-4 py-10 text-center text-sm text-gray-500">Carregando reconhecimentos...</li> : null}
                {boardReady && items.length === 0 ? <li className="rounded-2xl border border-gray-100 bg-white px-4 py-10 text-center text-sm text-gray-500">Nenhum reconhecimento encontrado.</li> : null}
                {items.map((item) => {
                  const headline = item.received ? recognitionHeadline(item.from, item.to, true) : `${item.from.split(/\s+/)[0] || item.from} reconheceu ${item.to.split(/\s+/)[0] || item.to}`;
                  const pollNode = item.poll && item.poll.length >= 2 ? (
                    <>
                      {item.pollQuestion?.trim() && item.pollQuestion.trim() !== item.quote.trim() ? <p className="mb-2 text-base font-semibold leading-6 text-gray-800"><EmojiText text={item.pollQuestion} /></p> : null}
                      <PollPost
                        post={boardPollPost(item)}
                        optionsOnly
                        expandId={`${item.id}-enquete`}
                        onVote={async (optionId) => {
                          const feedId = item.feedId || item.id;
                          try {
                            const result = await voteFeedPost(feedId, optionId);
                            boardStamp.current += 1;
                            setExtra((current) => current.map((entry) => entry.id === item.id ? {
                              ...entry,
                              poll: result.post.poll,
                              pollClosesAt: result.post.pollClosesAt,
                              pollClosed: result.post.pollClosed,
                              pollVoters: result.post.pollVoters,
                              votedId: result.post.votedId,
                              votedIds: result.post.votedIds,
                            } : entry));
                          } catch {
                            toast.error('Não foi possível registrar o voto.');
                          }
                        }}
                      />
                    </>
                  ) : null;
                  const blockText = (item.blocks ?? []).some((block) => block.type === 'text' && block.text.trim());
                  const inlinePoll = Boolean(item.blocks?.some((block) => block.type === 'poll'));
                  return (
                  <li key={item.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
                    <div className="flex items-start gap-4">
                      <div className="relative shrink-0">
                        <PersonFace src={face(item.to, roster)} className="h-16 w-16 rounded-full object-cover ring-4 ring-[var(--ds-lavender)]" iconClassName="h-7 w-7" />
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#6644e0] px-2 py-0.5 text-[10px] font-medium text-white">Reconhecido</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-base font-semibold leading-6 text-gray-800">{headline}</p>
                            <p className="mt-0.5 text-sm text-gray-500">{item.when}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button type="button" aria-pressed={(hearts[item.id] ?? []).includes(me)} onClick={() => void toggleHeart(item.id)} className={`inline-flex h-11 items-center gap-1.5 rounded-2xl bg-white px-3 text-sm font-semibold shadow-[0_8px_24px_rgba(15,23,42,0.06)] ${(hearts[item.id] ?? []).includes(me) ? 'text-[#6D32F5]' : 'text-gray-600'}`}>
                              <Heart className="h-4 w-4" fill={(hearts[item.id] ?? []).includes(me) ? 'currentColor' : 'none'} /> {item.likes + (hearts[item.id]?.length ?? 0)}
                            </button>
                            {gestao ? (
                            <>
                            <button
                              type="button"
                              aria-label="Editar reconhecimento"
                              title="Editar reconhecimento"
                              onClick={() => setEditTarget(item)}
                              className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Excluir reconhecimento"
                              title="Excluir reconhecimento"
                              onClick={() => {
                                if (!window.confirm('Excluir este reconhecimento?')) return;
                                const nextExtra = extra.filter((entry) => entry.id !== item.id);
                                const nextRemoved = removed.includes(item.id) ? removed : [...removed, item.id];
                                void persistBoard(nextExtra, nextRemoved).then((saved) => {
                                  if (!saved) {
                                    toast.error('Os dados não foram salvos.');
                                    return;
                                  }
                                  boardStamp.current += 1;
                                  setExtra(nextExtra);
                                  setRemoved(nextRemoved);
                                  void findRecognitionFeedId(item).then((feedId) => (feedId ? deleteFeedPost(feedId) : undefined)).then(() => refreshMuralFeed()).catch(() => toast.error('O reconhecimento saiu do quadro, mas a publicação do mural não foi removida.'));
                                });
                              }}
                              className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-[#D6334B]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            </>
                            ) : null}
                          </div>
                        </div>
                        {!blockText && item.quote.trim() && item.quote.trim() !== headline ? <p className="mt-2 whitespace-pre-wrap text-base leading-7 text-gray-800"><EmojiText text={item.quote} /></p> : null}
                        {item.blocks?.length ? recognitionBoardBlocks(item.blocks, pollNode) : null}
                        {pollNode && !inlinePoll ? <div className="mt-3">{pollNode}</div> : null}
                        {item.blocks?.some((block) => block.type !== 'text' && block.type !== 'poll') || !item.photos?.length ? null : (
                          <div className={`mt-3 grid gap-2 ${item.photos.length > 1 ? 'grid-cols-2' : ''}`}>
                            {item.photos.map((url) => <FeedPhoto key={url} src={url} className="rounded-xl" />)}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                  );
                })}
              </ul>
            </section>
            </>
            ) : null}
      </div>
      <MuralPublishDialog
        open={composer}
        onOpenChange={setComposer}
        source="recognition-new"
          onCreated={async (created) => {
          const id = created.id || `novo-${Date.now()}`;
          const posted: Recognition = {
            id,
            from: created.fromName,
            to: created.name,
            area: areaFromTag(created.tag || ''),
            quote: created.message,
            when: 'agora',
            likes: 0,
            received: created.received,
            caption: created.caption || undefined,
            comment: created.comment || undefined,
            photos: created.photos,
            blocks: created.blocks,
            poll: created.poll,
            pollMultiple: created.pollMultiple,
            pollShowVoters: created.pollShowVoters,
            pollClosesAt: created.pollClosesAt,
            pollQuestion: created.pollQuestion,
            feedId: created.feedId || created.id,
            toId: created.toId,
            fromId: created.fromId || actor().id,
          };
            let current = extra;
            let deletedIds = removed;
            if (!boardReady) {
              try {
                const response = await fetch('/api/recognition', { credentials: 'include', headers: goalsHeaders() });
                const data = await response.json().catch(() => null) as { items?: Recognition[]; deletedIds?: string[] } | null;
                if (response.ok && data) {
                  deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds.filter((entry) => typeof entry === 'string' && entry.length > 0) : [];
                  const blocked = new Set(deletedIds);
                  current = (Array.isArray(data.items) ? data.items : []).filter((entry) => entry && typeof entry.id === 'string' && !blocked.has(entry.id));
                  setRemoved(deletedIds);
                  setBoardReady(true);
                }
              } catch {
                /* a gravação abaixo ainda tenta salvar o reconhecimento novo */
              }
            }
            const next = [posted, ...current.filter((entry) => entry.id !== posted.id)];
            const saved = await persistBoard(next, deletedIds);
            if (!saved) {
              toast.error('Os dados não foram salvos.');
              throw new Error('board');
            }
            boardStamp.current += 1;
            setExtra(next);
            setComposer(false);
            refreshMuralFeed();
        }}
      />
      {editTarget ? (
        <MuralPublishDialog
          open
          onOpenChange={(next) => { if (!next) setEditTarget(null); }}
          source="recognition-existing"
          item={{
            id: editTarget.id,
            from: editTarget.from,
            to: editTarget.to,
            quote: editTarget.quote,
            received: editTarget.received,
            tag: editTarget.area,
            caption: editTarget.caption,
            comment: editTarget.comment,
            photos: editTarget.photos,
            blocks: editTarget.blocks,
            poll: editTarget.poll,
            pollMultiple: editTarget.pollMultiple,
            pollShowVoters: editTarget.pollShowVoters,
            pollClosesAt: editTarget.pollClosesAt,
            pollQuestion: editTarget.pollQuestion,
            feedId: editTarget.feedId,
          }}
          onSaved={async (savedDraft) => {
            const next = extra.map((entry) => entry.id === editTarget.id ? {
              ...entry,
              quote: savedDraft.message,
              caption: savedDraft.caption || undefined,
              comment: savedDraft.comment || undefined,
              photos: savedDraft.photos,
              blocks: savedDraft.blocks,
              poll: savedDraft.poll,
              pollMultiple: savedDraft.pollMultiple,
              pollShowVoters: savedDraft.pollShowVoters,
              pollClosesAt: savedDraft.pollClosesAt,
              pollQuestion: savedDraft.pollQuestion,
              feedId: savedDraft.feedId || entry.feedId || entry.id,
            } : entry);
            const saved = await persistBoard(next, removed);
            if (!saved) {
              toast.error('Os dados não foram salvos.');
              throw new Error('board');
            }
            boardStamp.current += 1;
            setExtra(next);
            setEditTarget(null);
            refreshMuralFeed();
          }}
        />
      ) : null}
      {tab === 'metas' && goals ? createPortal(
        <>
          <button type="button" aria-pressed={assistant} aria-label="Assistente de metas" onClick={() => setAssistant((value) => !value)} className="fixed right-5 bottom-[88px] z-[60] grid h-14 w-14 place-items-center rounded-[18px] border-0 bg-[#6644e0] text-white shadow-[0_12px_24px_-8px_rgba(102,68,224,.55),0_2px_6px_rgba(31,27,46,.14)] hover:-translate-y-0.5 hover:bg-[#4f33b8]">
            <Sparkles className="h-5 w-5" />
          </button>
          {assistant ? <GoalsAssistant startWide onClose={() => setAssistant(false)} /> : null}
        </>,
        document.body,
      ) : null}
    </PageFrame>
  );

  if (!goals) return page;
  return (
    <GoalsProvider goals={goals} week={activeKey} onWeek={setWeek} onChange={setGoals}>
      {page}
    </GoalsProvider>
  );
};
