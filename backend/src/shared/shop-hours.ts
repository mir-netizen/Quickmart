/** Whether a shop is inside its opening hours right now, evaluated in the shop's timezone. */
export function isWithinOpeningHours(openTime: string, closeTime: string, timeZone: string, now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const current = hour * 60 + minute;

  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h % 24) * 60 + (m || 0);
  };
  const open = toMinutes(openTime);
  const close = toMinutes(closeTime);

  if (open === close) return true;                 // 24-hour shop
  if (open < close) return current >= open && current < close;
  return current >= open || current < close;       // overnight (e.g. 18:00 - 02:00)
}
