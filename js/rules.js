// Swirl game rules. A tube is an array of color numbers, bottom first.
// Most tubes hold CAP layers; a tall bottle holds more. You pour the top run
// of one color onto a tube whose top is the same color, or into an empty tube,
// as much as fits.
//
// The board's bottle sizes and how much of each color there is are set once
// per level with setBoard. A bottle is finished when it is full of one color
// and holds all of that color, so the tall bottle's color can only be
// finished in the tall bottle.

export const CAP = 4;

let CAPS = null;   // bottle sizes by tube index (missing = CAP)
let NEED = null;   // layers of each color on the board (missing = CAP)

export function setBoard(caps, tubes) {
  CAPS = caps || null;
  NEED = null;
  if (tubes) {
    NEED = {};
    tubes.forEach((t) => t.forEach((c) => (NEED[c] = (NEED[c] || 0) + 1)));
  }
}
export function capOf(i) { return (CAPS && CAPS[i]) || CAP; }
export function need(c) { return (NEED && NEED[c]) || CAP; }
// sizes for a level's tubes: a tube listed longer than CAP is a tall bottle
export function capsFor(tubes) { return tubes.map((t) => Math.max(CAP, t.length)); }

export function topRun(t) {
  if (!t.length) return 0;
  const c = t[t.length - 1];
  let n = 0;
  for (let i = t.length - 1; i >= 0 && t[i] === c; i--) n++;
  return n;
}

export function isDone(t, i) {
  const cap = capOf(i);
  return t.length === cap && topRun(t) === cap && need(t[0]) === cap;
}

// How many layers would move from a to b (0 = not allowed).
export function pourCount(tubes, a, b) {
  if (a === b) return 0;
  const s = tubes[a], d = tubes[b], cap = capOf(b);
  if (!s.length || d.length >= cap) return 0;
  const c = s[s.length - 1];
  if (d.length && d[d.length - 1] !== c) return 0;
  return Math.min(topRun(s), cap - d.length);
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
  return tubes.every((t, i) => t.length === 0 || isDone(t, i));
}

// Moves that actually change something useful: not moving a finished tube,
// not moving a one-color tube into an empty tube (unless that empty tube is
// the tall bottle its color belongs in). Pass idx when tubes is a subset of
// the board, so sizes still line up.
export function usefulMoves(tubes, idx) {
  const out = [];
  const at = (k) => (idx ? idx[k] : k);
  for (let a = 0; a < tubes.length; a++) {
    const s = tubes[a];
    if (!s.length || isDone(s, at(a))) continue;
    const uniform = topRun(s) === s.length;
    for (let b = 0; b < tubes.length; b++) {
      const n = pourCountAt(tubes, a, b, at);
      if (!n) continue;
      if (uniform && tubes[b].length === 0) {
        const cb = capOf(at(b));
        if (!(cb !== capOf(at(a)) && need(s[0]) === cb)) continue;
      }
      out.push([a, b, n]);
    }
  }
  return out;
}
function pourCountAt(tubes, a, b, at) {
  if (a === b) return 0;
  const s = tubes[a], d = tubes[b], cap = capOf(at(b));
  if (!s.length || d.length >= cap) return 0;
  const c = s[s.length - 1];
  if (d.length && d[d.length - 1] !== c) return 0;
  return Math.min(topRun(s), cap - d.length);
}

export function clone(tubes) {
  return tubes.map((t) => t.slice());
}
