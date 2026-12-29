// Tournament night: a single-elimination bracket for two to eight people sharing one keyboard.
export function cleanNames(list) {
  const seen = new Set(), out = [];
  for (const raw of list) {
    let name = String(raw).trim().replace(/\s+/g, ' ').slice(0, 14);
    if (!name) continue;
    for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${name.slice(0, 11)} ${n}`;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

export function createCup(names, target = 5, random = Math.random) {
  const players = cleanNames(names);
  if (players.length < 2 || players.length > 8) throw new Error('A tournament needs two to eight players.');
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }
  let size = 2;
  while (size < players.length) size *= 2;
  const byes = size - players.length;
  // Each bye goes to its own first-round game, so no game is ever empty.
  const first = [];
  for (let i = 0, next = 0; i < size / 2; i++)
    first.push({ a: players[next++], b: i < byes ? null : players[next++], score: null, winner: null });
  const rounds = [first];
  for (let n = size / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, score: null, winner: null })));
  const cup = { target, rounds };
  first.forEach((game, i) => { if (game.b === null) { game.winner = game.a; advance(cup, 0, i); } });
  return cup;
}

function advance(cup, round, index) {
  const next = cup.rounds[round + 1];
  if (next) next[Math.floor(index / 2)][index % 2 ? 'b' : 'a'] = cup.rounds[round][index].winner;
}

export function nextGame(cup) {
  for (let r = 0; r < cup.rounds.length; r++) {
    const i = cup.rounds[r].findIndex(g => !g.winner && g.a && g.b);
    if (i >= 0) return { round: r, index: i, ...cup.rounds[r][i] };
  }
  return null;
}

export function record(cup, round, index, left, right) {
  const game = cup.rounds[round]?.[index];
  if (!game || game.winner || !game.a || !game.b || left === right) return cup;
  game.score = [left, right];
  game.winner = left > right ? game.a : game.b;
  advance(cup, round, index);
  return cup;
}

export const champion = cup => cup.rounds.at(-1)[0].winner;
export const roundName = (cup, r) => ['Final', 'Semi-finals', 'Quarter-finals'][cup.rounds.length - 1 - r];
