import { CAP, pourCount, pour, isDone, isSolved, usefulMoves, clone } from './rules.js';
import { LEVELS } from './levels.js';
import { solve } from './solver.js';
import { Sound } from './audio.js';

// ordered so that colors next to each other in the list look very different
const PALETTE = ['#e8434f', '#5cc6f2', '#ffd23f', '#8d52d6', '#7cc242', '#f59a23', '#3757d6', '#f27bbf', '#15a394', '#8a5a3c'];
const SAVE_KEY = 'swirl-save-v1';
const POUR_MS = 520;

const $ = (id) => document.getElementById(id);
const board = $('board');
const sound = new Sound('sounds/');

let level = 1, maxLevel = 1;
let start = [], tubes = [], history = [];
let selected = -1, won = false;
let els = [], pos = [], unit = 0;
let anim = null;
let winTimer = null;
let hintPair = null;

// ---------- levels ----------
function parseLevel(n) {
  const s = LEVELS[(n - 1) % LEVELS.length];
  const t = s.split('.').map((x) => [...x].map((ch) => ch.charCodeAt(0) - 97));
  t.push([], []);
  return t;
}
function colorOf(c) { return PALETTE[(c + level * 3) % PALETTE.length]; }
function colorIdx(c) { return (c + level * 3) % PALETTE.length; }

// ---------- save ----------
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ level, maxLevel, tubes, history: history.slice(-600), sound: sound.on }));
  } catch (e) { /* ignore */ }
}
function sameColors(a, b) {
  const f = (t) => t.flat().sort((x, y) => x - y).join(',');
  return a.length === b.length && f(a) === f(b);
}
function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!d) return false;
    sound.on = d.sound !== false;
    level = Math.max(1, d.level | 0);
    maxLevel = Math.max(level, d.maxLevel | 0);
    start = parseLevel(level);
    if (Array.isArray(d.tubes) && sameColors(d.tubes, start) && !isSolved(d.tubes)) {
      tubes = d.tubes;
      history = (d.history || []).filter((h) => Array.isArray(h) && sameColors(h, start));
    } else {
      tubes = clone(start);
      history = [];
    }
    return true;
  } catch (e) { return false; }
}

// ---------- layout ----------
function layout() {
  const W = board.clientWidth, H = board.clientHeight;
  const n = tubes.length;
  let best = null;
  for (let r = 1; r <= 3; r++) {
    const cols = Math.ceil(n / r);
    if (r > 1 && Math.ceil(n / (r - 1)) <= 4) continue;
    const wW = (W - 24) / (cols + (cols - 1) * 0.5);
    const wH = H / (r * 3.3 + (r - 1) * 0.7 + 1.0);
    const w = Math.min(wW, wH, 70);
    if (!best || w > best.w + 2) best = { r, cols, w };
  }
  const { r, w } = best;
  const h = w * 3.3, gap = w * 0.5, rowGap = w * 0.7;
  unit = h * 0.2;
  const perRow = [];
  let left = n;
  for (let i = 0; i < r; i++) { const k = Math.ceil(left / (r - i)); perRow.push(k); left -= k; }
  const totalH = r * h + (r - 1) * rowGap;
  let y = (H - totalH) / 2 + w * 0.4;
  pos = [];
  for (const k of perRow) {
    const rowW = k * w + (k - 1) * gap;
    let x = (W - rowW) / 2;
    for (let i = 0; i < k; i++) { pos.push({ x, y, w, h, gap }); x += w + gap; }
    y += h + rowGap;
  }
}

function build() {
  board.innerHTML = '';
  els = tubes.map((_, i) => {
    const el = document.createElement('div');
    el.className = 'tube';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Tube ' + (i + 1));
    el.innerHTML = '<div class="glass"><div class="liq"></div><div class="shine"></div></div><div class="lip"></div>';
    board.appendChild(el);
    return el;
  });
  place();
}
function place() {
  layout();
  els.forEach((el, i) => {
    const p = pos[i];
    Object.assign(el.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' });
    el.querySelector('.glass').style.borderRadius = `6px 6px ${p.w / 2}px ${p.w / 2}px`;
  });
  renderAll();
}

function renderTube(i, contents, level0) {
  const liq = els[i].querySelector('.liq');
  liq.innerHTML = '';
  contents.forEach((c, k) => {
    const d = document.createElement('div');
    d.className = 'layer';
    d.style.bottom = k * unit + 'px';
    d.style.height = unit + 1.5 + 'px';
    d.style.background = colorOf(c);
    liq.appendChild(d);
  });
  liq.style.height = (level0 ?? contents.length) * unit + 'px';
  els[i].classList.toggle('done', isDone(contents));
}
function renderAll() {
  tubes.forEach((t, i) => {
    renderTube(i, t);
    els[i].classList.toggle('up', i === selected);
    els[i].classList.toggle('hint-from', !!hintPair && hintPair[0] === i);
    els[i].classList.toggle('hint-to', !!hintPair && hintPair[1] === i);
  });
  $('level-label').textContent = 'Level ' + level;
  $('btn-undo').classList.toggle('off', history.length === 0);
}

// ---------- animation ----------
function finishAnim() {
  if (!anim) return;
  const a = anim;
  anim = null;
  a.anims.forEach((x) => { try { x.cancel(); } catch (e) {} });
  a.timers.forEach(clearTimeout);
  a.extra.forEach((x) => x.remove());
  a.el.style.zIndex = '';
  renderAll();
}

function animatePour(a, b, before) {
  finishAnim();
  const pa = pos[a], pb = pos[b];
  const el = els[a];
  const D = POUR_MS;
  const dir = pa.x + pa.w / 2 <= pb.x + pb.w / 2 ? 1 : -1;
  const mouthX = pb.x + pb.w / 2 - dir * pb.w * 0.22;
  const mouthY = pb.y - pb.w * 0.55;
  const dx = mouthX - (pa.x + pa.w / 2), dy = mouthY - pa.y;
  const lift = -0.18 * pa.h;
  const ang = dir * 74;
  el.classList.remove('up');
  el.style.zIndex = '12';
  el.style.transformOrigin = '50% 0';
  const ease = 'cubic-bezier(.3,.7,.3,1)';
  const t1 = 0.28, t2 = 0.74;
  const anims = [];
  anims.push(el.animate([
    { transform: `translate(0px, ${lift}px) rotate(0deg)`, easing: ease },
    { transform: `translate(${dx}px, ${dy}px) rotate(${ang}deg)`, offset: t1 },
    { transform: `translate(${dx}px, ${dy}px) rotate(${ang}deg)`, offset: t2, easing: ease },
    { transform: 'translate(0px, 0px) rotate(0deg)' },
  ], { duration: D }));

  // liquid levels
  renderTube(a, before[a]);
  renderTube(b, tubes[b], before[b].length);
  const la = els[a].querySelector('.liq'), lb = els[b].querySelector('.liq');
  const hA0 = before[a].length * unit, hA1 = tubes[a].length * unit;
  const hB0 = before[b].length * unit, hB1 = tubes[b].length * unit;
  const fillOpts = { duration: D, fill: 'forwards' };
  anims.push(la.animate([{ height: hA0 + 'px' }, { height: hA0 + 'px', offset: t1 + 0.02 }, { height: hA1 + 'px', offset: t2 }, { height: hA1 + 'px' }], fillOpts));
  anims.push(lb.animate([{ height: hB0 + 'px' }, { height: hB0 + 'px', offset: t1 + 0.04 }, { height: hB1 + 'px', offset: t2 + 0.02 }, { height: hB1 + 'px' }], fillOpts));

  // the stream of color
  const c = before[a][before[a].length - 1];
  const st = document.createElement('div');
  st.className = 'stream';
  const sw = Math.max(5, pa.w * 0.16);
  const top = mouthY + 2, bottom = pb.y + pb.h - hB0;
  Object.assign(st.style, { left: mouthX - sw / 2 + 'px', top: top + 'px', width: sw + 'px', height: Math.max(4, bottom - top) + 'px', background: colorOf(c), opacity: '0' });
  board.appendChild(st);
  anims.push(st.animate([
    { opacity: 0, transform: 'scaleY(0)' },
    { opacity: 0, transform: 'scaleY(0)', offset: t1 - 0.02 },
    { opacity: 1, transform: 'scaleY(1)', offset: t1 + 0.08 },
    { opacity: 1, transform: 'scaleY(1)', offset: t2 - 0.04 },
    { opacity: 0, transform: 'scaleY(1) translateY(30%)', offset: t2 + 0.04 },
    { opacity: 0 },
  ], { duration: D, fill: 'forwards' }));

  const me = { el, anims, timers: [], extra: [st] };
  me.timers.push(setTimeout(() => { if (anim === me) finishAnim(); }, D + 10));
  anim = me;
}

function sparkle(i, n = 6, chars = ['✦', '✧', '★']) {
  const p = pos[i];
  for (let k = 0; k < n; k++) {
    const s = document.createElement('div');
    s.className = 'spark';
    s.textContent = chars[k % chars.length];
    s.style.left = p.x + p.w / 2 + 'px';
    s.style.top = p.y - 6 + 'px';
    s.style.color = ['#ffc23d', '#ff7eb6', '#8d6bff', '#4cc3f0'][k % 4];
    s.style.setProperty('--dx', (Math.random() * 2 - 1) * p.w * 1.2 + 'px');
    s.style.setProperty('--dy', -(20 + Math.random() * p.w) + 'px');
    s.style.animationDelay = k * 30 + 'ms';
    board.appendChild(s);
    setTimeout(() => s.remove(), 1100);
  }
}
function hop(i, delay = 0) {
  const el = els[i];
  setTimeout(() => { el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); setTimeout(() => el.classList.remove('hop'), 600); }, delay);
}
function nope(i) {
  const el = els[i];
  el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
  setTimeout(() => el.classList.remove('nope'), 320);
}

// ---------- toast ----------
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
function hideToast() { clearTimeout(toastTimer); $('toast').classList.remove('show'); }

// ---------- play ----------
function clearHint() {
  if (!hintPair) return;
  hintPair = null;
  els.forEach((e) => e.classList.remove('hint-from', 'hint-to'));
}
function setPulse(on) { $('btn-undo').classList.toggle('pulse', on); }

function tap(i) {
  if (won) { nextLevel(); return; }
  sound.unlock();
  clearHint();
  setPulse(false);
  if (selected === -1) {
    if (!tubes[i].length) return;
    selected = i;
    els[i].classList.add('up');
    return;
  }
  if (selected === i) {
    els[i].classList.remove('up');
    selected = -1;
    return;
  }
  const a = selected;
  if (pourCount(tubes, a, i)) {
    doPour(a, i);
  } else {
    els[a].classList.remove('up');
    nope(a);
    sound.nope();
    selected = -1;
    if (tubes[i].length) { selected = i; els[i].classList.add('up'); }
  }
}

function doPour(a, b) {
  const before = clone(tubes);
  history.push(before);
  pour(tubes, a, b);
  selected = -1;
  hideToast();
  $('btn-undo').classList.remove('off');
  animatePour(a, b, before);
  sound.pour(colorIdx(before[a][before[a].length - 1]));
  const finished = isDone(tubes[b]) && !isDone(before[b]);
  const solvedNow = isSolved(tubes);
  if (solvedNow) {
    won = true;
    maxLevel = Math.max(maxLevel, level + 1);
  }
  save();
  setTimeout(() => {
    if (finished && els[b]) { sparkle(b); hop(b); if (!solvedNow) sound.done(); }
    if (solvedNow) celebrate();
    else if (!usefulMoves(tubes).length && !anyMove()) { setPulse(true); toast('No moves left. Tap Undo to go back.', 3500); }
  }, POUR_MS * 0.78);
}
function anyMove() {
  for (let a = 0; a < tubes.length; a++) for (let b = 0; b < tubes.length; b++) if (pourCount(tubes, a, b) && !isDone(tubes[a])) return true;
  return false;
}

const CHEERS = ['Nice!', 'Lovely!', 'Smooth!', 'All sorted!', 'Sweet!', 'Tidy!', 'Great pour!', 'Done!'];
function celebrate() {
  sound.win();
  els.forEach((_, i) => { if (tubes[i].length) { hop(i, i * 45); sparkle(i, 4); } });
  toast(CHEERS[level % CHEERS.length], 1200);
  clearTimeout(winTimer);
  winTimer = setTimeout(nextLevel, 1300);
}

function loadLevel(n) {
  finishAnim();
  clearTimeout(winTimer);
  level = Math.max(1, n);
  maxLevel = Math.max(maxLevel, level);
  start = parseLevel(level);
  tubes = clone(start);
  history = [];
  selected = -1;
  won = false;
  hintPair = null;
  setPulse(false);
  build();
  syncPicker();
  save();
}
function nextLevel() { hideToast(); loadLevel(level + 1); }

function undo() {
  if (won) return;
  finishAnim();
  clearHint();
  setPulse(false);
  if (!history.length) { toast('Nothing to undo yet', 1400); return false; }
  const prev = tubes;
  tubes = history.pop();
  selected = -1;
  renderAll();
  // quick slide of the levels that changed
  tubes.forEach((t, i) => {
    if (t.join() === prev[i].join()) return;
    const liq = els[i].querySelector('.liq');
    liq.animate([{ height: prev[i].length * unit + 'px' }, { height: t.length * unit + 'px' }], { duration: 140, easing: 'ease-out' });
  });
  save();
  return true;
}

function restart() {
  if (won) return;
  finishAnim();
  clearHint();
  setPulse(false);
  if (tubes.every((t, i) => t.join() === start[i].join())) { toast('Already at the start', 1400); return; }
  history.push(clone(tubes));
  tubes = clone(start);
  selected = -1;
  renderAll();
  save();
  toast('Back to the start. Undo brings your moves back.', 2600);
}

function hint() {
  if (won) return;
  finishAnim();
  clearHint();
  if (selected !== -1) { els[selected].classList.remove('up'); selected = -1; }
  const res = solve(tubes);
  if (res && res.length) {
    hintPair = res[0];
    renderAll();
    toast('Pour the yellow-glow tube into the green-glow tube', 3000);
  } else if (res === null) {
    setPulse(true);
    toast("This spot can't be finished. Undo a few moves.", 3500);
  } else {
    setPulse(true);
    toast('Try undoing a few moves.', 3000);
  }
}

// ---------- input ----------
function tubeAt(x, y) {
  let best = -1, bd = Infinity;
  pos.forEach((p, i) => {
    const pad = p.gap / 2;
    if (x < p.x - pad || x > p.x + p.w + pad) return;
    if (y < p.y - p.h * 0.45 || y > p.y + p.h + p.w * 0.4) return;
    const d = Math.abs(x - (p.x + p.w / 2)) + Math.abs(y - (p.y + p.h / 2)) * 0.2;
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
board.addEventListener('pointerdown', (e) => {
  if (closeTrayIfOpen(e)) return;
  if (won) { nextLevel(); return; }
  const r = board.getBoundingClientRect();
  const i = tubeAt(e.clientX - r.left, e.clientY - r.top);
  if (i >= 0) tap(i);
  else if (selected !== -1) { els[selected].classList.remove('up'); selected = -1; }
});

// hold Undo to keep going back
let holdT = null, holdI = null;
function stopHold() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = null; }
$('btn-undo').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  stopHold();
  if (undo() === false) return;
  holdT = setTimeout(() => { holdI = setInterval(() => { if (undo() === false) stopHold(); }, 130); }, 420);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => $('btn-undo').addEventListener(ev, stopHold));
$('btn-restart').addEventListener('click', () => { sound.unlock(); restart(); });
$('btn-hint').addEventListener('click', () => { sound.unlock(); hint(); });

// ---------- menu ----------
const tray = $('tray');
function openTray(on) {
  tray.hidden = !on;
  $('btn-menu').setAttribute('aria-expanded', on ? 'true' : 'false');
}
function closeTrayIfOpen(e) {
  if (tray.hidden) return false;
  if (tray.contains(e.target) || $('btn-menu').contains(e.target)) return false;
  openTray(false);
  return true;
}
document.addEventListener('pointerdown', (e) => {
  if (!tray.hidden && !tray.contains(e.target) && !$('btn-menu').contains(e.target) && !board.contains(e.target)) {
    openTray(false);
    e.stopPropagation();
    const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 600);
  }
}, true);
$('btn-menu').addEventListener('click', () => openTray(tray.hidden));
function syncPicker() {
  const sel = $('level-pick');
  const top = Math.max(LEVELS.length, maxLevel, level);
  if (sel.options.length !== top) {
    sel.innerHTML = '';
    for (let i = 1; i <= top; i++) { const o = document.createElement('option'); o.value = i; o.textContent = 'Level ' + i; sel.appendChild(o); }
  }
  sel.value = String(level);
  $('btn-sound').textContent = 'Sound: ' + (sound.on ? 'On' : 'Off');
}
$('level-pick').addEventListener('change', (e) => { loadLevel(+e.target.value); });
$('btn-prev').addEventListener('click', () => { if (level > 1) loadLevel(level - 1); });
$('btn-next').addEventListener('click', () => loadLevel(level + 1));
$('btn-sound').addEventListener('click', () => { sound.on = !sound.on; if (sound.on) sound.unlock(); syncPicker(); save(); });

// ---------- start ----------
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
window.addEventListener('resize', () => { finishAnim(); place(); });
if (!restore()) { start = parseLevel(1); tubes = clone(start); }
build();
syncPicker();
if (level === 1 && history.length === 0) toast('Tap a tube, then tap where to pour', 3500);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// for tests
window.__swirl = { get tubes() { return tubes; }, get level() { return level; }, get history() { return history; }, tap, undo, restart, hint, loadLevel, get pos() { return pos; }, get selected() { return selected; } };
