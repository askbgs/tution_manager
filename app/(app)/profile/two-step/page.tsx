import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { system } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { maskPhone } from '@/lib/activation';
import { open, otpauthUri, qrDataUrl } from '@/lib/mfa';
import { localPhone } from '@/lib/validate';
import { confirmSetup, hideRecoveryCodes, sendSmsSetupCode, startTotpSetup } from '../../../mfa-actions';
import { Icon } from '../../../icons';
import { Field, Notice, PageHead, type SP } from '../../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ allowEnded: true }), { t } = await getT(), sp = await searchParams;
  const [m] = await system((q) => q(`SELECT m.*, i.mobile AS inst_mobile FROM institute i LEFT JOIN user_mfa m ON m.user_id=$1 WHERE i.id=$2`, [u.id, u.institute_id]));
  const back = <Link href="/profile#two-step" className="backlink"><Icon name="back" />{t('My profile')}</Link>;

  // Just turned on (or new codes made): show the recovery codes once
  if (sp.done && m?.recovery_plain && +new Date(m.recovery_shown_until) > Date.now()) {
    const codes = open(m.recovery_plain).split(' ');
    return <div className="formpage">{back}<PageHead title={t('Save your recovery codes')} sub={t('If you lose your phone, each code lets you sign in once. Keep them somewhere safe, such as a notebook or a password manager.')} />
      <Notice sp={sp} />
      <section className="card"><ol className="rcodes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
        <p className="muted small">{t('These codes are shown only now.')}</p>
        <form action={hideRecoveryCodes} className="row"><button><Icon name="check" />{t("I've saved them")}</button></form></section></div>;
  }
  if (m?.method) redirect('/profile#two-step');

  if (sp.method === 'totp') {
    if (!m?.pending_secret || m.pending_method !== 'totp' || +new Date(m.pending_expires) < Date.now()) {
      return <div className="formpage">{back}<PageHead title={t('Set up an authenticator app')} sub={t('This set-up has expired.')} /><Notice sp={sp} />
        <form action={startTotpSetup}><button>{t('Start again')}</button></form></div>;
    }
    const secret = open(m.pending_secret), qr = await qrDataUrl(otpauthUri(secret, u.email));
    return <div className="formpage">{back}<PageHead title={t('Set up an authenticator app')} sub={t('Takes about a minute.')} />
      <Notice sp={sp} />
      <section className="card tssetup">
        <ol className="tssteps">
          <li><b>{t('Install an authenticator app')}</b><span className="muted">{t('Google Authenticator or Microsoft Authenticator, free on Play Store and App Store.')}</span></li>
          <li><b>{t('Scan this QR code with the app')}</b><span className="muted">{t('In the app, tap + and then "Scan a QR code".')}</span>
            <img src={qr} alt={t('QR code for your authenticator app')} width={220} height={220} className="tsqr" />
            <span className="muted small">{t("Can't scan? Enter this key instead:")}</span><code className="tskey">{secret.match(/.{1,4}/g)!.join(' ')}</code></li>
          <li><b>{t('Enter the 6-digit code the app shows')}</b>
            <form action={confirmSetup} className="row tsconfirm"><input name="code" className="otp" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="000000" aria-label={t('Code from the app')} />
              <button><Icon name="shield" />{t('Turn on')}</button></form></li>
        </ol></section></div>;
  }

  // SMS
  const sent = sp.sent && m?.pending_method === 'sms' && m.pending_phone;
  return <div className="formpage">{back}<PageHead title={t('Set up SMS codes')} sub={t('Each time you sign in, a 6-digit code is sent to your mobile.')} />
    <Notice sp={sp} />
    <section className="card tssetup">
      <form action={sendSmsSetupCode} className="sform">
        <Field label={t('Mobile number')} hint={t('A Sri Lankan mobile number')}><input name="phone" type="tel" required inputMode="tel" pattern="[0-9 +()-]{9,16}" autoComplete="tel"
          defaultValue={m?.pending_phone ? localPhone(m.pending_phone) : m?.inst_mobile && u.role === 'owner' ? localPhone(m.inst_mobile) : ''} placeholder="077 123 4567" /></Field>
        <div className="row"><button className={sent ? 'secondary' : ''}>{sent ? t('Send the code again') : t('Send code')}</button></div>
      </form>
      {sent && <form action={confirmSetup} className="row tsconfirm">
        <label className="field" style={{ flex: 1 }}><span>{t('Code sent to')} {maskPhone(m.pending_phone)}</span>
          <input name="code" className="otp" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="000000" /></label>
        <button><Icon name="shield" />{t('Turn on')}</button></form>}
    </section></div>;
}
