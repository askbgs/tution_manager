import { Icon } from './icons';
const HUES = [172, 199, 239, 262, 330, 24, 142, 45];
export const initials = (n: string) => n.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return <span className="savatar" style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${(hue + 30) % 360} 70% 42%))` }}>{initials(name) || '?'}</span>;
}
export const ChannelIcon = ({ c }: { c: string }) => <span className={`chan ${c}`} title={c}><Icon name={c === 'email' ? 'mail' : c === 'sms' ? 'phone' : 'chat'} /></span>;
