// Locked cabinets on levels 9, 15, 21, ... (every 6th, between the stuck
// levels): one cabinet until level 100, two until 250, three after that.
// Each cabinet hides two bottles. Finishing a bottle of the lock's color
// opens it. Nate (Dec 10): one color that fills itself is a free bottle, too
// easy. So the hidden bottles hold 4 layers of mixed colors that belong with
// the rest of the level, and you need them to finish other bottles. Each
// cabinet adds one new color to the level; its layers are spread over the
// main bottles and the hidden ones. The lock color is never inside a cabinet,
// so it can always be finished first. On a tall-bottle level the first lock
// is the tall bottle's color when that still plays easily.
// Rewrites those levels in js/levels.js, writes js/cabinets.js and their
// stored wins. Run after make-talls.mjs, then make-pars.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { LEVELS } from '../js/levels.js';
import { CAP, isDone, setBoard, capsFor } from '../js/rules.js';
import { solve } from '../js/solver.js';
import { casualRate } from './casual.mjs';

let seed = 20261212;
function rnd() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function okTube(x, i) {
  if (!x.length) return true;
  if (isDone(x, i)) return false;
  for (let a = 0; a + 2 < x.length; a++) if (x[a] === x[a + 1] && x[a] === x[a + 2]) return false;
  return true;
}

const sols = JSON.parse(readFileSync(new URL('../test/solutions.json', import.meta.url)));
const levels = LEVELS.slice();
const out = {};
const L = 'abcdefghij';
const rates = [];
let total = 0;
for (let n = 9; n <= levels.length; n += 6) {
  if (n % 6 === 0) continue;
  // the level's shape: main bottles (one per color, tall ones longer)
  const lens = levels[n - 1].split('.').map((x) => x.length);
  // a tall-bottle level keeps to two cabinets, so it still plays easily
  const count = Math.min(n < 100 ? 1 : n < 250 ? 2 : 3, lens.some((x) => x > CAP) ? 2 : 3);
  const k = lens.length;
  const sizes = lens.slice(); // color c has sizes[c] layers
  for (let q = 0; q < count; q++) sizes.push(CAP);
  const tallColor = lens.findIndex((x) => x > CAP);
  const band = n % 5 === 0 && n % 10 !== 0 ? [0.85, 1] : [0.55, 0.95];
  let pick = null, fallback = null, tries = 0;
  while (!pick) {
    tries++;
    // locks: base colors (the tall one first on tall levels)
    const base = shuffle([...Array(k).keys()].filter((c) => c !== tallColor));
    const locks = (tallColor >= 0 && tries < 1500 ? [tallColor, ...base] : base).slice(0, count);
    const units = [];
    sizes.forEach((sz, c) => { for (let i = 0; i < sz; i++) units.push(c); });
    shuffle(units);
    // cabinet layers come from colors that aren't locks
    const cabUnits = [];
    for (let q = 0; q < count; q++) {
      const pickU = [];
      for (let i = 0; i < units.length && pickU.length < 4; i++) {
        if (locks.includes(units[i])) continue;
        pickU.push(units.splice(i, 1)[0]); i--;
      }
      cabUnits.push(pickU);
    }
    // a cabinet must mix colors and never hold a whole color
    const bad = cabUnits.some((u) => {
      const cnt = {};
      u.forEach((c) => (cnt[c] = (cnt[c] || 0) + 1));
      return Object.keys(cnt).length < 2 || Object.entries(cnt).some(([c, m]) => m >= sizes[c]);
    });
    if (bad) continue;
    const t = [];
    let p = 0;
    for (const len of lens) { t.push(units.slice(p, p + len)); p += len; }
    t.push([], []);
    const cabs = cabUnits.map((u, q) => {
      const split = ((n - 3) / 6 + q) % 2 ? 3 : 2;
      return { lock: locks[q], fill: [u.slice(0, split), u.slice(split)] };
    });
    const full = t.map((x) => x.slice());
    const locked = cabs.map((c) => { const i = full.length; c.fill.forEach((f) => full.push(f.slice())); return { lock: c.lock, idx: [i, i + 1] }; });
    setBoard(capsFor(full), full);
    if (!full.every((x, i) => okTube(x, i))) continue;
    const r = casualRate(full, 80, rnd, locked);
    if (r.rate === 0 || r.avg > 34) continue;
    // the hidden bottles really matter: the win pours into or out of them
    const used = new Set(r.best.flat());
    if (!locked.every((c) => c.idx.some((i) => used.has(i)))) continue;
    if (!solve(full, { locks: locked })) continue;
    const cand = { t, cabs, r };
    const mid = (band[0] + band[1]) / 2;
    if (!fallback || Math.abs(r.rate - mid) < Math.abs(fallback.r.rate - mid)) fallback = cand;
    if (r.rate >= band[0] && r.rate <= band[1]) pick = cand;
    if (tries > 3000 && fallback) pick = fallback;
  }
  levels[n - 1] = pick.t.filter((x) => x.length).map((x) => x.map((c) => L[c]).join('')).join('.');
  out[n] = pick.cabs;
  sols[n - 1] = pick.r.best;
  rates.push(n + ':' + pick.r.rate.toFixed(2) + '/' + Math.round(pick.r.avg) + (tallColor >= 0 ? (pick.cabs[0].lock === tallColor ? 'T' : 't') : ''));
  total += pick.cabs.length;
}
setBoard(null);
const src = readFileSync(new URL('../js/levels.js', import.meta.url), 'utf8');
writeFileSync(new URL('../js/levels.js', import.meta.url), src.slice(0, src.indexOf('export const LEVELS')) + 'export const LEVELS = ' + JSON.stringify(levels) + ';\n');
writeFileSync(new URL('../test/solutions.json', import.meta.url), JSON.stringify(sols));
writeFileSync(new URL('../js/cabinets.js', import.meta.url),
  '// Generated by tools/make-cabinets.mjs. Locked cabinets per level number:\n' +
  '// lock color and the two hidden bottles (bottom layer first). A cabinet level\n' +
  "// string holds the level's main bottles only; its stored win uses the hidden ones.\n" +
  'export const CABINETS = ' + JSON.stringify(out) + ';\n');
console.log(rates.join(' '));
console.log('levels with cabinets', Object.keys(out).length, 'cabinets', total);
