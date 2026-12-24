// The music: two layers to each piece, recorded in step (scripts/music). The
// calm layer carries the tune; the drums and low strings of the other come up
// as he runs, swings and fights, and fall back when people talk. Each part of
// the story hands over to the next in a slow crossfade.

const DIR = 'music/', RATE = matchMedia('(pointer: coarse)').matches ? 24000 : 32000;
// Chapters by number, for whoever asks for the music that way.
const CHAPTER = ['dawn', 'leap', 'city', 'night', 'sita', 'havoc', 'fire', 'home'];

/** Fetch a recording and unpack it at a modest rate: long pieces would fill a phone's memory at the full one. */
export async function record(url, rate = RATE, channels = 2) {
  const res = await fetch(url);
  if (!res.ok || /html/.test(res.headers.get('content-type') ?? '')) throw new Error(`no ${url}`);
  const data = await res.arrayBuffer(), AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const c = new AC(channels, 1, rate);
  return new Promise((ok, no) => { const p = c.decodeAudioData(data, ok, no); p?.catch?.(no); });
}

/** Let the end of a piece run into what comes just before its beginning, so that it goes round without a seam. */
export function join(b, pre, length) {
  const end = Math.round(Math.min(b.duration, pre + length) * b.sampleRate), start = Math.round(pre * b.sampleRate), n = Math.floor(start * 0.9);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (let i = 1; i <= n; i++) { const k = ((n - i + 1) / n) * Math.PI / 2; x[end - i] = x[end - i] * Math.cos(k) + x[start - i] * Math.sin(k); }
  }
  return [start / b.sampleRate, end / b.sampleRate];
}

export class Score {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.duck = ctx.createGain();
    this.out.connect(this.duck).connect(out);
    this.on = true;
    this.ready = false;
    this.want = null; // the piece asked for
    this.now = null; // the piece sounding
    this.under = 0; // someone is speaking
    this.drive = 0;
    this.stings = {};
  }

  build() {
    this.ready = true;
    this.index = fetch(`${DIR}index.json`).then((r) => r.json()).catch(() => null);
    for (const k of ['win', 'lose']) record(`${DIR}${k}.mp3`).then((b) => { this.stings[k] = b; }).catch(() => {});
  }

  play(what) {
    const name = typeof what === 'number' ? CHAPTER[Math.min(what, CHAPTER.length - 1)] : what;
    if (!name || name === this.want) return;
    this.want = name;
    this.load(name);
  }

  async load(name) {
    const I = (await this.index)?.[name];
    if (!I || this.want !== name) return;
    try {
      // The tune first: it can begin while the drums are still on their way.
      const [calm, drive] = await Promise.all([record(`${DIR}${name}-calm.mp3`), record(`${DIR}${name}-drive.mp3`)]);
      if (this.want === name) this.start(name, I, calm, drive);
    } catch { if (this.want === name) this.want = null; }
  }

  start(name, { length, pre }, calm, drive) {
    const ctx = this.ctx, t = ctx.currentTime + 0.06, old = this.now;
    const piece = { name, all: ctx.createGain(), srcs: [], hot: ctx.createGain(), cool: ctx.createGain() };
    piece.all.gain.setValueAtTime(0, t);
    piece.all.gain.linearRampToValueAtTime(1, t + (old ? 3.5 : 1.5));
    piece.all.connect(this.out);
    piece.hot.gain.value = 0;
    for (const [b, g] of [[calm, piece.cool], [drive, piece.hot]]) {
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      [s.loopStart, s.loopEnd] = join(b, pre, length);
      s.connect(g).connect(piece.all);
      s.start(t, pre);
      piece.srcs.push(s);
    }
    this.now = piece;
    if (old) {
      old.all.gain.cancelScheduledValues(t);
      old.all.gain.setTargetAtTime(0, t, 1.1);
      setTimeout(() => { for (const s of old.srcs) { try { s.stop(); } catch { /* it had not begun */ } s.disconnect(); s.buffer = null; } old.all.disconnect(); }, 6500);
    }
  }

  /** Every frame. drive: how hard he goes at it, 0..1; quiet: people are talking; level: overall. */
  mix(drive, quiet, level) {
    const t = this.ctx.currentTime;
    // Up quickly, down slowly: the drums do not stop at each pause for breath.
    this.drive += ((quiet ? 0 : drive) - this.drive) * (drive > this.drive && !quiet ? 0.02 : 0.006);
    const d = Math.min(1, Math.max(0, (this.drive - 0.12) / 0.6));
    this.out.gain.setTargetAtTime(this.on ? 0.62 * level * (quiet ? 0.72 : 1) : 0, t, 0.6);
    this.duck.gain.setTargetAtTime(this.under ? 0.34 : 1, t, this.under ? 0.18 : 0.9);
    if (this.now) {
      this.now.hot.gain.setTargetAtTime(d * 0.95, t, 0.7);
      this.now.cool.gain.setTargetAtTime(1 - 0.18 * d, t, 0.7);
    }
  }

  /** A short flourish: 'win' or 'lose'. The music makes way for it. */
  sting(kind) {
    const b = this.stings[kind];
    if (!b || !this.on) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = b;
    g.gain.value = 0.7;
    s.connect(g).connect(this.duck);
    s.start();
    const all = this.now?.all.gain;
    if (all) { all.cancelScheduledValues(t); all.setTargetAtTime(0.25, t, 0.2); all.setTargetAtTime(1, t + b.duration * 0.7, 1.4); }
  }
}
