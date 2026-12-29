// The browser-side logic that does not need a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import createPong from '../public/js/core/pong.js';
import { bindKey, DEFAULTS, loadSettings } from '../public/js/config.js';
import { champion, createCup, nextGame, record } from '../public/js/cup.js';
import { LADDER, matchArgs } from '../public/js/rules.js';
import { newReport, summary, track } from '../public/js/report.js';
import { addHistory, HISTORY_SIZE, loadHistory, readTape, readVerified, recorder } from '../public/js/tape.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('a recorded two player match replays tick for tick', async () => {
  const core = await createPong();
  const args = matchArgs({ ...LADDER[4], target: 3 }, 7, 0);
  const live = new core.Match(...args), tape = recorder(), report = newReport();
  let s = live.state();
  while (!s.winner && s.ticks < 120 * 600) {
    const left = Math.sign(Math.round((s.y - s.leftY) / 20)), right = s.ticks % 400 < 200 ? 1 : -1;
    live.step(left, right);
    tape.add(left, right);
    const after = live.state();
    track(report, s, after);
    s = after;
  }
  const ticks = readTape(tape.text());
  assert.equal(ticks.length, s.ticks);
  const again = new core.Match(...args);
  for (const [l, r] of ticks) again.step(l, r);
  assert.deepEqual(again.state(), s);
  assert.equal(report.points.length, s.leftScore + s.rightScore);
  const total = summary(report);
  assert.ok(total.longest <= s.bestRally && total.streak.some(n => n > 0) && total.travel[1] > 0);
  live.delete(); again.delete();
});

test('damaged replays are refused', () => {
  for (const bad of ['z3', 'a', 'a0', 'a99999999', 'a3!', '3a']) assert.throws(() => readTape(bad), /damaged/);
  assert.deepEqual(readVerified('u1s1d1'), [[-1, 0], [0, 0], [1, 0]]);
  assert.throws(() => readVerified('a3'), /damaged/);
});

test('only the last twelve matches are kept', () => {
  const store = memory();
  for (let i = 0; i < 20; i++) addHistory({ i }, store);
  assert.equal(loadHistory(store).length, HISTORY_SIZE);
  assert.equal(loadHistory(store)[0].i, 19);
});

test('every bracket size from two to eight ends with one champion', () => {
  for (let n = 2; n <= 8; n++) {
    const names = Array.from({ length: n }, (_, i) => `P${i}`);
    const cup = createCup(names, 5);
    const first = cup.rounds[0].flatMap(g => [g.a, g.b]).filter(Boolean);
    assert.deepEqual([...first].sort(), names);
    let games = 0;
    for (let game = nextGame(cup); game; game = nextGame(cup)) { record(cup, game.round, game.index, 5, 2); games++; }
    assert.equal(games, n - 1);
    assert.ok(names.includes(champion(cup)));
  }
  assert.throws(() => createCup(['solo', '  ']), /two to eight/);
  const twins = createCup(['Sam', 'sam'], 5).rounds[0][0];
  assert.notEqual(twins.a.toLowerCase(), twins.b.toLowerCase());
});

test('rebinding a key never leaves two actions on it', () => {
  const keys = bindKey(DEFAULTS.keys, 'up1', 'ArrowUp');
  assert.equal(keys.up1, 'ArrowUp');
  assert.equal(keys.up2, 'KeyW');
  assert.equal(new Set(Object.values(keys)).size, 5);
  const store = memory();
  store.setItem('pong-settings', '{broken');
  assert.deepEqual(loadSettings(store), DEFAULTS);
});
