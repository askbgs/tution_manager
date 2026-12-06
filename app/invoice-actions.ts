'use server';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { done, str } from '@/lib/action';
import { cleanInvoice, INVOICE_MAX, INVOICE_SAMPLES, unknownInvoiceWords } from '@/lib/invoice';
import { INVOICE_PLAN, PLANS } from '@/lib/plans';
import { UserError } from '@/lib/util';
const needPlan = (u: { plan: keyof typeof PLANS }) => { if (!PLANS[u.plan]?.invoiceDesign) throw new UserError(INVOICE_PLAN); };

export async function chooseInvoiceDesign(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' });
  await done('/invoice-design', async () => {
    needPlan(u);
    const v = str(f, 'design');
    await tenant(u.institute_id, async (q) => {
      if (!(v.startsWith('sample:') && INVOICE_SAMPLES.some((s) => `sample:${s.key}` === v))
        && !(v.startsWith('custom:') && (await q('SELECT 1 FROM invoice_template WHERE id=$1', [Number(v.slice(7)) || 0])).length)) throw new UserError('Choose a design');
      await q('UPDATE institute SET invoice_design=$2 WHERE id=$1', [u.institute_id, v]);
    });
    return 'Invoices will use this design';
  });
}
export async function setInvoiceAttach(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' });
  await done('/invoice-design', async () => {
    needPlan(u);
    const on = f.get('attach') === 'on';
    await tenant(u.institute_id, (q) => q('UPDATE institute SET invoice_attach=$2 WHERE id=$1', [u.institute_id, on]));
    return on ? 'The PDF invoice will be attached to receipt emails' : 'Receipt emails will be sent without the PDF';
  });
}
export async function saveInvoiceTemplate(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' }), id = Number(str(f, 'id')) || 0;
  await done(id ? `/invoice-design/${id}` : '/invoice-design/new', async () => {
    needPlan(u);
    const name = str(f, 'name').replace(/\s+/g, ' ').slice(0, 60), raw = String(f.get('html') ?? '');
    if (!name) throw new UserError('Give the design a name');
    if (raw.length > INVOICE_MAX) throw new UserError('The design is too long (120 KB at most)');
    const bad = unknownInvoiceWords(raw);
    if (bad.length) throw new UserError(`{{${bad[0]}}} is not a known word`);
    if (!/\{\{\s*(paid|total_paid)\s*\}\}/.test(raw)) throw new UserError('Put {{paid}} (the amount paid) somewhere in the design');
    const html = cleanInvoice(raw), use = f.get('use') === 'on';
    return tenant(u.institute_id, async (q) => {
      if (id) {
        if (!(await q('UPDATE invoice_template SET name=$2, html=$3, updated_at=now() WHERE id=$1 RETURNING id', [id, name, html])).length) throw new UserError('Design not found');
        if (use) await q('UPDATE institute SET invoice_design=$2 WHERE id=$1', [u.institute_id, `custom:${id}`]);
        return use ? 'Design saved and in use' : 'Design saved';
      }
      if ((await q('SELECT count(*)::int AS n FROM invoice_template'))[0].n >= 20) throw new UserError('You can keep up to 20 designs. Delete one first.');
      const [t] = await q('INSERT INTO invoice_template (institute_id, name, html) VALUES ($1,$2,$3) RETURNING id', [u.institute_id, name, html]);
      if (use) await q('UPDATE institute SET invoice_design=$2 WHERE id=$1', [u.institute_id, `custom:${t.id}`]);
      return { to: `/invoice-design/${t.id}`, msg: use ? 'Design created and in use' : 'Design created' };
    });
  });
}
export async function deleteInvoiceTemplate(f: FormData) {
  const u = await requireUser({ perm: 'fees.manage' }), id = Number(str(f, 'id')) || 0;
  await done('/invoice-design', async () => {
    await tenant(u.institute_id, async (q) => {
      if (!(await q('DELETE FROM invoice_template WHERE id=$1 RETURNING id', [id])).length) throw new UserError('Design not found');
      await q("UPDATE institute SET invoice_design='sample:classic' WHERE id=$1 AND invoice_design=$2", [u.institute_id, `custom:${id}`]);
    });
    return 'Design deleted';
  });
}
