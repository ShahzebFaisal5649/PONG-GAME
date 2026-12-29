// What happened in a match, point by point, and the printed score sheet shown after it.
import { h } from './ui.js';

export const newReport = () => ({ points: [], travel: [0, 0] });

// Call once per tick with the state before and after it.
export function track(report, before, after) {
  report.travel[0] += Math.abs(after.leftY - before.leftY);
  report.travel[1] += Math.abs(after.rightY - before.rightY);
  const left = after.leftScore > before.leftScore;
  if (left || after.rightScore > before.rightScore)
    report.points.push({ by: left ? 0 : 1, rally: before.rally, y: Math.round(before.y), t: after.ticks });
}

export function summary(report) {
  const p = report.points;
  const streak = [0, 0];
  let run = 0;
  p.forEach((point, i) => {
    run = i && p[i - 1].by === point.by ? run + 1 : 1;
    streak[point.by] = Math.max(streak[point.by], run);
  });
  return {
    longest: p.reduce((m, x) => Math.max(m, x.rally), 0),
    average: p.length ? p.reduce((m, x) => m + x.rally, 0) / p.length : 0,
    aces: [0, 1].map(side => p.filter(x => x.by === side && x.rally === 0).length),
    streak,
    travel: report.travel.map(v => v / 560),  // in court heights
  };
}

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...children) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

export function reportView(report, names) {
  if (!report.points.length) return h('p', { class: 'muted' }, 'Play a match to see its score sheet here.');
  const s = summary(report), n = report.points.length;
  // One bar per point: height is the rally, above the line for the left player, below for the right.
  const w = 640, mid = 70, step = Math.min(34, (w - 20) / n), top = Math.max(4, s.longest);
  const bars = svg('svg', { viewBox: `0 0 ${w} 140`, role: 'img', class: 'chart', 'aria-label': `Rally length of each point. Above the line: ${names[0]} scored. Below: ${names[1]} scored.` },
    svg('line', { x1: 0, x2: w, y1: mid, y2: mid, class: 'axis' }),
    ...report.points.map((p, i) => {
      const tall = 4 + (p.rally / top) * 58;
      return svg('rect', { x: 10 + i * step + 2, width: Math.max(3, step - 4), y: p.by ? mid + 1 : mid - 1 - tall, height: tall, class: p.by ? 'b' : 'a' },
        svg('title', {}, `Point ${i + 1}: ${names[p.by]} scored after ${p.rally} returns`));
    }));
  const goal = side => {  // where this side's goal was beaten, top to bottom of the court
    const lost = report.points.filter(p => p.by !== side);
    return h('figure', { class: 'goal' },
      svg('svg', { viewBox: '0 0 60 140', role: 'img', 'aria-label': `Where ${names[side]} was beaten: ${lost.length} points` },
        svg('rect', { x: 20, y: 0, width: 20, height: 140, class: 'mouth' }),
        ...lost.map(p => svg('circle', { cx: 30, cy: Math.max(5, Math.min(135, p.y / 4)), r: 5, class: side ? 'b' : 'a' }))),
      h('figcaption', {}, `${names[side]} beaten here`));
  };
  const row = (label, a, b) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, a), h('td', {}, b));
  return h('div', { class: 'sheet' },
    h('div', { class: 'charts' }, goal(0),
      h('figure', {}, bars, h('figcaption', {}, `Rally length per point. Up: ${names[0]} scored. Down: ${names[1]} scored.`)), goal(1)),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, names[0]), h('th', {}, names[1]))),
      h('tbody', {},
        row('Points', report.points.filter(p => p.by === 0).length, report.points.filter(p => p.by === 1).length),
        row('Serves not returned', s.aces[0], s.aces[1]),
        row('Best run of points', s.streak[0], s.streak[1]),
        row('Paddle travel (court heights)', s.travel[0].toFixed(1), s.travel[1].toFixed(1)))),
    h('p', { class: 'muted' }, `Longest rally ${s.longest}, average ${s.average.toFixed(1)} returns.`));
}
