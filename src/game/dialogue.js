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
//   { do: (g) => {} }             a side effect (a sound, a clip, a flag)
//
// While a conversation runs Hanumān is held still, the speakers face each
// other and the camera frames whoever is talking. Space, F, Enter or a click
// moves on (the first press finishes the line being written); a number key,
// a click or the stick and Space pick a choice.

import * as THREE from 'three';
import { clamp } from '../core/math.js';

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
    this.onDone = onDone;
    this.wasLocked = this.g.m.locked;
    this.g.m.locked = true;
    this.hud.dialogue(true);
    this.advance();
  }

  /** Drop the conversation (a chapter restarted); nothing more runs. */
  cancel() { if (this.stack) this.finish(false); }

  finish(run = true) {
    const done = this.onDone;
    this.stack = null;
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
      if (e.if) { const branch = e.if(g) ? e.then : e.else; if (branch) this.stack.push({ list: branch, i: 0 }); continue; }
      if (e.choose) {
        const opts = e.choose.filter((c) => !c.when || c.when(g));
        this.choices = opts;
        this.pick = 0;
        this.line = null;
        this.hud.dialogueChoices(opts.map((c) => c.text), 0);
        this.frame('Hanumān');
        g.audio?.play('bell', 0.18, 2);
        return;
      }
      if (e.text != null) { this.say(e.who ?? '', e.text, e.clip, e.how); return; }
    }
  }

  say(who, text, clip, how) {
    if (this.overheard && !this.npcs[who]) { this.line = { who, text, clip }; this.shown = 0; this.choices = null; this.hud.dialogueLine(who, '', false); return; }
    this.line = { who, text, clip };
    this.shown = 0;
    this.choices = null;
    this.hud.dialogueLine(who, '', false);
    const n = this.npcs[who];
    for (const [name, f] of Object.entries(this.npcs)) {
      if (!f) continue;
      if (f.restClip === undefined) f.restClip = f.clip;
      f.clip = name === who ? (clip || 'talk') : (f.restClip ?? null);
    }
    if (n && clip) n.clip = clip;
    // The speaker acts it; the others take it in.
    const hero = this.g.hero.char, all = Object.values(this.npcs).filter(Boolean);
    const teller = n ?? (who === 'Hanumān' ? { char: hero } : null);
    if (teller) teller.char?.act.speak(text, how);
    const mood = teller?.char?.act.mood;
    for (const c of [hero, ...all.map((f) => f.char)]) if (c && c !== teller?.char) c.act.listen(mood);
    this.frame(who);
  }

  choose(i) {
    const c = this.choices?.[i];
    if (!c) return;
    this.choices = null;
    if (c.set) { Object.assign(this.g.flags, c.set); this.g.saveFlags?.(); }
    this.g.audio?.play('bell', 0.25, 1.6);
    // The chosen words are Hanumān's own line, then their consequences.
    this.stack.push({ list: [...(c.say === false ? [] : [['Hanumān', c.text, c.how]]), ...(c.then || [])], i: 0 });
    this.advance();
  }

  click(a) {
    if (!this.stack) return;
    if (typeof a === 'number') this.choose(a);
    else this.next();
  }

  next() {
    if (this.choices) { this.choose(this.pick); return; }
    if (this.line && this.shown < this.line.text.length) { this.shown = this.line.text.length; return; }
    this.advance();
  }

  /** Put the camera on whoever is speaking, over the listener's shoulder. */
  frame(who) {
    const g = this.g;
    const npc = Object.values(this.npcs).find(Boolean);
    if (!npc) return;
    const hero = g.m.pos;
    const other = who && who !== 'Hanumān' && this.npcs[who] ? this.npcs[who] : npc;
    const a = other.pos;
    // Eyes go to whoever speaks; the speaker's go to Hanumān, or to her listener.
    g.talkingTo = this.overheard ? null : other;
    for (const f of Object.values(this.npcs)) if (f) f.watch = f !== this.npcs[who] && this.npcs[who] ? this.npcs[who] : null;
    // Turn them to each other.
    g.m.heading = Math.atan2(a.x - hero.x, a.z - hero.z);
    if (!this.overheard) for (const f of Object.values(this.npcs)) if (f && f.behave !== 'flung') f.turnTo = Math.atan2(hero.x - f.pos.x, hero.z - f.pos.z);
    if (this.overheard) {
      // Hanumān is hidden: watch the speaker from among the listeners,
      // on the side toward his hiding place.
      const sp = this.npcs[who] || npc;
      // The speaker turns to whom she addresses; the lens stands before her.
      const listener = Object.entries(this.npcs).find(([k, f]) => f && f !== sp && (k === 'Sītā' || who === 'Sītā'))?.[1];
      if (listener) sp.watch = listener;
      if (listener) sp.yaw = Math.atan2(listener.pos.x - sp.pos.x, listener.pos.z - sp.pos.z);
      const toward = new THREE.Vector3(Math.sin(sp.yaw), 0, Math.cos(sp.yaw));
      const across = new THREE.Vector3(-toward.z, 0, toward.x);
      const sc = sp.scale ?? 1;
      g.cam.cinematic = {
        pos: sp.pos.clone().addScaledVector(toward, 4.2 * sc).addScaledVector(across, 1.6 * sc).add(new THREE.Vector3(0, 1.9 * sc, 0)),
        look: sp.pos.clone().add(new THREE.Vector3(0, 1.45 * sc, 0)),
        rate: 2.5, fov: 42,
      };
      return;
    }
    const d = new THREE.Vector3(a.x - hero.x, 0, a.z - hero.z);
    const dist = Math.max(1.5, d.length());
    d.divideScalar(dist);
    const side = new THREE.Vector3(-d.z, 0, d.x);
    const s = Math.max(g.m.size, other.scale ?? 1);
    const talkerIsHero = !who || who === 'Hanumān' || !this.npcs[who];
    const from = talkerIsHero ? a : hero;
    const to = talkerIsHero ? hero : a;
    const back = talkerIsHero ? d : d.clone().negate();
    const h = talkerIsHero ? 1.45 * g.m.size : 1.55 * (other.scale ?? 1);
    // Over Hanumān's left shoulder (the mace rides on his right), or over
    // the other speaker's right.
    const sideK = talkerIsHero ? 1.1 : -1.25;
    g.cam.cinematic = {
      pos: from.clone().addScaledVector(back, 2.1 * s + dist * 0.15).addScaledVector(side, sideK * s).add(new THREE.Vector3(0, 1.7 * s, 0)),
      look: to.clone().add(new THREE.Vector3(0, h, 0)),
      rate: 3, fov: clamp(40 + dist, 40, 55),
    };
  }

  update(dt, I) {
    if (!this.stack) return;
    if (this.line) {
      const before = Math.floor(this.shown);
      this.shown = Math.min(this.line.text.length, this.shown + dt * CPS);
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
        this.hud.dialogueChoices(this.choices.map((c) => c.text), this.pick);
      }
      this.stickY = y;
      for (let k = 0; k < 4; k++) if (I.pressed['c' + (k + 1)]) { this.choose(k); return; }
    }
    if (I.pressed.jump || I.pressed.act || I.pressed.next) this.next();
  }
}
