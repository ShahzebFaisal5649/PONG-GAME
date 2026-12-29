// Draws a match onto the 900x560 canvas that is both the flat view and the cabinet screen.
import { ARENAS } from './rules.js';

const INK = '#141210', CREAM = '#f4ecd8', ORANGE = '#ff6a35', TEAL = '#63c7b8', DIM = '#8d846f';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const slab = size => `${size}px 'Alfa Slab One', Georgia, serif`;
const mono = size => `600 ${size}px 'Plex Mono', monospace`;

export function createCourt(canvas) {
  const g = canvas.getContext('2d');
  let trail = [], flash = 0;
  const text = (s, x, y, font, colour = CREAM) => { g.font = font; g.fillStyle = colour; g.textAlign = 'center'; g.fillText(s, x, y); };

  function title() {
    g.fillStyle = INK;
    g.fillRect(0, 0, 900, 560);
    text('PONG', 450, 260, slab(150), ORANGE);
    text('CLASSIC', 450, 340, slab(62));
    text('FIVE RIVALS  ·  ONE DAILY COURT  ·  TWO PLAYERS', 450, 420, mono(22), DIM);
  }

  function draw(s, info) {
    g.fillStyle = INK;
    g.fillRect(0, 0, 900, 560);
    if (flash > 0) { g.fillStyle = `rgba(244,236,216,${flash * 0.25})`; g.fillRect(0, 0, 900, 560); flash -= 0.08; }
    g.fillStyle = '#4a443a';
    for (let y = 8; y < 560; y += 32) g.fillRect(447, y, 6, 18);
    text(String(s.leftScore), 340, 90, slab(72), ORANGE);
    text(String(s.rightScore), 560, 90, slab(72), TEAL);
    text(info.left, 200, 36, mono(18), DIM);
    text(info.right, 700, 36, mono(18), DIM);

    for (const b of s.blocks) {
      g.fillStyle = '#b9ad90';
      g.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
      g.fillStyle = INK;
      for (let y = b.y - b.h / 2 + 14; y < b.y + b.h / 2; y += 16) g.fillRect(b.x - b.w / 2, y, b.w, 2);
    }
    if (s.token) {
      g.strokeStyle = CREAM;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(s.tokenX, s.tokenY, 16, 0, Math.PI * 2);
      g.stroke();
      text(['', 'W', 'S', '-'][s.token], s.tokenX, s.tokenY + 7, mono(20));
      text(['', 'WIDE PADDLE', 'SLOW BALL', 'SHRINK RIVAL'][s.token], s.tokenX, s.tokenY + 36, mono(13), DIM);
    }
    g.fillStyle = ORANGE;
    g.fillRect(30, s.leftY - s.leftH / 2, 12, s.leftH);
    g.fillStyle = TEAL;
    g.fillRect(858, s.rightY - s.rightH / 2, 12, s.rightH);

    if (!calm()) {
      trail.push([s.x, s.y]);
      if (trail.length > 7) trail.shift();
      trail.forEach(([x, y], i) => { if (Math.hypot(x - s.x, y - s.y) < 140) { g.fillStyle = `rgba(244,236,216,${i / 22})`; g.fillRect(x - 7, y - 7, 14, 14); } });
    }
    g.fillStyle = CREAM;
    g.fillRect(s.x - 9, s.y - 9, 18, 18);
    text(`${info.arena.toUpperCase()}  ·  FIRST TO ${info.target}  ·  RALLY ${s.rally}`, 450, 542, mono(16), DIM);
    if (info.banner) {
      g.fillStyle = 'rgba(20,18,16,.82)';
      g.fillRect(0, 210, 900, 130);
      text(info.banner, 450, 296, slab(56), info.bannerColour || CREAM);
    }
  }

  return {
    title,
    draw,
    flash() { if (!calm()) flash = 1; },
    reset() { trail = []; flash = 0; },
    info: (setup, left, right) => ({ left, right, arena: ARENAS[setup.arena], target: setup.target }),
  };
}
