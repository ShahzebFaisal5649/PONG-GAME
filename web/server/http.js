// Accounts, sessions, rate limiting and request handling shared by every API route.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getDb } from './db.js';

const scryptAsync = promisify(scrypt);
const SESSION_SECONDS = 60 * 60 * 24 * 30;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const fail = (status, message) => { throw new HttpError(status, message); };

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
async function verifyPassword(password, stored) {
  const [, salt, key] = (stored || '').split('$');
  if (!key) return false;
  const expected = Buffer.from(key, 'base64');
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length), expected);
}
const tokenHash = t => createHash('sha256').update(t).digest('hex');

const displayName = value => {
  const s = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (!/^[\p{L}][\p{L}\p{M}\p{N} '.-]{1,29}$/u.test(s) || Buffer.byteLength(s) > 30)
    fail(400, 'Names are 2 to 30 letters, numbers, spaces, dots, apostrophes or dashes, starting with a letter.');
  return s;
};
const newPassword = value => {
  if (typeof value !== 'string' || value.length < 8) fail(400, 'Use a password with at least 8 characters.');
  if (value.length > 128) fail(400, 'Password is too long.');
  return value;
};

export async function rateLimit(db, key, limit, seconds) {
  const [row] = await db.query(
    `insert into rate_limits (key, count, reset_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
       reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
     returning count`, [key, seconds]);
  if (row.count > limit) fail(429, 'Too many attempts. Wait a few minutes and try again.');
}

async function startSession({ db, setCookie }, user) {
  const token = randomBytes(32).toString('base64url');
  await db.query('delete from sessions where expires_at < now()');
  await db.query('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(secs => $3))',
    [tokenHash(token), user.id, SESSION_SECONDS]);
  setCookie(token, SESSION_SECONDS);
}

const publicUser = u => ({ name: u.name, since: new Date(u.created_at).toISOString() });

const accountRoutes = {
  'GET /health': { public: true, run: async () => ({ ok: true }) },
  'GET /me': { public: true, run: async ({ me }) => ({ user: me ? publicUser(me) : null }) },
  'POST /signup': {
    public: true,
    async run(ctx) {
      const { db, body, ip } = ctx;
      await rateLimit(db, `signup:${ip}`, 10, 3600);
      const name = displayName(body.name), secret = newPassword(body.password);
      const [user] = await db.query(
        'insert into users (name, name_key, password_hash) values ($1,$2,$3) on conflict (name_key) do nothing returning *',
        [name, name.toLowerCase(), await hashPassword(secret)]);
      if (!user) fail(409, 'That name is taken. Try another, or sign in.');
      await startSession(ctx, user);
      return { user: publicUser(user) };
    },
  },
  'POST /signin': {
    public: true,
    async run(ctx) {
      const { db, body, ip } = ctx;
      const key = String(body.name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 40);
      await rateLimit(db, `signin:${ip}`, 30, 900);
      await rateLimit(db, `signin:${ip}:${key}`, 8, 900);
      const [user] = await db.query('select * from users where name_key=$1', [key]);
      if (!user || !(await verifyPassword(String(body.password || '').slice(0, 128), user.password_hash)))
        fail(401, 'Name or password is not right.');
      await startSession(ctx, user);
      return { user: publicUser(user) };
    },
  },
  'POST /signout': {
    async run({ db, token, setCookie }) {
      await db.query('delete from sessions where token_hash=$1', [tokenHash(token)]);
      setCookie('', 0);
      return { ok: true };
    },
  },
  'POST /password': {
    async run(ctx) {
      const { db, me, body } = ctx;
      await rateLimit(db, `password:${me.id}`, 6, 900);
      if (!(await verifyPassword(String(body.current || '').slice(0, 128), me.password_hash))) fail(403, 'Your current password is not right.');
      await db.query('update users set password_hash=$1 where id=$2', [await hashPassword(newPassword(body.next)), me.id]);
      await db.query('delete from sessions where user_id=$1', [me.id]);
      await startSession(ctx, me);
      return { ok: true };
    },
  },
  'POST /delete-account': {
    async run({ db, me, body, setCookie }) {
      await rateLimit(db, `delete:${me.id}`, 6, 900);
      if (!(await verifyPassword(String(body.password || '').slice(0, 128), me.password_hash))) fail(403, 'That password is not right.');
      await db.query('delete from users where id=$1', [me.id]);
      setCookie('', 0);
      return { ok: true };
    },
  },
};

// Builds the request handlers for one app. CLIENT is the header value the web app sends.
export function createApi({ client, cookie, routes: appRoutes, maxBody = 256 * 1024 }) {
  const routes = { ...accountRoutes, ...appRoutes };
  const reply = (status, data, headers = {}) => ({ status, body: JSON.stringify(data), headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
  const readCookie = (header = '') => header.split(/;\s*/).find(c => c.startsWith(`${cookie}=`))?.slice(cookie.length + 1) || '';

  async function handle({ method, path, query = {}, headers = {}, body = {}, ip = 'local' }, db) {
    const extra = {};
    const secure = headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    try {
      const route = Object.hasOwn(routes, `${method} ${path}`) ? routes[`${method} ${path}`] : null;
      if (!route) return reply(404, { error: 'Not found.' });
      // Cross-site forms cannot set this header, which blocks request forgery.
      if (method !== 'GET' && headers['x-requested-with'] !== client) return reply(403, { error: 'Request blocked.' });
      db ??= await getDb();
      if (!db) return reply(503, { error: 'Accounts are unavailable right now. Everything else works and is saved on this device.', code: 'no_database' });
      const token = readCookie(headers.cookie);
      let me = null;
      if (token) [me = null] = await db.query(
        'select u.* from sessions s join users u on u.id=s.user_id where s.token_hash=$1 and s.expires_at > now()', [tokenHash(token)]);
      if (!route.public && !me) return reply(401, { error: 'Sign in to continue.' });
      const out = await route.run({
        db, me, token, ip, query, body: body && typeof body === 'object' ? body : {},
        setCookie: (value, maxAge) => { extra['Set-Cookie'] = `${cookie}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`; },
      });
      return reply(200, out, extra);
    } catch (e) {
      if (e instanceof HttpError) return reply(e.status, { error: e.message });
      console.error('API error:', e.message);
      return reply(500, { error: 'Something went wrong on our side. Please try again.' });
    }
  }

  // Node's request and response, as used by Vercel and the local server.
  async function nodeHandler(req, res) {
    const url = new URL(req.url, 'http://x');
    const query = Object.fromEntries(url.searchParams);
    const path = `/${(query.path ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/|\/$/g, '')}`;
    delete query.path;
    const tooLarge = () => { res.statusCode = 413; res.setHeader('Content-Type', 'application/json'); res.end('{"error":"That request is too large."}'); };
    let body = req.body;
    if (body === undefined && req.method !== 'GET') {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBody) return tooLarge();
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks).toString();
    }
    if (typeof body === 'string') { try { body = body ? JSON.parse(body) : {}; } catch { body = {}; } }
    if (Number(req.headers['content-length']) > maxBody) return tooLarge();
    const forwarded = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const out = await handle({ method: req.method, path, query, headers: req.headers, body, ip: forwarded || req.socket?.remoteAddress || 'local' });
    res.statusCode = out.status;
    for (const [k, value] of Object.entries(out.headers)) res.setHeader(k, value);
    res.end(out.body);
  }
  return { handle, nodeHandler };
}
