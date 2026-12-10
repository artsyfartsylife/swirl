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
console.log('ui smoke ok; level 13 tube width', g.pos[0].w.toFixed(1), 'rows', new Set(g.pos.map((p) => p.y)).size, errors);
process.exit(0);
