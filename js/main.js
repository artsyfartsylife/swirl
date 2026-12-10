import { CAP, pourCount, pour, isDone, isSolved, usefulMoves, clone, setBoard, capsFor, capOf } from './rules.js';
import { LEVELS } from './levels.js';
import { solve } from './solver.js';
import { Sound } from './audio.js';
import { QUOTES, quoteAt } from './quotes.js';
import { PARS } from './pars.js';
import { drawXmas } from './xmas.js';
import { CABINETS } from './cabinets.js';

// ordered so that colors next to each other in the list look very different
const PALETTE = ['#e8434f', '#5cc6f2', '#ffd23f', '#8d52d6', '#7cc242', '#f59a23', '#3757d6', '#f27bbf', '#15a394', '#8a5a3c'];
const SAVE_KEY = 'swirl-save-v1';
const POUR_MS = 700;

const $ = (id) => document.getElementById(id);
const board = $('board');
const sound = new Sound('sounds/');

let level = 1, maxLevel = 1;
let start = [], tubes = [], history = [], caps = [];  // caps: bottle sizes, tall bottles hold more
let cabs = [], cabEls = [], cabWasOpen = [], cabTimers = [];
let selected = -1, won = false;
let els = [], pos = [], unit = 0, shades = [], shadeObs = null;
let gen = 0;
let winTimer = null;
let hintPair = null;
let pours = 0, pourStack = [];  // pours on the board now; pourStack runs beside history
let extra = 0;                  // bottles bought for this level
let coins = 0, shownCoins = 0;
const COIN_KEY = 'swirl:coins';
const BOTTLE_PRICE = 100, MAX_EXTRA = 2;
const LEVEL_COINS = 10, PAR_BONUS = 10;
function parFor(n) { return PARS[(n - 1) % PARS.length] + (CABINETS[n] || []).length; }

// ---------- levels ----------
function parseLevel(n) {
  const s = LEVELS[(n - 1) % LEVELS.length];
  const t = s.split('.').map((x) => [...x].map((ch) => ch.charCodeAt(0) - 97));
  t.push([], []);
  // locked cabinets: each hides two bottles of one new, easy color
  cabs = (CABINETS[n] || []).map((c) => {
    const i = t.length;
    c.fill.forEach((f) => t.push(f.slice()));
    return { lock: c.lock, idx: [i, i + 1] };
  });
  caps = capsFor(t);
  setBoard(caps, t);
  return t;
}
// A cabinet opens once any bottle is finished in its lock's color.
function cabOpen(c, t = tubes) { return t.some((x, i) => isDone(x, i) && x[0] === c.lock); }
function lockedSet(t = tubes) {
  const s = new Set();
  cabs.forEach((c) => { if (!cabOpen(c, t)) c.idx.forEach((i) => s.add(i)); });
  return s;
}
function isLocked(i) { return lockedSet().has(i); }
function visibleIdx(t = tubes) { const L = lockedSet(t); return t.map((_, i) => i).filter((i) => !L.has(i)); }
function colorOf(c) { return PALETTE[(c + level * 3) % PALETTE.length]; }
function colorIdx(c) { return (c + level * 3) % PALETTE.length; }

// ---------- save ----------
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ level, maxLevel, tubes, history: history.slice(-600), pours, pourStack: pourStack.slice(-600), extra, sound: sound.on }));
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
      extra = Math.max(0, Math.min(MAX_EXTRA, d.extra | 0));
      for (let k = 0; k < extra; k++) { start.push([]); caps.push(CAP); }
      const hist = d.history || [];
      history = hist.filter((h) => Array.isArray(h) && sameColors(h, start) && h.length === tubes.length);
      const ps = Array.isArray(d.pourStack) ? d.pourStack : [];
      if (history.length === hist.length && ps.length === history.length) { pourStack = ps; pours = d.pours | 0; }
      else { pourStack = history.map((_, i) => i); pours = history.length; }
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
  // a tall bottle is taller by its extra layers; one layer is about 0.655 of
  // a bottle's width, so rows with a tall bottle get that much more room
  const UNIT_W = 0.655;
  let best = null;
  for (let r = 1; r <= 3; r++) {
    const cols = Math.ceil(n / r);
    if (r > 1 && Math.ceil(n / (r - 1)) <= 4) continue;
    const rows = rowsFor(r);
    const extraW = rows.reduce((sum, row) => sum + Math.max(0, ...row.map((i) => capOf(i) - CAP)) * UNIT_W, 0);
    const wW = (W - 24) / (cols + (cols - 1) * 0.5);
    const wH = H / (r * 3.3 + extraW + (r - 1) * 0.7 + 1.0);
    const w = Math.min(wW, wH, 70);
    if (!best || w > best.w + 2) best = { r, cols, w, rows };
  }
  const { w, rows } = best;
  const h = w * 3.3, gap = w * 0.5, rowGap = w * 0.7;
  // liquid fills the round body right up to where the shoulder starts curving in
  const g = bottleGeo(w, h);
  unit = (h - g.s - (g.yS - w * 0.06)) / CAP;
  const hOf = (i) => h + (capOf(i) - CAP) * unit;
  const rowH = rows.map((row) => Math.max(h, ...row.map(hOf)));
  const totalH = rowH.reduce((a, b) => a + b, 0) + (rows.length - 1) * rowGap;
  let y = (H - totalH) / 2 + w * 0.4;
  pos = new Array(n);
  rows.forEach((row, ri) => {
    const k = row.length;
    const rowW = k * w + (k - 1) * gap;
    let x = (W - rowW) / 2;
    // bottles stand on the same floor; a tall one reaches higher
    for (const i of row) { const hi = hOf(i); pos[i] = { x, y: y + rowH[ri] - hi, w, h: hi, gap }; x += w + gap; }
    y += rowH[ri] + rowGap;
  });
}
// which bottles go in each of r rows; cabinets cover two bottles side by
// side, so their pairs never split across rows
function rowsFor(r) {
  const n = tubes.length;
  const perRow = [];
  let left = n;
  for (let i = 0; i < r; i++) { const k = Math.ceil(left / (r - i)); perRow.push(k); left -= k; }
  const pairs = cabs.map((c) => c.idx);
  const inPair = new Set(pairs.flat());
  const singles = tubes.map((_, i) => i).filter((i) => !inPair.has(i));
  const rows = [];
  let pi = 0, si = 0;
  for (const k of perRow) {
    const row = [];
    let cap = k;
    while (pi < pairs.length && cap >= 2) { row.push(...pairs[pi++]); cap -= 2; }
    while (cap > 0 && si < singles.length) { row.push(singles[si++]); cap--; }
    rows.push(row);
  }
  while (pi < pairs.length) rows[rows.length - 1].push(...pairs[pi++]);
  while (si < singles.length) rows[rows.length - 1].push(singles[si++]);
  return rows.filter((row) => row.length);
}

function build() {
  board.innerHTML = '';
  if (shadeObs) shadeObs.disconnect();
  // a soft shadow on the floor under each bottle, kept apart from the bottle
  // so it stays put (and fades) when the bottle lifts or pours
  shades = tubes.map(() => {
    const s = document.createElement('div');
    s.className = 'shade';
    board.appendChild(s);
    return s;
  });
  els = tubes.map((_, i) => {
    const el = document.createElement('div');
    el.className = 'tube';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Tube ' + (i + 1));
    el.innerHTML = '<svg class="back" aria-hidden="true"></svg><div class="liq"></div><svg class="front" aria-hidden="true"></svg><div class="cork"></div>';
    board.appendChild(el);
    return el;
  });
  cabTimers.forEach(clearTimeout);
  cabTimers = [];
  cabEls = cabs.map((c) => {
    const d = document.createElement('div');
    d.className = 'cab';
    d.setAttribute('aria-label', 'Locked cabinet');
    d.innerHTML = '<div class="door l"><i></i></div><div class="door r"><i></i></div><div class="snowcap"></div>' +
      '<div class="lock"><svg viewBox="0 0 40 50" aria-hidden="true">' +
      '<path class="shackle" d="M11 24 V15 a9 9 0 0 1 18 0 V24" fill="none" stroke="#dfe5f0" stroke-width="5" stroke-linecap="round"/>' +
      '<rect x="4" y="21" width="32" height="26" rx="8" class="lbody"/>' +
      '<rect x="7" y="23" width="26" height="8" rx="4" fill="#fff" opacity=".28"/>' +
      '<circle cx="20" cy="32" r="3.6" fill="rgba(0,0,0,.45)"/><path d="M18.3 33 h3.4 l1 7 h-5.4z" fill="rgba(0,0,0,.45)"/></svg></div>';
    board.appendChild(d);
    return d;
  });
  cabWasOpen = cabs.map((c) => cabOpen(c));
  cabEls.forEach((d, j) => d.classList.toggle('pulse', cabPulse && !cabWasOpen[j]));
  if (window.MutationObserver) {
    shadeObs = new window.MutationObserver((list) => list.forEach((m) => syncShade(els.indexOf(m.target))));
    els.forEach((el) => shadeObs.observe(el, { attributes: true, attributeFilter: ['class'] }));
  }
  tipEl = null;
  place();
}
// The first few cabinet levels make the lock pulse in its color; the very
// first one also shows a short tip. Neither blocks play.
const CKEY = 'swirl:cabIntro', CAB_PULSE_LEVELS = 3;
let cabPulse = false, tipEl = null, tipTimer = 0;
function cabIntro() {
  cabPulse = false;
  cabEls.forEach((d) => d.classList.remove('pulse'));
  if (!cabs.length) return;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(CKEY) || '[]'); } catch (e) {}
  if (!Array.isArray(seen)) seen = [];
  if (!seen.includes(level)) {
    if (seen.length >= CAB_PULSE_LEVELS) return;
    seen.push(level);
    try { localStorage.setItem(CKEY, JSON.stringify(seen)); } catch (e) {}
  }
  cabPulse = true;
  cabEls.forEach((d, j) => d.classList.toggle('pulse', !cabOpen(cabs[j])));
  if (seen[0] === level && history.length === 0) showCabTip();
}
function showCabTip() {
  const j = cabs.findIndex((c) => !cabOpen(c));
  if (j < 0) return;
  hideCabTip(true);
  tipEl = document.createElement('div');
  tipEl.className = 'cabtip';
  tipEl.dataset.cab = String(j);
  tipEl.innerHTML = '<i aria-hidden="true"></i><span>Solve this color to open the cabinet</span>';
  board.appendChild(tipEl);
  placeCabs();
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => hideCabTip(), 7000);
}
function hideCabTip(now) {
  clearTimeout(tipTimer);
  const t = tipEl;
  tipEl = null;
  if (!t) return;
  if (now) { t.remove(); return; }
  t.classList.add('hide');
  setTimeout(() => t.remove(), 450);
}
function placeCabs() {
  cabEls.forEach((d, j) => {
    const a = pos[cabs[j].idx[0]], b = pos[cabs[j].idx[1]];
    if (!a || !b) return;
    const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x) + a.w;
    const pad = a.gap * 0.3;
    Object.assign(d.style, { left: left - pad + 'px', top: a.y - a.w * 0.12 + 'px', width: right - left + pad * 2 + 'px', height: a.h + a.w * 0.16 + 'px' });
    d.style.setProperty('--lock', colorOf(cabs[j].lock));
    d.style.setProperty('--lw', Math.round(a.w * 0.62) + 'px');
    if (tipEl && tipEl.dataset.cab === String(j)) {
      const cx = left + (right - left) / 2, bw = board.clientWidth || 360, tw = Math.min(230, bw - 16);
      const tx = Math.max(8, Math.min(bw - tw - 8, cx - tw / 2));
      const ty = a.y - a.w * 0.12 + (a.h + a.w * 0.16) / 2 + a.w * 0.5;
      Object.assign(tipEl.style, { left: tx + 'px', top: ty + 'px', width: tw + 'px' });
      tipEl.style.setProperty('--ax', cx - tx + 'px');
      tipEl.style.setProperty('--lock', colorOf(cabs[j].lock));
    }
  });
}
// Shows each cabinet shut or open. With 'anim', a cabinet that just opened
// gets its reveal: the lock shakes and pops, the doors swing wide, the
// bottles inside appear.
function syncCabs(anim) {
  cabs.forEach((c, j) => {
    const open = cabOpen(c), d = cabEls[j];
    if (!d) return;
    if (open && !cabWasOpen[j] && anim) revealCab(j);
    else if (!(open && d.classList.contains('opening'))) {
      clearTimeout(cabTimers[j]);
      d.classList.remove('opening');
      d.classList.toggle('gone', open);
      c.idx.forEach((i) => els[i] && els[i].classList.toggle('locked', !open));
    }
    cabWasOpen[j] = open;
  });
}
function revealCab(j) {
  const d = cabEls[j], c = cabs[j];
  d.classList.remove('gone', 'wiggle', 'pulse');
  if (tipEl && tipEl.dataset.cab === String(j)) hideCabTip();
  void d.offsetWidth;
  d.classList.add('opening');
  setTimeout(() => sound.reveal(), 320);
  clearTimeout(cabTimers[j]);
  cabTimers[j] = setTimeout(() => {
    c.idx.forEach((i, k) => {
      const el = els[i];
      if (!el) return;
      el.classList.remove('locked');
      try { el.animate([{ opacity: 0, scale: '0.82' }, { opacity: 1, scale: '1' }], { duration: 520, delay: k * 70, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'backwards' }); } catch (e) {}
      setTimeout(() => sparkle(i, 7), 260 + k * 70);
    });
    cabTimers[j] = setTimeout(() => { d.classList.remove('opening'); d.classList.add('gone'); }, 900);
  }, 700);
  toast(cabs.length > 1 ? 'A cabinet opened! Two more bottles to sort' : 'Cabinet open! Two more bottles to sort', 2200);
}
function syncShade(i) {
  const s = shades[i], el = els[i];
  if (!s || !el) return;
  s.classList.toggle('lifted', el.classList.contains('up'));
  s.classList.toggle('away', el.classList.contains('pouring'));
  s.classList.toggle('hide', el.classList.contains('locked'));
}
function place() {
  layout();
  els.forEach((el, i) => {
    const p = pos[i];
    Object.assign(el.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' });
    drawBottle(el, p.w, p.h);
    const sh = shades[i];
    if (sh) {
      const sw = p.w * 1.45, shh = p.w * 0.42;
      Object.assign(sh.style, { left: p.x + (p.w - sw) / 2 + p.w * 0.06 + 'px', top: p.y + p.h - shh * 0.45 + 'px', width: sw + 'px', height: shh + 'px' });
      syncShade(i);
    }
  });
  placeCabs();
  renderAll();
}

// ---------- bottle shape ----------
// A round glass bottle: short neck with a rim, curved shoulders, round bottom.
function bottleGeo(w, h) {
  const s = 1.5, nw = w * 0.5, xL = (w - nw) / 2, xR = (w + nw) / 2;
  const yTop = w * 0.07, yN = w * 0.4, yS = yN + w * 0.34, br = w * 0.3;
  return { s, nw, xL, xR, yTop, yN, yS, br };
}
const f1 = (v) => Math.round(v * 10) / 10;
function bottleD(w, h) {
  const { s, xL, xR, yTop, yN, yS, br } = bottleGeo(w, h);
  const P = (x, y) => f1(x) + ' ' + f1(y);
  return `M${P(xL, yTop)} L${P(xL, yN)} C${P(xL, yN + w * 0.2)} ${P(s, yS - w * 0.2)} ${P(s, yS)} ` +
    `L${P(s, h - br)} Q${P(s, h - s)} ${P(s + br, h - s)} L${P(w - s - br, h - s)} Q${P(w - s, h - s)} ${P(w - s, h - br)} ` +
    `L${P(w - s, yS)} C${P(w - s, yS - w * 0.2)} ${P(xR, yN + w * 0.2)} ${P(xR, yN)} L${P(xR, yTop)} Z`;
}
function drawBottle(el, w, h) {
  const g = bottleGeo(w, h), d = bottleD(w, h);
  const vb = `0 0 ${f1(w)} ${f1(h)}`;
  const back = el.querySelector('.back'), front = el.querySelector('.front'), liq = el.querySelector('.liq');
  back.setAttribute('viewBox', vb);
  front.setAttribute('viewBox', vb);
  back.innerHTML = '<defs><linearGradient id="glassG" x1="0" x2="1" y1="0" y2="0">' +
    '<stop offset="0" stop-color="#cfe0ff" stop-opacity=".26"/><stop offset=".18" stop-color="#cfe0ff" stop-opacity=".07"/>' +
    '<stop offset=".7" stop-color="#cfe0ff" stop-opacity=".04"/><stop offset="1" stop-color="#cfe0ff" stop-opacity=".22"/></linearGradient></defs>' +
    `<path class="body" d="${d}"/>`;
  const rw = g.nw + w * 0.16, rh = w * 0.14;
  const shineX = w * 0.17, shineW = Math.max(3, w * 0.085);
  const by = h - w * 0.11;
  front.innerHTML =
    `<path class="thick" d="${d}"/>` +
    `<path class="outline" d="${d}"/>` +
    `<path class="base" d="M${f1(w * 0.2)} ${f1(by)} Q${f1(w / 2)} ${f1(by + w * 0.12)} ${f1(w * 0.8)} ${f1(by)}"/>` +
    `<ellipse class="spec" cx="${f1(w * 0.3)}" cy="${f1(h - w * 0.13)}" rx="${f1(w * 0.07)}" ry="${f1(w * 0.035)}"/>` +
    `<rect class="shine" x="${f1(shineX)}" y="${f1(g.yS + w * 0.12)}" width="${f1(shineW)}" height="${f1(h - g.yS - w * 0.75)}" rx="${f1(shineW / 2)}"/>` +
    `<rect class="shine soft" x="${f1(w * 0.72)}" y="${f1(g.yS + w * 0.25)}" width="${f1(shineW * 0.6)}" height="${f1((h - g.yS) * 0.3)}" rx="${f1(shineW * 0.3)}"/>` +
    `<rect class="shine" x="${f1(g.xL + g.nw * 0.18)}" y="${f1(g.yTop + rh * 0.9)}" width="${f1(shineW * 0.7)}" height="${f1(g.yN - g.yTop - rh)}" rx="${f1(shineW * 0.35)}"/>` +
    `<rect class="rim" x="${f1((w - rw) / 2)}" y="${f1(g.yTop - rh * 0.55)}" width="${f1(rw)}" height="${f1(rh)}" rx="${f1(rh * 0.45)}"/>`;
  const clip = `path('${d}')`;
  liq.style.clipPath = clip;
  liq.style.webkitClipPath = clip;
  el.style.setProperty('--e', f1(w * 0.26) + 'px');
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  const ch = (v) => Math.round(v + (t - v) * p);
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

function runDiv(liq, color, from, count, top) {
  const d = document.createElement('div');
  d.className = 'layer' + (top ? ' top' : '');
  d.style.bottom = from * unit + 'px';
  d.style.height = count * unit + (top ? 0 : 1.5) + 'px';
  const col = colorOf(color);
  d.style.background = col;
  if (top) { d.style.setProperty('--surf', shade(col, 0.45)); d.style.setProperty('--surf2', shade(col, 0.15)); }
  liq.appendChild(d);
  return d;
}

// Draws a tube. 'moving' top layers go in a piece of their own, so a pour
// can grow or shrink just that piece (transform only, so it stays smooth).
function renderTube(i, contents, moving = 0, markDone = true) {
  const liq = els[i].querySelector('.liq');
  liq.textContent = '';
  const fixed = contents.length - moving;
  let k = 0;
  while (k < fixed) {
    let e = k;
    while (e + 1 < fixed && contents[e + 1] === contents[k]) e++;
    runDiv(liq, contents[k], k, e - k + 1, moving === 0 && e === contents.length - 1);
    k = e + 1;
  }
  const piece = moving ? runDiv(liq, contents[contents.length - 1], fixed, moving, true) : null;
  if (markDone) els[i].classList.toggle('done', isDone(contents, i));
  return piece;
}
function renderAll() {
  tubes.forEach((t, i) => {
    renderTube(i, t);
    els[i].classList.toggle('up', i === selected);
    els[i].classList.toggle('hint-from', !!hintPair && hintPair[0] === i);
    els[i].classList.toggle('hint-to', !!hintPair && hintPair[1] === i);
  });
  syncCabs(false);
  $('level-label').textContent = 'Level ' + level;
  showPours();
  $('btn-undo').classList.toggle('off', history.length === 0);
  syncShop();
}

// ---------- animation ----------
// Several pours can run at once; a new pour that needs a tube still moving
// finishes that tube's pour first.
let anims = [];
function finishOne(an) {
  if (an.done) return;
  an.done = true;
  anims = anims.filter((x) => x !== an);
  an.list.forEach((x) => { try { x.cancel(); } catch (e) {} });
  an.timers.forEach(clearTimeout);
  an.extra.forEach((x) => x.remove());
  an.el.style.zIndex = '';
  an.el.classList.remove('pouring');
  if (an.gen === gen) {
    an.tubes.forEach((i) => { if (els[i]) renderTube(i, tubes[i]); });
    if (an.after) an.after();
  }
}
function finishFor(i) { anims.filter((an) => an.tubes.includes(i)).forEach(finishOne); }
function finishAnim() { anims.slice().forEach(finishOne); }

function animatePour(a, b, before, n, after) {
  finishFor(a);
  finishFor(b);
  const pa = pos[a], pb = pos[b];
  const el = els[a];
  const D = POUR_MS;
  const dir = pa.x + pa.w / 2 <= pb.x + pb.w / 2 ? 1 : -1;
  const mouthX = pb.x + pb.w / 2 - dir * pb.w * 0.2;
  const mouthY = pb.y - pb.w * 0.6;
  const dx = mouthX - (pa.x + pa.w / 2), dy = mouthY - pa.y;
  const lift = el.classList.contains('up') ? -0.18 * pa.h : 0;
  // the emptier the tube, the further it tips
  const ang = dir * (52 + Math.max(0, CAP - before[a].length) * 9);
  el.classList.remove('up');
  el.classList.add('pouring');
  el.style.zIndex = '12';
  el.style.transformOrigin = '50% 0';
  const glide = 'cubic-bezier(.45,0,.25,1)';
  const list = [];
  list.push(el.animate([
    { transform: `translate(0px, ${lift}px) rotate(0deg)`, easing: glide },
    { transform: `translate(${dx}px, ${dy}px) rotate(${ang * 0.45}deg)`, offset: 0.3, easing: 'ease-out' },
    { transform: `translate(${dx}px, ${dy}px) rotate(${ang}deg)`, offset: 0.42 },
    { transform: `translate(${dx}px, ${dy}px) rotate(${ang}deg)`, offset: 0.72, easing: 'cubic-bezier(.3,.6,.35,1.15)' },
    { transform: 'translate(0px, 0px) rotate(0deg)' },
  ], { duration: D }));

  const drain = renderTube(a, before[a], n);
  const grow = renderTube(b, tubes[b], n, false);
  list.push(drain.animate([
    { transform: 'scaleY(1)' }, { transform: 'scaleY(1)', offset: 0.42 },
    { transform: 'scaleY(0)', offset: 0.72 }, { transform: 'scaleY(0)' },
  ], { duration: D, fill: 'forwards' }));
  list.push(grow.animate([
    { transform: 'scaleY(0)' }, { transform: 'scaleY(0)', offset: 0.45 },
    { transform: 'scaleY(1)', offset: 0.74, easing: 'ease-out' }, { transform: 'scaleY(1)' },
  ], { duration: D, fill: 'forwards' }));

  // the falling stream
  const c = before[a][before[a].length - 1];
  const col = colorOf(c);
  const st = document.createElement('div');
  st.className = 'stream';
  const sw = Math.max(5, pa.w * 0.15);
  const top = mouthY + 2;
  const land = pb.y + pb.h - before[b].length * unit;
  const H = Math.max(6, land - top);
  Object.assign(st.style, { left: mouthX - sw / 2 + 'px', top: top + 'px', width: sw + 'px', height: H + 'px', background: col, opacity: '0' });
  board.appendChild(st);
  list.push(st.animate([
    { opacity: 0, transform: 'scaleY(0)' },
    { opacity: 0, transform: 'scaleY(0)', offset: 0.39 },
    { opacity: 1, transform: 'scaleY(1)', offset: 0.46 },
    { opacity: 1, transform: 'translateY(0px) scaleY(1)', offset: 0.68 },
    { opacity: 1, transform: `translateY(${H}px) scaleY(0)`, offset: 0.76 },
    { opacity: 0, transform: `translateY(${H}px) scaleY(0)` },
  ], { duration: D, fill: 'forwards' }));

  const me = { el, tubes: [a, b], list, timers: [], extra: [st], gen, after };
  // a little splash and a wobble when the color lands
  me.timers.push(setTimeout(() => {
    for (let k = 0; k < 4; k++) {
      const s = document.createElement('div');
      s.className = 'drop';
      s.style.background = col;
      s.style.left = mouthX + 'px';
      s.style.top = land - 2 + 'px';
      s.style.setProperty('--dx', (k - 1.5) * pb.w * 0.16 + 'px');
      s.style.setProperty('--dy', -(6 + Math.random() * pb.w * 0.25) + 'px');
      board.appendChild(s);
      me.extra.push(s);
    }
    try {
      list.push(els[b].animate([{ rotate: '0deg' }, { rotate: dir * 2.5 + 'deg' }, { rotate: -dir * 1.5 + 'deg' }, { rotate: dir * 0.6 + 'deg' }, { rotate: '0deg' }], { duration: 520, easing: 'ease-out' }));
    } catch (e) { /* older phones */ }
  }, D * 0.46));
  me.timers.push(setTimeout(() => finishOne(me), D + 20));
  anims.push(me);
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
  finishFor(i);
  if (isLocked(i)) {
    if (selected !== -1) { els[selected].classList.remove('up'); selected = -1; }
    const j = cabs.findIndex((c) => c.idx.includes(i));
    const d = cabEls[j];
    if (d) { d.classList.remove('wiggle'); void d.offsetWidth; d.classList.add('wiggle'); }
    sound.nope();
    toast("Fill a bottle with the lock's color to open it", 2200);
    return;
  }
  if (selected === -1) {
    if (!tubes[i].length) return;
    if (isDone(tubes[i], i)) { nope(i); return; } // corked and finished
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
  pourStack.push(pours);
  pours++;
  showPours(true);
  const n = pour(tubes, a, b);
  selected = -1;
  hideToast();
  $('btn-undo').classList.remove('off');
  const finished = isDone(tubes[b], b) && !isDone(before[b], b);
  const solvedNow = isSolved(tubes);
  if (solvedNow) {
    won = true;
    maxLevel = Math.max(maxLevel, level + 1);
  }
  save();
  sound.pour(colorIdx(before[a][before[a].length - 1]));
  animatePour(a, b, before, n, () => {
    if (finished && els[b]) { sparkle(b); if (!solvedNow) sound.done(); }
    syncCabs(true);
    if (solvedNow) celebrate();
    else checkStuck();
  });
}
// stuck when no pour order can finish the level from here, even when some
// pours are still possible (the solver proves it; locked cabinets count)
function isStuck() {
  if (won || isSolved(tubes)) return false;
  const vis = visibleIdx();
  if (usefulMoves(vis.map((i) => tubes[i]), vis).length === 0) return true;
  return solve(tubes, { locks: cabs }) === null;
}
function checkStuck() {
  if (!isStuck()) return false;
  setPulse(true);
  hideToast();
  showStuck(true);
  return true;
}
function showStuck(on) {
  if (on) syncBottle();
  $('stuck').hidden = !on;
}

const CHEERS = ['Nice!', 'Lovely!', 'Smooth!', 'All sorted!', 'Sweet!', 'Tidy!', 'Great pour!', 'Done!'];
function celebrate() {
  sound.win();
  const underPar = pours <= parFor(level);
  const gain = LEVEL_COINS + (underPar ? PAR_BONUS : 0);
  coins += gain;
  saveCoins();
  flyCoins(gain, underPar);
  els.forEach((_, i) => { if (tubes[i].length) { hop(i, i * 45); sparkle(i, 4); } });
  toast(underPar ? 'Under par! +' + gain : CHEERS[level % CHEERS.length] + ' +' + gain, 1300);
  clearTimeout(winTimer);
  winTimer = setTimeout(nextLevel, 1300);
}

function loadLevel(n) {
  gen++;
  finishAnim();
  clearTimeout(winTimer);
  level = Math.max(1, n);
  maxLevel = Math.max(maxLevel, level);
  start = parseLevel(level);
  tubes = clone(start);
  history = [];
  pours = 0; pourStack = []; extra = 0;
  selected = -1;
  won = false;
  hintPair = null;
  setPulse(false);
  showStuck(false);
  hideCabTip(true);
  build();
  cabIntro();
  syncPicker();
  save();
  showQuote();
  tallIntro();
}
function nextLevel() { hideToast(); loadLevel(level + 1); }
// The first two tall-bottle levels say what a tall bottle is for.
const TKEY = 'swirl:tallIntro';
function tallIntro() {
  const big = Math.max(...caps);
  if (big <= CAP || history.length) return;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(TKEY) || '[]'); } catch (e) {}
  if (!Array.isArray(seen)) seen = [];
  if (!seen.includes(level)) {
    if (seen.length >= 2) return;
    seen.push(level);
    try { localStorage.setItem(TKEY, JSON.stringify(seen)); } catch (e) {}
  }
  const n = caps.filter((c) => c > CAP).length;
  setTimeout(() => toast(n > 1 ? 'Two tall bottles! Each one fits all of one color.' : 'A tall bottle! It holds ' + big + ', and one color has exactly ' + big + ' to fill it.', 4200), 900);
}

function undo() {
  if (won) return;
  finishAnim();
  clearHint();
  setPulse(false);
  showStuck(false);
  if (!history.length) { toast('Nothing to undo yet', 1400); return false; }
  const prev = tubes;
  tubes = history.pop();
  pours = pourStack.length ? pourStack.pop() : 0;
  selected = -1;
  hideToast();
  renderAll();
  // a quick, smooth slide of the levels that changed
  tubes.forEach((t, i) => {
    if (t.join() === prev[i].join()) return;
    const liq = els[i].querySelector('.liq');
    const dy = (t.length - prev[i].length) * unit;
    liq.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0px)' }], { duration: 160, easing: 'ease-out' });
  });
  save();
  return true;
}

function restart() {
  if (won) return;
  finishAnim();
  clearHint();
  setPulse(false);
  showStuck(false);
  if (tubes.every((t, i) => t.join() === start[i].join())) { toast('Already at the start', 1400); return; }
  history.push(clone(tubes));
  pourStack.push(pours);
  pours = 0;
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
  const res = solve(tubes, { locks: cabs });
  if (res && res.length) {
    hintPair = [res[0][0], res[0][1]];
    renderAll();
    toast('Pour the yellow-glow tube into the green-glow tube', 3000);
  } else if (res === null) {
    checkStuck();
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

// ---------- pours and coins ----------
function showPours(bump) {
  const par = parFor(level);
  const el = $('pour-label');
  el.textContent = 'Pours ' + pours + ' / ' + par;
  el.classList.toggle('over', pours > par);
  if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}
function loadCoins() { try { coins = Math.max(0, parseInt(localStorage.getItem(COIN_KEY), 10) || 0); } catch (e) { coins = 0; } shownCoins = coins; drawCoins(); }
function saveCoins() { try { localStorage.setItem(COIN_KEY, String(coins)); } catch (e) {} syncShop(); }
function drawCoins(bump) {
  $('coin-count').textContent = String(shownCoins);
  if (bump) { const c = $('coins'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
}
let coinLayer = null;
// Coins burst out of the tubes, then sweep up into the chest. Nothing here
// takes taps, so play carries on underneath.
function flyCoins(gain, big) {
  if (!coinLayer) { coinLayer = document.createElement('div'); coinLayer.className = 'coin-layer'; document.body.appendChild(coinLayer); }
  const chest = $('coins').querySelector('.chest').getBoundingClientRect();
  const br = board.getBoundingClientRect();
  const tx = chest.left + chest.width / 2, ty = chest.top + chest.height / 2;
  const sx = br.left + br.width / 2, sy = br.top + br.height * 0.45;
  const n = big ? 12 : 8;
  const per = gain / n;
  let landed = 0, owed = 0;
  for (let k = 0; k < n; k++) {
    const c = document.createElement('div');
    c.className = 'fcoin';
    c.innerHTML = '<i></i>';
    coinLayer.appendChild(c);
    const ang = (k / n) * Math.PI * 2 + Math.random() * 0.6;
    const r = 50 + Math.random() * 45;
    const bx = sx + Math.cos(ang) * r, by = sy + Math.sin(ang) * r * 0.7;
    // a bend partway up so each coin travels on a curve
    const mx = bx + (tx - bx) * 0.45 + (Math.random() - 0.5) * 80, my = by + (ty - by) * 0.55;
    const anim = c.animate([
      { transform: `translate(${sx}px,${sy}px) scale(.3)`, opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
      { transform: `translate(${bx}px,${by}px) scale(1.1)`, opacity: 1, offset: 0.28 },
      { transform: `translate(${bx}px,${by - 6}px) scale(1)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.5,0,.9,.5)' },
      { transform: `translate(${mx}px,${my}px) scale(.9)`, opacity: 1, offset: 0.72 },
      { transform: `translate(${tx}px,${ty}px) scale(.55)`, opacity: 0.9 },
    ], { duration: 1050, delay: k * 55, fill: 'both' });
    const land = () => {
      c.remove();
      landed++;
      owed += per;
      const add = landed === n ? coins - shownCoins : Math.floor(owed);
      owed -= add;
      shownCoins = Math.min(coins, shownCoins + add);
      drawCoins(true);
      if (landed === n) { shownCoins = coins; drawCoins(true); sound.coin(); }
    };
    if (anim && anim.finished) anim.finished.then(land, land); else setTimeout(land, 1050 + k * 55);
  }
  const g = document.createElement('div');
  g.className = 'gain';
  g.textContent = '+' + gain;
  document.body.appendChild(g);
  const gx = chest.left - 10, gy = chest.bottom + 4;
  g.style.left = gx + 'px'; g.style.top = gy + 'px';
  const ga = g.animate([
    { opacity: 0, transform: 'translateY(6px)' },
    { opacity: 1, transform: 'translateY(0)', offset: 0.2 },
    { opacity: 1, transform: 'translateY(0)', offset: 0.75 },
    { opacity: 0, transform: 'translateY(-8px)' },
  ], { duration: 1900, delay: 700, fill: 'both' });
  if (ga && ga.finished) ga.finished.then(() => g.remove(), () => g.remove()); else setTimeout(() => g.remove(), 2700);
}
function syncBottle() {
  const btn = $('stuck-bottle'), sh = $('stuck-shuffle');
  const canB = extra < MAX_EXTRA, canS = canShuffle();
  btn.hidden = !canB;
  sh.hidden = !canS;
  btn.disabled = coins < BOTTLE_PRICE;
  sh.disabled = coins < SHUFFLE_PRICE;
  $('bottle-price').textContent = String(BOTTLE_PRICE);
  $('bottle-text').textContent = coins < BOTTLE_PRICE ? 'Extra bottle (you have ' + coins + ')' : 'Buy extra bottle';
  $('shuffle-text').textContent = coins < SHUFFLE_PRICE ? 'Shuffle the colors (you have ' + coins + ')' : 'Shuffle the colors';
  const head = "There's no way to finish from here. ";
  let msg;
  if (canB && canS) msg = coins >= BOTTLE_PRICE ? 'Buy an extra bottle for 100 coins, or shuffle the colors for 50?'
    : 'An extra bottle costs 100 coins and a shuffle costs 50, or undo a few pours.';
  else if (canB) msg = coins >= BOTTLE_PRICE ? 'Buy an extra bottle for 100 coins?' : 'An extra bottle costs 100 coins, or undo a few pours.';
  else if (canS) msg = 'Shuffle the colors for 50 coins, or undo a few pours.';
  else msg = 'Undo a few pours or start again.';
  $('stuck-msg').textContent = head + msg;
}
// Spend coins on one more empty bottle for this level. It stays through
// undo and restart until the level changes.
function buyBottle() {
  if (won || extra >= MAX_EXTRA || coins < BOTTLE_PRICE) return false;
  finishAnim();
  coins -= BOTTLE_PRICE; shownCoins = coins;
  saveCoins(); drawCoins(true);
  extra++;
  tubes.push([]); start.push([]); caps.push(CAP);
  history.forEach((h) => h.push([]));
  selected = -1;
  showStuck(false);
  setPulse(false);
  build();
  save();
  els[els.length - 1].animate([{ transform: 'translateY(-30px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  toast('Extra bottle added', 1600);
  return true;
}
$('stuck-bottle').addEventListener('click', () => { sound.unlock(); buyBottle(); });
$('stuck-shuffle').addEventListener('click', () => { sound.unlock(); shuffleColors(); });

// ---------- shuffle ----------
// Nate (Dec 10): 50 coins to reshuffle the colors in the bottles still in
// play. Finished and locked bottles stay as they are, and each bottle keeps
// how full it is. Only a mix that can still be finished is used; undo brings
// the old mix back.
const SHUFFLE_PRICE = 50;
function shuffleSpots() {
  const L = lockedSet();
  return tubes.map((_, i) => i).filter((i) => !L.has(i) && tubes[i].length && !isDone(tubes[i], i));
}
function canShuffle() {
  const idx = shuffleSpots();
  return idx.length >= 2 && new Set(idx.flatMap((i) => tubes[i])).size >= 2;
}
function findShuffle() {
  const idx = shuffleSpots();
  const pool = idx.flatMap((i) => tubes[i]);
  const now = idx.map((i) => tubes[i].join()).join('|');
  let best = null, bestLen = Infinity, fallback = null;
  for (let tries = 0, found = 0; tries < 60 && found < 6; tries++) {
    const p = pool.slice();
    for (let k = p.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [p[k], p[j]] = [p[j], p[k]]; }
    const t = clone(tubes);
    let at = 0;
    idx.forEach((i) => { const n = tubes[i].length; t[i] = p.slice(at, at + n); at += n; });
    if (idx.map((i) => t[i].join()).join('|') === now) continue;
    // a fresh mix, not one that hands over finished bottles
    if (tries < 40 && idx.some((i) => isDone(t[i], i))) continue;
    const r = solve(t, { locks: cabs, runs: 30, limit: 20000 });
    if (r && r.length) { found++; if (r.length < bestLen) { best = t; bestLen = r.length; } }
    else if (r === undefined && !fallback) fallback = t;
  }
  return best || fallback;
}
function shuffleColors() {
  if (won) return false;
  finishAnim();
  clearHint();
  if (coins < SHUFFLE_PRICE) { toast('A shuffle costs 50 coins. You have ' + coins + '.', 2000); return false; }
  if (!canShuffle()) { toast('Nothing left to shuffle', 1600); return false; }
  const t = findShuffle();
  if (!t) { toast("Couldn't find a better mix. No coins spent.", 2200); return false; }
  coins -= SHUFFLE_PRICE; shownCoins = coins;
  saveCoins(); drawCoins(true);
  history.push(clone(tubes));
  pourStack.push(pours);
  const moved = shuffleSpots();
  tubes = t;
  selected = -1;
  showStuck(false);
  setPulse(false);
  renderAll();
  moved.forEach((i) => { els[i].classList.remove('mixing'); void els[i].offsetWidth; els[i].classList.add('mixing'); });
  setTimeout(() => moved.forEach((i) => els[i] && els[i].classList.remove('mixing')), 600);
  sound.pour(colorIdx(t[moved[0]][t[moved[0]].length - 1]));
  save();
  toast('Colors shuffled. Undo brings the old mix back.', 2200);
  return true;
}

// ---------- buy anytime ----------
// The bar's bottle and shuffle buttons work at any point in a level. Each
// asks once before spending coins.
let shopWhat = '';
function syncShop() {
  const full = extra >= MAX_EXTRA;
  $('btn-bottle').classList.toggle('off', full || coins < BOTTLE_PRICE);
  $('btn-shuffle').classList.toggle('off', coins < SHUFFLE_PRICE);
}
function openShop(what) {
  if (won) return;
  shopWhat = what;
  const bottle = what === 'bottle';
  const price = bottle ? BOTTLE_PRICE : SHUFFLE_PRICE;
  if (bottle && extra >= MAX_EXTRA) { toast('This level already has ' + MAX_EXTRA + ' extra bottles', 1800); return; }
  if (!bottle && !canShuffle()) { toast('Nothing left to shuffle', 1600); return; }
  $('shop-title').textContent = bottle ? 'Extra bottle' : 'Shuffle the colors';
  $('shop-msg').textContent = coins < price
    ? (bottle ? 'An extra bottle costs 100 coins. You have ' + coins + '. Finish levels to earn more.'
              : 'A shuffle costs 50 coins. You have ' + coins + '. Finish levels to earn more.')
    : (bottle ? 'Add an empty bottle to this level for 100 coins? It stays until you move on.'
              : 'Mix up the colors in the bottles still in play for 50 coins? Finished bottles stay put.');
  $('shop-yes-text').textContent = bottle ? 'Buy bottle' : 'Shuffle';
  $('shop-price').textContent = String(price);
  $('shop-yes').disabled = coins < price;
  $('shop').hidden = false;
}
function closeShop() { $('shop').hidden = true; shopWhat = ''; }
$('btn-bottle').addEventListener('click', () => { sound.unlock(); openShop('bottle'); });
$('btn-shuffle').addEventListener('click', () => { sound.unlock(); openShop('shuffle'); });
$('shop-no').addEventListener('click', closeShop);
$('shop').addEventListener('click', (e) => { if (e.target === $('shop')) closeShop(); });
$('shop-yes').addEventListener('click', () => {
  const what = shopWhat;
  closeShop();
  if (what === 'bottle') buyBottle(); else if (what === 'shuffle') shuffleColors();
});

// ---------- quotes ----------
const QKEY = 'swirl:quote';
let qIndex = 0;      // the quote shown for this level
let qBrowse = 0;     // where the browse card is
function nextQuoteIndex() {
  let n = 0;
  try { n = (parseInt(localStorage.getItem(QKEY), 10) || 0); localStorage.setItem(QKEY, String(n + 1)); } catch (e) {}
  return n;
}
function showQuote() {
  qIndex = nextQuoteIndex();
  const q = $('quote');
  q.textContent = quoteAt(qIndex);
  q.classList.remove('play'); void q.offsetWidth; q.classList.add('play');
}
function renderQCard() {
  $('qtext').textContent = quoteAt(qBrowse);
  $('qnum').textContent = (((qBrowse % QUOTES.length) + QUOTES.length) % QUOTES.length + 1) + ' of ' + QUOTES.length;
}
function openQCard(on) {
  if (on) { qBrowse = qIndex; renderQCard(); $('quote').classList.remove('play'); }
  $('qcard').hidden = !on;
}
$('btn-quote').addEventListener('click', () => { openTray(false); openQCard(true); });
$('q-prev').addEventListener('click', () => { qBrowse--; renderQCard(); });
$('q-next').addEventListener('click', () => { qBrowse++; renderQCard(); });
// a tap outside a card closes it and does nothing else
function closeOnScrim(id, close) {
  $(id).addEventListener('pointerdown', (e) => {
    if (e.target !== $(id)) return;
    e.preventDefault(); e.stopPropagation();
    close();
    const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 600);
  });
}
closeOnScrim('qcard', () => openQCard(false));
closeOnScrim('stuck', () => showStuck(false));
$('stuck-undo').addEventListener('click', () => { sound.unlock(); showStuck(false); undo(); });
$('stuck-restart').addEventListener('click', () => { sound.unlock(); showStuck(false); restart(); });

// ---------- start ----------
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
// re-fit after the phone turns (iOS reports the new size a moment late)
let lastSize = '';
function refit(force) {
  const k = board.clientWidth + 'x' + board.clientHeight;
  if (!force && k === lastSize) return;
  lastSize = k;
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  finishAnim();
  place();
  drawXmas();
}
function refitSoon() {
  requestAnimationFrame(() => refit());
  setTimeout(() => refit(), 250);
  setTimeout(() => refit(), 700);
}
window.addEventListener('resize', refitSoon);
window.addEventListener('orientationchange', refitSoon);
if (window.visualViewport) window.visualViewport.addEventListener('resize', refitSoon);
if (window.ResizeObserver) new ResizeObserver(() => refitSoon()).observe(board);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refitSoon(); });
loadCoins();
if (!restore()) { start = parseLevel(1); tubes = clone(start); }
build();
cabIntro();
drawXmas();
syncPicker();
showQuote();
if (level === 1 && history.length === 0) toast('Tap a tube, then tap where to pour', 3500);
else if (!checkStuck()) tallIntro();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// for tests
window.__swirl = { get tubes() { return tubes; }, get level() { return level; }, get history() { return history; }, tap, undo, restart, hint, loadLevel, get pos() { return pos; }, get selected() { return selected; }, get quote() { return $('quote').textContent; }, get stuckShown() { return !$('stuck').hidden; }, isStuck, checkStuck, quoteAt, buyBottle, get coins() { return coins; }, set coins(v) { coins = v; shownCoins = v; saveCoins(); drawCoins(); }, get pours() { return pours; }, get tipShown() { return !!tipEl; }, get par() { return parFor(level); }, shuffleColors, openShop, get caps() { return caps; }, get extra() { return extra; } };
