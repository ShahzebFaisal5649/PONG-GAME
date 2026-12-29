// Draws a match onto the 900x560 canvas that is both the flat view and the cabinet's tube.
import { ARENAS } from './rules.js';

const BLACK = '#050805', GREEN = '#39ff6a', SOFT = '#1c8a3a', FAINT = '#0f4a20', RIVAL = '#e6dcc0';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const tube = size => `${size}px 'VT323', ui-monospace, monospace`;

// Where the ball would travel if nothing but the walls got in the way (practice guide).
export function path(s, face = s.vx > 0 ? 858 - 9 : 42 + 9) {
  const out = [[s.x, s.y]];
  let { x, y, vx, vy } = s;
  for (let bounces = 0; vx && bounces < 6; bounces++) {
    const toFace = (face - x) / vx, toWall = vy ? ((vy > 0 ? 551 : 9) - y) / vy : Infinity;
    if (toFace < 0) break;
    const t = Math.min(toFace, Math.max(0, toWall));
    x += vx * t; y += vy * t;
    out.push([x, y]);
    if (t === toFace) break;
    vy = -vy;
  }
  return out;
}

export function createCourt(canvas) {
  const g = canvas.getContext('2d');
  let trail = [], flash = 0;
  const options = { scanlines: false };  // the 3D tube draws its own
  const text = (s, x, y, size, colour = GREEN) => { g.font = tube(size); g.fillStyle = colour; g.textAlign = 'center'; g.fillText(s, x, y); };
  const clear = () => { g.fillStyle = BLACK; g.fillRect(0, 0, 900, 560); };
  const scanlines = () => {
    if (!options.scanlines) return;
    g.fillStyle = 'rgba(0,0,0,.28)';
    for (let y = 0; y < 560; y += 4) g.fillRect(0, y, 900, 2);
  };

  function title(blink = true) {
    clear();
    text('PONG', 450, 250, 230);
    text('C L A S S I C', 450, 330, 72, RIVAL);
    if (blink) text('PRESS PLAY', 450, 440, 54);
    text('FIVE RIVALS  -  DAILY COURT  -  TOURNAMENT NIGHT', 450, 512, 30, SOFT);
    scanlines();
  }

  function draw(s, info) {
    clear();
    if (flash > 0) { g.fillStyle = `rgba(57,255,106,${flash * 0.22})`; g.fillRect(0, 0, 900, 560); flash -= 0.08; }
    g.fillStyle = SOFT;
    g.fillRect(12, 2, 876, 3); g.fillRect(12, 555, 876, 3);
    for (let y = 12; y < 500; y += 32) g.fillRect(447, y, 6, 18);
    text(String(s.leftScore), 340, 100, 108);
    text(String(s.rightScore), 560, 100, 108, RIVAL);
    text(info.left, 190, 44, 30, SOFT);
    text(info.right, 710, 44, 30, SOFT);

    for (const b of s.blocks) {
      g.fillStyle = FAINT;
      g.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
      g.strokeStyle = GREEN; g.lineWidth = 3;
      g.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
    }
    if (s.token) {
      g.strokeStyle = GREEN; g.lineWidth = 3;
      g.strokeRect(s.tokenX - 16, s.tokenY - 16, 32, 32);
      text(['', 'W', 'S', '-'][s.token], s.tokenX, s.tokenY + 10, 34);
      text(['', 'WIDE PADDLE', 'SLOW BALL', 'SHRINK RIVAL'][s.token], s.tokenX, s.tokenY + 40, 22, SOFT);
    }
    if (info.guide && !info.banner) {
      g.strokeStyle = SOFT; g.lineWidth = 3; g.setLineDash([4, 12]);
      g.beginPath();
      path(s).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = GREEN;
    g.fillRect(30, s.leftY - s.leftH / 2, 12, s.leftH);
    g.fillStyle = RIVAL;
    g.fillRect(858, s.rightY - s.rightH / 2, 12, s.rightH);

    if (!calm()) {  // phosphor afterglow behind the ball
      trail.push([s.x, s.y]);
      if (trail.length > 9) trail.shift();
      trail.forEach(([x, y], i) => { if (Math.hypot(x - s.x, y - s.y) < 170) { g.fillStyle = `rgba(57,255,106,${(i / trail.length) * 0.35})`; g.fillRect(x - 8, y - 8, 16, 16); } });
    }
    g.fillStyle = '#d8ffe2';
    g.fillRect(s.x - 9, s.y - 9, 18, 18);
    text(`${info.arena.toUpperCase()}  -  FIRST TO ${info.target}  -  RALLY ${s.rally}`, 450, 540, 28, SOFT);
    if (info.tag) text(info.tag, 450, 148, 34, RIVAL);
    if (info.banner) {
      g.fillStyle = 'rgba(5,8,5,.86)';
      g.fillRect(0, 205, 900, 140);
      text(info.banner, 450, 302, 100);
    }
    scanlines();
  }

  return {
    options,
    title,
    draw,
    flash() { if (!calm()) flash = 1; },
    reset() { trail = []; flash = 0; },
    info: (setup, left, right) => ({ left, right, arena: ARENAS[setup.arena], target: setup.target }),
  };
}
