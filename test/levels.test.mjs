// Every level: right number of each color, no finished tube at the start,
// and the stored winning moves really finish it by the game's own rules.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LEVELS } from '../js/levels.js';
import { CAP, pour, pourCount, isSolved, isDone, setBoard, capsFor } from '../js/rules.js';
import { solve } from '../js/solver.js';

const sols = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url)));
assert.equal(LEVELS.length, 500);
let maxTubes = 0, tallLevels = 0;
import { CABINETS } from '../js/cabinets.js';
LEVELS.forEach((s, i) => {
  const t = s.split('.').map((x) => [...x].map((c) => c.charCodeAt(0) - 97));
  t.push([], []);
  (CABINETS[i + 1] || []).forEach((c) => c.fill.forEach((f) => t.push(f.slice())));
  maxTubes = Math.max(maxTubes, t.length);
  const caps = capsFor(t);
  setBoard(caps, t);
  // every color fills exactly one bottle: four layers, or a tall bottle's size
  const counts = {};
  t.flat().forEach((c) => (counts[c] = (counts[c] || 0) + 1));
  const tallSizes = caps.filter((c) => c > CAP).sort().join();
  const odd = Object.values(counts).filter((n) => n !== CAP).sort().join();
  assert.equal(odd, tallSizes, 'level ' + (i + 1) + ' color amounts');
  if (tallSizes) { tallLevels++; assert.ok((i + 1) % 8 === 5, 'tall bottle on level ' + (i + 1)); }
  assert.ok(Object.keys(counts).length <= 10, 'too many colors on level ' + (i + 1));
  assert.ok(t.every((x, k) => !isDone(x, k)), 'level ' + (i + 1) + ' starts with a finished tube');
  for (const [a, b] of sols[i]) {
    assert.ok(pourCount(t, a, b) > 0, 'bad move in level ' + (i + 1));
    pour(t, a, b);
  }
  assert.ok(isSolved(t), 'level ' + (i + 1) + ' not solved');
});
console.log('500 levels ok, most tubes', maxTubes, 'tall levels', tallLevels);
assert.ok(tallLevels >= 60);

// solver finds a way from the start of a sample of levels, and from a messy spot
for (const n of [1, 50, 133, 150, 299]) {
  const t = LEVELS[n - 1].split('.').map((x) => [...x].map((c) => c.charCodeAt(0) - 97));
  t.push([], []);
  setBoard(capsFor(t), t);
  const t0 = Date.now();
  const res = solve(t);
  assert.ok(res && res.length, 'solver failed on ' + n);
  for (const [a, b] of res) pour(t, a, b);
  assert.ok(isSolved(t));
  console.log('solver level', n, res.length, 'moves', Date.now() - t0, 'ms');
}
setBoard(null);
// a dead end: two tubes full of mixed colors and nothing else
assert.equal(solve([[0, 1, 0, 1], [1, 0, 1, 0]]), null);
assert.deepEqual(solve([[0, 0, 0, 0], []]), []);
console.log('solver ok');

// Cabinets: lock colors are real colors of the level and never hidden in a
// cabinet; the hidden bottles hold a mix of colors (never a whole color), the
// stored win leaves locked bottles alone until their lock's color is finished,
// and it needs the hidden bottles to finish.
let cabCount = 0;
for (const [ns, list] of Object.entries(CABINETS)) {
  const n = +ns;
  const t = LEVELS[n - 1].split('.').map((x) => [...x].map((c) => c.charCodeAt(0) - 97));
  t.push([], []);
  const main = t.length;
  const cabs = list.map((c) => { const i = t.length; c.fill.forEach((f) => t.push(f.slice())); return { lock: c.lock, idx: [i, i + 1] }; });
  setBoard(capsFor(t), t);
  const total = {};
  t.flat().forEach((c) => (total[c] = (total[c] || 0) + 1));
  list.forEach((c) => {
    assert.ok(t.slice(0, main).flat().includes(c.lock), 'lock color not in level ' + n);
    const inside = c.fill.flat();
    assert.ok(!list.some((d) => d.fill.flat().includes(c.lock)), 'lock color hidden on level ' + n);
    assert.ok(new Set(inside).size >= 2, 'one-color cabinet on level ' + n);
    assert.ok([...new Set(inside)].every((x) => inside.filter((y) => y === x).length < total[x]), 'cabinet holds a whole color on level ' + n);
  });
  const open = (c) => t.some((x, i) => isDone(x, i) && x[0] === c.lock);
  const locked = () => new Set(cabs.filter((c) => !open(c)).flatMap((c) => c.idx));
  const touched = new Set();
  for (const [a, b] of sols[n - 1]) {
    const L = locked();
    assert.ok(!L.has(a) && !L.has(b), 'stored win touches a locked bottle on level ' + n);
    assert.ok(pourCount(t, a, b) > 0, 'bad move in level ' + n);
    touched.add(a); touched.add(b);
    pour(t, a, b);
  }
  assert.ok(isSolved(t), 'level ' + n + ' not solved with cabinets');
  cabs.forEach((c) => assert.ok(c.idx.some((i) => touched.has(i)), 'hidden bottles not needed on level ' + n));
  cabCount += list.length;
}
console.log('cabinet levels ok', Object.keys(CABINETS).length, 'cabinets', cabCount);

// Tall bottles: a cap-4 bottle full of the tall color is not finished, the
// tall bottle full of it is, and a one-color run may pour into an empty tall
// bottle that it belongs in.
import { usefulMoves } from '../js/rules.js';
{
  const t = [[0, 0, 0, 0], [0], [], [1, 1, 1, 1]];
  setBoard([4, 4, 5, 4], t);
  assert.ok(!isDone(t[0], 0) && isDone(t[3], 3));
  assert.ok(usefulMoves(t).some((m) => m[0] === 0 && m[1] === 2));
  assert.equal(pourCount(t, 0, 2), 4);
  pour(t, 0, 2); pour(t, 1, 2);
  assert.ok(isDone(t[2], 2) && isSolved(t));
  setBoard(null);
  console.log('tall bottle rules ok');
}
