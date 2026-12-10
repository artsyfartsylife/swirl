// How a casual player fares: mostly pours onto a matching color, uses an empty
// tube when nothing matches, and doesn't plan ahead. Returns share of wins.
import { capOf, pour, isSolved, clone, topRun } from '../js/rules.js';
import { mover } from '../js/solver.js';

// locks: locked cabinets, as for solve(); their bottles can't be used until open.
export function casualRate(start, runs, rnd, locks) {
  const usefulMoves = mover(locks);
  let wins = 0, total = 0, best = null;
  for (let r = 0; r < runs; r++) {
    const t = clone(start);
    let last = null, steps = 0;
    const moves = [];
    for (; steps < 200; steps++) {
      if (isSolved(t)) break;
      const ms = usefulMoves(t).filter((m) => !(last && m[0] === last[1] && m[1] === last[0]));
      if (!ms.length) break;
      const score = (m) => {
        const d = t[m[1]];
        if (!d.length) return 1;
        let s = 3;
        if (d.length + m[2] === capOf(m[1]) && topRun(d) === d.length) s += 2; // finishes a tube
        if (m[2] === topRun(t[m[0]])) s += 1; // whole run moves
        return s;
      };
      let pool = ms;
      if (rnd() > 0.15) {
        const best = Math.max(...ms.map(score));
        pool = ms.filter((m) => score(m) === best);
      }
      const m = pool[Math.floor(rnd() * pool.length)];
      pour(t, m[0], m[1]);
      moves.push([m[0], m[1]]);
      last = m;
    }
    if (isSolved(t)) {
      wins++; total += steps;
      if (!best || moves.length < best.length) best = moves;
    }
  }
  return { rate: wins / runs, avg: wins ? total / wins : 0, best };
}
