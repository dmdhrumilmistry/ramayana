// The first books: Viśvāmitra and the two boys, the bow at Mithilā, the
// fourteen years, the five banyans, the golden deer. Here the player is Rāma,
// with his bow. The events are those of Krishna Dharma's retelling, much
// shortened; every word spoken here is the game's own.

import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { SIDDHASHRAMA, MITHILA, CHITRAKUTA, PANCHAVATI, AYODHYA } from '../world/layout.js';
import { clamp, smoothstep, angleDelta } from '../core/math.js';
import { U } from '../render/look.js';
import { onGround, Waves } from './deeds.js';
import { Beast } from './beast.js';
import { bowshot } from './scenes.js';
import { V, N, say, pick, be, along, stow, shatter, hurl, pitchStone, Heft, target, wreath } from './acts.js';

const R = say('Rāma'), L = say('Lakṣmaṇa'), S = say('Sītā'), W = say('Viśvāmitra'), RV = say('Rāvaṇa');
const ease = (k) => smoothstep(0, 1, k), mix = (a, b, k) => a + (b - a) * k;
const head = (n) => n.char.bones.Head.getWorldPosition(V(0, 0, 0));
const G = (g, P, dx, dz) => onGround(g, P.x + dx, P.z + dz);
const me = (g) => V(g.m.pos.x, g.m.pos.y + 1.45 * g.m.size, g.m.pos.z);
const BOW = '<kbd>F</kbd> hold to draw, let go to shoot · <kbd>G</kbd> three arrows · <kbd>V</kbd> the great arrow, when the bar is half full · <kbd>Q</kbd> steps aside';

// ------------------------------------------------------------ Tāṭakā
const lesson = [
  N('King Daśaratha of Ayodhyā had prayed for a son and been given four. When the eldest was not yet sixteen, a sage came out of the forest and asked for the loan of him.'),
  W('Your father wept, and offered me his whole army instead. I do not want an army, Rāma. I want you. For ten nights a fire must burn on my altar, and there are those who will not let it.', 'stern open'),
  L('He has not said that you may come. He has not said that I may, either. I am coming.', 'resolve fist'),
  R('Then you had better carry the water.', 'joy open'),
  W('First show me what your teachers have taught you. I have hung some old pots about the clearing.', 'calm point'),
];
const herForest = [
  W('Very well. Now listen. This was the happiest country in the world once. Then Tāṭakā came to live in it. She has the strength of a thousand elephants, and she eats whoever uses this road.', 'stern point'),
  R('She is a woman, holy one. I was taught never to raise my hand to one.', 'think open'),
  W('And you were taught well. But a king’s son does not only keep his own hands clean. He stands between those who cannot fight and whatever is coming for them. Look at this road.', 'stern open'),
  pick('Rāma',
    { text: 'My father told me to do as you say. I will do it.', how: 'resolve namaste', set: { tataka: 'obey' } },
    { text: 'Then let me try to frighten her away first.', how: 'think open', set: { tataka: 'mercy' }, then: [W('Try. I should be glad to be wrong.', 'calm nod')] }),
  W('She is listening to us now.', 'fear point'),
];
const afterHer = [
  N('She fell like a hill in an earthquake. And then, one after another, the birds began to sing.'),
  R('I am sorry for her. Somebody must have done her a great wrong, for her to hate a whole forest.', 'sad open'),
  W('A sage cursed her once, in his anger. You see why I count on my fingers before I speak.', 'calm open'),
  W('Hold out your hands, child. I have weapons that I have told nobody about for a hundred years. They are not made of iron. They come when they are called by name, and I shall teach you the names.', 'warm open'),
  N('He whispered them until evening. And all about the boy, like fireflies, stood the weapons of the gods with folded hands, asking what he wished them to do.'),
  pick('Rāma',
    { text: 'Stay in my mind, until I think of you.', how: 'calm namaste' },
    { text: 'I hope that I shall never need you.', how: 'tender namaste' }),
];
const nightWatch = [
  W('The fire is lit. Until dawn I may not speak or move. Mārīca and Subāhu will come over the trees and throw filth on the altar. If the fire goes out, everything has been for nothing.', 'stern point'),
  L('Let them come. I have been carrying water for five days.', 'resolve fist'),
];
const dawnTalk = [
  W('It is finished; and in all these years it is the first that I have finished. Ask me for something.', 'joy open'),
  R('Only tell us what to do next.', 'warm namaste'),
  W('Next? King Janaka of Mithilā has a bow that nobody can lift. I thought that you might like to look at it.', 'joy sweep'),
];
const FILTH = 14;

const tatakaChapter = {
  id: 'tataka', as: 'Rāma', music: 'dawn', needs: ['rama', 'lakshmana', 'sage', 'rakshasi', 'guard'],
  title: 'The Forest of Tāṭakā',
  line: 'Two princes followed an old man into the woods, with their bows on their shoulders.',
  close: 'Of the two who came over the trees that night one was dead, and the other was still falling into the sea, eight hundred miles away.',
  clock: [8, 4800],
  start(g) {
    be(g, 'rama', 'Rāma');
    const P = SIDDHASHRAMA;
    g.range = G(g, P, 128, -14);
    g.m.place(g.range, -Math.PI / 2);
    g.cam.yaw = Math.PI / 2;
    g.brother = g.cast.add('lakshmana', { at: G(g, g.range, 2.4, 2.2), yaw: -1.4, name: 'Lakṣmaṇa' });
    g.guru = g.cast.add('sage', { at: G(g, g.range, -2.8, 1.6), yaw: 1.3, name: 'Viśvāmitra' });
  },
  update(g, s) {
    const m = g.m, P = SIDDHASHRAMA, lak = g.brother, sage = g.guru, B = g.bow;
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Listen to Viśvāmitra', '');
        if (s.talked || m.mode !== 'ground' || s.t < 0.8) break;
        s.talked = true;
        g.talk(lesson, { 'Lakṣmaṇa': lak, 'Viśvāmitra': sage }, () => s.go(1));
        break;
      case 1: {
        if (s.enter()) {
          B.marks.length = 0;
          for (const [d, o, h] of [[13, -4, 0], [16, 5, 0], [22, -9, 0], [27, 2, 0], [33, 10, 0]]) target(g, G(g, g.range, -d, o).add(V(0, h, 0)), { s: 0.8, r: 0.55 });
          g.hud.setStrip(BOW);
        }
        const left = B.marks.filter((k) => !k.gone);
        if (s.left !== left.length) { s.left = left.length; g.goal(`Break the pots with your arrows (${5 - left.length} of 5)`, 'Hold <kbd>F</kbd> or the left mouse button to draw; let go to shoot. A full draw strikes hardest.'); }
        g.target = left[0]?.p ?? null; g.targetLabel = 'Pot';
        if (!left.length && s.t > 0.5) { g.checkpoint = 2; s.go(2); }
        break;
      }
      case 2:
        if (s.enter()) g.goal('Speak with Viśvāmitra', '', null);
        if (s.talked || s.t < 0.7) break;
        s.talked = true;
        sage?.place(G(g, m.pos, -2.4, 1), 1.2); lak?.place(G(g, m.pos, 1, 2.2), 2.8);
        g.talk(herForest, { 'Lakṣmaṇa': lak, 'Viśvāmitra': sage }, () => s.go(3));
        break;
      case 3: {
        if (s.enter()) {
          // Out of the dark between the trees.
          const c = G(g, m.pos, -30, -5);
          const n = (g.her = g.cast.add('rakshasi', { at: c, yaw: Math.PI / 2, scale: 3.5, hp: 62, name: 'Tāṭakā', speed: 5, might: 1.25, haste: 1.5, big: true, skill: 0 }));
          if (!n) { s.go(5); break; }
          n.char.dye('#3b1410'); n.full = 62; n.behave = 'idle'; n.peace = true;
          g.audio.music('havoc');
          m.heading = Math.atan2(c.x - m.pos.x, c.z - m.pos.z); g.cam.yaw = m.heading + Math.PI;
          const step = (k) => { n.pos.x = mix(c.x - 9, c.x, ease(k)); n.behave = 'idle'; };
          g.film.play([
            { t: 3.0, start: () => { g.audio.play('roar', 1, 0.55); g.audio.play('thud', 1, 0.5); n.pos.x = c.x - 9; }, each: (_, k) => step(k), say: ['Tāṭakā', 'Who is twanging bowstrings in my wood?'], cam: (k) => ({ pos: V(c.x + 5 - k, c.y + 1.2, c.z + 4), look: V(n.pos.x, c.y + 4.6, c.z), fov: 52 }) },
            { t: 2.2, start: () => { step(1); n.char.act.flash = 'roar'; g.audio.play('roar', 1, 0.7); g.cam.shake = 0.8; }, cam: (k) => { const h = head(n); return { pos: h.clone().add(V(4.6 - k, 0.1, 1.7)), look: h.clone().add(V(0, -0.35, 0)), fov: 40 }; } },
          ], () => { n.behave = 'chase'; n.peace = false; g.combat.boss = n; }, { who: [n] });
          g.goal('Face Tāṭakā', 'Keep your distance. When a red ring shows on the ground, get out of it.');
          g.hud.setStrip(BOW);
          for (const [p, dx, dz] of [[sage, 7, 6], [lak, 5, -7]]) p?.walkTo(G(g, m.pos, dx, dz), 4);
        }
        const n = g.her;
        if (!n || g.film.on) break;
        // His brother shoots too, when he may.
        if (lak && n.hp > 0) { s.lk = (s.lk ?? 3) - g.dt; lak.yaw = Math.atan2(n.pos.x - lak.pos.x, n.pos.z - lak.pos.z); lak.drawn = s.lk < 1 ? 1 : 0; if (s.lk < 0) { s.lk = 3.4; g.deeds.shoot(lak.pos.clone().add(V(0, 1.5, 0)), n.pos.clone().add(V(0, 4.4, 0)), { then: (d, p) => { if (n.hp > 1) { n.hp -= 0.5; n.char.reel.hit(d, 0.4); g.fx.burst('dust', p, 6, 2, 0.4, 0.2, 1); } } }); } }
        const d = n.pos.distanceTo(m.pos);
        s.throw = (s.throw ?? 2.5) - g.dt;
        if (n.hp > 0 && s.throw < 0 && d > 10 && n.mind?.state !== 'stagger' && !n.mind?.blow) { s.throw = s.unseen ? 1.7 : 3; g.audio.play('grunt', 0.7, 0.6); pitchStone(g, n, () => m.pos.clone().addScaledVector(m.vel, 0.5), { size: 2.1, harm: 13 }); }
        // Half beaten, she makes herself unseen; only the dust at her feet is left.
        if (n.hp > 0 && n.hp < 33 && !s.hid) { s.hid = true; s.unseen = 9; g.audio.play('roar', 0.8, 1.2); g.say('She laughed, and was not there. Shoot at the sound, Rāma! Look where the dust rises!', 'Viśvāmitra', 5); }
        if (s.unseen > 0) { s.unseen -= g.dt; n.veiled = s.unseen > 0 && n.hp > 0; for (let i = 0; i < 3; i++) g.fx.spawn('dust', n.pos.x + (Math.random() - 0.5) * 3, n.pos.y + 0.3, n.pos.z + (Math.random() - 0.5) * 3, 0, 1.4, 0, 1, 1.1, 1); }
        if (n.hp <= 0 && !s.fell) {
          s.fell = s.t; n.veiled = false; g.combat.boss = null; if (lak) lak.drawn = 0;
          g.might.hold(1.6, 0.25); g.audio.play('cry', 1, 0.45); g.cam.shake = 1;
        }
        if (s.fell && s.t > s.fell + 3.4) { g.checkpoint = 4; s.go(4); }
        break;
      }
      case 4:
        if (s.enter()) {
          g.audio.music('dawn'); g.combat.boss = null;
          sage?.place(G(g, m.pos, -2.2, 1.2), 1.4); lak?.place(G(g, m.pos, 0.6, 2.4), 2.8);
        }
        for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, r = 1.2 + Math.random() * 2.4; if (g.dialogue.active) g.fx.spawn('spark', m.pos.x + Math.cos(a) * r, m.pos.y + 0.4 + Math.random() * 2, m.pos.z + Math.sin(a) * r, 0, 0.25, 0, 1.6, 0.12); }
        if (!s.talked && s.t > 0.6) { s.talked = true; g.talk(afterHer, { 'Viśvāmitra': sage, 'Lakṣmaṇa': lak }, () => s.go(5)); }
        break;
      case 5:
        if (s.enter()) { g.checkpoint = 5; g.goal('Walk with them to the hermitage', '', V(P.x + 12, P.y, P.z + 4), 'Siddhāśrama'); }
        along(g, sage, 2, 1.8); along(g, lak, 2.6, -1.4);
        if (m.pos.distanceTo(V(P.x, P.y, P.z)) < 17) { g.checkpoint = 6; s.go(6); }
        break;
      case 6:
        if (s.enter()) { g.goal('The sixth night', ''); g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 0.9 && !s.set) {
          s.set = true;
          for (const n of [...g.cast.list]) if (n !== sage && n !== lak) g.cast.remove(n);
          g.clock = 22.6;
          g.hermits = [0.4, 1.3, 2.3, 3.4, 4.6].map((a, i) => { const p = V(P.x + Math.cos(a) * 4.2, P.y, P.z + Math.sin(a) * 4.2); if (!i) { sage?.place(p, Math.atan2(P.x - p.x, P.z - p.z)); if (sage) sage.knees = 1; return sage; } return g.cast.add('sage', { at: p, yaw: Math.atan2(P.x - p.x, P.z - p.z) }); });
          for (const n of g.hermits) if (n) n.knees = 1;
          g.altarFire = g.deeds.burn(V(P.x, P.y + 0.75, P.z), 2.4);
          m.place(V(P.x + 7.5, P.y + 0.1, P.z + 4), 0.8); lak?.place(V(P.x - 7, P.y + 0.1, P.z + 4.5), -0.8);
          g.cam.yaw = 0.8; g.cam.cut = true;
        }
        if (s.t > 1.7 && !s.talked) { s.talked = true; m.locked = false; g.hud.fadeTo(false); g.talk(nightWatch, { 'Viśvāmitra': sage, 'Lakṣmaṇa': lak }, () => s.go(7)); }
        break;
      case 7: {
        // Out of the sky, onto the fire.
        const F = V(P.x, P.y + 0.7, P.z);
        if (s.enter()) { s.sent = s.down = s.lost = 0; s.wait = 1.5; g.bow.marks.length = 0; g.goal('Guard the sacred fire', 'Shoot what they throw before it reaches the altar.', F, 'Altar'); g.audio.music('havoc'); g.audio.play('roar', 1, 0.8); g.hud.setStrip(BOW); }
        s.wait -= g.dt;
        const up = g.bow.marks.filter((k) => !k.gone);
        if (s.wait < 0 && s.sent < FILTH && up.length < 3) {
          s.wait = Math.max(0.9, 2.3 - s.sent * 0.1); s.sent++;
          const a = Math.random() * 6.28, from = V(P.x + Math.cos(a) * 38, P.y + 30 + Math.random() * 8, P.z + Math.sin(a) * 38), T = 5.2 - s.sent * 0.12, o = g.deeds.put('jar', from, { s: 1.25 });
          o.material = (g.gore ??= (() => { const q = o.material.clone(); q.color?.set('#7a1a10'); return q; })());
          const k = { p: from.clone(), r: 0.95, o, gone: false, hit: () => { k.gone = true; g.deeds.group.remove(o); shatter(g, k.p, '#5a120c', 12, 0.18); g.audio.play('clang', 0.5, 1.2); s.down++; g.might.gain(0.07); } };
          g.bow.marks.push(k);
          let t = 0;
          g.deeds.tasks.push((dt) => {
            if (k.gone) return true;
            t += dt; const u = t / T;
            k.p.lerpVectors(from, F, u).y += 9 * u * (1 - u); o.position.copy(k.p).y -= 0.5; o.rotation.x += dt * 4;
            if (Math.random() < dt * 40) g.fx.spawn('ember', k.p.x, k.p.y, k.p.z, 0, 0.5, 0, 0.7, 0.10);
            if (u >= 1) { k.gone = true; g.deeds.group.remove(o); s.lost++; s.down++; shatter(g, F, '#5a120c', 16, 0.16); g.audio.play('hit', 0.8, 0.6); g.cam.shake = 0.6; for (let i = 0; i < 40; i++) g.fx.spawn('smoke', F.x + (Math.random() - 0.5) * 2, F.y + 0.6, F.z + (Math.random() - 0.5) * 2, 0, 2, 0, 1.6, 1, 1); g.hud.setStrip(['', 'The fire sank, and hissed.', 'It is burning low. Not another!', 'It is almost out!'][Math.min(3, s.lost)]); if (g.altarFire) g.altarFire.size = Math.max(0.6, 2.4 - s.lost * 0.6); }
            return k.gone;
          });
        }
        if (lak) { const k = up[up.length - 1]; s.lk = (s.lk ?? 2.5) - g.dt; if (k) lak.yaw = Math.atan2(k.p.x - lak.pos.x, k.p.z - lak.pos.z); lak.drawn = k && s.lk < 0.9 ? 1 : 0; if (k && s.lk < 0 && up.length > 1) { s.lk = 5; g.deeds.shoot(lak.pos.clone().add(V(0, 1.5, 0)), k.p, { chase: () => (k.gone ? null : k.p), then: () => { if (!k.gone) k.hit(); } }); } }
        g.objectiveSub(`${Math.max(0, FILTH - s.down)} still to come · the fire has been struck ${s.lost} ${s.lost === 1 ? 'time' : 'times'}, and will not bear four`);
        if (s.lost >= 4 && !s.out) { s.out = true; g.fail('The fire went out.'); break; }
        if (s.down >= FILTH) { g.checkpoint = 8; s.go(8); }
        break;
      }
      case 8:
        // The two themselves, in the air over the altar.
        if (s.enter()) {
          g.bow.marks.length = 0; if (lak) lak.drawn = 0;
          g.goal('Subāhu and Mārīca', 'They hang in the air above the trees.');
          g.pair = [['Subāhu', -10, 2.1], ['Mārīca', 9, 1.9]].map(([name, dx, sc]) => {
            const n = g.cast.add('guard', { at: G(g, P, dx, -21), yaw: 0, scale: sc, name, hp: 9, behave: 'chase', big: true });
            if (n) { n.full = 9; n.hung = 0; n.t0 = Math.random() * 6; n.pilot = (dt) => { n.t0 += dt; const a = Math.atan2(m.pos.x - n.pos.x, m.pos.z - n.pos.z); n.hung += (6.5 + Math.sin(n.t0) * 1.4 - n.hung) * Math.min(1, dt * 1.4); n.pos.x += Math.cos(n.t0 * 0.7) * dt * 4.2; n.pos.z += Math.sin(n.t0 * 0.9) * dt * 2; n.yaw += angleDelta(n.yaw, a) * Math.min(1, dt * 4); n.cast = (n.cast ?? 1 + Math.random() * 2) - dt; if (n.cast < 0 && !g.film.on && !g.dialogue.active) { n.cast = 2.4 + Math.random() * 1.6; hurl(g, V(n.pos.x, n.pos.y + n.hung + 3, n.pos.z), m.pos, { size: 1.5, harm: 11 }); } return 0; }; }
            return n;
          });
          g.audio.play('roar', 1, 0.7);
        }
        {
          const [sub, mar] = g.pair, F = V(P.x, P.y + 1, P.z);
          for (const n of [sub, mar]) if (n && n.hp > 0) for (let i = 0; i < 2; i++) g.fx.spawn('smoke', n.pos.x + (Math.random() - 0.5) * 2, n.pos.y + n.hung - 0.2, n.pos.z + (Math.random() - 0.5) * 2, 0, -0.6, 0, 1.2, 1.1, 1);
          if (mar && mar.hp > 0 && mar.hp < 5 && !s.wind) {
            // Not death for him: the wind, and a very long way to fall.
            s.wind = true;
            const from = mar.pos.clone().setY(mar.pos.y + mar.hung + 1.6);
            mar.peace = true; mar.pilot = () => 0;
            const to = V(-0.25, 0.42, 0.88).normalize();
            g.film.play([
              { t: 1.5, say: ['Rāma', 'Wind, take him. Do not kill him. Only take him away.'], start: () => { m.heading = Math.atan2(from.x - m.pos.x, from.z - m.pos.z); g.bow.hold = 2; }, cam: (k) => ({ pos: me(g).add(V(Math.sin(m.heading) * 1.7 + Math.cos(m.heading) * 0.8, 0.1, Math.cos(m.heading) * 1.7 - Math.sin(m.heading) * 0.8)), look: me(g).add(V(0, 0.18, 0)), fov: 38, blur: 0.6 }) },
              { t: 3.2, start: () => { g.audio.play('strike', 1, 0.8); g.audio.play('cry', 1, 0.8); g.flash = 0.3; }, each: (_, k) => { const p = from.clone().addScaledVector(to, 260 * k * k); mar.pos.set(p.x, mar.pos.y, p.z); mar.hung = p.y - mar.pos.y; mar.yaw += 0.2; for (let i = 0; i < 6; i++) g.fx.spawn('dust', p.x + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 3, p.z + (Math.random() - 0.5) * 3, to.x * 9, to.y * 9, to.z * 9, 1, 1, 1); }, cam: (k) => ({ pos: from.clone().add(V(7, -3, -9)), look: from.clone().addScaledVector(to, 260 * k * k), fov: mix(52, 24, k) }), end: () => { g.cast.remove(mar); g.pair[1] = null; } },
            ], null, { who: [mar] });
          }
          if (!s.end && !g.film.on && (!sub || sub.hp <= 0) && (!g.pair[1] || g.pair[1].hp <= 0) && s.t > 2) { s.end = s.t; g.audio.music('dawn'); g.audio.play('bell', 0.8, 1); }
          if (s.end && s.t > s.end + 2.4) s.go(9);
          g.target = F;
        }
        break;
      case 9:
        if (s.enter()) { g.goal('', ''); g.target = null; g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1 && !s.set) { s.set = true; g.clock = 6.6; m.place(V(P.x + 5, P.y + 0.1, P.z + 5), -2.4); if (sage) { sage.clip = null; sage.place(V(P.x + 3.4, P.y, P.z + 3.2), 0.8); } lak?.place(V(P.x + 6.6, P.y, P.z + 3.4), -1.6); }
        if (s.t > 1.8 && !s.talked) { s.talked = true; m.locked = false; g.hud.fadeTo(false); g.talk(dawnTalk, { 'Viśvāmitra': sage, 'Lakṣmaṇa': lak }, () => s.go(10)); }
        break;
      case 10: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    const P = SIDDHASHRAMA;
    for (const q of [...g.cast.list]) if (q !== g.guru && q !== g.brother) g.cast.remove(q);
    g.deeds.clear(); g.bow.marks.length = 0; g.combat.boss = null;
    if (n < 4) { g.m.place(g.range, -Math.PI / 2); g.clock = 8; return 3; }
    if (n === 4 || n === 5) { g.m.place(g.range, -Math.PI / 2); return 5; }
    if (n === 8) { g.altarFire = g.deeds.burn(V(P.x, P.y + 0.75, P.z), 2.4); g.m.place(V(P.x + 7.5, P.y + 0.1, P.z + 4), 0.8); return 8; }
    g.m.place(V(P.x + 12, P.y, P.z + 6), -2);
    return 6;
  },
  end(g) { g.m.locked = false; g.combat.boss = null; },
};

// ------------------------------------------------------------ Mithilā
const J = say('Janaka');
const janaka = [
  N('Mithilā was full of kings. They had come from every country in the world with their elephants and their poets, and one after another they had gone up the steps to look at the bow, and come down again more quietly.'),
  J('It was Śiva’s, and the gods left it in my family’s keeping. Eight wheels it stands on, and five thousand men pull it. My daughter used to move it aside with one hand, when she was small, to find her ball.', 'calm open'),
  J('So I swore that she should marry nobody who could not lift it. Now I am an old man, and nobody has, and I begin to think that I was a fool.', 'sad open'),
  W('King, let this boy see it.', 'warm point'),
  L('(quietly) She is looking at you.', 'joy nod'),
  R('(more quietly) I know.', 'joy open'),
  pick('Rāma',
    { text: 'May I touch it? I will only try its weight.', how: 'warm namaste' },
    { text: 'If you would not think it proud of me, I should like to string it.', how: 'warm open' }),
];
const broken = [
  N('Half the court had been knocked down by the noise. When they could hear again they heard somebody laughing for joy, and it was the king.'),
  J('I have seen it, and I do not believe it. Send riders to Ayodhyā! Tell Daśaratha to bring everyone he has!', 'joy fist'),
];
const married = [
  J('This is Sītā, my daughter. I found her in a furrow, when I was ploughing. Take her hand. She will go beside you like your shadow.', 'tender open'),
  S('I prayed this morning that the bow would be light.', 'joy open'),
  pick('Rāma',
    { text: 'It was light. I was only afraid that you would look away.', how: 'joy heart' },
    { text: 'I will hold nothing so carefully again as this hand.', how: 'tender heart' }),
  N('So they were married, and Lakṣmaṇa and the other two brothers with them, on one day and round one fire.'),
];
const axe = [
  N('On the road home the birds went silent, and out of a cloud of dust came a man with matted hair and an axe on his shoulder. It was Paraśurāma, who had swept the earth clean of kings twenty-one times.'),
  say('Paraśurāma')('I heard that bow break from the other end of the world. So there are two Rāmas now. I think that is one too many.', 'angry point'),
  say('Paraśurāma')('Śiva’s bow was old. Here is Viṣṇu’s. String this, boy; and if you can, I will give you the honour of fighting me.', 'scorn open'),
];
const axeDown = [
  R('It is strung, and there is an arrow on it, and this arrow never leaves the string for nothing. You are a holy man, and I will not shoot you with it. What shall I shoot?', 'calm open'),
  N('The old warrior looked at him for a long time, and his face changed.'),
  say('Paraśurāma')('Now I know who you are. Shoot away all that I have won by my pride, and leave me my legs, so that I can go back to my mountain. I have waited a long time to be beaten by you.', 'tender namaste'),
];
const court = (g, dx, dz, hall = false) => (hall ? V(MITHILA.x + dx, MITHILA.y + 3.05, MITHILA.z - 26 + dz) : G(g, MITHILA, dx, dz));

const bowChapter = {
  id: 'bow', as: 'Rāma', music: 'home', needs: ['rama', 'lakshmana', 'sage', 'king', 'sita', 'citizen', 'lady'],
  title: 'The Bow of Śiva',
  line: 'No king in the world could lift it. It was brought in on eight wheels.',
  close: 'For twelve years they lived in Ayodhyā, and afterwards neither of them could remember a single day of it that had been long.',
  clock: [9.5, 4800],
  start(g) {
    be(g, 'rama', 'Rāma');
    g.bow.off = true;
    g.m.place(court(g, 0, 54), Math.PI); g.cam.yaw = 0;
    g.brother = g.cast.add('lakshmana', { at: court(g, 2, 56), yaw: Math.PI, name: 'Lakṣmaṇa' });
    g.guru = g.cast.add('sage', { at: court(g, -2, 53), yaw: Math.PI, name: 'Viśvāmitra' });
    g.father = g.cast.add('king', { at: court(g, -3.2, -1.4, true), yaw: 0.7, name: 'Janaka' });
    g.bride = g.cast.add('sita', { at: court(g, 4.4, -4.2, true), yaw: -0.4, name: 'Sītā' });
    for (const [k, x, z, y, dye] of [['citizen', -8.5, 2.5, 1.2, '#8a2430'], ['citizen', -9.2, -1, 1.4, '#2a5a8a'], ['citizen', 8.4, 3.4, -1.3, '#5a7a2a'], ['citizen', 9.4, 0.2, -1.5, '#a8622a'], ['lady', 6.4, -5, -0.6, '#7a2a6a'], ['lady', 7.6, -4.2, -0.8, '#c87a2a'], ['citizen', -8, 5.6, 1.6, '#444a8a']]) g.cast.add(k, { at: court(g, x, z, true), yaw: y, dye });
    for (const [k, x, z, y] of [['citizen', -7, 34, 1.6], ['lady', -8, 32.5, 1.4], ['citizen', 7.4, 40, -1.4], ['lady', 8, 24, -1.7], ['citizen', 7, 22.4, -1.5], ['citizen', -7.6, 18, 1.3]]) g.cast.add(k, { at: court(g, x, z), yaw: y });
    // The great bow on its carriage.
    const o = (g.greatBow = new THREE.Group()), P = V(MITHILA.x, MITHILA.y + 3, MITHILA.z - 25);
    g.deeds.group.add(o);
    g.deeds.put('bier', P.clone(), { s: 1 });
    const b = g.deeds.put('bow', V(0, 0, 0), { s: 1.75 }); g.deeds.group.remove(b); o.add(b);
    b.rotation.set(0, 0, Math.PI / 2);
    o.position.copy(P).y += 1.08; o.home = o.position.clone(); g.bowAt = P;
  },
  update(g, s) {
    const m = g.m, o = g.greatBow, P = g.bowAt, C = g.hero.char;
    const cast = { 'Janaka': g.father, 'Viśvāmitra': g.guru, 'Lakṣmaṇa': g.brother, 'Sītā': g.bride };
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Go up to Janaka’s hall', 'Through the arches and up the steps.', court(g, 0, 4, true), 'The hall');
        along(g, g.brother, 2.4, -1.5); along(g, g.guru, 2, 1.6);
        if (m.pos.distanceTo(court(g, 0, 4, true)) < 5.5 && m.mode === 'ground') s.go(1);
        break;
      case 1:
        if (s.enter()) {
          g.goal('Listen to king Janaka', '');
          // A king tries.
          const n = g.cast.add('citizen', { at: P.clone().add(V(0, 0.05, 1.1)), yaw: Math.PI, scale: 1.1, dye: '#7a1f7a' });
          m.place(court(g, 1.6, 6.4, true), Math.PI); g.brother?.place(court(g, 3.4, 6.8, true), Math.PI); g.guru?.place(court(g, -0.6, 7.2, true), Math.PI);
          const fall = () => { if (s.fell || !n) return; s.fell = true; n.gentle = true; n.fling(V(0.3, 3.2, 4.6), n.pos.clone().add(V(0, 1.2, 0))); g.audio.play('thud', 0.8, 0.8); g.audio.play('grunt', 0.8, 1); };
          if (n) g.film.play([
            { t: 2.6, start: () => { g.audio.play('grunt', 0.7, 0.8); }, each: (_, k, dt) => { n.clip = 'bow'; o.position.copy(o.home).y += Math.random() * 0.012; if (Math.random() < dt * 2) g.audio.play('grunt', 0.6, 0.9 + Math.random() * 0.3); }, cam: (k) => ({ pos: P.clone().add(V(mix(3.4, 2.8, k), 1.6, 2.6)), look: P.clone().add(V(0, 1.1, 0.4)), fov: 44 }) },
            { t: 2.2, start: fall, each: () => { o.position.copy(o.home); }, cam: (k) => ({ pos: P.clone().add(V(-3.6, 1.2, 1.2)), look: P.clone().add(V(0, 0.8, 2.6)), fov: 50 }), end: fall },
          ], () => { if (n) { n.clip = null; n.walkTo(court(g, -6, 9, true), 1.6); } s.seen = true; }, { who: [n] }); else s.seen = true;
        }
        if (s.seen && !s.talked) { s.talked = true; g.talk(janaka, cast, () => { g.checkpoint = 2; s.go(2); }); }
        break;
      case 2:
        if (s.enter()) g.goal('Go up to the bow', 'Press <kbd>F</kbd> beside it.', P, 'Śiva’s bow');
        if (m.pos.distanceTo(P) < 3.4 && m.mode === 'ground') { g.hud.setPrompt('<kbd>F</kbd> Take hold of the bow'); if (g.pressed.act) s.go(3); }
        break;
      case 3: {
        if (s.enter()) {
          g.goal('Lift the bow and string it', 'Hold <kbd>F</kbd>, and let go inside the gold.');
          m.place(P.clone().add(V(0, 0.05, 1.25)), Math.PI); m.locked = true;
          s.lens = g.cam.cinematic = { pos: P.clone().add(V(3.0, 1.7, -2.6)), look: P.clone().add(V(0, 1.35, 0.9)), rate: 3, fov: 42, cut: true };
          s.up = 0; s.pull = 0;
          s.heft = new Heft(g, [
            { text: 'Hold <b>F</b>: raise it', rise: 0.62, lo: 0.62, hi: 0.84, each: (k) => { s.up = k * 0.5; }, done: () => { s.stage = 1; g.audio.play('clang', 0.5, 0.5); g.hud.setStrip('He put out his left hand, and the bow came up into it as if it had been waiting.'); }, miss: 'It settled back on its bed. All the kings leaned forward.' },
            { text: 'Hold <b>F</b>: bend it to the string', rise: 0.72, lo: 0.68, hi: 0.84, each: (k) => { s.bend = k; }, done: () => { s.stage = 2; g.audio.play('bell', 0.7, 0.6); g.hud.setStrip('The string went over the horn, and hummed.'); }, miss: 'The horn slipped away from the loop. Again.' },
            { text: 'Hold <b>F</b>: draw it to your ear', rise: 0.55, lo: 0.86, hi: 0.985, each: (k) => { s.pull = k; g.cam.shake = 0.35 * k * k; }, done: () => { s.stage = 3; }, miss: 'Slowly. It has been a long time since anyone asked this of it.' },
          ]);
        }
        const st = s.stage ?? 0;
        s.lift = clamp((s.lift ?? 0) + ((st > 0 ? 1 : s.up) - (s.lift ?? 0)) * Math.min(1, g.dt * 5), 0, 1);
        // From its bed to his hand.
        const hand = me(g).add(V(-0.05, mix(-0.35, 0.05, s.lift), -0.62));
        o.position.lerpVectors(o.home, hand, s.lift);
        const b = o.children[0]; b.rotation.set(0, mix(0, Math.PI, s.lift), mix(Math.PI / 2, 0.06, s.lift));
        C.pose.draw = s.lift; g.bow.k = s.lift; C.pull = st >= 2 ? s.pull : 0.1; C.loosed = false; if (C.bow) C.bow.scale.setScalar(s.lift > 0.97 ? 1.75 : 0.001);
        b.visible = !(s.lift > 0.97);
        if (s.heft.update(g.dt) && !s.snap) {
          s.snap = true;
          g.film.play([
            { t: 1.1, start: () => { g.audio.play('grunt', 0.6, 0.8); }, each: (_, k) => { C.pose.draw = g.bow.k = 1; C.pull = 0.9 + 0.1 * k; g.cam.shake = 0.5 * k; }, cam: (k) => ({ pos: me(g).add(V(1.3, 0.12, -1.9)), look: me(g).add(V(0, 0.08, -0.15)), fov: 36, blur: 0.6 }) },
            { t: 3.0, start: () => { s.gone = true; g.flash = 1; g.audio.play('strike', 1, 0.5); g.audio.play('thud', 1, 0.35); g.cam.shake = 2; const h = me(g).add(V(0, 0, -0.6)); g.fx.burst('spark', h, 120, 15, 1, 0.2, 1); shatter(g, h, '#6b4226', 22, 0.22); for (const n of g.cast.list) if (n !== g.father && n !== g.bride && n !== g.brother && n !== g.guru && n.pos.distanceTo(m.pos) < 16) { const d = n.pos.clone().sub(m.pos).setY(0).normalize(); n.gentle = true; n.lies = 1.2; n.fling(d.multiplyScalar(3.4).setY(2.4), n.pos.clone().add(V(0, 1.2, 0))); } }, each: () => { C.pose.draw = g.bow.k = 0; if (C.bow) C.bow.scale.setScalar(1.05); }, cam: (k) => ({ pos: P.clone().add(V(mix(5, 7, ease(k)), mix(3.4, 4, k), mix(9, 11, k))), look: P.clone().add(V(0, 1.2, 0)), fov: 54 }) },
          ], () => { g.cam.cinematic = null; s.go(4); }, {});
          b.visible = false;
        }
        break;
      }
      case 4:
        if (s.enter()) { g.hud.gauge(null); g.cam.cinematic = null; m.locked = false; if (C.bow) C.bow.scale.setScalar(1.05); g.checkpoint = 5; g.goal('', ''); o.visible = false; }
        if (s.t > 0.8 && !s.talked) { s.talked = true; g.talk(broken, cast, () => s.go(5)); }
        break;
      case 5:
        if (s.enter()) {
          // She comes down to him with the garland of victory.
          const b = g.bride, at = P.clone().add(V(0.2, 0.05, 2.6)); o.visible = false;
          m.place(at, 0.35); const f = V(Math.sin(0.35), 0, Math.cos(0.35)), to = at.clone().addScaledVector(f, 1.02);
          if (!b) { s.wed = true; break; }
          const gar = (g.wreath = wreath(g)), from = at.clone().addScaledVector(f, 5);
          // Held up in both her hands; then over his bowed head, and she lets it lie.
          const carry = (b, k, at) => {
            const own = b.pos.clone().add(V(-f.x * 0.36, 1.36, -f.z * 0.36)), over = at.clone().addScaledVector(f, 0.10).add(V(0, 1.86, 0)), on = at.clone().addScaledVector(f, 0.0).add(V(0, 1.60, 0));
            const u = clamp(k * 2.2, 0, 1), v = clamp((k - 0.5) * 4, 0, 1);
            gar.position.copy(own).lerp(over, ease(u)); if (v) gar.position.lerpVectors(over, on, ease(v)); gar.position.y += Math.sin(u * Math.PI) * 0.06; gar.rotation.set(-0.34 * u * (1 - v), 0.35, 0, 'YXZ'); gar.drape(ease(v));
            const off = clamp((k - 0.78) * 6, 0, 1), side = V(f.z, 0, -f.x), y = -0.14;
            b.char.hands = off < 1 ? { L: gar.position.clone().addScaledVector(side, -0.135).add(V(0, y, 0)), R: gar.position.clone().addScaledVector(side, 0.135).add(V(0, y, 0)), w: 1 - off, up: 0.8 } : null;
          };
          g.film.play([
            { t: 3.4, start: () => { b.place(from, 0.35 + Math.PI); g.audio.music('home'); b.walkTo(to, 1.35); }, each: (_, k, dt) => { carry(b, 0, at); if (Math.random() < dt * 30) g.fx.spawn('petal', at.x + (Math.random() - 0.5) * 7, at.y + 5, at.z + (Math.random() - 0.5) * 7, 0, -1, 0, 5, 0.18); }, cam: (k) => ({ pos: at.clone().addScaledVector(f, -0.9).add(V(0.85, 1.75, 0)), look: head(b).add(V(0, -0.15, 0)), fov: mix(44, 36, k) }), end: () => { b.behave = 'idle'; b.place(to, 0.35 + Math.PI); } },
            { t: 3.2, each: (_, k, dt) => { carry(b, k, at); m.joy = 1; if (Math.random() < dt * 40) g.fx.spawn('petal', at.x + (Math.random() - 0.5) * 5, at.y + 4, at.z + (Math.random() - 0.5) * 5, 0, -1, 0, 5, 0.18); }, cam: (k) => ({ pos: at.clone().add(V(f.z * 2.3 + f.x * 0.5, mix(1.45, 1.6, k), -f.x * 2.3 + f.z * 0.5)), look: at.clone().addScaledVector(f, 0.5).add(V(0, 1.45, 0)), fov: 40, blur: 0.5 }), end: () => { b.char.hands = null; m.joy = 0; } },
          ], () => { s.wed = true; }, { who: [b] });
        }
        if (s.wed && g.wreath) { g.wreath.drape(1); g.wreath.position.set(m.pos.x, m.pos.y + 1.6, m.pos.z); g.wreath.rotation.set(0, m.heading, 0); }
        if (s.wed && !s.talked) { s.talked = true; g.talk(married, cast, () => { g.checkpoint = 6; s.go(6); }); }
        break;
      case 6:
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1 && !s.set) {
          s.set = true; g.clock = 16.8; if (g.wreath) g.deeds.group.remove(g.wreath);
          for (const n of [...g.cast.list]) if (n !== g.brother && n !== g.bride) g.cast.remove(n);
          const q = court(g, 0, 96); m.place(q, 0); g.cam.yaw = Math.PI; g.brother?.place(G(g, q, -2, -1.4), 0); g.bride?.place(G(g, q, 1.8, -1.8), 0);
          g.axeman = g.cast.add('sage', { at: G(g, q, 0.4, 5), yaw: Math.PI, scale: 1.18, name: 'Paraśurāma', dye: '#8a6a4a' });
          g.audio.music('havoc');
        }
        if (s.t > 1.8 && !s.talked) { s.talked = true; m.locked = false; g.hud.fadeTo(false); g.audio.play('roar', 0.5, 0.6); g.talk(axe, { 'Paraśurāma': g.axeman, 'Lakṣmaṇa': g.brother, 'Sītā': g.bride }, () => s.go(7)); }
        break;
      case 7:
        if (s.enter()) {
          g.goal('String the bow of Viṣṇu', 'Hold <kbd>F</kbd>, and let go inside the gold.'); m.locked = true;
          const f = V(Math.sin(m.heading), 0, Math.cos(m.heading));
          g.cam.cinematic = { pos: m.pos.clone().addScaledVector(f, 2.1).add(V(1.3 * f.z, 1.5, -1.3 * f.x)), look: me(g), rate: 3, fov: 42, cut: true };
          s.heft = new Heft(g, [{ text: 'Hold <b>F</b>: draw it', rise: 0.85, lo: 0.8, hi: 0.95, each: (k) => { s.k = k; g.cam.shake = 0.3 * k; }, miss: 'It is heavier than Śiva’s, and it does not like to be hurried.' }]);
        }
        C.pose.draw = g.bow.k = 1; C.pull = s.k ?? 0; C.loosed = false;
        if (Math.random() < g.dt * 60 * (s.k ?? 0)) { const p = me(g); g.fx.spawn('ember', p.x + (Math.random() - 0.5), p.y + (Math.random() - 0.5), p.z + (Math.random() - 0.5), 0, 0.6, 0, 0.8, 0.05); }
        if (s.heft.update(g.dt) && !s.talked) { s.talked = true; m.locked = false; g.cam.cinematic = null; g.audio.play('conch', 0.8, 1); g.talk(axeDown, { 'Paraśurāma': g.axeman, 'Lakṣmaṇa': g.brother }, () => s.go(8)); }
        break;
      case 8: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) { g.hud.gauge(null); g.m.locked = false; if (n < 5) { g.m.place(court(g, 1, 5, true), Math.PI); return 2; } return false; },
  end(g) { g.hud.gauge(null); g.bow.off = false; g.m.locked = false; const c = g.hero.char; if (c?.bow) c.bow.scale.setScalar(1.05); },
};

// ------------------------------------------------------------ the fourteen years
const K = say('Kaikeyī'), D = say('Daśaratha'), Gu = say('Guha'), Bh = say('Bharata');
const eve = [
  N('In the morning Rāma was to be crowned. All night the streets had been swept and hung with flowers. Then, before it was light, a messenger came running: the king wanted him at once.'),
  L('He cannot wait even until breakfast. Go on. I will hold your crown.', 'joy open'),
];
const boonsTalk = [
  N('Daśaratha lay on the floor in his robes. He looked up and saw his son, and said his name, and could not say anything else.'),
  R('Mother, what is the matter with him? Have I made him angry?', 'plead open'),
  K('He is not angry. He is ashamed. Long ago, on a battlefield, I saved his life, and he promised me two gifts. Tonight I have asked for them.', 'calm open'),
  K('Bharata, my son, is to be king. And you are to go into the forest and live there as a hermit, for fourteen years. He has not the courage to tell you.', 'stern point'),
  pick('Rāma',
    { text: 'Is that all? You need not have asked him. I would have given it for the asking.', how: 'calm open' },
    { text: 'I am glad for Bharata. I will go today.', how: 'calm namaste' }),
  K('Today, yes. He will not eat until you have gone.', 'stern nod'),
  R('Father, a promise is a promise. If a king’s word can be broken, nobody can ever put his weight on anything again. Do not cry. Fourteen years are not so many.', 'tender heart'),
  D('Tie me up. Throw me in prison, and take the kingdom. I should be so proud of you.', 'sad plead'),
  N('But Rāma went round him with his palms joined, as one goes round a temple, and out into the morning.'),
];
const sheComes = [
  R('Sītā, I have come to say goodbye. You will stay here, and be kind to my mother, and to Bharata. The forest is all thorns and tigers.', 'sad open'),
  S('What a strange thing to say. Everybody else in the world has a fate of his own. A wife has her husband’s. I shall go in front of you, and tread down the thorns.', 'stern open'),
  pick('Rāma',
    { text: 'I only said it to hear what you would answer.', how: 'joy open' },
    { text: 'There will be nothing to eat but roots.', how: 'tender open', then: [S('Then I hope that you will learn to cook them.', 'joy open')] }),
  L('This is monstrous. Say one word, and I will clear the whole palace, and set you on the throne before noon.', 'angry fist'),
  R('And what should I be king of, then? Put that down. If you want to be of use, fetch two bows and a spade.', 'calm open'),
  L('Three of us, then. You will sleep, and I shall keep watch. I never cared for sleeping.', 'resolve nod'),
];
const guha = [
  Gu('Rāma! I heard, and I did not believe it. This is Guha, your friend, chief of a few poor fishermen. All I have is yours. Stay here! Be our king!', 'joy open'),
  R('If I could stay anywhere, I should stay with you. But I must go where there are no kings. Will you take us over?', 'warm open'),
  Gu('My men say that the dust of your feet turned a stone into a woman. This boat is my whole living. I shall have to wash your feet before you step into it.', 'think open'),
  pick('Rāma',
    { text: 'Wash them, then, and be quick. We are late for the forest.', how: 'joy open' },
    { text: 'You only want an excuse, my friend.', how: 'joy open', then: [Gu('Yes.', 'tender namaste')] }),
];
const crossingTalk = [
  S('Look back once. Then we will not look back again.', 'sad open'),
  N('On the far bank he had the milk of the banyan brought to him, and wound up his hair in the hermits’ knot. Far off, in the city, his father asked if anyone could still see the dust of his chariot.'),
];
const sandalsTalk = [
  N('They built a hut on Citrakūṭa, among the bees and the waterfalls, and were happier than they had expected. Then one day the deer all ran one way, and there was the noise of an army.'),
  L('It is Bharata! He has a kingdom, and it is not enough for him. He has come to kill us!', 'angry point'),
  R('Look again. He is on foot, and he is dressed like you.', 'calm open'),
  Bh('Brother! I was away. I knew nothing. When they told me I would not have called her my mother, if I had not known that you would be angry. And Father is dead. He died the sixth night, with your name in his mouth.', 'sad plead'),
  N('Rāma fell as a tree falls that the axe has been at. It was some time before anyone could speak.'),
  Bh('Come home. It is your crown. Look, I have brought it, and the priests, and the water, and the whole city is standing in that valley.', 'plead open'),
  pick('Rāma',
    { text: 'He gave his word, and died to keep it. Shall I break it over his ashes?', how: 'sad open' },
    { text: 'I would do anything you asked, except make our father a liar.', how: 'tender open' }),
  Bh('Then take off your sandals.', 'resolve open'),
  Bh('They shall sit on the throne, and I will sit on the ground beside them, and do what they tell me. Fourteen years. If you are one day late I shall walk into a fire.', 'resolve namaste'),
  R('I will not be late.', 'tender heart'),
];

const riverSeat = { a: null, b: null };
const exileChapter = {
  id: 'exile', as: 'Rāma', music: 'sita', needs: ['rama', 'lakshmana', 'sita', 'king', 'mandodari', 'citizen', 'lady', 'vanara'],
  title: 'Fourteen Years',
  line: 'Between one lamp-lighting and the next he gave away a kingdom.',
  close: 'Bharata carried the sandals home on his head. And Rāma went south, into the great forest, where nobody could find him to bring him back.',
  clock: [5.2, 6000],
  clearing: (g) => { const s = g.P.ayodhyaSeats[0].at; return { x: s.x + 1.7, z: s.z + 6, r: 17 }; },
  start(g) {
    be(g, 'rama', 'Rāma'); g.bow.off = true;
    const A = g.P.ayodhya, H = V(A.x, A.y + 3.05, A.z);
    g.hallAt = (dx, dz) => V(H.x + dx, H.y, H.z + dz);
    g.m.place(G(g, A, 4, 58), Math.PI); g.cam.yaw = 0;
    g.brother = g.cast.add('lakshmana', { at: G(g, A, 6, 59), yaw: -1.9, name: 'Lakṣmaṇa' });
    g.father = g.cast.add('king', { at: g.hallAt(-0.6, -3.4), yaw: 0.6, name: 'Daśaratha', clip: 'cry' });
    g.queen = g.cast.add('mandodari', { at: g.hallAt(1.7, -4), yaw: -0.2, name: 'Kaikeyī' });
    g.wife = g.cast.add('sita', { at: G(g, A, -3, 52), yaw: 0.8, name: 'Sītā' });
    if (g.wife) g.wife.veiled = true;
  },
  update(g, s) {
    const m = g.m, A = g.P.ayodhya, lak = g.brother, sita = g.wife;
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('A messenger from the king', '');
        if (sita) sita.veiled = true;
        if (s.talked || s.t < 0.8) break;
        s.talked = true;
        g.talk(eve, { 'Lakṣmaṇa': lak }, () => s.go(1));
        break;
      case 1:
        if (s.enter()) g.goal('Go to your father', 'He is in the great hall.', g.hallAt(0, 0), 'The king');
        if (sita) sita.veiled = true;
        if (m.pos.distanceTo(g.hallAt(0, -2)) < 4.4 && m.mode === 'ground' && !s.talked) { s.talked = true; g.talk(boonsTalk, { 'Daśaratha': g.father, 'Kaikeyī': g.queen }, () => { g.checkpoint = 2; s.go(2); }); }
        break;
      case 2:
        if (s.enter()) { if (sita) sita.veiled = false; g.goal('Tell Sītā', 'She is waiting below the steps.', sita?.pos ?? A, 'Sītā'); lak?.place(G(g, A, -5.4, 53.4), 1.2); }
        if (!s.talked && sita && m.pos.distanceTo(sita.pos) < 4 && m.mode === 'ground') { s.talked = true; g.talk(sheComes, { 'Sītā': sita, 'Lakṣmaṇa': lak }, () => { g.checkpoint = 3; s.go(3); }); }
        break;
      case 3: {
        const gate = V(A.x, A.y, A.z + AYODHYA.r - 6);
        if (s.enter()) {
          g.goal('Walk out of the city', 'The people have come to their doors.', gate, 'The south gate');
          g.people = [];
          for (let i = 0; i < 12; i++) { const z = 72 + i * 9.5, x = (i % 2 ? 1 : -1) * (6.6 + (i % 3) * 0.7), n = g.cast.add(i % 3 === 1 ? 'lady' : 'citizen', { at: G(g, A, x, z), yaw: i % 2 ? -1.6 : 1.6 }); if (n) { n.watch = null; g.people.push(n); } }
        }
        along(g, sita, 1.8, 1.3); along(g, lak, 2.6, -1.4);
        // They fall in behind him, one after another.
        g.people?.forEach((n, i) => { const d = n.pos.distanceTo(m.pos); if (d < 9) n.called = true; if (n.called) along(g, n, 5 + (i % 4) * 1.6, ((i * 7) % 5 - 2) * 1.5); });
        if (!s.a && m.pos.z > A.z + 95) { s.a = true; g.say('Nobody shouted. They only came down from their doorsteps, and walked behind him.', '', 5); }
        if (!s.b && m.pos.z > A.z + 140) { s.b = true; g.say('An old man took hold of his hand, and told him that the forest would be the city now, and this the forest.', '', 5.5); }
        if (m.pos.distanceTo(gate) < 12) { g.checkpoint = 4; s.go(4); }
        break;
      }
      case 4: {
        // The river below the wall.
        if (s.enter()) {
          let z = A.z + AYODHYA.r + 26; const x = A.x + 6;
          while (g.m.waterAt(x, z) < g.m.groundAt(x, z, 60) + 0.7 && z < A.z + 420) z += 1;
          let z2 = z + 20; while (g.m.waterAt(x, z2) > g.m.groundAt(x, z2, 60) + 0.7 && z2 < z + 160) z2 += 1;
          riverSeat.a = V(x, g.m.waterAt(x, z), z + 1.5); riverSeat.b = V(x, g.m.waterAt(x, z), z2 - 2.5);
          g.boat = g.deeds.put('boat', riverSeat.a);
          g.guha = g.cast.add('citizen', { at: G(g, riverSeat.a, 2.4, -5.5), yaw: Math.PI, name: 'Guha', dye: '#4a6a3a' });
          g.goal('Go down to the river', 'A friend is waiting with a boat.', G(g, riverSeat.a, 0, -5), 'Guha');
        }
        along(g, sita, 1.8, 1.3); along(g, lak, 2.6, -1.4);
        g.people?.forEach((n, i) => { if (n.called && n.pos.z < A.z + AYODHYA.r) along(g, n, 6 + (i % 4) * 1.6, ((i * 7) % 5 - 2) * 1.5); });
        if (!s.talked && g.guha && m.pos.distanceTo(g.guha.pos) < 5 && m.mode === 'ground') { s.talked = true; g.talk(guha, { 'Guha': g.guha, 'Sītā': sita, 'Lakṣmaṇa': lak }, () => { g.checkpoint = 5; s.go(5); }); }
        break;
      }
      case 5: {
        // Over the water.
        const { a, b } = riverSeat, boat = g.boat;
        const seats = [[sita, 0, 0.1], [lak, 0, -1.5], [g.guha, 0, -2.3]];
        const ride = (k) => {
          const p = a.clone().lerp(b, k), t = s.t * 1.6; p.x += Math.sin(k * Math.PI) * 7; p.y += Math.sin(t) * 0.04 + 0.02; boat.position.copy(p); boat.rotation.set(Math.sin(t * 0.7) * 0.02, Math.cos(k * Math.PI) * 0.18, Math.sin(t * 0.9) * 0.03);
          const at = (dx, dz, y) => V(dx, y, dz).applyEuler(boat.rotation).add(p);
          m.pos.copy(at(0, 1.55, 0.2)); m.vel.set(0, 0, 0); m.heading = boat.rotation.y; m.setMode('ground'); m.locked = true;
          for (const [n, x, z] of seats) stow(n, at(x, z, n === g.guha ? -0.16 : -0.35), boat.rotation.y, n === g.guha ? 'idle' : null);
          if (Math.random() < 0.6) g.fx.spawn('splash', p.x + (Math.random() - 0.5) * 1.4, p.y + 0.05, p.z + 3, (Math.random() - 0.5) * 2, 0.7, 0.4, 0.6, 0.12, 0.5);
        };
        if (s.enter()) {
          g.goal('', ''); g.audio.play('splash', 0.5, 0.9);
          g.film.play([
            { t: 5, start: () => {}, each: (_, k) => ride(k * 0.42), say: ['Sītā', 'Look back once. Then we will not look back again.'], cam: (k) => ({ pos: boat.position.clone().add(V(mix(5.5, 3.6, k), mix(2.2, 1.4, k), mix(6, 4, k))), look: boat.position.clone().add(V(0, 1.0, 0)), fov: 44 }) },
            { t: 5.4, each: (_, k) => ride(0.42 + k * 0.3), cam: (k) => ({ pos: boat.position.clone().add(V(-0.95, 1.95, 3.6)), look: boat.position.clone().add(V(2, 4.6, -46)), fov: 50 }) },
            { t: 4.6, each: (_, k) => ride(0.72 + k * 0.28), cam: (k) => ({ pos: b.clone().add(V(-6, 2.4, 5)), look: boat.position.clone().add(V(0, 0.9, 0)), fov: 42 }) },
          ], () => { for (const [n] of seats) if (n) { n.behave = 'idle'; n.step = null; } s.over = true; }, { who: [sita, lak, g.guha] });
        }
        if (s.over && !s.talked) {
          s.talked = true; m.place(G(g, b, 0, 9), 0); sita?.place(G(g, b, 1.6, 10), 0.3); lak?.place(G(g, b, -1.8, 9.4), 0.4);
          g.talk([crossingTalk[1]], {}, () => { g.checkpoint = 6; s.go(6); });
        }
        break;
      }
      case 6: {
        const C = CHITRAKUTA;
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1 && !s.set) {
          s.set = true; g.clock = 9.4;
          for (const n of [...g.cast.list]) if (n !== lak && n !== sita) g.cast.remove(n);
          m.place(V(C.x + 0.5, C.y, C.z + 2.6), 0); g.cam.yaw = Math.PI; sita?.place(V(C.x - 2.2, C.y, C.z - 1.6), 0.5); lak?.place(V(C.x + 2.6, C.y, C.z + 1.8), 0.2);
          g.deeds.burn(V(C.x + 3.4, C.y + 0.32, C.z - 1.5), 0.8);
          g.bharat = g.cast.add('lakshmana', { at: V(C.x + 0.4, C.y, C.z + 15), yaw: Math.PI, name: 'Bharata', dye: '#8a7a5a' });
          for (const [x, z] of [[-3, 18], [3.6, 17.4], [6, 16]]) g.cast.add('citizen', { at: G(g, C, x, z), yaw: Math.PI });
          g.bharat?.walkTo(V(C.x + 0.4, C.y, C.z + 5), 2.4);
          g.wooden = g.deeds.put('sandals', V(C.x + 0.2, C.y - 0.14, C.z + 3.9), { s: 1.15, yaw: Math.PI }); g.wooden.visible = false;
        }
        if (s.t > 1.9 && !s.talked) { s.talked = true; m.locked = false; g.hud.fadeTo(false); g.talk(sandalsTalk, { 'Bharata': g.bharat, 'Lakṣmaṇa': lak, 'Sītā': sita }, () => s.go(7)); }
        break;
      }
      case 7: {
        const C = CHITRAKUTA, n = g.bharat, w = g.wooden;
        if (s.enter()) {
          if (!n || !w) { s.go(8); break; }
          n.place(V(C.x + 0.2, C.y, C.z + 4.9), Math.PI); m.place(V(C.x + 0.3, C.y, C.z + 2.6), 0);
          w.visible = true;
          const top = () => head(n).add(V(0, 0.16, 0.02));
          const bear = (k) => { const c = Math.cos(n.yaw), i = -Math.sin(n.yaw), p = w.position; n.char.hands = { L: V(p.x + c * 0.21, p.y + 0.1, p.z + i * 0.21), R: V(p.x - c * 0.21, p.y + 0.1, p.z - i * 0.21), w: k, up: 0.8, curl: 0.5 }; };
          g.film.play([
            { t: 2.6, start: () => { n.knees = 1; g.audio.play('bell', 0.4, 0.8); }, cam: (k) => ({ pos: w.position.clone().add(V(1.05 - 0.2 * k, 0.8, -1.9)), look: w.position.clone().add(V(0, 0.62, 0.6)), fov: 38, blur: 0.4 }) },
            { t: 3.4, start: () => { n.yaw = Math.PI; }, each: (_, k) => { n.knees = 1 - ease(clamp(k * 1.6 - 0.6, 0, 1)); w.position.lerpVectors(V(C.x + 0.2, C.y - 0.14, C.z + 3.9), top(), ease(clamp(k * 1.8, 0, 1))); bear(ease(clamp(k * 3, 0, 1))); }, cam: (k) => ({ pos: V(C.x + 2.6, C.y + mix(0.9, 1.7, ease(k)), C.z + 2.6), look: V(C.x + 0.2, C.y + mix(0.9, 1.65, ease(k)), C.z + 4.7), fov: 40 }) },
            { t: 5, start: () => { n.yaw = 0; n.walkTo(V(C.x + 0.4, C.y, C.z + 16), 1.5); }, each: () => { w.position.copy(top()); bear(1); }, cam: (k) => ({ pos: V(C.x + 1.2, C.y + 1.9, C.z + 0.4 - k), look: V(C.x + 0.4, C.y + 1.5, C.z + 14), fov: 44 }) },
          ], () => s.go(8), { who: [n] });
        }
        break;
      }
      case 8: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) { if (n > 2) return false; g.m.locked = false; g.m.place(g.hallAt(0, 3), 0); return 2; },
  end(g) { g.bow.off = false; g.m.locked = false; },
};

// ------------------------------------------------------------ Pañcavaṭī
const Ja = say('Jaṭāyu'), Su = say('Śūrpaṇakhā');
const nest = [
  N('For ten years they went from hermitage to hermitage. In the last year they came to a place by a river where five banyans stood in a ring, and Sītā said: here.'),
  Ja('Do not shoot. I am old, and mostly feathers. I flew beside your father once, when we were both young and thought well of ourselves. My name is Jaṭāyu.', 'calm open'),
  R('My father’s friend is my father. Will you live beside us?', 'joy namaste'),
  Ja('I was hoping that you would ask. When you two are out, I shall keep an eye on her. It is still a good eye.', 'warm open'),
];
const visitor = [
  N('One winter morning a stranger came walking between the trees. She was very beautiful. It was a beauty that seemed to have been thought of only that minute.'),
  Su('What is a man with such shoulders doing in the woods? I am Śūrpaṇakhā. My brother is Rāvaṇa, king of Laṅkā; you will have heard of him. I have looked everywhere for a husband, and I have decided on you.', 'joy sweep'),
  pick('Rāma',
    { text: 'You do me an honour. But I have a wife, and I am very fond of her.', how: 'warm open' },
    { text: 'My brother there has left his wife at home. Look how lonely he is.', how: 'joy point', then: [L('I? I am only their servant. You would be a servant’s wife, and carry water. Ask him again.', 'joy shake'), N('She looked from one to the other. She was not used to jokes.')] }),
  Su('It is because of her. That thin pale thing. Very well. I shall eat her, and then you will have no wife at all.', 'angry point'),
];
const khara = [
  R('Lakṣmaṇa, take Sītā to the cave behind the hill, and stand in front of it.', 'resolve point'),
  L('There are fourteen thousand of them.', 'fear open'),
  R('Yes. It will take me most of the morning. Go.', 'calm nod'),
];
const HOSTS = [
  { title: 'Khara’s fourteen', men: 7, most: 4, at: 3, hp: 3, skill: 0.1, name: 'Triśiras', scale: 1.6, captain: 11, haste: 1, line: 'Triśiras came first, because he had three heads and each of them wanted to be there.' },
  { title: 'Dūṣaṇa’s host', men: 10, most: 7, at: 4, hp: 3, skill: 0.2, name: 'Dūṣaṇa', scale: 1.8, captain: 15, haste: 0.9, line: 'Then Dūṣaṇa, with an iron club bound in gold, and his whole host behind him.' },
  { title: 'The last of them', men: 8, most: 6, at: 4, hp: 4, skill: 0.2, name: 'Khara', scale: 2.0, captain: 22, haste: 0.8, line: 'Last of all came Khara, Rāvaṇa’s brother, alone in his chariot, and very angry.' },
];
const morningAfter = [
  N('When the sun was overhead there was nobody left to fight. One of them had hidden in a tree, and now he was running south as fast as he could, to tell Rāvaṇa.'),
  S('You are bleeding. Sit down. No, here.', 'fear open'),
  pick('Rāma',
    { text: 'It is nothing. Were you frightened?', how: 'tender open', then: [S('Yes. Not that you would lose. I never know what I am frightened of, until you come back.', 'tender heart')] },
    { text: 'I counted. There were not quite fourteen thousand.', how: 'joy open', then: [L('Thirteen thousand nine hundred and ninety-nine. I was watching from the hill.', 'joy open')] }),
];

const panchavatiChapter = {
  id: 'panchavati', as: 'Rāma', music: 'dawn', needs: ['rama', 'lakshmana', 'sita', 'lady', 'rakshasi', 'guard'],
  title: 'The Five Banyans',
  line: 'By the river, in a ring of five great trees, they built the house they liked best.',
  close: 'A woman without a nose was already on her way across the sea, to talk to her brother about Sītā.',
  clock: [8.2, 5400],
  start(g) {
    be(g, 'rama', 'Rāma');
    const P = PANCHAVATI;
    g.m.place(V(P.x + 1.6, P.y, P.z + 7), 0); g.cam.yaw = Math.PI;
    g.brother = g.cast.add('lakshmana', { at: V(P.x + 5, P.y, P.z + 2), yaw: 0.4, name: 'Lakṣmaṇa' });
    g.wife = g.cast.add('sita', { at: V(P.x - 1.6, P.y, P.z - 0.4), yaw: 0.3, name: 'Sītā' });
    g.bird = new Beast(g, 'vulture', { at: V(P.x - 1.4, P.y + 1.18, P.z + 12.5), yaw: Math.PI, scale: 2.9 });
    g.bird.fold = 1; g.bird.pitch = -0.72; g.bird.life[3] = 1; g.bird.neck = 0.5;
    g.perch = perched(g, g.bird, 'Jaṭāyu');
    g.deeds.burn(V(P.x + 4.2, P.y + 0.32, P.z - 2), 0.8);
  },
  update(g, s) {
    const m = g.m, P = PANCHAVATI, lak = g.brother, sita = g.wife;
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Greet the great bird', 'He has been watching you from the edge of the trees.', g.bird.pos, 'Vulture');
        if (!s.talked && m.pos.distanceTo(g.bird.pos) < 6 && s.t > 0.8) { s.talked = true; g.talk(nest, { 'Jaṭāyu': g.perch }, () => { g.checkpoint = 1; s.go(1); }); }
        break;
      case 1:
        if (s.enter()) { flyOff(g, g.bird); g.visitor = g.cast.add('lady', { at: G(g, P, 14, 26), yaw: Math.PI, name: 'Śūrpaṇakhā', dye: '#a01848' }); g.goal('Someone is coming through the trees', ''); }
        if (s.t > 1.6 && !s.walk) { s.walk = true; g.visitor?.walkTo(G(g, m.pos, 1, 2.6), 2.2); }
        if (s.t > 2.2 && !s.talked && g.visitor && (g.visitor.pos.distanceTo(m.pos) < 4.2 || s.t > 14)) { s.talked = true; g.talk(visitor, { 'Śūrpaṇakhā': g.visitor, 'Lakṣmaṇa': lak, 'Sītā': sita }, () => s.go(2)); }
        break;
      case 2:
        if (s.enter()) {
          // Out of one shape into the other, and at Sītā.
          const v = g.visitor, at = v?.pos.clone() ?? G(g, m.pos, 1, 3), sp = sita?.pos.clone() ?? V(P.x, P.y, P.z);
          const to = sp.clone().sub(at).setY(0).normalize(), side = V(to.z, 0, -to.x), sun = U.uSunDir.value; if (side.x * sun.x + side.z * sun.z < 0) side.negate();
          let d = null;
          const turn = () => { if (d) return; if (v) g.cast.remove(v); d = g.cast.add('rakshasi', { at, yaw: Math.atan2(sp.x - at.x, sp.z - at.z), scale: 1.7, name: 'Śūrpaṇakhā', peace: true }); g.fury = d; for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28; g.fx.spawn('smoke', at.x, at.y + Math.random() * 3, at.z, Math.cos(a) * 3, 1, Math.sin(a) * 3, 1.4, 0.9, 1); } g.audio.play('roar', 1, 1.1); g.cam.shake = 0.8; };
          const near = sp.clone().lerp(at, 0.24); near.y = P.y;
          lak?.place(sp.clone().add(V(2.4, 0, 1.6)), 1);
          g.film.play([
            // The smile first; then what was under it, growing out of the smoke, seen from below and from the side the light is on.
            { t: 1.3, start: () => { if (v) { v.behave = 'idle'; v.yaw = Math.atan2(to.x, to.z); v.char.act.flash = 'joy'; } }, cam: (k) => { const h = v ? head(v) : at.clone().setY(at.y + 1.6); return { pos: h.clone().addScaledVector(to, 1.5 - 0.35 * k).addScaledVector(side, 0.5), look: h, fov: 34 }; } },
            { t: 2.6, start: turn, each: (_, k) => { if (!d) return; d.char.act.flash = 'roar'; d.root.scale.setScalar(1.7 * mix(0.56, 1, ease(clamp(k * 1.7, 0, 1)))); if (k < 0.55) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; g.fx.spawn('smoke', at.x + Math.cos(a) * 0.8, at.y + Math.random() * 2.4, at.z + Math.sin(a) * 0.8, Math.cos(a) * 1.4, 1.2, Math.sin(a) * 1.4, 1.1, 0.7, 1); } }, cam: (k) => ({ pos: at.clone().addScaledVector(to, 3.9 - 0.5 * k).addScaledVector(side, 1.5).add(V(0, 0.75, 0)), look: at.clone().add(V(0, mix(1.5, 2.45, ease(clamp(k * 1.7, 0, 1))), 0)), fov: 50 }) },
            { t: 1.5, start: () => { d?.walkTo(near, 8); if (sita) sita.char.act.flash = 'fear'; }, cam: (k) => ({ pos: sp.clone().add(V(-2.2, 1.7, -2.6)), look: at.clone().lerp(near, k).add(V(0, 1.8, 0)), fov: 52 }) },
            { t: 1.9, start: () => { g.flash = 0.9; g.audio.play('clang', 1, 1.3); g.audio.play('cry', 1, 1.5); g.cam.shake = 0.9; if (d) { d.behave = 'idle'; d.char.pain.hit('head', 'Left', V(at.x - sp.x, 0, at.z - sp.z).normalize(), 1.4); } }, say: ['Lakṣmaṇa', 'Now nobody will marry you by mistake.'], cam: (k) => ({ pos: (lak?.pos ?? sp).clone().add(V(1.6, 1.5, 2.2)), look: (lak ? head(lak) : sp).clone(), fov: 44 }) },
            { t: 2.2, start: () => { d?.walkTo(G(g, P, 30, 44), 10); }, say: ['Śūrpaṇakhā', 'Khara! Brother! Come and see what they have done to me!'], cam: (k) => ({ pos: V(P.x + 3, P.y + 1.8, P.z + 4), look: d?.pos.clone().add(V(0, 2, 0)) ?? at, fov: 46 }), end: () => { if (d) g.cast.remove(d); } },
          ], () => { g.checkpoint = 3; s.go(3); }, { who: [lak, sita].filter(Boolean) });
        }
        break;
      case 3:
        if (s.enter()) { offPerch(g); g.goal('An army is coming', ''); g.audio.music('havoc'); g.audio.play('conch', 0.9, 0.6); m.place(V(P.x + 1, P.y, P.z + 5), 0); }
        if (s.t > 1 && !s.talked) { s.talked = true; g.talk(khara, { 'Lakṣmaṇa': lak, 'Sītā': sita }, () => { lak?.walkTo(G(g, P, -16, -26), 5); sita?.walkTo(G(g, P, -17.5, -25), 5); s.go(4); }); }
        break;
      case 4: {
        if (s.enter()) {
          offPerch(g);
          g.goal('Alone against Khara’s army', ''); g.hud.setStrip(BOW);
          g.combat.felled = 0;
          s.waves = new Waves(g, HOSTS, () => { const a = (Math.random() - 0.5) * 1.9, r = 34 + Math.random() * 8; return G(g, P, Math.sin(a) * r, Math.cos(a) * r); }, g.waveFrom);
        }
        if (s.t > 5 && lak?.behave !== 'walkTo') for (const n of [lak, sita]) if (n) n.veiled = true;
        const r = s.waves.update(g.dt);
        if (r === 'next') { g.waveFrom = s.waves.wave; g.checkpoint = 4; g.combat.health = g.combat.max; g.hud.setStrip(['', 'The arrows left his bow like the rays of the sun; nobody saw him take one out, or lay it on the string. Checkpoint.', 'The gods had come out to watch, and had stopped talking. Checkpoint.'][s.waves.wave] ?? ''); }
        if (r === 'done') s.go(5);
        break;
      }
      case 5:
        if (s.enter()) { g.goal('', ''); g.audio.music('sita'); }
        if (s.t > 2.6 && !s.talked) { s.talked = true; for (const n of [lak, sita]) if (n) n.veiled = false; sita?.place(G(g, m.pos, 0.6, 1.7), Math.PI); lak?.place(G(g, m.pos, 2.4, 2), -2.4); g.talk(morningAfter, { 'Sītā': sita, 'Lakṣmaṇa': lak }, () => s.go(6)); }
        break;
      case 6: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    const P = PANCHAVATI;
    for (const q of [...g.cast.list]) if (q !== g.brother && q !== g.wife && q !== g.perch) g.cast.remove(q);
    g.deeds.tasks.length = 0;
    g.m.place(V(P.x + 1.6, P.y, P.z + 7), 0);
    return n === 1 ? 1 : n >= 3 ? (n === 3 ? 3 : 4) : n;
  },
  end(g) { g.combat.boss = null; },
};

const MUTE = new Proxy({}, { get: (_, k) => (k === 'speaking' || typeof k === 'symbol' ? undefined : () => {}), set: () => true });
/** One who can be spoken with, though he has no human form: his place in a conversation. */
/** The most level place within r of p that is well out of the water. */
function level(p, r) {
  let best = p, bs = 1e9;
  for (let i = 0; i < 40; i++) {
    const d = r * Math.sqrt(i / 40), a = i * 2.4, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = heightAt(x, z);
    if (h < 2) continue;
    let worst = 0;
    for (let k = 0; k < 6; k++) worst = Math.max(worst, Math.abs(heightAt(x + Math.cos(k * 1.047) * 2.6, z + Math.sin(k * 1.047) * 2.6) - h));
    if (worst < bs) { bs = worst; best = V(x, h, z); }
  }
  return best;
}

export function perched(g, beast, name) {
  const h = new THREE.Vector3(), at = () => beast.at(0.36, 0, 0.2);
  const M = new THREE.Matrix4();
  return { name, pos: beast.pos, scale: 1.6, yaw: beast.yaw, beast, get turnTo() { return undefined; }, set turnTo(v) {}, behave: 'idle', clip: null, char: { bones: { Head: { getWorldPosition: (o) => (o ?? h).copy(at()), get matrixWorld() { return M.makeTranslation(at()); } } }, act: MUTE, pose: {}, talkTo() {}, turn() {} } };
}

/** Up, and away over the trees. */
export function flyOff(g, b, to = V(0.5, 0, -1), done = null) {
  const o = b.pos.clone(), d = to.clone().setY(0).normalize(); let t = 0;
  b.fold = 0; b.beat = 1; b.pace = 0.38;
  g.deeds.tasks.push((dt) => {
    t += dt; const u = Math.max(0, t - 0.5);
    b.pos.set(o.x + d.x * u * u * 3.4, o.y + u * 3 + u * u * 1.2, o.z + d.z * u * u * 3.4);
    b.yaw += angleDelta(b.yaw, Math.atan2(d.x, d.z)) * Math.min(1, dt * 2); b.pitch += (-0.25 - b.pitch) * Math.min(1, dt * 2);
    if (t > 7) { b.herd.mesh.visible = false; b.gone(); done?.(); return true; }
    return false;
  });
}

// ------------------------------------------------------------ the golden deer
const goldTalk = [
  N('It came out of the trees as if somebody had lit a lamp there. Its coat was gold, with silver spots; its horns were sapphire. It ate a little grass and looked at them over its shoulder.'),
  S('Oh, look at it! Rāma, catch it for me. It could live with us, and when we go home we would take it back, and my sisters would never believe it.', 'joy point'),
  L('There are no such deer. I have seen that light before. That is Mārīca, or something like him. Leave it alone.', 'stern shake'),
  pick('Rāma',
    { text: 'She has asked me for nothing in thirteen years. Stay with her, and do not leave her for any reason.', how: 'tender open' },
    { text: 'If it is Mārīca, then he has come to be shot. Stay with her, whatever happens.', how: 'resolve point' }),
  L('Whatever happens. Yes.', 'resolve nod'),
];
const falseCry = [
  N('The arrow went in under the shoulder, and it was not a deer any more. It was a Rākṣasa, dying; and with the last of his breath he used a voice that was not his own.'),
  R('(the false voice) Sītā! Lakṣmaṇa! Help me!', 'fear plead'),
  R('That was my voice. She will have heard it.', 'fear open'),
];
const lineTalk = [
  S('That was he! Go, go to him!', 'fear point'),
  L('Nothing in the three worlds can hurt him. He told me to stay.', 'plead open'),
  S('You stand there? You want him to die! Go, or I will walk into the river!', 'angry point'),
  N('He had never in his life been spoken to like that. He bowed to her, and drew a line in the dust before the door with the end of his bow.'),
  L('Do not step over this. May the gods of the forest look after you. I do not think that I shall ever forgive myself.', 'sad namaste'),
];
const beggar = [
  N('He had not been gone as long as it takes to boil rice, when a holy man came up the path with a staff and a bowl. The birds stopped. Even the river went more quietly.'),
  say('Beggar')('Peace on this house. Who leaves a queen alone in the woods? I am hungry, lady. But I may not come in, and I see that you may not come out.', 'warm open'),
  S('Nobody goes hungry from Rāma’s door. Sit down, holy one. I will bring it to you.', 'tender open'),
  N('And she stepped over the line.'),
  RV('Now look at me. I am Rāvaṇa. I have a city of gold in the sea, and the gods sweep my floors. Forget the man in the bark shirt. Be my queen.', 'proud sweep'),
  S('You are a jackal, and you have come for the lion’s wife. Do you know what you are touching? You have picked up a fire in the corner of your cloak.', 'angry open'),
];
const homeAgain = [
  R('Why are you here? Why did you leave her?', 'fear open'),
  L('She heard you call. She said things to me. I did not know what to do. Rāma, I did not know what to do.', 'sad plead'),
  R('Run.', 'fear'),
];
const oldBird = [
  R('Jaṭāyu! Who has done this?', 'sad open'),
  Ja('Is it you? Good. I have been keeping hold of my life, until you came. It was Rāvaṇa. I broke his bow, and I broke his chariot. But I am old, and he is not. He cut off my wings.', 'sad'),
  Ja('He went south, with her in his arms. She was calling to you, and to the trees. You will get her back. I saw it, just now, quite clearly...', 'sad'),
  pick('Rāma',
    { text: 'Do not talk. Lie still. I will not leave you.', how: 'tender open' },
    { text: 'You kept your promise, old friend. You kept an eye on her.', how: 'tender heart' }),
  N('But he had gone. Rāma had not been able to light his own father’s fire. He gathered the wood himself, and gave the old vulture the fire of a king.'),
  R('She is alive. We go south.', 'resolve nod'),
  N('In the southern woods they freed a headless giant from a curse, and he told them where to go. An old woman called Śabarī had been waiting by lake Pampā all her life for a guest. She had tasted every berry, to be sure it was sweet; and he ate them all, and said that he had never had such a dinner.'),
];

const deerChapter = {
  id: 'deer', as: 'Rāma', music: 'sita', needs: ['rama', 'lakshmana', 'sita', 'sage', 'ravana', 'guard'],
  title: 'The Golden Deer',
  line: 'It shone between the trees like a lamp that somebody was carrying away.',
  close: 'They walked south through the forest, asking the trees. And on a hill above lake Pampā somebody saw two strangers coming, and was afraid.',
  clock: [9, 5400],
  start(g) {
    be(g, 'rama', 'Rāma');
    const P = PANCHAVATI;
    g.m.place(V(P.x + 1, P.y, P.z + 4), 0); g.cam.yaw = Math.PI;
    g.brother = g.cast.add('lakshmana', { at: V(P.x + 3.4, P.y, P.z + 2.2), yaw: 0.3, name: 'Lakṣmaṇa' });
    g.wife = g.cast.add('sita', { at: V(P.x - 1.2, P.y, P.z + 2), yaw: 0.3, name: 'Sītā' });
    g.deer = new Beast(g, 'deer', { at: G(g, P, 9, 17), yaw: 1.9, scale: 1.25, tint: new THREE.Color(3.4, 2.3, 0.75), metal: 0.8, rough: 0.26, glow: '#8a5208', glowing: 0.75 });
    g.deeds.burn(V(P.x + 4.2, P.y + 0.32, P.z - 2), 0.8);
    g.spoor = [[26, 34], [52, 62], [26, 92], [-10, 110], [-44, 92], [-70, 118], [-104, 96]].map(([x, z]) => G(g, P, x, z)).filter((p) => p.y > 1);
  },
  update(g, s) {
    const m = g.m, P = PANCHAVATI, lak = g.brother, sita = g.wife, d = g.deer, dt = g.dt;
    if (d && !d.dead && s.i < 4) {
      d.beatT = (d.beatT ?? 0) + dt; if (Math.random() < dt * 22) { const q = d.pos; g.fx.spawn('spark', q.x + (Math.random() - 0.5), q.y + 0.5 + Math.random() * 0.8, q.z + (Math.random() - 0.5), 0, 0.3, 0, 1.2, 0.12); }
    }
    switch (s.i) {
      case 0:
        if (s.enter()) { g.goal('Something is shining by the trees', ''); d.neck = 1.95; d.head = -0.35; }
        d.look = Math.sin(s.t * 0.6) * 0.6;
        if (s.talked || s.t < 1.6) break;
        s.talked = true;
        g.talk(goldTalk, { 'Sītā': sita, 'Lakṣmaṇa': lak }, () => s.go(1));
        break;
      case 1: {
        // It lets him come just so near, and no nearer.
        if (s.enter()) { s.at = 0; s.shy = 0; d.neck = 0; d.head = 0; g.goal('Follow the golden deer', 'Hold <kbd>C</kbd> to walk softly, or <kbd>Shift</kbd> to run it down.', d.pos, 'Deer'); g.bow.off = true; }
        g.target = d.pos; g.targetLabel = 'Deer';
        const near = m.pos.distanceTo(d.pos), to = g.spoor[s.at], last = s.at >= g.spoor.length;
        if (!last && (s.run || near < (m.speed < 3.2 ? 11 : 19))) {
          if (!s.run) { s.run = true; g.audio.play('bell', 0.35, 2.4); g.hud.setStrip(['It was off, like a spark out of a fire.', 'It stopped, and waited for him. He thought afterwards that it had waited.', 'Now it was behind that tree; now it was not there at all.', 'It looked back at him with eyes that were not a deer’s.', 'He could no longer hear the river.', 'So Lakṣmaṇa was right.', ''][Math.min(s.at, 6)]); }
          if (d.walk(to, 12.5, dt, 1)) { s.run = false; s.at++; }
        } else { d.look = clamp(angleDelta(d.yaw, Math.atan2(m.pos.x - d.pos.x, m.pos.z - d.pos.z)), -1.1, 1.1); d.neck = near > 26 ? 1.6 : 0; }
        if (s.at >= g.spoor.length - 1 && !s.run) { g.checkpoint = 2; g.deerAt = d.pos.clone(); s.go(2); }
        break;
      }
      case 2:
        if (s.enter()) {
          g.bow.off = false; g.goal('This is no deer. Shoot it', 'Hold <kbd>F</kbd> to draw, and let go when the ring closes on it.', d.pos, 'Mārīca'); s.t0 = 0; g.audio.music('havoc');
          const k = { p: d.pos.clone().add(V(0, 1, 0)), r: 0.6, gone: false, hit: (dir, p) => { k.gone = true; s.hit = { dir: dir.clone(), p: p.clone() }; } }; g.bow.marks = [k]; s.k = k; s.a = 0;
        }
        g.target = d?.pos ?? null;
        if (!s.hit) {
          // Round him in leaps, from tree to tree.
          s.a += dt; const c = (g.deerAt ??= d.pos.clone()), a = s.a * 0.55, q = G(g, c, Math.cos(a) * 13, Math.sin(a * 1.6) * 11);
          d.walk(q, Math.sin(s.a * 1.3) > -0.2 ? 9 : 2.2, dt, 0.4);
          s.k.p.copy(d.pos).y += 0.95;
        } else if (!s.fell) {
          s.fell = s.t; const at = d.pos.clone(); d.dead = true; d.gone(); g.deer = null; g.bow.marks.length = 0;
          g.flash = 0.4; g.audio.play('cry', 1, 0.7); g.fx.burst('spark', at.clone().add(V(0, 0.8, 0)), 90, 9, 1.2, 0.2, 1);
          const n = (g.liar = g.cast.add('guard', { at, yaw: Math.atan2(m.pos.x - at.x, m.pos.z - at.z), scale: 1.3, name: 'Mārīca', hp: 0 }));
          if (n) { n.lies = 1e9; n.fling(s.hit.dir.clone().multiplyScalar(3).setY(1.6), at.clone().add(V(0, 1.2, 0))); }
        }
        if (s.fell && s.t > s.fell + 2.4 && !s.talked) { s.talked = true; g.talk(falseCry, {}, () => { g.checkpoint = 3; s.go(3); }, { overheard: true }); }
        break;
      case 3:
        // Meanwhile, at the hut.
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 0.9 && !s.set) {
          s.set = true; g.audio.music('sita');
          m.place(G(g, P, -10, 34), 0); g.hero.char.root.visible = false; g.absent = true;
          sita?.place(V(P.x - 0.4, P.y, P.z - 3.4), 0.4); lak?.place(V(P.x + 1.6, P.y, P.z - 1.2), Math.PI + 0.6);
        }
        if (s.t > 1.7 && !s.talked) { s.talked = true; g.hud.fadeTo(false); g.talk(lineTalk, { 'Sītā': sita, 'Lakṣmaṇa': lak }, () => {
          lak?.walkTo(G(g, P, 14, 30), 6);
          g.monk = g.cast.add('sage', { at: G(g, P, 4, 19), yaw: Math.PI, name: 'Beggar', dye: '#b0451c' });
          // The line he drew.
          const pts = []; for (let i = 0; i <= 30; i++) { const a = Math.PI * (i / 30); pts.push(V(P.x + Math.cos(a) * 3.8, P.y + 0.05, P.z - 6.4 + Math.sin(a) * 4.6)); }
          g.line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.045, 5), new THREE.MeshStandardMaterial({ color: '#fff2d0', emissive: '#ff9a30', emissiveIntensity: 1.4 })); g.deeds.group.add(g.line);
          g.monk?.walkTo(V(P.x + 0.4, P.y, P.z + 0.2), 1.9);
          g.film.play([
            { t: 3.6, say: ['', 'He had hardly gone in among the trees when somebody came out of them.'], cam: (k) => ({ pos: V(P.x + 2.6 - k * 0.5, P.y + 0.55, P.z - 3.2), look: V(P.x + 1.6, P.y + 0.9, P.z + 6), fov: 46 }) },
            { t: 3.9, cam: (k) => { const n = g.monk, h = n ? head(n) : V(P.x, P.y + 1.6, P.z + 6); return { pos: h.clone().add(V(-0.9, 0.05, -2.3)), look: h, fov: 36, blur: 0.6 }; } },
          ], () => { s.came = true; }, { who: [g.monk, sita, lak].filter(Boolean) });
        }, { overheard: true }); }
        if (s.came && !s.beg) { s.beg = true; if (lak) lak.veiled = true; g.monk?.place(V(P.x + 0.4, P.y, P.z + 0.3), Math.PI); g.talk(beggar.slice(0, 4), { 'Beggar': g.monk, 'Sītā': sita }, () => {
          const at = g.monk?.pos.clone() ?? V(P.x, P.y, P.z); if (g.monk) g.cast.remove(g.monk);
          sita?.place(V(P.x + 0.1, P.y, P.z - 1.4), 0.15);
          g.thief = g.cast.add('ravana', { at, yaw: Math.PI, scale: 1.12, name: 'Rāvaṇa' });
          for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28; g.fx.spawn('smoke', at.x, at.y + Math.random() * 2.6, at.z, Math.cos(a) * 3, 1, Math.sin(a) * 3, 1.5, 0.9, 1); }
          g.audio.play('roar', 1, 0.6); g.audio.music('havoc'); g.cam.shake = 0.7;
          g.talk(beggar.slice(4), { 'Rāvaṇa': g.thief, 'Sītā': sita }, () => s.go(4), { overheard: true });
        }, { overheard: true }); }
        break;
      case 4:
        if (s.enter()) theft(g, () => { s.done = true; });
        if (s.done) { g.checkpoint = 5; s.go(5); }
        break;
      case 5:
        if (s.enter()) {
          g.absent = false; g.hero.char.root.visible = true; m.locked = false; g.audio.music('sita');
          for (const n of [g.thief, sita, g.monk]) if (n && g.cast.list.includes(n)) g.cast.remove(n);
          const q = g.spoor[g.spoor.length - 2]; m.place(q, 0); if (lak) lak.veiled = false; lak?.place(G(g, q, 6, -10), 0); g.bow.off = true;
          lak?.walkTo(G(g, q, 1, -2.4), 5);
          g.goal('Run home', '', lak?.pos ?? P, 'Lakṣmaṇa');
        }
        if (s.t > 1.8 && !s.talked) { s.talked = true; g.talk(homeAgain, { 'Lakṣmaṇa': lak }, () => { g.goal('Run home', 'Hold <kbd>Shift</kbd>.', V(P.x, P.y, P.z), 'The hut'); s.free = true; }); }
        if (s.free) {
          along(g, lak, 2.6, -1.4);
          const D2 = Math.hypot(m.pos.x - P.x, m.pos.z - P.z);
          if (D2 < 9 && !s.a) { s.a = true; g.say('Sītā? ... Sītā!', 'Rāma', 4); g.goal('Look for her', 'By the river. Under the trees.', G(g, P, -22, 12), 'Flowers'); }
          if (s.a && !s.b && m.pos.distanceTo(G(g, P, -22, 12)) < 7) { s.b = true; g.say('Banyan, you are tall; you must have seen her. Deer, why are you all looking to the south?', 'Rāma', 6); g.goal('Follow the broken branches', 'There are great feathers on the ground, and drops of blood.', G(g, P, -34, 34), 'Feathers'); }
          if (s.b && m.pos.distanceTo(G(g, P, -34, 34)) < 9) { g.checkpoint = 6; s.go(6); }
        }
        break;
      case 6:
        if (s.enter()) {
          const at = level(G(g, P, -34, 34), 8); g.bow.off = true;
          if (!g.bird || g.bird.lost) { g.bird = new Beast(g, 'vulture', { at: at.clone().add(V(0, 0.5, 0)), yaw: 0.6, scale: 2.9 }); }
          const b = g.bird; b.pos.copy(at).y += 0.62; b.last.copy(b.pos); b.pitch = 0.05; b.roll = 0.14; b.beat = 0; b.fold = 0.32; b.life[3] = 0.32; b.neck = 0.55; b.pace = 0.6; b.herd.mesh.visible = true;
          const pt = perched(g, b, 'Jaṭāyu'); m.place(at.clone().add(V(Math.sin(0.6) * 2.6, 0, Math.cos(0.6) * 2.6)), 0.6 + Math.PI); lak?.place(at.clone().add(V(3, 0, 0.4)), -1.4);
          g.goal('', ''); s.p = pt;
        }
        if (s.t > 0.8 && !s.talked) { s.talked = true; g.talk(oldBird, { 'Jaṭāyu': s.p, 'Lakṣmaṇa': lak }, () => s.go(7)); }
        break;
      case 7: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    g.m.locked = false; g.hero.char.root.visible = true; g.absent = false;
    if (n === 2 && g.deer) { g.m.place(G(g, g.deerAt, 8, -8), 0); return 2; }
    return false;
  },
  end(g) { g.bow.off = false; g.absent = false; g.m.locked = false; if (g.hero?.char) g.hero.char.root.visible = true; },
};

/** Begun again from here, the old vulture has long since flown: he is not to stand before the bow. */
function offPerch(g) { if (g.bird?.fold === 1) { g.bird.gone(); g.perch = null; g.bird.fold = 0; } }

/** Rāvaṇa takes her up into the sky, and the old vulture comes between. */
function theft(g, done) {
  const P = PANCHAVATI, r = g.thief, s = g.wife;
  if (!r || !s) { done(); return; }
  const car = g.deeds.put('chariot', V(P.x + 7, P.y, P.z + 8), { s: 1.2, yaw: 2.4 });
  const b = (g.bird = new Beast(g, 'vulture', { at: V(P.x - 60, P.y + 70, P.z + 60), scale: 3.2 })); b.beat = 1; b.pace = 0.42; b.lost = false;
  const team = [-1, 1].map(() => new Beast(g, 'horse', { tint: '#4b4038', scale: 1.12 })); // the asses that draw it
  const c0 = V(P.x + 7, P.y, P.z + 8), up = V(P.x - 10, P.y + 34, P.z + 34), O = V(0, 0, 0);
  const aboard = (yaw) => {
    const at = (x, y, z) => V(x, y, z).multiplyScalar(1.2).applyAxisAngle(V(0, 1, 0), yaw).add(car.position);
    stow(r, at(0.28, 0.93, -0.3), yaw); stow(s, at(-0.34, 0.93, 0.15), yaw + Math.PI + 0.5); car.rotation.y = yaw;
    for (const [i, h] of team.entries()) { h.pos.copy(at((i ? 1 : -1) * 0.52, -0.06 + 0.05 * Math.sin(performance.now() / 110 + i * 2), 2.65)); h.yaw = yaw; h.pitch = 0.04 * Math.sin(performance.now() / 110 + i * 2); h.speed = 9; }
  };
  const wind = (p, n = 3) => { for (let i = 0; i < n; i++) g.fx.spawn('dust', p.x + (Math.random() - 0.5) * 4, p.y + (Math.random() - 0.5) * 2, p.z + (Math.random() - 0.5) * 4, 0, -1, 0, 1, 1, 1); };
  const feathers = (p, n = 24) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 5; g.fx.spawn('smoke', p.x, p.y, p.z, Math.cos(a) * v, Math.random() * 3, Math.sin(a) * v, 2, 0.25, 1.4); } };
  s.char.act.flash = 'fear';
  g.film.play([
    { // The chariot goes up through the trees.
      t: 3.4, start: () => { g.audio.play('cry', 0.9, 1.7); g.audio.play('conch', 0.6, 0.6); }, say: ['Sītā', 'Rāma! Lakṣmaṇa! Trees, river, tell him! Tell him it was Rāvaṇa!'],
      each: (_, k) => { const go = ease(clamp((k - 0.3) / 0.7, 0, 1)); car.position.set(mix(c0.x, up.x, go), mix(c0.y, up.y, ease(Math.min(1, k * 1.35))), mix(c0.z, up.z, go)); aboard(mix(2.4, 0.2, k)); s.char.act.flash = 'fear'; wind(car.position); },
      cam: (k) => ({ pos: k < 0.3 ? V(P.x - 1.5, P.y + 1.5, P.z + 1.5) : car.position.clone().add(V(6.5 - k * 2, 0.6 - k * 1.8, -8)), look: car.position.clone().add(V(0, 1.7, 0)), fov: 50, solid: false }),
    },
    { // Out of the sun.
      t: 2.8, start: () => { g.audio.play('roar', 0.8, 1.8); }, say: ['Jaṭāyu', 'Put her down, king of thieves! I am sixty thousand years old, and I have never let anyone by yet!'],
      each: (_, k) => { car.position.copy(up).add(V(0, 3 * k, 6 * k)); aboard(0.2); const f = V(up.x - 34, up.y + 26, up.z + 50), t = car.position.clone().add(V(-2, 5, 5)); b.pos.lerpVectors(f, t, k * k); b.yaw = Math.atan2(t.x - f.x, t.z - f.z); b.pitch = 0.45; },
      cam: (k) => ({ pos: car.position.clone().add(V(5, 3.4, -7)), look: b.pos.clone().lerp(car.position, 0.35), fov: 50, solid: false }),
    },
    { // Beak and claw.
      t: 3.6, start: () => { g.flash = 0.3; }, each: (_, k, dt) => {
        aboard(0.2); const a = k * 11, q = car.position; b.pos.set(q.x + Math.cos(a) * 4.2, q.y + 4.4 + Math.sin(a * 1.3) * 1.2, q.z + Math.sin(a) * 4.2); b.yaw = -a + Math.PI; b.pitch = 0.2 + Math.sin(a) * 0.3; b.pace = 0.7;
        car.rotation.z = Math.sin(k * 26) * 0.16; if (Math.random() < dt * 4) { g.audio.play(Math.random() < 0.5 ? 'clang' : 'hit', 0.8, 0.8 + Math.random() * 0.5); g.cam.shake = 0.5; feathers(b.pos, 8); g.fx.burst('spark', q.clone().add(V(0, 2.4, 0)), 14, 7, 0.4, 0.14, 1); r.char.reel.hit(V(Math.cos(a), 0, Math.sin(a)), 0.8); }
      },
      cam: (k) => { const a = 2.4 + k * 1.3; return { pos: car.position.clone().add(V(Math.cos(a) * 9.5, 3, Math.sin(a) * 9.5)), look: car.position.clone().add(V(0, 2.8, 0)), fov: 52, solid: false }; },
    },
    { // The chariot breaks; and then the sword.
      t: 2.6, start: () => { shatter(g, car.position.clone().add(V(0, 1.5, 0)), '#c08a34', 26, 0.4); g.audio.play('strike', 1, 0.7); car.visible = false; g.cam.shake = 1; },
      each: (_, k) => { for (const [i, h] of team.entries()) { h.pos.y -= g.dt * 26 * k; h.pos.z += g.dt * 6; h.pitch += g.dt * (0.7 + i * 0.5); h.roll += g.dt * (i ? 1 : -0.8); } const q = up.clone().add(V(0, 5, 8)); r.pos.copy(q); s.pos.copy(q).add(V(0.7, 0.5, 0.35)); r.yaw = -0.6; s.yaw = 2.2; if (k < 0.45) b.pos.lerpVectors(q.clone().add(V(-9, 5, 8)), q.clone().add(V(-1.4, 1.8, 1.6)), k / 0.45); else { if (!b.cut) { b.cut = true; g.flash = 0.9; g.audio.play('clang', 1, 0.8); g.audio.play('cry', 1, 1.3); feathers(b.pos, 60); g.combat.blood.spray(b.pos.clone(), V(-0.7, 0, 0.7), 0.8, 1.6); } b.beat = 0; b.pos.y -= g.dt * 9 * k; b.roll += g.dt * 1.2; } },
      cam: (k) => ({ pos: r.pos.clone().add(V(-4.4, 1.2, 5.2)), look: r.pos.clone().add(V(-0.6, 1.4, 0.8)), fov: 48, solid: false }),
    },
    { // He falls; she goes south.
      t: 4.4, start: () => { for (const h of team) h.gone(); b.pos.copy(up).add(V(-2, 0, 6)); }, say: ['', 'She took off her ornaments one by one, and let them fall, so that there should be a road.'],
      each: (_, k, dt) => { const q = up.clone().add(V(-20 * k, 6 + 14 * k, 8 + 150 * k * k)); r.pos.copy(q); s.pos.copy(q).add(V(0.7, 0.5, 0.35)); r.yaw = -0.1; s.yaw = 2.6; const G0 = G(g, P, -34, 34); b.pos.lerp(G0.clone().add(V(0, 0.6, 0)), Math.min(1, dt * 1.5)); b.roll += (0.14 - b.roll) * dt * 2; if (Math.random() < dt * 9) g.fx.spawn('spark', q.x, q.y, q.z, 0, -3, 0, 2.6, 0.22, 0.4); },
      cam: (k) => ({ pos: up.clone().add(V(7 - k * 3, 9 + 7 * k, -5 + 10 * k)), look: b.pos.clone().lerp(r.pos, ease(clamp(k * 1.8 - 0.3, 0, 1))), fov: mix(52, 34, k), solid: false }),
      end: () => { b.gone(); b.lost = true; r.behave = s.behave = 'idle'; r.step = s.step = null; r.veiled = s.veiled = true; car.visible = false; },
    },
  ], done, { who: [r, s] });
  void O;
}

export const FIRST = [tatakaChapter, bowChapter, exileChapter, panchavatiChapter, deerChapter];
export { bowshot };
