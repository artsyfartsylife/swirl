// Every level: right number of each color, no finished tube at the start,
// and the stored winning moves really finish it by the game's own rules.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LEVELS } from '../js/levels.js';
import { CAP, pour, pourCount, isSolved, isDone } from '../js/rules.js';
import { solve } from '../js/solver.js';

const sols = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url)));
assert.equal(LEVELS.length, 500);
let maxTubes = 0;
LEVELS.forEach((s, i) => {
  const t = s.split('.').map((x) => [...x].map((c) => c.charCodeAt(0) - 97));
  t.push([], []);
  maxTubes = Math.max(maxTubes, t.length);
  const counts = {};
  t.flat().forEach((c) => (counts[c] = (counts[c] || 0) + 1));
  Object.values(counts).forEach((n) => assert.equal(n, CAP, 'level ' + (i + 1)));
  assert.ok(t.every((x) => !isDone(x)), 'level ' + (i + 1) + ' starts with a finished tube');
  for (const [a, b] of sols[i]) {
    assert.ok(pourCount(t, a, b) > 0, 'bad move in level ' + (i + 1));
    pour(t, a, b);
  }
  assert.ok(isSolved(t), 'level ' + (i + 1) + ' not solved');
});
console.log('500 levels ok, most tubes', maxTubes);

// solver finds a way from the start of a sample of levels, and from a messy spot
for (const n of [1, 50, 150, 299]) {
  const t = LEVELS[n - 1].split('.').map((x) => [...x].map((c) => c.charCodeAt(0) - 97));
  t.push([], []);
  const t0 = Date.now();
  const res = solve(t);
  assert.ok(res && res.length, 'solver failed on ' + n);
  for (const [a, b] of res) pour(t, a, b);
  assert.ok(isSolved(t));
  console.log('solver level', n, res.length, 'moves', Date.now() - t0, 'ms');
}
// a dead end: two tubes full of mixed colors and nothing else
assert.equal(solve([[0, 1, 0, 1], [1, 0, 1, 0]]), null);
assert.deepEqual(solve([[0, 0, 0, 0], []]), []);
console.log('solver ok');

// Cabinets: lock colors are real colors of the level, at most 10 colors in all,
// and the stored win works with locked bottles out of reach until their lock's
// color is finished, then each cabinet's bottles finish in one pour.
import { CABINETS } from '../js/cabinets.js';
let cabCount = 0;
for (const [ns, list] of Object.entries(CABINETS)) {
  const n = +ns;
  const t = LEVELS[n - 1].split('.').map((x) => [...x].map((c) => c.charCodeAt(0) - 97));
  const k = t.length;
  t.push([], []);
  const cabs = list.map((c) => { const i = t.length; c.fill.forEach((f) => t.push(f.slice())); return { lock: c.lock, idx: [i, i + 1] }; });
  assert.ok(k + list.length <= 10, 'too many colors on level ' + n);
  list.forEach((c) => assert.ok(c.lock < k, 'lock color not in level ' + n));
  const open = (c) => t.some((x) => isDone(x) && x[0] === c.lock);
  const locked = () => new Set(cabs.filter((c) => !open(c)).flatMap((c) => c.idx));
  for (const [a, b] of sols[n - 1]) {
    const L = locked();
    assert.ok(!L.has(a) && !L.has(b), 'stored win touches a locked bottle on level ' + n);
    assert.ok(pourCount(t, a, b) > 0, 'bad move in level ' + n);
    pour(t, a, b);
  }
  assert.equal(locked().size, 0, 'a cabinet stayed shut on level ' + n);
  for (const c of cabs) { const [i, j] = c.idx; if (pourCount(t, j, i)) pour(t, j, i); else pour(t, i, j); }
  assert.ok(isSolved(t), 'level ' + n + ' not solved with cabinets');
  cabCount += list.length;
}
console.log('cabinet levels ok', Object.keys(CABINETS).length, 'cabinets', cabCount);
