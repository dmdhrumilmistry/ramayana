// The sounds of the world are synthesized in the browser at load (synth.js).
//   score   recorded in two layers (scripts/music), mixed live in score.js
//   voice   every line spoken (scripts/voices), played by voice.js
//   foley   wind rush scaled by speed, tail catch whips, landings, splashes,
//           mace strikes, fire crackle, temple bells and the conch
// The mix is a function of game state, set every frame (after swing city).

import { Score } from './score.js';
import { Voice } from './voice.js';
import { SOUNDS, SR } from './synth.js';

/** Work every sound out in the background; resolves to { name: channels }. */
function synthesize() {
  const bank = {};
  // Without a worker, make them here, one at a time between frames.
  const here = async () => {
    for (const [name, make] of Object.entries(SOUNDS)) if (!bank[name]) { bank[name] = make(); await new Promise((r) => setTimeout(r, 0)); }
    return bank;
  };
  return new Promise((resolve) => {
    try {
      const w = new Worker(new URL('./synth.worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => { if (data.done) { w.terminate(); resolve(bank); } else bank[data.name] = data.ch; };
      w.onerror = () => { w.terminate(); resolve(here()); };
    } catch { resolve(here()); }
  });
}

const FOLEY = ['thunder', 'moo', 'bleat', 'trumpet', 'peacock', 'bell', 'bellLow', 'conch', 'whip', 'hit', 'clang', 'grunt', 'cry', 'thud', 'splash', 'strike', 'roar', 'ignite', 'step', 'stepSoft', 'scrape', 'chirp', 'koel'];

export class Audio {
  constructor() {
    this.ctx = null;
    this.on = localStorage.getItem('sundara.sfx') !== 'off';
    this.musicOn = localStorage.getItem('sundara.score') !== 'off';
    this.voice = new Voice(localStorage.getItem('sundara.voice') !== 'off');
    this.ready = false;
    this.piece = null;
    this.bank = synthesize();
  }

  /** Call from a touch, click or key: browsers allow no sound before one. */
  start() {
    if (this.ctx) return this.wake();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // On an iPhone, play as a game or a film does, not as a ringtone that
    // the silent switch turns off.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 1.5 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    // A shared hall. Its echo must be made at the rate the device plays at
    // (48 kHz on most laptops): a browser refuses any other.
    this.verb = ctx.createConvolver();
    const n = Math.floor(2.8 * ctx.sampleRate), hall = ctx.createBuffer(2, n, ctx.sampleRate);
    for (const c of [0, 1]) { const d = hall.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
    this.verb.buffer = hall;
    const vg = ctx.createGain();
    vg.gain.value = 0.35;
    this.verb.connect(vg).connect(this.master);
    this.score = new Score(ctx, this.master);
    this.score.on = this.musicOn;
    this.score.build();
    if (this.piece != null) this.score.play(this.piece);
    this.voice.open(ctx, this.master, this.verb);
    this.bank.then((bank) => {
      const buf = (name) => {
        const ch = bank[name], b = ctx.createBuffer(ch.length, ch[0].length, SR);
        ch.forEach((d, i) => b.getChannelData(i).set(d));
        return b;
      };
      this.build(buf);
      this.ready = true;
      this.bank = null;
    });
    this.wake();
    // Nothing plays while the page is out of sight. A browser may also stop
    // the sound by itself (a call, headphones pulled out, a sleeping laptop):
    // the next touch or key brings it back.
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else this.wake(); });
    for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, () => this.wake(), { capture: true, passive: true });
  }

  wake() {
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  /** The music for a chapter (its number) or a piece by name. */
  music(what) {
    this.piece = what;
    if (this.score?.ready) this.score.play(what);
  }

  setMusic(v) {
    this.musicOn = v;
    localStorage.setItem('sundara.score', v ? 'on' : 'off');
    if (this.score) this.score.on = v;
  }

  setVoice(v) {
    localStorage.setItem('sundara.voice', v ? 'on' : 'off');
    this.voice.set(v);
  }

  sting(kind) { this.score?.sting(kind); }

  setOn(v) {
    this.on = v;
    localStorage.setItem('sundara.sfx', v ? 'on' : 'off');
    if (this.master) this.master.gain.setTargetAtTime(v ? 1.5 : 0, this.ctx.currentTime, 0.1);
  }

  loop(buf, gain = 0, toVerb = 0.2, through = null) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (through) s.connect(through).connect(g).connect(this.master); else s.connect(g).connect(this.master);
    if (toVerb) { const v = ctx.createGain(); v.gain.value = toVerb; g.connect(v).connect(this.verb); }
    s.start();
    return { src: s, gain: g };
  }

  build(buf) {
    const ctx = this.ctx;
    // Wind: band-passed noise loop, shaped live.
    const w = ctx.createBufferSource();
    w.buffer = buf('noise');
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
    this.fire = this.loop(buf('fire'), 0, 0.1);
    // The land's own sounds: the sea on its shore, and crickets after dark.
    this.surf = this.loop(buf('surf'), 0, 0.1);
    this.crickets = this.loop(buf('crickets'), 0, 0.05);
    // Rain, which a roof overhead muffles.
    this.rainDull = ctx.createBiquadFilter(); this.rainDull.type = 'lowpass'; this.rainDull.frequency.value = 9000;
    this.rain = this.loop(buf('rain'), 0, 0.06, this.rainDull);
    this.nextBird = 0;
    this.shots = Object.fromEntries(FOLEY.map((k) => [k, buf(k)]));
  }

  play(name, gain = 1, rate = 1) {
    if (!this.ready || !this.on) return;
    const s = this.ctx.createBufferSource();
    if (!(s.buffer = this.shots[name] ?? null)) return;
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
    if (!this.ctx) return;
    this.voice.update();
    this.score.under = this.voice.speaking ? 1 : 0;
    this.score.mix(state.drive ?? 0, state.quiet ?? 0, state.music ?? 1);
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const sp = Math.min(1, state.speed / 70);
    this.windGain.gain.setTargetAtTime(0.02 + sp * sp * 0.5 + (state.gale ?? 0) * 0.10, t, 0.15);
    this.rain.gain.gain.setTargetAtTime((state.rain ?? 0) * (0.30 + 0.35 * (state.open ?? 1)), t, 0.6);
    this.rainDull.frequency.setTargetAtTime(700 + 9500 * (state.open ?? 1) ** 2, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(250 + sp * 1600, t, 0.2);
    this.fire.gain.gain.setTargetAtTime(Math.min(1, state.fire) * 0.7, t, 0.5);
    this.surf.gain.gain.setTargetAtTime((state.sea ?? 0) * 0.55, t, 0.8);
    this.crickets.gain.gain.setTargetAtTime((state.grass ?? 0) * (state.night ?? 0) * 0.16, t, 1.5);
    // By day the birds call from the trees, now one and now another.
    if (t > this.nextBird) {
      this.nextBird = t + 1.5 + Math.random() * 7;
      const k = (state.grass ?? 0) * (1 - (state.night ?? 0)) * (1 - (state.rain ?? 0)); // birds sit out the rain
      if (k > 0.2) this.play(Math.random() < 0.72 ? 'chirp' : 'koel', k * (0.05 + Math.random() * 0.13), 0.85 + Math.random() * 0.35);
    }
  }
}
