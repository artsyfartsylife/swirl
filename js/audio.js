// Small piano sounds from real recordings (Salamander Grand Piano, CC BY 3.0).
// Nothing here ever waits or throws; notes not loaded yet are skipped.
const SAMPLES = [39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78];

export class Sound {
  constructor(base = 'sounds/') {
    this.on = true;
    this.base = base;
    this.ctx = null;
    this.buffers = new Map();
    this.loading = false;
  }
  unlock() {
    if (!this.on) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) {}
        this.ctx = new AC();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.55;
        this.out.connect(this.ctx.destination);
      }
      if (this.ctx.state !== 'running') { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      this.load();
    } catch (e) { /* ignore */ }
  }
  load() {
    if (this.loading || !this.ctx) return;
    this.loading = true;
    for (const m of SAMPLES) {
      fetch(this.base + 'p' + m + '.mp3')
        .then((r) => r.arrayBuffer())
        .then((b) => new Promise((ok, bad) => this.ctx.decodeAudioData(b, ok, bad)))
        .then((buf) => this.buffers.set(m, buf))
        .catch(() => {});
    }
  }
  note(midi, vol = 0.5, delay = 0) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    try {
      let best = null;
      for (const m of SAMPLES) if (this.buffers.has(m) && (best === null || Math.abs(m - midi) < Math.abs(best - midi))) best = m;
      if (best === null) return;
      const t = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.get(best);
      src.playbackRate.value = Math.pow(2, (midi - best) / 12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.setTargetAtTime(0, t + 1.2, 0.4);
      src.connect(g).connect(this.out);
      src.start(t);
      src.stop(t + 3);
    } catch (e) { /* ignore */ }
  }
  // a soft note for a pour; each color has its own note
  pour(color) { const scale = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81]; this.note(scale[color % 10], 0.32); }
  done() { [72, 76, 79].forEach((m, i) => this.note(m, 0.4, i * 0.07)); }
  win() { [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => this.note(m, 0.38, i * 0.06)); }
  nope() { this.note(48, 0.22); }
  // a light double ping when coins land in the chest
  reveal() { [67, 72, 76, 79, 84, 88].forEach((m, i) => this.note(m, 0.34, i * 0.08)); }
  coin() { [88, 91].forEach((m, i) => this.note(m, 0.18, i * 0.05)); }
}
