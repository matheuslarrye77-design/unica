import type { Activity } from '@/data/activities';

export function visualProgress(activity: Activity) {
  if (activity.status === 'done') return 100;
  if (activity.status === 'in_progress') return 50;
  return 0;
}
