import { system, tenant } from '@/lib/db';
import { queueFeeReminders } from '@/lib/reminders';
import { today } from '@/lib/util';
import { activeSql } from '@/lib/plans';
import { denied } from '../guard';
export async function POST(req: Request) {
  const no = denied(req); if (no) return no;
  const ids = await system((q) => q<{ id: number }>(`SELECT id FROM institute i WHERE ${activeSql(1)}`, [today()]));
  let queued = 0;
  for (const { id } of ids) queued += await tenant(id, (q) => queueFeeReminders(q, id, today()));
  return Response.json({ queued });
}
