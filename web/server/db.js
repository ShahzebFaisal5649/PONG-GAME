// Postgres access. DATABASE_URL in production; an embedded PGlite for local work and tests.
// The database is shared with other apps, so every table lives in this app's own schema and is
// qualified here: a pooled connection cannot rely on a session search_path.
import { NAME, TABLES, SCHEMA, SCHEMA_VERSION, LOCK } from './schema.js';

const TABLE_REF = new RegExp(`\\b(from|join|into|update|references|on|alter table|table if not exists)\\s+(${TABLES.join('|')})\\b`, 'gi');
export const qualify = sql => sql.replace(TABLE_REF, `$1 ${NAME}.$2`);

async function connectPg(url) {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(20, Number);
  const local = /@(localhost|127\.0\.0\.1)/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 3, ssl: local || /sslmode=/.test(url) ? undefined : { rejectUnauthorized: true } });
  const wrap = c => async (sql, params = []) => (await c.query(qualify(sql), params)).rows;
  return {
    query: wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn(wrap(client));
        await client.query('commit');
        return out;
      } catch (e) {
        await client.query('rollback');
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function connectPglite(dir) {
  // The name is built at run time so the production bundle never includes PGlite.
  const name = ['@electric-sql', 'pglite'].join('/');
  const { PGlite } = await import(name);
  const db = new PGlite({ dataDir: dir, parsers: { 20: Number } });
  const wrap = c => async (sql, params = []) => (await c.query(qualify(sql), params)).rows;
  return { query: wrap(db), tx: fn => db.transaction(t => fn(wrap(t))), close: () => db.close() };
}

// Safe to run on every cold start: usually one query, and an advisory lock stops two
// instances creating tables at once.
export async function migrate(db) {
  const [found] = await db.query(`select to_regclass('${NAME}.meta') is not null as ok`);
  if (found.ok) {
    const [row] = await db.query('select version from meta');
    if (row?.version >= SCHEMA_VERSION) return db;
  }
  await db.tx(async q => {
    await q(`select pg_advisory_xact_lock(${LOCK})`);
    await q(`create schema if not exists ${NAME}`);
    for (const statement of SCHEMA) await q(statement);
    await q('insert into meta (id, version) values (1, $1) on conflict (id) do update set version=excluded.version', [SCHEMA_VERSION]);
  });
  return db;
}

let shared;
export function getDb() {
  shared ??= (async () => {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (url) return migrate(await connectPg(url));
    if (process.env.VERCEL || process.env.NODE_ENV === 'production') return null;
    return migrate(await connectPglite(process.env.PGLITE_DIR));
  })().catch(e => { shared = undefined; throw e; });
  return shared;
}
