// Every level: right number of each color, no finished tube at the start,
// and the stored winning moves really finish it by the game's own rules.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LEVELS } from '../js/levels.js';
import { CAP, pour, pourCount, isSolved, isDone } from '../js/rules.js';
import { solve } from '../js/solver.js';

const sols = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url)));
assert.equal(LEVELS.length, 300);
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
console.log('300 levels ok, most tubes', maxTubes);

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
