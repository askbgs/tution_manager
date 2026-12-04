import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { today } from '@/lib/util';
import { logout, setLang } from '../actions';
import { Icon } from '../icons';
import { Crumb, SideNav, TabBar, type L } from '../nav';
import { UserMenu } from '../user-menu';
import { loadStatus } from '@/lib/plans';
import { getSettings } from '@/lib/settings';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await requireUser({ allowEnded: true }), { t, lang } = await getT();
  const [[{ failed }], plan] = await tenant(u.institute_id, async (q) => [await q("SELECT count(*)::int AS failed FROM message WHERE status='failed'"), await loadStatus(q, u.institute_id)] as const);
  const owner = u.role === 'owner', cfg = await getSettings();
  const l = (href: string, label: string, icon: string, badge?: number): L => ({ href, label: t(label), icon, badge });
  const groups = [
    { title: t('Overview'), links: [l('/', 'Dashboard', 'home'), l('/reports', 'Reports', 'chart')] },
    { title: t('Classroom'), links: [l('/students', 'Students', 'users'), l('/classes', 'Classes', 'book'), l('/attendance', 'Attendance', 'check')] },
    { title: t('Money'), links: [l('/fees', 'Fees', 'wallet'), l('/reminders', 'Reminders', 'bell', failed)] },
    ...(owner ? [{ title: t('Admin'), links: [l('/settings', 'Settings', 'gear'), l('/billing', 'Plan & billing', 'card')] }] : []),
  ];
  const all = groups.flatMap((g) => g.links), initials = u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const date = new Date(today() + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const Lang = ({ cls }: { cls: string }) => <form action={setLang} className={`lang inline ${cls}`}><button name="lang" value={lang === 'ta' ? 'en' : 'ta'} className="pill" title="Language"><Icon name="globe" /><span>{lang === 'ta' ? 'EN' : 'தமிழ்'}</span></button></form>;
  return <div className="shell">
    <aside className="side">
      <div className="sbrand"><span className="logo">{u.institute.trim().charAt(0).toUpperCase()}</span><div><b>{u.institute}</b><small>Tuition Class Manager</small></div></div>
      <SideNav groups={groups} />
      <div className="suser"><Link href="/profile" className="suser-link" title={t('My profile')}><span className="avatar">{initials}</span><div><b>{u.name}</b><small>{u.role === 'owner' ? t('Owner') : t('Staff')}</small></div></Link>
        <form action={logout}><button className="iconbtn" title={t('Sign out')} aria-label={t('Sign out')}><Icon name="out" /></button></form></div>
    </aside>
    <div className="mainwrap">
      <header className="bar">
        <Link href="/" className="bar-logo logo" aria-label={t('Dashboard')}>{u.institute.trim().charAt(0).toUpperCase()}</Link>
        <Crumb links={all} home={u.institute} />
        <div className="bar-right">
          <span className="pill date"><Icon name="calendar" />{date}</span>
          <Lang cls="" />
          <Link href="/reminders" className="iconbtn bell" aria-label={t('Reminders')}><Icon name="bell" />{failed > 0 && <i className="dot" />}</Link>
          <UserMenu name={u.name} email={u.email} initials={initials} role={u.role === 'owner' ? t('Owner') : t('Staff')} logout={logout} setLang={setLang}
            lang={lang} items={[['/profile', 'user', t('My profile')], ...(owner ? [['/settings', 'gear', t('Settings')], ['/billing', 'card', t('Plan & billing')]] : []), ['/reminders', 'bell', t('Reminders')]] as [string, string, string][]}
            l={{ account: t('Account'), language: lang === 'ta' ? 'English' : 'தமிழ்', signOut: t('Sign out') }} />
        </div>
      </header>
      {cfg.announcement && <div className="planbar announce"><Icon name="bell" /><span>{cfg.announcement}</span></div>}
      {plan.active && (plan.trial || plan.daysLeft <= 5) && <div className={`planbar ${plan.daysLeft <= 3 ? 'warn' : ''}`}>
        <Icon name={plan.trial ? 'clock' : 'alert'} /><span>{plan.trial ? t('Free trial') : `${plan.plan.name} ${t('plan')}`}: <b>{plan.daysLeft === 0 ? t('ends today') : `${plan.daysLeft} ${plan.daysLeft === 1 ? t('day left') : t('days left')}`}</b></span>
        {owner ? <Link href="/billing" className="btn sm">{plan.trial ? t('Choose a plan') : t('Renew')}</Link> : null}</div>}
      <main className="content">{children}</main>
    </div>
    <TabBar main={[all[0], all.find((x) => x.href === '/students')!, all.find((x) => x.href === '/attendance')!, all.find((x) => x.href === '/fees')!]} all={all} more={t('More')} />
  </div>;
}
