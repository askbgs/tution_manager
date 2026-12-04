// Platform admin accounts (needs DATABASE_URL).
//   node scripts/admin.mjs create <email> "<name>"     password from ADMIN_PASSWORD, or a random one is printed
//   node scripts/admin.mjs list
import crypto from 'node:crypto';
import pg from 'pg';
const [cmd, email, name] = process.argv.slice(2);
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
try {
  if (cmd === 'create') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || !name) throw new Error('Usage: node scripts/admin.mjs create <email> "<name>"');
    const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
    if (pw.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');
    const salt = crypto.randomBytes(16).toString('hex'), hash = `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
    await c.query(`INSERT INTO platform_admin (name, email, password_hash) VALUES ($1, lower($2), $3)
                   ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name, password_hash=EXCLUDED.password_hash, active=true`, [name, email, hash]);
    console.log(`Admin ${email} ready.${process.env.ADMIN_PASSWORD ? '' : ` Password: ${pw}`}  Sign in at /admin/login`);
  } else if (cmd === 'list') {
    console.table((await c.query('SELECT id, name, email, active, last_login_at FROM platform_admin ORDER BY id')).rows);
  } else console.log('Usage: node scripts/admin.mjs create <email> "<name>" | list');
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await c.end(); }
