/** Round rubber-stamp seal for receipts: institute name around the ring, the status across the middle, the date below. */
export function PaidSeal({ label, name, date, tone }: { label: string; name: string; date: string; tone: 'paid' | 'part' | 'void' }) {
  const ring = name.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 30);
  const big = label.length > 5 ? 25 : 44, spacing = label.length > 5 ? 2 : 5;
  return <svg className={`seal ${tone}`} viewBox="0 0 240 240" aria-label={label} role="img">
    <defs><path id="sealTop" d="M 36 120 A 84 84 0 0 1 204 120" /><path id="sealBottom" d="M 30 120 A 90 90 0 0 0 210 120" /></defs>
    <circle cx="120" cy="120" r="114" fill="none" strokeWidth="5" />
    <circle cx="120" cy="120" r="100" fill="none" strokeWidth="2" />
    <circle cx="120" cy="120" r="64" fill="none" strokeWidth="1.5" strokeDasharray="3 4" />
    <text className="seal-ring" fontSize="15" letterSpacing="2.5" textAnchor="middle"><textPath href="#sealTop" startOffset="50%">{ring}</textPath></text>
    <text className="seal-ring" fontSize="13" letterSpacing="3" textAnchor="middle"><textPath href="#sealBottom" startOffset="50%">★ {date} ★</textPath></text>
    <rect x="18" y={120 - big * 0.62} width="204" height={big * 1.24} rx="6" strokeWidth="3" className="seal-band" />
    <text x="120" y={120 + big * 0.36} textAnchor="middle" fontSize={big} fontWeight="900" letterSpacing={spacing} className="seal-word">{label}</text>
  </svg>;
}
