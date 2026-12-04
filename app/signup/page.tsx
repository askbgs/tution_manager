import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { DISTRICTS } from '@/lib/util';
import { getSettings } from '@/lib/settings';
import { signup } from '../actions';
import { AuthShell } from '../auth-shell';
import { Field, Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT(), cfg = await getSettings(), days = Math.min(60, Math.max(1, Number(cfg.trial_days) || 14));
  return <AuthShell title={t('Create account')} sub={cfg.signup_mode === 'closed' ? t('New sign-ups are closed at the moment.') : `${t('Start your free trial')} (${days} ${t('days')}). ${t('No payment needed.')}`}><Notice sp={await searchParams} />
    {cfg.signup_mode === 'closed' ? <p className="note err">{t('New sign-ups are closed at the moment.')}{cfg.support_contact ? ` ${t('Contact')}: ${cfg.support_contact}` : ''}</p> :
    <form action={signup} className="aform">
      {cfg.signup_mode === 'invite' && <Field label={t('Invite code')}><input name="invite" required autoComplete="off" /></Field>}
      <Field label={t('Institute name')}><input name="institute" required maxLength={200} /></Field>
      <div className="two">
        <Field label={t('District')}><select name="district" defaultValue="Trincomalee">{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label={t('Your name')}><input name="name" required maxLength={200} autoComplete="name" /></Field>
      </div>
      <Field label={t('Email')}><input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></Field>
      <Field label={t('Password')}><input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="8+ characters" /></Field>
      <button>{t('Create account')}</button></form>}
    <p className="switch">{t('Already have an account?')} <Link href="/login">{t('Sign in')}</Link></p></AuthShell>;
}
