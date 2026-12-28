export function commentClock(label: string, createdAt?: string) {
  if (createdAt) {
    const date = new Date(createdAt);
    if (!Number.isNaN(date.getTime())) {
      return {
        time: date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        timeTitle: date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      };
    }
  }
  const parts = label.split(', ');
  if (parts.length === 2 && parts[1]) return { time: parts[1], timeTitle: label };
  return { time: label, timeTitle: label };
}
