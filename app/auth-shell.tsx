import { getT } from '@/lib/i18n';
import { Icon } from './icons';
/** Split sign-in layout: animated product preview on the left, the form on the right. */
export async function AuthShell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const { t } = await getT();
  const slides = [['check', t('Mark attendance in seconds'), t('Tick students present on your phone. Parents of absent students get an alert.')],
    ['wallet', t('Collect fees, print receipts'), t('Monthly fees are created for you. Part payments and arrears are tracked to the cent.')],
    ['bell', t('Remind parents automatically'), t('WhatsApp, SMS or email reminders go out before and after the due date.')]];
  return <main className="auth2">
    <section className="showcase" aria-hidden="true">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />
      <div className="sc-brand"><span className="logo">T</span><b>Tuition Class Manager</b></div>
      <div className="stage">
        <div className="glass g-att">
          <div className="g-head"><span className="g-ico"><Icon name="check" /></span><div><b>A/L Physics</b><small>{t('Attendance')} · Today</small></div></div>
          {['Kavin', 'Nila', 'Arun', 'Mathu'].map((n, i) => <div key={n} className="g-row"><span className="g-av">{n[0]}</span>{n}<span className={`g-tog ${i === 2 ? 'off' : ''}`} style={{ animationDelay: `${0.6 + i * 0.45}s` }} /></div>)}
        </div>
        <div className="glass g-fee">
          <small>{t('Collected this month')}</small><b className="g-amt">LKR 184,500</b>
          <div className="g-bar"><span /></div>
          <div className="g-chart">{[38, 52, 46, 70, 62, 88].map((h, i) => <span key={i} style={{ height: `${h}%`, animationDelay: `${0.3 + i * 0.12}s` }} />)}</div>
        </div>
        <div className="glass g-msg">
          <div className="g-bubble">Reminder: Kavin&apos;s Physics fee of LKR 2,500 is due on 10 Dec.<span className="g-ticks">✓✓</span></div>
          <div className="g-typing"><i /><i /><i /></div>
        </div>
      </div>
      <div className="slides">{slides.map(([icon, h, p], i) => <div key={i} className="slide" style={{ animationDelay: `${i * 4}s` }}><span className="g-ico"><Icon name={icon} /></span><div><b>{h}</b><p>{p}</p></div></div>)}</div>
      <div className="dots">{slides.map((_, i) => <i key={i} style={{ animationDelay: `${i * 4}s` }} />)}</div>
    </section>
    <section className="formside">
      <div className="auth-box">
        <span className="logo mobile-logo">T</span>
        <h1>{title}</h1><p className="sub">{sub}</p>
        {children}
      </div>
    </section>
  </main>;
}
