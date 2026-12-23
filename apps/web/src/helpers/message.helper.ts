const TIME = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const DAY_AND_YEAR = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * When a message was said, as short as tells it from the others: the time for one of today, such as `2:05 PM`, the day for one of this
 * year, such as `Nov 9`, and the year with it for an older one.
 */
export function formatSentAt(createdAt: string, now: Date): string {
  const sent = new Date(createdAt);
  if (sent.getFullYear() !== now.getFullYear()) {
    return DAY_AND_YEAR.format(sent);
  }
  const isToday = sent.getMonth() === now.getMonth() && sent.getDate() === now.getDate();
  return (isToday ? TIME : DAY).format(sent);
}
