// Finds a way to finish from any spot: random sensible playouts first (short
// answers), then a full search. Returns a list of [from, to] moves, [] when
// already solved, or null when the spot can't be finished.
import { pour, isSolved, usefulMoves, clone } from './rules.js';

function key(tubes) {
  return tubes.map((t) => t.join(',')).sort().join('|');
}

export function solve(start, opts = {}) {
  if (isSolved(start)) return [];
  const runs = opts.runs ?? 80;
  let best = null;
  let seed = opts.seed ?? 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
  for (let r = 0; r < runs; r++) {
    const t = clone(start);
    const moves = [];
    let last = null;
    for (let step = 0; step < 300 && !isSolved(t); step++) {
      let ms = usefulMoves(t).filter((m) => !(last && m[0] === last[1] && m[1] === last[0]));
      if (!ms.length) break;
      const good = ms.filter((m) => t[m[1]].length > 0);
      if (good.length && rnd() < 0.6) ms = good;
      const m = ms[Math.floor(rnd() * ms.length)];
      pour(t, m[0], m[1]);
      moves.push([m[0], m[1]]);
      last = m;
    }
    if (isSolved(t) && (!best || moves.length < best.length)) best = moves;
  }
  if (best) return best;
  // full depth-first search with memory of seen spots
  const seen = new Set();
  const limit = opts.limit ?? 60000;
  const path = [];
  let nodes = 0;
  const dfs = (t) => {
    if (isSolved(t)) return true;
    if (++nodes > limit) return false;
    const k = key(t);
    if (seen.has(k)) return false;
    seen.add(k);
    const ms = usefulMoves(t).sort((x, y) => (t[y[1]].length > 0) - (t[x[1]].length > 0));
    for (const m of ms) {
      const n = clone(t);
      pour(n, m[0], m[1]);
      path.push([m[0], m[1]]);
      if (dfs(n)) return true;
      path.pop();
    }
    return false;
  };
  if (dfs(clone(start))) return path;
  return nodes > limit ? undefined : null; // undefined = gave up, null = no way
}
