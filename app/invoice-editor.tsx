'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { INVOICE_SAMPLES, INVOICE_WORDS, renderInvoice, sampleInvoice, unknownInvoiceWords, type InvoiceData } from '@/lib/invoice';
import { Submit } from './submit';

type L = Record<'name' | 'html' | 'start' | 'pick' | 'preview' | 'words' | 'use' | 'save' | 'saving' | 'needPaid' | 'unknown' | 'full' | 'part' | 'sections', string>;
type B = Pick<InvoiceData, 'institute' | 'logoUrl' | 'tagline' | 'address' | 'phone'>;
/** Editor for an invoice design (HTML for an A4 page) with a live preview of a part-paid and a fully paid receipt. */
export function InvoiceEditor({ action, id, name, html, brand, inUse, l }: { action: (f: FormData) => void; id?: number; name: string; html: string; brand: B; inUse: boolean; l: L }) {
  const [code, setCode] = useState(html), [err, setErr] = useState(''), [paidFull, setPaidFull] = useState(false), [scale, setScale] = useState(0.6), box = useRef<HTMLDivElement>(null);
  useEffect(() => { // the A4 page (794 px wide) is shrunk to fit the preview box
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 794)); ro.observe(el); return () => ro.disconnect();
  }, []);
  const preview = useMemo(() => {
    const d = sampleInvoice(brand);
    return renderInvoice(code, paidFull ? { ...d, paid: d.fee, balance: 0 } : d);
  }, [code, brand, paidFull]);
  const check = (e: React.FormEvent) => {
    const bad = unknownInvoiceWords(code);
    const m = !/\{\{\s*(paid|total_paid)\s*\}\}/.test(code) ? l.needPaid : bad.length ? l.unknown.replace('{word}', `{{${bad[0]}}}`) : '';
    setErr(m); if (m) e.preventDefault();
  };
  return <form action={action} className="eeditor" onSubmit={check}>
    {id && <input type="hidden" name="id" value={id} />}
    <div className="ecol">
      <label className="field"><span>{l.name}</span><input name="name" required maxLength={60} defaultValue={name} /></label>
      <label className="field"><span>{l.start}</span><select defaultValue="" onChange={(e) => { const s = INVOICE_SAMPLES.find((x) => x.key === e.target.value); if (s) setCode(s.html); e.target.value = ''; }}>
        <option value="">{l.pick}</option>{INVOICE_SAMPLES.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
      <label className="field grow"><span>{l.html}</span><textarea name="html" value={code} onChange={(e) => { setCode(e.target.value); setErr(''); }} spellCheck={false} className="code" rows={24} /></label>
      {err && <p className="note err small eerr" role="alert">{err}</p>}
      <p className="muted small">{l.words}: {INVOICE_WORDS.map((x) => <code key={x}>{`{{${x}}}`} </code>)}</p>
      <p className="muted small">{l.sections}: <code>{'{{#if_balance}}…{{/if_balance}}'}</code> <code>{'{{#if_paid}}…{{/if_paid}}'}</code></p>
      <label className="check"><input type="checkbox" name="use" defaultChecked={inUse} />{l.use}</label>
      <div className="savebar inline"><Submit icon="check" label={l.save} busy={l.saving} /></div>
    </div>
    <div className="ecol">
      <div className="ehead"><b>{l.preview}</b><span className="seg2"><button type="button" className={!paidFull ? 'on' : ''} onClick={() => setPaidFull(false)}>{l.part}</button><button type="button" className={paidFull ? 'on' : ''} onClick={() => setPaidFull(true)}>{l.full}</button></span></div>
      <div className="eframe a4"><div className="a4box" ref={box}><iframe title={l.preview} sandbox="" srcDoc={preview} style={{ transform: `scale(${scale})` }} /></div></div>
    </div>
  </form>;
}
