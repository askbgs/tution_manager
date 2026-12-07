import { redirect } from 'next/navigation';
import { PasswordInput } from '../../password-input';
import { Submit } from '../../submit';
import { currentAdmin } from '@/lib/admin-auth';
import { adminLogin } from '../actions';
import { Field, Notice, type SP } from '../../ui';
export const metadata = { title: 'Admin · Tuition Class Manager', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: SP }) {
  if (await currentAdmin()) redirect('/admin');
  return <main className="admin alogin"><div className="auth-box"><span className="logo alogo">A</span><h1>Platform admin</h1><p className="sub">Tuition Class Manager</p>
    <Notice sp={await searchParams} />
    <form action={adminLogin} className="card aform">
      <Field label="Email"><input name="email" type="email" autoComplete="username" required /></Field>
      <Field label="Password"><PasswordInput name="password" autoComplete="current-password" required show="Show password" hide="Hide password" /></Field>
      <Submit label="Sign in" busy="Signing in…" /></form></div></main>;
}
