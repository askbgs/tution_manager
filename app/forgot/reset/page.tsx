import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { requestReset, resetPassword } from '../../actions';
import { AuthShell } from '../../auth-shell';
import { PasswordInput } from '../../password-input';
import { Submit } from '../../submit';
import { Field, Notice, type SP } from '../../ui';

/** Forgot password, step 2: the code from the email or SMS, and the new password. */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT(), sp = await searchParams, email = typeof sp.email === 'string' ? sp.email : '';
  if (!email) redirect('/forgot');
  const E = { show: t('Show password'), hide: t('Hide password') };
  return <AuthShell title={t('Set a new password')} sub={`${t('Enter the code we sent for')} ${email}`}><Notice sp={sp} />
    <form action={resetPassword} className="aform"><input type="hidden" name="email" value={email} />
      <Field label={t('6-digit code')}><input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="123456" required autoFocus /></Field>
      <Field label={t('New password')} hint={t('At least 8 characters')}><PasswordInput name="password" autoComplete="new-password" minLength={8} required {...E} /></Field>
      <Field label={t('New password again')}><PasswordInput name="password2" autoComplete="new-password" minLength={8} required {...E} /></Field>
      <Submit label={t('Save new password')} busy={t('Saving…')} /></form>
    <form action={requestReset} className="resend"><input type="hidden" name="email" value={email} /><input type="hidden" name="from" value="reset" />
      <p className="muted small">{t('No code?')} <button className="linkbtn">{t('Send a new code')}</button></p></form>
    <p className="muted small">{t('Other devices signed in to this account will be signed out.')}</p>
    <p className="switch"><Link href="/login">{t('Back to sign in')}</Link></p></AuthShell>;
}
