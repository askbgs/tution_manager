'use server';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { done, str } from '@/lib/action';
import { PLACEHOLDERS, queue, WORDING_KINDS } from '@/lib/reminders';
import { RECEIPT_CHANNELS, RECEIPT_WORDS } from '@/lib/receipt-mail';
import { today, UserError } from '@/lib/util';

function checkWords(text: string, label: string, words: readonly string[] = PLACEHOLDERS) {
  const bad = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !words.includes(k));
  if (bad.length) throw new UserError(`${label}: {${bad[0]}} is not a known word. Use ${words.map((p) => `{${p}}`).join(', ')}`);
  if (text.length > 700) throw new UserError(`${label}: keep it under 700 characters`);
}
/** The institute's own wording for automatic messages. Empty boxes use the built-in text. */
export async function saveWording(f: FormData) {
  const u = await requireUser({ perm: 'reminders' });
  await done('/reminders/wording', async () => {
    const tpl: Record<string, string> = {};
    for (const k of WORDING_KINDS) for (const l of ['en', 'ta']) {
      const v = str(f, `${k}.${l}`).replace(/\r/g, '').trim();
      if (v) { checkWords(v, `${k} (${l === 'ta' ? 'Tamil' : 'English'})`); tpl[`${k}.${l}`] = v; }
    }
    for (const ch of RECEIPT_CHANNELS) for (const l of ['en', 'ta']) {
      const v = str(f, `receipt_${ch}.${l}`).replace(/\r/g, '').trim();
      if (v) { checkWords(v, `Payment receipt, ${ch === 'sms' ? 'SMS' : ch === 'whatsapp' ? 'WhatsApp' : 'email'} (${l === 'ta' ? 'Tamil' : 'English'})`, RECEIPT_WORDS); tpl[`receipt_${ch}.${l}`] = v; }
    }
    await tenant(u.institute_id, (q) => q('UPDATE institute SET msg_templates=$2 WHERE id=$1', [u.institute_id, JSON.stringify(tpl)]));
    return Object.keys(tpl).length ? 'Message wording saved' : 'All messages use the built-in wording';
  });
}
/** Sends a message the institute wrote to the parents of a group of students, by each student's chosen ways. */
export async function sendBroadcast(f: FormData) {
  const u = await requireUser({ perm: 'reminders' });
  await done('/reminders/send', async () => {
    const en = str(f, 'text_en').replace(/\r/g, '').trim(), ta = str(f, 'text_ta').replace(/\r/g, '').trim();
    if (en.length < 5) throw new UserError('Write the message');
    checkWords(en, 'English message'); if (ta) checkWords(ta, 'Tamil message');
    const to = str(f, 'to'), day = today();
    return tenant(u.institute_id, async (q) => {
      let ids: number[] = [], audience = '';
      if (to === 'all') { ids = (await q('SELECT id FROM student WHERE active')).map((r) => r.id); audience = 'All active students'; }
      else if (to === 'due') {
        ids = (await q('SELECT DISTINCT b.student_id AS id FROM invoice_balance b JOIN student s ON s.id=b.student_id WHERE s.active AND b.balance_cents>0 AND b.due_date<$1', [day])).map((r) => r.id);
        audience = 'Students with overdue fees';
      } else if (/^class:\d+$/.test(to)) {
        const cid = Number(to.slice(6)), [c] = await q('SELECT name FROM class WHERE id=$1', [cid]);
        if (!c) throw new UserError('Choose who gets the message');
        ids = (await q("SELECT e.student_id AS id FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active AND e.status='active' AND s.active", [cid])).map((r) => r.id);
        audience = c.name;
      } else if (to === 'pick') {
        const picked = f.getAll('student_id').map(Number).filter(Boolean);
        ids = (await q('SELECT id FROM student WHERE active AND id = ANY($1::int[])', [picked])).map((r) => r.id); audience = `${ids.length} chosen students`;
      }
      if (!ids.length) throw new UserError(to === 'pick' ? 'Tick at least one student' : 'No students in that group');
      if (ids.length > 2000) throw new UserError('That is more than 2,000 students. Send to smaller groups.');
      const [b] = await q('INSERT INTO broadcast (institute_id, created_by, audience, text_en, text_ta) VALUES ($1,$2,$3,$4,$5) RETURNING id', [u.institute_id, u.id, audience, en, ta || null]);
      let n = 0, people = 0;
      for (const id of ids) { const k = await queue(q, id, 'custom', `custom:${b.id}:${id}`, { cls: '', text: { en, ta } }); n += k; if (k) people++; }
      await q('UPDATE broadcast SET recipients=$2 WHERE id=$1', [b.id, people]);
      const skipped = ids.length - people;
      if (!n) throw new UserError('No parent could be reached: check that they agreed to messages and have a phone number or email');
      return `Message queued for ${people} parent${people === 1 ? '' : 's'} (${n} message${n === 1 ? '' : 's'})${skipped ? `. ${skipped} skipped: no consent or contact details` : ''}.`;
    });
  });
}
