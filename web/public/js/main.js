// The app: match loop, controls, menus, replays, tournament and leaderboards. The rules
// themselves are the C++ game compiled to WebAssembly.
import createPong from './core/pong.js';
import { $, accountDialog, apiClient, authDialog, field, h, toast } from './ui.js';
import { ARENAS, LADDER, LEVELS, daily, matchArgs, setup as boardSetup, today } from './rules.js';
import { createCourt } from './court.js';
import { createCabinet } from './cabinet.js';
import { ACTIONS, DEFAULTS, bindKey, keyName, loadSettings, saveSettings } from './config.js';
import { addHistory, loadHistory, readTape, readVerified, recorder } from './tape.js';
import { newReport, reportView, track } from './report.js';
import { champion, createCup, nextGame, record as cupRecord, roundName } from './cup.js';
import { blip, sound, unlockSound } from './sound.js';

const api = apiClient('pong-classic');
const stage = $('#stage'), overlay = $('#overlay'), status = $('#status'), flat = $('#court');
const court = createCourt(flat);
const core = await createPong();
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let user = null, offline = '', cabinet = null, match = null, demo = null, board = 'daily', asked = 0, settings = loadSettings(), binding = null, visible = true;

const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const blank = () => ({ matches: 0, wins: 0, losses: 0, bestRally: 0, beaten: {}, daily: {} });
let record = { ...blank(), ...read('pong-classic') };
const remember = () => store('pong-classic', record);
let cup = read('pong-cup');

// ---------------------------------------------------------------- controls
const held = new Set();
const pad = [0];
const touches = new Map();  // pointer id -> { side, y }
let padPause = false;

const gamepads = () => [...(navigator.getGamepads?.() || [])].filter(Boolean);
function stick(p) {
  if (!p) return 0;
  if (p.buttons[12]?.pressed || p.axes[1] < -0.35) return -1;
  return p.buttons[13]?.pressed || p.axes[1] > 0.35 ? 1 : 0;
}
function direction(side, paddleY) {
  const two = match.mode === 0, k = settings.keys, n = side + 1;
  let up = held.has(k[`up${n}`]), down = held.has(k[`down${n}`]);
  // Alone against the computer, both sets of keys work.
  if (!two && side === 0) { up ||= held.has(k.up2); down ||= held.has(k.down2); }
  if (up !== down) return up ? -1 : 1;
  const fromPad = stick(gamepads()[side]);
  if (fromPad) return fromPad;
  if (side === 0 && pad[0]) return pad[0];
  for (const t of touches.values()) if (t.side === side && Math.abs(t.y - paddleY) > 9) return t.y < paddleY ? -1 : 1;
  return 0;
}
function pointer(e, x, y) {
  if (y === undefined) return void touches.delete(e.pointerId);
  if (!match || match.over || match.replay) return;
  if (e.type === 'pointerdown') { touches.set(e.pointerId, { side: match.mode === 0 && x > 450 ? 1 : 0, y }); e.target.setPointerCapture(e.pointerId); }
  else if (touches.has(e.pointerId)) touches.get(e.pointerId).y = y;
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
  flat.addEventListener(type, e => {
    const r = flat.getBoundingClientRect();
    if (type === 'pointerup' || type === 'pointercancel') return pointer(e);
    pointer(e, ((e.clientX - r.left) / r.width) * 900, ((e.clientY - r.top) / r.height) * 560);
  });
addEventListener('keydown', e => {
  if (binding) {
    e.preventDefault();
    if (e.code !== 'Escape' && e.code !== 'Tab') { settings.keys = bindKey(settings.keys, binding, e.code); saveSettings(settings); }
    binding = null;
    return serviceMenu();
  }
  if (!match || match.over || document.querySelector('dialog') || e.target.closest?.('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = settings.keys;
  if (e.code === k.pause || e.code === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); return; }
  if (Object.values(k).includes(e.code)) { e.preventDefault(); held.add(e.code); }
});
addEventListener('keyup', e => held.delete(e.code));
addEventListener('blur', () => { held.clear(); pad[0] = 0; touches.clear(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && match && !match.over && !match.paused) pause(); });
for (const button of document.querySelectorAll('#pad button')) {
  button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture(e.pointerId); pad[0] = Number(button.dataset.dir); });
  for (const type of ['pointerup', 'pointercancel']) button.addEventListener(type, () => { pad[0] = 0; });
}

// ---------------------------------------------------------------- match
const panel = (...content) => overlay.replaceChildren(h('div', { class: 'panel' }, ...content));
const newGame = (setup, seed, mode) => new core.Match(...matchArgs(setup, seed, mode));
const plain = ({ level, arena, spin, bonuses, target }) => ({ level, arena, spin, bonuses, target });
const reduced = () => (calm.matches ? 'auto' : 'smooth');

function begin(m) {
  end();
  match = { began: performance.now(), paused: false, over: false, acc: 0, last: performance.now(), count: 1.6, report: newReport(), tape: recorder(), speed: 1, guide: false, ...m };
  court.reset();
  held.clear(); touches.clear();
  overlay.replaceChildren();
  stage.classList.add('playing');
  cabinet?.play(true);
  $('#controls').hidden = false;
  $('#playback').hidden = !match.replay;
  $('#pad').hidden = match.mode !== 1 || Boolean(match.replay);
  $('#pause').textContent = 'Pause';
  $('#pause').hidden = false;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const top = stage.getBoundingClientRect().top;
  if (top < 0 || top > innerHeight * 0.4) $('#play').scrollIntoView({ behavior: reduced(), block: 'start' });
}

// kind: a ladder round, 'daily', 'free', 'two', 'watch' or 'cup'
async function start(kind, custom = null) {
  const request = ++asked;
  unlockSound();
  const round = LADDER.find(r => r.id === kind);
  let setup = custom || round || daily();
  const mode = kind === 'two' || kind === 'cup' ? 0 : kind === 'watch' ? 2 : 1;
  const ranked = Boolean(round) || kind === 'daily';
  let seed = kind === 'daily' ? setup.seed : Math.floor(Math.random() * 2 ** 31), ticket = null;
  end();
  status.textContent = 'Setting up the court';
  if (ranked && user) {
    try {
      const t = await api('ticket', { method: 'POST', body: { board: kind } });
      ({ ticket, seed } = t);
      if (kind === 'daily') setup = daily(t.day);  // the server's date decides today's court
    } catch (e) { toast(`${e.message} This match will not be ranked.`, 'bad'); }
  }
  if (request !== asked) return;
  const rival = round ? round.rival : kind === 'daily' ? 'Daily' : 'Computer';
  const names = custom?.names || (mode === 0 ? ['Player one', 'Player two'] : mode === 2 ? ['Computer A', 'Computer B'] : ['You', rival]);
  begin({ kind, custom, mode, setup, seed, ticket, rival, names, game: newGame(setup, seed, mode), guide: Boolean(custom?.guide) });
  match.info = { ...court.info(setup, names[0].toUpperCase(), names[1].toUpperCase()), guide: match.guide };
  status.textContent = mode === 0 ? `${names[0]} on the left, ${names[1]} on the right.` : mode === 2 ? 'Watching the computer play itself.'
    : `${rival}. ${ticket ? 'Ranked match.' : ranked && !user ? 'Sign in to put your score on the leaderboard.' : 'Friendly match.'}`;
}

// Plays a recorded match again. entry: { setup, seed, mode, names, title, ticks }
function watch(entry) {
  asked++;
  begin({ kind: 'replay', share: entry.share, mode: entry.mode, setup: entry.setup, seed: entry.seed, names: entry.names, title: entry.title, replay: entry.ticks, count: 0.8,
    game: newGame(entry.setup, entry.seed, entry.mode) });
  match.info = { ...court.info(entry.setup, entry.names[0].toUpperCase(), entry.names[1].toUpperCase()), tag: 'REPLAY' };
  const scrub = $('#scrub');
  scrub.max = entry.ticks.length;
  scrub.value = 0;
  $('#speed').value = '1';
  status.textContent = `Replay: ${entry.title}.`;
}

// One tick of the match; returns the game's event bits.
function advance(m, before) {
  let left, right;
  if (m.replay) [left, right] = m.replay[before.ticks] || [0, 0];
  else {
    left = m.mode === 2 ? 0 : direction(0, before.leftY);
    right = m.mode === 0 ? direction(1, before.rightY) : 0;
  }
  const events = m.game.step(left, right);
  m.tape.add(left, right);
  const after = m.game.state();
  track(m.report, before, after);
  return { events, after, left, right };
}

function seek(ticks) {
  const m = match;
  m.game.delete();
  m.game = newGame(m.setup, m.seed, m.mode);
  m.report = newReport();
  let s = m.game.state();
  while (s.ticks < ticks && !s.winner) ({ after: s } = advance(m, s));
  m.over = false; m.count = 0; m.acc = 0;
  $('#pause').hidden = false;
  overlay.replaceChildren();
  court.reset();
}

function end() {
  match?.game.delete();
  match = null;
  stage.classList.remove('playing');
  cabinet?.play(false);
  cabinet?.lean(0, 0);
  $('#controls').hidden = true;
  $('#playback').hidden = true;
  $('#pad').hidden = true;
  overlay.replaceChildren();
}
function leave() {
  asked++;
  end();
  status.textContent = 'Pick a match to start.';
}
function pause() {
  if (!match || match.over) return;
  match.paused = !match.paused;
  held.clear();
  $('#pause').textContent = match.paused ? 'Resume' : 'Pause';
  if (match.paused && !match.replay) panel(h('h2', {}, 'Paused'), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: pause }, 'Resume'), h('button', { class: 'btn', onclick: leave }, 'Leave match')));
  else overlay.replaceChildren();
}

const jump = id => document.getElementById(id).scrollIntoView({ behavior: reduced(), block: 'start' });

async function finish(s) {
  const m = match;
  m.over = true;
  $('#pause').hidden = true;
  held.clear(); touches.clear();
  if (m.replay) {
    status.textContent = `Replay finished, ${s.leftScore} to ${s.rightScore}.`;
    showReport(m.report, m.names, m.title);
    return panel(h('h2', {}, 'End of replay'), h('p', { class: 'score' }, `${s.leftScore} : ${s.rightScore}`),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => seek(0) }, 'Watch again'),
        m.share ? h('button', { class: 'btn', onclick: () => copyReplay(m.share) }, 'Copy link') : null, h('button', { class: 'btn', onclick: leave }, 'Close')));
  }
  const won = s.winner < 0, points = m.game.score(), inputs = m.game.inputs();
  if (m.mode === 1) {
    record.matches++;
    record[won ? 'wins' : 'losses']++;
    if (won && LADDER.some(r => r.id === m.kind)) record.beaten[m.kind] = Math.max(points, record.beaten[m.kind] || 0);
    if (m.kind === 'daily') record.daily[today()] = Math.max(points, record.daily[today()] || 0);
  }
  if (m.mode !== 2) record.bestRally = Math.max(record.bestRally, s.bestRally);
  remember();
  [523, won ? 659 : 392, won ? 784 : 262].forEach((f, i) => blip(f, 0.14, i * 0.13));
  const winner = m.names[won ? 0 : 1];
  const title = winner === 'You' ? 'You win' : `${winner} wins`;
  status.textContent = `${title}, ${s.leftScore} to ${s.rightScore}.`;
  const label = `${m.names[0]} ${s.leftScore}, ${m.names[1]} ${s.rightScore}`;
  if (m.mode !== 2) addHistory({ at: Date.now(), title: label, names: m.names, setup: plain(m.setup), seed: m.seed, mode: m.mode, tape: m.tape.text(), report: m.report });
  showReport(m.report, m.names, label);
  if (m.kind === 'cup' && cup) {
    cupRecord(cup, m.custom.round, m.custom.index, s.leftScore, s.rightScore);
    store('pong-cup', cup);
    tournament();
  }
  const note = h('p', { class: 'muted' }, m.mode === 1 ? `${points} points, longest rally ${s.bestRally}.` : `Longest rally ${s.bestRally}.`);
  const next = LADDER[LADDER.findIndex(r => r.id === m.kind) + 1];
  const onLadder = LADDER.some(r => r.id === m.kind);
  panel(h('h2', {}, title), h('p', { class: 'score' }, `${s.leftScore} : ${s.rightScore}`), note,
    h('div', { class: 'row' },
      won && onLadder && next ? h('button', { class: 'btn primary', onclick: () => start(next.id) }, `Next: ${next.rival}`) : null,
      m.kind === 'cup' ? h('button', { class: 'btn primary', onclick: () => { leave(); jump('tournament'); } }, 'Back to the bracket')
        : h('button', { class: 'btn', onclick: () => start(m.kind, m.custom) }, 'Play again'),
      h('button', { class: 'btn', onclick: () => { leave(); jump('replays'); } }, 'Score sheet'),
      h('button', { class: 'btn', onclick: leave }, 'Menu')));
  menus();
  history();
  if (m.ticket) {
    try {
      const out = await api('score', { method: 'POST', body: { ticket: m.ticket, inputs } });
      note.textContent = `${out.points} points, checked and saved to the leaderboard.`;
      board = m.kind;
      leaderboard();
    } catch (e) { note.textContent = e.message; }
  }
}

// ---------------------------------------------------------------- the loop
const TICK = 1 / 120;
// While nobody is playing, the machine plays itself, as arcade cabinets do.
function attract(now) {
  if (calm.matches) { court.title(); cabinet?.update(); return; }
  const phase = Math.floor(now / 7000) % 2;
  if (phase === 0) {
    court.title(Math.floor(now / 600) % 2 === 0);
    demo?.game.delete();
    demo = null;
  } else {
    demo ??= { game: newGame({ level: 1, arena: 0, spin: false, bonuses: false, target: 11 }, Math.floor(now) >>> 0, 2), last: now, acc: 0 };
    demo.acc += Math.min(0.1, (now - demo.last) / 1000);
    demo.last = now;
    for (; demo.acc >= TICK; demo.acc -= TICK) demo.game.step(0, 0);
    court.draw(demo.game.state(), { left: 'DEMO PLAY', right: 'PRESS PLAY', arena: ARENAS[0], target: 11 });
  }
  cabinet?.update();
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!match) { if (visible) attract(now); return; }
  const startButton = gamepads().some(p => p.buttons[9]?.pressed);
  if (startButton && !padPause) pause();
  padPause = startButton;
  const m = match;
  const elapsed = Math.min(0.1, (now - m.last) / 1000);
  m.last = now;
  let s = m.game.state();
  if (!m.paused && !m.over) {
    if (m.count > 0) m.count -= elapsed;
    else m.acc += elapsed * m.speed;
    let events = 0, left = 0, right = 0;
    while (m.acc >= TICK && !s.winner && !(m.replay && s.ticks >= m.replay.length)) {
      const step = advance(m, s);
      events |= step.events;
      ({ left, right } = step);
      s = step.after;
      m.acc -= TICK;
    }
    if (events & 8) { court.flash(); court.reset(); blip(150, 0.22); }
    else if (events & 16) blip(880, 0.12);
    else if (events & 2) blip(440);
    else if (events & 5) blip(260, 0.04);
    cabinet?.lean(left, right || (s.vx > 0 ? Math.sign(s.y - s.rightY) : 0));
    if (m.replay) $('#scrub').value = s.ticks;
  }
  if (m.replay) {
    const t = x => `${Math.floor(x / 7200)}:${String(Math.floor(x / 120) % 60).padStart(2, '0')}`;
    $('#clock').textContent = `${t(s.ticks)} / ${t(m.replay.length)}`;
  }
  court.draw(s, { ...m.info, banner: m.count > 0 && !m.over ? (m.count > 0.5 ? 'READY' : 'GO') : '' });
  cabinet?.update();
  if (!m.over && (s.winner || (m.replay && s.ticks >= m.replay.length))) finish(s);
}

// ---------------------------------------------------------------- menus
const describe = s => `${LEVELS[s.level]}, ${ARENAS[s.arena].toLowerCase()}${s.spin ? ', spin' : ''}${s.bonuses ? ', bonuses' : ''}, first to ${s.target}`;
const unlocked = i => i === 0 || record.beaten[LADDER[i - 1].id] || record.beaten[LADDER[i].id];

function menus() {
  const nextUp = LADDER.find((r, i) => unlocked(i) && !record.beaten[r.id]) || LADDER.at(-1);
  $('#quick-next').textContent = `Play ${nextUp.rival}`;
  $('#quick-next').onclick = () => start(nextUp.id);
  const d = daily();
  $('#ladder-list').replaceChildren(...LADDER.map((r, i) => h('li', { class: record.beaten[r.id] ? 'beaten' : unlocked(i) ? '' : 'locked' },
    h('span', { class: 'rank' }, String(i + 1)),
    h('h3', {}, r.rival),
    h('p', {}, unlocked(i) ? r.note : `Beat ${LADDER[i - 1].rival} to unlock.`),
    h('small', {}, describe(r)),
    h('p', { class: 'done' }, record.beaten[r.id] ? `Beaten, best ${record.beaten[r.id]}` : ''),
    h('button', { class: 'btn small', disabled: !unlocked(i), 'aria-label': `Play ${r.rival}`, onclick: () => start(r.id) }, 'Play'))));
  $('#daily').replaceChildren(...[h('p', {}, `The same court and serves for everyone on ${today()} (UTC): ${describe(d)}.`),
    record.daily[today()] ? h('p', { class: 'done' }, `Your best today: ${record.daily[today()]}`) : null].filter(Boolean));
  $('#record').replaceChildren(h('dl', { class: 'tally' }, [['Matches', record.matches], ['Won', record.wins], ['Lost', record.losses], ['Longest rally', record.bestRally]]
    .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v))))));
}

function freePlay() {
  const form = $('#free');
  form.append(
    h('div', { class: 'pair' },
      field('Level', { name: 'level', value: '1', options: LEVELS.map((l, i) => [String(i), l]) }),
      field('Court', { name: 'arena', value: '0', options: ARENAS.map((a, i) => [String(i), a]) })),
    field('Play to', { name: 'target', value: '7', options: [['3', '3 points'], ['5', '5 points'], ['7', '7 points'], ['11', '11 points']] }),
    h('div', { class: 'checks' }, ...[['spin', 'Spin'], ['bonuses', 'Bonuses'], ['guide', 'Practice aim line']].map(([name, label]) => h('label', {}, h('input', { type: 'checkbox', name }), label))),
    h('div', { class: 'row' }, [['free', 'Play computer'], ['two', 'Two players'], ['watch', 'Watch']].map(([kind, label]) =>
      h('button', { class: 'btn small', type: 'button', onclick: () => {
        const v = Object.fromEntries(new FormData(form));
        start(kind, { level: Number(v.level), arena: Number(v.arena), target: Number(v.target), spin: 'spin' in v, bonuses: 'bonuses' in v, guide: 'guide' in v });
      } }, label))));
}

function tournament() {
  const box = $('#cup');
  if (!cup) {
    const error = h('p', { class: 'form-error', role: 'alert' });
    return box.replaceChildren(h('form', {
      onsubmit(e) {
        e.preventDefault();
        const data = new FormData(e.target);
        try { cup = createCup(data.getAll('player'), Number(data.get('target'))); } catch (err) { error.textContent = err.message; return; }
        store('pong-cup', cup);
        tournament();
      },
    },
      h('p', {}, 'Two to eight people, one keyboard or two gamepads. The bracket is drawn at random; byes are filled in for you.'),
      h('div', { class: 'names' }, Array.from({ length: 8 }, (_, i) => h('input', { name: 'player', maxlength: '14', placeholder: `Player ${i + 1}`, 'aria-label': `Player ${i + 1}`, autocomplete: 'off' }))),
      h('div', { class: 'row' }, field('Each game to', { name: 'target', value: '5', options: [['3', '3 points'], ['5', '5 points'], ['7', '7 points'], ['11', '11 points']] }),
        h('button', { class: 'btn primary', type: 'submit' }, 'Draw the bracket')), error));
  }
  const next = nextGame(cup), winner = champion(cup);
  box.replaceChildren(
    winner ? h('p', { class: 'champion' }, `${winner} takes the tournament.`)
      : h('div', { class: 'row' }, h('p', { class: 'up-next' }, `Up next, ${roundName(cup, next.round).toLowerCase()}: ${next.a} against ${next.b}.`),
        h('button', { class: 'btn primary', onclick: () => start('cup', { level: 1, arena: 0, spin: false, bonuses: false, target: cup.target, names: [next.a, next.b], round: next.round, index: next.index }) }, 'Play this game')),
    h('div', { class: 'bracket' }, cup.rounds.map((games, r) => h('div', { class: 'round' }, h('h3', {}, roundName(cup, r)),
      games.map(g => h('ol', { class: next && next.a === g.a && next.b === g.b ? 'match live' : 'match' }, ['a', 'b'].map((side, i) =>
        h('li', { class: g.winner && g.winner === g[side] ? 'won' : '' }, h('span', {}, g[side] || (g.winner ? 'Bye' : 'To be decided')), h('b', {}, g.score ? String(g.score[i]) : '')))))))),
    h('button', { class: 'btn small', onclick: () => { cup = null; localStorage.removeItem('pong-cup'); tournament(); } }, 'New tournament'));
}

function showReport(report, names, title) {
  $('#report-title').textContent = title;
  $('#report').replaceChildren(reportView(report, names));
}

function history() {
  const list = loadHistory();
  $('#history').replaceChildren(list.length ? h('ul', { class: 'history' }, list.map(m => h('li', {},
    h('div', {}, h('b', {}, m.title), h('small', {}, `${new Date(m.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, ${describe(m.setup)}`)),
    h('div', { class: 'row' },
      h('button', { class: 'btn small', onclick: () => {
        try { watch({ ...m, ticks: readTape(m.tape) }); } catch (e) { toast(e.message, 'bad'); }
      } }, 'Watch'),
      h('button', { class: 'btn small', onclick: () => { showReport(m.report, m.names, m.title); $('#report').scrollIntoView({ behavior: reduced(), block: 'nearest' }); } }, 'Sheet')))))
    : h('p', { class: 'muted' }, 'Your last twelve matches are kept on this device, ready to watch again.'));
}

// A link that opens one leaderboard replay (read again at start up).
async function copyReplay(id) {
  const url = `${location.origin}${location.pathname}#replay=${id}`;
  try { await navigator.clipboard.writeText(url); toast('Replay link copied'); } catch { window.prompt('Copy this replay link', url); }
}

async function watchScore(id) {
  try {
    const r = await api(`replay?id=${encodeURIComponent(id)}`);
    const setup = boardSetup(r.board, r.day);
    if (!setup) throw new Error('That replay is from a court that no longer exists.');
    watch({ setup, seed: r.seed, mode: 1, names: [r.name, LADDER.find(x => x.id === r.board)?.rival || 'Daily'], title: `${r.name}, ${r.points} points`, ticks: readVerified(r.inputs), share: id });
    $('#play').scrollIntoView({ behavior: reduced(), block: 'start' });
  } catch (e) { toast(e.message, 'bad'); }
}

async function leaderboard() {
  const box = $('#board'), mine = board;
  const select = h('select', { 'aria-label': 'Leaderboard', onchange: e => { board = e.target.value; leaderboard(); } },
    [['daily', 'Today\u2019s court'], ...LADDER.map(r => [r.id, r.rival])].map(([v, l]) => h('option', { value: v, selected: v === board }, l)));
  try {
    const data = await api(`board?board=${mine}`);
    if (mine !== board) return;
    const rows = [...data.rows, ...(data.you ? [data.you] : [])];
    box.replaceChildren(select, rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['#', 'Player', 'Score', 'Points', 'Replay'].map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(r => h('tr', { class: r.you ? 'you' : null }, h('td', {}, String(r.rank)), h('td', {}, r.name), h('td', {}, `${r.left_score}-${r.right_score}`), h('td', {}, String(r.points)),
        h('td', {}, r.replay ? h('div', { class: 'row' }, h('button', { class: 'btn small', 'aria-label': `Watch ${r.name}'s run`, onclick: () => watchScore(r.score) }, 'Watch'),
          h('button', { class: 'btn small', 'aria-label': `Copy a link to ${r.name}'s run`, onclick: () => copyReplay(r.score) }, 'Copy link')) : '')))))
      : h('p', { class: 'muted' }, 'No scores here yet. Sign in, win a ranked match and yours is the first.'),
    h('p', { class: 'muted' }, `The server replays each match before a score counts.${mine === 'daily' ? ' Replays of today\u2019s court open tomorrow, so nobody can copy a run.' : ''}`));
  } catch (e) { box.replaceChildren(select, h('p', { class: 'muted' }, e.message)); }
}

// ---------------------------------------------------------------- service menu
function applySettings() {
  sound.volume = settings.volume / 100;
  court.options.scanlines = !cabinet && settings.scanlines;
  cabinet?.picture(settings);
  const k = settings.keys;
  $('#keys').textContent = `Player one: ${keyName(k.up1)} and ${keyName(k.down1)}. Player two: ${keyName(k.up2)} and ${keyName(k.down2)}. ${keyName(k.pause)} or Escape pauses. You can also drag on the screen or use a gamepad.`;
}
function serviceMenu() {
  const change = (name, value) => { settings = { ...settings, [name]: value }; saveSettings(settings); applySettings(); };
  const names = gamepads().map((_, i) => `player ${i ? 'two' : 'one'}`);
  $('#service-body').replaceChildren(
    h('div', {}, h('h3', {}, 'Controls'), h('table', { class: 'binds' }, h('tbody', {}, ACTIONS.map(([id, label]) => h('tr', {}, h('th', { scope: 'row' }, label),
      h('td', {}, h('button', { class: 'btn small', 'aria-label': `Change the key for ${label}`, onclick: () => { binding = id; serviceMenu(); } }, binding === id ? 'Press a key' : keyName(settings.keys[id]))))))),
      h('p', { class: 'muted' }, names.length ? `Gamepad connected: ${names.slice(0, 2).join(' and ')}. Stick or D-pad moves, Start pauses.` : 'No gamepad detected. Plug one in and press any button on it.')),
    h('div', {}, h('h3', {}, 'Picture and sound'),
      [['scanlines', 'Scanlines'], ['curve', 'Curved tube'], ['glow', 'Phosphor glow']].map(([id, label]) =>
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: settings[id], onchange: e => change(id, e.target.checked) }), label)),
      h('label', { class: 'field' }, h('span', {}, 'Volume'), h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(settings.volume), onchange: e => { unlockSound(); change('volume', Number(e.target.value)); blip(440, 0.1); } })),
      h('button', { class: 'btn small', onclick: () => { settings = structuredClone(DEFAULTS); saveSettings(settings); applySettings(); serviceMenu(); } }, 'Factory settings')));
  applySettings();
}
addEventListener('gamepadconnected', serviceMenu);
addEventListener('gamepaddisconnected', serviceMenu);

// ---------------------------------------------------------------- start up
async function signedIn(u) {
  user = u;
  $('#account').textContent = u.name;
  try {
    const { beaten } = await api('progress');
    for (const [k, v] of Object.entries(beaten)) record.beaten[k] = Math.max(v, record.beaten[k] || 0);
    remember();
  } catch { /* the device record still works */ }
  menus();
  leaderboard();
}

async function setView(three) {
  cabinet?.destroy();
  cabinet = null;
  $('#view').disabled = true;
  if (three) {
    stage.classList.add('loading');
    try {
      stage.classList.add('three');
      cabinet = await createCabinet(stage, flat, pointer);
      cabinet.play(Boolean(match));
    } catch (e) {
      console.warn('3D cabinet unavailable:', e.message);
      three = false;
      $('#view').hidden = true;
    }
    stage.classList.remove('loading');
  }
  stage.classList.toggle('three', three);
  stage.classList.toggle('flat', !three);
  $('#view').disabled = false;
  $('#view').textContent = three ? 'Flat screen' : '3D cabinet';
  $('#view').setAttribute('aria-pressed', String(!three));
  applySettings();
}

// A match does not carry on where nobody can see it.
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  // The first second is left alone: the page may still be scrolling to the screen.
  if (!visible && match && !match.over && !match.paused && performance.now() - match.began > 1000) pause();
}).observe(stage);
$('#view').addEventListener('click', () => { const three = !cabinet; store('pong-view', three ? '3d' : 'flat'); setView(three); });
const soundButton = $('#sound');
const showSound = () => { soundButton.textContent = sound.on ? 'Sound on' : 'Sound off'; soundButton.setAttribute('aria-pressed', String(sound.on)); };
soundButton.addEventListener('click', () => { sound.on = !sound.on; localStorage.setItem('pong-sound', sound.on ? 'on' : 'off'); unlockSound(); showSound(); });
$('#pause').addEventListener('click', pause);
$('#quit').addEventListener('click', leave);
$('#speed').addEventListener('change', e => { if (match) match.speed = Number(e.target.value); e.target.blur(); });
$('#scrub').addEventListener('input', e => { if (match?.replay) seek(Number(e.target.value)); });
$('#quick-daily').addEventListener('click', () => start('daily'));
$('#quick-two').addEventListener('click', () => start('two', { level: 1, arena: 0, spin: false, bonuses: false, target: 7 }));
$('#daily-play').addEventListener('click', () => start('daily'));
$('#account').addEventListener('click', () => {
  if (offline) return toast(offline, 'bad');
  if (user) return accountDialog(api, user, () => { user = null; $('#account').textContent = 'Sign in'; leaderboard(); });
  authDialog(api, signedIn, 'Sign in to put ranked scores on the leaderboard. The name you choose is shown there. No email needed.');
});

await document.fonts.ready;
court.title();
showSound();
menus();
freePlay();
tournament();
history();
showReport(loadHistory()[0]?.report || newReport(), loadHistory()[0]?.names || ['You', 'Rival'], loadHistory()[0]?.title || 'Last match');
serviceMenu();
requestAnimationFrame(loop);
leaderboard();
api('me').then(d => d.user && signedIn(d.user), e => { offline = e.message; });
await setView(read('pong-view') !== 'flat');
const shared = /^#replay=(\d{1,9})$/.exec(location.hash);
if (shared) watchScore(shared[1]);
else if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
