import Link from 'next/link';
import { PasswordInput } from '../../password-input';
import { requireUser } from '@/lib/auth';
import { system } from '@/lib/db';
import { maskPhone } from '@/lib/activation';
import { disableMfa, regenerateRecoveryCodes, startTotpSetup } from '../../mfa-actions';
import { getT } from '@/lib/i18n';
import { changePassword, updateProfile } from '../../actions';
import { Icon } from '../../icons';
import { Field, Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ allowEnded: true }), { t } = await getT();
  const initials = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const [m] = await system((q) => q(`SELECT m.method, m.phone, m.enabled_at, (SELECT count(*)::int FROM mfa_recovery r WHERE r.user_id=m.user_id AND r.used_at IS NULL) AS left
    FROM user_mfa m WHERE m.user_id=$1 AND m.method IS NOT NULL`, [u.id]));
  return <div className="formpage"><PageHead title={t('My profile')} sub={t('Your name, sign-in details and password')} />
    <Notice sp={await searchParams} />
    <section className="card hero"><div className="hero-main"><span className="avatar xl">{initials}</span>
      <div className="hero-txt"><h1>{u.name}</h1><p className="muted">{u.email}</p><div className="row"><span className="badge info">{u.role === 'owner' ? t('Owner') : t('Staff')}</span><span className="badge">{u.institute}</span></div></div></div></section>
    <form action={updateProfile} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="user" /></span><span><b>{t('Details')}</b><small>{t('Shown in the menu and to your team')}</small></span></legend>
      <div className="fgrid"><Field label={t('Name')}><input name="name" required maxLength={200} defaultValue={u.name} autoComplete="name" /></Field>
        <Field label={t('Email')} hint={t('Ask the owner to change your sign-in email')}><input value={u.email} disabled /></Field></div>
      <div className="savebar inline"><button>{t('Save changes')}</button></div></fieldset></form>
    <form action={changePassword} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="key" /></span><span><b>{t('Change password')}</b><small>{t('At least 8 characters')}</small></span></legend>
      <div className="fgrid"><Field label={t('Current password')}><PasswordInput name="current" required autoComplete="current-password" show={t('Show password')} hide={t('Hide password')} /></Field>
        <Field label={t('New password')}><PasswordInput name="password" minLength={8} required autoComplete="new-password" show={t('Show password')} hide={t('Hide password')} /></Field>
        <Field label={t('Confirm new password')}><PasswordInput name="confirm" minLength={8} required autoComplete="new-password" show={t('Show password')} hide={t('Hide password')} /></Field></div>
      <div className="savebar inline"><button>{t('Change password')}</button></div></fieldset></form>
    <section className="card twostep" id="two-step"><div className="card-head"><span className="lico"><Icon name="shield" /></span><div><h2>{t('Two-step sign-in')}</h2>
      <small className="muted">{t('After your password, you also enter a code from your phone. Someone who learns your password still cannot sign in.')}</small></div>
      <span className={`badge ${m ? 'good' : ''}`}>{m ? t('On') : t('Off')}</span></div>
      {m ? <>
        <p className="tsline"><Icon name={m.method === 'sms' ? 'phone' : 'key'} />{m.method === 'sms' ? `${t('Codes by SMS to')} ${maskPhone(m.phone)}` : t('Codes from your authenticator app')}
          <span className="muted small">· {m.left} {t('recovery codes left')}</span></p>
        <div className="tsgrid">
          <form action={regenerateRecoveryCodes} className="tsform"><b>{t('New recovery codes')}</b><small className="muted">{t('Makes 8 new codes; the old ones stop working.')}</small>
            <input name="password" type="password" required placeholder={t('Your password')} autoComplete="current-password" aria-label={t('Your password')} /><button className="secondary">{t('Make new codes')}</button></form>
          <form action={disableMfa} className="tsform"><b>{t('Turn off two-step sign-in')}</b><small className="muted">{t('To switch method, turn it off and set it up again.')}</small>
            <input name="password" type="password" required placeholder={t('Your password')} autoComplete="current-password" aria-label={t('Your password')} /><button className="secondary danger-text">{t('Turn off')}</button></form>
        </div></> :
      <div className="tschoices">
        <form action={startTotpSetup}><button className="tschoice"><span className="tsico"><Icon name="key" /></span><span><b>{t('Authenticator app')}</b><small>{t('Google Authenticator, Microsoft Authenticator and others. Works without signal. Recommended.')}</small></span></button></form>
        <Link href="/profile/two-step?method=sms" className="tschoice"><span className="tsico"><Icon name="phone" /></span><span><b>{t('SMS code')}</b><small>{t('A code is sent to your mobile each time you sign in.')}</small></span></Link>
      </div>}
    </section></div>;
}
