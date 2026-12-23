import { MuralPublishDialog } from '@/components/social/MuralPublishDialog';
import { FeedPhoto, ZoomImage } from '@/components/social/PhotoGallery';
import { PersonFace } from '@/components/social/PersonFace';
import { photoSrc } from '@/lib/photoSrc';
import { recognitionHeadline } from '@/lib/recognitionText';
import { PageFrame } from '@/components/shell/PageFrame';
import { foldTeam } from '@/lib/teamDirectory';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { isLeader } from '@/lib/institution';
import { actor, authHeaders, getDemoId } from '@/lib/session';
import { usePageSearch } from '@/lib/pageSearch';
import { GoalsAssistant, GoalsCenter, GoalsProvider, type GoalsPayload } from '@/components/recognition/GoalsCenter';
import { PodiumStage } from '@/components/recognition/PodiumStage';
import { LOGIN_REQUIRED } from '@/lib/loginGate';
import { PageHero } from '@/components/social/LilacWash';
import { WaveAudio } from '@/components/social/WaveAudio';
import { shownBesideMedia } from '@/components/social/composerBreak';
import type { PostBlock } from '@/components/social/types';
import { FileText, Heart, Megaphone, Sparkles, Star, Target, Trash2, Trophy } from 'lucide-react';
import { useEffect, useRef, useState, type FC } from 'react';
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
};


const EXTRA_KEY = 'unica-recognition-list';
const DELETED_KEY = 'unica-recognition-deleted';
const LIKE_KEY = 'unica-recognition-likes';
const LIKE_MIGRATED_KEY = 'unica-recognition-likes-migrated';

function areaFromTag(tag: string): Area {
  return tag === 'Atendimento' ? 'Suporte' : 'Gestão';
}

function readExtra(): Recognition[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(EXTRA_KEY) ?? '[]') as Recognition[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.quote === 'string') as Recognition[];
  } catch {
    return [];
  }
}

function readDeletedRecognitions(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DELETED_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
  } catch {
    return [];
  }
}

const RECENT: Recognition[] = [
  { id: 'r1', from: 'João Pereira', to: 'Camila Souza', area: 'Gestão', quote: 'Excelente organização e dedicação no projeto. Você fez toda a diferença!', when: '15 de out, 14:12', likes: 12 },
  { id: 'r2', from: 'Larissa Rocha', to: 'Lucas Pereira', area: 'Suporte', quote: 'Sempre disposto a ajudar e com uma ótima postura no dia a dia. Parabéns!', when: '14 de out, 10:21', likes: 7 },
  { id: 'r3', from: 'Thiago Martins', to: 'Mariana Alves', area: 'Gestão', quote: 'Muito comprometida e entrega resultados incríveis!', when: '13 de out, 16:45', likes: 9 },
  { id: 'r4', from: 'Juliana Fernandes', to: 'Rafael Oliveira', area: 'Suporte', quote: 'Sua iniciativa e proatividade fazem toda a diferença no time!', when: '12 de out, 09:18', likes: 6 },
];

function face(name: string, roster: { name: string; avatar?: string }[]) {
  const listed = roster.find((person) => foldTeam(person.name) === foldTeam(name))?.avatar?.trim() ?? '';
  if (listed) return listed;
  const me = actor();
  if (foldTeam(me.name) === foldTeam(name)) return me.avatar?.trim() ?? '';
  return '';
}

function goalsHeaders() {
  return { ...authHeaders(), ...(LOGIN_REQUIRED ? {} : { 'x-unica-demo': getDemoId() }) };
}

export const KudosFeedPage: FC = () => {
  const roster = useTeamDirectory();
  const { query } = usePageSearch();
  const [params, setParams] = useSearchParams();
  const [composer, setComposer] = useState(false);
  const [muralTarget, setMuralTarget] = useState<Recognition | null>(null);
  const [extra, setExtra] = useState<Recognition[]>(readExtra);
  const [removed, setRemoved] = useState<string[]>(readDeletedRecognitions);
  useEffect(() => { localStorage.setItem(EXTRA_KEY, JSON.stringify(extra)); }, [extra]);
  useEffect(() => { localStorage.setItem(DELETED_KEY, JSON.stringify(removed)); }, [removed]);
  function persistBoard(items: Recognition[], deletedIds: string[]) {
    if (!isLeader(actor())) return;
    const send = (attempt: number) => {
      void fetch('/api/recognition', {
        method: 'PUT',
        credentials: 'include',
        headers: goalsHeaders(),
        body: JSON.stringify({ items, deletedIds }),
      }).then((response) => {
        if (!response.ok && attempt < 2) send(attempt + 1);
      }).catch(() => {
        if (attempt < 2) send(attempt + 1);
      });
    };
    send(0);
  }
  function rememberExtra(items: Recognition[]) {
    try {
      localStorage.setItem(EXTRA_KEY, JSON.stringify(items));
    } catch {
      /* a lista local segue na memória */
    }
  }
  useEffect(() => {
    let cancelled = false;
    const pull = () => {
      void fetch('/api/recognition', { credentials: 'include', headers: goalsHeaders() })
        .then(async (response) => {
          const data = await response.json().catch(() => null) as { items?: Recognition[]; deletedIds?: string[]; initialized?: boolean } | null;
          if (cancelled || !response.ok || !data) return;
          const remoteDeleted = Array.isArray(data.deletedIds) ? data.deletedIds.filter((id) => typeof id === 'string' && id.length > 0) : [];
          const deleted = [...new Set([...readDeletedRecognitions(), ...remoteDeleted])];
          const blocked = new Set(deleted);
          const remoteItems = (Array.isArray(data.items) ? data.items : []).filter((item) => item && typeof item.id === 'string' && !blocked.has(item.id));
          const localItems = [...readExtra(), ...RECENT].filter((item) => !blocked.has(item.id));
          if (data.initialized) {
            const remoteIds = new Set(remoteItems.map((item) => item.id));
            setExtra((current) => {
              const seen = new Set<string>();
              const extras = [...current, ...readExtra()].filter((item) => {
                if (!item?.id || remoteIds.has(item.id) || blocked.has(item.id) || seen.has(item.id)) return false;
                seen.add(item.id);
                return true;
              });
              const next = [...extras, ...remoteItems];
              rememberExtra(next);
              if (extras.length || deleted.length !== remoteDeleted.length) persistBoard(next, deleted);
              return next;
            });
            setRemoved(deleted);
            return;
          }
          setExtra(localItems.filter((item) => !RECENT.some((seed) => seed.id === item.id)));
          setRemoved(deleted);
          persistBoard(localItems, deleted);
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 8000);
    window.addEventListener('focus', pull);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', pull);
    };
  }, []);
  const me = actor().id;
  const gestao = isLeader(actor());
  const [hearts, setHearts] = useState<Record<string, string[]>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(LIKE_KEY) ?? '{}') as Record<string, boolean>;
      const next: Record<string, string[]> = {};
      for (const [id, on] of Object.entries(parsed ?? {})) if (on && id) next[id] = [me];
      return next;
    } catch {
      return {};
    }
  });
  const likeQueue = useRef(Promise.resolve());
  const heartTouched = useRef(false);
  function rememberHearts(likes: Record<string, string[]>) {
    const cache: Record<string, boolean> = {};
    for (const [id, people] of Object.entries(likes)) cache[id] = people.includes(me);
    localStorage.setItem(LIKE_KEY, JSON.stringify(cache));
  }
  useEffect(() => {
    let cancelled = false;
    likeQueue.current = likeQueue.current.then(async () => {
      try {
        const response = await fetch('/api/recognition/likes', { credentials: 'include', headers: goalsHeaders() });
        const data = await response.json().catch(() => null) as { likes?: Record<string, string[]> } | null;
        if (cancelled || !response.ok || !data?.likes) return;
        let likes = data.likes;
        if (localStorage.getItem(LIKE_MIGRATED_KEY) !== '1') {
          const stored = JSON.parse(localStorage.getItem(LIKE_KEY) ?? '{}') as Record<string, boolean>;
          const seed = Object.entries(stored ?? {}).filter((entry) => entry[1] && !(likes[entry[0]] ?? []).includes(me)).map(([id]) => id);
          if (seed.length) {
            const seeded = await fetch('/api/recognition/likes', {
              method: 'POST',
              credentials: 'include',
              headers: goalsHeaders(),
              body: JSON.stringify({ seed }),
            });
            const seededData = await seeded.json().catch(() => null) as { likes?: Record<string, string[]> } | null;
            if (seeded.ok && seededData?.likes) likes = seededData.likes;
          }
          localStorage.setItem(LIKE_MIGRATED_KEY, '1');
        }
        if (cancelled || heartTouched.current) return;
        setHearts(likes);
        rememberHearts(likes);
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
      rememberHearts(next);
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
          rememberHearts(previous);
          return;
        }
        setHearts(data.likes);
        rememberHearts(data.likes);
      } catch {
        setHearts(previous);
        rememberHearts(previous);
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
        const data = await response.json().catch(() => null) as GoalsPayload | null;
        if (cancelled || !data || typeof data.canManage !== 'boolean') return;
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
      }, 2500);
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
  const needle = query.trim().toLowerCase();
  const hidden = new Set(removed);
  const items = [...extra, ...RECENT.filter((seed) => !extra.some((item) => item.id === seed.id))].filter((item) => {
    if (hidden.has(item.id)) return false;
    if (!gestao && foldTeam(item.to) !== foldTeam(actor().name)) return false;
    if (!needle) return true;
    const blocks = (item.blocks ?? []).map((block) => (block.type === 'text' ? block.text : block.type === 'document' ? block.name : '')).join(' ');
    return `${item.to} ${item.from} ${item.quote} ${item.area} ${item.caption ?? ''} ${item.comment ?? ''} ${blocks}`.toLowerCase().includes(needle);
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
                    {gestao ? (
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
                {items.length === 0 ? <li className="rounded-2xl border border-gray-100 bg-white px-4 py-10 text-center text-sm text-gray-500">Nenhum reconhecimento encontrado.</li> : null}
                {items.map((item) => {
                  const headline = item.received ? recognitionHeadline(item.from, item.to, true) : `${item.from.split(/\s+/)[0] || item.from} reconheceu ${item.to.split(/\s+/)[0] || item.to}`;
                  return (
                  <li key={item.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
                    <div className="flex items-start gap-4">
                      <div className="relative shrink-0">
                        <PersonFace src={face(item.to, roster)} className="h-16 w-16 rounded-full object-cover ring-4 ring-[var(--ds-lavender)]" iconClassName="h-7 w-7" />
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--ds-purple)] px-2 py-0.5 text-[10px] font-medium text-white">Reconhecido</span>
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
                              aria-label="Postar no mural"
                              title="Postar no mural"
                              onClick={() => setMuralTarget(item)}
                              className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600"
                            >
                              <Megaphone className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Excluir reconhecimento"
                              title="Excluir reconhecimento"
                              onClick={() => {
                                if (!window.confirm('Excluir este reconhecimento?')) return;
                                const nextExtra = extra.filter((entry) => entry.id !== item.id);
                                const nextRemoved = removed.includes(item.id) ? removed : [...removed, item.id];
                                setExtra(nextExtra);
                                setRemoved(nextRemoved);
                                persistBoard([...nextExtra, ...RECENT.filter((seed) => !nextRemoved.includes(seed.id) && !nextExtra.some((entry) => entry.id === seed.id))], nextRemoved);
                              }}
                              className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-[#D6334B]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            </>
                            ) : null}
                          </div>
                        </div>
                        {item.blocks?.some((block) => block.type !== 'text' && block.type !== 'poll') ? item.blocks.map((block, index) => {
                          if (block.type === 'text') {
                            const previous = item.blocks?.[index - 1];
                            const next = item.blocks?.[index + 1];
                            const shown = shownBesideMedia(block.text, Boolean(next && next.type !== 'text'), Boolean(previous && previous.type !== 'text'));
                            if (!shown.trim()) {
                              const blanks = shown.match(/\n/g)?.length ?? 0;
                              return blanks ? <div key={`quebra-${index}`} style={{ height: blanks * 22 }} /> : null;
                            }
                            return <p key={`texto-${index}`} className="mt-2 whitespace-pre-wrap text-base leading-7 text-gray-800">{shown}</p>;
                          }
                          if (block.type === 'image' && block.display) return <ZoomImage key={`${block.url}-${index}`} src={block.url} alt={block.display === 'gif' ? 'GIF' : 'Figurinha'} className="mt-3 h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" />;
                          if (block.type === 'image') return <FeedPhoto key={`${block.url}-${index}`} src={block.url} className="mt-3 rounded-xl" />;
                          if (block.type === 'video') return <video key={`${block.url}-${index}`} src={photoSrc(block.url)} controls preload="metadata" playsInline className="mt-3 block h-auto max-h-64 w-full rounded-xl bg-black object-contain" />;
                          if (block.type === 'audio') return <div key={`${block.url}-${index}`} className="mt-3"><WaveAudio url={block.url} start={block.start} duration={block.duration} /></div>;
                          if (block.type === 'document') return <a key={`${block.url}-${index}`} href={block.url} download={block.name} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-gray-100 px-3 py-2 text-sm"><FileText className="h-4 w-4 text-blue-600" />{block.name}</a>;
                          return null;
                        }) : item.quote.trim() && item.quote.trim() !== headline ? <p className="mt-2 whitespace-pre-wrap text-base leading-7 text-gray-800">{item.quote}</p> : null}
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
          onCreated={(created) => {
          const id = created.id || `novo-${Date.now()}`;
          const posted: Recognition = {
            id,
            from: created.fromName,
            to: created.name,
            area: areaFromTag(created.tag),
            quote: created.message,
            when: 'agora',
            likes: 0,
            received: created.received,
            caption: created.caption || undefined,
            comment: created.comment || undefined,
            photos: created.photos,
            blocks: created.blocks,
          };
          setExtra((current) => {
            const next = [posted, ...current.filter((entry) => entry.id !== posted.id)];
            rememberExtra(next);
            persistBoard([...next, ...RECENT.filter((seed) => !removed.includes(seed.id) && !next.some((entry) => entry.id === seed.id))], removed);
            return next;
          });
          setComposer(false);
        }}
      />
      {muralTarget ? (
        <MuralPublishDialog
          open
          onOpenChange={(next) => { if (!next) setMuralTarget(null); }}
          source="recognition-existing"
          item={{
            id: muralTarget.id,
            from: muralTarget.from,
            to: muralTarget.to,
            quote: muralTarget.quote,
            received: muralTarget.received,
            tag: muralTarget.area,
            caption: muralTarget.caption,
            comment: muralTarget.comment,
            photos: muralTarget.photos,
            blocks: muralTarget.blocks,
          }}
          onPublished={() => {
            setMuralTarget(null);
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
