import Link from 'next/link';
import { Submit } from '../submit';
import { getT } from '@/lib/i18n';
import { login } from '../actions';
import { AuthShell } from '../auth-shell';
import { Field, Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT();
  return <AuthShell title={t('Welcome back')} sub={t('Sign in to manage your classes')}><Notice sp={await searchParams} />
    <form action={login} className="aform">
      <Field label={t('Email')}><input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></Field>
      <Field label={t('Password')}><input name="password" type="password" autoComplete="current-password" placeholder="••••••••" required /></Field>
      <Submit label={t('Sign in')} busy={t('Signing in…')} /></form>
    <p className="switch">{t('New here?')} <Link href="/signup">{t('Create account')}</Link></p></AuthShell>;
}
