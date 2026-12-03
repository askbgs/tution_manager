import { system } from '@/lib/db';
import { denied } from '../guard';
export async function POST(req: Request) {
  const no = denied(req); if (no) return no;
  const b = await req.json().catch(() => null);
  if (!Number.isInteger(Number(b?.id)) || typeof b?.ok !== 'boolean' && !['true', 'false'].includes(b?.ok))
    return Response.json({ error: 'id and ok are required' }, { status: 400 });
  const ok = String(b.ok) === 'true';
  const r = await system((q) => q(`UPDATE message SET status=$2, error=$3, updated_at=now() WHERE id=$1 AND status='sending' RETURNING id`,
    [Number(b.id), ok ? 'sent' : 'failed', ok ? null : String(b.error ?? 'send failed').slice(0, 300)]));
  return Response.json({ updated: r.length });
}
