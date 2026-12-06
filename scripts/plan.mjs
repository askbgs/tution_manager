// Manage client plans from the command line (needs DATABASE_URL).
//   node scripts/plan.mjs list
//   node scripts/plan.mjs set <owner-email> <teacher|institute|centre> [months=1]   activate or extend a paid plan
//   node scripts/plan.mjs trial <owner-email> <YYYY-MM-DD>                          change the trial end date
import pg from 'pg';
import data from '../lib/plan-data.json' with { type: 'json' };
pg.types.setTypeParser(1082, (v) => v);
const [cmd, email, a, b] = process.argv.slice(2);
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
const inst = async () => {
  const r = await c.query("SELECT i.* FROM institute i JOIN app_user u ON u.institute_id=i.id AND u.role='owner' WHERE lower(u.email)=lower($1)", [email ?? '']);
  if (!r.rows[0]) { console.error(`No institute owner with email ${email}`); process.exit(1); }
  return r.rows[0];
};
try {
  if (cmd === 'list') {
    const r = await c.query(`SELECT i.id, i.name, u.email, i.plan, CASE WHEN i.plan='trial' THEN i.trial_ends ELSE i.paid_until END AS ends, i.requested_plan AS requested,
      (SELECT count(*) FROM student s WHERE s.institute_id=i.id AND s.active)::int AS students FROM institute i JOIN app_user u ON u.institute_id=i.id AND u.role='owner' ORDER BY i.id`);
    console.table(r.rows.map((x) => ({ ...x, status: x.ends >= today ? 'active' : 'ended' })));
  } else if (cmd === 'set') {
    const plan = data.plans[a], months = Number(b ?? 1);
    if (!plan || a === 'trial') throw new Error('Plan must be teacher, institute or centre');
    if (!Number.isInteger(months) || months < 1 || months > 36) throw new Error('Months must be 1 to 36');
    const i = await inst();
    const n = (await c.query('SELECT count(*)::int AS n FROM student WHERE institute_id=$1 AND active', [i.id])).rows[0].n;
    if (n > plan.students) console.warn(`Warning: ${n} active students, the ${plan.name} plan allows ${plan.students}. They cannot add more until some are made inactive.`);
    const r = await c.query(`UPDATE institute SET plan=$2, paid_until=(CASE WHEN plan=$2 THEN GREATEST(COALESCE(paid_until, $3::date), $3::date) ELSE $3::date END + make_interval(months => $4))::date,
      requested_plan=NULL, requested_at=NULL, plan_months=$4 WHERE id=$1 RETURNING name, plan, paid_until`, [i.id, a, today, months]);
    await c.query("INSERT INTO admin_log (institute_id, action, detail) VALUES ($1, 'Plan activated', $2)", [i.id, `${plan.name}, ${months} month(s), until ${r.rows[0].paid_until} (command line)`]);
    console.log(`${r.rows[0].name}: ${plan.name} plan active until ${r.rows[0].paid_until}`);
  } else if (cmd === 'trial') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a ?? '')) throw new Error('Give the new trial end date as YYYY-MM-DD');
    const i = await inst();
    await c.query("UPDATE institute SET plan='trial', trial_ends=$2, paid_until=NULL WHERE id=$1", [i.id, a]);
    await c.query("INSERT INTO admin_log (institute_id, action, detail) VALUES ($1, 'Trial end changed', $2)", [i.id, `${a} (command line)`]);
    console.log(`${i.name}: trial ends ${a}`);
  } else {
    console.log('Usage: node scripts/plan.mjs list | set <owner-email> <teacher|institute|centre> [months] | trial <owner-email> <YYYY-MM-DD>');
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await c.end(); }
