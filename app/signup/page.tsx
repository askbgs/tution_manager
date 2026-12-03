import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { DISTRICTS } from '@/lib/util';
import { signup } from '../actions';
import { Field, Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const { t } = await getT();
  return <main className="auth"><div className="auth-box"><span className="logo">T</span><h1>{t('Create account')}</h1><p className="sub">Tuition Class Manager</p><Notice sp={await searchParams} />
    <form action={signup} className="card">
      <Field label={t('Institute name')}><input name="institute" required maxLength={200} /></Field>
      <Field label={t('District')}><select name="district" defaultValue="Trincomalee">{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></Field>
      <Field label={t('Your name')}><input name="name" required maxLength={200} autoComplete="name" /></Field>
      <Field label={t('Email')}><input name="email" type="email" required autoComplete="email" /></Field>
      <Field label={t('Password')}><input name="password" type="password" minLength={8} required autoComplete="new-password" /></Field>
      <button>{t('Create account')}</button></form>
    <p className="center"><Link href="/login">{t('Sign in')}</Link></p></div></main>;
}
