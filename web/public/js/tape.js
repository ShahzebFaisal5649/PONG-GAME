// Records both paddles tick by tick so any match on this device can be watched again.
// The game is deterministic: the same setup, seed and inputs give the same match.
// A run is one letter (left and right direction together) followed by how many ticks it lasted.
export function recorder() {
  let done = '', last = -1, count = 0;
  const flush = () => { if (count) done += String.fromCharCode(97 + last) + count; };
  return {
    add(left, right) {
      const code = (left + 1) * 3 + (right + 1);
      if (code !== last) { flush(); last = code; count = 0; }
      count++;
    },
    text: () => (count ? done + String.fromCharCode(97 + last) + count : done),
  };
}

const MAX_TICKS = 120 * 60 * 20;
function expand(text, decode) {
  const ticks = [];
  const run = /([a-z])(\d{1,7})/y;
  while (run.lastIndex < text.length) {
    const found = run.exec(text);
    if (!found) throw new Error('That replay is damaged.');
    const pair = decode(found[1]), count = Number(found[2]);
    if (!pair || !count || ticks.length + count > MAX_TICKS) throw new Error('That replay is damaged.');
    for (let i = 0; i < count; i++) ticks.push(pair);
  }
  return ticks;
}
// Matches recorded on this device: both paddles.
export const readTape = text => expand(text, c => { const n = c.charCodeAt(0) - 97; return n >= 0 && n < 9 ? [Math.floor(n / 3) - 1, (n % 3) - 1] : null; });
// Leaderboard replays from the server: the left paddle only (the computer plays the right).
export const readVerified = text => expand(text, c => (c === 'u' ? [-1, 0] : c === 's' ? [0, 0] : c === 'd' ? [1, 0] : null));

export const HISTORY_SIZE = 12;
export function loadHistory(store = globalThis.localStorage) {
  try { const list = JSON.parse(store.getItem('pong-history')); return Array.isArray(list) ? list : []; } catch { return []; }
}
export function addHistory(entry, store = globalThis.localStorage) {
  const list = [entry, ...loadHistory(store)].slice(0, HISTORY_SIZE);
  // Drop the oldest until it fits, if the browser's storage is nearly full.
  while (list.length) {
    try { store.setItem('pong-history', JSON.stringify(list)); break; } catch { list.pop(); }
  }
  return list;
}
