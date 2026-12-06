import { system } from '@/lib/db';
import { denied } from '../guard';
import { activeSql } from '@/lib/plans';
import { today } from '@/lib/util';
export async function POST(req: Request) {
  const no = denied(req); if (no) return no;
  const messages = await system(async (q) => {
    // Never chase a fee that has been paid since the message was queued.
    await q(`UPDATE message m SET status='cancelled', updated_at=now() FROM invoice_balance b
              WHERE m.invoice_id=b.id AND m.status='queued' AND b.balance_cents<=0`);
    await q(`UPDATE message m SET status='cancelled', updated_at=now() FROM student s
              WHERE m.student_id=s.id AND m.status='queued' AND (NOT s.consent OR NOT s.active) AND m.kind<>'receipt'`);
    // Claiming marks rows 'sending', so overlapping runs cannot pick up the same message.
    const rows = await q(`UPDATE message SET status='sending', updated_at=now() WHERE id IN
                (SELECT id FROM message WHERE status='queued' AND institute_id IN (SELECT id FROM institute i WHERE ${activeSql(1)}) ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED)
              RETURNING id, channel, recipient, body, kind, language, params, subject, html, attachment_url, attachment_name`, [today()]);
    await q(`INSERT INTO automation_status (id,last_seen,last_claimed) VALUES (1,now(),$1)
             ON CONFLICT (id) DO UPDATE SET last_seen=now(), last_claimed=$1`, [rows.length]);
    return rows;
  });
  return Response.json({ messages });
}
