// Square-wave blips made in the browser; nothing to download.
let context;
export const sound = { on: localStorage.getItem('pong-sound') !== 'off' };
export function blip(frequency, length = 0.06, delay = 0) {
  if (!sound.on) return;
  try {
    context ??= new AudioContext();
    context.resume();
    const start = context.currentTime + delay, osc = context.createOscillator(), gain = context.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.05, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + length);
  } catch { /* audio is optional */ }
}
