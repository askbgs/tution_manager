import { Toast } from './toast';
import Link from 'next/link';
import { Icon } from './icons';
export type SP = Promise<Record<string, string | undefined>>;
/** Result of the last action (?ok= / ?err= / ?warn=), shown as a toast. */
export function Notice({ sp }: { sp: Record<string, string | undefined> }) {
  if (!sp.ok && !sp.err && !sp.warn) return null;
  return <div className="toasts">{sp.err && <Toast key={'e' + sp.err} tone="err" msg={sp.err} />}{sp.warn && <Toast key={'w' + sp.warn} tone="warn" msg={sp.warn} />}{sp.ok && <Toast key={'o' + sp.ok} tone="ok" msg={sp.ok} />}</div>;
}
export function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <div className="card empty">{empty}</div>;
  return <div className="scroll"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={head[j] ?? ''}>{c}</td>)}</tr>)}</tbody></table></div>;
}
export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small className="hint">{hint}</small>}</label>;
}
export const Badge = ({ tone = '', children }: { tone?: string; children: React.ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
export function PageHead({ title, sub, back, children }: { title: React.ReactNode; sub?: React.ReactNode; back?: [string, string]; children?: React.ReactNode }) {
  return <>{back && <Link href={back[0]} className="backlink"><Icon name="back" />{back[1]}</Link>}
    <div className="phead"><div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>{children && <div className="phead-actions">{children}</div>}</div></>;
}
export function Empty({ icon, title, text, children }: { icon: string; title: string; text?: string; children?: React.ReactNode }) {
  return <div className="card empty"><span className="empty-ico"><Icon name={icon} /></span><b>{title}</b>{text && <p>{text}</p>}{children}</div>;
}
export function Kpi({ icon, label, value, tone = '', foot }: { icon: string; label: string; value: React.ReactNode; tone?: string; foot?: React.ReactNode }) {
  return <div className="card kpi"><span className={`ico ${tone}`}><Icon name={icon} /></span><div><small>{label}</small><b>{value}</b>{foot}</div></div>;
}
export function Seg({ items, on }: { items: [string, string, number?, string?][]; on: string }) {
  return <div className="seg" role="tablist">{items.map(([k, l, n, href]) => <Link key={k} href={href ?? '#'} className={on === k ? 'on' : ''} role="tab" aria-selected={on === k}>{l}{n !== undefined && <span>{n}</span>}</Link>)}</div>;
}
