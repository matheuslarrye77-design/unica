import { FileText, ImagePlay, Mic, Paperclip, Send, Smile, Sticker, X } from 'lucide-react';
import { useEffect, useState, useRef, type ClipboardEvent, type FC, type FormEvent, type KeyboardEvent } from 'react';
import { WaveAudio } from './WaveAudio';
import { CommentThread, ReplyChip, commentClock, type ThreadComment } from './CommentThread';
import { ComposerExtras } from './ComposerExtras';
import { actor } from '@/lib/session';
import { commentMediaList, type CommentMedia, type SocialComment } from './types';

export const Comments: FC<{
  inputId: string;
  comments: SocialComment[];
  draft: string;
  onDraft: (value: string) => void;
  onSubmit: (replyTo?: string) => void;
  onLike: (commentId: string) => void;
  canDelete?: (commentId: string) => boolean;
  onDelete?: (commentId: string) => void;
  pendingMedia?: CommentMedia[];
  onMedia?: (media: CommentMedia[]) => void;
  onFile?: (file: File) => void;
  onGifFile?: (file: File) => void;
  onPasteFile?: (file: File) => void;
  onAudioFile?: (file: File) => void;
  onAddMedia?: (media: CommentMedia) => void;
}> = ({ inputId, comments, draft, onDraft, onSubmit, onLike, canDelete, onDelete, pendingMedia = [], onMedia, onPasteFile, onAudioFile, onFile, onAddMedia }) => {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [panel, setPanel] = useState<'emoji' | 'sticker' | 'gif' | null>(null);
  const [reply, setReply] = useState<{ id: string; name: string } | null>(null);
  const [reveal, setReveal] = useState<{ id: string; tick: number } | null>(null);
  useEffect(() => () => {
    const media = recorder.current;
    if (media && media.state !== 'inactive') {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
  }, []);
  const mention = reply ? `@${reply.name.split(' ')[0] ?? reply.name}` : '';
  const bare = Boolean(mention && draft.trim() === mention);
  function canSend() {
    const uploading = pendingMedia.some((item) => item.url.startsWith('blob:'));
    const has = (Boolean(draft.trim()) && !bare) || pendingMedia.length > 0;
    return has && !uploading;
  }
  function send() {
    if (!canSend()) return;
    const parent = reply?.id;
    if (parent) setReveal({ id: parent, tick: Date.now() });
    onSubmit(parent);
    setReply(null);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    send();
  }
  function beginReply(rootId: string, author: string) {
    const first = author.split(' ')[0] || author;
    setReply({ id: rootId, name: author });
    onDraft(`@${first} `);
    requestAnimationFrame(() => {
      const field = fieldRef.current;
      field?.focus();
      const end = field?.value.length ?? 0;
      field?.setSelectionRange(end, end);
    });
  }
  function cancelReply() {
    if (reply) {
      const prefix = `@${reply.name.split(' ')[0] || reply.name}`;
      if (draft.startsWith(`${prefix} `)) onDraft(draft.slice(prefix.length + 1));
      else if (draft.trim() === prefix) onDraft('');
    }
    setReply(null);
  }
  function insertEmoji(emoji: string) {
    const field = fieldRef.current;
    const start = field?.selectionStart ?? draft.length;
    const end = field?.selectionEnd ?? draft.length;
    onDraft(draft.slice(0, start) + emoji + draft.slice(end));
    requestAnimationFrame(() => field?.focus());
  }
  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const data = event.clipboardData;
    const direct = [...data.files].find((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));
    const file = direct ?? [...data.items].map((item) => (item.kind === 'file' ? item.getAsFile() : null)).find((item) => item && (item.type.startsWith('image/') || item.type.startsWith('video/')));
    if (!file) return;
    event.preventDefault();
    onPasteFile?.(file);
  }
  async function toggleRecord() {
    if (recorder.current && recorder.current.state === 'recording') {
      recorder.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      live.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const media = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      media.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      media.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        live.current = null;
        setRecording(false);
        recorder.current = null;
        const blob = new Blob(chunks.current, { type: media.mimeType || 'audio/webm' });
        if (blob.size < 1) return;
        onAudioFile?.(new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' }));
      };
      recorder.current = media;
      media.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      setRecording(false);
    }
  }
  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
      return;
    }
    const atStart = event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0;
    const empty = event.currentTarget.value === '';
    if (pendingMedia.length && atStart && (event.key === 'Backspace' || (event.key === 'Delete' && empty))) {
      event.preventDefault();
      onMedia?.(pendingMedia.slice(0, -1));
    }
  }
  function addPiece(media: CommentMedia) {
    if (onAddMedia) onAddMedia(media);
    else onMedia?.([...pendingMedia, media].slice(0, 8));
  }

  const me = actor().id;
  const threads = nestComments(comments, me, canDelete);

  return (
    <div className="mt-3 border-t border-border pt-3">
      <CommentThread comments={threads} reveal={reveal} onLike={onLike} onDelete={(id) => onDelete?.(id)} onReply={beginReply} />
      <form data-comment-chat onSubmit={submit} className="mt-2">
        {pendingMedia.length ? (
          <div className="mb-2 flex flex-col gap-2">
            {pendingMedia.some((item) => item.kind === 'audio' || item.kind === 'document') ? (
              <div className="flex flex-col gap-1.5">
                {pendingMedia.filter((item) => item.kind === 'audio' || item.kind === 'document').map((media) => (
                  <div key={media.url} className={media.kind === 'audio' ? 'w-full' : 'relative w-fit max-w-full'}>
                    {media.kind === 'audio' ? <WaveAudio url={media.url} onRemove={() => onMedia?.(pendingMedia.filter((item) => item.url !== media.url))} /> : <span className="inline-flex items-center gap-1 rounded-xl bg-[#F5F7FC] px-2 py-1 pr-7 text-xs"><FileText className="h-3.5 w-3.5" />{media.name || 'Arquivo'}</span>}
                    {media.kind === 'audio' ? null : <button type="button" aria-label="Remover anexo" className="absolute -right-1 -top-1 rounded-full bg-card p-0.5" onClick={() => onMedia?.(pendingMedia.filter((item) => item.url !== media.url))}><X className="h-3 w-3" /></button>}
                  </div>
                ))}
              </div>
            ) : null}
            {pendingMedia.some((item) => item.kind === 'sticker' || item.kind === 'gif') ? (
              <div className="flex w-full flex-wrap gap-2">
                {pendingMedia.filter((item) => item.kind === 'sticker' || item.kind === 'gif').map((media) => (
                  <div key={media.url} className="relative inline-block">
                    <img src={media.url} alt="" className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" />
                    <button type="button" aria-label="Remover anexo" className="absolute -right-1 -top-1 rounded-full bg-card p-0.5" onClick={() => onMedia?.(pendingMedia.filter((item) => item.url !== media.url))}><X className="h-3 w-3" /></button>
                  </div>
                ))}
              </div>
            ) : null}
            {pendingMedia.some((item) => item.kind === 'image') ? (
              <div className="flex w-full flex-col gap-2">
                {pendingMedia.filter((item) => item.kind === 'image').map((media) => (
                  <div key={media.url} className="relative w-full">
                    <img src={media.url} alt="" className="block h-auto max-h-[420px] w-full rounded-xl" />
                    <button type="button" aria-label="Remover anexo" className="absolute right-2 top-2 rounded-full bg-card p-0.5" onClick={() => onMedia?.(pendingMedia.filter((item) => item.url !== media.url))}><X className="h-3 w-3" /></button>
                  </div>
                ))}
              </div>
            ) : null}
            {pendingMedia.some((item) => item.kind === 'video') ? (
              <div className="flex w-full flex-col gap-2">
                {pendingMedia.filter((item) => item.kind === 'video').map((media) => (
                  <div key={media.url} className="relative w-full">
                    <video src={media.url} controls playsInline preload="metadata" className="block h-auto max-h-[420px] w-full rounded-xl bg-black object-contain" />
                    <button type="button" aria-label="Remover anexo" className="absolute right-2 top-2 rounded-full bg-card p-0.5" onClick={() => onMedia?.(pendingMedia.filter((item) => item.url !== media.url))}><X className="h-3 w-3" /></button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {reply ? <ReplyChip name={reply.name} onCancel={cancelReply} /> : null}
        <label className="sr-only" htmlFor={inputId}>Comentário</label>
        <input type="file" multiple className="hidden" id={`${inputId}-arquivo`} accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; files.slice(0, 8).forEach((file) => onFile?.(file)); }} />
        <div className="flex items-center gap-1 rounded-full border-[1.5px] border-transparent bg-[#f6f5fa] py-[5px] pr-1.5 pl-1.5 transition focus-within:border-[#9b82ff] focus-within:bg-white focus-within:shadow-[0_8px_22px_-12px_rgba(102,68,224,0.45)]">
          <div className="flex shrink-0 items-center gap-0.5">
            <button type="button" data-comment-tool aria-label="Anexar arquivo" onClick={() => document.getElementById(`${inputId}-arquivo`)?.click()} className={commentTool(false)}><Paperclip className="h-[19px] w-[19px]" strokeWidth={2} /></button>
            <button type="button" data-comment-tool aria-label="Emoji" aria-expanded={panel === 'emoji'} onClick={() => setPanel((current) => current === 'emoji' ? null : 'emoji')} className={commentTool(panel === 'emoji')}><Smile className="h-[19px] w-[19px]" strokeWidth={2} /></button>
            <button type="button" data-comment-tool aria-label="Figurinha" aria-expanded={panel === 'sticker'} onClick={() => setPanel((current) => current === 'sticker' ? null : 'sticker')} className={commentTool(panel === 'sticker')}><Sticker className="h-[19px] w-[19px]" strokeWidth={2} /></button>
            <button type="button" data-comment-tool aria-label="GIF ou imagem" aria-expanded={panel === 'gif'} onClick={() => setPanel((current) => current === 'gif' ? null : 'gif')} className={commentTool(panel === 'gif')}><ImagePlay className="h-[19px] w-[19px]" strokeWidth={2} /></button>
          </div>
          <span className="mx-1.5 h-[22px] w-px shrink-0 bg-[#e8e4f4]" />
          <textarea
            ref={fieldRef}
            id={inputId}
            value={draft}
            rows={1}
            onChange={(event) => onDraft(event.target.value)}
            onPaste={onPaste}
            onKeyDown={onKey}
            placeholder={pendingMedia.length ? '' : 'Escreva um comentário…'}
            className="max-h-28 min-h-[38px] min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-2 text-sm leading-5 text-[#1f1b2e] outline-none placeholder:text-[#a8a3bd]"
          />
          <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} onClick={() => void toggleRecord()} className={recording ? 'grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#DB2777] text-white' : commentTool(false)}>
            <Mic className="h-[19px] w-[19px]" strokeWidth={2} />
          </button>
          <button type="submit" aria-label={pendingMedia.some((item) => item.url.startsWith('blob:')) ? 'Enviando' : 'Enviar'} disabled={!canSend()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#6644e0] text-white shadow-none hover:bg-[#4f33b8] disabled:cursor-not-allowed disabled:bg-[#d9ccff]">
            <Send className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </button>
        </div>
        <ComposerExtras hideTrigger panel={panel} onPanel={setPanel} onEmoji={insertEmoji} onSticker={(url) => addPiece({ kind: 'sticker', url })} onGif={(url) => addPiece({ kind: 'gif', url })} />
      </form>
    </div>
  );
};

function commentTool(on: boolean) {
  return `grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full transition ${on ? 'bg-[#6644e0] text-white shadow-none' : 'bg-transparent text-[#6b6682] hover:bg-white hover:text-[#6644e0] hover:shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff]'}`;
}

function nestComments(comments: SocialComment[], me: string, canDelete?: (id: string) => boolean): ThreadComment[] {
  const rootOf = (comment: SocialComment) => {
    let current = comment;
    const seen = new Set<string>();
    while (current.replyTo && !seen.has(current.id)) {
      seen.add(current.id);
      const parent = comments.find((item) => item.id === current.replyTo);
      if (!parent) break;
      current = parent;
    }
    return current.id;
  };
  const map = (comment: SocialComment, replies: ThreadComment[]): ThreadComment => ({
    id: comment.id,
    author: comment.author,
    avatar: comment.avatar,
    body: comment.body,
    ...commentClock(comment.time, comment.createdAt),
    likes: comment.likes,
    liked: comment.liked,
    media: commentMediaList(comment.media),
    canDelete: Boolean(canDelete?.(comment.id)),
    saveStickers: comment.authorId !== me,
    replies,
  });
  return comments.filter((comment) => rootOf(comment) === comment.id).map((comment) => map(comment, comments.filter((item) => item.id !== comment.id && rootOf(item) === comment.id).map((item) => map(item, []))));
}
