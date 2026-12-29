// The operator's "service menu": controls, sound and picture settings, saved on this device.
export const ACTIONS = [
  ['up1', 'Player one up'], ['down1', 'Player one down'],
  ['up2', 'Player two up'], ['down2', 'Player two down'], ['pause', 'Pause'],
];
export const DEFAULTS = {
  keys: { up1: 'KeyW', down1: 'KeyS', up2: 'ArrowUp', down2: 'ArrowDown', pause: 'Space' },
  volume: 60, scanlines: true, curve: true, glow: true,
};

export function loadSettings(store = globalThis.localStorage) {
  let saved = {};
  try { saved = JSON.parse(store.getItem('pong-settings')) || {}; } catch { /* use the defaults */ }
  return { ...DEFAULTS, ...saved, keys: { ...DEFAULTS.keys, ...saved.keys } };
}
export function saveSettings(settings, store = globalThis.localStorage) {
  try { store.setItem('pong-settings', JSON.stringify(settings)); } catch { /* storage blocked */ }
}

// Gives the key to one action; whichever action had it takes the old key, so none are doubled.
export function bindKey(keys, action, code) {
  const other = Object.keys(keys).find(a => keys[a] === code);
  const next = { ...keys, [action]: code };
  if (other && other !== action) next[other] = keys[action];
  return next;
}
export const keyName = code => code.replace(/^Key|^Digit/, '').replace(/^Arrow(\w+)/, '$1 arrow').replace(/^Numpad/, 'Numpad ').replace(/(Left|Right)$/, ' $1').trim();
