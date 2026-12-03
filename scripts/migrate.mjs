import fs from 'node:fs';
import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query('BEGIN');
await c.query(fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
await c.query('COMMIT');
await c.end();
console.log('Database ready');
