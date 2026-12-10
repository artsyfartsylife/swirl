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
// play the stored win up to the pour that opens the cabinet
const s9 = sols[8];
const { isDone: isDone9 } = await import('../js/rules.js');
const lock9 = (await import('../js/cabinets.js')).CABINETS[9][0].lock;
let opened = -1;
for (let m = 0; m < s9.length; m++) {
  g.tap(s9[m][0]); g.tap(s9[m][1]);
  if (g.tubes.some((x, i) => isDone9(x, i) && x[0] === lock9)) { opened = m; break; }
}
assert.ok(opened >= 0 && opened < s9.length - 1, 'cabinet opens partway');
await new Promise((r) => setTimeout(r, 2700));
assert.equal(document.querySelectorAll('.tube.locked').length, 0, 'cabinet opened');
assert.ok(document.querySelector('.cab.gone'), 'cabinet put away after the reveal');
assert.equal(g.level, 9, 'not won until the hidden bottles are used');
g.restart();
assert.equal(document.querySelectorAll('.tube.locked').length, 2, 'restart shuts the cabinet again');
g.undo();
assert.equal(document.querySelectorAll('.tube.locked').length, 0, 'undo brings it back open');
const usesHidden = s9.slice(opened + 1).some(([a, b]) => a >= lockedI - 1 || b >= lockedI - 1);
assert.ok(usesHidden, 'the rest of the win uses the hidden bottles');
for (const [a, b] of s9.slice(opened + 1)) { g.tap(a); g.tap(b); }
await new Promise((r) => setTimeout(r, 2600));
assert.equal(g.level, 10, 'level 9 won with the hidden bottles');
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

// Tall bottles: level 13 has one that holds 5; it stands on the same floor
// and is taller; the stored win plays through the real taps.
{
  const { isDone: done5 } = await import('../js/rules.js');
  g.loadLevel(13);
  const ti = g.caps.findIndex((c) => c > 4);
  assert.ok(ti >= 0 && g.caps[ti] === 5, 'level 13 has a tall bottle of 5');
  const p = g.pos[ti], q = g.pos[(ti + 1) % g.tubes.length];
  assert.ok(p.h > q.h + 10, 'tall bottle is taller');
  if (p.y + p.h - (q.y + q.h) !== 0) assert.ok(Math.abs(p.y + p.h - (q.y + q.h)) > 30, 'same-row bottles share a floor');
  g.pos.forEach((r) => assert.ok(r.y >= 0 && r.y + r.h <= 640 + 1, 'bottle fits the board'));
  for (const [a, b] of sols[12]) { g.tap(a); g.tap(b); }
  assert.ok(done5(g.tubes[ti], ti), 'tall bottle finished');
  await new Promise((r) => setTimeout(r, 2600));
  assert.equal(g.level, 14, 'tall level wins');
  console.log('tall level ok');
}
// Combo level 21: the cabinet opens once the tall bottle is full
{
  g.loadLevel(21);
  assert.ok(g.caps.some((c) => c > 4) && document.querySelectorAll('.cab').length === 1);
  for (const [a, b] of sols[20]) { g.tap(a); g.tap(b); }
  await new Promise((r) => setTimeout(r, 900));
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal(g.level, 22, 'combo level wins using the hidden bottles');
  console.log('tall + cabinet ok');
}
// Shuffle and extra bottle, at any time, from the bar, each asks first
{
  g.loadLevel(30);
  g.coins = 160;
  const before = g.tubes.flat().sort().join();
  document.getElementById('btn-shuffle').click();
  assert.ok(!document.getElementById('shop').hidden, 'shuffle asks first');
  document.getElementById('shop-no').click();
  assert.equal(g.coins, 160);
  document.getElementById('btn-shuffle').click();
  document.getElementById('shop-yes').click();
  assert.equal(g.coins, 110, 'shuffle costs 50');
  assert.equal(g.tubes.flat().sort().join(), before, 'same colors after shuffle');
  assert.equal(g.history.length, 1);
  assert.notEqual(g.isStuck(), true, 'shuffled mix can be finished');
  document.getElementById('btn-bottle').click();
  document.getElementById('shop-yes').click();
  assert.equal(g.coins, 10, 'bottle costs 100');
  assert.equal(g.extra, 1);
  assert.equal(g.tubes.length, g.caps.length);
  g.undo();
  assert.equal(g.history.length, 0, 'undo brings the old mix back');
  assert.equal(g.tubes.length, g.caps.length);
  document.getElementById('btn-shuffle').click();
  assert.ok(document.getElementById('shop-yes').disabled, 'not enough coins');
  document.getElementById('shop-no').click();
  console.log('shop ok');
}
// Room for two extra bottles on the busiest levels: bottles stay a usable size
{
  const { LEVELS } = await import('../js/levels.js');
  const { CABINETS } = await import('../js/cabinets.js');
  let minW = 99, at = 0;
  for (let n = 1; n <= 500; n++) {
    const tubesN = LEVELS[n - 1].split('.').length + 2 + 2 * (CABINETS[n] || []).length;
    const tall = LEVELS[n - 1].split('.').some((x) => x.length > 4);
    if (tubesN < 12 && !tall) continue;
    g.loadLevel(n);
    g.coins = 500;
    g.buyBottle(); g.buyBottle();
    assert.equal(g.extra, 2);
    const w0 = Math.min(...g.pos.map((r) => r.w));
    g.pos.forEach((r) => assert.ok(r.y >= 0 && r.y + r.h <= 641 && r.x >= 0 && r.x + r.w <= 391, 'fits on level ' + n));
    if (w0 < minW) { minW = w0; at = n; }
  }
  assert.ok(minW >= 30, 'bottles too small with two extras: ' + minW.toFixed(1) + ' on level ' + at);
  console.log('room for extras ok, smallest bottle', minW.toFixed(1), 'on level', at);
}
console.log('ui smoke ok; level 13 tube width', g.pos[0].w.toFixed(1), 'rows', new Set(g.pos.map((p) => p.y)).size, errors);
process.exit(0);
