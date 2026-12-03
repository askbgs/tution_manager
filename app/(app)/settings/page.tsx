import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { addStaff, saveSettings, toggleStaff } from '../../actions';
import { Field, Notice, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT();
  if (u.role !== 'owner') redirect('/');
  const d = await tenant(u.institute_id, async (q) => ({ i: (await q('SELECT * FROM institute'))[0], staff: await q('SELECT id,name,email,role,active FROM app_user ORDER BY id') }));
  return <><h1>{t('Settings')}</h1><Notice sp={await searchParams} />
    <form action={saveSettings} className="card grid"><Field label={t('Institute name')}><input name="name" defaultValue={d.i.name} required /></Field>
      <Field label="Phone"><input name="phone" defaultValue={d.i.phone ?? ''} /></Field>
      <Field label={t('Fee due day of month')}><input type="number" name="due_day" min={1} max={28} defaultValue={d.i.due_day} /></Field>
      <Field label={t('Remind days before due')}><input type="number" name="remind_before" min={0} max={20} defaultValue={d.i.remind_before} /></Field><button>{t('Save')}</button></form>
    <Table empty="" head={[t('Name'), t('Email'), '', t('Active')]} rows={d.staff.map((s) => [s.name, s.email, s.role,
      s.role === 'staff' ? <form key="f" action={toggleStaff}><input type="hidden" name="id" value={s.id} /><button className="link">{s.active ? '✓' : '—'}</button></form> : '✓'])} />
    <h2>{t('Add staff')}</h2><form action={addStaff} className="card grid"><Field label={t('Name')}><input name="name" required /></Field><Field label={t('Email')}><input name="email" type="email" required /></Field>
      <Field label={t('Password')}><input name="password" type="password" minLength={8} required /></Field><button>{t('Add staff')}</button></form></>;
}
