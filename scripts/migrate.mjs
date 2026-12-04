import crypto from 'node:crypto';
import fs from 'node:fs';
import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query('BEGIN');
await c.query(fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
await c.query('COMMIT');
console.log('Database ready');

// Optional: let n8n sign in as the restricted n8n_slips role (it can only record payment slips).
const n8nPw = process.env.N8N_DB_PASSWORD ?? '';
if (n8nPw) {
  if (n8nPw.length < 16) console.warn('n8n database login not set: N8N_DB_PASSWORD needs at least 16 characters.');
  else { await c.query(`ALTER ROLE n8n_slips LOGIN PASSWORD ${c.escapeLiteral(n8nPw)}`); console.log('n8n database login ready: user n8n_slips'); }
}

// Optional: create or update the platform admin from ADMIN_EMAIL / ADMIN_PASSWORD (and ADMIN_NAME).
// Set them on the host, deploy, sign in at /admin/login, then remove ADMIN_PASSWORD.
const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD ?? '';
if (email || pw) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) console.warn('Admin account not set: ADMIN_EMAIL is missing or not a valid email address.');
  else if (pw.length < 10) console.warn('Admin account not set: ADMIN_PASSWORD needs at least 10 characters.');
  else {
    const [row] = (await c.query('SELECT id, password_hash, active FROM platform_admin WHERE email=$1', [email])).rows;
    const matches = row && (() => { const [salt, hash] = row.password_hash.split(':'); const got = crypto.scryptSync(pw, salt, 64).toString('hex');
      return got.length === hash.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(hash)); })();
    if (row && matches && row.active) console.log(`Admin account ready: ${email} (unchanged)`);
    else {
      const salt = crypto.randomBytes(16).toString('hex'), hash = `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
      const name = (process.env.ADMIN_NAME ?? '').trim().slice(0, 100) || 'Admin';
      await c.query(`INSERT INTO platform_admin (name, email, password_hash) VALUES ($1,$2,$3)
                     ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash, active=true`, [name, email, hash]);
      await c.query("INSERT INTO admin_log (action, detail) VALUES ($1, $2)", [row ? 'Admin password set from environment' : 'Admin created from environment', email]);
      console.log(`Admin account ${row ? 'updated' : 'created'}: ${email}. Sign in at /admin/login, then remove ADMIN_PASSWORD from the environment.`);
    }
  }
}
await c.end();
