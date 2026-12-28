import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Plus, Star } from 'lucide-react';
import { toast } from 'sonner';

import { usePageSearch } from '@/lib/pageSearchContext';
import { type FC, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  ACTIVITY_STATUSES,
  activitiesInStatus,
  createActivity,
  canSeeActivity,
  canSeeMission,
  isOverdue,
  hydrateActivities,
  loadActivityStore,
  localDateKey,
  moveActivity,
  removeActivity,
  saveActivityStore,
  updateActivity,
  type Activity,
  type ActivityDraft,
  type ActivityStatus,
} from '@/data/activities';
import { isLeader } from '@/lib/institution';
import { actor } from '@/lib/session';
import { cn } from '@/lib/utils';
import { ActivityCardView } from './ActivityCard';
import { ActivityColumn } from './ActivityColumn';
import { ActivityDialog } from './ActivityDialog';

function fold(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export const ActivityBoard: FC = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get('painel') === 'missoes' ? 'leadership' : 'mine';
  const [store] = useState(loadActivityStore);
  const [activities, setActivities] = useState<Activity[]>(store.activities);
  const [categories, setCategories] = useState<string[]>(store.categories);
  const { query } = usePageSearch();
  const [dragging, setDragging] = useState<Activity | null>(null);
  const draggingRef = useRef<Activity | null>(null);
  draggingRef.current = dragging;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [createStatus, setCreateStatus] = useState<ActivityStatus>('todo');
  const [pendingDelete, setPendingDelete] = useState<Activity | null>(null);

  const hydrated = useRef(false);
  useEffect(() => {
    const apply = (next: { activities: Activity[]; categories: string[] }) => {
      hydrated.current = true;
      setActivities(next.activities);
      setCategories(next.categories);
    };
    const refresh = () => {
      if (draggingRef.current) return;
      void hydrateActivities().then(apply).catch(() => undefined);
    };
    const sync = () => {
      if (draggingRef.current) return;
      apply(loadActivityStore());
    };
    refresh();
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    window.addEventListener('unica-activities', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('unica-activities', sync);
    };
  }, []);

  async function persistBoard(nextActivities: Activity[], nextCategories = categories) {
    try {
      await saveActivityStore({ activities: nextActivities, categories: nextCategories });
      setActivities(nextActivities);
      setCategories(nextCategories);
      return true;
    } catch {
      toast.error('Os dados não foram salvos.');
      return false;
    }
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const gestao = isLeader(actor());
  const allowed = activities.filter(canSeeActivity);
  const leadershipCount = allowed.filter((activity) => activity.origin === 'leadership').length;

  const visible = useMemo(() => {
    const term = fold(query.trim());
    return allowed.filter((activity) => {
      const matchesTab = tab === 'mine' || activity.origin === 'leadership';
      const haystack = fold(`${activity.title} ${activity.description} ${activity.source} ${activity.category} ${activity.assignee}`);
      return matchesTab && (!term || haystack.includes(term));
    });
  }, [allowed, query, tab]);
  const visibleDone = visible.filter((item) => item.status === 'done').length;
  const visibleProgress = visible.filter((item) => item.status === 'in_progress').length;
  const visibleOverdue = visible.filter((item) => isOverdue(item)).length;

  function columns(status: ActivityStatus) {
    return activitiesInStatus(visible, status);
  }

  function onDragStart(event: DragStartEvent) {
    const active = activities.find((activity) => activity.id === String(event.active.id)) ?? null;
    if (!canMove(active ?? undefined)) {
      setDragging(null);
      return;
    }
    setDragging(active);
  }

  function canMove(activity: Activity | undefined) {
    if (!activity) return false;
    if (activity.origin === 'leadership') return gestao && canSeeMission(activity);
    return canSeeActivity(activity);
  }

  function onDragEnd(event: DragEndEvent) {
    setDragging(null);
    const overId = event.over ? String(event.over.id) : '';
    if (!overId) return;
    const active = activities.find((activity) => activity.id === String(event.active.id));
    if (!canMove(active)) return;
    void persistBoard(moveActivity(activities, String(event.active.id), overId));
  }

  function openCreate(status: ActivityStatus) {
    setEditing(null);
    setCreateStatus(status);
    setDialogOpen(true);
  }

  function submit(draft: ActivityDraft) {
    const today = localDateKey();
    const next: ActivityDraft = {
      ...draft,
      source: draft.source?.trim() || editing?.source || 'Pessoal',
      origin: gestao ? (draft.origin ?? editing?.origin ?? 'mine') : 'mine',
      completedOn: (editing?.status ?? createStatus) === 'done' ? editing?.completedOn ?? today : null,
    };
    const nextCategories = categories.includes(next.category) ? categories : [...categories, next.category];
    const nextActivities = editing
      ? updateActivity(activities, editing.id, next)
      : createActivity(activities, { ...next, status: createStatus });
    void persistBoard(nextActivities, nextCategories).then((saved) => {
      if (!saved) return;
      setDialogOpen(false);
      setEditing(null);
    });
  }

  function showTab(next: 'mine' | 'leadership') {
    if (next === 'leadership') setParams({ painel: 'missoes' }, { replace: true });
    else setParams({}, { replace: true });
  }

  return (
    <div className="space-y-8">
      <section className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-4xl font-bold tracking-tight text-gray-800">Atividades</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-gray-500">
            Organize as atividades por status, acompanhe o progresso e mova o trabalho pelo quadro.
          </p>
          <p className="mt-3 text-sm text-gray-500">
            {visible.length === 1 ? '1 atividade' : `${visible.length} atividades`} · {visibleDone === 1 ? '1 concluída' : `${visibleDone} concluídas`} · {visibleProgress} em andamento · {visibleOverdue === 1 ? '1 atrasada' : `${visibleOverdue} atrasadas`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-pressed={tab === 'leadership'}
            aria-label="Missões da liderança"
            title="Missões da liderança"
            onClick={() => showTab(tab === 'leadership' ? 'mine' : 'leadership')}
            className={cn('relative grid h-11 w-11 place-items-center rounded-2xl', tab === 'leadership' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' : 'bg-white text-gray-600 shadow-[0_8px_24px_rgba(15,23,42,0.06)] hover:text-blue-600')}
          >
            <Star className="h-4 w-4" />
            <span className={cn('absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-semibold', tab === 'leadership' ? 'bg-white text-blue-600' : 'bg-[#DB2777] text-white')}>{leadershipCount}</span>
          </button>
          <button
            type="button"
            onClick={() => openCreate('todo')}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-blue-500/25 transition-colors hover:bg-blue-500"
          >
            <Plus className="h-4 w-4" /> Nova atividade
          </button>
        </div>
      </section>

      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-3">
          {ACTIVITY_STATUSES.map((status) => (
            <ActivityColumn
              key={status}
              status={status}
              activities={columns(status)}
              canMoveLeadership={gestao}
              canEditLeadership={gestao}
              onCreate={() => openCreate(status)}
              onEdit={(activity) => { if (activity.origin === 'leadership' && !gestao) return; setEditing(activity); setDialogOpen(true); }}
              onDelete={(activity) => { if (activity.origin === 'leadership' && !gestao) return; setPendingDelete(activity); }}
              onMove={(activity, next) => {
                if (!canMove(activity)) return;
                void persistBoard(moveActivity(activities, activity.id, next));
              }}
            />
          ))}
        </div>
        <DragOverlay>{dragging ? <ActivityCardView activity={dragging} /> : null}</DragOverlay>
      </DndContext>

      <ActivityDialog
        open={dialogOpen}
        mode={editing ? 'edit' : 'create'}
        activity={editing}
        status={createStatus}
        categories={categories}
        leadership={gestao && (editing ? editing.origin === 'leadership' : tab === 'leadership')}
        canMission={gestao}
        onOpenChange={setDialogOpen}
        onSubmit={submit}
      />

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir atividade</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete ? `"${pendingDelete.title}" será removida do quadro.` : 'Esta atividade será removida do quadro.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (pendingDelete) void persistBoard(removeActivity(activities, pendingDelete.id));
              setPendingDelete(null);
            }}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
