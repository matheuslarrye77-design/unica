import { ImageCrop } from '@/components/journal/ImageCrop';
import { ComposerExtras } from '@/components/social/ComposerExtras';
import { AudioTrim } from '@/components/social/AudioTrim';
import { EdgeCarets } from '@/components/social/EdgeCarets';
import { RecordingBar } from '@/components/social/RecordingBar';
import { ComposerEmojiText, EmojiText } from '@/components/Emoji';
import { breakHeight, enterBeside, onlyNewlines, revealPiece, textRowVisible } from '@/components/social/composerBreak';
import { WaveAudio } from '@/components/social/WaveAudio';
import { JournalNewsCard } from '@/components/social/JournalNewsCard';
import { PollDraftDialog, type PollDraft } from '@/components/social/PollDraftDialog';
import { PostCard } from '@/components/social/PostCard';
import { FeedPhoto, FrameVideo } from '@/components/social/PhotoGallery';
import { ExpandProvider } from '@/components/social/ReadMore';
import { PersonFace } from '@/components/social/PersonFace';
import { RecognitionArtCard } from '@/components/social/RecognitionArtCard';
import { personAvatar } from '@/lib/personAvatar';
import type { RecognitionDraft } from '@/components/social/RecognitionComposer';
import type { Attachment, PollOption, PostBlock, SocialPost } from '@/components/social/types';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { articleSummary, categoryLabel, type JournalArticle } from '@/data/journal';
import { foldTeam } from '@/lib/teamDirectory';
import { useTeamDirectory } from '@/lib/useTeamDirectory';
import { clipboardText, pasteFieldText, pastedTopics } from '@/lib/fieldPaste';
import { classifyFile, createFeedPost, findRecognitionFeedId, refreshMuralFeed, updateFeedPost, uploadMedia } from '@/lib/feed';
import { localDateTimeValue, pollCloseBlocked } from '@/lib/pollClose';
import { recognitionLine } from '@/lib/recognitionText';
import { actor } from '@/lib/session';
import { AudioLines, ChevronDown, Eye, FileText, ImagePlay, ImagePlus, ListChecks, Loader2, Mic, Plus, Send, Smile, Sparkles, Sticker, Video, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type FC, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

const MAX = 10000;
const AUDIO_MAX = 80 * 1024 * 1024;
const DOC_MAX = 40 * 1024 * 1024;
const VIDEO_MAX = 200 * 1024 * 1024;
type Piece = { id: string; url: string; display?: 'sticker' | 'gif' };
type FlowPiece =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'poll' }
  | { id: string; type: 'image' | 'gif' | 'sticker' | 'video' | 'audio' | 'document'; url: string; name?: string; start?: number; duration?: number };

type ExistingRecognition = {
  id: string;
  from: string;
  to: string;
  quote: string;
  received?: boolean;
  tag?: string;
  caption?: string;
  comment?: string;
  photos?: string[];
  blocks?: PostBlock[];
  poll?: PollOption[];
  pollMultiple?: boolean;
  pollShowVoters?: boolean;
  pollClosesAt?: string;
  pollQuestion?: string;
  feedId?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & (
  | { source: 'recognition-new'; onCreated: (draft: RecognitionDraft, published: boolean) => void | Promise<void> }
  | { source: 'recognition-existing'; item: ExistingRecognition; onSaved?: (draft: RecognitionDraft) => void | Promise<void>; onPublished?: () => void }
  | { source: 'journal'; article: JournalArticle; onShared?: () => void }
);

function kindOf(file: File): 'image' | 'video' | 'audio' | 'document' {
  const kind = classifyFile(file);
  return kind === 'gif' ? 'image' : kind;
}

export const MuralPublishDialog: FC<Props> = (props) => {
  const { open, onOpenChange } = props;
  const user = actor();
  const flowCaret = useRef({ id: 'texto', start: 0, end: 0 });
  const flowFields = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const dropped = useRef(false);
  const publishing = useRef(false);
  const publishedFeed = useRef('');
  const pollSeed = useRef<PollOption[]>([]);
  useEffect(() => () => {
    const media = recorder.current;
    if (media && media.state !== 'inactive') {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* a gravação já tinha parado */ }
    }
    live.current?.getTracks().forEach((track) => track.stop());
  }, []);
  const [flow, setFlow] = useState<FlowPiece[]>([{ id: 'texto', type: 'text', text: '' }]);
  const [personId, setPersonId] = useState('');
  const [photos, setPhotos] = useState<Piece[]>([]);
  const [stickers, setStickers] = useState<Piece[]>([]);
  const [gifs, setGifs] = useState<Piece[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [audioQueue, setAudioQueue] = useState<File[]>([]);
  const audioFile = audioQueue[0] ?? null;
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollShowVoters, setPollShowVoters] = useState(false);
  const [pollCloses, setPollCloses] = useState('');
  const [pollDraft, setPollDraft] = useState<PollDraft | null>(null);
  const [pollTried, setPollTried] = useState(false);
  const [options, setOptions] = useState(['', '']);
  const [panel, setPanel] = useState<'emoji' | 'sticker' | 'gif' | null>(null);
  const [menu, setMenu] = useState(false);
  const [faceMenu, setFaceMenu] = useState(false);
  const [pick, setPick] = useState<'person' | null>(null);
  const [preview, setPreview] = useState(false);
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [imageQueue, setImageQueue] = useState<File[]>([]);

  const roster = useTeamDirectory();
  const others = roster.filter((person) => person.id !== user.id);
  const journal = props.source === 'journal' ? props.article : null;
  const existing = props.source === 'recognition-existing' ? props.item : null;

  function resetFromProps() {
    setMenu(false);
    setFaceMenu(false);
    setPick(null);
    setPanel(null);
    setPreview(false);
    setPollOpen(false);
    setPollQuestion('');
    setPollMultiple(false);
    setPollShowVoters(false);
    setPollCloses('');
    setPollDraft(null);
    setPollTried(false);
    setOptions(['', '']);
    pollSeed.current = [];
    setAttachments([]);
    setAudioQueue([]);
    setStickers([]);
    setGifs([]);
    setProgress(null);
    if (props.source === 'recognition-existing') {
      const seed = (props.item.caption || props.item.quote || '').slice(0, MAX);
      const pieces: FlowPiece[] = [];
      (props.item.blocks ?? []).forEach((block, index) => {
        const id = `bloco-${index}-${Date.now()}`;
        if (block.type === 'text') pieces.push({ id, type: 'text', text: block.text.slice(0, MAX) });
        else if (block.type === 'image') pieces.push({ id, type: block.display === 'gif' ? 'gif' : block.display === 'sticker' ? 'sticker' : 'image', url: block.url });
        else if (block.type === 'video' || block.type === 'audio' || block.type === 'document') pieces.push({ id, type: block.type, url: block.url, name: block.name, start: block.start, duration: block.duration });
        else if (block.type === 'poll') pieces.push({ id, type: 'poll' });
      });
      if (!pieces.length) {
        pieces.push({ id: `texto-${Date.now()}`, type: 'text', text: seed });
        (props.item.photos ?? []).forEach((url, index) => {
          pieces.push({ id: `foto-${index}-${Date.now()}`, type: 'image', url });
          pieces.push({ id: `texto-depois-${index}-${Date.now()}`, type: 'text', text: '' });
        });
      } else if (!pieces.some((piece) => piece.type === 'text')) {
        pieces.push({ id: `texto-${Date.now()}`, type: 'text', text: '' });
      }
      if (props.item.poll && props.item.poll.length >= 2 && !pieces.some((piece) => piece.type === 'poll')) {
        pieces.push({ id: `enquete-${Date.now()}`, type: 'poll' });
      }
      if (pieces[pieces.length - 1]?.type === 'poll') pieces.push({ id: `texto-depois-${Date.now()}`, type: 'text', text: '' });
      const host = pieces[0] ?? { id: `texto-${Date.now()}`, type: 'text' as const, text: seed };
      if (!pieces.length) pieces.push(host);
      const offset = host.type === 'text' ? host.text.length : 0;
      flowCaret.current = { id: host.id, start: offset, end: offset };
      setFlow(pieces);
      setPhotos([]);
      setPersonId('');
      if (props.item.poll && props.item.poll.length >= 2) {
        setPollOpen(true);
        setPollQuestion((props.item.pollQuestion || props.item.quote || '').slice(0, 180));
        setOptions(props.item.poll.map((option) => option.label));
        setPollMultiple(Boolean(props.item.pollMultiple));
        setPollShowVoters(Boolean(props.item.pollShowVoters));
        setPollCloses(props.item.pollClosesAt ? localDateTimeValue(props.item.pollClosesAt) : '');
        pollSeed.current = props.item.poll.map((option) => ({ ...option }));
      }
      return;
    }
    setPhotos([]);
    setPersonId('');
    const fresh = { id: `texto-${Date.now()}`, type: 'text' as const, text: '' };
    flowCaret.current = { id: fresh.id, start: 0, end: 0 };
    setFlow([fresh]);
  }

  useEffect(() => {
    if (!panel && !menu && !faceMenu) return;
    function outside(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest('[data-share-tools]')) return;
      setPanel(null);
      setMenu(false);
      setFaceMenu(false);
    }
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [panel, menu, faceMenu]);

  useEffect(() => {
    if (!open) {
      setImageQueue([]);
      return;
    }
    publishedFeed.current = '';
    resetFromProps();
    return () => {
      const active = recorder.current;
      if (active && active.state !== 'inactive') active.stop();
    };
    // Fresh draft each time the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function close() {
    if (sending) return;
    onOpenChange(false);
  }

  function flowHost(list: FlowPiece[]) {
    const saved = flowCaret.current;
    const index = list.findIndex((piece) => piece.type === 'text' && piece.id === saved.id);
    if (index >= 0) return { index, start: saved.start, end: saved.end };
    let last = -1;
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (list[index]?.type === 'text') {
        last = index;
        break;
      }
    }
    const row = last >= 0 ? list[last] : undefined;
    const value = row && row.type === 'text' ? row.text : '';
    return { index: Math.max(0, last), start: value.length, end: value.length };
  }

  function placeFlow(piece: FlowPiece) {
    let keep = piece.id;
    setFlow((current) => {
      const place = flowHost(current);
      const row = current[place.index];
      if (!row || row.type !== 'text') return [...current, piece, { id: `texto-${Date.now()}`, type: 'text', text: '' }];
      const before = row.text.slice(0, place.start);
      const after = row.text.slice(place.end);
      const next = { id: `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`, type: 'text' as const, text: after };
      flowCaret.current = { id: before.trim() ? row.id : next.id, start: before.trim() ? before.length : 0, end: before.trim() ? before.length : 0 };
      if (before.trim()) keep = row.id;
      const copy = [...current];
      copy.splice(place.index, 1, { ...row, text: before }, piece, next);
      return copy;
    });
    if (piece.type !== 'text') revealPiece(keep);
  }

  function removeFlow(id: string) {
    setFlow((current) => {
      const next = current.filter((piece) => piece.id !== id);
      const merged: FlowPiece[] = [];
      next.forEach((piece) => {
        const last = merged[merged.length - 1];
        if (piece.type === 'text' && last?.type === 'text') {
          last.text += piece.text;
          return;
        }
        merged.push(piece);
      });
      if (!merged.some((piece) => piece.type === 'text')) merged.push({ id: `texto-${Date.now()}`, type: 'text', text: '' });
      return merged;
    });
  }

  function journalBlocks(): PostBlock[] | undefined {
    const rows = flow.filter((piece) => piece.type === 'poll' || (piece.type === 'text' ? piece.text.length > 0 : Boolean(piece.url)));
    if (!rows.some((piece) => piece.type !== 'text')) return undefined;
    return rows.flatMap((piece): PostBlock[] => {
      if (piece.type === 'text') return [{ type: 'text', text: piece.text }];
      if (piece.type === 'poll') return [{ type: 'poll' }];
      if (piece.type === 'gif' || piece.type === 'sticker') return [{ type: 'image', url: piece.url, display: piece.type }];
      if (piece.type === 'image') return [{ type: 'image', url: piece.url }];
      if (piece.type === 'video' || piece.type === 'audio' || piece.type === 'document') {
        return [{ type: piece.type, url: piece.url, name: piece.name || 'Arquivo', ...(typeof piece.start === 'number' ? { start: piece.start } : {}), ...(typeof piece.duration === 'number' ? { duration: piece.duration } : {}) }];
      }
      return [];
    });
  }

  function insertEmoji(emoji: string) {
    setFlow((current) => {
      const place = flowHost(current);
      const row = current[place.index];
      if (!row || row.type !== 'text') return current;
      const next = (row.text.slice(0, place.start) + emoji + row.text.slice(place.end)).slice(0, MAX);
      flowCaret.current = { id: row.id, start: Math.min(place.start + emoji.length, next.length), end: Math.min(place.start + emoji.length, next.length) };
      return current.map((item, index) => (index === place.index && item.type === 'text' ? { ...item, text: next } : item));
    });
  }

  function addPiece(setter: (value: Piece[] | ((current: Piece[]) => Piece[])) => void, url: string, display?: 'sticker' | 'gif') {
    void setter;
    placeFlow({ id: `${display ?? 'foto'}-${Date.now()}-${Math.random().toString(16).slice(2)}`, type: display === 'gif' ? 'gif' : display === 'sticker' ? 'sticker' : 'image', url });
  }

  async function uploadAttachment(file: File, type: 'video' | 'document' | 'audio', clip?: { start: number; duration: number }) {
    const limit = type === 'video' ? VIDEO_MAX : type === 'audio' ? AUDIO_MAX : DOC_MAX;
    if (file.size > limit) {
      toast.error(type === 'video' ? 'O vídeo passa de 200 MB.' : type === 'audio' ? 'O áudio passa de 80 MB.' : 'O documento passa de 40 MB.');
      return;
    }
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      placeFlow({ id: `${type}-${Date.now()}-${Math.random().toString(16).slice(2)}`, type, url: uploaded.url, name: type === 'audio' ? 'Áudio' : (uploaded.name || file.name), start: clip?.start, duration: clip?.duration });
    } catch {
      toast.error('Não foi possível enviar o arquivo.');
    } finally {
      setProgress(null);
    }
  }

  async function uploadImage(file: File) {
    try {
      setProgress(0);
      const uploaded = await uploadMedia(file, setProgress);
      if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) addPiece(setGifs, uploaded.url, 'gif');
      else {
        addPiece(setPhotos, uploaded.url);
        toast.success('Foto enviada.');
      }
    } catch {
      toast.error('Não foi possível enviar a imagem.');
    } finally {
      setProgress(null);
    }
  }

  async function takeFiles(list: File[]) {
    for (const file of list) {
      const kind = kindOf(file);
        if (kind === 'image') {
        if (classifyFile(file) === 'gif') void uploadImage(file);
        else setImageQueue((current) => [...current, file]);
        continue;
      }
      if (kind === 'audio') {
        if (file.size > AUDIO_MAX) {
          toast.error('O áudio passa de 80 MB.');
          continue;
        }
        setAudioQueue((current) => [...current, file].slice(0, 8));
        continue;
      }
      await uploadAttachment(file, kind === 'video' ? 'video' : 'document');
    }
  }

  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const list = [...(event.target.files ?? [])];
    event.target.value = '';
    void takeFiles(list);
  }

  function pasteMedia(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (clipboardText(event.clipboardData)) {
      pasteFieldText(event);
      return;
    }
    const direct = [...(event.clipboardData?.files ?? [])];
    const nested = [...(event.clipboardData?.items ?? [])].flatMap((item) => {
      if (item.kind !== 'file') return [];
      const file = item.getAsFile();
      return file ? [file] : [];
    });
    const files = [...direct, ...nested].filter((file, index, all) => {
      const media = file.type.startsWith('image/') || file.type.startsWith('video/') || /\.(png|jpe?g|gif|webp|mp4|m4v|mov|webm|mkv)$/i.test(file.name);
      return media && all.findIndex((other) => other === file || (other.name === file.name && other.size === file.size && other.lastModified === file.lastModified)) === index;
    });
    if (!files.length) return;
    event.preventDefault();
    void takeFiles(files);
  }

  async function toggleRecord() {
    if (recorder.current && recorder.current.state === 'recording') {
      recorder.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Este navegador não grava áudio.');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      live.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const media = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      media.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data);
      };
      media.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        live.current = null;
        setRecording(false);
        recorder.current = null;
        const cancel = dropped.current;
        dropped.current = false;
        const blob = new Blob(chunks.current, { type: media.mimeType || 'audio/webm' });
        if (cancel || blob.size < 1) return;
        setAudioQueue((current) => [...current, new File([blob], 'gravacao.webm', { type: blob.type || 'audio/webm' })]);
      };
      recorder.current = media;
      dropped.current = false;
      media.start(200);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      live.current = null;
      toast.error('Não foi possível usar o microfone.');
    }
  }

  const person = roster.find((item) => item.id === personId);
  const received = existing ? Boolean(existing.received) : false;
  const recognizedName = existing ? existing.to : (person?.name ?? '');
  const fromName = existing ? existing.from : user.name;
  const photoUrls = photos.map((item) => item.url);
  const labels = pollOpen ? options.map((item) => item.trim()).filter(Boolean) : [];
  const poll: PollOption[] | undefined = labels.length ? labels.map((label, index) => {
    const previous = pollSeed.current.find((option) => option.label.toLowerCase() === label.toLowerCase()) ?? pollSeed.current[index];
    return { id: previous?.id || `opt-${index + 1}`, label, votes: previous?.votes ?? 0 };
  }) : undefined;

  function blocks(): PostBlock[] | undefined {
    const decorative = stickers.length + gifs.length > 0;
    if (!decorative && photoUrls.length === 0) return undefined;
    if (!decorative) return undefined;
    return [
      ...stickers.map((item) => ({ type: 'image' as const, url: item.url, display: 'sticker' as const })),
      ...gifs.map((item) => ({ type: 'image' as const, url: item.url, display: 'gif' as const })),
      ...photoUrls.map((url) => ({ type: 'image' as const, url })),
    ];
  }

  const isRecognition = props.source !== 'journal';
  const headline = recognizedName ? recognitionLine(fromName, recognizedName) : '';
  const recognizedAvatar = recognizedName ? personAvatar(recognizedName) : '';
  const authorAvatar = roster.find((item) => foldTeam(item.name) === foldTeam(fromName))?.avatar || user.avatar;

  function previewPost(): SocialPost {
    const ordered = journalBlocks();
    const flowImages = flow.flatMap((piece) => (piece.type === 'image' || piece.type === 'gif' || piece.type === 'sticker' ? [piece.url] : []));
    const flowFiles = flow.flatMap((piece) => (piece.type === 'video' || piece.type === 'audio' || piece.type === 'document' ? [{ type: piece.type, name: piece.name || 'Arquivo', url: piece.url, start: piece.start, duration: piece.duration }] : []));
    const flowMessage = flow.filter((piece): piece is Extract<FlowPiece, { type: 'text' }> => piece.type === 'text').map((piece) => piece.text).join('\n').trim();
    const images = ordered ? ordered.flatMap((block) => (block.type === 'image' ? [block.url] : [])) : flowImages;
    const body = (pollOpen && pollQuestion.trim() ? pollQuestion.trim() : flowMessage) || (journal ? articleSummary(journal.content) : '');
    return {
      id: 'previa-publicacao',
      kind: journal ? 'announcement' : 'recognition',
      author: user.name,
      role: user.role,
      department: journal ? 'Jornal' : 'Reconhecimento',
      avatar: user.avatar,
      time: 'agora',
      body,
      images,
      blocks: ordered,
      attachment: flowFiles[0],
      attachments: flowFiles,
      poll,
      pollMultiple: pollOpen ? pollMultiple : undefined,
      pollShowVoters: pollOpen ? pollShowVoters : undefined,
      pollClosesAt: pollOpen && pollCloses ? new Date(pollCloses).toISOString() : undefined,
      likes: 0,
      liked: false,
      shares: 0,
      shared: false,
      comments: [],
      commentsOpen: false,
      bannerTitle: journal ? journal.title : (headline || undefined),
      journalHref: journal ? `/announcements/${journal.id}` : undefined,
      journalCategory: journal?.category,
      journalExcerpt: journal ? articleSummary(journal.content) : undefined,
      recognizedName: journal ? undefined : recognizedName,
      recognizedBy: journal ? undefined : fromName,
      receivedRecognition: journal ? undefined : received,
      tag: undefined,
      caption: ordered ? undefined : (flowMessage || undefined),
      comment: existing?.comment || undefined,
    };
  }

  function openPoll() {
    setMenu(false);
    setFaceMenu(false);
    setPanel(null);
    setPreview(false);
    setPollTried(false);
    setPollDraft({
      question: pollQuestion,
      options: options.length >= 2 ? [...options] : ['', ''],
      multiple: pollMultiple,
      showVoters: pollShowVoters,
      closes: pollCloses,
    });
  }

  function clearPoll() {
    setPollOpen(false);
    setPollQuestion('');
    setPollMultiple(false);
    setPollShowVoters(false);
    setPollCloses('');
    setOptions(['', '']);
    setPollDraft(null);
    pollSeed.current = [];
    setFlow((current) => {
      const next = current.filter((piece) => piece.type !== 'poll');
      const merged: FlowPiece[] = [];
      next.forEach((piece) => {
        const last = merged[merged.length - 1];
        if (piece.type === 'text' && last?.type === 'text') {
          last.text += piece.text;
          return;
        }
        merged.push(piece);
      });
      if (!merged.some((piece) => piece.type === 'text')) merged.push({ id: `texto-${Date.now()}`, type: 'text', text: '' });
      return merged.length ? merged : [{ id: `texto-${Date.now()}`, type: 'text', text: '' }];
    });
  }

  function savePoll(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!pollDraft) return;
    const question = pollDraft.question.trim();
    const values = pollDraft.options.map((item) => item.trim());
    const repeated = values.every(Boolean) && new Set(values.map((item) => item.toLowerCase())).size !== values.length;
    if (!question || values.some((item) => !item) || repeated || pollCloseBlocked(pollDraft.closes)) {
      setPollTried(true);
      if (repeated) toast.error('As opções da enquete não podem se repetir.');
      if (pollCloseBlocked(pollDraft.closes)) toast.error('A data de encerramento precisa ser no futuro.');
      return;
    }
    setPollQuestion(question);
    setOptions(values);
    setPollMultiple(pollDraft.multiple);
    setPollShowVoters(pollDraft.showVoters);
    setPollCloses(pollDraft.closes);
    setPollOpen(true);
    setPollDraft(null);
    setFlow((current) => {
      if (current.some((piece) => piece.type === 'poll')) return current;
      const place = flowHost(current);
      const row = current[place.index];
      const pollPiece = { id: `enquete-${Date.now()}`, type: 'poll' as const };
      if (!row || row.type !== 'text') {
        const after = { id: `texto-${Date.now()}`, type: 'text' as const, text: '' };
        flowCaret.current = { id: after.id, start: 0, end: 0 };
        return [...current, pollPiece, after];
      }
      const before = row.text.slice(0, place.start);
      const after = { id: `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`, type: 'text' as const, text: row.text.slice(place.end) };
      flowCaret.current = { id: after.id, start: 0, end: 0 };
      const copy = [...current];
      copy.splice(place.index, 1, { ...row, text: before }, pollPiece, after);
      return copy;
    });
    requestAnimationFrame(() => {
      const id = flowCaret.current.id;
      focusFlow(id, 0);
    });
  }

  const pollMeta = pollOpen ? {
    poll,
    pollMultiple,
    pollShowVoters,
    pollClosesAt: pollCloses ? new Date(pollCloses).toISOString() : undefined,
  } : {};

  const ready = (() => {
    if (sending || progress !== null || recording) return false;
    if (pollOpen && (labels.length < 2 || new Set(labels.map((item) => item.toLowerCase())).size !== labels.length)) return false;
    if (props.source === 'journal') return true;
    if (!recognizedName || (props.source === 'recognition-new' && !person)) return false;
    const flowMessage = flow.filter((piece): piece is Extract<FlowPiece, { type: 'text' }> => piece.type === 'text').map((piece) => piece.text).join('\n').trim();
    return Boolean(flowMessage);
  })();

  function discardRecording() {
    dropped.current = true;
    if (recorder.current && recorder.current.state === 'recording') recorder.current.stop();
    else setRecording(false);
  }

  async function publish() {
    if (!ready || sending || publishing.current) return;
    if (pollOpen && new Set(labels.map((item) => item.toLowerCase())).size !== labels.length) {
      toast.error('As opções da enquete não podem se repetir.');
      return;
    }
    if (pollOpen && pollCloseBlocked(pollCloses)) {
      toast.error('A data de encerramento precisa ser no futuro.');
      return;
    }
    const flowMessage = flow.filter((piece): piece is Extract<FlowPiece, { type: 'text' }> => piece.type === 'text').map((piece) => piece.text).join('\n').trim();
    const message = pollOpen && pollQuestion.trim() ? pollQuestion.trim() : flowMessage;
    if (props.source !== 'journal' && !flowMessage && !message) {
      toast.error('Escreva a legenda do reconhecimento antes de publicar.');
      return;
    }
    publishing.current = true;
    const built = blocks();
    const flowImages = flow.flatMap((piece) => (piece.type === 'image' ? [piece.url] : []));
    setSending(true);
    try {
      if (props.source === 'journal') {
        const article = props.article;
        const ordered = journalBlocks();
        const flowImages = flow.flatMap((piece) => (piece.type === 'image' || piece.type === 'gif' || piece.type === 'sticker' ? [piece.url] : []));
        const flowFiles = flow.flatMap((piece) => (piece.type === 'video' || piece.type === 'audio' || piece.type === 'document' ? [{ type: piece.type, name: piece.name || 'Arquivo', url: piece.url, start: piece.start, duration: piece.duration }] : []));
        await createFeedPost({
          body: flowMessage || articleSummary(article.content),
          kind: 'announcement',
          bannerTitle: article.title,
          journalHref: `/announcements/${article.id}`,
          images: ordered ? undefined : flowImages,
          blocks: ordered,
          attachment: flowFiles[0],
          attachments: flowFiles,
          ...pollMeta,
          caption: ordered ? undefined : (flowMessage || undefined),
          journalCategory: article.category,
          journalExcerpt: articleSummary(article.content),
          nonce: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        });
        toast.success('Notícia publicada no mural.');
        onOpenChange(false);
        props.onShared?.();
        return;
      }
      const ordered = journalBlocks() ?? ((flowMessage || message) ? [{ type: 'text' as const, text: flowMessage || message }] : built);
      const flowFiles = flow.flatMap((piece) => (piece.type === 'video' || piece.type === 'audio' || piece.type === 'document' ? [{ type: piece.type, name: piece.name || 'Arquivo', url: piece.url, start: piece.start, duration: piece.duration }] : []));
      const muralPost = {
        body: flowMessage || message,
        kind: 'recognition' as const,
        recognizedName,
        recognizedId: existing ? undefined : person?.id,
        recognizedBy: fromName,
        receivedRecognition: received,
        caption: flowMessage || message,
        comment: undefined,
        images: ordered?.some((block) => block.type !== 'text') ? undefined : flowImages,
        blocks: ordered,
        attachment: flowFiles[0],
        attachments: flowFiles,
        ...pollMeta,
        bannerTitle: recognizedName,
      };
      const draft = (id: string, feedId: string): RecognitionDraft => ({
        id,
        feedId,
        name: recognizedName,
        fromName,
        message: flowMessage || message,
        tag: existing?.tag || person?.role || person?.funcao || '',
        caption: flowMessage || message,
        comment: existing?.comment || '',
        photos: flowImages,
        received,
        blocks: ordered,
        poll,
        pollMultiple: pollOpen ? pollMultiple : undefined,
        pollShowVoters: pollOpen ? pollShowVoters : undefined,
        pollClosesAt: pollOpen && pollCloses ? new Date(pollCloses).toISOString() : undefined,
        pollQuestion: pollOpen ? pollQuestion.trim() : undefined,
        toId: existing ? undefined : person?.id,
        fromId: existing ? undefined : user.id,
      });
      if (props.source === 'recognition-new') {
        let feedId = publishedFeed.current;
        if (!feedId) {
          const published = await createFeedPost({
            ...muralPost,
            nonce: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          });
          feedId = published.post.id;
          publishedFeed.current = feedId;
        }
        await props.onCreated(draft(feedId, feedId), true);
        publishedFeed.current = '';
        refreshMuralFeed();
        toast.success('Reconhecimento publicado no mural.');
        onOpenChange(false);
        return;
      }
      let feedId = existing?.feedId || existing?.id || '';
      if (existing) {
        try {
          feedId = await findRecognitionFeedId({
            id: existing.id,
            feedId: existing.feedId,
            to: existing.to,
            from: existing.from,
            quote: existing.quote,
            caption: existing.caption,
          }) || feedId;
        } catch {
          /* se o mural não responder, tenta o id já conhecido */
        }
      }
      let savedId = feedId;
      try {
        if (!feedId) throw new Error('missing');
        await updateFeedPost(feedId, {
          body: muralPost.body,
          caption: muralPost.caption,
          images: muralPost.images,
          blocks: muralPost.blocks,
          attachments: muralPost.attachments,
          poll: pollOpen ? poll : null,
          pollMultiple: pollOpen ? pollMultiple : undefined,
          pollShowVoters: pollOpen ? pollShowVoters : undefined,
          pollClosesAt: pollOpen && pollCloses ? new Date(pollCloses).toISOString() : null,
          bannerTitle: recognizedName,
        });
      } catch (error) {
        const missing = error instanceof Error && (error.message === '404' || error.message === 'missing');
        if (!missing) throw error;
        const published = await createFeedPost({
          ...muralPost,
          nonce: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        });
        savedId = published.post.id;
      }
      if (props.onSaved) await props.onSaved(draft(existing?.id || savedId, savedId));
      else props.onPublished?.();
      refreshMuralFeed();
      toast.success('Reconhecimento atualizado.');
      onOpenChange(false);
    } catch (error) {
      if (error instanceof Error && error.message === 'board') return;
      const denied = error instanceof Error && (error.message === '403' || error.message === 'forbidden' || /permissão/i.test(error.message));
      const missingCaption = error instanceof Error && (error.message === 'body' || error.message === 'caption');
      const editing = props.source === 'recognition-existing';
      toast.error(denied ? (editing ? 'Você não tem permissão para editar o reconhecimento.' : 'Você não tem permissão para publicar o reconhecimento.') : missingCaption ? 'Escreva a legenda do reconhecimento antes de publicar.' : (editing ? 'Não foi possível salvar o reconhecimento.' : 'Não foi possível publicar o reconhecimento.'));
    } finally {
      publishing.current = false;
      setSending(false);
    }
  }

  const editingLayer = Boolean(audioFile) || imageQueue.length > 0 || Boolean(pollDraft);
  useEffect(() => {
    if (!editingLayer) return;
    const unlock = () => { document.body.style.pointerEvents = ''; };
    unlock();
    const frame = requestAnimationFrame(unlock);
    return () => cancelAnimationFrame(frame);
  }, [editingLayer]);
  const dialogTitle = props.source === 'recognition-new' ? 'Postar reconhecimento' : props.source === 'recognition-existing' ? 'Editar reconhecimento' : 'Postar no mural';
  const dialogText = props.source === 'journal' ? 'Escreva o conteúdo e publique no mural.' : props.source === 'recognition-existing' ? 'Edite o reconhecimento. A publicação do mural também será atualizada.' : 'Compartilhe um reconhecimento com sua equipe.';
  const tool = isRecognition
    ? 'grid h-[42px] min-w-[42px] shrink-0 place-items-center rounded-full bg-white text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:text-[#6644e0]'
    : 'grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-gray-100 bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition-colors hover:text-blue-600 focus-visible:outline-none';
  const face = isRecognition
    ? 'inline-flex h-[42px] shrink-0 items-center justify-center gap-1 rounded-full bg-white px-3 text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:text-[#6644e0]'
    : 'inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-2xl border border-gray-100 bg-white px-3 text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition-colors hover:text-blue-600 focus-visible:outline-none';

  function focusFlow(id: string, offset: number) {
    const place = () => {
      const node = flowFields.current[id];
      if (!node?.isConnected) return false;
      node.focus();
      const end = Math.min(Math.max(0, offset), node.value.length);
      node.setSelectionRange(end, end);
      if (getComputedStyle(node).position !== 'absolute') {
        node.style.height = 'auto';
        node.style.height = `${node.scrollHeight}px`;
      } else {
        node.style.height = '';
      }
      return true;
    };
    requestAnimationFrame(() => {
      if (!place()) requestAnimationFrame(place);
    });
  }

  function shiftFlow(id: string, before: boolean, extra: string) {
    setFlow((current) => {
      const next = current.map((item) => ({ ...item }));
      const index = next.findIndex((item) => item.id === id);
      if (index < 0) return current;
      const created = { id: `texto-${Date.now()}-${Math.random().toString(16).slice(2)}`, type: 'text' as const, text: extra };
      let focus = created.id;
      let offset = extra.length;
      if (before) {
        const previous = next[index - 1];
        if (previous?.type === 'text') {
          if (extra === '\n') {
            const placed = enterBeside(previous.text, textRowVisible(previous.text, index - 1, next.length - 1), 'before');
            previous.text = placed.text;
            offset = placed.offset;
          } else {
            previous.text += extra;
            offset = previous.text.length;
          }
          focus = previous.id;
        } else next.splice(index, 0, created);
      } else {
        const following = next[index + 1];
        if (following?.type === 'text') {
          if (extra === '\n') {
            const placed = enterBeside(following.text, textRowVisible(following.text, index + 1, next.length - 1), 'after');
            following.text = placed.text;
            offset = placed.offset;
          } else {
            following.text = extra + following.text;
            offset = extra.length;
          }
          focus = following.id;
        } else next.splice(index + 1, 0, created);
      }
      flowCaret.current = { id: focus, start: offset, end: offset };
      focusFlow(focus, offset);
      return next;
    });
  }

  function onFlowRim(event: KeyboardEvent<HTMLTextAreaElement>, id: string, before: boolean) {
    if (event.key === 'Enter') {
      event.preventDefault();
      shiftFlow(id, before, '\n');
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      shiftFlow(id, before, event.key);
    }
  }

  function pollChip(piece: Extract<FlowPiece, { type: 'poll' }>) {
    return (
      <div key={piece.id} data-piece={piece.id} className="relative mt-1 flex w-full justify-start">
        <span className="relative inline-flex w-fit max-w-[280px] items-center justify-start gap-2.5 rounded-[18px] bg-white py-2 pr-9 pl-2 text-left text-[12.5px] font-semibold text-[#4a4560] shadow-[4px_4px_10px_#d8d2ee,-3px_-3px_8px_#fff,0_0_0_1px_#e8e4f4]">
          <EdgeCarets onKey={(event, before) => onFlowRim(event, piece.id, before)} onPaste={(event, before) => {
            const text = pastedTopics(event.clipboardData);
            if (!text) return;
            event.preventDefault();
            shiftFlow(piece.id, before, text);
          }} />
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] bg-[#f6f3ff] text-[#6644e0]"><ListChecks className="h-5 w-5" /></span>
          <button type="button" onClick={openPoll} className="min-w-0 text-left">
            <span className="block max-w-[170px] truncate"><EmojiText text={pollQuestion} /></span>
            <small className="block text-[11px] font-medium text-[#8a85a0]">Enquete · {options.length} opções</small>
          </button>
          <button type="button" aria-label="Remover enquete" onClick={clearPoll} className="absolute top-1/2 right-2 z-20 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-[#8a85a0] hover:bg-[#fff1f1] hover:text-[#e5484d]">×</button>
        </span>
      </div>
    );
  }

  function flowChip(piece: Exclude<FlowPiece, { type: 'text' | 'poll' }>) {
    const sticker = piece.type === 'gif' || piece.type === 'sticker';
    return (
      <div key={piece.id} data-piece={piece.id} className={sticker ? 'relative h-24 w-24 shrink-0' : 'relative w-full'}>
        <EdgeCarets onKey={(event, before) => onFlowRim(event, piece.id, before)} onPaste={(event, before) => {
          const text = pastedTopics(event.clipboardData);
          if (!text) return;
          event.preventDefault();
          shiftFlow(piece.id, before, text);
        }} />
        {piece.type === 'audio' ? <WaveAudio url={piece.url} start={piece.start} duration={piece.duration} onRemove={() => removeFlow(piece.id)} /> : null}
        {piece.type === 'video' ? <FrameVideo src={piece.url} className="block h-auto min-h-[180px] max-h-[420px] w-full rounded-xl bg-black object-contain" /> : null}
        {piece.type === 'image' ? <FeedPhoto src={piece.url} className="rounded-xl" /> : null}
        {sticker ? <img src={piece.url} alt="" className="h-24 w-24 rounded-xl bg-[#F5F1FF] object-contain" /> : null}
        {piece.type === 'document' ? <span className="inline-flex max-w-full items-center gap-2 rounded-xl border border-border px-3 py-2 pr-8 text-sm"><FileText className="h-4 w-4 text-primary" />{piece.name || 'Arquivo'}</span> : null}
        {piece.type === 'audio' ? null : <button type="button" aria-label="Remover" onClick={() => removeFlow(piece.id)} className="absolute right-2 top-2 z-20 grid h-6 w-6 place-items-center rounded-full bg-white"><X className="h-3.5 w-3.5" /></button>}
      </div>
    );
  }

  function flowNodes() {
    const nodes: ReactNode[] = [];
    let pack: Array<{ piece: Exclude<FlowPiece, { type: 'text' | 'poll' }>; gap?: Extract<FlowPiece, { type: 'text' }> }> = [];
    const hasMedia = flow.some((piece) => piece.type !== 'text');
    const hasText = flow.some((piece) => piece.type === 'text' && piece.text.trim());
    const flush = () => {
      if (!pack.length) return;
      const items = pack;
      pack = [];
      nodes.push(
        <div key={items.map((item) => item.piece.id).join('-')} className="flex w-full flex-wrap items-end gap-2">
          {items.map((item) => (
            <span key={item.piece.id} className="inline-flex items-end">
              {flowChip(item.piece)}
              {item.gap ? (
                <textarea
                  ref={(node) => { flowFields.current[item.gap!.id] = node; }}
                  value={item.gap.text}
                  maxLength={MAX}
                  rows={1}
                  aria-label="Quebrar linha"
                  onPaste={pasteMedia}
                  onChange={(event) => {
                    const value = event.target.value.slice(0, MAX);
                    flowCaret.current = { id: item.gap!.id, start: event.target.selectionStart ?? value.length, end: event.target.selectionEnd ?? value.length };
                    setFlow((current) => current.map((row) => (row.id === item.gap!.id && row.type === 'text' ? { ...row, text: value } : row)));
                  }}
                  onSelect={(event) => { if (document.activeElement === event.currentTarget) flowCaret.current = { id: item.gap!.id, start: event.currentTarget.selectionStart ?? 0, end: event.currentTarget.selectionEnd ?? 0 }; }}
                  className="h-24 w-3 shrink-0 resize-none overflow-hidden border-0 bg-transparent p-0 text-transparent caret-[#1f1b2e] outline-none"
                />
              ) : null}
            </span>
          ))}
        </div>,
      );
    };
    flow.forEach((piece, index) => {
      if (piece.type === 'text') {
        if (onlyNewlines(piece.text)) {
          flush();
          const last = index === flow.length - 1;
          nodes.push(
            <div key={piece.id} data-text-field={piece.id} className="relative w-full" style={{ height: breakHeight(piece.text, last) }}>
              <div aria-hidden className="pointer-events-none whitespace-pre-wrap break-words text-base leading-7">
                {piece.text.replace(/\n/g, '') ? <ComposerEmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /> : null}
              </div>
              <textarea
                ref={(node) => { flowFields.current[piece.id] = node; }}
                value={piece.text}
                maxLength={MAX}
                rows={1}
                onPaste={pasteMedia}
                onChange={(event) => {
                  const value = event.target.value.slice(0, MAX);
                  flowCaret.current = { id: piece.id, start: event.target.selectionStart ?? value.length, end: event.target.selectionEnd ?? value.length };
                  setFlow((current) => current.map((item) => (item.id === piece.id && item.type === 'text' ? { ...item, text: value } : item)));
                }}
                onSelect={(event) => { if (document.activeElement === event.currentTarget) flowCaret.current = { id: piece.id, start: event.currentTarget.selectionStart ?? 0, end: event.currentTarget.selectionEnd ?? 0 }; }}
                className="absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent p-0 text-transparent caret-[#1f1b2e] outline-none"
              />
            </div>,
          );
          return;
        }
        const afterPoll = flow[index - 1]?.type === 'poll';
        const keep = piece.text.length > 0 || index === flow.length - 1 || afterPoll;
        if (!keep) {
          if (pack.length) pack[pack.length - 1].gap = piece;
          return;
        }
        flush();
        const hint = !hasText && !hasMedia && index === flow.findIndex((item) => item.type === 'text') ? (journal ? 'Digite o conteúdo da sua publicação…' : 'Escreva o reconhecimento...') : '';
        nodes.push(
          <div key={piece.id} data-text-field={piece.id} className={afterPoll && !piece.text ? 'relative h-7 w-full' : 'relative min-h-7 w-full'}>
            <div aria-hidden className="pointer-events-none whitespace-pre-wrap break-words text-base leading-7 text-gray-800">
              {piece.text ? <ComposerEmojiText text={piece.text} className="h-[1.1em] w-[1.1em]" /> : hint ? <span className="text-gray-400">{hint}</span> : <br />}
              {piece.text.endsWith('\n') ? <br /> : null}
            </div>
            <textarea
              ref={(node) => { flowFields.current[piece.id] = node; }}
              value={piece.text}
              maxLength={MAX}
              rows={1}
              onPaste={pasteMedia}
              onChange={(event) => {
                const value = event.target.value.slice(0, MAX);
                flowCaret.current = { id: piece.id, start: event.target.selectionStart ?? value.length, end: event.target.selectionEnd ?? value.length };
                setFlow((current) => current.map((item) => (item.id === piece.id && item.type === 'text' ? { ...item, text: value } : item)));
              }}
              onSelect={(event) => { if (document.activeElement === event.currentTarget) flowCaret.current = { id: piece.id, start: event.currentTarget.selectionStart ?? 0, end: event.currentTarget.selectionEnd ?? 0 }; }}
              placeholder={hint}
              className="absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent p-0 text-base leading-7 text-transparent caret-[#1f1b2e] outline-none [-webkit-text-fill-color:transparent] placeholder:text-transparent"
            />
          </div>,
        );
        return;
      }
      if (piece.type === 'gif' || piece.type === 'sticker') {
        pack.push({ piece });
        return;
      }
      flush();
      if (piece.type === 'poll') {
        nodes.push(pollChip(piece));
        return;
      }
      nodes.push(flowChip(piece));
    });
    flush();
    return nodes;
  }

  return (
    <>
    <Dialog open={open} modal={!editingLayer} onOpenChange={(next) => { if (!next && (audioFile || recording || imageQueue.length > 0 || pollDraft)) return; if (!next) close(); }}>
      <DialogContent
        showCloseButton={false}
        style={editingLayer ? { pointerEvents: 'none' } : undefined}
        overlayClassName={editingLayer ? 'pointer-events-none bg-slate-900/25 backdrop-blur-md' : 'bg-slate-900/25 backdrop-blur-md'}
        className={`!flex !max-h-[min(760px,calc(100dvh-2rem))] w-[min(640px,calc(100%-2rem))] !max-w-none !flex-col !gap-0 !p-0 border-0 bg-white ${menu || panel || faceMenu ? '!overflow-visible' : '!overflow-hidden'} ${isRecognition ? 'rounded-[22px] shadow-[0_30px_80px_-20px_rgba(79,51,184,0.35),0_2px_6px_rgba(31,27,46,0.06)] sm:!max-w-[600px]' : 'rounded-2xl border border-gray-100 shadow-[0_8px_24px_rgba(15,23,42,0.08)] sm:!max-w-[640px]'}`}
        onEscapeKeyDown={(event) => { if (imageQueue.length > 0 || audioFile || pollDraft) event.preventDefault(); }}
        onPointerDownOutside={(event) => { const target = event.target as HTMLElement | null; if (audioFile || recording || imageQueue.length > 0 || pollDraft || target?.closest('[data-journal-overlay]')) event.preventDefault(); }}
        onInteractOutside={(event) => { const target = event.target as HTMLElement | null; if (audioFile || recording || imageQueue.length > 0 || pollDraft || target?.closest('[data-journal-overlay]')) event.preventDefault(); }}
      >
        <DialogDescription className="sr-only">{dialogText}</DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start gap-3 px-5 pt-5 pb-3">
            <div className="min-w-0 flex-1">
              <DialogTitle className={isRecognition ? 'text-lg font-bold tracking-tight' : 'text-xl font-bold tracking-tight text-gray-800'}>{dialogTitle}</DialogTitle>
              <p className={isRecognition ? 'mt-1 text-[13px] text-[#8a85a0]' : 'mt-1 text-base text-gray-500'}>{dialogText}</p>
            </div>
            <button type="button" aria-label="Fechar" onClick={close} disabled={sending} className="grid h-9 w-9 place-items-center rounded-full text-[#6B6280] hover:bg-[#F3EFFF]">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3 [scrollbar-color:#d9ccff_transparent] [scrollbar-width:thin]">
            {props.source === 'recognition-new' ? (
              <div className="mb-3 grid gap-3">
                <div className="relative">
                  <span className="mb-1.5 block text-[11px] font-semibold tracking-[0.08em] text-[#8a85a0] uppercase">Pessoa reconhecida</span>
                  <button type="button" aria-haspopup="listbox" aria-expanded={pick === 'person'} onClick={() => setPick((value) => value === 'person' ? null : 'person')} className="flex h-[42px] w-full items-center gap-2.5 rounded-[11px] border-[1.5px] border-transparent bg-[#f6f5fa] px-2 text-left text-sm">
                    {personId ? <><span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{others.find((item) => item.id === personId)?.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span className="min-w-0 flex-1 truncate">{others.find((item) => item.id === personId)?.name}</span></> : <span className="flex-1 pl-1 text-[#b4b0c6]">Selecione</span>}
                    <ChevronDown className={`h-4 w-4 text-[#8a85a0] ${pick === 'person' ? 'rotate-180' : ''}`} />
                  </button>
                  {pick === 'person' ? (
                    <div role="listbox" className="absolute right-0 left-0 z-20 mt-1 max-h-[190px] overflow-y-auto rounded-[22px] bg-white p-1.5 shadow-[0_8px_20px_rgba(31,27,46,0.08),0_0_0_1px_#ece8f4]">
                      {others.map((item) => (
                        <button key={item.id} type="button" role="option" onClick={() => { setPersonId(item.id); setPick(null); }} className={`flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left text-[13.5px] ${item.id === personId ? 'font-semibold text-[#4f33b8]' : ''}`}>
                          <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[#ece6ff] text-[10px] font-bold text-[#4f33b8]">{item.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
                          {item.name}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {isRecognition && headline ? (
              <div className="relative mb-3 flex items-center gap-3 overflow-hidden rounded-2xl border border-gray-100 bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
                <PersonFace src={authorAvatar} className="relative h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-white" iconClassName="h-5 w-5" />
                <p className="relative min-w-0 flex-1 text-[16px] font-semibold leading-5 text-[#2C2438]">
                  {fromName.split(/\s+/)[0]} reconheceu <span className="text-[#3C3952]">{recognizedName}</span>
                </p>
                <Sparkles className="h-5 w-5 shrink-0 text-[#8A5CF8]" />
              </div>
            ) : null}

            {preview && !isRecognition ? (
              <ExpandProvider>
                <PostCard
                  preview
                  post={previewPost()}
                  onLike={() => undefined}
                  onShare={() => undefined}
                  onToggleComments={() => undefined}
                  onAddComment={() => undefined}
                  onLikeComment={() => undefined}
                  onVote={() => undefined}
                />
              </ExpandProvider>
            ) : (
              <>
                {recording ? <RecordingBar onDiscard={discardRecording} onStop={() => void toggleRecord()} /> : (
                  <div className={isRecognition ? 'relative overflow-visible rounded-[14px] border-[1.5px] border-transparent bg-[#f6f5fa] px-3.5 pt-3 pb-8 focus-within:border-[#9b82ff] focus-within:bg-white' : 'relative overflow-visible rounded-2xl border border-gray-100 bg-white px-4 pt-3 pb-8 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/10'}>
                    {flowNodes()}
                    {journal ? (
                      <div className="mt-1">
                        <JournalNewsCard title={journal.title} category={categoryLabel(journal.category)} excerpt={articleSummary(journal.content)} href={`/announcements/${journal.id}`} />
                      </div>
                    ) : null}
                    {isRecognition && recognizedName ? (
                      <div
                        className="mt-3"
                        onMouseDown={(event) => {
                          const pollIndex = flow.findIndex((piece) => piece.type === 'poll');
                          if (pollIndex < 0) return;
                          const after = flow.slice(pollIndex + 1).find((piece) => piece.type === 'text');
                          if (!after || after.type !== 'text') return;
                          event.preventDefault();
                          focusFlow(after.id, after.text.length);
                        }}
                      >
                        <RecognitionArtCard name={recognizedName} avatar={recognizedAvatar} />
                      </div>
                    ) : null}
                    <span className="pointer-events-none absolute bottom-3 right-4 text-[12.5px] text-[#B7A8C4]">{flow.reduce((sum, piece) => sum + (piece.type === 'text' ? piece.text.length : 0), 0)}/{MAX}</span>
                  </div>
                )}

                {journal ? null : attachments.map((item, index) => item.type === 'audio' && item.url ? (
                  <div key={`audio-${item.url}-${index}`} className="mt-3">
                    <WaveAudio url={item.url} start={item.start} duration={item.duration} onRemove={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))} />
                  </div>
                ) : null)}

                {journal || !(stickers.length || gifs.length) ? null : (
                  <div className="mt-3 flex w-full flex-wrap gap-2">
                    {[...stickers, ...gifs].map((item) => (
                      <div key={item.id} className="relative">
                        <img src={item.url} alt={item.display === 'gif' ? 'GIF' : 'Figurinha'} className="h-20 w-20 rounded-xl bg-[#F5F1FF] object-contain" />
                        <button type="button" aria-label={item.display === 'gif' ? 'Remover GIF' : 'Remover figurinha'} onClick={() => {
                          if (item.display === 'gif') setGifs((current) => current.filter((piece) => piece.id !== item.id));
                          else setStickers((current) => current.filter((piece) => piece.id !== item.id));
                        }} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[#3600C2]"><X className="h-3 w-3" /></button>
                      </div>
                    ))}
                  </div>
                )}

                {journal || !photos.length ? null : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {photos.map((item) => (
                      <div key={item.id} className="relative">
                        <img src={item.url} alt="" className="h-20 w-20 rounded-xl object-cover" />
                        <button type="button" aria-label="Remover imagem" onClick={() => setPhotos((current) => current.filter((piece) => piece.id !== item.id))} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[#3600C2]"><X className="h-3 w-3" /></button>
                      </div>
                    ))}
                  </div>
                )}

                {progress !== null ? (
                  <div className="mt-3">
                    <p className="mb-1 text-xs text-[#8A7C98]">Enviando {Math.round(progress * 100)}%</p>
                    <div className="h-1 overflow-hidden rounded-full bg-[#EDE7FE]"><div className="h-full bg-[#4600F3]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                  </div>
                ) : null}

                {journal ? null : attachments.map((item, index) => item.type === 'audio' ? null : (
                  <div key={`${item.url}-${index}`} className="mt-3">
                    {item.type === 'video' && item.url ? (
                      <div className="relative overflow-hidden rounded-xl bg-black">
                        <FrameVideo src={item.url} className="block h-auto max-h-[420px] w-full object-contain" />
                        <button type="button" aria-label="Remover vídeo" onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="absolute right-2 top-2 rounded-full bg-white/90 p-1"><X className="h-4 w-4" /></button>
                      </div>
                    ) : null}
                    {item.type === 'document' ? (
                      <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-primary" />{item.name}</span>
                        <button type="button" aria-label="Remover arquivo" onClick={() => setAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className="h-4 w-4" /></button>
                      </div>
                    ) : null}
                  </div>
                ))}

              </>
            )}
          </div>

          <div data-share-tools className="relative flex flex-wrap items-center gap-3 border-t border-gray-100 px-5 py-4">
            {panel ? (
              <div className="absolute bottom-full left-4 z-30 mb-2 flex h-[min(360px,50vh)] w-[min(360px,calc(100%-2rem))] flex-col overflow-hidden rounded-2xl border border-[#EFE6F4] bg-white p-2 shadow-lg">
                <ComposerExtras
                  embedded={panel}
                  onEmoji={insertEmoji}
                  onSticker={(url) => { addPiece(setStickers, url, 'sticker'); setPanel(null); }}
                  onGif={(url) => { addPiece(setGifs, url, 'gif'); setPanel(null); }}
                  onPicked={() => setPanel(null)}
                />
              </div>
            ) : null}
            <input ref={fileRef} type="file" multiple className="hidden" onChange={onFiles} />
            <button type="button" aria-label="Adicionar conteúdo" aria-expanded={menu} title="Adicionar conteúdo" onClick={() => { setMenu((value) => !value); setFaceMenu(false); setPanel(null); setPreview(false); }} className={`${tool} ${menu ? 'ring-2 ring-[#7c5cf5]/30' : ''}`}><Plus className="h-4 w-4" /></button>
            <button type="button" aria-label={recording ? 'Parar gravação' : 'Gravar áudio'} aria-pressed={recording} title={recording ? 'Parar gravação' : 'Gravar áudio'} onClick={() => void toggleRecord()} className={`${tool} ${recording ? 'bg-blue-600 text-white hover:text-white' : ''}`}><Mic className="h-4 w-4" /></button>
            {isRecognition ? null : (
              <button type="button" aria-label="Emojis, GIFs e figurinhas" aria-expanded={faceMenu || Boolean(panel)} title="Emojis, GIFs e figurinhas" onMouseDown={() => { const field = flowFields.current[flowCaret.current.id]; if (field && document.activeElement === field) flowCaret.current = { id: flowCaret.current.id, start: field.selectionStart ?? flowCaret.current.start, end: field.selectionEnd ?? flowCaret.current.end }; }} onClick={() => { setFaceMenu((value) => !value); setMenu(false); setPreview(false); }} className={`${face} ${faceMenu || panel ? 'ring-2 ring-blue-600/20' : ''}`}>
                <Smile className="h-[18px] w-[18px]" />
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            )}
            {!isRecognition && faceMenu ? (
              <div role="menu" aria-label="Emojis, GIFs e figurinhas" className="absolute bottom-16 left-16 z-20 flex w-[220px] flex-col gap-[7px] rounded-[22px] bg-white p-3 shadow-[0_8px_20px_rgba(31,27,46,0.08),0_0_0_1px_#ece8f4]">
                <MenuItem icon={Smile} label="Emojis" onClick={() => { setPanel('emoji'); setFaceMenu(false); setPreview(false); }} />
                <MenuItem icon={Sticker} label="Figurinhas" onClick={() => { setPanel('sticker'); setFaceMenu(false); setPreview(false); }} />
                <MenuItem icon={ImagePlay} label="GIFs" onClick={() => { setPanel('gif'); setFaceMenu(false); setPreview(false); }} />
              </div>
            ) : null}
            {menu ? (
              <div role="menu" aria-label="Adicionar conteúdo" className="absolute bottom-16 left-4 z-20 flex max-h-[min(420px,calc(100dvh-8rem))] w-[220px] flex-col gap-[7px] overflow-y-auto rounded-[22px] bg-white p-3 shadow-[0_8px_20px_rgba(31,27,46,0.08),0_0_0_1px_#ece8f4]">
                <MenuItem icon={ListChecks} label="Enquete" onClick={openPoll} />
                <MenuItem icon={ImagePlus} label="Foto" onClick={() => { setMenu(false); const input = fileRef.current; if (!input) return; input.accept = 'image/jpeg,image/png,image/webp,image/gif'; input.click(); }} />
                <MenuItem icon={Video} label="Vídeo" onClick={() => { setMenu(false); const input = fileRef.current; if (!input) return; input.accept = 'video/*'; input.click(); }} />
                <MenuItem icon={AudioLines} label="Áudio" onClick={() => { setMenu(false); const input = fileRef.current; if (!input) return; input.accept = 'audio/*'; input.click(); }} />
                <MenuItem icon={FileText} label="Documento" onClick={() => { setMenu(false); const input = fileRef.current; if (!input) return; input.accept = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt'; input.click(); }} />
                {isRecognition ? (
                  <>
                    <MenuItem icon={Smile} label="Emojis" onClick={() => { setPanel('emoji'); setMenu(false); setPreview(false); }} />
                    <MenuItem icon={Sticker} label="Figurinhas" onClick={() => { setPanel('sticker'); setMenu(false); setPreview(false); }} />
                    <MenuItem icon={ImagePlay} label="GIFs" onClick={() => { setPanel('gif'); setMenu(false); setPreview(false); }} />
                  </>
                ) : null}
              </div>
            ) : null}
            <div className="ml-auto flex items-center gap-2">
              {isRecognition ? (
                <button type="button" disabled={sending} onClick={close} className="inline-flex items-center rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:text-[#6644e0]">
                  Cancelar
                </button>
              ) : (
                <button type="button" aria-label="Pré-visualizar publicação" aria-pressed={preview} title="Pré-visualizar publicação" onClick={() => { setPreview((value) => !value); setMenu(false); setFaceMenu(false); }} className={`${tool} ${preview ? 'ring-2 ring-blue-600/30' : ''}`}>
                  <Eye className="h-4 w-4" />
                </button>
              )}
              <button type="button" disabled={!ready} onClick={() => void publish()} className={isRecognition ? 'inline-flex items-center gap-2 rounded-full bg-[#6644e0] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(102,68,224,0.8)] hover:bg-[#4f33b8] disabled:cursor-not-allowed disabled:bg-[#d9ccff] disabled:shadow-none' : 'inline-flex h-11 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50'}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {props.source === 'recognition-existing' ? 'Salvar' : 'Publicar'}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    <PollDraftDialog draft={pollDraft} tried={pollTried} onChange={setPollDraft} onClose={() => setPollDraft(null)} onSubmit={savePoll} />
    {audioFile ? <AudioTrim file={audioFile} onCancel={() => setAudioQueue((current) => current.slice(1))} onConfirm={(clipFile, clip) => { setAudioQueue((current) => current.slice(1)); void uploadAttachment(clipFile, 'audio', clip); }} /> : null}
    {imageQueue[0] ? (
      <ImageCrop
        file={imageQueue[0]}
        onCancel={() => setImageQueue((current) => current.slice(1))}
        onConfirm={(ready) => { setImageQueue((current) => current.slice(1)); void uploadImage(ready); }}
      />
    ) : null}
    </>
  );
};

const MenuItem: FC<{ icon: FC<{ className?: string }>; label: string; onClick: () => void }> = ({ icon: Icon, label, onClick }) => (
  <button type="button" role="menuitem" onClick={onClick} className="flex h-[42px] w-full items-center gap-3 rounded-full bg-white px-4 text-left text-[13.5px] font-semibold text-[#4a4560] shadow-[3px_3px_7px_#d8d2ee,-3px_-3px_7px_#fff] hover:bg-[#f6f3ff] hover:text-[#4f33b8]">
    <Icon className="h-[18px] w-[18px] shrink-0 text-[#7c5cf5]" />
    {label}
  </button>
);
