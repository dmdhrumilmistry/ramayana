// Every sound is synthesized in the browser at load: no samples.
//   score   a tanpura drone (Pa Sa Sa Sa) with buzzing jawari, a tabla loop
//           in teental that thickens with flow, and bansuri phrases in
//           rāga Bhūpālī (S R G P D)
//   foley   wind rush scaled by speed, tail catch whips, landings, splashes,
//           mace strikes, fire crackle, temple bells and the conch
// The mix is a function of game state, set every frame (after swing city).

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

/** Karplus-Strong string with a buzzing bridge, for the tanpura. */
function pluck(out, start, freq, dur, amp, buzz = 0.25) {
  const period = Math.round(SR / freq);
  const line = new Float32Array(period);
  for (let i = 0; i < period; i++) line[i] = rnd();
  let idx = 0, last = 0;
  const n = Math.min(out.length - start, Math.floor(dur * SR));
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % period];
    let v = 0.4985 * (cur + next);
    line[idx] = v;
    idx = (idx + 1) % period;
    // Jawari: a soft clipping bridge that brightens the attack and shimmers.
    const env = Math.exp(-i / (SR * dur * 0.45));
    const s = Math.tanh(cur * (1 + buzz * 6)) * env;
    last = last * 0.6 + s * 0.4;
    out[start + i] += last * amp;
  }
}

function tablaStroke(L, R, at, kind, amp) {
  // dha = bayan + dayan; na/ta = dayan rim; tin = open dayan; ge = bayan; ka = flat bayan slap.
  const n = Math.floor(SR * 0.6);
  for (let i = 0; i < n && at + i < L.length; i++) {
    const t = i / SR;
    let v = 0;
    if (kind === 'ge' || kind === 'dha') {
      const f = 70 + 60 * Math.exp(-t * 9); // the bayan's pitch bend
      v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 6) * 0.9;
    }
    if (kind === 'na' || kind === 'dha' || kind === 'ta') {
      const f0 = 330;
      v += (Math.sin(2 * Math.PI * f0 * t) + 0.5 * Math.sin(2 * Math.PI * f0 * 2.01 * t) + 0.3 * Math.sin(2 * Math.PI * f0 * 3.02 * t)) * Math.exp(-t * 14) * 0.5;
      v += rnd() * Math.exp(-t * 90) * 0.4;
    }
    if (kind === 'tin') {
      const f0 = 330;
      v += (Math.sin(2 * Math.PI * f0 * t) + 0.6 * Math.sin(2 * Math.PI * f0 * 1.5 * t)) * Math.exp(-t * 5) * 0.4;
    }
    if (kind === 'ka') v += rnd() * Math.exp(-t * 60) * 0.6;
    L[at + i] += v * amp;
    R[at + i] += v * amp * 0.9;
  }
}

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

function flute(L, R, at, f, dur, amp) {
  const n = Math.floor(SR * dur);
  let ph = 0, lp = 0;
  for (let i = 0; i < n && at + i < L.length; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.12) * Math.min(1, (dur - t) / 0.25);
    const vib = 1 + 0.006 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t / 0.4);
    ph += (2 * Math.PI * f * vib) / SR;
    lp = lp * 0.9 + rnd() * 0.1;
    const v = (Math.sin(ph) + 0.25 * Math.sin(2 * ph) + 0.08 * Math.sin(3 * ph) + lp * 0.5) * env;
    L[at + i] += v * amp;
    R[at + i] += v * amp;
  }
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.on = localStorage.getItem('sundara.sound') !== 'off';
    this.ready = false;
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
    this.ready = true;
  }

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
    const sa = 138.6; // C#3
    const bpm = 76;
    const beat = 60 / bpm;
    const bars = 4;
    const loopLen = beat * 16 * bars;
    this.loopLen = loopLen;
    // Tanpura: Pa Sa Sa Sa, each string ringing into the next.
    this.drone = this.loop(buffer(ctx, loopLen, (L, R) => {
      const cycle = beat * 4;
      for (let c = 0; c * cycle < loopLen; c++) {
        const notes = [sa * 1.5 / 2, sa, sa, sa / 2];
        notes.forEach((f, k) => {
          const at = Math.floor((c * cycle + k * beat) * SR);
          pluck(k % 2 ? L : R, at, f, cycle * 1.8, 0.16);
          pluck(k % 2 ? R : L, at, f, cycle * 1.8, 0.07);
        });
      }
    }), 0.5, 0.3);
    // Tabla: teental thekā (dha dhin dhin dha | dha dhin dhin dha | dha tin tin ta | ta dhin dhin dha).
    const thekaKind = ['dha', 'tin', 'tin', 'dha', 'dha', 'tin', 'tin', 'dha', 'dha', 'tin', 'tin', 'na', 'na', 'tin', 'tin', 'dha'];
    this.tabla = this.loop(buffer(ctx, loopLen, (L, R) => {
      for (let b = 0; b < 16 * bars; b++) {
        const k = thekaKind[b % 16];
        tablaStroke(L, R, Math.floor(b * beat * SR), k === 'tin' ? 'tin' : k, b % 16 === 0 ? 0.5 : 0.32);
      }
    }), 0, 0.15);
    // Fast layer: tirakita fills in sixteenths that enter with flow.
    this.tablaFast = this.loop(buffer(ctx, loopLen, (L, R) => {
      const pattern = ['ka', 'na', 'ge', 'na', 'ka', 'ta', 'ge', 'na'];
      for (let b = 0; b < 64 * bars; b++) {
        tablaStroke(L, R, Math.floor((b * beat * SR) / 4), pattern[b % 8], 0.16 + (b % 4 === 0 ? 0.08 : 0));
      }
    }), 0, 0.1);
    // Bansuri phrases in Bhūpālī.
    const scale = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2];
    this.flute = this.loop(buffer(ctx, loopLen, (L, R) => {
      const phrase = [[2, 2], [3, 1], [4, 1], [3, 2], [2, 1], [1, 1], [0, 3], [-1, 1], [3, 1], [4, 1], [5, 3], [4, 1], [3, 2], [2, 2], [1, 1], [2, 4]];
      let t = beat * 2;
      for (const [d, len] of phrase) {
        if (d >= 0) flute(L, R, Math.floor(t * SR), sa * 2 * scale[d], len * beat * 0.95, 0.11);
        t += len * beat;
      }
    }), 0, 0.5);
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
    this.shots = {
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
    const music = state.music ?? 1;
    this.drone.gain.gain.setTargetAtTime(0.45 * music, t, 1);
    this.tabla.gain.gain.setTargetAtTime((0.12 + 0.45 * Math.min(1, state.flow * 1.4 + sp * 0.6)) * music * (state.calm ? 0.3 : 1), t, 0.6);
    this.tablaFast.gain.gain.setTargetAtTime(Math.max(0, state.flow - 0.35) * 0.9 * music * (state.calm ? 0 : 1), t, 0.8);
    this.flute.gain.gain.setTargetAtTime((state.calm ? 0.5 : 0.22) * music, t, 2);
    this.fire.gain.gain.setTargetAtTime(Math.min(1, state.fire) * 0.7, t, 0.5);
  }
}
