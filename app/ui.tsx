export type SP = Promise<Record<string, string | undefined>>;
export function Notice({ sp }: { sp: Record<string, string | undefined> }) {
  return <>{sp.ok && <p className="note ok" role="status">{sp.ok}</p>}{sp.err && <p className="note err" role="alert">{sp.err}</p>}</>;
}
export function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <div className="card empty">{empty}</div>;
  return <div className="scroll"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={head[j] ?? ''}>{c}</td>)}</tr>)}</tbody></table></div>;
}
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
export const Badge = ({ tone = '', children }: { tone?: string; children: React.ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
