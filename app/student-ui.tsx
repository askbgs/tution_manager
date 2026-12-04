import { Icon } from './icons';
const HUES = [172, 199, 239, 262, 330, 24, 142, 45];
export const initials = (n: string) => n.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export function hue(name: string) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; }
export const grad = (name: string) => { const h = hue(name); return `linear-gradient(135deg,hsl(${h} 70% 55%),hsl(${(h + 30) % 360} 70% 42%))`; };
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return <span className="savatar" style={{ width: size, height: size, fontSize: size * 0.38, background: grad(name) }}>{initials(name) || '?'}</span>;
}
export const ChannelIcons = ({ cs }: { cs: string[] }) => <span className="chans">{cs.map((c) => <ChannelIcon key={c} c={c} />)}</span>;
export const ChannelIcon = ({ c }: { c: string }) => <span className={`chan ${c}`} title={c}><Icon name={c === 'email' ? 'mail' : c === 'sms' ? 'phone' : 'chat'} /></span>;
