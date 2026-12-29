// Square-wave blips made in the browser; nothing to download.
let context;
export const sound = { on: localStorage.getItem('pong-sound') !== 'off', volume: 0.6 };
export function blip(frequency, length = 0.06, delay = 0) {
  if (!sound.on || !sound.volume) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (context.state !== 'running') return;  // no click yet: the browser would queue the sounds
    const start = context.currentTime + delay, osc = context.createOscillator(), gain = context.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.09 * sound.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + length);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + length);
  } catch { /* audio is optional */ }
}
// Browsers allow audio only after the visitor has clicked or pressed a key.
export function unlockSound() {
  try { context ??= new AudioContext(); context.resume(); } catch { /* audio is optional */ }
}
