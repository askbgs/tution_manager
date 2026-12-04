// Test helper: runs n8n/slip-query.sql exactly as the n8n workflow does, signed in as n8n_slips.
import fs from 'node:fs';
import pg from 'pg';
const url = new URL(process.env.DATABASE_URL);
url.username = 'n8n_slips'; url.password = process.env.N8N_DB_PASSWORD ?? '';
const c = new pg.Client({ connectionString: url.toString() });
await c.connect();
try {
  if (process.argv[2] === 'probe') { await c.query(process.argv[3]); console.log('ALLOWED'); }
  else {
    const [code, fileId, amount, payer, paidOn, ref, bank] = process.argv.slice(2);
    const sql = fs.readFileSync(new URL('../n8n/slip-query.sql', import.meta.url), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n');
    const r = await c.query(sql, [code, fileId, `https://drive.google.com/file/d/${fileId}/view`, `${code} - slip.jpg`, payer, amount, paidOn, ref, bank, JSON.stringify({ code_on_slip: code })]);
    console.log(JSON.stringify(r.rows));
  }
} catch (e) { console.log('ERROR ' + e.message); } finally { await c.end(); }
