import { AttachPhotos } from '@/components/social/AttachPhotos';
import { Button } from '@/components/ui/button';
import { teamRoster } from '@/data/team';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { createFeedPost } from '@/lib/feed';
import type { PostBlock } from './types';
import { recognitionHeadline } from '@/lib/recognitionText';
import { actor, useLivePhoto } from '@/lib/session';
import { Loader2 } from 'lucide-react';
import { type FC, type FormEvent, useState } from 'react';
import { toast } from 'sonner';

export type RecognitionDraft = {
  name: string;
  fromName: string;
  message: string;
  tag: string;
  caption: string;
  comment: string;
  photos: string[];
  received: boolean;
  blocks?: PostBlock[];
  poll?: { id: string; label: string; votes: number }[];
  pollMultiple?: boolean;
  pollShowVoters?: boolean;
  pollClosesAt?: string;
  pollQuestion?: string;
  feedId?: string;
  id?: string;
  toId?: string;
  fromId?: string;
};

export const RecognitionComposer: FC<{
  onCreated: (created?: RecognitionDraft) => void;
  publishToFeed?: boolean;
  onCancel?: () => void;
}> = ({ onCreated, publishToFeed = false, onCancel }) => {
  useLivePhoto();
  const user = actor();
  const [personId, setPersonId] = useState('');
  const [message, setMessage] = useState('');
  const [caption, setCaption] = useState('');
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const liveRoster = useTeamDirectory();
  const roster = liveRoster.length ? liveRoster : teamRoster;
  const others = roster.filter((person) => person.id !== user.id);
  const headline = (() => {
    const person = roster.find((item) => item.id === personId);
    if (!person) return '';
    return recognitionHeadline(user.name, person.name, false);
  })();

  function reset() {
    setPersonId('');
    setMessage('');
    setCaption('');
    setComment('');
    setPhotos([]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const person = roster.find((item) => item.id === personId);
    const text = message.trim();
    if (!person || !text) return;
    const recognizedName = person.name;
    const fromName = user.name;
    setSending(true);
    try {
      if (publishToFeed) {
        await createFeedPost({
          body: text,
          kind: 'recognition',
          recognizedName,
          recognizedId: person.id,
          recognizedBy: fromName,
          receivedRecognition: false,
          caption: caption.trim() || undefined,
          comment: comment.trim() || undefined,
          images: photos,
          bannerTitle: recognitionHeadline(fromName, recognizedName, false),
          nonce: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        });
      }
      const draft: RecognitionDraft = {
        name: recognizedName,
        fromName,
        message: text,
        tag: '',
        caption: caption.trim(),
        comment: comment.trim(),
        photos,
        received: false,
      };
      reset();
      onCreated(draft);
      toast.success(publishToFeed ? 'Reconhecimento publicado no mural.' : 'Reconhecimento publicado.');
    } catch (error) {
      toast.error(error instanceof Error && (error.message === '403' || error.message === 'forbidden' || /permissão/i.test(error.message)) ? 'Você não tem permissão para reconhecer.' : error instanceof Error && (error.message === 'body' || error.message === 'caption') ? 'Escreva a legenda do reconhecimento antes de publicar.' : (error instanceof Error && error.message && !/^\d+$/.test(error.message) ? error.message : 'Não foi possível publicar o reconhecimento.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-3">
      <div className="flex gap-3">
        {user.avatar ? <img src={user.avatar} alt="" className="h-10 w-10 rounded-full bg-muted object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-full bg-[#ece6ff] text-xs font-bold text-[#4f33b8]">{user.name.slice(0, 1)}</span>}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{user.name}</p>
          <p className="text-xs text-muted-foreground">Reconheça alguém da equipe</p>
        </div>
      </div>
      <label className="grid gap-1 text-sm">
        Pessoa reconhecida
        <select className="h-9 rounded-md border bg-background px-3 text-sm" value={personId} onChange={(event) => setPersonId(event.target.value)} required>
          <option value="">Selecione</option>
          {others.map((person) => (
            <option key={person.id} value={person.id}>{person.name}</option>
          ))}
        </select>
      </label>
      {headline ? <p className="rounded-xl bg-[#F5F1FF] px-3 py-2 text-[13px] font-medium text-[#3600C2]">{headline}</p> : null}
      <label className="grid gap-1 text-sm">
        Mensagem principal
        <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={3} required placeholder="Escreva o agradecimento" className="w-full resize-none rounded-xl border border-border bg-muted/30 px-4 py-3 text-[15px] leading-6 outline-none placeholder:text-muted-foreground focus-visible:border-primary" />
      </label>
      <label className="grid gap-1 text-sm">
        Legenda
        <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={2} placeholder="Opcional" className="w-full resize-none rounded-xl border border-border bg-muted/30 px-4 py-2 text-[14px] outline-none placeholder:text-muted-foreground focus-visible:border-primary" />
      </label>
      <label className="grid gap-1 text-sm">
        Comentário complementar
        <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={2} placeholder="Opcional" className="w-full resize-none rounded-xl border border-border bg-muted/30 px-4 py-2 text-[14px] outline-none placeholder:text-muted-foreground focus-visible:border-primary" />
      </label>
      <AttachPhotos urls={photos} onChange={setPhotos} />
      <div className="mt-1 flex justify-end gap-2">
        {onCancel ? <Button type="button" variant="ghost" size="sm" disabled={sending} onClick={onCancel}>Cancelar</Button> : null}
        <Button type="submit" size="sm" disabled={sending || !personId || !message.trim()}>
          {sending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
          Publicar
        </Button>
      </div>
    </form>
  );
};
