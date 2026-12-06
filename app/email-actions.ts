'use server';
import { requireUser, type User } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { done, str } from '@/lib/action';
import { brandOf, chosenTemplate } from '@/lib/email-design';
import { cleanHtml, HTML_MAX, renderEmail, sampleBody, SAMPLES, unknownWords } from '@/lib/email-render';
import { PLANS } from '@/lib/plans';
import { baseUrl } from '@/lib/receipt-link';
import { UserError } from '@/lib/util';

const PLAN_MSG = 'Email designs come with the Institute and Centre plans. Your emails are sent as plain text.';
function needPlan(u: User) { if (!PLANS[u.plan]?.emailDesign) throw new UserError(PLAN_MSG); }

/** Which design emails to parents use: plain text, one of the samples, or one of the institute's own templates. */
export async function chooseDesign(f: FormData) {
  const u = await requireUser({ perm: 'reminders' });
  await done('/email-design', async () => {
    needPlan(u);
    const v = str(f, 'design');
    await tenant(u.institute_id, async (q) => {
      if (v !== 'plain' && !(v.startsWith('sample:') && SAMPLES.some((s) => `sample:${s.key}` === v))
        && !(v.startsWith('custom:') && (await q('SELECT 1 FROM email_template WHERE id=$1', [Number(v.slice(7)) || 0])).length)) throw new UserError('Choose a design');
      await q('UPDATE institute SET email_design=$2 WHERE id=$1', [u.institute_id, v]);
    });
    return v === 'plain' ? 'Emails will be sent as plain text' : 'Emails to parents will use this design';
  });
}
export async function saveTemplate(f: FormData) {
  const u = await requireUser({ perm: 'reminders' }), id = Number(str(f, 'id')) || 0;
  await done(id ? `/email-design/${id}` : '/email-design/new', async () => {
    needPlan(u);
    const name = str(f, 'name').replace(/\s+/g, ' ').slice(0, 60), raw = String(f.get('html') ?? '');
    if (!name) throw new UserError('Give the template a name');
    if (raw.length > HTML_MAX) throw new UserError('The template is too long (100 KB at most)');
    if (!/\{\{\s*body\s*\}\}/.test(raw)) throw new UserError('Put {{body}} where the message should go');
    const bad = unknownWords(raw);
    if (bad.length) throw new UserError(`{{${bad[0]}}} is not a known word. Use {{body}}, {{subject}}, {{institute}}, {{logo}}, {{logo_url}}, {{tagline}}, {{phone}}, {{address}} or {{year}}`);
    const html = cleanHtml(raw);
    return tenant(u.institute_id, async (q) => {
      if (id) {
        if (!(await q('UPDATE email_template SET name=$2, html=$3, updated_at=now() WHERE id=$1 RETURNING id', [id, name, html])).length) throw new UserError('Template not found');
        if (f.get('use') === 'on') await q('UPDATE institute SET email_design=$2 WHERE id=$1', [u.institute_id, `custom:${id}`]);
        return f.get('use') === 'on' ? 'Template saved and in use' : 'Template saved';
      }
      if ((await q('SELECT count(*)::int AS n FROM email_template'))[0].n >= 20) throw new UserError('You can keep up to 20 templates. Delete one first.');
      const [t] = await q('INSERT INTO email_template (institute_id, name, html) VALUES ($1,$2,$3) RETURNING id', [u.institute_id, name, html]);
      if (f.get('use') === 'on') await q('UPDATE institute SET email_design=$2 WHERE id=$1', [u.institute_id, `custom:${t.id}`]);
      return { to: `/email-design/${t.id}`, msg: f.get('use') === 'on' ? 'Template created and in use' : 'Template created' };
    });
  });
}
export async function deleteTemplate(f: FormData) {
  const u = await requireUser({ perm: 'reminders' }), id = Number(str(f, 'id')) || 0;
  await done('/email-design', async () => {
    await tenant(u.institute_id, async (q) => {
      if (!(await q('DELETE FROM email_template WHERE id=$1 RETURNING id', [id])).length) throw new UserError('Template not found');
      await q("UPDATE institute SET email_design='sample:clean' WHERE id=$1 AND email_design=$2", [u.institute_id, `custom:${id}`]);
    });
    return 'Template deleted';
  });
}
/** Sends a sample email in a design to the signed-in staff member, through n8n like real messages. */
export async function sendTestEmail(f: FormData) {
  const u = await requireUser({ perm: 'reminders' }), back = str(f, 'back').startsWith('/email-design') ? str(f, 'back') : '/email-design';
  await done(back, async () => {
    needPlan(u);
    const base = await baseUrl();
    return tenant(u.institute_id, async (q) => {
      if ((await q("SELECT count(*)::int AS n FROM message WHERE kind='test' AND created_at > now() - interval '1 hour'"))[0].n >= 10) throw new UserError('Too many test emails. Try again in an hour.');
      const [i] = await q('SELECT id, name, email_design, tagline, phone, address, district, (logo IS NOT NULL) AS has_logo FROM institute WHERE id=$1', [u.institute_id]);
      const design = str(f, 'design') || i.email_design, tpl = await chosenTemplate(q, design);
      const subject = `Test email - ${i.name}`, body = sampleBody(i.name);
      await q(`INSERT INTO message (institute_id, student_id, dedupe_key, kind, channel, recipient, body, language, params, subject, html)
        VALUES ($1, NULL, $2, 'test', 'email', $3, $4, 'en', $5, $6, $7)`, [u.institute_id, `test:${Date.now()}:${u.id}`, u.email, body, JSON.stringify([i.name]), subject,
        tpl ? renderEmail(tpl, brandOf(i, base), subject, body) : null]);
      return `A test email will be sent to ${u.email} within about 10 minutes`;
    });
  });
}
