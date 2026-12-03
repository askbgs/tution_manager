import pg from 'pg';
pg.types.setTypeParser(1082, (v) => v);          // date stays 'YYYY-MM-DD'
pg.types.setTypeParser(20, (v) => Number(v));    // bigint cents
const g = globalThis as unknown as { pool?: pg.Pool };
export const pool = () => (g.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL }));

export type Q = <T = any>(sql: string, args?: unknown[]) => Promise<T[]>;

async function run<T>(setup: ((c: pg.PoolClient) => Promise<void>) | null, fn: (q: Q) => Promise<T>) {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    if (setup) await setup(c);
    const out = await fn(async (s, a) => (await c.query(s, a as any[])).rows as any);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
/** Runs as the restricted role: row-level security limits every query to one institute. */
export const tenant = <T>(instituteId: number, fn: (q: Q) => Promise<T>) =>
  run(async (c) => {
    await c.query('SET LOCAL ROLE tcm_app');
    await c.query("SELECT set_config('app.institute_id', $1, true)", [String(instituteId)]);
  }, fn);
/** Cross-institute access. Only for sign-up, sign-in and the automation API. */
export const system = <T>(fn: (q: Q) => Promise<T>) => run(null, fn);
