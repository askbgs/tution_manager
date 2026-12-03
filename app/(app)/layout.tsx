import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { setLang } from '../actions';
import { logout } from '../actions';
import { Icon } from '../icons';
import { Nav } from '../nav';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await requireUser(), { t, lang } = await getT();
  const links = [['/', 'Dashboard', 'home'], ['/students', 'Students', 'users'], ['/classes', 'Classes', 'book'], ['/attendance', 'Attendance', 'check'], ['/fees', 'Fees', 'wallet'], ['/reminders', 'Reminders', 'bell'], ['/reports', 'Reports', 'chart'], ...(u.role === 'owner' ? [['/settings', 'Settings', 'gear']] : [])];
  return <div className="shell">
    <aside className="side">
      <header className="top">
        <div className="brand"><span className="logo">{u.institute.trim().charAt(0).toUpperCase()}</span><div><b>{u.institute}</b><small>{u.name}</small></div></div>
        <div className="top-actions"><form action={setLang} className="lang inline"><button name="lang" value={lang === 'ta' ? 'en' : 'ta'} className="ghost">{lang === 'ta' ? 'English' : 'தமிழ்'}</button></form><form action={logout}><button className="ghost" title={t('Sign out')}><Icon name="out" /><span>{t('Sign out')}</span></button></form></div>
      </header>
      <Nav links={links.map(([href, l, icon]) => ({ href, label: t(l), icon }))} />
    </aside>
    <main className="content">{children}</main>
  </div>;
}
