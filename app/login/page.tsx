import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { login } from '../actions';
import { Field, Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT();
  return <main className="auth"><div className="auth-box"><span className="logo">T</span><h1>Tuition Class Manager</h1><p className="sub">{t('Sign in')}</p><Notice sp={await searchParams} />
    <form action={login} className="card">
      <Field label={t('Email')}><input name="email" type="email" autoComplete="email" required /></Field>
      <Field label={t('Password')}><input name="password" type="password" autoComplete="current-password" required /></Field>
      <button>{t('Sign in')}</button></form>
    <p className="center"><Link href="/signup">{t('Create account')}</Link></p></div></main>;
}
