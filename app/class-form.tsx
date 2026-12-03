import { saveClass } from './actions';
import { Field } from './ui';
export function ClassForm({ c, t }: { c?: any; t: (k: string) => string }) {
  return <form action={saveClass} className="card grid">
    {c && <input type="hidden" name="id" value={c.id} />}
    <Field label={t('Name')}><input name="name" required defaultValue={c?.name} /></Field>
    <Field label={t('Subject')}><input name="subject" defaultValue={c?.subject ?? ''} /></Field>
    <Field label={t('Schedule')}><input name="schedule" placeholder="Sat 8.00–10.00" defaultValue={c?.schedule ?? ''} /></Field>
    <Field label={t('Monthly fee (LKR)')}><input name="fee" required inputMode="decimal" defaultValue={c ? (c.fee_cents / 100).toString() : ''} /></Field>
    {c && <label className="check"><input type="checkbox" name="active" defaultChecked={c.active} />{t('Active')}</label>}
    <button>{c ? t('Save') : t('Add class')}</button>
  </form>;
}
