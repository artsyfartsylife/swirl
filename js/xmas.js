// Christmas border: a pine garland with baubles across the top, strings of
// lights down both sides, and a snow bank with two little trees along the bottom.
// Drawn once per screen size into one SVG that sits behind the game.
const NS = 'http://www.w3.org/2000/svg';
let svg = null, lastKey = '';

// small seeded random so the garland looks the same every time
function rng(seed) { let x = seed; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; }
const r1 = (v) => Math.round(v * 10) / 10;

function insets() {
  const hud = document.getElementById('hud'), bar = document.getElementById('bar');
  const t = hud ? parseFloat(window.getComputedStyle(hud).paddingTop) || 0 : 0;
  const b = bar ? parseFloat(window.getComputedStyle(bar).paddingBottom) || 0 : 0;
  return { t, b };
}

export function drawXmas() {
  try { draw(); } catch (e) { /* decoration only, never stop the game */ }
}
function draw() {
  const W = window.innerWidth, H = window.innerHeight;
  if (!W || !H) return;
  const { t, b } = insets();
  const key = [W, H, t, b].join('x');
  if (svg && key === lastKey) return;
  lastKey = key;
  if (!svg) {
    svg = document.createElementNS(NS, 'svg');
    svg.id = 'xmas';
    svg.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(svg, document.body.firstChild);
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  const rand = rng(1225);
  let out = '';

  // ---- top garland ----
  const n = Math.max(3, Math.round(W / 130));
  const y0 = t + 4, sag = 12;
  const greens = ['#1f6b3a', '#2a8547', '#185a31', '#33994f'];
  const baubles = ['#e23b4a', '#f4c03e', '#e23b4a', '#4fb3e8', '#f4c03e'];
  let pine = '', balls = '', bows = '';
  const yAt = (x) => { const i = Math.min(n - 1, Math.floor((x / W) * n)); const u = (x - (i * W) / n) / (W / n); return y0 + 4 * sag * u * (1 - u); };
  for (let i = 0; i < n; i++) {
    const xa = (i * W) / n, xb = ((i + 1) * W) / n;
    const steps = Math.ceil((xb - xa) / 4);
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const x = xa + (xb - xa) * u;
      const y = y0 + 4 * sag * u * (1 - u);
      for (let j = 0; j < 3; j++) {
        const rx = 7 + rand() * 5, ry = 2.6 + rand() * 1.8, a = rand() * 180;
        const ox = (rand() - 0.5) * 8, oy = (rand() - 0.5) * 10;
        pine += `<ellipse cx="${r1(x + ox)}" cy="${r1(y + oy)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${greens[(k + j) % 4]}" transform="rotate(${r1(a)} ${r1(x + ox)} ${r1(y + oy)})"/>`;
      }
    }
    if (i > 0) bows += bow(xa, y0 + 1);
  }
  // baubles hang in the open spaces between the top buttons and the title
  const spots = [];
  const gapL = [118, W / 2 - 40], gapR = [W / 2 + 40, W - 118];
  for (const [a, b2] of [gapL, gapR]) {
    const wgap = b2 - a;
    if (wgap < 24) continue;
    const k = Math.max(1, Math.floor(wgap / 70));
    for (let j = 0; j < k; j++) spots.push(a + (wgap * (j + 0.5)) / k);
  }
  spots.forEach((x, i) => {
    const yg = yAt(x) + 2, by = yg + 6 + (i % 2) * 6, col = baubles[i % baubles.length];
    balls += `<line x1="${r1(x)}" y1="${r1(yg)}" x2="${r1(x)}" y2="${r1(by)}" stroke="#d8c58a" stroke-width="1"/>` +
      `<rect x="${r1(x - 2.5)}" y="${r1(by - 1)}" width="5" height="4" rx="1" fill="#e9d27a"/>` +
      `<circle cx="${r1(x)}" cy="${r1(by + 10)}" r="8" fill="${col}"/>` +
      `<circle cx="${r1(x)}" cy="${r1(by + 10)}" r="8" fill="url(#xm-ball)"/>`;
  });
  out += `<defs><radialGradient id="xm-ball" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".85"/>` +
    `<stop offset=".25" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>` +
    `<radialGradient id="xm-glow"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>`;
  out += `<g class="garland">${pine}${balls}${bows}</g>`;

  // ---- side strings of lights ----
  const yA = t + 92, yB = H - b - 110;
  const lights = ['#ff4d5e', '#ffd34d', '#4ee08a', '#5cc2ff', '#ff8ad0'];
  if (yB - yA > 80) {
    for (const side of [0, 1]) {
      const x = side ? W - 7 : 7;
      let wire = `M${x} ${r1(yA)}`;
      const gap = 46, count = Math.floor((yB - yA) / gap);
      let bulbs = '';
      for (let k = 0; k <= count; k++) {
        const y = yA + k * gap;
        if (k > 0) wire += ` Q${x + (side ? -5 : 5) * (k % 2 ? 1 : -1)} ${r1(y - gap / 2)} ${x} ${r1(y)}`;
        const c = lights[(k + side * 2) % lights.length];
        const delay = r1(((k * 7 + side * 3) % 10) * 0.33);
        bulbs += `<g class="bulb" style="animation-delay:${delay}s">` +
          `<circle cx="${x}" cy="${r1(y + 6)}" r="9" fill="${c}" opacity=".28"/>` +
          `<rect x="${x - 2}" y="${r1(y - 1)}" width="4" height="3" rx="1" fill="#3a4a3a"/>` +
          `<ellipse cx="${x}" cy="${r1(y + 6)}" rx="3.4" ry="4.8" fill="${c}"/>` +
          `<ellipse cx="${x - 1}" cy="${r1(y + 4.5)}" rx="1" ry="1.6" fill="#fff" opacity=".7"/></g>`;
      }
      out += `<path d="${wire}" fill="none" stroke="#2c5a3c" stroke-width="1.4"/>${bulbs}`;
    }
  }

  // ---- bottom snow bank and trees ----
  const ys = H - b - 16;
  let snow = `M0 ${H} L0 ${r1(ys + 4)}`;
  const bumps = Math.max(4, Math.round(W / 70));
  for (let i = 0; i < bumps; i++) {
    const xa = (i * W) / bumps, xb = ((i + 1) * W) / bumps;
    snow += ` Q${r1((xa + xb) / 2)} ${r1(ys - 6 - rand() * 6)} ${r1(xb)} ${r1(ys + 2 + rand() * 4)}`;
  }
  snow += ` L${W} ${H} Z`;
  out += `<path d="${snow}" fill="#e9f1ff"/><path d="${snow}" fill="none" stroke="#c4d4f2" stroke-width="1"/>`;
  if (W >= 340) {
    out += tree(26, ys + 2, 0.95) + tree(W - 26, ys + 2, 0.8);
  }

  // ---- a few quiet snowflakes near the top corners ----
  const flakes = [[20, t + 70], [W - 22, t + 64], [44, t + 96], [W - 46, t + 100]];
  out += flakes.map(([x, y], i) => flake(x, y, i % 2 ? 4 : 5.5)).join('');

  svg.innerHTML = out;
}

function bow(x, y) {
  return `<g transform="translate(${r1(x)} ${r1(y + 2)})">` +
    `<path d="M0 0 C-9 -8 -13 2 -6 4 Z" fill="#d42a3a"/><path d="M0 0 C9 -8 13 2 6 4 Z" fill="#d42a3a"/>` +
    `<path d="M-1 1 L-6 13 L-2 11 Z M1 1 L6 13 L2 11 Z" fill="#b81f2e"/><circle r="2.6" fill="#f05060"/></g>`;
}
function tree(x, base, s) {
  const g = (y, w, h) => `<path d="M${r1(-w)} ${r1(y)} L0 ${r1(y - h)} L${r1(w)} ${r1(y)} Z" fill="#1f6b3a"/>` +
    `<path d="M0 ${r1(y - h)} L${r1(w)} ${r1(y)} L${r1(w * 0.3)} ${r1(y)} Z" fill="#185a31"/>`;
  return `<g transform="translate(${r1(x)} ${r1(base)}) scale(${s})">` +
    `<rect x="-3" y="-6" width="6" height="7" fill="#7a4a24"/>` +
    g(-5, 17, 18) + g(-17, 14, 17) + g(-29, 10, 15) +
    `<circle cx="-7" cy="-10" r="2" fill="#ff4d5e"/><circle cx="6" cy="-20" r="2" fill="#ffd34d"/><circle cx="-4" cy="-30" r="1.8" fill="#5cc2ff"/>` +
    `<path d="M0 -50 l2.2 4.6 5 .6 -3.7 3.4 1 5 -4.5 -2.5 -4.5 2.5 1 -5 -3.7 -3.4 5 -.6 Z" fill="#ffd34d"/></g>`;
}
function flake(x, y, r) {
  let d = '';
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3, dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    d += `M${r1(x - dx)} ${r1(y - dy)} L${r1(x + dx)} ${r1(y + dy)} `;
  }
  return `<path d="${d}" stroke="#cfe0ff" stroke-width="1.2" stroke-linecap="round" opacity=".45"/>`;
}
