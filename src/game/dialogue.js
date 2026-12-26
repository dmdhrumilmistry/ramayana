// Conversations: who speaks, what they say, and the choices Hanumān makes.
//
// A script is a list run in order. Each entry is one of:
//   ['Who', 'line', 'how']        a spoken line ('' for narration); how: the
//                                 feeling and gesture (acting.js), if any
//   { who, text, clip }           the same, with a held clip for the speaker
//   { choose: [ { text, then: [...], set: { flag: value } } ] }
//                                 the player picks one; its `then` lines run,
//                                 then the script carries on after the choice
//   { if: (g) => bool, then: [...], else: [...] }
//   { show: (g) => npc }          the camera looks at that one until the next show
//   { cam: (g) => ({ pos, look, fov }) }  where the lens stands for the next line
//   { do: (g) => {} }             a side effect (a sound, a clip, a flag)
//
// While a conversation runs Hanumān is held still, the speakers face each
// other and the camera frames whoever is talking. Space, F, Enter or a click
// moves on (the first press finishes the line being written); a number key,
// a click or the stick and Space pick a choice.

import * as THREE from 'three';
import { headOf, shoot } from './film.js';

const HELD = new Set(['sit', 'cry', 'kneel']);
/** Sitting, kneeling or carried: he turns his head to the talk, not his seat. */
const seated = (f) => !!f.seat || f.behave === 'ride' || HELD.has(f.restClip ?? f.clip);
const CPS = 55; // letters written per second

export class Dialogue {
  constructor(g, hud) {
    this.g = g;
    this.hud = hud;
    this.stack = null;
    this.line = null;
    this.shown = 0;
    this.choices = null;
    this.pick = 0;
    this.onDone = null;
    this.npcs = {};
    this.stickY = 0;
    this.wasLocked = false;
    hud.onDialogue = (a) => this.click(a);
  }

  get active() { return !!this.stack; }

  /**
   * Run a script. `cast` maps a speaker's name to the figure that says it
   * (for framing and turning to face); a callback runs when it ends.
   */
  start(script, cast = {}, onDone = null, opts = {}) {
    if (this.stack) this.finish(false);
    this.overheard = !!opts.overheard; // Hanumān listens unseen: nobody turns to him
    this.stack = [{ list: script, i: 0 }];
    this.npcs = cast;
    this.shots = 0;
    this.onDone = onDone;
    this.wasLocked = this.g.m.locked;
    this.g.m.locked = true;
    this.hud.dialogue(true);
    this.advance();
  }

  /** Drop the conversation (a chapter restarted); nothing more runs. */
  cancel() { if (this.stack) this.finish(false); }

  hush() { if (this.spoken && !this.spoken.over) this.g.audio?.voice.stop(); this.spoken = null; this.rest = 0; }

  finish(run = true) {
    this.hush();
    const done = this.onDone;
    this.stack = null;
    this.shot = null; this.lens = this.track = null;
    this.line = null;
    this.choices = null;
    this.onDone = null;
    this.g.m.locked = this.wasLocked;
    this.g.cam.cinematic = null;
    this.g.cam.cut = true;
    this.g.talkingTo = null;
    for (const n of Object.values(this.npcs)) if (n) { n.watch = null; n.char.act.rest(); }
    this.g.hero.char?.act.rest();
    for (const n of Object.values(this.npcs)) if (n && n.clip === 'talk') n.clip = n.restClip ?? null;
    this.hud.dialogue(false);
    if (run && done) done(this.g);
  }

  /** Step to the next line or choice. */
  advance() {
    const g = this.g;
    for (;;) {
      const top = this.stack?.[this.stack.length - 1];
      if (!top) { this.finish(); return; }
      if (top.i >= top.list.length) { this.stack.pop(); continue; }
      const e = top.list[top.i++];
      if (Array.isArray(e)) { this.say(e[0], e[1], undefined, e[2]); return; }
      if (e.do) { e.do(g); continue; }
      if (e.cam) { this.lens = e.cam; continue; }
      if ('show' in e) { this.shot = typeof e.show === 'function' ? e.show(g) : e.show; if (this.shot) this.show(this.shot, e.near); else { g.cam.cinematic = null; g.cam.cut = true; } continue; }
      if (e.if) { const branch = e.if(g) ? e.then : e.else; if (branch) this.stack.push({ list: branch, i: 0 }); continue; }
      if (e.choose) {
        const opts = e.choose.filter((c) => !c.when || c.when(g));
        this.choices = opts;
        this.pick = 0;
        this.line = null;
        this.hud.dialogueChoices(opts.map((c) => c.text), 0, opts[0]?.who ?? this.g.self);
        this.frame(this.g.self);
        g.audio?.play('bell', 0.18, 2);
        return;
      }
      if (e.text != null) { this.say(e.who ?? '', e.text, e.clip, e.how); return; }
    }
  }

  say(who, text, clip, how) {
    if (this.overheard && !this.npcs[who]) { this.line = { who, text, clip }; this.shown = 0; this.choices = null; this.hud.dialogueLine(who, '', false); this.spoken = this.voice(who, text); if (!this.g.cam.cinematic) this.frame(who); return; }
    this.line = { who, text, clip };
    this.shown = 0;
    this.choices = null;
    this.hud.dialogueLine(who, '', false);
    this.spoken = this.voice(who, text);
    const n = this.npcs[who];
    for (const [name, f] of Object.entries(this.npcs)) {
      if (!f) continue;
      if (f.restClip === undefined) f.restClip = f.clip;
      // One who sits, kneels or weeps speaks as he is: nobody gets up for a sentence.
      f.clip = name === who && !seated(f) ? (clip || 'talk') : (f.restClip ?? null);
    }
    // The speaker acts it; the others take it in.
    const hero = this.g.hero.char, all = Object.values(this.npcs).filter(Boolean);
    const teller = n ?? (who === this.g.self ? { char: hero } : null);
    if (teller) teller.char?.act.speak(text, how, this.spoken);
    const mood = teller?.char?.act.mood;
    for (const c of [hero, ...all.map((f) => f.char)]) if (c && c !== teller?.char) c.act.listen(mood);
    this.how = how;
    this.frame(who);
  }

  /** Say it aloud, and have what comes next ready. */
  voice(who, text) {
    const V = this.g.audio?.voice, child = this.g.hero.worn === 'child';
    if (!V) return null;
    const soon = [], look = (list, i, n) => { for (const e of list.slice(i, i + n)) { if (Array.isArray(e)) soon.push([e[0], e[1]]); else if (e.text) soon.push([e.who ?? '', e.text]); else if (e.choose) for (const c of e.choose) soon.push([c.who ?? this.g.self, c.text]); } };
    const top = this.stack?.[this.stack.length - 1];
    const h = V.say(who, text, child);
    if (top) { look(top.list, top.i, 2); V.ahead(soon.slice(0, 6), child); }
    return h;
  }

  choose(i) {
    const c = this.choices?.[i];
    if (!c) return;
    this.choices = null;
    if (c.set) { Object.assign(this.g.flags, c.set); this.g.saveFlags?.(); }
    this.g.audio?.play('bell', 0.25, 1.6);
    // The chosen words are Hanumān's own line, then their consequences.
    this.stack.push({ list: [...(c.say === false ? [] : [[c.who ?? this.g.self, c.text, c.how]]), ...(c.then || [])], i: 0 });
    this.advance();
  }

  click(a) {
    if (!this.stack) return;
    if (typeof a === 'number') this.choose(a);
    else this.next();
  }

  next() {
    if (this.choices) { this.choose(this.pick); return; }
    if (this.line && this.shown < this.line.text.length) { this.shown = this.line.text.length; this.hud.dialogueLine(this.line.who, this.line.text, true); return; }
    this.hush();
    this.advance();
  }

  /** A close view of one who does not speak: asleep, or a thing found. */
  show(n, near = 1) {
    const g = this.g, s = n.scale ?? 1, asleep = n.behave === 'sleep';
    const look = new THREE.Vector3().setFromMatrixPosition((n.char.bones[asleep ? 'Neck' : 'Head']).matrixWorld);
    const face = asleep ? n.char.bones.Head.getWorldPosition(new THREE.Vector3()).sub(n.pos).setY(0).normalize() : new THREE.Vector3(Math.sin(n.yaw), 0, Math.cos(n.yaw));
    const across = new THREE.Vector3(-face.z, 0, face.x);
    // From the side he faces, a little above and toward the feet; the first of
    // these with nothing between is taken.
    const e = n.char.bones.Head.matrixWorld.elements, turned = Math.sign(e[8] * across.x + e[10] * across.z) || 1;
    let best = null, bl = -1;
    for (const [a, b, h] of asleep ? [[1.5 * turned, -0.9, 1.25], [1.1 * turned, -1.5, 1.4], [-1.4 * turned, -1.0, 1.5], [0.2, -2.1, 1.5], [0.3 * turned, -0.6, 2.2]] : [[0.5, 1.9, 0.1], [-0.5, 1.9, 0.1], [0, 2.4, 0.4]]) {
      const d = new THREE.Vector3().addScaledVector(across, a).addScaledVector(face, b).setY(h).multiplyScalar(s * near), L = d.length();
      d.divideScalar(L);
      const from = look.clone().addScaledVector(d, 0.35 * s), hit = g.world.collider.raycast(from.x, from.y, from.z, d.x, d.y, d.z, L), free = hit ? (hit.t ?? hit) : L;
      if (free > bl + 0.4) { bl = free; best = from.addScaledVector(d, Math.max(0.3, Math.min(L, free) - 0.35 * s - 0.15)); }
      if (!hit) break;
    }
    g.m.heading = Math.atan2(n.pos.x - g.m.pos.x, n.pos.z - g.m.pos.z);
    g.talkingTo = n;
    g.cam.cinematic = { pos: best, look, rate: 2.2, fov: 36, push: 0.03, blur: 0.9 };
  }

  /** Nobody stands where the lens is: it slips past his side, or in before his face. */
  clear(shot) {
    const p = shot.pos, dx = shot.look.x - p.x, dz = shot.look.z - p.z, l = Math.hypot(dx, dz) || 1;
    for (const f of this.g.cast.list) {
      const s = f.scale ?? 1, r = 0.62 * s, x = f.pos.x - p.x, z = f.pos.z - p.z, d = Math.hypot(x, z);
      if (d > r || p.y > f.pos.y + 2.1 * s || p.y < f.pos.y) continue;
      const side = (x * dz - z * dx) / l > 0 ? -1 : 1, away = r - d + 0.02;
      p.x += (dz / l) * side * away; p.z -= (dx / l) * side * away;
    }
  }

  /** Put the camera on whoever is speaking, over the listener's shoulder. */
  frame(who) {
    const g = this.g;
    this.track = this.lens ?? null; this.lens = null;
    if (this.track) { g.cam.cinematic = { ...this.track(g), cut: true, rate: 9999 }; return; }
    if (this.shot) return;
    const npc = Object.values(this.npcs).find((f) => f);
    if (!npc) {
      // He speaks with himself: the lens comes round before him.
      const m = g.m, s = m.size, head = headOf(g.hero.char, m.pos, s), f = new THREE.Vector3(Math.sin(m.heading), 0, Math.cos(m.heading));
      if (m.mode !== 'ground' || !g.hero.char) return;
      g.cam.cinematic = shoot(g, { char: g.hero.char, head, size: s }, { head: head.clone().addScaledVector(f, 4 * s), size: s }, { n: 1 + this.shots++ % 4, how: this.how ?? '', alone: true, side: this.shots % 4 < 2 ? 1 : -1 });
      g.cam.cinematic.follow = { char: g.hero.char, pos: m.pos, k: s, was: head.clone() };
      return;
    }
    const hero = g.m.pos;
    const other = who && who !== this.g.self && this.npcs[who] ? this.npcs[who] : npc;
    const a = other.pos;
    // Eyes go to whoever speaks; the speaker's go to Hanumān, or to her listener.
    g.talkingTo = this.overheard ? null : other;
    for (const f of Object.values(this.npcs)) if (f) f.watch = f !== this.npcs[who] && this.npcs[who] ? this.npcs[who] : null;
    // Turn them to each other.
    g.m.heading = Math.atan2(a.x - hero.x, a.z - hero.z);
    if (!this.overheard) for (const f of Object.values(this.npcs)) if (f && f.behave !== 'flung' && !seated(f) && f.behave !== 'down') f.turnTo = Math.atan2(hero.x - f.pos.x, hero.z - f.pos.z);
    if (this.overheard) {
      // Hanumān is hidden: watch the speaker from among the listeners,
      // on the side toward his hiding place.
      const sp = this.npcs[who] || npc;
      // The speaker turns to whom she addresses; the lens stands before her.
      const listener = Object.entries(this.npcs).find(([k, f]) => f && f !== sp && (k === 'Sītā' || who === 'Sītā'))?.[1];
      if (listener) sp.watch = listener;
      if (listener && !seated(sp)) sp.yaw = Math.atan2(listener.pos.x - sp.pos.x, listener.pos.z - sp.pos.z);
      const toward = new THREE.Vector3(Math.sin(sp.yaw), 0, Math.cos(sp.yaw));
      const across = new THREE.Vector3(-toward.z, 0, toward.x);
      const sc = sp.scale ?? 1;
      g.cam.cinematic = {
        pos: sp.pos.clone().addScaledVector(toward, 4.2 * sc).addScaledVector(across, 1.6 * sc).add(new THREE.Vector3(0, 1.9 * sc, 0)),
        look: sp.pos.clone().add(new THREE.Vector3(0, 1.45 * sc, 0)),
        rate: 2.5, fov: 36, push: 0.06, blur: 0.9, cut: !!g.absent,
      };
      return;
    }
    const him = { char: g.hero.char, head: headOf(g.hero.char, hero, g.m.size), size: g.m.size }, them = { char: other.char, head: headOf(other.char, a, other.scale ?? 1), size: other.scale ?? 1, yaw: seated(other) || other.beast ? other.yaw : undefined };
    const his = !who || who === this.g.self || !this.npcs[who];
    const text = this.line?.text ?? '';
    // The camera stays on one side of the two (the mace rides on his right).
    g.cam.cinematic = shoot(g, his ? him : them, his ? them : him, { n: this.shots++, how: who ? this.how ?? '' : 'teller', long: text.length > 90, side: his ? 1 : -1 });
    // Whoever rises, sits or steps as he speaks stays in the picture.
    const w = his ? { char: g.hero.char, pos: hero, k: g.m.size } : { char: other.char, pos: a, k: other.scale ?? 1 };
    g.cam.cinematic.follow = { ...w, was: (his ? him : them).head.clone() };
  }

  update(dt, I) {
    if (this.active && this.track && this.g.cam.cinematic) { const v = this.track(this.g); this.g.cam.cinematic.pos.copy(v.pos); this.g.cam.cinematic.look.copy(v.look); }
    const shot = this.active && this.g.cam.cinematic, F = shot?.follow;
    if (F) {
      const now = headOf(F.char, F.pos, F.k), k = 1 - Math.exp(-dt * 5);
      now.sub(F.was).multiplyScalar(k);
      if (now.lengthSq() > 1e-8) { F.was.add(now); shot.look.add(now); shot.pos.add(now); }
    }
    if (shot && !this.track) this.clear(shot);
    if (!this.stack) return;
    if (this.line) {
      const before = Math.floor(this.shown);
      const v = this.spoken, L = this.line.text.length;
      // The words appear as they are said, a little ahead of the voice.
      if (v && !v.lost && this.shown < L) this.shown = v.began === null ? this.shown : v.over ? L : Math.min(L, Math.max(this.shown, ((v.at + 0.25) / v.len) * L * 1.06));
      else this.shown = Math.min(L, this.shown + dt * CPS);
      // Said, and a breath after it, the talk goes on by itself.
      if (v?.over && !v.lost && this.shown >= L) { this.rest = (this.rest ?? 0) + dt; if (this.rest > 0.75) { this.hush(); this.advance(); return; } }
      if (Math.floor(this.shown) !== before) this.hud.dialogueLine(this.line.who, this.line.text.slice(0, Math.floor(this.shown)), this.shown >= this.line.text.length);
    }
    // Once the words are out, the speaker stands easy again.
    const s = this.line && this.npcs[this.line.who];
    if (s && s.clip === 'talk' && !s.char.act.speaking) s.clip = s.restClip ?? null;
    if (this.choices) {
      // Stick or W/S moves the highlight.
      const y = I.move.y;
      if (Math.abs(y) > 0.6 && Math.abs(this.stickY) <= 0.6) {
        this.pick = (this.pick + (y > 0 ? -1 : 1) + this.choices.length) % this.choices.length;
        this.hud.dialogueChoices(this.choices.map((c) => c.text), this.pick, this.choices[0]?.who ?? this.g.self);
      }
      this.stickY = y;
      for (let k = 0; k < 4; k++) if (I.pressed['c' + (k + 1)]) { this.choose(k); return; }
    }
    if (I.pressed.jump || I.pressed.act || I.pressed.next) this.next();
  }
}
