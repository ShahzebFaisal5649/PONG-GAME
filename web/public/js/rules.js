// Match setups shared by the browser and the server, so a submitted score is replayed with
// exactly the settings it was played with.
// mode: 1 = against the computer. level: 0 Easy, 1 Medium, 2 Hard. arena: 0 Open, 1 Posts, 2 Gate.
export const LEVELS = ['Easy', 'Medium', 'Hard'];
export const ARENAS = ['Open court', 'Posts', 'Sliding gate'];

export const LADDER = [
  { id: 'r1', rival: 'Rookie', note: 'Slow, and follows the ball where it is now.', level: 0, arena: 0, spin: false, bonuses: false, target: 5 },
  { id: 'r2', rival: 'Clerk', note: 'Reads the bounce off the walls.', level: 1, arena: 0, spin: false, bonuses: false, target: 5 },
  { id: 'r3', rival: 'Mason', note: 'Plays between two stone posts.', level: 1, arena: 1, spin: false, bonuses: true, target: 7 },
  { id: 'r4', rival: 'Spinner', note: 'Quick hands, and a court where shots curve.', level: 2, arena: 1, spin: true, bonuses: true, target: 7 },
  { id: 'r5', rival: 'Gatekeeper', note: 'The last rival: a moving gate, spin and bonuses.', level: 2, arena: 2, spin: true, bonuses: true, target: 7 },
];

export const today = () => new Date().toISOString().slice(0, 10);

export function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Everyone gets the same court and the same serves on a given (UTC) day.
export function daily(day = today()) {
  const n = hash(`pong:${day}`);
  return {
    id: 'daily', rival: 'Daily challenger', level: 1 + (n % 2), arena: (n >>> 3) % 3,
    spin: Boolean((n >>> 7) & 1), bonuses: Boolean((n >>> 9) & 1), target: 5, seed: n,
  };
}

export const setup = (board, day) => (board === 'daily' ? daily(day) : LADDER.find(r => r.id === board));
export const matchArgs = (s, seed, mode = 1) => [mode, s.level, s.arena, s.spin, s.bonuses, s.target, seed >>> 0];
