// Swaps every sixth level from 24 on for one where a casual player can get
// stuck, so buying an extra bottle is worth it. Nate (Dec 10): still quick,
// easy-feeling pours, but now and then a spot with no moves left.
// Every stuck spot found while testing a level must be finishable with one
// extra empty bottle. Run after gen-levels.mjs, then make-pars.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { CAP, isDone, isSolved, usefulMoves, pour, clone, topRun } from '../js/rules.js';
import { solve } from '../js/solver.js';
import { LEVELS } from '../js/levels.js';

let seed = 20261210;
function rnd() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function deal(colors) {
  const all = [];
  for (let c = 0; c < colors; c++) for (let i = 0; i < CAP; i++) all.push(c);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const tubes = [];
  for (let c = 0; c < colors; c++) tubes.push(all.slice(c * CAP, c * CAP + CAP));
  tubes.push([], []);
  return tubes;
}
function okDeal(tubes) {
  for (const t of tubes) {
    if (!t.length) continue;
    if (isDone(t)) return false;
    for (let i = 0; i + 2 < t.length; i++) if (t[i] === t[i + 1] && t[i] === t[i + 2]) return false;
  }
  return true;
}
// the same casual player as tools/casual.mjs, but it also keeps the spots
// where it truly ran out of moves
function play(start, runs) {
  let wins = 0, total = 0, best = null;
  const stuck = [];
  for (let r = 0; r < runs; r++) {
    const t = clone(start);
    let last = null;
    const moves = [];
    for (let steps = 0; steps < 200 && !isSolved(t); steps++) {
      const all = usefulMoves(t);
      if (!all.length) { stuck.push(clone(t)); break; }
      const ms = all.filter((m) => !(last && m[0] === last[1] && m[1] === last[0]));
      if (!ms.length) break;
      const score = (m) => {
        const d = t[m[1]];
        if (!d.length) return 1;
        let s = 3;
        if (d.length + m[2] === CAP && topRun(d) === d.length) s += 2;
        if (m[2] === topRun(t[m[0]])) s += 1;
        return s;
      };
      let pool = ms;
      if (rnd() > 0.15) { const b = Math.max(...ms.map(score)); pool = ms.filter((m) => score(m) === b); }
      const m = pool[Math.floor(rnd() * pool.length)];
      pour(t, m[0], m[1]);
      moves.push([m[0], m[1]]);
      last = m;
    }
    if (isSolved(t)) { wins++; total += moves.length; if (!best || moves.length < best.length) best = moves; }
  }
  return { rate: wins / runs, avg: wins ? total / wins : 0, best, stuck, runs };
}
const L = 'abcdefghij';
const sols = JSON.parse(readFileSync(new URL('../test/solutions.json', import.meta.url)));
const levels = [...LEVELS];
const picked = [];
for (let n = 24; n <= levels.length; n += 6) {
  let pick = null, tries = 0;
  while (!pick) {
    tries++;
    const colors = rnd() < 0.6 ? 5 : 6;
    const t = deal(colors);
    if (!okDeal(t)) continue;
    const p = play(t, 80);
    const stuckShare = p.stuck.length / p.runs;
    if (p.rate < 0.35 || p.rate > 0.7 || p.avg > 24 || stuckShare < 0.25) continue;
    // every stuck spot must be finishable with one more empty bottle
    const ok = p.stuck.every((s) => { const u = clone(s); u.push([]); return solve(u, { runs: 200 }) !== null; });
    if (!ok) continue;
    pick = { t, p, stuckShare };
  }
  levels[n - 1] = pick.t.filter((x) => x.length).map((x) => x.map((c) => L[c]).join('')).join('.');
  sols[n - 1] = pick.p.best;
  picked.push(n + ':' + pick.p.rate.toFixed(2) + '/' + pick.stuckShare.toFixed(2));
}
const src = readFileSync(new URL('../js/levels.js', import.meta.url), 'utf8');
const head = src.slice(0, src.indexOf('export const LEVELS'));
writeFileSync(new URL('../js/levels.js', import.meta.url), head + 'export const LEVELS = ' + JSON.stringify(levels) + ';\n');
writeFileSync(new URL('../test/solutions.json', import.meta.url), JSON.stringify(sols));
console.log(picked.length, 'levels (n:win rate/stuck share)', picked.slice(0, 12).join(' '));
