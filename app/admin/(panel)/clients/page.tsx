import Link from 'next/link';
import { system } from '@/lib/db';
import { PLANS } from '@/lib/plans';
import { Icon } from '../../../icons';
import { Empty, Notice, Seg, type SP } from '../../../ui';
import { clientState, day, when } from '../../fmt';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams, q = (sp.q ?? '').slice(0, 100), f = ['trial', 'paid', 'ended', 'requested', 'paused', 'pending'].includes(sp.f ?? '') ? sp.f! : 'all';
  const rows = await system((db) => db(`SELECT i.*, u.email, u.name AS owner, (SELECT max(last_login_at) FROM app_user x WHERE x.institute_id=i.id) AS last_login,
      (SELECT count(*)::int FROM student s WHERE s.institute_id=i.id AND s.active) AS students
    FROM institute i LEFT JOIN app_user u ON u.institute_id=i.id AND u.role='owner'
    WHERE $1='' OR strpos(lower(i.name||' '||COALESCE(u.email,'')||' '||i.district), lower($1))>0 ORDER BY i.created_at DESC`, [q]));
  const all = rows.map((i) => ({ i, ...clientState(i) }));
  const pick = (k: string) => all.filter((x) => k === 'all' || (k === 'trial' && x.s.trial && x.s.active) || (k === 'paid' && !x.s.trial && x.s.active) || (k === 'ended' && !x.s.active && !x.s.suspended) || (k === 'requested' && x.s.requested) || (k === 'paused' && x.s.suspended) || (k === 'pending' && !x.i.activated_at));
  const href = (k: string) => `/admin/clients?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const shown = pick(f);
  return <><div className="phead"><div><h1>Clients</h1><p className="sub">{all.length} institutes</p></div></div><Notice sp={sp} />
    <div className="toolbar">
      <form className="searchbox"><input type="hidden" name="f" value={f} /><Icon name="search" /><input name="q" defaultValue={q} placeholder="Search name, email or district" aria-label="Search" /><button className="secondary">Search</button></form>
      <Seg on={f} items={(['all', 'trial', 'paid', 'requested', 'pending', 'ended', 'paused'] as const).map((k) => [k, k === 'pending' ? 'Not activated' : k[0].toUpperCase() + k.slice(1), pick(k).length, href(k)] as [string, string, number, string])} />
    </div>
    {shown.length === 0 ? <Empty icon="building" title="No clients here" /> :
    <div className="plist aclients">
      <div className="plist-head"><span>Client</span><span>Plan</span><span>Students</span><span>Last login</span><span /></div>
      {shown.map(({ i, s, label, tone }) => <Link key={i.id} href={`/admin/clients/${i.id}`} className="prow">
        <span className="pcell who"><span className="ctile sm" style={{ background: '#6366f1' }}><Icon name="building" /></span><span><b>{i.name}</b><small>{i.email} · {i.district}</small></span></span>
        <span className="pcell chips"><span className={`badge ${tone}`}>{label}</span>{s.requested && <span className="badge warn">Wants {PLANS[s.requested].name}</span>}{!i.activated_at && <span className="badge bad">Not activated</span>}</span>
        <span className="pcell stu"><Icon name="users" />{i.students} / {s.plan.students}</span>
        <span className="pcell seen"><small className="muted">{i.last_login ? when(i.last_login) : `Joined ${day(i.created_at)}`}</small></span>
        <span className="pcell go"><Icon name="chevron" /></span></Link>)}
    </div>}</>;
}
