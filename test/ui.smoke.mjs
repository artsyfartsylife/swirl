// Runs main.js in a fake page (jsdom) and plays level 1 through the real UI code.
// Needs jsdom: NODE_PATH or a node_modules with jsdom. Run: node test/ui.smoke.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(process.env.JSDOM_FROM || import.meta.url);
const { JSDOM } = require('jsdom');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<script[^>]*><\/script>/, '');
const dom = new JSDOM(html, { url: 'https://example.test/swirl/', pretendToBeVisual: true });
const w = dom.window;
Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 390; } });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 640; } });
w.HTMLElement.prototype.animate = function () { return { cancel() {} }; };
for (const k of ['window', 'document', 'localStorage', 'navigator', 'HTMLElement']) {
  try { globalThis[k] = w[k]; } catch (e) { Object.defineProperty(globalThis, k, { value: w[k], configurable: true }); }
}
globalThis.fetch = () => Promise.reject(new Error('no net'));
const errors = [];
w.addEventListener('error', (e) => errors.push(e.message));
await import('../js/main.js');
const g = w.__swirl;
assert.equal(g.level, 1);
assert.equal(dom.window.document.querySelectorAll('.tube').length, g.tubes.length);
// play level 1 with the stored solution
const sols = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url)));
const sol = sols[0];
g.tap(sol[0][0]); assert.equal(g.selected, sol[0][0]);
g.tap(sol[0][1]); assert.equal(g.history.length, 1);
g.undo(); assert.equal(g.history.length, 0);
g.restart(); // already at start
g.hint();
assert.ok(document.querySelector('.hint-from') && document.querySelector('.hint-to'), 'hint glows');
for (const [a, b] of sol) { g.tap(a); g.tap(b); }
assert.equal(g.history.length, sol.length);
await new Promise((r) => setTimeout(r, 2600));
assert.equal(g.level, 2, 'moves to level 2 after a win');
// restart is undoable
const s2 = sols[1];
g.tap(s2[0][0]); g.tap(s2[0][1]);
const mid = JSON.stringify(g.tubes);
g.restart();
assert.notEqual(JSON.stringify(g.tubes), mid);
g.undo();
assert.equal(JSON.stringify(g.tubes), mid);
// saved progress
const saved = JSON.parse(localStorage.getItem('swirl-save-v1'));
assert.equal(saved.level, 2);
g.loadLevel(13);
assert.equal(document.querySelectorAll('.tube').length, 8);
const xs = g.pos.map((p) => p.x + p.w);
assert.ok(Math.max(...xs) <= 390, 'fits width');
// a quote shows on each level, a new one each time
const q13 = g.quote;
assert.ok(q13.length > 5, 'quote shows');
g.loadLevel(14);
assert.notEqual(g.quote, q13, 'new quote per level');
// quote card browses
document.getElementById('btn-quote').click();
assert.equal(document.getElementById('qcard').hidden, false);
const t0 = document.getElementById('qtext').textContent;
document.getElementById('q-next').click();
assert.notEqual(document.getElementById('qtext').textContent, t0);
document.getElementById('q-prev').click();
assert.equal(document.getElementById('qtext').textContent, t0);
// out of moves: make a stuck spot, then check the card
g.loadLevel(1);
assert.equal(g.isStuck(), false);
g.tap(sols[0][0][0]); g.tap(sols[0][0][1]);
const [c1, c2] = [...new Set(g.tubes.flat())];
g.tubes.forEach((t, i) => t.splice(0, t.length, ...(i % 2 ? [c2, c1, c2, c1] : [c1, c2, c1, c2])));
assert.equal(g.isStuck(), true);
g.checkStuck();
assert.equal(g.stuckShown, true, 'out of moves card');
document.getElementById('stuck-undo').click();
assert.equal(g.stuckShown, false);
assert.equal(g.history.length, 0, 'undo from the card');
// a dead end that still has pours left also shows the card (level 50 style)
{
  const { solve } = await import('../js/solver.js');
  const { usefulMoves, pour, clone } = await import('../js/rules.js');
  g.loadLevel(50);
  let rs = 3; const rnd = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x80000000; };
  let path = null;
  for (let tr = 0; tr < 200 && !path; tr++) {
    const s = clone(g.tubes), p = [];
    for (let k = 0; k < 30; k++) {
      const ms = usefulMoves(s); if (!ms.length) break;
      const m = ms[Math.floor(rnd() * ms.length)]; pour(s, m[0], m[1]); p.push(m);
      if (solve(s) === null) { if (usefulMoves(s).length) path = p; break; }
    }
  }
  assert.ok(path, 'found a dead end with pours left');
  path.slice(0, -1).forEach((m) => { g.tap(m[0]); g.tap(m[1]); });
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(g.stuckShown, false, 'no card before the dead end');
  const last = path[path.length - 1];
  g.tap(last[0]); g.tap(last[1]);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(g.stuckShown, true, 'card shows at a dead end with pours left');
  assert.match(document.getElementById('stuck-msg').textContent, /100 coins/);
  g.coins = 500;
  g.checkStuck();
  document.getElementById('stuck-bottle').click();
  assert.equal(g.stuckShown, false);
  assert.equal(g.coins, 400, 'bottle bought');
  assert.equal(g.isStuck(), false, 'extra bottle makes it finishable');
}
// pours count up and undo takes one back
g.loadLevel(3);
assert.equal(g.pours, 0);
g.tap(sols[2][0][0]); g.tap(sols[2][0][1]);
assert.equal(g.pours, 1);
assert.match(document.getElementById('pour-label').textContent, /Pours 1 \/ \d+/);
g.undo(); assert.equal(g.pours, 0);
// coins: a win adds coins, and an extra bottle costs 30
const c0 = g.coins;
for (const [a, b] of sols[2]) { g.tap(a); g.tap(b); }
await new Promise((r) => setTimeout(r, 2600));
assert.equal(g.level, 4);
assert.equal(g.coins, c0 + 20, 'under par gives 20');
assert.equal(localStorage.getItem('swirl:coins'), String(c0 + 20));
g.coins = 95;
const nT = g.tubes.length;
assert.equal(g.buyBottle(), false, 'not enough coins');
g.coins = 110;
assert.equal(g.buyBottle(), true);
assert.equal(g.tubes.length, nT + 1);
assert.equal(g.coins, 10);
assert.equal(document.querySelectorAll('.tube').length, nT + 1);
g.tap(sols[3][0][0]); g.tap(sols[3][0][1]);
g.restart();
assert.equal(g.tubes.length, nT + 1, 'bottle stays after restart');
g.undo(); g.undo();
assert.equal(g.tubes.length, nT + 1, 'bottle stays after undo');
// cabinets: level 9 has one; its bottles are locked until the lock's color is finished
g.loadLevel(9);
assert.equal(document.querySelectorAll('.cab').length, 1);
assert.ok(document.querySelector('.cab').classList.contains('pulse'), 'first cabinet lock pulses');
assert.equal(g.tipShown, true, 'first cabinet tip');
assert.match(document.querySelector('.cabtip').textContent, /Solve this color/);
assert.equal(document.querySelectorAll('.tube.locked').length, 2);
const lockedI = g.tubes.length - 1;
const before9 = JSON.stringify(g.tubes);
g.tap(lockedI);
assert.equal(g.selected, -1, 'a locked bottle cannot be picked');
assert.equal(JSON.stringify(g.tubes), before9);
for (const [a, b] of sols[8]) { g.tap(a); g.tap(b); }
await new Promise((r) => setTimeout(r, 1800));
assert.equal(document.querySelectorAll('.tube.locked').length, 0, 'cabinet opened');
assert.ok(document.querySelector('.cab.gone'), 'cabinet put away after the reveal');
assert.equal(g.level, 9, 'not won until the cabinet bottles are sorted');
g.restart();
assert.equal(document.querySelectorAll('.tube.locked').length, 2, 'restart shuts the cabinet again');
g.undo();
assert.equal(document.querySelectorAll('.tube.locked').length, 0, 'undo brings it back open');
const n9 = g.tubes.length;
g.tap(n9 - 1); g.tap(n9 - 2);
await new Promise((r) => setTimeout(r, 2600));
assert.equal(g.level, 10, 'level 9 won after the cabinet bottles');
// pulse on the first three cabinet levels only, tip on the first only
g.loadLevel(15);
assert.ok(document.querySelector('.cab').classList.contains('pulse'));
assert.equal(g.tipShown, false, 'tip only on the first cabinet level');
g.loadLevel(21);
assert.ok(document.querySelector('.cab').classList.contains('pulse'));
g.loadLevel(27);
assert.ok(!document.querySelector('.cab').classList.contains('pulse'), 'no pulse after three cabinet levels');
g.loadLevel(9);
assert.ok(document.querySelector('.cab').classList.contains('pulse'), 'replaying an early one still pulses');
console.log('cabinet intro ok');
console.log('ui smoke ok; level 13 tube width', g.pos[0].w.toFixed(1), 'rows', new Set(g.pos.map((p) => p.y)).size, errors);
process.exit(0);
