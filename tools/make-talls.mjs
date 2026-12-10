// Swaps some levels for ones with a tall bottle. Nate (Dec 10): "add some tall
// ones once in a while with equal amount of fluid to fill it", sizes that vary,
// sometimes together with cabinets. Levels 13, 21, 29, ... (every 8th) get a
// tall bottle that holds 5, 6 or 7 layers, and the board has exactly that much
// of one color. From level 101, every fourth of them has two tall bottles.
// Where a tall level also has cabinets (21, 45, 69, ...), the first cabinet's
// lock is the tall bottle's color. Like every level, it starts full to the
// brim plus two empty bottles, solves without an extra bottle, and stays an
// easy pour-and-match for a casual player.
// Run after gen-levels.mjs, stuck-levels.mjs and make-cabinets.mjs, then
// make-pars.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { CAP, isDone, setBoard, capsFor, pour, isSolved } from '../js/rules.js';
import { solve } from '../js/solver.js';
import { casualRate } from './casual.mjs';
import { LEVELS } from '../js/levels.js';
import { CABINETS } from '../js/cabinets.js';

let seed = 20261211;
function rnd() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const SIZES = [6, 5, 7, 6, 7, 5];
function sizesFor(n, j, k) {
  const a = j < 2 ? 5 : SIZES[j % SIZES.length];
  if (n >= 101 && j % 4 === 3 && k >= 5) return [a, a === 5 ? 6 : 5];
  return [a];
}
// k colors; colors 0..sizes.length-1 are the tall ones. Tall bottles sit in
// the middle of the row of filled bottles.
function deal(k, sizes) {
  const all = [];
  for (let c = 0; c < k; c++) for (let i = 0; i < (sizes[c] || CAP); i++) all.push(c);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const lens = [];
  for (let c = sizes.length; c < k; c++) lens.push(CAP);
  const mid = Math.floor(lens.length / 2);
  lens.splice(mid, 0, ...sizes);
  const tubes = [];
  let p = 0;
  for (const L of lens) { tubes.push(all.slice(p, p + L)); p += L; }
  // shuffle color numbers so the tall color isn't always the same letter
  const perm = [...Array(k).keys()];
  for (let i = k - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const t = tubes.map((x) => x.map((c) => perm[c]));
  t.push([], []);
  return { t, tall: sizes.map((_, c) => perm[c]) };
}
function okDeal(t) {
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (!x.length) continue;
    if (isDone(x, i)) return false;
    for (let a = 0; a + 2 < x.length; a++) if (x[a] === x[a + 1] && x[a] === x[a + 2]) return false;
  }
  return true;
}
function band(n) {
  if (n % 5 === 0 && n % 10 !== 0) return [0.9, 1];
  return [0.6, 1];
}

const sols = JSON.parse(readFileSync(new URL('../test/solutions.json', import.meta.url)));
const levels = LEVELS.slice();
const cabinets = JSON.parse(JSON.stringify(CABINETS));
const L = 'abcdefghij';
const report = [];
let j = 0;
for (let n = 13; n <= levels.length; n += 8, j++) {
  const k = levels[n - 1].split('.').length;
  const sizes = sizesFor(n, j, k);
  const [lo, hi] = band(n);
  const cabList = cabinets[n] || [];
  let pick = null, fallback = null, tries = 0;
  while (!pick) {
    tries++;
    const { t, tall } = deal(k, sizes);
    const caps = capsFor(t);
    setBoard(caps, t);
    if (!okDeal(t)) continue;
    const p = casualRate(t, 80, rnd);
    if (p.rate === 0 || p.avg > 30) continue;
    // with cabinets, the first lock is the tall color; the rest are colors the
    // casual win finishes early
    let cabs = null;
    if (cabList.length) {
      const order = [];
      const s = t.map((x) => x.slice());
      for (const [a, b] of p.best) { pour(s, a, b); if (isDone(s[b], b) && !order.includes(s[b][0])) order.push(s[b][0]); }
      const locks = [tall[0], ...order.filter((c) => c !== tall[0])].slice(0, cabList.length);
      if (locks.length < cabList.length) continue;
      cabs = cabList.map((c, q) => ({ lock: locks[q], fill: c.fill.map((f) => f.map(() => k + q)) }));
      // the full board with locked cabinets must still solve
      const full = t.map((x) => x.slice());
      const locked = cabs.map((c) => { const i = full.length; c.fill.forEach((f) => full.push(f.slice())); return { lock: c.lock, idx: [i, i + 1] }; });
      setBoard(capsFor(full), full);
      const r = solve(full, { locks: locked });
      setBoard(caps, t);
      if (!r) continue;
    }
    const cand = { t, p, cabs, tall };
    const mid = (lo + hi) / 2;
    if (!fallback || Math.abs(p.rate - mid) < Math.abs(fallback.p.rate - mid)) fallback = cand;
    if (p.rate >= lo && p.rate <= hi) pick = cand;
    if (tries > 600 && fallback) pick = fallback;
  }
  setBoard(capsFor(pick.t), pick.t);
  if (!solve(pick.t)) throw new Error('no solve ' + n);
  levels[n - 1] = pick.t.filter((x) => x.length).map((x) => x.map((c) => L[c]).join('')).join('.');
  sols[n - 1] = pick.p.best;
  if (pick.cabs) cabinets[n] = pick.cabs;
  report.push(n + ':' + sizes.join('+') + (pick.cabs ? 'c' + pick.cabs.length : '') + '@' + pick.p.rate.toFixed(2));
}
setBoard(null);

const src = readFileSync(new URL('../js/levels.js', import.meta.url), 'utf8');
const head = src.slice(0, src.indexOf('export const LEVELS'));
writeFileSync(new URL('../js/levels.js', import.meta.url), head.replace('every level adds two empty tubes.', 'every level adds two empty tubes.\n// A tube longer than four letters is a tall bottle of that size\n// (tools/make-talls.mjs).') + 'export const LEVELS = ' + JSON.stringify(levels) + ';\n');
writeFileSync(new URL('../test/solutions.json', import.meta.url), JSON.stringify(sols));
writeFileSync(new URL('../js/cabinets.js', import.meta.url),
  '// Generated by tools/make-cabinets.mjs (tall levels by tools/make-talls.mjs). Locked cabinets per level number.\n' +
  'export const CABINETS = ' + JSON.stringify(cabinets) + ';\n');
console.log(report.join(' '));
console.log('tall levels', report.length);
