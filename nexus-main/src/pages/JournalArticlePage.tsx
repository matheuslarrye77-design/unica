import { SpeedButton, useAudioRate } from '@/components/social/AudioSpeed';
import { JournalEditor } from '@/components/journal/JournalEditor';
import { JournalBadge, JournalRichText } from '@/components/journal/JournalVisual';
import { CommentThread, ReplyChip, commentClock, type ThreadComment } from '@/components/social/CommentThread';
import { ZoomImage } from '@/components/social/PhotoGallery';
import { PageFrame } from '@/components/shell/PageFrame';
import { useJournalArticles, useJournalSaved } from '@/components/journal/useJournal';
import {
  addJournalComment,
  type JournalComment,
  type JournalCommentBlock,
  archiveJournalArticle,
  deleteJournalComment,
  toggleJournalCommentLike,
  articleCover,
  canManageJournal,
  purgeJournalArticle,
  restoreJournalArticle,
  readingMinutes,
  toggleJournalPin,
  toggleJournalReaction,
  resolveJournalAsset,
  toggleJournalSave,
} from '@/data/journal';
import { JournalShareDialog } from '@/components/journal/JournalShareDialog';
import { currentUser } from '@/data/mockData';
import { cn } from '@/lib/utils';
import { ArrowLeft, Bookmark, FileText, Heart, Megaphone, MessageCircle, Pencil, Pin, RotateCcw, Trash2 } from 'lucide-react';
import { JournalCommentBox } from '@/pages/JournalCommentBox';
import { useEffect, useState, type FC } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

const JournalAudio: FC<{ url: string; start?: number; duration?: number }> = ({ url, start = 0, duration }) => {
  const { ref, rate, cycle, apply } = useAudioRate();
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    const place = () => {
      if (audio.currentTime < start || (duration && audio.currentTime >= start + duration)) audio.currentTime = start;
    };
    const tick = () => {
      if (duration && audio.currentTime >= start + duration) {
        audio.pause();
        audio.currentTime = start;
      }
    };
    audio.addEventListener('play', place);
    audio.addEventListener('timeupdate', tick);
    return () => {
      audio.removeEventListener('play', place);
      audio.removeEventListener('timeupdate', tick);
    };
  }, [start, duration, ref]);
  return (
    <div className="flex w-full items-center gap-2">
      <audio ref={ref} controls src={url} preload="metadata" className="min-w-0 flex-1" onPlay={apply} />
      <SpeedButton rate={rate} onCycle={cycle} />
    </div>
  );
};

function journalThreads(comments: JournalComment[], name: string, canManage: boolean): ThreadComment[] {
  const row = (item: JournalComment, replies: ThreadComment[]): ThreadComment => ({
    id: item.id,
    author: item.author,
    body: item.text,
    ...commentClock('', item.date),
    likes: item.likes ?? 0,
    liked: (item.likedBy ?? []).includes(name),
    media: item.media,
    blocks: item.blocks,
    canDelete: item.author === name || canManage,
    saveStickers: false,
    replies,
  });
  return comments.filter((item) => !item.replyTo).map((item) => row(item, comments.filter((entry) => entry.replyTo === item.id).map((entry) => row(entry, []))));
}


export const JournalArticlePage: FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const articles = useJournalArticles();
  const savedIds = useJournalSaved();
  const article = articles.find((item) => item.id === id);
  const [draftSeed, setDraftSeed] = useState({ text: '', tick: 0 });
  const [reply, setReply] = useState<{ id: string; name: string } | null>(null);
  const [reveal, setReveal] = useState<{ id: string; tick: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const canManage = canManageJournal(currentUser);

  if (!article || ((article.status === 'draft' || article.status === 'removed') && !canManage)) {
    return (
      <PageFrame>
        <p className="text-sm text-muted-foreground">Esta publicação não está disponível.</p>
        <Link to="/announcements" className="mt-4 inline-flex text-sm font-medium text-primary">Voltar ao Jornal</Link>
      </PageFrame>
    );
  }

  const reacted = article.reactedBy.includes(currentUser.name);

  function sendComment(blocks: JournalCommentBlock[]) {
    if (!article || blocks.length === 0) return;
    const text = blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
    const media = blocks.flatMap((block) => (block.type === 'text' ? [] : [{ kind: block.type, url: block.url, ...(block.name ? { name: block.name } : {}) }]));
    const parentId = reply?.id;
    addJournalComment(article.id, currentUser.name, text, parentId, media, blocks);
    if (parentId) setReveal({ id: parentId, tick: Date.now() });
    setDraftSeed({ text: '', tick: Date.now() });
    setReply(null);
  }

  function startReply(rootId: string, name: string) {
    const first = name.split(' ')[0] || name;
    setReply({ id: rootId, name });
    setDraftSeed({ text: `@${first} `, tick: Date.now() });
    window.setTimeout(() => {
      const field = document.querySelector('#comentarios-noticia textarea');
      if (!(field instanceof HTMLTextAreaElement)) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollIntoView({ block: 'nearest' });
    }, 30);
  }

  function cancelReply() {
    setReply(null);
    setDraftSeed({ text: '', tick: Date.now() });
  }

  function pin() {
    if (!article) return;
    const result = toggleJournalPin(article.id);
    if (result.replacedId) toast.success('A publicação mais antiga saiu do destaque.');
  }

  function postOnMural() {
    if (!article) return;
    setShareOpen(true);
  }

  return (
    <>
    <PageFrame>
        <article className="min-w-0 flex-1">
          <Link to="/announcements" className="mb-[18px] flex w-fit items-center gap-2 text-[15px] text-gray-500 hover:text-blue-600">
            <ArrowLeft className="h-4 w-4" />
            Jornal
          </Link>
          <div className="mx-auto w-full max-w-[980px] rounded-3xl bg-white px-6 py-[22px] shadow-[0_2px_10px_rgba(60,40,140,0.06)] sm:px-8 sm:py-8">
            <div className="relative overflow-hidden rounded-[20px] bg-white px-5 py-6 shadow-[0_3px_16px_rgba(60,40,140,0.10)] before:absolute before:top-0 before:bottom-0 before:left-0 before:w-[5px] before:bg-[#6D32F5] sm:px-5 sm:py-8">
              <JournalBadge category={article.category} className="w-fit" />
              <h1 className="mt-[22px] text-[clamp(26px,4vw,38px)] font-semibold leading-[1.15] tracking-[-0.02em] text-gray-800">{article.title}</h1>
              <p className="mt-3 mb-[30px] text-[15px] text-gray-500">
                {article.author} · {new Date(article.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })} · {readingMinutes(article.content)} min de leitura
                {article.status === 'draft' ? ' · Rascunho' : ''}
                {article.status === 'removed' ? ' · Na lixeira' : ''}
              </p>
              {articleCover(article) ? <ZoomImage src={articleCover(article) ?? ''} className="mb-[22px] aspect-[16/8] w-full rounded-2xl object-cover" /> : null}
              <JournalRichText content={article.content} media={article.media} className="max-w-[70ch] space-y-[22px] text-base leading-[1.75]" />
              {article.media.some((item) => (item.kind === 'image' ? !article.content.includes(`{{img:${item.url}}}`) : !article.content.includes(`{{file:${item.kind}:${item.url}}}`))) ? (
                <div className="mt-[22px] space-y-4">
                  {article.media.filter((item) => item.kind === 'image' && !article.content.includes(`{{img:${item.url}}}`)).map((item) => (
                    <ZoomImage key={item.id} src={resolveJournalAsset(item.url)} alt={item.name} className="w-full rounded-2xl" />
                  ))}
                  {article.media.filter((item) => item.kind === 'audio' && !article.content.includes(`{{file:audio:${item.url}}}`)).map((item) => (
                    <JournalAudio key={item.id} url={resolveJournalAsset(item.url)} start={item.start} duration={item.duration} />
                  ))}
                  {article.media.filter((item) => item.kind === 'video' && !article.content.includes(`{{file:video:${item.url}}}`)).map((item) => (
                    <video key={item.id} controls playsInline src={resolveJournalAsset(item.url)} className="block h-auto max-h-[420px] w-full rounded-2xl bg-black object-contain" />
                  ))}
                  {article.media.filter((item) => item.kind === 'document' && !article.content.includes(`{{file:document:${item.url}}}`)).map((item) => {
                    const ext = item.name.split('.').pop()?.toUpperCase() || 'ARQ';
                    return (
                      <a key={item.id} href={resolveJournalAsset(item.url)} download={item.name} className="flex items-center gap-3 rounded-2xl bg-[#F5F7FC] px-4 py-3 text-gray-800">
                        <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-[#6D32F5] shadow-[0_4px_14px_rgba(60,40,140,0.12)]"><FileText className="h-5 w-5" /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{item.name}</span>
                          <span className="text-xs text-gray-500">{ext}</span>
                        </span>
                      </a>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <button type="button" aria-pressed={reacted} onClick={() => toggleJournalReaction(article.id, currentUser.name)} className={cn('inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-[14px] bg-white px-3.5 text-sm font-medium text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D32F5]', reacted && 'bg-[#6D32F5] text-white')}>
                <Heart className={cn('h-4 w-4', reacted && 'fill-current')} />
                {article.reactions}
              </button>
              <button type="button" aria-label={savedIds.includes(article.id) ? 'Salva' : 'Salvar'} aria-pressed={savedIds.includes(article.id)} onClick={() => toggleJournalSave(article.id)} className={cn('grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D32F5]', savedIds.includes(article.id) && 'bg-[#6D32F5] text-white')}>
                <Bookmark className="h-4 w-4" fill={savedIds.includes(article.id) ? 'currentColor' : 'none'} />
              </button>
              <button type="button" aria-label="Comentários" onClick={() => document.getElementById('comentarios-noticia')?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-[14px] bg-white px-3.5 text-sm font-medium text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px">
                <MessageCircle className="h-4 w-4" />
                {article.comments.length}
              </button>
              <span className="min-w-4 flex-1 basis-full sm:basis-auto" />
              {canManage && article.status !== 'removed' ? (
                <button type="button" aria-label="Editar" onClick={() => setEditing(true)} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px"><Pencil className="h-4 w-4" /></button>
              ) : null}
              {canManage && article.status === 'published' ? (
                <button type="button" aria-label={article.pinned ? 'Desafixar' : 'Fixar'} aria-pressed={article.pinned} onClick={pin} className={cn('grid h-11 min-w-11 place-items-center rounded-[14px] shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px', article.pinned ? 'bg-[#6D32F5] text-white' : 'bg-white text-gray-500')}><Pin className="h-4 w-4" fill={article.pinned ? 'currentColor' : 'none'} /></button>
              ) : null}
              {canManage && article.status === 'published' ? (
                <button type="button" aria-label="Divulgar" onClick={postOnMural} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px"><Megaphone className="h-4 w-4" /></button>
              ) : null}
              {canManage && article.status === 'published' ? (
                <button type="button" aria-label="Excluir publicação" onClick={() => { if (!window.confirm('Mover esta publicação para a lixeira?')) return; archiveJournalArticle(article.id); navigate('/announcements'); }} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] transition-transform hover:-translate-y-px hover:text-[#D6334B]"><Trash2 className="h-4 w-4" /></button>
              ) : null}
              {canManage && article.status === 'removed' ? (
                <>
                  <button type="button" aria-label="Restaurar" onClick={() => { if (!window.confirm('Restaurar esta publicação?')) return; restoreJournalArticle(article.id); }} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)]"><RotateCcw className="h-4 w-4" /></button>
                  <button type="button" aria-label="Excluir de vez" onClick={() => { if (!window.confirm('Excluir esta publicação de vez?')) return; purgeJournalArticle(article.id); navigate('/announcements'); }} className="grid h-11 min-w-11 place-items-center rounded-[14px] bg-white text-gray-500 shadow-[0_4px_14px_rgba(60,40,140,0.12)] hover:text-[#D6334B]"><Trash2 className="h-4 w-4" /></button>
                </>
              ) : null}
            </div>

            <section id="comentarios-noticia" className="mt-[30px] border-t border-[#E6E9F2] px-5 pt-6">
              <h2 className="mb-3.5 text-lg font-semibold">Comentários</h2>
              <CommentThread
                fill
                comments={journalThreads(article.comments, currentUser.name, canManage)}
                reveal={reveal}
                onLike={(id) => toggleJournalCommentLike(article.id, id, currentUser.name)}
                onDelete={(id) => { if (!window.confirm('Excluir este comentário?')) return; deleteJournalComment(article.id, id); }}
                onReply={startReply}
              />
              {reply ? <ReplyChip name={reply.name} onCancel={cancelReply} /> : null}
              <JournalCommentBox seed={draftSeed.text} seedTick={draftSeed.tick} placeholder="Escreva um comentário…" label="Enviar comentário" mention={reply ? `@${reply.name.split(' ')[0] || reply.name}` : ''} onSend={sendComment} />
            </section>
          </div>
        </article>
    </PageFrame>
      {canManage ? (
        <JournalEditor
          open={editing}
          article={article}
          author={currentUser.name}
          onOpenChange={setEditing}
        />
      ) : null}
      <JournalShareDialog article={article} open={shareOpen} onOpenChange={setShareOpen} onShared={() => { setShareOpen(false); navigate('/'); }} />
    </>
  );
};
