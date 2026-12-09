// Swirl game rules. A tube is an array of color numbers, bottom first.
// Every tube holds CAP layers. You pour the top run of one color onto a
// tube whose top is the same color, or into an empty tube, as much as fits.

export const CAP = 4;

export function topRun(t) {
  if (!t.length) return 0;
  const c = t[t.length - 1];
  let n = 0;
  for (let i = t.length - 1; i >= 0 && t[i] === c; i--) n++;
  return n;
}

export function isDone(t) {
  return t.length === CAP && topRun(t) === CAP;
}

// How many layers would move from a to b (0 = not allowed).
export function pourCount(tubes, a, b) {
  if (a === b) return 0;
  const s = tubes[a], d = tubes[b];
  if (!s.length || d.length >= CAP) return 0;
  const c = s[s.length - 1];
  if (d.length && d[d.length - 1] !== c) return 0;
  return Math.min(topRun(s), CAP - d.length);
}

export function pour(tubes, a, b) {
  const n = pourCount(tubes, a, b);
  if (!n) return 0;
  const c = tubes[a][tubes[a].length - 1];
  tubes[a].length -= n;
  for (let i = 0; i < n; i++) tubes[b].push(c);
  return n;
}

export function isSolved(tubes) {
  return tubes.every((t) => t.length === 0 || isDone(t));
}

// Moves that actually change something useful: not moving a finished tube,
// not moving a one-color tube into an empty tube.
export function usefulMoves(tubes) {
  const out = [];
  for (let a = 0; a < tubes.length; a++) {
    const s = tubes[a];
    if (!s.length || isDone(s)) continue;
    const uniform = topRun(s) === s.length;
    for (let b = 0; b < tubes.length; b++) {
      const n = pourCount(tubes, a, b);
      if (!n) continue;
      if (uniform && tubes[b].length === 0) continue;
      out.push([a, b, n]);
    }
  }
  return out;
}

export function clone(tubes) {
  return tubes.map((t) => t.slice());
}
