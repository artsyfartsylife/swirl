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
g.loadLevel(281);
assert.equal(document.querySelectorAll('.tube').length, 12);
const xs = g.pos.map((p) => p.x + p.w);
assert.ok(Math.max(...xs) <= 390, 'fits width');
console.log('ui smoke ok; level 281 tube width', g.pos[0].w.toFixed(1), 'rows', new Set(g.pos.map((p) => p.y)).size, errors);
process.exit(0);
