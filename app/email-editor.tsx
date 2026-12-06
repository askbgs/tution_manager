'use client';
import { useMemo, useState } from 'react';
import { renderEmail, SAMPLES, sampleBody, TEMPLATE_WORDS, unknownWords, type Brand } from '@/lib/email-render';
import { Icon } from './icons';
import { Submit } from './submit';

type L = Record<'name' | 'html' | 'start' | 'pick' | 'preview' | 'words' | 'use' | 'save' | 'saving' | 'phone' | 'desktop' | 'needBody' | 'unknown', string>;
/** HTML template editor with a live preview of how the email will look. */
export function EmailEditor({ action, id, name, html, brand, inUse, l }: { action: (f: FormData) => void; id?: number; name: string; html: string; brand: Brand; inUse: boolean; l: L }) {
  const [code, setCode] = useState(html), [w, setW] = useState(600), [err, setErr] = useState('');
  const preview = useMemo(() => renderEmail(code, brand, 'January fee reminder', sampleBody(brand.institute)), [code, brand]);
  const missingBody = !/\{\{\s*body\s*\}\}/.test(code);
  // Checked here first, so a typing mistake does not lose the work (the server checks again).
  const check = (e: React.FormEvent) => {
    const bad = unknownWords(code);
    const m = missingBody ? l.needBody : bad.length ? l.unknown.replace('{word}', `{{${bad[0]}}}`) : '';
    setErr(m); if (m) e.preventDefault();
  };
  return <form action={action} className="eeditor" onSubmit={check}>
    {id && <input type="hidden" name="id" value={id} />}
    <div className="ecol">
      <label className="field"><span>{l.name}</span><input name="name" required maxLength={60} defaultValue={name} placeholder="e.g. School letter" /></label>
      <label className="field"><span>{l.start}</span><select defaultValue="" onChange={(e) => { const s = SAMPLES.find((x) => x.key === e.target.value); if (s) setCode(s.html); e.target.value = ''; }}>
        <option value="">{l.pick}</option>{SAMPLES.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
      <label className="field grow"><span>{l.html}</span><textarea name="html" value={code} onChange={(e) => { setCode(e.target.value); setErr(''); }} spellCheck={false} className="code" rows={22} /></label>
      {err ? <p className="note err small eerr" role="alert">{err}</p> : missingBody && <p className="note warn small">{l.needBody}</p>}
      <p className="muted small">{l.words}: {TEMPLATE_WORDS.map((x) => <code key={x}>{`{{${x}}}`} </code>)}</p>
      <label className="check"><input type="checkbox" name="use" defaultChecked={inUse} />{l.use}</label>
      <div className="savebar inline"><Submit icon="check" label={l.save} busy={l.saving} /></div>
    </div>
    <div className="ecol">
      <div className="ehead"><b>{l.preview}</b><span className="seg2"><button type="button" className={w === 600 ? 'on' : ''} onClick={() => setW(600)}><Icon name="monitor" />{l.desktop}</button><button type="button" className={w === 375 ? 'on' : ''} onClick={() => setW(375)}><Icon name="mobile" />{l.phone}</button></span></div>
      <div className="eframe"><iframe title={l.preview} sandbox="" srcDoc={preview} style={{ width: w }} /></div>
    </div>
  </form>;
}
