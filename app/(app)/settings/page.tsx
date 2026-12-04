import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { addStaff, saveSettings, toggleStaff } from '../../actions';
import { Icon } from '../../icons';
import { Avatar } from '../../student-ui';
import { LogoInput } from '../../logo-input';
import { logoSrc } from '@/lib/logo';
import { Field, Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT();
  if (u.role !== 'owner') redirect('/');
  const d = await tenant(u.institute_id, async (q) => ({ i: (await q('SELECT * FROM institute'))[0], staff: await q('SELECT id,name,email,role,active FROM app_user ORDER BY role DESC, id') }));
  return <div className="formpage wide"><PageHead title={t('Settings')} sub={t('Institute details, fee rules and your team')} />
    <Notice sp={await searchParams} />
    <form action={saveSettings} className="sform">
      <fieldset className="card"><legend><span className="lico"><Icon name="building" /></span><span><b>{t('Institute')}</b><small>{t('Shown on receipts and messages')}</small></span></legend>
        <div className="field"><span>{t('Logo')}</span><LogoInput current={logoSrc(d.i)} initial={d.i.name.trim().charAt(0).toUpperCase()}
          l={{ choose: t('Upload logo'), change: t('Change logo'), remove: t('Remove logo'), hint: t('PNG, JPG or WebP, up to 300 KB. A square logo looks best.'), tooBig: t('The logo must be 300 KB or smaller. Try a smaller PNG or JPG.') }} /></div>
        <div className="fgrid"><Field label={t('Institute name')}><input name="name" defaultValue={d.i.name} required /></Field>
          <Field label={t('Tagline')} hint={t('A short line under your name, e.g. Excellence in Science since 2010')}><input name="tagline" maxLength={120} defaultValue={d.i.tagline ?? ''} placeholder={t('e.g. Excellence in Science since 2010')} /></Field>
          <Field label={t('Contact number')}><input name="phone" type="tel" defaultValue={d.i.phone ?? ''} placeholder="026 222 1234" /></Field>
          <Field label={t('District')}><input value={d.i.district} disabled /></Field></div>
        <Field label={t('Address')}><textarea name="address" rows={2} maxLength={250} defaultValue={d.i.address ?? ''} placeholder="No. 12, Main Street, Trincomalee" /></Field></fieldset>
      <fieldset className="card"><legend><span className="lico"><Icon name="bell" /></span><span><b>{t('Fees and reminders')}</b><small>{t('When monthly fees fall due and when parents are reminded')}</small></span></legend>
        <div className="fgrid"><Field label={t('Fee due day of month')} hint={t('1 to 28')}><input type="number" name="due_day" min={1} max={28} defaultValue={d.i.due_day} /></Field>
          <Field label={t('Remind days before due')} hint={t('0 to 20. Overdue reminders follow on the day after and a week after.')}><input type="number" name="remind_before" min={0} max={20} defaultValue={d.i.remind_before} /></Field></div></fieldset>
      <div className="savebar"><button>{t('Save')}</button></div>
    </form>
    <section className="card"><div className="card-head"><h2>{t('Team')}</h2><span className="muted small">{d.staff.length} {t('people')}</span></div>
      <ul className="roster">{d.staff.map((s) => <li key={s.id} className={s.active ? '' : 'dim'}>
        <span className="who"><Avatar name={s.name} size={38} /><span><b>{s.name}</b><small>{s.email}</small></span></span>
        <span className="rmeta"><span className={`badge ${s.role === 'owner' ? 'info' : ''}`}>{t(s.role === 'owner' ? 'Owner' : 'Staff')}</span>{!s.active && <span className="badge bad">{t('Disabled')}</span>}</span>
        {s.role === 'staff' ? <form action={toggleStaff}><input type="hidden" name="id" value={s.id} /><button className="secondary sm">{s.active ? t('Disable') : t('Enable')}</button></form> : <span />}
      </li>)}</ul></section>
    <form action={addStaff} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="userplus" /></span><span><b>{t('Add staff')}</b><small>{t('Staff can do everything except change settings and void receipts')}</small></span></legend>
      <div className="fgrid"><Field label={t('Name')}><input name="name" required /></Field><Field label={t('Email')}><input name="email" type="email" required /></Field>
        <Field label={t('Password')}><input name="password" type="password" minLength={8} required /></Field></div>
      <div className="savebar inline"><button><Icon name="plus" />{t('Add staff')}</button></div></fieldset></form></div>;
}
