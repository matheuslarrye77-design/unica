import { shownAvatar } from '@/lib/session';
import { foldTeam } from '@/lib/teamDirectory';
import { currentTeam } from '@/lib/useTeamDirectory';

export function personAvatar(name: string) {
  const person = currentTeam().find((item) => foldTeam(item.name) === foldTeam(name));
  return shownAvatar(person?.id, name, person?.avatar ?? `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(name)}`);
}
