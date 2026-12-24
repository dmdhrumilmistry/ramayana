// Every sound is synthesized in the browser at load: no samples.
//   score   written live, bar by bar, in score.js
//   foley   wind rush scaled by speed, tail catch whips, landings, splashes,
//           mace strikes, fire crackle, temple bells and the conch
// The mix is a function of game state, set every frame (after swing city).

import { Score } from './score.js';

const SR = 44100;

function buffer(ctx, seconds, fill) {
  const n = Math.floor(seconds * SR);
  const b = ctx.createBuffer(2, n, SR);
  const L = b.getChannelData(0), R = b.getChannelData(1);
  fill(L, R, n);
  return b;
}

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;

function bell(L, R, at, f, amp, dur = 3) {
  // Inharmonic partials of a temple bell.
  const parts = [[1, 1], [2.41, 0.6], [3.9, 0.35], [5.4, 0.22], [0.5, 0.4], [6.8, 0.1]];
  const n = Math.floor(SR * dur);
  for (let i = 0; i < n && at + i < L.length; i++) {
    const t = i / SR;
    let v = 0;
    for (const [k, a] of parts) v += Math.sin(2 * Math.PI * f * k * t + k) * a * Math.exp(-t * (1.2 + k * 0.6));
    v *= Math.min(1, t * 400);
    L[at + i] += v * amp;
    R[at + i] += v * amp * (0.9 + 0.1 * Math.sin(t * 5));
  }
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.on = localStorage.getItem('sundara.sound') !== 'off';
    this.musicOn = localStorage.getItem('sundara.music') !== 'off';
    this.ready = false;
    this.piece = null;
  }

  async start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.8 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    // A shared hall reverb.
    this.verb = ctx.createConvolver();
    this.verb.buffer = buffer(ctx, 2.8, (L, R, n) => {
      for (let i = 0; i < n; i++) { const e = Math.pow(1 - i / n, 3); L[i] = rnd() * e; R[i] = rnd() * e; }
    });
    const vg = ctx.createGain();
    vg.gain.value = 0.35;
    this.verb.connect(vg).connect(this.master);
    this.build();
    this.score = new Score(ctx, this.master, this.verb);
    this.score.on = this.musicOn;
    this.score.build().then(() => { if (this.piece != null) this.score.play(this.piece); });
    this.ready = true;
    // Nothing plays while the page is out of sight.
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
  }

  /** The music for a chapter (its number) or a piece by name. */
  music(what) {
    this.piece = what;
    if (this.score?.ready) this.score.play(what);
  }

  setMusic(v) {
    this.musicOn = v;
    localStorage.setItem('sundara.music', v ? 'on' : 'off');
    if (this.score) this.score.on = v;
  }

  sting(kind) { this.score?.sting(kind); }

  setOn(v) {
    this.on = v;
    localStorage.setItem('sundara.sound', v ? 'on' : 'off');
    if (this.master) this.master.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.1);
  }

  loop(buf, gain = 0, toVerb = 0.2) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const g = ctx.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.master);
    if (toVerb) { const v = ctx.createGain(); v.gain.value = toVerb; g.connect(v).connect(this.verb); }
    s.start();
    return { src: s, gain: g };
  }

  build() {
    const ctx = this.ctx;
    // Wind: band-passed noise loop, shaped live.
    const noise = buffer(ctx, 4, (L, R, n) => { for (let i = 0; i < n; i++) { L[i] = rnd(); R[i] = rnd(); } });
    this.noise = noise;
    const w = ctx.createBufferSource();
    w.buffer = noise;
    w.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    w.connect(this.windFilter).connect(this.windGain).connect(this.master);
    w.start();
    // Fire crackle bed.
    this.fire = this.loop(buffer(ctx, 3, (L, R, n) => {
      let lp = 0;
      for (let i = 0; i < n; i++) {
        lp = lp * 0.97 + rnd() * 0.03;
        const crack = Math.random() < 0.0009 ? 1 : 0;
        L[i] = lp * 2 + crack * rnd(); R[i] = lp * 2 + crack * rnd();
      }
    }), 0, 0.1);
    // One-shots.
    // A throat: a buzz at f(t), shaped by a few resonances that may move.
    const throat = (dur, f, forms, env, breath = 0.05, gain = 0.4) => buffer(ctx, dur, (L, R, n) => {
      let ph = 0;
      const z = forms.map(() => [0, 0]);
      for (let i = 0; i < n; i++) {
        const t = i / SR, u = t / dur;
        ph += f(t, u) / SR;
        const x = ((ph % 1) * 2 - 1) * 0.6 + rnd() * breath;
        let v = 0;
        forms.forEach(([c, bw, a], k) => {
          const w = (2 * Math.PI * (typeof c === 'function' ? c(u) : c)) / SR, r = Math.exp((-Math.PI * bw) / SR), y = x * (1 - r) + 2 * r * Math.cos(w) * z[k][0] - r * r * z[k][1];
          z[k][1] = z[k][0]; z[k][0] = y; v += y * a;
        });
        v = Math.tanh(v * env(t, u)) * gain;
        L[i] = v; R[i] = v;
      }
    });
    const swell = (t, u) => Math.min(1, u * 7) * Math.min(1, (1 - u) * 3.5);
    this.shots = {
      moo: throat(1.9, (t, u) => 112 + 46 * Math.sin(Math.min(1, u * 1.5) * Math.PI * 0.8) - 14 * u + 2 * Math.sin(t * 34), [[(u) => 260 + 330 * Math.sin(Math.min(1, u * 1.3) * Math.PI), 90, 3], [(u) => 780 + 260 * u, 140, 1.2], [2300, 300, 0.35]], swell),
      bleat: throat(0.75, (t) => 390 + 34 * Math.sin(t * 62), [[820, 130, 2.4], [1750, 200, 1.6], [2900, 300, 0.7]], (t, u) => swell(t, u) * (0.65 + 0.35 * Math.sin(t * 62)), 0.12),
      trumpet: throat(1.5, (t, u) => 340 + 330 * Math.min(1, u * 4) - 170 * u * u + 26 * Math.sin(t * 52), [[720, 200, 2], [1500, 260, 1.8], [2700, 420, 1.2]], swell, 0.35, 0.34),
      peacock: throat(1.15, (t, u) => (u < 0.35 ? 620 + 900 * u : 935 - 420 * (u - 0.35)), [[1150, 160, 2.2], [2350, 240, 1.6]], (t, u) => Math.min(1, u * 14) * Math.min(1, (1 - u) * 4) * (Math.abs(u - 0.36) < 0.04 ? 0.35 : 1), 0.06, 0.3),
      bell: buffer(ctx, 3.2, (L, R) => bell(L, R, 0, 520, 0.25)),
      bellLow: buffer(ctx, 4, (L, R) => bell(L, R, 0, 260, 0.3, 4)),
      conch: buffer(ctx, 2.6, (L, R, n) => {
        let ph = 0;
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          const f = 233 * (1 + 0.03 * Math.min(1, t * 2)) * (1 + 0.004 * Math.sin(t * 30));
          ph += (2 * Math.PI * f) / SR;
          const env = Math.min(1, t * 3) * Math.min(1, (2.6 - t) * 1.5);
          const v = (Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph) + 0.25 * Math.sin(5 * ph) + rnd() * 0.08) * env * 0.18;
          L[i] = v; R[i] = v;
        }
      }),
      whip: buffer(ctx, 0.5, (L, R, n) => {
        let lp = 0;
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          const k = 0.05 + 0.9 * Math.min(1, t * 8);
          lp += (rnd() - lp) * k * 0.5;
          const v = lp * Math.exp(-t * 9) * 0.6 + Math.sin(2 * Math.PI * (900 - 1400 * t) * t) * Math.exp(-t * 18) * 0.15;
          L[i] = v; R[i] = v;
        }
      }),
      thud: buffer(ctx, 0.6, (L, R, n) => {
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          const v = Math.sin(2 * Math.PI * (60 + 80 * Math.exp(-t * 20)) * t) * Math.exp(-t * 9) * 0.8 + rnd() * Math.exp(-t * 40) * 0.2;
          L[i] = v; R[i] = v;
        }
      }),
      splash: buffer(ctx, 1.4, (L, R, n) => {
        let lp = 0;
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          lp = lp * 0.8 + rnd() * 0.2;
          const v = (rnd() * 0.5 + lp) * Math.exp(-t * 3) * Math.min(1, t * 60) * 0.5;
          L[i] = v; R[i] = v * 0.9;
        }
      }),
      strike: buffer(ctx, 0.5, (L, R, n) => {
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          const v = (Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 14) + rnd() * Math.exp(-t * 30) * 0.5 + Math.sin(2 * Math.PI * 1830 * t) * Math.exp(-t * 20) * 0.2) * 0.7;
          L[i] = v; R[i] = v;
        }
      }),
      roar: buffer(ctx, 1.6, (L, R, n) => {
        let lp = 0, ph = 0;
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          const f = 95 + 30 * Math.sin(t * 3) - t * 20;
          ph += (2 * Math.PI * f) / SR;
          lp = lp * 0.85 + rnd() * 0.15;
          const env = Math.min(1, t * 6) * Math.min(1, (1.6 - t) * 2);
          const v = (Math.tanh(Math.sin(ph) * 3) * 0.5 + lp * 0.9) * env * 0.5;
          L[i] = v; R[i] = v;
        }
      }),
      ignite: buffer(ctx, 1.2, (L, R, n) => {
        let lp = 0;
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          lp = lp * 0.95 + rnd() * 0.05;
          const v = (lp * 3 + rnd() * 0.2) * Math.min(1, t * 20) * Math.exp(-t * 2.5) * 0.6;
          L[i] = v; R[i] = v;
        }
      }),
    };
  }

  play(name, gain = 1, rate = 1) {
    if (!this.ready || !this.on) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.shots[name];
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.master);
    const v = this.ctx.createGain();
    v.gain.value = 0.3;
    g.connect(v).connect(this.verb);
    s.start();
  }

  /** Chime that climbs Bhūpālī with each checkpoint. */
  chime(step) {
    const scale = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
    const k = scale[step % 5] * Math.pow(2, Math.floor(step / 5) % 2);
    this.play('bell', 0.6, k);
  }

  /** Called every frame with the state of play. */
  mix(state) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const sp = Math.min(1, state.speed / 70);
    this.windGain.gain.setTargetAtTime(0.02 + sp * sp * 0.5, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(250 + sp * 1600, t, 0.2);
    this.score.mix(state.drive ?? 0, state.quiet ?? 0, state.music ?? 1);
    this.fire.gain.gain.setTargetAtTime(Math.min(1, state.fire) * 0.7, t, 0.5);
  }
}
