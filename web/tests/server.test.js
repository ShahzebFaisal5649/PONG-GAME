import assert from 'node:assert/strict';
import { test } from 'node:test';
import createPong from '../public/js/core/pong.js';
import { daily, LADDER, matchArgs } from '../public/js/rules.js';
import { handle, verify } from '../server/app.js';
import { connectPglite, migrate } from '../server/db.js';
import { client, tablesBySchema } from './helpers.js';

const core = await createPong();

// Plays a match the way a player would: the paddle follows the ball.
function play(setup, seed) {
  const match = new core.Match(...matchArgs(setup, seed));
  let s = match.state();
  while (!s.winner && s.ticks < 120 * 600) {
    match.step(s.y < s.leftY - 10 ? -1 : s.y > s.leftY + 10 ? 1 : 0, 0);
    s = match.state();
  }
  const out = { inputs: match.inputs(), points: match.score(), left: s.leftScore, right: s.rightScore, ticks: s.ticks };
  match.delete();
  return out;
}

test('a replay gives exactly the score that was played', async () => {
  for (const setup of [...LADDER, daily('2026-01-01')]) {
    const played = play(setup, setup.seed ?? 99);
    const checked = await verify(setup.id, '2026-01-01', setup.seed ?? 99, played.inputs);
    assert.deepEqual([checked.points, checked.left, checked.right, checked.ticks], [played.points, played.left, played.right, played.ticks]);
  }
  assert.equal(await verify('r1', '', 99, 's10'), null); // unfinished
  assert.equal(await verify('r1', '', 99, 'nonsense'), null);
});

test('scores need a ticket, enough time and a matching replay', async t => {
  const db = await migrate(await connectPglite());
  const ann = client(handle, db, 'pong-classic');
  await ann('POST', '/signup', { name: 'Ann', password: 'correct horse' });
  const { ticket, seed } = (await ann('POST', '/ticket', { board: 'r1' })).data;
  const played = play(LADDER[0], seed);

  // Submitted at once: faster than the match could have been played.
  assert.equal((await ann('POST', '/score', { ticket, inputs: played.inputs })).status, 422);
  assert.equal((await ann('POST', '/score', { ticket, inputs: played.inputs })).status, 409);

  const second = (await ann('POST', '/ticket', { board: 'r1' })).data;
  const again = play(LADDER[0], second.seed);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 700 * 1000 });
  const saved = await ann('POST', '/score', { ticket: second.ticket, inputs: again.inputs });
  t.mock.timers.reset();
  assert.equal(saved.status, 200);
  assert.equal(saved.data.points, again.points);

  const board = (await ann('GET', '/board', null, { board: 'r1' })).data;
  assert.equal(board.rows.length, 1);
  assert.equal(board.rows[0].you, true);
  assert.equal((await ann('GET', '/board', null, { board: 'nope' })).status, 400);
  assert.equal((await client(handle, db, 'pong-classic')('POST', '/ticket', { board: 'r1' })).status, 401);
  const progress = (await ann('GET', '/progress')).data.beaten;
  assert.equal('r1' in progress, again.left > again.right);
  assert.deepEqual(Object.keys(await tablesBySchema(db)), ['pong_classic']);
  await db.close();
});
