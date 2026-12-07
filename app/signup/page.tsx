import Link from 'next/link';
import { PasswordInput } from '../password-input';
import { Submit } from '../submit';
import { getT } from '@/lib/i18n';
import { DISTRICTS } from '@/lib/util';
import { getSettings } from '@/lib/settings';
import { cookies } from 'next/headers';
import { signup } from '../actions';
import { AuthShell } from '../auth-shell';
import { Field, Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT(), cfg = await getSettings(), days = Math.min(60, Math.max(1, Number(cfg.trial_days) || 14));
  // What was typed before an error (kept for 5 minutes, never the password)
  let d: Record<string, string> = {};
  try { d = JSON.parse((await cookies()).get('signup_draft')?.value ?? '{}'); } catch {}
  return <AuthShell title={t('Create account')} sub={cfg.signup_mode === 'closed' ? t('New sign-ups are closed at the moment.') : `${t('Start your free trial')} (${days} ${t('days')}). ${t('No payment needed.')}`}><Notice sp={await searchParams} />
    {cfg.signup_mode === 'closed' ? <p className="note err">{t('New sign-ups are closed at the moment.')}{cfg.support_contact ? ` ${t('Contact')}: ${cfg.support_contact}` : ''}</p> :
    <form action={signup} className="aform">
      {cfg.signup_mode === 'invite' && <Field label={t('Invite code')}><input name="invite" required autoComplete="off" /></Field>}
      <Field label={t('Institute name')} hint={t('As parents know it, e.g. Trinco Science Academy')}><input name="institute" required minLength={3} maxLength={80} defaultValue={d.institute ?? ''} autoComplete="organization" /></Field>
      <div className="two">
        <Field label={t('District')}><select name="district" defaultValue={d.district || 'Trincomalee'}>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label={t('Your name')}><input name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={d.name ?? ''} /></Field>
      </div>
      <div className="two">
        <Field label={t('Email')}><input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" defaultValue={d.email ?? ''} /></Field>
        <Field label={t('Mobile number')}><input name="mobile" type="tel" required inputMode="tel" autoComplete="tel" placeholder="077 123 4567" pattern="[0-9 +()-]{9,16}" title={t('A Sri Lankan mobile number, e.g. 077 123 4567')} defaultValue={d.mobile ?? ''} /></Field>
      </div>
      <p className="hint small">{t('We will send an activation code to this email and mobile number.')}</p>
      <Field label={t('Password')}><PasswordInput name="password" minLength={8} required autoComplete="new-password" placeholder="8+ characters" show={t('Show password')} hide={t('Hide password')} /></Field>
      <Submit label={t('Create account')} busy={t('Creating your account…')} /></form>}
    <p className="switch">{t('Already have an account?')} <Link href="/login">{t('Sign in')}</Link></p></AuthShell>;
}
