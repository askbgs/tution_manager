/** n8n runs every 10 minutes from 7am to 8pm Colombo time. Outside those hours a quiet workflow is normal. */
export function n8nState(lastSeen: Date | string | null | undefined, now = new Date()) {
  const mins = lastSeen ? Math.round((+now - +new Date(lastSeen)) / 60000) : null;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: 'numeric', hourCycle: 'h23' }).format(now));
  const quietHours = hour < 7 || hour >= 20;
  const state: 'never' | 'on' | 'resting' | 'off' = mins === null ? 'never' : mins <= 30 ? 'on' : quietHours && mins <= 12 * 60 ? 'resting' : 'off';
  return { state, mins, ok: state === 'on' || state === 'resting' };
}
export const ago = (mins: number) => (mins < 1 ? 'just now' : mins < 90 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`);
