// Menus, the fixed-step game loop, input, saved results and leaderboards. The rules
// themselves are the C++ game compiled to WebAssembly.
import createPong from './core/pong.js';
import { $, accountDialog, apiClient, authDialog, field, h, toast } from './ui.js';
import { ARENAS, LADDER, LEVELS, daily, matchArgs, today } from './rules.js';
import { createCourt } from './court.js';
import { createCabinet } from './cabinet.js';
import { blip, sound } from './sound.js';

const api = apiClient('pong-classic');
const stage = $('#stage'), overlay = $('#overlay'), status = $('#status');
const court = createCourt($('#court'));
const core = await createPong();
let user = null, offline = '', cabinet = null, match = null, board = 'daily', asked = 0;

const KEY = 'pong-classic';
const blank = () => ({ matches: 0, wins: 0, losses: 0, bestRally: 0, beaten: {}, daily: {} });
let record = blank();
try { record = { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* start afresh */ }
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(record)); } catch { /* storage blocked */ } };

// ---------------------------------------------------------------- input
const held = new Set();
const pad = [0];
const touches = new Map();  // pointer id -> { side, y }
const axis = (up, down) => (down.some(k => held.has(k)) ? 1 : 0) - (up.some(k => held.has(k)) ? 1 : 0);

function direction(side, paddleY) {
  const two = match.mode === 0;
  const keys = side === 0 ? axis(['KeyW', ...(two ? [] : ['ArrowUp'])], ['KeyS', ...(two ? [] : ['ArrowDown'])]) : axis(['ArrowUp'], ['ArrowDown']);
  if (keys) return keys;
  if (side === 0 && pad[0]) return pad[0];
  for (const t of touches.values()) if (t.side === side && Math.abs(t.y - paddleY) > 9) return t.y < paddleY ? -1 : 1;
  return 0;
}
function pointer(e, x, y) {
  if (y === undefined) return void touches.delete(e.pointerId);
  if (e.type === 'pointerdown') { touches.set(e.pointerId, { side: match?.mode === 0 && x > 450 ? 1 : 0, y }); e.target.setPointerCapture(e.pointerId); }
  else if (touches.has(e.pointerId)) touches.get(e.pointerId).y = y;
}
const flat = $('#court');
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
  flat.addEventListener(type, e => {
    const r = flat.getBoundingClientRect();
    if (type === 'pointerup' || type === 'pointercancel') return pointer(e);
    pointer(e, ((e.clientX - r.left) / r.width) * 900, ((e.clientY - r.top) / r.height) * 560);
  });
addEventListener('keydown', e => {
  if (!match || match.over || document.querySelector('dialog')) return;
  if (['ArrowUp', 'ArrowDown', 'Space', 'KeyW', 'KeyS', 'Escape'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && !e.repeat) return pause();
  if (e.code === 'Escape') return leave();
  held.add(e.code);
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

// kind: a ladder round, 'daily', 'free', 'two' or 'watch'
async function start(kind, custom) {
  const request = ++asked;
  const round = LADDER.find(r => r.id === kind);
  const setup = custom || round || daily();
  const mode = kind === 'two' ? 0 : kind === 'watch' ? 2 : 1;
  const ranked = Boolean(round) || kind === 'daily';
  let seed = kind === 'daily' ? setup.seed : Math.floor(Math.random() * 2 ** 31), ticket = null;
  end();
  status.textContent = 'Setting up the court';
  if (ranked && user) {
    try { ({ ticket, seed } = await api('ticket', { method: 'POST', body: { board: kind } })); }
    catch (e) { toast(`${e.message} This match will not be ranked.`, 'bad'); }
  }
  if (request !== asked) return;
  const rival = round ? round.rival : kind === 'daily' ? 'Daily' : 'Computer';
  match = {
    kind, custom, mode, setup, ticket, ranked, rival, paused: false, over: false, acc: 0, last: performance.now(), count: 1.6,
    game: new core.Match(...matchArgs(setup, seed, mode)),
    info: court.info(setup, mode === 0 ? 'PLAYER ONE' : mode === 2 ? 'MEDIUM' : 'YOU', mode === 0 ? 'PLAYER TWO' : rival.toUpperCase()),
  };
  court.reset();
  held.clear(); touches.clear();
  overlay.replaceChildren();
  stage.classList.add('playing');
  cabinet?.play(true);
  $('#controls').hidden = false;
  $('#pad').hidden = mode !== 1;
  $('#pause').textContent = 'Pause';
  $('#pause').hidden = false;
  status.textContent = mode === 0 ? 'Two players: W and S against the arrow keys.' : mode === 2 ? 'Watching the computer play itself.'
    : `${rival}. ${ticket ? 'Ranked match.' : ranked && !user ? 'Sign in to put your score on the leaderboard.' : 'Friendly match.'}`;
  if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  stage.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
}

function end() {
  match?.game.delete();
  match = null;
  stage.classList.remove('playing');
  cabinet?.play(false);
  cabinet?.lean(0, 0);
  $('#controls').hidden = true;
  $('#pad').hidden = true;
  overlay.replaceChildren();
}
function leave() {
  asked++;
  end();
  status.textContent = 'Pick a match to start.';
  court.title();
  cabinet?.update();
}
function pause() {
  if (!match || match.over) return;
  match.paused = !match.paused;
  held.clear();
  $('#pause').textContent = match.paused ? 'Resume' : 'Pause';
  if (match.paused) panel(h('h2', {}, 'Paused'), h('button', { class: 'btn primary', onclick: pause }, 'Resume'));
  else overlay.replaceChildren();
}

async function finish(s) {
  const m = match;
  m.over = true;
  $('#pause').hidden = true;
  held.clear(); touches.clear();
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
  const title = m.mode === 0 ? `Player ${won ? 'one' : 'two'} wins` : m.mode === 2 ? 'Match over' : won ? 'You win' : `${m.rival} wins`;
  status.textContent = `${title}, ${s.leftScore} to ${s.rightScore}.`;
  const note = h('p', { class: 'muted' }, m.mode === 1 ? `${points} points, longest rally ${s.bestRally}.` : `Longest rally ${s.bestRally}.`);
  const next = LADDER[LADDER.findIndex(r => r.id === m.kind) + 1];
  panel(h('h2', {}, title), h('p', {}, `${s.leftScore} : ${s.rightScore}`), note,
    h('div', { class: 'row' },
      won && m.mode === 1 && next && LADDER.some(r => r.id === m.kind) ? h('button', { class: 'btn primary', onclick: () => start(next.id) }, `Next: ${next.rival}`) : null,
      h('button', { class: 'btn', onclick: () => start(m.kind, m.custom) }, 'Play again'),
      h('button', { class: 'btn', onclick: leave }, 'Menu')));
  menus();
  if (m.ticket) {
    try {
      const out = await api('score', { method: 'POST', body: { ticket: m.ticket, inputs } });
      note.textContent = `${out.points} points, checked and saved to the leaderboard.`;
      board = m.kind;
      leaderboard();
    } catch (e) { note.textContent = e.message; }
  }
}

const TICK = 1 / 120;
function loop(now) {
  requestAnimationFrame(loop);
  if (!match) return;
  const elapsed = Math.min(0.1, (now - match.last) / 1000);
  match.last = now;
  let s = match.game.state();
  if (!match.paused && !match.over) {
    if (match.count > 0) match.count -= elapsed;
    else match.acc += elapsed;
    let events = 0, left = 0, right = 0;
    while (match.acc >= TICK && !s.winner) {
      left = match.mode === 2 ? 0 : direction(0, s.leftY);
      right = match.mode === 0 ? direction(1, s.rightY) : 0;
      events |= match.game.step(left, right);
      match.acc -= TICK;
      s = match.game.state();
    }
    if (events & 8) { court.flash(); court.reset(); blip(150, 0.22); }
    else if (events & 16) blip(880, 0.12);
    else if (events & 2) blip(440);
    else if (events & 5) blip(260, 0.04);
    cabinet?.lean(left, right || (s.vx > 0 ? Math.sign(s.y - s.rightY) : 0));
  }
  court.draw(s, { ...match.info, banner: match.count > 0 && !match.over ? (match.count > 0.5 ? 'READY' : 'GO') : '' });
  cabinet?.update();
  if (s.winner && !match.over) finish(s);
}

// ---------------------------------------------------------------- menus
const describe = s => `${LEVELS[s.level]}, ${ARENAS[s.arena].toLowerCase()}${s.spin ? ', spin' : ''}${s.bonuses ? ', bonuses' : ''}, first to ${s.target}`;

function menus() {
  $('#ladder').replaceChildren(...LADDER.map((r, i) => {
    const open = i === 0 || record.beaten[LADDER[i - 1].id] || record.beaten[r.id];
    return h('li', {},
      h('div', {}, h('b', {}, r.rival), h('small', {}, open ? r.note : `Beat ${LADDER[i - 1].rival} to unlock.`),
        record.beaten[r.id] ? h('span', { class: 'done' }, `Beaten, best ${record.beaten[r.id]}`) : null),
      h('button', { class: 'btn small', disabled: !open, 'aria-label': `Play ${r.rival}`, onclick: () => start(r.id) }, 'Play'));
  }));
  const d = daily();
  $('#daily').replaceChildren(...[h('p', { class: 'muted' }, `The same court and serves for everyone on ${today()} (UTC): ${describe(d)}.`),
    record.daily[today()] ? h('p', {}, `Your best today: ${record.daily[today()]}`) : null,
    h('button', { class: 'btn primary', onclick: () => start('daily') }, 'Play today\u2019s court')].filter(Boolean));
  $('#record').replaceChildren(
    h('table', {}, h('tbody', {}, [['Matches', record.matches], ['Won', record.wins], ['Lost', record.losses], ['Longest rally', record.bestRally]]
      .map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v)))))),
    h('p', { class: 'muted', style: 'margin-top:.5rem' }, 'Saved on this device.'));
}

function freePlay() {
  const form = $('#free');
  form.append(
    h('div', { class: 'pair' },
      field('Level', { name: 'level', value: '1', options: LEVELS.map((l, i) => [String(i), l]) }),
      field('Court', { name: 'arena', value: '0', options: ARENAS.map((a, i) => [String(i), a]) })),
    field('Play to', { name: 'target', value: '7', options: [['3', '3 points'], ['5', '5 points'], ['7', '7 points'], ['11', '11 points']] }),
    h('div', { class: 'checks' }, h('label', {}, h('input', { type: 'checkbox', name: 'spin' }), 'Spin'), h('label', {}, h('input', { type: 'checkbox', name: 'bonuses' }), 'Bonuses')),
    h('div', { class: 'row' }, [['free', 'Play computer'], ['two', 'Two players'], ['watch', 'Watch']].map(([kind, label]) =>
      h('button', { class: 'btn small', type: 'button', onclick: () => {
        const v = Object.fromEntries(new FormData(form));
        start(kind, { level: Number(v.level), arena: Number(v.arena), target: Number(v.target), spin: 'spin' in v, bonuses: 'bonuses' in v });
      } }, label))));
}

async function leaderboard() {
  const box = $('#board'), mine = board;
  const select = h('select', { 'aria-label': 'Leaderboard', onchange: e => { board = e.target.value; leaderboard(); } },
    [['daily', 'Today\u2019s court'], ...LADDER.map(r => [r.id, r.rival])].map(([v, l]) => h('option', { value: v, selected: v === board }, l)));
  try {
    const data = await api(`board?board=${mine}`);
    if (mine !== board) return;
    const rows = [...data.rows, ...(data.you ? [data.you] : [])];
    box.replaceChildren(select, rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['#', 'Player', 'Score', 'Points'].map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(r => h('tr', { class: r.you ? 'you' : null }, h('td', {}, String(r.rank)), h('td', {}, r.name), h('td', {}, `${r.left_score}-${r.right_score}`), h('td', {}, String(r.points))))))
      : h('p', { class: 'muted', style: 'margin-top:.5rem' }, 'No scores here yet.'),
    h('p', { class: 'muted', style: 'margin-top:.5rem' }, 'The server replays each match before a score counts.'));
  } catch (e) { box.replaceChildren(select, h('p', { class: 'muted', style: 'margin-top:.5rem' }, e.message)); }
}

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

// ---------------------------------------------------------------- start up
async function setView(three) {
  cabinet?.destroy();
  cabinet = null;
  if (three) {
    try {
      stage.classList.add('three');
      cabinet = await createCabinet(stage, $('#court'), pointer);
      cabinet.play(Boolean(match));
    } catch (e) {
      console.warn('3D cabinet unavailable:', e.message);
      three = false;
      $('#view').hidden = true;
    }
  }
  stage.classList.toggle('three', three);
  stage.classList.toggle('flat', !three);
  $('#view').textContent = three ? 'Flat screen' : '3D cabinet';
  $('#view').setAttribute('aria-pressed', String(!three));
}

$('#view').addEventListener('click', () => { const three = !cabinet; localStorage.setItem('pong-view', three ? '3d' : 'flat'); setView(three); });
const soundButton = $('#sound');
const showSound = () => { soundButton.textContent = sound.on ? 'Sound on' : 'Sound off'; soundButton.setAttribute('aria-pressed', String(sound.on)); };
soundButton.addEventListener('click', () => { sound.on = !sound.on; localStorage.setItem('pong-sound', sound.on ? 'on' : 'off'); showSound(); });
$('#pause').addEventListener('click', pause);
$('#quit').addEventListener('click', leave);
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
await setView(localStorage.getItem('pong-view') !== 'flat');
requestAnimationFrame(loop);
leaderboard();
api('me').then(d => d.user && signedIn(d.user), e => { offline = e.message; });
