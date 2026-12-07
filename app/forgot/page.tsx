import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { requestReset } from '../actions';
import { AuthShell } from '../auth-shell';
import { Submit } from '../submit';
import { Field, Notice, type SP } from '../ui';

/** Forgot password, step 1: the email to send a code to. */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT(), sp = await searchParams, email = typeof sp.email === 'string' ? sp.email : '';
  return <AuthShell title={t('Forgot your password?')} sub={t('Enter the email you sign in with. We will send you a 6-digit code to set a new password.')}><Notice sp={sp} />
    <form action={requestReset} className="aform">
      <Field label={t('Email')}><input name="email" type="email" autoComplete="email" placeholder="you@example.com" defaultValue={email} required autoFocus /></Field>
      <Submit label={t('Send code')} busy={t('Sending…')} /></form>
    <p className="switch"><Link href="/login">{t('Back to sign in')}</Link></p></AuthShell>;
}
