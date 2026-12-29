// The API: accounts and leaderboards. A score is never taken from the browser: the server
// receives the player's paddle inputs and replays the match with the same C++ game.
import { randomBytes, randomInt } from 'node:crypto';
import createPong from '../public/js/core/pong.js';
import { matchArgs, setup, today } from '../public/js/rules.js';
import { createApi, fail, rateLimit } from './http.js';

let core;

export async function verify(board, day, seed, inputs) {
  core ??= createPong();
  const match = new (await core).Match(...matchArgs(setup(board, day), seed));
  try {
    if (!match.replay(inputs)) return null;
    const s = match.state();
    if (!s.winner) return null;
    return { points: match.score(), left: s.leftScore, right: s.rightScore, rally: s.bestRally, ticks: s.ticks };
  } finally {
    match.delete();
  }
}

const boardId = value => (setup(value, today()) ? value : fail(400, 'Unknown leaderboard.'));

const routes = {
  'POST /ticket': {
    async run({ db, me, body }) {
      await rateLimit(db, `ticket:${me.id}`, 200, 3600);
      const board = boardId(body.board), day = today();
      const seed = board === 'daily' ? setup(board, day).seed : randomInt(0, 2 ** 31);
      const id = randomBytes(16).toString('hex');
      await db.query('delete from tickets where issued_at < $1', [Date.now() - 6 * 3600 * 1000]);
      await db.query('insert into tickets (id, user_id, board, day, seed, issued_at) values ($1,$2,$3,$4,$5,$6)',
        [id, me.id, board, day, seed, Date.now()]);
      return { ticket: id, seed, day };
    },
  },
  'POST /score': {
    async run({ db, me, body }) {
      await rateLimit(db, `score:${me.id}`, 100, 3600);
      if (typeof body.ticket !== 'string' || typeof body.inputs !== 'string') fail(400, 'That score could not be read.');
      const [ticket] = await db.query('delete from tickets where id=$1 and user_id=$2 returning *', [body.ticket, me.id]);
      if (!ticket) fail(409, 'That match was already submitted or has expired.');
      const result = await verify(ticket.board, ticket.day, Number(ticket.seed), body.inputs);
      // A match cannot be finished faster than the time it takes to play it.
      if (!result || (Date.now() - Number(ticket.issued_at)) / 1000 + 2 < result.ticks / 120)
        fail(422, 'The replay did not match, so this score was not saved.');
      const day = ticket.board === 'daily' ? ticket.day : '';
      await db.query(
        `insert into scores (user_id, board, day, points, left_score, right_score, rally, seconds, seed, inputs)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [me.id, ticket.board, day, result.points, result.left, result.right, result.rally, Math.round(result.ticks / 120), ticket.seed, body.inputs]);
      // Only the run shown on the leaderboard keeps its inputs.
      await db.query(
        `update scores set inputs=null where user_id=$1 and board=$2 and day=$3
         and id <> (select id from scores where user_id=$1 and board=$2 and day=$3 order by points desc, seconds, id limit 1)`,
        [me.id, ticket.board, day]);
      return result;
    },
  },
  'GET /board': {
    public: true,
    async run({ db, me, query }) {
      const board = boardId(query.board || 'daily'), day = board === 'daily' ? today() : '';
      const rows = await db.query(
        `select u.id, u.name, s.id as score, s.points, s.left_score, s.right_score, s.rally, s.seconds,
           (s.inputs is not null and s.day <> $3) as replay from (
           select distinct on (user_id) * from scores where board=$1 and day=$2 order by user_id, points desc, seconds, id
         ) s join users u on u.id=s.user_id order by s.points desc, s.seconds limit 1000`, [board, day, today()]);
      const show = ({ id, ...r }, i) => ({ ...r, rank: i + 1, you: id === me?.id });
      const mine = me ? rows.findIndex(r => r.id === me.id) : -1;
      return { board, day, rows: rows.slice(0, 15).map(show), you: mine >= 15 ? show(rows[mine], mine) : null };
    },
  },
  // The run behind a leaderboard row. Today's court has the same serves for everyone, so its
  // runs stay private until the day is over; otherwise they could be copied and submitted.
  'GET /replay': {
    public: true,
    async run({ db, query, ip }) {
      await rateLimit(db, `replay:${ip}`, 300, 3600);
      if (!/^\d{1,9}$/.test(query.id || '')) fail(400, 'Unknown replay.');
      const [row] = await db.query(
        `select s.board, s.day, s.seed, s.inputs, s.points, u.name from scores s join users u on u.id=s.user_id
         where s.id=$1 and s.inputs is not null and s.day <> $2`, [Number(query.id), today()]);
      if (!row) fail(404, 'That replay is not available.');
      return { ...row, seed: Number(row.seed) };
    },
  },
  // Which ladder rounds you have beaten, taken from verified scores.
  'GET /progress': {
    async run({ db, me }) {
      const rows = await db.query(`select board, max(points) as best from scores where user_id=$1 and left_score > right_score and board <> 'daily' group by board`, [me.id]);
      return { beaten: Object.fromEntries(rows.map(r => [r.board, Number(r.best)])) };
    },
  },
};

export const { handle, nodeHandler } = createApi({ client: 'pong-classic', cookie: 'pc_session', routes, maxBody: 200 * 1024 });
