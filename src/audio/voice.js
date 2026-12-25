// The spoken word: every line of the story has its recording (scripts/voices).
// A line is fetched as it is needed, the next ones ahead of it; while one
// sounds the music falls back and the speaker's mouth follows its loudness.

import { get } from '../core/net.js';
import { lineId, voiceOf } from './casting.js';
import { record } from './score.js';

const DIR = 'voice/', RATE = 24000, KEPT = 24;

export class Voice {
  constructor(on) {
    this.on = on;
    this.kept = new Map(); // id -> buffer, or a promise of one
    this.now = null;
    this.index = null;
    get(`${DIR}index.json`, 'json').then((i) => { this.index = i; }).catch(() => {});
  }

  /** Called when the browser first allows sound. */
  open(ctx, out, hall) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 1.15;
    this.ear = ctx.createAnalyser();
    this.ear.fftSize = 512;
    this.wave = new Float32Array(512);
    const air = ctx.createGain();
    air.gain.value = 0.10;
    this.out.connect(this.ear);
    this.out.connect(out);
    this.out.connect(air).connect(hall);
  }

  id(who, text, child) { const id = lineId(voiceOf(who, child), text); return this.index?.[id] ? id : null; }

  get(id) {
    let b = this.kept.get(id);
    if (b) { this.kept.delete(id); this.kept.set(id, b); return b; }
    b = record(`${DIR}${id}.mp3`, RATE, 1).then((x) => { if (this.kept.has(id)) this.kept.set(id, x); return x; });
    b.catch(() => this.kept.delete(id));
    this.kept.set(id, b);
    if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value);
    return b;
  }

  /** Have these [who, text] lines at hand. */
  ahead(lines, child) {
    if (!this.on || !this.ctx) return;
    for (const [who, text] of lines) { const id = this.id(who, text, child); if (id) this.get(id); }
  }

  /**
   * Say a line. Returns { len, at, level, over } to follow it by, or null
   * where there is no recording or no sound.
   */
  say(who, text, child = false) {
    this.stop();
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return null;
    const id = this.id(who, text, child);
    if (!id) { if (this.index) (this.missed ??= new Set()).add(`${who}|${text}`); return null; }
    const h = (this.now = { len: this.index[id], at: 0, level: 0, over: false, began: null, waited: 0 });
    Promise.resolve(this.get(id)).then((b) => {
      if (this.now !== h || h.over) return;
      const s = (h.src = this.ctx.createBufferSource()), g = (h.gain = this.ctx.createGain());
      s.buffer = b;
      s.connect(g).connect(this.out);
      s.onended = () => { h.over = true; if (this.now === h) this.now = null; };
      s.start(this.ctx.currentTime + 0.03);
      h.began = this.ctx.currentTime + 0.03;
      h.len = b.duration;
    }).catch(() => { h.over = h.lost = true; if (this.now === h) this.now = null; });
    return h;
  }

  stop() {
    const h = this.now;
    this.now = null;
    if (!h) return;
    h.over = true;
    if (!h.src) return;
    const t = this.ctx.currentTime;
    h.gain.gain.setTargetAtTime(0, t, 0.03);
    h.src.stop(t + 0.15);
  }

  /** The game is paused: the speaker holds his breath. */
  hold(on) {
    const h = this.now;
    if (!h?.src) return;
    if (on && !h.held) { h.held = this.ctx.currentTime; h.src.playbackRate.value = 0; }
    else if (!on && h.held) { h.began += this.ctx.currentTime - h.held; h.held = 0; h.src.playbackRate.value = 1; }
  }

  get speaking() { return !!this.now; }

  update() {
    const h = this.now, t = this.ctx.currentTime, dt = Math.min(0.1, t - (this.last ?? t));
    this.last = t;
    if (!h) return;
    // It does not come. A long halt while a chapter is made ready does not count.
    if (h.began === null) { if ((h.waited += dt) > 5) { h.over = h.lost = true; this.now = null; } return; }
    h.at = Math.max(0, t - h.began);
    this.ear.getFloatTimeDomainData(this.wave);
    let e = 0;
    for (const x of this.wave) e += x * x;
    h.level = Math.min(1, Math.sqrt(e / this.wave.length) * 7);
  }

  set(on) { this.on = on; if (!on) this.stop(); }
}
