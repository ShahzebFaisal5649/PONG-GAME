// A browser stand-in that keeps its own session cookie.
export function client(handle, db, app) {
  let cookie = '';
  return async (method, path, body, query = {}) => {
    const out = await handle({ method, path, query, body: body || {}, headers: { cookie, 'x-requested-with': app } }, db);
    if (out.headers['Set-Cookie']) cookie = out.headers['Set-Cookie'].split(';')[0];
    return { status: out.status, data: JSON.parse(out.body) };
  };
}

export async function tablesBySchema(db) {
  const rows = await db.query(
    `select table_schema, table_name from information_schema.tables where table_schema not in ('pg_catalog','information_schema')`);
  const out = {};
  for (const r of rows) (out[r.table_schema] ||= []).push(r.table_name);
  return out;
}
