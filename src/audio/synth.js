// Every sound in the game, worked out from sums: no samples. This runs in a
// worker while the page loads (synth.worker.js), so the music is ready by the
// first touch and making it never holds up a frame.

export const SR = 44100;
export const SA = 138.59; // C#3: every rāga here stands on the same Sa

let seed = 12345;
const noise = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const rnd = noise;
const w = 2 * Math.PI;

/** A sound is { ch: channels of samples }: one pair for the effects ... */
const stereo = (sec, fill) => () => {
  const n = Math.floor(sec * SR), L = new Float32Array(n), R = new Float32Array(n);
  fill(L, R, n);
  return [L, R];
};
/** ... and one, brought to full level with its end faded, for the instruments. */
const mono = (sec, fill) => () => {
  const n = Math.floor(sec * SR), d = new Float32Array(n);
  fill(d, n);
  let peak = 1e-6;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= (0.9 / peak) * Math.min(1, (n - i) / 900);
  return [d];
};

/** A plucked string: a loop of noise that softens as it rings. bright 0..1, buzz the bridge's rattle. */
function string(d, n, f, ring, bright, buzz) {
  const period = SR / f, len = Math.floor(period), frac = period - len;
  const line = new Float32Array(len + 2);
  let lp = 0;
  for (let i = 0; i < line.length; i++) { lp += (noise() - lp) * (0.25 + 0.75 * bright); line[i] = lp; }
  const keep = Math.pow(0.001, 1 / (f * ring));
  let at = 0, prev = 0, hold = 0;
  for (let i = 0; i < n; i++) {
    const a = line[at], b = line[(at + 1) % (len + 1)], s = a + (b - a) * frac;
    const soft = s * (0.5 + 0.5 * bright) + prev * (0.5 - 0.5 * bright);
    prev = s;
    line[at] = soft * keep;
    at = (at + 1) % (len + 1);
    const t = i / SR, y = buzz ? Math.tanh(s * (1 + buzz * 7 * Math.exp(-t * 0.8))) : s;
    hold += (y - hold) * (0.35 + 0.6 * bright);
    d[i] += hold * Math.min(1, i / 40);
  }
}

const DRUMS = {
  D: (t, w) => Math.sin(w * (72 + 58 * Math.exp(-t * 10)) * t) * Math.exp(-t * 6) + 0.45 * (Math.sin(w * 277 * t) + 0.5 * Math.sin(w * 556 * t)) * Math.exp(-t * 9) + noise() * Math.exp(-t * 110) * 0.35,
  G: (t, w) => Math.sin(w * (66 + 70 * Math.exp(-t * 8)) * t) * Math.exp(-t * 5.5) + noise() * Math.exp(-t * 120) * 0.15,
  N: (t, w) => (Math.sin(w * 277 * t) * 0.6 + 0.6 * Math.sin(w * 556 * t) + 0.35 * Math.sin(w * 833 * t)) * Math.exp(-t * 16) + noise() * Math.exp(-t * 130) * 0.5,
  T: (t, w) => (Math.sin(w * 277 * t) + 0.5 * Math.sin(w * 415 * t) + 0.25 * Math.sin(w * 556 * t)) * Math.exp(-t * 6) + noise() * Math.exp(-t * 160) * 0.2,
  k: (t) => noise() * Math.exp(-t * 55),
};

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

// A throat: a buzz at f(t), shaped by a few resonances that may move.
const throat = (dur, f, forms, env, breath = 0.05, gain = 0.4) => stereo(dur, (L, R, n) => {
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

/** name → maker, the first needed first. */
export const SOUNDS = {
  noise: stereo(4, (L, R, n) => { for (let i = 0; i < n; i++) { L[i] = rnd(); R[i] = rnd(); } }),
  breath: mono(2, (d, n) => { for (let i = 0; i < n; i++) d[i] = noise(); }),
  tanpura0: mono(5, (d, n) => string(d, n, SA * 0.75, 7, 0.9, 0.9)),
  tanpura1: mono(5, (d, n) => string(d, n, SA * 1, 7, 0.9, 0.9)),
  tanpura2: mono(5, (d, n) => string(d, n, SA * 0.5, 7, 0.9, 0.9)),
  ...Object.fromEntries(Object.entries(DRUMS).map(([k, fn]) => [`drum${k}`, mono(0.7, (d, n) => { for (let i = 0; i < n; i++) d[i] = fn(i / SR, w); })])),
  // The nagāra: a great kettledrum, felt as much as heard.
  drumO: mono(1.6, (d, n) => {
    let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / SR; lp += (noise() - lp) * 0.12; d[i] = Math.sin(w * (52 + 46 * Math.exp(-t * 14)) * t) * Math.exp(-t * 3.4) + 0.4 * Math.sin(w * 121 * t) * Math.exp(-t * 7) + lp * 1.4 * Math.exp(-t * 26); }
  }),
  // Manjīrā: small cymbals.
  drumx: mono(0.9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = ([2637, 3951, 5290, 7012, 8810].reduce((a, f, k) => a + Math.sin(w * f * t + k) / (1 + k * 0.5), 0) + noise() * 0.4) * Math.exp(-t * 9); } }),
  santur0: mono(2.2, (d, n) => { for (const [k, r] of [[1, 2.4], [1.004, 2.2], [0.997, 2]]) string(d, n, SA * 1 * k, r, 0.97, 0); }),
  sitar0: mono(2.6, (d, n) => { string(d, n, SA * 1, 2.6, 0.92, 0.5); string(d, n, SA * 1 * 1.003, 2.2, 0.9, 0.3); }),
  santur1: mono(2.2, (d, n) => { for (const [k, r] of [[1, 2.4], [1.004, 2.2], [0.997, 2]]) string(d, n, SA * 2 * k, r, 0.97, 0); }),
  sitar1: mono(2.6, (d, n) => { string(d, n, SA * 2, 2.6, 0.92, 0.5); string(d, n, SA * 2 * 1.003, 2.2, 0.9, 0.3); }),
  santur2: mono(2.2, (d, n) => { for (const [k, r] of [[1, 2.4], [1.004, 2.2], [0.997, 2]]) string(d, n, SA * 4 * k, r, 0.97, 0); }),
  sitar2: mono(2.6, (d, n) => { string(d, n, SA * 4, 2.6, 0.92, 0.5); string(d, n, SA * 4 * 1.003, 2.2, 0.9, 0.3); }),
  fire: stereo(3, (L, R, n) => {
  let lp = 0;
  for (let i = 0; i < n; i++) {
    lp = lp * 0.97 + rnd() * 0.03;
    const crack = Math.random() < 0.0009 ? 1 : 0;
    L[i] = lp * 2 + crack * rnd(); R[i] = lp * 2 + crack * rnd();
  }
}),
  moo: throat(1.9, (t, u) => 112 + 46 * Math.sin(Math.min(1, u * 1.5) * Math.PI * 0.8) - 14 * u + 2 * Math.sin(t * 34), [[(u) => 260 + 330 * Math.sin(Math.min(1, u * 1.3) * Math.PI), 90, 3], [(u) => 780 + 260 * u, 140, 1.2], [2300, 300, 0.35]], swell),
  bleat: throat(0.75, (t) => 390 + 34 * Math.sin(t * 62), [[820, 130, 2.4], [1750, 200, 1.6], [2900, 300, 0.7]], (t, u) => swell(t, u) * (0.65 + 0.35 * Math.sin(t * 62)), 0.12),
  trumpet: throat(1.5, (t, u) => 340 + 330 * Math.min(1, u * 4) - 170 * u * u + 26 * Math.sin(t * 52), [[720, 200, 2], [1500, 260, 1.8], [2700, 420, 1.2]], swell, 0.35, 0.34),
  peacock: throat(1.15, (t, u) => (u < 0.35 ? 620 + 900 * u : 935 - 420 * (u - 0.35)), [[1150, 160, 2.2], [2350, 240, 1.6]], (t, u) => Math.min(1, u * 14) * Math.min(1, (1 - u) * 4) * (Math.abs(u - 0.36) < 0.04 ? 0.35 : 1), 0.06, 0.3),
  bell: stereo(3.2, (L, R) => bell(L, R, 0, 520, 0.25)),
  bellLow: stereo(4, (L, R) => bell(L, R, 0, 260, 0.3, 4)),
  conch: stereo(2.6, (L, R, n) => {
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
  whip: stereo(0.5, (L, R, n) => {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const k = 0.05 + 0.9 * Math.min(1, t * 8);
      lp += (rnd() - lp) * k * 0.5;
      const v = lp * Math.exp(-t * 9) * 0.6 + Math.sin(2 * Math.PI * (900 - 1400 * t) * t) * Math.exp(-t * 18) * 0.15;
      L[i] = v; R[i] = v;
    }
  }),
  // A blow on a body: the crack, the weight behind it, and what gives.
  hit: stereo(0.42, (L, R, n) => {
    let lp = 0, wet = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, x = rnd();
      lp += (x - lp) * 0.09; wet += (rnd() - wet) * (0.10 + 0.25 * Math.exp(-t * 30));
      const v = Math.sin(2 * Math.PI * (54 + 95 * Math.exp(-t * 34)) * t) * Math.exp(-t * 15) * 0.95 + x * Math.exp(-t * 210) * 0.8 + lp * 2.4 * Math.exp(-t * 26) + wet * Math.exp(-(((t - 0.055) / 0.035) ** 2)) * 0.75;
      L[i] = R[i] = Math.tanh(v * 1.3) * 0.62;
    }
  }),
  // Iron on iron.
  clang: stereo(1.1, (L, R, n) => {
    const M = [[611, 9, 0.5], [1187, 11, 0.7], [1873, 13, 0.8], [2790, 17, 0.6], [3911, 22, 0.5], [5230, 30, 0.4]];
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      let v = rnd() * Math.exp(-t * 160) * 0.7;
      for (const [f, d, a] of M) v += Math.sin(2 * Math.PI * f * t + f) * Math.exp(-t * d) * a * 0.30;
      L[i] = v * 0.6; R[i] = v * 0.6;
    }
  }),
  grunt: throat(0.34, (t, u) => 128 + 40 * Math.sin(Math.min(1, u * 2.2) * Math.PI) - 46 * u, [[(u) => 640 - 190 * u, 120, 2.6], [1120, 170, 1.5], [2500, 320, 0.5]], (t, u) => Math.min(1, u * 16) * (1 - u) ** 1.4 * 1.5, 0.22, 0.5),
  // A cry of pain: open-throated, breaking, then falling away with the breath.
  cry: throat(0.72, (t, u) => (172 + 74 * Math.sin(Math.min(1, u * 3.2) * Math.PI * 0.62) - 92 * u) * (1 + 0.035 * Math.sin(t * 58) * (1 - u)), [[(u) => 760 - 230 * u, 130, 2.8], [(u) => 1240 - 180 * u, 190, 1.7], [2650, 340, 0.7]], (t, u) => Math.min(1, u * 22) * (1 - u) ** 1.15 * 1.5, 0.30, 0.55),
  thud: stereo(0.6, (L, R, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const v = Math.sin(2 * Math.PI * (60 + 80 * Math.exp(-t * 20)) * t) * Math.exp(-t * 9) * 0.8 + rnd() * Math.exp(-t * 40) * 0.2;
      L[i] = v; R[i] = v;
    }
  }),
  // A bare sole on stone, and on grass or earth.
  step: stereo(0.16, (L, R, n) => {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR; lp += (rnd() - lp) * 0.16;
      L[i] = R[i] = (Math.sin(w * (58 + 60 * Math.exp(-t * 60)) * t) * Math.exp(-t * 38) * 0.7 + lp * Math.exp(-t * 70) * 1.5) * Math.min(1, t * 900);
    }
  }),
  stepSoft: stereo(0.24, (L, R, n) => {
    let lp = 0, hp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, x = rnd(); lp += (x - lp) * 0.30; hp += (lp - hp) * 0.03;
      const crush = 0.55 + 0.45 * Math.sin(t * 190 + 3 * Math.sin(t * 71));
      L[i] = R[i] = (lp - hp) * crush * Math.exp(-t * 19) * Math.min(1, t * 90) * 0.8 + Math.sin(w * 62 * t) * Math.exp(-t * 34) * 0.4;
    }
  }),
  // Heels dug in and dragged to a stop.
  scrape: stereo(0.6, (L, R, n) => {
    let lp = 0, hp = 0, grit = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR; lp += (rnd() - lp) * 0.42; hp += (lp - hp) * 0.08;
      if (Math.abs(rnd()) > 0.9985 - 0.001 * t) grit = 1; grit *= 0.985;
      L[i] = R[i] = (lp - hp) * (0.5 + 0.9 * grit) * Math.min(1, t * 40) * Math.exp(-t * 6.5) * 0.7;
    }
  }),
  // The sea on a shore: long waves drawing up, breaking and running back. It loops.
  surf: stereo(14, (L, R, n) => {
    for (const [d, off] of [[L, 0], [R, 0.07]]) {
      let a = 0, b = 0, c = 0;
      const over = SR >> 1;
      const at = (i) => {
        const u = (i / n + off) % 1, x = rnd();
        a += (x - a) * 0.02; b += (x - b) * 0.12; c += (x - c) * 0.5;
        const wave = (p, k) => { const v = (u * k + p) % 1; return v < 0.38 ? (v / 0.38) ** 2.4 : Math.exp(-(v - 0.38) * 5.2); };
        const one = wave(0, 2), two = wave(0.37, 3) * 0.6;
        return a * (1.5 + one + two) * 1.1 + (b - a) * (0.12 + 0.85 * one + 0.5 * two) + (c - b) * 0.16 * (one ** 3 + two ** 3);
      };
      const lead = new Float32Array(over);
      for (let i = 0; i < over; i++) lead[i] = at(n - over + i); // what leads into the start
      for (let i = 0; i < n; i++) d[i] = at(i);
      for (let i = 0; i < over; i++) { const k = i / over; d[n - over + i] = d[n - over + i] * (1 - k) + lead[i] * k; }
      for (let i = 0; i < 400; i++) d[i] = d[i] * (i / 400) + d[n - 1] * (1 - i / 400);
    }
  }),
  // Night in the grass: three crickets, each at its own pace. It loops.
  crickets: stereo(6, (L, R, n) => {
    for (const [f, per, pulses, l, r] of [[4180, 0.75, 3, 0.8, 0.3], [4620, 1, 4, 0.25, 0.7], [3890, 0.6, 2, 0.4, 0.45]]) for (let i = 0; i < n; i++) {
      const t = i / SR, u = (t + per * f * 0.0003) % per, k = u / 0.042, j = Math.floor(k), e = j < pulses ? Math.sin((k - j) * Math.PI) ** 2 : 0;
      const v = Math.sin(w * f * t) * e * 0.16;
      L[i] += v * l; R[i] += v * r;
    }
  }),
  // Birds: a small one's quick phrase, and the koel's rising call.
  chirp: stereo(0.62, (L, R, n) => {
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, j = Math.floor(t / 0.15), v = (t % 0.15) / 0.15, e = j < 4 ? Math.sin(Math.min(1, v * 1.5) * Math.PI) ** 1.4 : 0;
      ph += (w * ([2900, 3500, 3200, 2600][j % 4] + 900 * Math.sin(v * 5) - 500 * v)) / SR;
      L[i] = R[i] = Math.sin(ph) * e * 0.28;
    }
  }),
  koel: stereo(0.95, (L, R, n) => {
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, u = i / n, second = u > 0.34, v = second ? (u - 0.34) / 0.66 : u / 0.34;
      ph += (w * (second ? 880 + 520 * Math.min(1, v * 1.9) - 90 * v : 760 + 60 * v)) / SR;
      const e = Math.sin(Math.min(1, v * 1.02) * Math.PI) ** 0.8 * (second ? 1 : 0.55);
      L[i] = R[i] = (Math.sin(ph) + 0.22 * Math.sin(2 * ph) + 0.06 * Math.sin(3 * ph)) * e * 0.26;
    }
  }),
  splash: stereo(1.4, (L, R, n) => {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      lp = lp * 0.8 + rnd() * 0.2;
      const v = (rnd() * 0.5 + lp) * Math.exp(-t * 3) * Math.min(1, t * 60) * 0.5;
      L[i] = v; R[i] = v * 0.9;
    }
  }),
  strike: stereo(0.5, (L, R, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const v = (Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 14) + rnd() * Math.exp(-t * 30) * 0.5 + Math.sin(2 * Math.PI * 1830 * t) * Math.exp(-t * 20) * 0.2) * 0.7;
      L[i] = v; R[i] = v;
    }
  }),
  roar: stereo(1.6, (L, R, n) => {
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
  ignite: stereo(1.2, (L, R, n) => {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      lp = lp * 0.95 + rnd() * 0.05;
      const v = (lp * 3 + rnd() * 0.2) * Math.min(1, t * 20) * Math.exp(-t * 2.5) * 0.6;
      L[i] = v; R[i] = v;
    }
  }),
};
