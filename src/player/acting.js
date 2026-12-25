// How a figure acts: the feeling on its face, the words on its lips, what its
// hands say while it talks, and how it listens. Laid over the clips.

import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math.js';
import { turnWorld } from './body.js';

// Each feeling as weights of the face's shapes.
export const MOODS = {
  calm: {},
  warm: { smile: 0.38 },
  joy: { smile: 0.95, wide: 0.15 },
  tender: { smile: 0.34, sad: 0.28 },
  proud: { smile: 0.30, brow: 0.30 },
  wonder: { wide: 0.70, smile: 0.25, aa: 0.10 },
  think: { angry: 0.16, brow: 0.30 },
  resolve: { angry: 0.32, smile: 0.12 },
  plead: { sad: 0.55, brow: 0.45 },
  sad: { sad: 0.90 },
  fear: { wide: 0.80, sad: 0.55, aa: 0.08 },
  stern: { angry: 0.50 },
  angry: { angry: 1.0, wide: 0.15 },
  roar: { angry: 1.0, aa: 0.95, wide: 0.5 },
  scorn: { angry: 0.45, smile: 0.45 },
  gasp: { wide: 0.95, aa: 0.75, brow: 0.6 },
  pain: { angry: 0.70, sad: 0.75, ee: 0.70, aa: 0.32, shut: 0.88 },
  ache: { sad: 0.60, angry: 0.30, ee: 0.32, shut: 0.30 },
  sleep: { shut: 1 },
  effort: { angry: 0.55, ee: 0.25 },
};

// How the one who listens takes it.
const ANSWER = { warm: 'warm', joy: 'joy', tender: 'tender', proud: 'warm', wonder: 'wonder', plead: 'tender', sad: 'sad', fear: 'plead', stern: 'resolve', angry: 'resolve', scorn: 'stern', resolve: 'proud' };

// What each is like when nothing moves him.
const NATURE = { hanuman: 'warm', child: 'wonder', boy: 'warm', king: 'calm', sita: 'plead', ravana: 'stern', guard: 'stern', rakshasi: 'scorn', angada: 'warm', jambavan: 'calm', citizen: 'warm', lady: 'warm', sage: 'calm', vanara: 'warm', rama: 'warm', lakshmana: 'resolve', sugriva: 'warm', vibhishana: 'warm', mandodari: 'calm', surasa: 'stern' };

// Which hands are free: the guards carry a spear and a lantern, Rāvaṇa a sword.
const FREE = { guard: '', ravana: 'L' };

// Arms, as directions to his outward side, up and forward: upper arm, forearm,
// fingers, the way the palm faces; and how far the fingers close.
const ARMS = {
  namaste: { both: true, full: true, at: [[0.26, -0.90, 0.36], [-0.86, 0.30, 0.46], [-0.02, 1, 0.16], [-1, 0, 0]] },
  offer: { both: true, at: [[0.22, -0.80, 0.52], [-0.05, 0.12, 1], [0, 0.05, 1], [-0.25, 1, 0]], curl: 0.18 },
  plead: { both: true, at: [[0.26, -0.80, 0.50], [-0.28, 0.40, 0.90], [-0.1, 0.35, 1], [-0.4, 1, -0.3]], curl: 0.22 },
  open: { at: [[0.48, -0.80, 0.38], [0.42, 0.18, 0.90], [0.35, 0.1, 1], [-0.45, 1, 0.1]], curl: 0.20 },
  heart: { at: [[0.42, -0.86, 0.34], [-0.80, 0.44, 0.44], [-1, 0.30, 0.05], [0, -0.1, -1]], curl: 0.10 },
  point: { at: [[0.18, -0.22, 1], [0.02, 0.10, 1], [0, 0.05, 1], [-0.5, -1, 0]], curl: 1.25, index: 0.05 },
  fist: { at: [[0.42, -0.60, 0.62], [-0.05, 0.96, 0.34], [0, 1, 0.1], [-0.8, 0, -0.5]], curl: 1.45 },
  sweep: { at: [[0.80, -0.30, 0.45], [0.85, 0.35, 0.40], [0.9, 0.2, 0.3], [0, 0.8, 0.8]], curl: 0.15 },
  chin: { at: [[0.18, -0.88, 0.44], [-0.38, 0.88, 0.40], [-0.3, 0.8, 0.1], [-0.4, 0, -1]], curl: 0.7, index: 0.2 },
};

const LETTER = { a: 'aa', ā: 'aa', o: 'ou', u: 'ou', ū: 'ou', w: 'ou', e: 'ee', i: 'ee', ī: 'ee', y: 'ee' };
const SHUT = 'mbpfv.,;:?!—… ';
const PACE = 15; // letters spoken a second

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _across = new THREE.Vector3();
const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4();

export class Acting {
  constructor(char) {
    this.char = char;
    this.nature = NATURE[char.kind] ?? 'calm';
    this.free = FREE[char.kind] ?? 'LR';
    this.mood = null;      // what he feels now, or null for his nature
    this.flash = null;     // what the moment puts on his face (a blow, a leap)
    this.face = { blink: 0, aa: 0, ou: 0, ee: 0, smile: 0, brow: 0, angry: 0, sad: 0, wide: 0 };
    this.blinkT = 1 + Math.random() * 3;
    this.text = null; this.at = 0; this.beat = 0;
    this.arm = null; this.armT = 0; this.next = 0;
    this.nod = 0; this.nodT = 0; this.nodKind = 'nod';
    this.heed = 0;         // seconds he goes on listening
    this.t = Math.random() * 20;
  }

  get speaking() { return this.text !== null; }

  /** Say a line. how: a mood, a gesture, or both ("sad heart"). */
  /** voice: the recording being heard, if there is one ({ len, at, level }). */
  speak(text, how = '', voice = null) {
    this.voice = voice; this.pace = voice ? text.length / voice.len : PACE;
    this.text = text; this.at = 0; this.beat = 0; this.heed = 0;
    this.arm = null; this.next = 0.35; this.told = null;
    this.mood = null;
    for (const w of how.split(' ')) { if (MOODS[w]) this.mood = w; else if (ARMS[w] || w === 'nod' || w === 'shake') this.told = w; }
    if (!this.mood) this.mood = /[?]\s*$/.test(text) ? 'think' : /!/.test(text) ? 'resolve' : null;
    if (this.told === 'nod' || this.told === 'shake') { this.bow(this.told); this.told = null; }
  }

  /** Hear another say something with that feeling. */
  listen(mood) {
    this.text = null; this.arm = null;
    this.mood = this.nature === 'stern' || this.nature === 'scorn' ? null : ANSWER[mood] ?? null;
    this.heed = 60; this.next = 1.2 + Math.random() * 1.6;
  }

  /** The talk is over. */
  rest() { this.text = null; this.mood = null; this.heed = 0; this.arm = null; this.told = null; }

  bow(kind = 'nod') { this.nodT = 0; this.nod = 1; this.nodKind = kind; }

  gesture(name, time = 1.8) {
    const g = ARMS[name];
    if (!g || !this.free || (g.both && this.free.length < 2)) return;
    this.arm = { ...g, time, side: this.free.length > 1 ? (Math.random() < 0.3 ? 'L' : 'R') : this.free };
    this.armT = 0;
  }

  update(dt) {
    this.t += dt;
    this.next -= dt;
    if (this.speaking) {
      const v = this.voice;
      if (v?.lost) { this.voice = null; this.pace = PACE; }
      if (v && !v.lost) { if (v.began !== null) this.at = (v.at / v.len) * this.text.length; if (v.over) this.at = this.text.length + 1; } else this.at += dt * PACE;
      if (this.at > this.text.length) this.text = null;
      else if (this.next < 0) {
        // The line's own gesture first, then the hands keep time with the words.
        const m = this.mood;
        const pool = m === 'sad' || m === 'plead' || m === 'fear' ? ['heart', 'plead', 'open'] : m === 'angry' || m === 'stern' || m === 'scorn' ? ['point', 'sweep', 'fist'] : m === 'think' ? ['chin', 'open'] : m === 'joy' || m === 'wonder' ? ['sweep', 'offer', 'open'] : ['open', 'heart', 'offer', 'open'];
        const name = this.told ?? pool[Math.floor(Math.random() * pool.length)];
        this.gesture(name, this.told ? clamp((this.text.length - this.at) / this.pace, 1.8, 4) : 1.1 + Math.random() * 1.1);
        this.told = null;
        this.next = 2.4 + Math.random() * 2.2;
        if (!this.nod && Math.random() < 0.5) this.bow('nod');
      }
    } else if (this.heed > 0) {
      this.heed -= dt;
      if (this.next < 0) { this.bow('nod'); this.next = 3 + Math.random() * 3.5; }
    }
    if (this.arm) { this.armT += dt; if (this.armT > this.arm.time) this.arm = null; }
    if (this.nod) { this.nodT += dt / (this.nodKind === 'shake' ? 1.3 : 0.85); if (this.nodT > 1) this.nod = 0; }
  }

  /** The hands, over the clip. D(x right, y up, z forward) gives a direction in the world. */
  hands(aim, D) {
    const a = this.arm, B = this.char.bones;
    if (!a) return;
    const w = (a.full ? 1 : 0.94) * smoothstep(0, 0.40, this.armT) * (1 - smoothstep(a.time - 0.45, a.time, this.armT));
    if (w < 0.01) return;
    const beat = 0.05 * Math.sin(this.armT * 6.0) * (this.speaking ? 1 : 0.2);
    for (const [k, s, side] of [['L', -1, 'Left'], ['R', 1, 'Right']]) {
      if (!a.both && k !== a.side) continue;
      const [u, f, h, p] = a.at;
      aim(B[side + 'Arm'], B[side + 'ForeArm'], D(u[0] * s, u[1] + beat * 0.5, u[2]), w);
      aim(B[side + 'ForeArm'], B[side + 'Hand'], D(f[0] * s, f[1] + beat, f[2]), w);
      this.palm(side, D(h[0] * s, h[1], h[2]), D(p[0] * s, p[1], p[2]), w, a);
    }
  }

  /** Turn a hand so that its fingers run along `f` and its palm faces `p`, and close it. */
  palm(side, f, p, w, { curl = 0, index = curl }) {
    const B = this.char.bones, H = B[side + 'Hand'], m = B[side + 'HandMiddle1'], i = B[side + 'HandIndex1'], l = B[side + 'HandPinky1'];
    if (!H || !m || !i || !l) return;
    // The hand's own frame: along the fingers, out of the palm, and across.
    const z = _z.copy(m.position).normalize();
    const y = _y.subVectors(i.position, l.position).cross(z).normalize().multiplyScalar(side === 'Left' ? -1 : 1);
    _m0.makeBasis(_x.crossVectors(y, z), y, z);
    p.addScaledVector(f, -p.dot(f)).normalize();
    _m1.makeBasis(_x.crossVectors(p, f), p, f).multiply(_m0.transpose());
    H.parent.getWorldQuaternion(_p).invert();
    H.quaternion.slerp(_p.multiply(_q.setFromRotationMatrix(_m1)), w);
    H.updateMatrixWorld(true);
    if (!curl || this.char.lodLevel > 0) return;
    const across = _across.crossVectors(f, p).normalize().clone();
    for (const n of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const bend = (n === 'Index' ? index : curl) * w;
      for (const j of [1, 2, 3]) { const b = B[side + 'Hand' + n + j]; if (b) turnWorld(b, _q.setFromAxisAngle(across, bend).clone()); }
    }
  }

  /** The head: nods and shakes, and a slight tilt while he attends. After the gaze. */
  head(dt) {
    const H = this.char.bones.Head;
    if (!H) return;
    let x = 0, y = 0;
    if (this.nod) {
      const k = Math.sin(this.nodT * Math.PI);
      if (this.nodKind === 'shake') y = 0.20 * k * Math.sin(this.nodT * Math.PI * 4);
      else x = 0.15 * k * (0.6 + 0.4 * Math.sin(this.nodT * Math.PI * 3));
    }
    if (this.speaking) { x += 0.028 * Math.sin(this.t * 2.9) + 0.016 * Math.sin(this.t * 5.3); y += 0.035 * Math.sin(this.t * 1.3); }
    const f = this.face;
    x += 0.10 * f.sad;                                    // grief hangs its head
    this.tilt = damp(this.tilt ?? 0, this.heed > 0 ? 0.07 : 0.05 * f.sad, 2, dt);
    if (Math.abs(x) + Math.abs(y) + Math.abs(this.tilt) < 1e-3) return;
    const h = this.char.root.rotation.y;
    _p.setFromAxisAngle(_x.set(0, 1, 0), h);
    _q.setFromEuler(_e.set(x, y, this.tilt, 'YXZ')).premultiply(_p).multiply(_p.invert());
    turnWorld(H, _q.clone());
  }

  /** The face: blinks, feeling, and the shapes of the words. */
  show(dt, meshes) {
    const f = this.face;
    const want = MOODS[this.flash ?? this.mood ?? this.nature] ?? MOODS.calm;
    const k = this.flash || this.speaking ? 1 : this.heed > 0 ? 0.7 : 0.6;
    this.blinkT -= dt;
    if (this.blinkT < -0.17) this.blinkT = Math.random() < 0.15 ? 0.12 : 1.4 + Math.random() * 3.8;
    this.shut = damp(this.shut ?? 0, (want.shut ?? 0) * (this.flash ? 1 : 0), 16, dt);
    f.blink = this.blinkT < 0 ? Math.sin((-this.blinkT / 0.17) * Math.PI) : 0;
    f.blink = Math.max(f.blink, this.shut); // screwed shut, or asleep
    let aa = (want.aa ?? 0) * k, ou = 0, ee = (want.ee ?? 0) * k, accent = 0;
    if (this.speaking) {
      const c = this.text[Math.min(this.text.length - 1, Math.floor(this.at))].toLowerCase(), v = LETTER[c];
      const loud = this.mood === 'angry' ? 0.85 : this.mood === 'sad' ? 0.42 : 0.62;
      if (v === 'aa') aa = loud; else if (v === 'ou') ou = loud; else if (v === 'ee') ee = loud * 0.8;
      else if (!SHUT.includes(c)) aa = loud * 0.22;
      // Heard, the mouth opens as loud as the voice is, and shuts in its pauses.
      if (this.voice) { const o = this.voice.level; aa = Math.min(1, aa * 0.35 + o * (v === 'aa' ? 0.95 : v === 'ou' ? 0.30 : v === 'ee' ? 0.40 : 0.55)); ou *= 0.3 + o; ee *= 0.3 + o; }
      // The brows mark what is stressed: capitals, and the end of a question.
      accent = Math.max(0, Math.sin(this.t * 1.7) - 0.55) * 0.9 + (/\?/.test(this.text.slice(Math.floor(this.at), Math.floor(this.at) + 14)) ? 0.45 : 0);
    } else if (this.char.weights.talk > 0.4) {
      const s = Math.max(0, Math.sin(this.t * 11.3) * 0.6 + Math.sin(this.t * 7.1 + 1) * 0.5);
      aa = s * 0.5; ou = Math.max(0, Math.sin(this.t * 5.3 + 2)) * 0.3;
    }
    f.aa = damp(f.aa, aa, 20, dt); f.ou = damp(f.ou, ou, 18, dt); f.ee = damp(f.ee, ee, 18, dt);
    const live = 0.06 * Math.sin(this.t * 0.7) + 0.04 * Math.sin(this.t * 1.9); // a face at rest is never still
    for (const m of ['smile', 'angry', 'sad', 'wide']) f[m] = damp(f[m], Math.max(0, (want[m] ?? 0) * k + (want[m] ? live : 0)), this.flash ? 12 : 4.5, dt);
    f.brow = damp(f.brow, clamp((want.brow ?? 0) * k + accent + Math.max(0, live), 0, 1), 7, dt);
    this.write(meshes);
  }

  write(meshes) {
    const f = this.face;
    for (const o of meshes) for (const k in f) { const i = o.morphTargetDictionary[k]; if (i !== undefined) o.morphTargetInfluences[i] = f[k]; }
  }
}
