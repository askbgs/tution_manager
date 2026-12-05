import { FINANCE_PERMS } from '@/lib/plans';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { PERMS, TEMPLATES } from '@/lib/permissions';
import { addStaff, assignRole, deleteRole, saveRole, toggleStaff } from '../../actions';
import { Avatar } from '../../student-ui';
import { Icon } from '../../icons';
import { Field, Notice, PageHead, type SP } from '../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'team' }), { t } = await getT(), sp = await searchParams;
  const owner = u.role === 'owner';
  const d = await tenant(u.institute_id, async (q) => {
    // First visit: start with ready-made roles the owner can change
    if (!(await q('SELECT 1 FROM staff_role LIMIT 1')).length)
      for (const r of TEMPLATES) await q('INSERT INTO staff_role (institute_id, name, permissions) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [u.institute_id, r.name, r.perms]);
    return {
      roles: await q('SELECT r.*, (SELECT count(*)::int FROM app_user a WHERE a.role_id=r.id) AS n FROM staff_role r ORDER BY r.id'),
      people: await q("SELECT id, name, email, role, role_id, active FROM app_user ORDER BY role DESC, active DESC, name"),
    };
  });
  const editing = sp.role === 'new' ? { id: 0, name: '', permissions: [] as string[] } : d.roles.find((r) => String(r.id) === sp.role);
  const groups = [...new Set(PERMS.map((p) => p.group))];
  const label = (k: string) => t(PERMS.find((p) => p.key === k)?.label ?? k);
  const locked = (r: { permissions: string[] }) => !owner && r.permissions.includes('team');
  return <div className="formpage wide"><PageHead title={t('Team & roles')} sub={t('Give each staff member a role. The menus and actions they see follow the role.')} />
    <Notice sp={sp} />

    <section className="card"><div className="card-head"><h2>{t('Team')}</h2><span className="muted small">{d.people.length} {t('people')}</span></div>
      <ul className="roster team">{d.people.map((p) => {
        const mine = p.id === u.id, theirRole = d.roles.find((r) => r.id === p.role_id);
        const fixed = p.role === 'owner' || mine || (theirRole && locked(theirRole));
        return <li key={p.id} className={p.active ? '' : 'dim'}>
          <span className="who"><Avatar name={p.name} size={38} /><span><b>{p.name}{mine ? ` (${t('you')})` : ''}</b><small>{p.email}</small></span></span>
          {p.role === 'owner' ? <span className="badge info">{t('Owner')} · {t('everything')}</span> : fixed ? <span className="badge">{theirRole?.name ?? t('Full access (old staff)')}</span> :
            <form action={assignRole} className="row rolepick"><input type="hidden" name="id" value={p.id} />
              <select name="role_id" defaultValue={p.role_id ?? ''} aria-label={`${t('Role for')} ${p.name}`} required>
                {!p.role_id && <option value="" disabled>{t('Full access (old staff), choose a role')}</option>}
                {d.roles.filter((r) => !locked(r)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
              <button className="secondary sm">{t('Change')}</button></form>}
          {p.role === 'staff' && !mine && !(theirRole && locked(theirRole)) ? <form action={toggleStaff}><input type="hidden" name="id" value={p.id} /><button className="secondary sm">{p.active ? t('Disable') : t('Enable')}</button></form> : <span />}
        </li>;
      })}</ul></section>

    <section className="card"><div className="card-head"><h2>{t('Roles')}</h2><Link href="/team?role=new#role-form" className="btn secondary sm"><Icon name="plus" />{t('New role')}</Link></div>
      <div className="rolegrid">{d.roles.map((r) => <div key={r.id} className={`rolecard ${editing && editing.id === r.id ? 'on' : ''}`}>
        <div className="rolehead"><b>{r.name}</b><span className="muted small">{r.n} {r.n === 1 ? t('person') : t('people')}</span></div>
        <div className="permchips">{r.permissions.map((k: string) => <span key={k} className="chip">{label(k)}</span>)}</div>
        {!locked(r) && <div className="row"><Link href={`/team?role=${r.id}#role-form`} className="btn secondary sm"><Icon name="edit" />{t('Edit')}</Link>
          <form action={deleteRole}><input type="hidden" name="id" value={r.id} /><button className="secondary sm danger-text" disabled={r.n > 0} title={r.n > 0 ? t('Give these staff another role first') : undefined}>{t('Delete')}</button></form></div>}
      </div>)}</div></section>

    {editing && <form action={saveRole} className="sform" id="role-form"><fieldset className="card"><legend><span className="lico"><Icon name="shield" /></span><span><b>{editing.id ? `${t('Edit role')}: ${editing.name}` : t('New role')}</b><small>{t('Tick what people with this role can see and do. Settings and Plan & billing stay with the owner.')}</small></span></legend>
      <div className="rolebody"><input type="hidden" name="id" value={editing.id} />
      <div className="fgrid"><Field label={t('Role name')}><input name="name" required maxLength={40} defaultValue={editing.name} placeholder={t('e.g. Teacher, Cashier')} /></Field></div>
      <div className="permgroups">{groups.map((g) => <div key={g} className="permgroup"><b>{t(g)}</b>
        {PERMS.filter((p) => p.group === g && (owner || p.key !== 'team')).map((p) => <label key={p.key} className="check"><input type="checkbox" name="perms" value={p.key} defaultChecked={editing.permissions.includes(p.key)} />
          <span>{t(p.label)}{'needs' in p ? <small className="muted"> · {t('includes')} “{label(p.needs)}”</small> : null}{!u.finance && (FINANCE_PERMS as readonly string[]).includes(p.key) ? <small className="badge warn"> {t('Centre plan')}</small> : null}</span></label>)}</div>)}</div>
      <div className="savebar inline"><button>{t('Save role')}</button><Link href="/team" className="btn secondary">{t('Cancel')}</Link></div></div></fieldset></form>}

    <form action={addStaff} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="userplus" /></span><span><b>{t('Add staff')}</b><small>{t('They sign in with this email and password.')}</small></span></legend>
      <div className="fgrid"><Field label={t('Name')}><input name="name" required /></Field><Field label={t('Email')}><input name="email" type="email" required /></Field>
        <Field label={t('Password')}><input name="password" type="password" minLength={8} required autoComplete="new-password" /></Field>
        <Field label={t('Role')}><select name="role_id" required defaultValue={d.roles.find((r) => r.name === 'Teacher')?.id ?? ''}>{d.roles.filter((r) => !locked(r)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field></div>
      <div className="savebar inline"><button><Icon name="plus" />{t('Add staff')}</button></div></fieldset></form></div>;
}
