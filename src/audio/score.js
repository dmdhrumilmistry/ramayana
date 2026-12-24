// The score. Original melodies for each part of the story, each in a rāga that
// carries its mood, played by instruments made in the browser: bansuri,
// sārangī, sitar, santūr, horns and a choir over a tanpura, with tabla,
// dholak, great nagāra drums and small cymbals.
//
// Music is written ahead bar by bar, so it can follow the play: drums and
// strings come in as he runs and swings, all falls back when people talk, and
// each chapter hands over to the next at a bar line.

const SR = 44100;
const SA = 138.59; // C#3: every rāga here stands on the same Sa

// Sargam to ratios (just intonation). Lower case is the flat form, M the sharp fourth.
const NOTE = { S: 1, r: 16 / 15, R: 9 / 8, g: 6 / 5, G: 5 / 4, m: 4 / 3, M: 45 / 32, P: 3 / 2, d: 8 / 5, D: 5 / 3, n: 9 / 5, N: 15 / 8 };

/** "S:1 ~R:.5 G':2 -:1": note (. before is the octave below, ' after above, ~ slid into) and beats. */
function read(line) {
  return line.split(/[\s|]+/).filter(Boolean).map((w) => {
    const [, slide, low, n, up, len] = w.match(/^(~?)(\.?)([A-Za-z-])('?):([\d.]+)$/);
    return { f: n === '-' ? 0 : NOTE[n] * (low ? 0.5 : 1) * (up ? 2 : 1), slide: !!slide, len: +len };
  });
}

// Each piece: tempo; the open notes under each bar; tunes of four bars; what
// plays them and in what order; and how much drum it wants at rest (0..1).
const PIECES = {
  // Mahendra: morning on the mountain. Bhūpālī.
  dawn: {
    bpm: 84, vol: 1.6, drum: 0.22, groove: 'keherwa', ladder: 'S R G P D', pads: ['SP', 'SG', 'PR', 'SP'], arp: 0.5,
    A: "S:1 R:1 G:1.5 P:.5 | D:1 ~P:1 G:2 | R:1 G:.5 P:.5 G:1 R:1 | ~S:4",
    B: "G:1 P:1 D:1.5 S':.5 | D:1 S':1 ~R':2 | S':1 D:.5 P:.5 D:1 P:1 | G:1 R:1 ~S:2",
    form: ['-', 'flute A', 'flute B', 'santur -', 'sarangi A', 'flute B', 'santur A', '-'],
  },
  // The leap over the sea: his own theme. Haṃsadhvani.
  leap: {
    bpm: 122, vol: 0.95, drum: 0.55, groove: 'drive', ladder: 'S R G P N', pads: ['SP', 'SG', 'PN', 'SP'], arp: 0.8, sub: 1,
    A: "S:1 S:.5 R:.5 G:1 P:1 | N:1.5 P:.5 S':2 | R':1 S':.5 N:.5 P:1 G:1 | R:2 S:2",
    B: "P:1 P:.5 N:.5 S':2 | G':1.5 R':.5 S':2 | N:.5 S':.5 N:.5 P:.5 G:1 P:1 | G:1 R:1 S:2",
    form: ['horn A', 'horn B', 'flute A', 'sitar -', 'choir A', 'horn B', 'flute B', 'sitar A'],
  },
  // Lanka across the water at dusk: wonder. Yaman.
  city: {
    bpm: 88, vol: 1.5, drum: 0.25, groove: 'keherwa', ladder: 'S R G M P D N', pads: ['SP', 'SG', 'RD', 'SP'], arp: 0.75,
    A: ".N:1 R:1 G:2 | M:1 D:.5 N:.5 ~D:1 P:1 | M:.5 P:.5 G:1 ~R:2 | .N:.5 R:.5 S:3",
    B: "G:1 M:1 D:1 N:1 | ~S':3 N:.5 D:.5 | P:1 M:.5 G:.5 R:1 G:1 | ~R:1 S:3",
    form: ['santur -', 'flute A', 'santur B', 'choir A', 'sitar B', 'flute B'],
  },
  // The search by moonlight: small steps, long shadows. Mālkauns.
  night: {
    bpm: 68, vol: 1.7, drum: 0.10, groove: 'steps', ladder: 'S g m d n', pads: ['S', 'Sm', 'dS', 'S'], arp: 0.22, sub: 1,
    A: "S:2 -:2 | g:1 ~m:1 g:.5 S:1.5 | .n:1 S:1 ~g:2 | m:1 g:1 ~S:2",
    B: "m:1 d:1 ~n:2 | d:1 m:3 | g:1 m:.5 g:.5 S:2 | .d:1 .n:1 ~S:2",
    form: ['-', 'flute A', '-', 'sitar B', '-', 'sarangi A', 'flute B'],
  },
  // Sītā under the tree: grief, and the ring. Śivarañjanī.
  sita: {
    bpm: 58, vol: 1.3, drum: 0, groove: null, ladder: 'S R g P D', pads: ['SP', 'Sg', 'PR', 'SP'], arp: 0.25,
    A: "S:1 R:1 ~g:2 | P:1.5 g:.5 ~R:2 | g:1 R:1 S:1 .D:1 | ~S:4",
    B: "P:1 D:1 ~S':2 | D:1 P:1 ~g:2 | R:.5 g:.5 P:1 ~g:1 R:1 | ~S:4",
    form: ['sarangi A', 'flute B', '-', 'sarangi B', 'santur A', 'flute A'],
  },
  // Havoc in the grove. Bhairav, fast.
  havoc: {
    bpm: 138, vol: 0.85, drum: 0.75, groove: 'war', ladder: 'S r G m P d N', pads: ['SP', 'rm', 'SP', 'Pd'], arp: 0.6, sub: 1,
    A: "S:.5 r:.5 G:.5 m:.5 P:2 | d:.5 P:.5 m:.5 G:.5 m:2 | G:.5 m:.5 P:.5 d:.5 P:1 m:1 | G:1 r:1 S:2",
    B: "P:1 d:.5 N:.5 S':2 | r':1 S':.5 N:.5 d:2 | P:.5 d:.5 P:.5 m:.5 G:1 m:1 | r:2 S:2",
    form: ['-', 'horn A', 'sitar B', 'horn A', 'choir B', 'sitar -', 'sarangi A'],
  },
  // Lanka ablaze. Bhairav again, higher and wider.
  fire: {
    bpm: 146, vol: 0.8, drum: 0.9, groove: 'war', ladder: 'S r G m P d N', pads: ['SP', 'Sd', 'rm', 'SP'], arp: 0.9, sub: 1,
    A: "S':2 N:.5 d:.5 P:1 | d:1.5 P:.5 m:1 G:1 | P:1 m:.5 G:.5 r:1 G:1 | r:1 S:3",
    B: "P:.5 P:.5 d:1 N:1 S':1 | r':2 S':2 | N:.5 S':.5 N:.5 d:.5 P:2 | m:.5 G:.5 r:1 S:2",
    form: ['choir A', 'horn B', 'sitar A', 'choir B', 'horn A', '-'],
  },
  // Home, with the word they waited for. His theme, at ease.
  home: {
    bpm: 112, vol: 1.0, drum: 0.5, groove: 'dance', ladder: 'S R G P N', pads: ['SP', 'SG', 'PN', 'SP'], arp: 0.8,
    A: "S:1 S:.5 R:.5 G:1 P:1 | N:1.5 P:.5 S':2 | R':1 S':.5 N:.5 P:1 G:1 | R:2 S:2",
    B: "G':1 G':.5 R':.5 S':1 N:1 | S':1.5 N:.5 P:2 | G:.5 P:.5 N:.5 S':.5 R':1 N:1 | ~S':4",
    form: ['flute A', 'santur B', 'horn A', 'flute B', 'sitar A', 'choir B'],
  },
};
const CHAPTER = ['dawn', 'leap', 'city', 'night', 'sita', 'havoc', 'fire', 'home'];

// Sixteen steps to a bar: D dha, G ge (bass), N na (rim), T tin, k slap;
// N in the low line is the great drum, x the cymbals.
const GROOVES = {
  keherwa: { tabla: 'D.GNT.kND.GNT.kN', big: '................', chik: '....x.......x...', dhol: '........G.......' },
  steps: { tabla: 'G.......N...k...', big: '................', chik: '................', dhol: '................' },
  drive: { tabla: 'D.NNG.NND.NNGNkN', big: 'O.......O..O....', chik: '..x...x...x...x.', dhol: 'G..NG.N.G..NG.NN' },
  war: { tabla: 'D.kNG.kND.kNGNkN', big: 'O..O..O.O..O..OO', chik: '....x.......x.x.', dhol: 'G.NNG.N.GNNNG.N.' },
  dance: { tabla: 'D.NNT.NND.NNTNkN', big: 'O.......O.......', chik: 'x...x...x...x...', dhol: 'G..NG.N.G..NG.N.' },
};

let seed = 90210;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = () => rnd() * 2 - 1;

function render(ctx, sec, fn) {
  const n = Math.floor(sec * SR), b = ctx.createBuffer(1, n, SR), d = b.getChannelData(0);
  fn(d, n);
  let peak = 1e-6;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= (0.9 / peak) * Math.min(1, (n - i) / 900);
  return b;
}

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

export class Score {
  constructor(ctx, out, hall) {
    this.ctx = ctx;
    const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    this.out = g(0, out);
    this.send = g(0.55, hall);
    this.out.connect(this.send);
    // One bus for each family, so the play can bring them in and out.
    this.bus = {};
    for (const [k, v] of Object.entries({ drone: 0.34, pad: 0, tune: 0.8, pluck: 0.5, tabla: 0, dhol: 0, big: 0, arp: 0 })) this.bus[k] = g(v, this.out);
    this.drive = 0;
    this.quiet = 0;
    this.piece = null;
    this.next = null;
    this.bar = 0;
    this.on = true;
  }

  /** Make the instruments, a few at a time so the game does not stall. */
  async build() {
    const { ctx } = this, rest = () => new Promise((r) => setTimeout(r, 0)), w = 2 * Math.PI;
    const S = (this.s = { sitar: [], santur: [], tanpura: [], drum: {} });
    for (const f of [SA, SA * 2, SA * 4]) {
      S.sitar.push([f, render(ctx, 2.6, (d, n) => { string(d, n, f, 2.6, 0.92, 0.5); string(d, n, f * 1.003, 2.2, 0.9, 0.3); })]);
      await rest();
      S.santur.push([f, render(ctx, 2.2, (d, n) => { string(d, n, f, 2.4, 0.97, 0); string(d, n, f * 1.004, 2.2, 0.97, 0); string(d, n, f * 0.997, 2, 0.97, 0); })]);
      await rest();
    }
    for (const f of [SA * 0.75, SA, SA / 2]) { S.tanpura.push(render(ctx, 5, (d, n) => { string(d, n, f, 7, 0.9, 0.9); })); await rest(); }
    for (const [k, fn] of Object.entries(DRUMS)) S.drum[k] = render(ctx, 0.7, (d, n) => { for (let i = 0; i < n; i++) d[i] = fn(i / SR, w); });
    // The nagāra: a great kettledrum, felt as much as heard.
    S.drum.O = render(ctx, 1.6, (d, n) => {
      let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / SR; lp += (noise() - lp) * 0.12; d[i] = Math.sin(w * (52 + 46 * Math.exp(-t * 14)) * t) * Math.exp(-t * 3.4) + 0.4 * Math.sin(w * 121 * t) * Math.exp(-t * 7) + lp * 1.4 * Math.exp(-t * 26); }
    });
    // Manjīrā: small cymbals.
    S.drum.x = render(ctx, 0.9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / SR; d[i] = ([2637, 3951, 5290, 7012, 8810].reduce((a, f, k) => a + Math.sin(w * f * t + k) / (1 + k * 0.5), 0) + noise() * 0.4) * Math.exp(-t * 9); } });
    S.breath = render(ctx, 2, (d, n) => { for (let i = 0; i < n; i++) d[i] = noise(); });
    const wave = (h) => ctx.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h]));
    this.waves = {
      flute: wave([1, 0.32, 0.12, 0.05, 0.02]),
      sarangi: wave([1, 0.75, 0.6, 0.42, 0.36, 0.22, 0.18, 0.12, 0.10, 0.07, 0.05]),
      horn: wave([1, 0.8, 0.62, 0.45, 0.30, 0.20, 0.13, 0.08, 0.05]),
      choir: wave([1, 0.55, 0.38, 0.24, 0.16, 0.10, 0.06]),
    };
    this.ready = true;
  }

  /** The piece for a chapter (0..7) or by name; it enters at the next bar. */
  play(what) {
    const name = typeof what === 'number' ? CHAPTER[what] : what;
    if (!name || name === (this.next ?? this.piece)) return;
    if (this.piece) this.next = name; else { this.piece = name; this.bar = 0; }
  }

  /** drive: 0 still .. 1 all out; quiet: 1 while people speak. */
  mix(drive, quiet, level) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, P = PIECES[this.piece];
    this.drive = drive;
    this.quiet = quiet;
    this.out.gain.setTargetAtTime(this.on ? level * (P?.vol ?? 1) * (1 - 0.45 * quiet) : 0, t, 0.6);
    if (!P) return;
    const e = Math.max(P.drum, drive * (P.groove ? 1 : 0)) * (1 - 0.9 * quiet), B = this.bus;
    const set = (k, v, s = 0.7) => B[k].gain.setTargetAtTime(v, t, s);
    set('tabla', 0.62 * Math.min(1, e * 1.7));
    set('dhol', 0.62 * Math.max(0, e - 0.3) / 0.7);
    set('big', 0.85 * Math.max(0, e - 0.42) / 0.58);
    set('arp', 0.34 * P.arp * (0.45 + 0.55 * drive) * (1 - 0.6 * quiet));
    set('pad', 0.20 + 0.16 * drive);
    set('tune', 0.80 * (1 - 0.5 * quiet));
    this.write();
  }

  /** Write out the bars that begin within the next half second. */
  write() {
    if (!this.piece || !this.ready) return;
    const now = this.ctx.currentTime;
    if (!this.at || this.at < now - 0.5) this.at = now + 0.1; // first bar, or back from a sleeping tab
    while (this.at < now + 0.6) {
      if (this.next) { this.piece = this.next; this.next = null; this.bar = 0; this.hit(this.s.drum.O, this.at, 0.5, 1, this.out); }
      const P = PIECES[this.piece], beat = 60 / P.bpm;
      this.writeBar(P, this.at, beat);
      this.at += beat * 4;
      this.bar++;
    }
  }

  writeBar(P, t, beat) {
    const b = this.bar, S = this.s, step = beat / 4;
    // Tanpura: Pa Sa Sa Sā, round and round, at its own unhurried pace.
    const slow = beat * 4 > 2.6 ? 1 : 2;
    if (b % slow === 0) [0, 1, 1, 2].forEach((k, i) => this.hit(S.tanpura[k], t + i * beat * slow, 0.30, 1, this.bus.drone, (i % 2 ? 0.35 : -0.35)));
    this.pad(P.pads[b % P.pads.length], t, beat * 4, P);
    // Drums.
    const G = GROOVES[P.groove];
    if (G) {
      const last = b % 4 === 3;
      for (let i = 0; i < 16; i++) {
        const at = t + i * step + (i % 2 ? step * 0.06 : 0) + rnd() * 0.004, ac = i % 8 === 0 ? 1 : i % 4 === 0 ? 0.82 : 0.6;
        const v = ac * (0.85 + rnd() * 0.3);
        // The fourth bar turns the corner with a run of strokes.
        const tab = last && i >= 10 ? 'NkNDNk'[i - 10] : G.tabla[i];
        if (tab !== '.') this.hit(S.drum[tab], at, 0.55 * v, 1, this.bus.tabla, 0.15);
        if (G.dhol[i] !== '.') this.hit(S.drum[G.dhol[i]], at, 0.6 * v, G.dhol[i] === 'G' ? 0.82 : 0.7, this.bus.dhol, -0.25);
        if (G.big[i] !== '.' || (last && P.drum > 0.5 && i > 11)) this.hit(S.drum.O, at, 0.75 * v, i % 3 ? 1.12 : 1, this.bus.big);
        if (G.chik[i] !== '.') this.hit(S.drum.x, at, 0.12 * v, 1, this.bus.tabla, 0.4);
      }
    }
    // A running figure on the strings, up and down the rāga.
    const L = P.ladder.split(' ').map((n) => NOTE[n]);
    if (P.arp > 0.4 || this.drive > 0.3) {
      const shape = [0, 2, 4, 2, 3, 4, 5, 4, 6, 4, 5, 3, 4, 2, 3, 1];
      for (let i = 0; i < 16; i += P.bpm < 100 ? 2 : 1) {
        const k = shape[(i + b * 3) % 16], f = L[k % L.length] * (k >= L.length ? 2 : 1);
        this.pluck('santur', f * 2, t + i * step, (i % 4 ? 0.30 : 0.5) * (0.8 + 0.4 * rnd()), this.bus.arp, Math.sin(i) * 0.5);
      }
    }
    // The tune: four bars to a line, a line to each entry of the form.
    if (b % 4 === 0) {
      const [who, which] = P.form[(b >> 2) % P.form.length].split(' ');
      if (which && which !== '-') this.tune(who, read(P[which]), t, beat);
      else if (who !== '-') this.wander(who, L, t, beat);
    }
  }

  hit(buf, t, v, rate, to, pan = 0) {
    const { ctx } = this, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = v;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(g).connect(p).connect(to); } else s.connect(g).connect(to);
    s.start(Math.max(t, ctx.currentTime));
    return s;
  }

  pluck(kind, ratio, t, v, to, pan = 0) {
    const f = SA * ratio, set = this.s[kind];
    let best = set[0];
    for (const q of set) if (Math.abs(Math.log2(f / q[0])) < Math.abs(Math.log2(f / best[0]))) best = q;
    return this.hit(best[1], t, v, f / best[0], to, pan);
  }

  /** Slow held notes under a bar. */
  pad(notes, t, dur, P) {
    const { ctx } = this;
    const voices = notes.split('').map((n) => NOTE[n]);
    if (P.sub) voices.push(NOTE[notes[0]] / 2);
    voices.forEach((r, i) => {
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = 520 + 900 * this.drive; f.Q.value = 0.4;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.20 / voices.length + 0.05, t + dur * 0.3); g.gain.setValueAtTime(0.20 / voices.length + 0.05, t + dur * 0.75); g.gain.linearRampToValueAtTime(0, t + dur * 1.22);
      for (const c of [-7, 6]) { const o = ctx.createOscillator(); o.setPeriodicWave(this.waves.sarangi); o.frequency.value = SA * r; o.detune.value = c + i; o.connect(f); o.start(t); o.stop(t + dur * 1.25); }
      f.connect(g).connect(this.bus.pad);
    });
  }

  /** Free play between the lines: a few notes of the rāga, never far apart. */
  wander(who, L, t, beat) {
    let k = 2 + Math.floor(rnd() * 3), at = 0;
    const line = [];
    while (at < 14) {
      const len = [0.5, 0.5, 1, 1, 2][Math.floor(rnd() * 5)];
      line.push({ f: rnd() < 0.18 ? 0 : L[k % L.length] * (k >= L.length ? 2 : 1), slide: rnd() < 0.3, len });
      k = Math.max(0, Math.min(L.length + 3, k + Math.round((rnd() - 0.5) * 4)));
      at += len;
    }
    line.push({ f: 1, slide: false, len: 2 });
    this.tune(who, line, t, beat);
  }

  tune(who, line, t, beat) {
    if (who === 'sitar' || who === 'santur') { this.plucked(who, line, t, beat); return; }
    const { ctx } = this, W = {
      flute: { oct: 4, v: 0.30, on: 0.05, vib: 9, rate: 5.3, cut: 5200, breath: 0.05 },
      sarangi: { oct: 2, v: 0.20, on: 0.09, vib: 13, rate: 5.8, cut: 2300, two: 5 },
      horn: { oct: 1, v: 0.34, on: 0.06, vib: 4, rate: 5, cut: 900, two: 6, swell: 1500 },
      choir: { oct: 2, v: 0.17, on: 0.16, vib: 8, rate: 4.8, cut: 2600, two: 9, vowel: true },
    }[who];
    const total = line.reduce((a, n) => a + n.len, 0) * beat;
    const amp = ctx.createGain(), low = ctx.createBiquadFilter();
    amp.gain.value = 0;
    low.type = 'lowpass'; low.frequency.value = W.cut; low.Q.value = 0.5;
    const end = t + total + 0.6, oscs = [];
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = W.rate; depth.gain.value = 0; lfo.connect(depth); lfo.start(t); lfo.stop(end);
    for (const c of W.two ? [-W.two, W.two] : [0]) for (const o2 of who === 'horn' ? [1, 2] : [1]) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(this.waves[who]); o.detune.value = c; depth.connect(o.detune); o.connect(low); o.start(t); o.stop(end);
      oscs.push([o, o2]);
    }
    if (W.vowel) {
      // "Aah": two resonances of an open mouth.
      for (const [f, q, v] of [[720, 5, 1.3], [1180, 7, 0.8]]) { const b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; low.connect(b).connect(g).connect(amp); }
    } else low.connect(amp);
    let air = null;
    if (W.breath) {
      const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = this.s.breath; n.loop = true; b.type = 'bandpass'; b.Q.value = 1.2; g.gain.value = W.breath;
      n.connect(b).connect(g).connect(amp); n.start(t); n.stop(end); air = b;
    }
    const pan = ctx.createStereoPanner?.();
    if (pan) { pan.pan.value = { flute: 0.12, sarangi: -0.2, horn: 0, choir: 0 }[who]; amp.connect(pan).connect(this.bus.tune); } else amp.connect(this.bus.tune);
    let at = t, was = 0;
    const slideTo = (f, when, tc) => { for (const [o, k] of oscs) (when <= t + 0.001 ? o.frequency.setValueAtTime(f * k, t) : o.frequency.setTargetAtTime(f * k, when, tc)); air?.frequency.setTargetAtTime(f * 1.6, when, 0.03); };
    const g = amp.gain, dg = depth.gain;
    g.setValueAtTime(0, t);
    line.forEach((n, i) => {
      const d = n.len * beat, f = n.f * SA * (W.oct / 2) * (who === 'horn' ? 1 : 1);
      if (!n.f) { g.setTargetAtTime(0, at, 0.07); at += d; was = 0; return; }
      if (!was) slideTo(f, i ? at - 0.005 : t, 0.001);
      else {
        // A long note is often touched from the one above (kan).
        const kan = !n.slide && d > beat * 0.9 && rnd() < 0.45;
        if (kan) { slideTo(f * 1.125, at, 0.010); slideTo(f, at + 0.07, 0.016); } else slideTo(f, at, n.slide ? 0.075 : 0.014);
        if (!n.slide) g.setTargetAtTime(W.v * 0.55, at - 0.03, 0.012);
      }
      const v = W.v * (d > beat ? 1 : 0.86);
      g.setTargetAtTime(v, at + 0.004, W.on);
      if (W.swell) { low.frequency.setTargetAtTime(W.cut + W.swell, at, 0.09); low.frequency.setTargetAtTime(W.cut, at + d * 0.5, 0.25); }
      // Vibrato opens as a note is held.
      dg.setTargetAtTime(0, at, 0.03);
      if (d > 0.45) dg.setTargetAtTime(W.vib, at + d * 0.35, d * 0.2);
      at += d; was = f;
    });
    g.setTargetAtTime(0, at - 0.10, 0.12);
  }

  plucked(who, line, t, beat) {
    let at = t, was = 0;
    for (const n of line) {
      const d = n.len * beat;
      if (n.f) {
        const f = n.f * 2, v = who === 'sitar' ? 0.62 : 0.55;
        if (who === 'sitar' && was && n.slide) {
          // Pulled across the fret from the last note.
          const s = this.pluck('sitar', was, at, v, this.bus.pluck, -0.18);
          s.playbackRate.setTargetAtTime(s.playbackRate.value * (f / was), at + 0.07, 0.045);
        } else this.pluck(who, f, at, v, this.bus.pluck, -0.18);
        // The santūr sustains by rolling, the sitar by its answering string.
        if (who === 'santur' && d >= beat * 1.4) for (let x = at + beat / 4; x < at + d - 0.05; x += beat / 6) this.pluck(who, f, x, v * (0.28 + 0.1 * rnd()), this.bus.pluck, 0.2);
        if (who === 'sitar' && d >= beat * 1.4) this.pluck('sitar', 2, at + beat, 0.18, this.bus.pluck, 0.3);
        was = f;
      }
      at += d;
    }
  }

  /** A flourish: 'win' for a chapter done, 'lose' for a fall. */
  sting(kind) {
    if (!this.ready || !this.on) return;
    const t = this.ctx.currentTime + 0.05, P = PIECES[this.piece] ?? PIECES.dawn, L = P.ladder.split(' ').map((n) => NOTE[n]);
    if (kind === 'win') {
      [0, 1, 2, 3, 4, 5, 6, 7].forEach((k, i) => this.pluck('santur', L[k % L.length] * (k >= L.length ? 4 : 2), t + i * 0.075, 0.5, this.out, (i - 4) / 8));
      for (const [x, v] of [[0, 0.5], [0.3, 0.55], [0.6, 0.8]]) { this.hit(this.s.drum.O, t + x, v, 1, this.out); this.hit(this.s.drum.x, t + x, 0.12, 1, this.out); }
      this.tune('horn', [{ f: 1, len: 0.3 }, { f: 1.5, len: 0.3 }, { f: 2, len: 2 }], t, 1);
    } else {
      this.hit(this.s.drum.O, t, 0.8, 0.8, this.out);
      this.tune('sarangi', [{ f: 1.2, len: 0.5 }, { f: 1.125, len: 0.4, slide: true }, { f: 1, len: 1.4, slide: true }], t, 1);
    }
  }
}
