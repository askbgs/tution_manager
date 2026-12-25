import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { system } from '@/lib/db';
import { adminLogout } from '../actions';
import { AdminNav } from '../nav';
import { Icon } from '../../icons';
export const metadata = { title: 'Admin · Tuition Class Manager', robots: { index: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const a = await requireAdmin();
  const [c] = await system((q) => q(`SELECT (SELECT count(*)::int FROM institute WHERE requested_plan IS NOT NULL) AS req,
    (SELECT count(*)::int FROM message WHERE status='failed' AND updated_at > now() - interval '7 days') AS failed,
    (SELECT count(*)::int FROM plan_request WHERE status IN ('requested','slip_received')) + (SELECT count(*)::int FROM payment_slip WHERE request_id IS NULL) AS pay`));
  return <div className="admin">
    <header className="abar">
      <Link href="/admin" className="abrand"><span className="logo alogo">A</span><span><b>Admin</b><small>Tuition Class Manager</small></span></Link>
      <AdminNav links={[['/admin', 'Dashboard', 'home'], ['/admin/clients', 'Clients', 'building'], ['/admin/payments', 'Payments', 'card', c.pay], ['/admin/promos', 'Promo codes', 'key'], ['/admin/automation', 'Automation', 'send', c.failed], ['/admin/settings', 'Settings', 'gear']]} />
      <div className="aright"><span className="aname">{a.name}</span><form action={adminLogout}><button className="iconbtn" title="Sign out" aria-label="Sign out"><Icon name="out" /></button></form></div>
    </header>
    <main className="content">{children}</main>
  </div>;
}
