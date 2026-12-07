import Link from 'next/link';
import { PasswordInput } from '../../password-input';
import { system } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { unlockUserFor } from '@/lib/login-guard';
import { unlockAccount } from '../../actions';
import { AuthShell } from '../../auth-shell';
import { Submit } from '../../submit';
import { Field, Notice, type SP } from '../../ui';

/** Opened from the "account locked" email: set a new password to unlock the account. */
export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: SP }) {
  const { t } = await getT(), token = (await params).token, u = await system((q) => unlockUserFor(q, token));
  if (!u) return <AuthShell title={t('Link expired')} sub={t('This unlock link has expired or was already used.')}>
    <p className="muted">{t('The lock ends by itself after an hour. You can also ask the institute owner to help.')}</p>
    <p className="switch"><Link href="/login">{t('Back to sign in')}</Link></p></AuthShell>;
  return <AuthShell title={t('Unlock your account')} sub={`${t('Set a new password for')} ${u.email}`}><Notice sp={await searchParams} />
    <form action={unlockAccount} className="aform"><input type="hidden" name="token" value={token} />
      <Field label={t('New password')} hint={t('At least 8 characters')}><PasswordInput name="password" autoComplete="new-password" minLength={8} required show={t('Show password')} hide={t('Hide password')} /></Field>
      <Field label={t('New password again')}><PasswordInput name="password2" autoComplete="new-password" minLength={8} required show={t('Show password')} hide={t('Hide password')} /></Field>
      <Submit label={t('Unlock and save password')} busy={t('Saving…')} /></form>
    <p className="muted small">{t('Other devices signed in to this account will be signed out.')}</p></AuthShell>;
}
