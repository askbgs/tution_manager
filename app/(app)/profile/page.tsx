import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { changePassword, updateProfile } from '../../actions';
import { Icon } from '../../icons';
import { Field, Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ allowEnded: true }), { t } = await getT();
  const initials = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return <div className="formpage"><PageHead title={t('My profile')} sub={t('Your name, sign-in details and password')} />
    <Notice sp={await searchParams} />
    <section className="card hero"><div className="hero-main"><span className="avatar xl">{initials}</span>
      <div className="hero-txt"><h1>{u.name}</h1><p className="muted">{u.email}</p><div className="row"><span className="badge info">{u.role === 'owner' ? t('Owner') : t('Staff')}</span><span className="badge">{u.institute}</span></div></div></div></section>
    <form action={updateProfile} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="user" /></span><span><b>{t('Details')}</b><small>{t('Shown in the menu and to your team')}</small></span></legend>
      <div className="fgrid"><Field label={t('Name')}><input name="name" required maxLength={200} defaultValue={u.name} autoComplete="name" /></Field>
        <Field label={t('Email')} hint={t('Ask the owner to change your sign-in email')}><input value={u.email} disabled /></Field></div>
      <div className="savebar inline"><button>{t('Save changes')}</button></div></fieldset></form>
    <form action={changePassword} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="key" /></span><span><b>{t('Change password')}</b><small>{t('At least 8 characters')}</small></span></legend>
      <div className="fgrid"><Field label={t('Current password')}><input name="current" type="password" required autoComplete="current-password" /></Field>
        <Field label={t('New password')}><input name="password" type="password" minLength={8} required autoComplete="new-password" /></Field>
        <Field label={t('Confirm new password')}><input name="confirm" type="password" minLength={8} required autoComplete="new-password" /></Field></div>
      <div className="savebar inline"><button>{t('Change password')}</button></div></fieldset></form></div>;
}
