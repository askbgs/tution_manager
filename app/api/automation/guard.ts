import { safeEqual } from '@/lib/auth';
export function denied(req: Request) {
  const key = process.env.AUTOMATION_KEY ?? '';
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  return key.length >= 24 && safeEqual(got, key) ? null : Response.json({ error: 'unauthorized' }, { status: 401 });
}
