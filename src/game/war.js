// What the first telling left out of the later books: the search in the
// south, Aṅgada before Rāvaṇa, Kumbhakarṇa, Indrajit, the last day, and the
// two boys in Vālmīki's hermitage. The events follow Krishna Dharma's
// retelling, much shortened; Aṅgada's foot and the boys' fight are told so
// all over India. Every word spoken here is the game's own.

import * as THREE from 'three';
import { U } from '../render/look.js';
import { threeSides } from './finisher.js';
import { heightAt } from '../world/terrain.js';
import { LANKA, CAVE, MAHENDRA, VALMIKI } from '../world/layout.js';
import { clamp, smoothstep, angleDelta } from '../core/math.js';
import { onGround, Waves } from './deeds.js';
import { Beast } from './beast.js';
import { bowshot, giveRing } from './scenes.js';
import { perched, flyOff } from './princes.js';
import { V, N, say, pick, be, along, stow, siege, shatter, hurl, pitchStone, shaft, Duel, Heft, weak, target, wreath } from './acts.js';

const R = say('Rāma'), L = say('Lakṣmaṇa'), H = say('Hanumān'), A = say('Aṅgada'), J = say('Jāmbavān'), B = say('Vibhīṣaṇa'), RV = say('Rāvaṇa'), S = say('Sītā');
const ease = (k) => smoothstep(0, 1, k), mix = (a, b, k) => a + (b - a) * k;
const head = (n) => n.char.bones.Head.getWorldPosition(V(0, 0, 0));
const G = (g, P, dx, dz) => onGround(g, P.x + dx, P.z + dz);
const me = (g) => V(g.m.pos.x, g.m.pos.y + 1.45 * g.m.size, g.m.pos.z);
const field = (d, side) => V(side, 0, -LANKA.wallR - 32 - d); // d metres out from the northern gate
const F = (g, d, e) => { const f = field(d, e); return onGround(g, f.x, f.z); };
const BOW = '<kbd>F</kbd> hold to draw, let go to shoot · <kbd>G</kbd> three arrows · <kbd>V</kbd> the great arrow, when the bar is half full · <kbd>Q</kbd> steps aside';
const petals = (g, k = 40) => { if (Math.random() < g.dt * k) { const c = g.camera.position; g.fx.spawn('petal', c.x + (Math.random() - 0.5) * 30, c.y + 9, c.z + (Math.random() - 0.5) * 30, 0, -2, 0, 7, 0.3); } };

// ------------------------------------------------------------ the search
const thirst = [
  N('They had looked behind every leaf in the south, and the month was over. In the last wood there was not a fruit, nor a bird, nor a drop of water. A hermit had cursed it for grief.'),
  A('The month is up. If we go home without Her, Sugrīva will have our heads; and he will be right.', 'sad open'),
  J('First let us find something to drink. Dead men are bad at explaining.', 'think open'),
  { choose: [
    { text: 'Wait. There, over that hill. Birds!', how: 'joy point' },
    { text: 'Look at those wings, grandfather. They are wet.', how: 'think point' },
  ] },
  J('And birds do not carry water up out of the ground for pleasure. There is a hole in that hill.', 'joy open'),
];
const sv = say('Svayaṃprabhā');
const garden = [
  N('It was as light as morning. There were trees of gold with rubies for fruit, and one old woman in a black deerskin, who had not had visitors for some time.'),
  sv('You are thirsty. Drink first, and tell me afterwards. I am Svayaṃprabhā, and I look after this place for a friend.', 'warm open'),
  N('They drank until they could not stand up, and then told her everything, all of them at once.'),
  { choose: [
    { text: 'Mother, you have given us our lives back. What can we do for you?', how: 'tender namaste', then: [sv('Nothing at all. I have everything. It is a great relief.', 'joy open')] },
    { text: 'How does one get out of here?', how: 'think open', then: [sv('One does not. Nobody who comes in alive goes out alive. But I will make an exception.', 'joy open')] },
  ] },
  sv('Cover your eyes with your hands, all of you. No, Aṅgada: properly.', 'calm point'),
];
const shoreTalk = [
  N('When they took their hands away they were sitting on a hillside in the sun, and below them there was no more land.'),
  A('So that is the end of the world. I shall sit down here and not eat, until I am dead. It will be quicker than going home.', 'sad open'),
  J('Jaṭāyu was the lucky one. He at least died fighting for Her.', 'sad open'),
  say('Sampāti')('Who is that? Who spoke of my brother? Who says that Jaṭāyu is dead?', 'fear'),
  N('It came from the rocks above them, and it was a very old voice.'),
];
const sampatiTalk = [
  say('Sampāti')('I was going to eat you. I may as well be honest. I have no wings, and a line of monkeys who mean to starve is a great piece of luck. But you said Jaṭāyu.', 'sad'),
  H('He met Rāvaṇa in the sky, alone, to save Sītā. He broke his bow and his chariot. Rāma himself lit his fire.', 'tender open'),
  say('Sampāti')('We raced each other to the sun once, when we were boys. He grew faint, and I spread my wings over him. They burned. I fell here; and I never saw him again.', 'sad'),
  { choose: [
    { text: 'Then he was saved twice, and once it was by you.', how: 'tender heart' },
    { text: 'He was not alone at the end, grandfather. Rāma held him.', how: 'tender open' },
  ] },
  say('Sampāti')('Now listen. My eyes were not burned. A vulture sees a hare at eight hundred miles. I see a city of gold on a hill, in the sea; and in a garden there is a woman in yellow silk, who is looking north.', 'resolve'),
  A('She is alive!', 'joy fist'),
];
const wings = [
  say('Sampāti')('What is this? It itches... A sage told me once that when I had spoken to Rāma’s messengers they would grow again. I had stopped believing it. Look! Look!', 'joy'),
];

const searchChapter = {
  id: 'search', music: 'sita', needs: ['angada', 'jambavan', 'vanara', 'mandodari'], flows: true,
  title: 'The Search in the South',
  line: 'One month they had been given, and it was gone.',
  clock: [14.5, 4800],
  start(g) {
    g.sizes = [1]; g.m.canFly = false;
    const p = (g.camp = level(g, CAVE.x + 14, CAVE.z + 112, 42));
    g.m.place(p, Math.PI); g.cam.yaw = 0;
    g.party = [['angada', 2.4, -2.6, 'Aṅgada'], ['jambavan', -2.2, -2.8, 'Jāmbavān'], ['vanara', 4.6, 0.4, ''], ['vanara', -4.4, 0.6, '']].map(([k, x, z, name], i) => g.cast.add(k, { at: G(g, p, x, z), yaw: 0.4 - i * 0.2, name: name || undefined, dye: i > 1 ? ['#caa06a', '#8a5a3a'][i - 2] : undefined }));
  },
  update(g, s) {
    const m = g.m, [ang, jam] = g.party, cast = { 'Aṅgada': ang, 'Jāmbavān': jam };
    const follow = () => g.party.forEach((n, i) => along(g, n, 2.4 + i * 1.1, [1.5, -1.6, 0.7, -0.6][i]));
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('The month is over', '');
        if (s.talked || m.mode !== 'ground' || s.t < 0.6) break;
        s.talked = true;
        g.talk(thirst, cast, () => s.go(1));
        break;
      case 1: {
        const c = g.P.caveMouth;
        if (s.enter()) { g.goal('Find where the wet birds come from', 'Swing, climb or run: over the hill to the north.', c.clone().add(V(0, 1, 4)), 'Birds'); s.birds = []; s.wait = 0; }
        // One after another they come up out of the ground.
        s.wait -= g.dt;
        if (s.wait < 0 && s.birds.length < 9) {
          s.wait = 1.6; const b = new Beast(g, 'swan', { at: c.clone().add(V(0, 2, -4)), yaw: 0, scale: 0.9 }); s.birds.push(b);
          const a = (Math.random() - 0.5) * 1.6; let t = 0; b.beat = 1; b.fold = 0;
          g.deeds.tasks.push((dt) => { t += dt; const d = t * 8; b.pos.set(c.x + Math.sin(a) * Math.max(0, d - 9), c.y + 2 + smoothstep(4, 40, d) * 24, c.z - 4 + d); b.yaw = a; b.pitch = -0.2; if (Math.random() < dt * 8) g.fx.spawn('splash', b.pos.x, b.pos.y, b.pos.z, 0, -1, 0, 1, 0.06, 1); if (t > 16) { t = 0; } return false; });
        }
        follow();
        if (Math.hypot(m.pos.x - c.x, m.pos.z - c.z) < 9) { g.checkpoint = 2; s.go(2); }
        break;
      }
      case 2:
        if (s.enter()) {
          g.goal('Go down into the dark', 'Keep to the wall. There is a light somewhere.', V(CAVE.x, CAVE.y + 1, CAVE.z - 8), 'A light');
          g.hud.setStrip('They took hold of one another’s tails, and went in.');
          g.hermit = g.cast.add('mandodari', { at: V(CAVE.x, CAVE.y + 0.1, CAVE.z - 14), yaw: 0, name: 'Svayaṃprabhā', dye: '#4a4038' });
          g.deeds.burn(V(CAVE.x + 2.6, CAVE.y + 0.3, CAVE.z - 14), 0.7);
          for (const [x, z, k] of [[-6, -15, 1.1], [6.5, -13, 1.25], [-7.5, -8, 0.95], [7.5, -6, 1]]) goldTree(g, V(CAVE.x + x, CAVE.y - 0.1, CAVE.z + z), k);
        }
        follow();
        if (Math.random() < g.dt * 12) g.fx.spawn('spark', CAVE.x + (Math.random() - 0.5) * 16, CAVE.y + 1 + Math.random() * 5, CAVE.z - 9 + (Math.random() - 0.5) * 14, 0, 0.15, 0, 3, 0.07);
        if (g.hermit && m.pos.distanceTo(g.hermit.pos) < 5 && m.mode === 'ground' && !s.talked) {
          s.talked = true;
          g.party.forEach((n, i) => n?.place(G(g, m.pos, [2, -2, 3.4, -3.2][i], [1.2, 1.4, 2.4, 2.6][i]), Math.PI));
          g.talk(garden, { 'Svayaṃprabhā': g.hermit, ...cast }, () => { g.checkpoint = 3; s.go(3); });
        }
        break;
      case 3:
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1.1 && !s.set) {
          s.set = true; g.clock = 16.6;
          // The hillside over the sea, below Mahendra's top.
          const p = (g.slope = slopeOver(g));
          m.place(p, 0); g.cam.yaw = Math.PI + 0.35; m.locked = false;
          g.party.forEach((n, i) => { n?.place(G(g, p, [2.2, -2.0, 4, -3.8][i], [2.2, 2.0, 1.4, 1][i]), Math.PI); });
          const q = (g.ledge = level(g, p.x + 8, p.z - 24, 9, 4, 1e9, 3));
          g.bird = new Beast(g, 'vulture', { at: q.clone().add(V(0, 1.18, 0)), yaw: Math.atan2(p.x - q.x, p.z - q.z), scale: 3.0, tint: '#b8aa9c' });
          g.bird.fold = 1; g.bird.life[3] = 1; g.bird.pitch = -0.6; g.bird.neck = 0.7;
          g.perch = perched(g, g.bird, 'Sampāti');
        }
        if (s.t > 1.9 && !s.talked) { s.talked = true; g.hud.fadeTo(false); g.talk(shoreTalk, cast, () => { g.checkpoint = 4; s.go(4); }); }
        break;
      case 4:
        if (s.enter()) g.goal('Climb up to the old voice', 'Among the rocks above.', g.bird.pos, 'The voice');
        if (!s.talked && m.pos.distanceTo(g.bird.pos) < 6 && m.mode === 'ground') { s.talked = true; g.party.forEach((n, i) => { if (i < 2) n?.place(G(g, m.pos, i ? -2 : 2, 1.4), Math.PI); }); g.talk(sampatiTalk, { 'Sampāti': g.perch, ...cast }, () => s.go(5)); }
        break;
      case 5:
        if (s.enter()) {
          const b = g.bird, o = b.pos.clone(), f = V(Math.sin(b.yaw), 0, Math.cos(b.yaw)), r = V(f.z, 0, -f.x), sea = V(MAHENDRA.x, 0, 0).sub(o).setY(0).normalize();
          g.film.play([
            { t: 2.8, say: ['Sampāti', wings[0][1]], each: (_, k, dt) => { b.fold = 1 - ease(k) * 0.55; b.life[3] = b.fold; b.roll = Math.sin(k * 40) * 0.03; if (Math.random() < dt * 60) g.fx.spawn('spark', o.x + (Math.random() - 0.5) * 5, o.y + Math.random() * 2, o.z + (Math.random() - 0.5) * 5, 0, 0.7, 0, 1.2, 0.12); }, cam: (k) => ({ pos: o.clone().addScaledVector(f, 5.4).addScaledVector(r, 2.4).add(V(0, 0.8, 0)), look: o.clone().add(V(0, 0.8, 0)), fov: 44 }) },
            { t: 2.2, start: () => { g.audio.play('roar', 0.5, 1.8); }, each: (_, k) => { b.fold = 0.45 * (1 - ease(k)); b.life[3] = b.fold; b.pitch = -0.6 + 0.4 * k; b.pos.y = o.y + ease(k) * 1.4; b.beat = k; b.pace = 0.45; }, cam: (k) => ({ pos: o.clone().addScaledVector(f, 9).addScaledVector(r, -2).add(V(0, -0.6, 0)), look: o.clone().add(V(0, 1.6, 0)), fov: 50 }) },
            { t: 5, start: () => { g.audio.music('leap'); }, each: (_, k) => { const u = k * 5; b.pos.copy(o).add(V(0, 1.4 + u * 1.4 + u * u * 0.6, 0)).addScaledVector(sea, u * u * 3.2); b.yaw += angleDelta(b.yaw, Math.atan2(sea.x, sea.z)) * 0.05; b.pitch = -0.2; }, cam: (k) => ({ pos: m.pos.clone().add(V(-sea.x * 6 + 1.6, 3.2, -sea.z * 6)), look: b.pos.clone().lerp(m.pos, 0.15), fov: 52 }), end: () => { b.herd.mesh.visible = false; } },
          ], () => s.go(6), {});
        }
        break;
      case 6: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    g.m.locked = false;
    if (n === 2) { if (g.hermit && g.cast.list.includes(g.hermit)) g.cast.remove(g.hermit); g.m.place(g.P.caveMouth.clone().add(V(0, 0.2, 5)), Math.PI); return 2; }
    if (n === 4 && g.slope) { g.m.place(g.slope, 0); return 4; }
    return false;
  },
  end(g) { g.m.locked = false; },
};

/** The most level place within r of (x, z) that is no lower than low. */
function level(g, x, z, r, low = 4, high = 1e9, step = 7) {
  let best = null, bs = 1e9;
  for (let u = -r; u <= r; u += step) for (let v = -r; v <= r; v += step) {
    const X = x + u, Z = z + v, h = heightAt(X, Z); if (h < low || h > high) continue;
    let s = Math.hypot(u, v) * 0.004; for (let i = 0; i < 6; i++) { const a = i * 1.047; for (const q of [3, 7]) s += Math.abs(heightAt(X + Math.cos(a) * q, Z + Math.sin(a) * q) - h); }
    if (s < bs) { bs = s; best = [X, Z]; }
  }
  return onGround(g, ...(best ?? [x, z]));
}
/** A place on Mahendra's southern side with the sea under it. */
const slopeOver = (g) => level(g, MAHENDRA.x + 20, MAHENDRA.z + 230, 130, 14, 90, 10);

/** A tree of gold, from the grove's own. */
function goldTree(g, p, k) {
  g.deeds.put('golden', p, { from: 'nature', mat: g.mats.gilded, s: k, yaw: p.x });
}

// ------------------------------------------------------------ Aṅgada's foot
const envoy = [
  N('There was a bridge over the sea now, and an army before the gates. But Rāma would not begin without asking once more. He sent the youngest of them, over the wall, with a message.'),
  RV('Whose monkey is this?', 'scorn open'),
  A('Vālī’s son. You will remember my father. He carried you round the four oceans under his arm once, to say his prayers.', 'joy open'),
  N('Somebody at the back of the hall laughed, and was sorry.'),
  A('Rāma says: come out, or give Her back. If you give Her back he will forgive you everything. He means it. I should take it, if I were you.', 'resolve open'),
  RV('Your father was killed by that man, from behind a tree. And you carry his letters? Stay here. I will make you king of Kiṣkindhā.', 'proud open'),
  pick('Aṅgada',
    { text: 'My father asked Rāma to look after me. He has. Who looks after your sons?', how: 'stern open' },
    { text: 'You would like a friend. I can see that. It is a pity how you go about it.', how: 'think shake' }),
  RV('Throw it out.', 'angry point'),
  A('Do. But let us make a wager of it. Here is my foot. If anyone in this hall can lift it off your floor, Rāma will turn round and go home.', 'proud point'),
];
const HANDS = [
  { name: 'Guard', scale: 1.15, pull: 0.55, line: 'A captain of the guard bent down, laughing, and took hold of it.', off: 'He stopped laughing.' },
  { name: 'Prahasta', scale: 1.35, pull: 0.80, line: 'Then came Prahasta, who had held up a falling elephant.', off: 'Prahasta said that the floor was slippery.' },
  { name: 'Indrajit', scale: 1.3, pull: 1.05, line: 'Then Indrajit, who had tied up the king of the gods. He took off his rings first.', off: 'Indrajit went back to his seat, and looked at his hands.' },
];
const risen = [
  N('Then Rāvaṇa himself got up. He came down the steps, and bent, and put out all his hands.'),
  A('Not my feet, king! What good will that do you? Go and hold on to Rāma’s. He has never yet turned away anyone who did.', 'joy open'),
  N('Rāvaṇa’s crown had slipped. He straightened up, and it was very quiet.'),
  RV('Kill him.', 'angry point'),
];

const angadaChapter = {
  id: 'angada', as: 'Aṅgada', music: 'night', needs: ['angada', 'ravana', 'guard'], setu: 9,
  title: 'The Foot That Would Not Move',
  line: 'The youngest of them was sent in alone, to offer Rāvaṇa peace for the last time.',
  close: 'He came down among the vānaras with a piece of Rāvaṇa’s roof still in his hand. “He says no,” said Aṅgada.',
  clock: [10.5, 4800],
  start(g) {
    const T = (g.thr = g.P.inside.throne), yaw = 0;
    be(g, 'angada', 'Aṅgada', { bow: false });
    g.at = (d, e) => { const p = V(T.x + e, T.y, T.z - d); p.y = g.m.groundAt(p.x, p.z, T.y + 1.2) + 0.05; return p; };
    g.m.place(g.at(30, 0), 0); g.cam.yaw = Math.PI;
    g.king = g.cast.add('ravana', { at: g.at(6.2, 0), yaw: Math.PI, name: 'Rāvaṇa', scale: 1.1, peace: true });
    g.court = [];
    for (let i = 0; i < 8; i++) { const e = (i % 2 ? 1 : -1) * 5.4, d = 9 + (i >> 1) * 4; g.court.push(g.cast.add('guard', { at: g.at(d, e), yaw: e > 0 ? -Math.PI / 2 : Math.PI / 2, clip: 'look', peace: true })); }
    void yaw;
  },
  update(g, s) {
    const m = g.m, king = g.king, C = g.hero.char;
    const cast = { 'Rāvaṇa': king };
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Walk up to Rāvaṇa', 'Between the spears. Do not hurry.', g.at(10.5, 0), 'Rāvaṇa');
        if (!s.talked && m.mode === 'ground' && king && m.pos.distanceTo(king.pos) < 6) { s.talked = true; m.place(g.at(10.4, 0), 0); g.talk(envoy, cast, () => { g.checkpoint = 1; s.go(1); }); }
        break;
      case 1: {
        // He sets it down, and the hall shakes. Then one after another they pull.
        if (s.enter()) {
          s.n = s.n0 ?? 0; m.locked = true; s.k = 0.5; s.held = 0; s.state = 'set';
          m.place(g.at(10.4, 0), 0);
          g.film.play([{ t: 1.7, start: () => {}, each: (_, k) => { C.stamp = k < 0.55 ? ease(k / 0.55) : 0; if (k > 0.6 && !s.hit) { s.hit = true; g.cam.shake = 1.1; g.audio.play('strike', 1, 0.5); const f = foot(g); for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28; g.fx.spawn('smoke', f.x, f.y, f.z, Math.cos(a) * 4, 0.4, Math.sin(a) * 4, 1.2, 0.7, 1.5); } shatter(g, f, '#c9c4ba', 8, 0.1); } }, cam: (k) => ({ pos: foot(g).add(V(1.9, 0.5, 1.7)), look: foot(g).add(V(0, 0.45, 0)), fov: 44 }) }], () => { s.state = 'call'; }, {});
          g.goal('Do not let them lift your foot', 'Hold <kbd>F</kbd> to press down, let go to rest. Keep the mark inside the gold.');
        }
        const T = HANDS[s.n];
        if (s.state === 'call') {
          if (!T) { m.locked = false; g.hud.gauge(null); s.go(2); break; }
          const at = foot(g).add(V(0.0, 0, 0.92)); at.y = m.pos.y;
          s.man = g.cast.add('guard', { at: g.at(6.5, 3.4), yaw: Math.PI, scale: T.scale, name: T.name, peace: true, dye: ['#5a2a1a', '#28406a', '#6a1a3a'][s.n] });
          s.man?.char.bare();
          s.man?.walkTo(at, 2.6); s.at = at; s.state = 'come'; s.w = 0; s.k = 0.62; s.held = 0; s.t0 = s.t; g.say(T.line, '', 4);
          if (!s.man) { s.n++; s.state = 'call'; }
        }
        if (s.state === 'come') { if (s.man.pos.distanceTo(s.at) < 0.4 || s.t > s.t0 + 5) { s.state = 'pull'; s.man.behave = 'idle'; s.man.pos.copy(s.at); s.man.yaw = Math.PI; g.audio.play('grunt', 0.8, 0.7); s.t0 = s.t; } }
        if (s.state === 'come' || s.state === 'pull') {
          const lift = s.state === 'pull' ? clamp((0.35 - s.k) * 0.4, 0, 0.12) : 0;
          C.stamp = lift * 2;
          if (s.man) { s.man.knees = s.state === 'pull' ? 1 : 0; s.man.char.stoop = s.state === 'pull' ? Math.min(1, (s.t - s.t0) * 2.5) * (1.0 + 0.10 * Math.sin(s.t * 5)) : 0; if (s.state === 'pull') { const f = foot(g); s.man.char.hands = { L: f.clone().add(V(0.10, 0.14, 0)), R: f.clone().add(V(-0.10, 0.14, 0)), w: Math.min(1, (s.t - s.t0) * 3), up: -0.4 }; } }
        }
        if (s.state === 'pull') {
          const t = s.t - s.t0, jerk = T.pull * (0.46 + 0.36 * Math.sin(t * 1.7 + s.n) + 0.30 * Math.max(0, Math.sin(t * 3.9 + s.n * 2)) ** 3);
          s.k = clamp(s.k + g.dt * ((g.input.held.act ? 0.95 : 0) - jerk), 0, 1);
          const lo = 0.46, hi = 0.80, good = s.k > lo && s.k < hi;
          s.held += good ? g.dt : 0;
          // Pressed too hard, the marble goes: he must not go through the floor.
          if (Math.random() < g.dt * 1.4) { g.audio.play('grunt', 0.6, 0.6 + Math.random() * 0.3); g.cam.shake = 0.25; }
          g.hud.gauge({ k: s.k, lo, hi, text: `${T.name} pulls. Hold <b>F</b> to press down · ${Math.max(0, 6 - s.held).toFixed(0)}` });
          const f = foot(g); g.cam.cinematic = { pos: f.clone().add(V(2.6, 1.0, 0.7)), look: f.clone().add(V(-0.1, 0.62, 0.5)), rate: 3, fov: 46 };
          if (s.k <= 0.02) { g.hud.gauge(null); g.cam.cinematic = null; m.locked = false; s.man.char.hands = null; s.man.knees = s.man.char.stoop = 0; g.fail('The foot moved.'); break; }
          if (s.k >= 0.99) { s.k = 0.7; g.audio.play('strike', 0.5, 1.4); g.hud.setStrip('The marble cracked under him. Gently: it is only a floor.'); s.held = Math.max(0, s.held - 1); }
          if (s.held > 6) {
            g.hud.gauge(null); s.state = 'off'; s.t0 = s.t; s.man.char.hands = null; s.man.knees = s.man.char.stoop = 0; s.man.gentle = true; s.man.lies = 1.6;
            s.man.fling(V((Math.random() - 0.5) * 2, 3.4, 5), s.man.pos.clone().add(V(0, 1.2, 0))); g.audio.play('thud', 0.9, 0.7); g.say(T.off, '', 3.5); g.cam.shake = 0.6;
          }
        }
        if (s.state === 'off' && s.t > s.t0 + 3) { const q = s.man; q.walkTo(g.at(8 + s.n * 2, -6.8), 2); s.n++; g.trial = s.n; s.state = 'call'; g.cam.cinematic = null; }
        break;
      }
      case 2:
        if (s.enter()) {
          g.checkpoint = 2; C.stamp = 0; m.locked = true; g.goal('', '');
          if (king) {
            const at = foot(g).add(V(0, 0, 1.2)); at.y = m.pos.y; const from = king.pos.clone();
            g.film.play([
              { t: 3.2, start: () => { king.walkTo(at, 1.7); }, cam: (k) => ({ pos: g.at(12.6, 1.9).add(V(0, 1.5, 0)), look: head(king), fov: 44, blur: 0.4 }) },
              { t: 2.4, start: () => { king.behave = 'idle'; king.place(at, Math.PI); king.char.bare(); }, each: (_, k) => { king.knees = 1; king.char.stoop = ease(clamp(k * 1.6 - 0.4, 0, 1)) * 1.0; const f = foot(g); king.char.hands = { L: f.clone().add(V(0.12, 0.22, 0.1)), R: f.clone().add(V(-0.12, 0.22, 0.1)), w: ease(k), up: -0.4 }; }, cam: (k) => ({ pos: foot(g).add(V(2.1, 0.7, 1.0)), look: foot(g).add(V(0, 0.7 - 0.2 * k, 0.8)), fov: 42 }) },
            ], () => { king.char.hands = null; king.knees = king.char.stoop = 0; king.char.bare(false); void from; m.locked = false; g.talk(risen, cast, () => s.go(3)); }, { who: [king] });
          } else s.go(3);
        }
        break;
      case 3:
        if (s.enter()) {
          g.goal('Four of them hold you. Shake them off', '<kbd>F</kbd> and <kbd>G</kbd> strike, <kbd>Q</kbd> steps aside.'); g.audio.music('havoc'); m.locked = false; g.combat.felled = 0; g.checkpoint = 3;
          king?.walkTo(g.at(2.4, 0), 2);
          s.four = g.court.filter((n) => n && g.cast.list.includes(n)).slice(0, 4);
          for (const n of s.four) { n.peace = false; n.clip = null; n.behave = 'chase'; n.hp = n.full = 4; n.skill = 0.25; }
        }
        g.combat.at = 2;
        g.objectiveSub(`${s.four.filter((n) => n.hp > 0).length} of 4`);
        if (s.four.every((n) => n.hp <= 0) && s.t > 2) s.go(4);
        break;
      case 4:
        if (s.enter()) {
          m.locked = true; const o = m.pos.clone(), up = (k) => V(o.x, o.y + 26 * k * k, o.z - 6 * k);
          g.film.play([
            { t: 1.4, say: ['Aṅgada', 'I will tell him that you said no.'], cam: (k) => ({ pos: o.clone().add(V(1.3, 1.5, 2.4)), look: me(g), fov: 40 }) },
            { t: 2.6, start: () => { g.audio.play('leap', 1, 0.8); }, each: (_, k) => { const p = up(ease(k)); m.pos.copy(p); m.vel.set(0, 12, 0); m.setMode('air'); if (p.y > o.y + 10 && !s.roof) { s.roof = true; g.cam.shake = 1.2; g.audio.play('strike', 1, 0.6); shatter(g, p.clone().add(V(0, 1.5, 0)), '#d9a441', 26, 0.45); } }, cam: (k) => ({ pos: o.clone().add(V(3.4, 0.6, 4.6)), look: me(g), fov: 56 }) },
          ], () => { g.hud.fadeTo(true); s.gone = s.t; }, {});
        }
        if (s.gone && s.t > s.gone + 0.9) { m.locked = false; m.place(F(g, 70, 0), 0); g.cam.yaw = Math.PI; g.cam.cut = true; g.hud.fadeTo(false); g.next(); s.gone = null; }
        break;
    }
  },
  checkpoint(g, n) {
    g.hud.gauge(null); g.m.locked = false; g.cam.cinematic = null; if (g.hero.char) g.hero.char.stamp = 0;
    for (const q of [...g.cast.list]) if (['Guard', 'Prahasta', 'Indrajit'].includes(q.name)) g.cast.remove(q);
    if (n === 1) return 1;
    return false;
  },
  end(g) { g.hud.gauge(null); g.m.locked = false; g.cam.cinematic = null; g.hud.fadeTo(false); if (g.hero?.char) g.hero.char.stamp = 0; },
};
const foot = (g) => g.hero.char.bones.RightFoot.getWorldPosition(V(0, 0, 0)).setY(g.m.pos.y + 0.03);

// ------------------------------------------------------------ Kumbhakarṇa
const woken = [
  N('Rāvaṇa was losing. So he sent a thousand men with drums and elephants to wake his brother, who slept six months at a time. They marched the elephants over him. At last he yawned.'),
  say('Kumbhakarṇa')('You woke me for this? You stole another man’s wife, and never asked what I thought of it. I think that it was wrong. I think that we shall all be killed.', 'sad open'),
  say('Kumbhakarṇa')('But you are my brother. Where are they?', 'tender nod'),
];
const sees = [
  B('Do not run! It is a machine, a great machine. Tell them that it is only a machine!', 'fear point'),
  R('And what is it really?', 'calm open'),
  B('My brother Kumbhakarṇa. He is the best of us, Rāma. I should like you to have met him at some other time.', 'sad open'),
];
const armsTalk = [say('Kumbhakarṇa')('Ha! That one I felt. Now I see why he is afraid of you.', 'joy')];
const fallen = [
  N('His head struck down a gate-tower of Laṅkā. His body fell into the sea, and the sea came up the beach. Vibhīṣaṇa had hidden his face.'),
  B('He carried me on his shoulder, when I was small. I could see right over the walls.', 'sad open'),
  pick('Rāma',
    { text: 'He went to his death for his brother, knowing that he was wrong. I shall not forget him.', how: 'sad namaste' },
    { text: 'Weep for him. I should think less of you if you did not.', how: 'tender open' }),
];
const PARTS = [['RightHand', 'his right hand'], ['LeftHand', 'his left hand'], ['RightLeg', 'his knees'], ['LeftLeg', 'his knees']];

const kumbhaChapter = {
  id: 'kumbha', as: 'Rāma', music: 'havoc', needs: ['rama', 'lakshmana', 'vibhishana', 'vanara', 'guard'], setu: 9,
  title: 'The Sleeper',
  line: 'It took a thousand men to wake him, and he had not had breakfast.',
  close: 'When they told Rāvaṇa he sat for a long time and said nothing. He had not known until then that he could be lonely.',
  sky: 'cloudy',
  clock: [9, 4800],
  start(g) {
    be(g, 'rama', 'Rāma'); siege(g, F);
    g.m.place(F(g, 70, 0), 0); g.cam.yaw = Math.PI;
    g.brother = g.cast.add('lakshmana', { at: F(g, 72, 3), yaw: 0, name: 'Lakṣmaṇa' });
    g.friend = g.cast.add('vibhishana', { at: F(g, 69, -3), yaw: 0.2, name: 'Vibhīṣaṇa' });
    g.rout = [];
    for (let i = 0; i < 7; i++) g.rout.push(g.cast.add('vanara', { at: F(g, 34 + (i % 3) * 5, (i - 3) * 6), yaw: 0, scale: 1.2, dye: ['#caa06a', '#8a5a3a', '#e0c080', '#5a4030'][i % 4] }));
    g.giant = g.cast.add('guard', { at: F(g, 6, 0), yaw: Math.PI, scale: 8.6, name: 'Kumbhakarṇa', hp: 60, peace: true, big: true, dye: '#4a2010' });
    if (g.giant) { g.giant.full = 60; g.giant.char.bare(); }
  },
  update(g, s) {
    const m = g.m, n = g.giant, cast = { 'Kumbhakarṇa': n, 'Vibhīṣaṇa': g.friend, 'Lakṣmaṇa': g.brother };
    if (!n) { if (!s.no) { s.no = true; g.next(); } return; }
    switch (s.i) {
      case 0:
        if (s.enter()) {
          g.goal('Something is coming over the wall', '');
          const o = n.pos.clone(), tread = () => { g.cam.shake = 0.9; g.audio.play('thud', 1, 0.35); };
          g.film.play([
            { t: 3.0, start: tread, each: (_, k) => { n.pos.z = o.z + mix(16, 8, k); }, cam: (k) => ({ pos: F(g, 40, 4).add(V(0, 1.1, 0)), look: V(n.pos.x, n.pos.y + mix(3, 14, ease(k)), n.pos.z), fov: 50 }) },
            { t: 2.8, start: () => { g.audio.play('roar', 1, 0.4); n.char.act.flash = 'roar'; for (const v of g.rout) v?.walkTo(F(g, 88 + Math.random() * 12, v.pos.x * 1.2), 8); }, each: (_, k) => { n.pos.z = mix(o.z + 8, o.z, k); }, cam: (k) => { const h = head(n); return { pos: h.clone().add(V(-7.4, 0.8, -11.5 + k)), look: h, fov: 42 }; } },
          ], () => { n.pos.copy(o); g.talk([...woken, ...sees], cast, () => { g.checkpoint = 1; s.go(1); }); }, { who: [n] });
        }
        break;
      case 1: {
        if (s.enter()) {
          g.goal('Bring down Kumbhakarṇa', 'His hide turns arrows. Shoot where it burns: his hands, then his knees.'); g.hud.setStrip(BOW);
          g.combat.boss = n; n.spare = true; n.behave = 'chase'; s.stage = 0; s.throw = 4; s.stomp = 0; s.marks = null;
          for (const v of g.rout) if (v) v.peace = true;
          g.friend?.walkTo(F(g, 96, -12), 5); g.brother?.walkTo(F(g, 84, 13), 5);
          n.pilot = (dt, ctx, steer) => this.giant(g, s, dt, steer);
        }
        if (!s.marks && !g.film.on) {
          const q = PARTS.slice(s.stage * 2, s.stage * 2 + 2);
          if (!q.length) { s.go(2); break; }
          s.marks = q.map(([b]) => weak(g, n, b, { r: s.stage ? 0.24 : 0.20, hits: 7, then: () => { n.hp -= 13; n.char.reel.hit(V(0, 0, -1), 1); g.combat.health = Math.min(g.combat.max, g.combat.health + 12); } }));
        }
        if (s.marks && s.marks.every((k) => k.gone)) {
          s.marks = null; s.stage++; g.bow.marks.length = 0; n.daze = 3.4; g.audio.play('roar', 1, 0.45); g.might.gain(0.3);
          if (s.stage === 1) { g.say(armsTalk[0][1], 'Kumbhakarṇa', 4); g.hud.setStrip('Rāma’s arrows struck the great hands, and the rock fell out of them. Now his knees!'); }
        }
        const up = s.marks?.find((k) => !k.gone); if (up) { g.target = up.p; g.targetLabel = s.stage ? 'Knee' : 'Hand'; }
        break;
      }
      case 2:
        if (s.enter()) {
          // On his knees, and still coming.
          g.bow.marks.length = 0; n.knees = 1; n.pilot = () => 0; g.goal('The arrow of the wind', 'Hold <kbd>F</kbd>, and let go inside the gold.'); g.target = null; m.locked = true;
          m.heading = Math.atan2(n.pos.x - m.pos.x, n.pos.z - m.pos.z); g.bow.off = true;
          const f = V(Math.sin(m.heading), 0, Math.cos(m.heading));
          g.cam.cinematic = { pos: m.pos.clone().addScaledVector(f, -2.4).add(V(-f.z * 0.9, 1.7, f.x * 0.9)), look: head(n).lerp(m.pos, 0.3), rate: 3, fov: 50, cut: true };
          s.heft = new Heft(g, [{ text: 'Hold <b>F</b>: draw', rise: 0.8, lo: 0.82, hi: 0.96, each: (k) => { s.k = k; } }]);
        }
        if (s.fired) break;
        g.hero.char.pose.draw = g.bow.k = 1; g.hero.char.pull = s.k ?? 0; g.hero.char.loosed = false;
        for (let i = 0; i < 3 * (s.k ?? 0); i++) { const p = me(g); g.fx.spawn('ember', p.x + (Math.random() - 0.5) * 1.2, p.y + (Math.random() - 0.5), p.z + (Math.random() - 0.5) * 1.2, 0, 0.8, 0, 0.7, 0.05); }
        if (s.heft.update(g.dt)) {
          s.fired = true; g.hud.gauge(null);
          const T = head(n), from = me(g), dir = T.clone().sub(from).normalize(); let a = null, hit = false;
          g.film.play([
            { t: 1.8, start: () => { a = g.deeds.shoot(from, T, { speed: from.distanceTo(T) / 1.4, big: 3, glow: true, stick: false, then: (d) => { hit = true; g.flash = 0.8; g.cam.shake = 1.8; g.audio.play('strike', 1, 0.45); g.audio.play('cry', 1, 0.35); n.hp = 0; n.lies = 1e9; n.knees = 0; g.combat.blood.spray(T, d, 1, 3); n.fling(d.clone().setY(0).normalize().multiplyScalar(2.6).setY(0), T.clone().setY(n.pos.y + 1.15 * n.scale)); } }); g.audio.play('whip', 1, 0.6); }, until: () => hit, each: () => { g.hero.char.loosed = true; }, cam: () => { const p = a?.o.position ?? from; return { pos: p.clone().addScaledVector(dir, -2.6).add(V(0.9, 0.5, 0)), look: p.clone().addScaledVector(dir, 4), fov: 58, solid: false }; } },
            threeSides(g, { at: () => n.char.ragdoll?.pt.chest.p.clone() ?? T.clone(), dir, size: 5.2, title: 'The mountain falls' }),
            { t: 5, start: () => { g.might.hold(1.8, 0.25); }, each: (_, k) => { g.hero.char.pose.draw = g.bow.k = 0; if (!s.boom && (k > 0.42 || (n.char.ragdoll && n.char.ragdoll.pt.chest.p.y < heightAt(n.pos.x, n.pos.z) + 2.6))) { s.boom = true; g.cam.shake = 2.2; g.audio.play('thud', 1, 0.25); g.audio.play('strike', 1, 0.35); for (let i = 0; i < 120; i++) { const q = Math.random() * 6.28, v = 6 + Math.random() * 12; g.fx.spawn('smoke', n.pos.x, n.pos.y + 0.6, n.pos.z, Math.cos(q) * v, 1 + Math.random() * 3, Math.sin(q) * v, 2.6, 2.4, 1.4); } } }, cam: (k) => { const p = n.pos.clone().addScaledVector(dir.clone().setY(0).normalize(), -Math.min(24, n.pos.distanceTo(m.pos) + 5)).add(V(5.4, 0, 0)); p.y = heightAt(p.x, p.z) + 1.5; return { pos: p, look: V(n.pos.x, n.pos.y + mix(9, 1.8, ease(k)), n.pos.z), fov: 56 }; } },
          ], () => { g.cam.cinematic = null; m.locked = false; g.bow.off = false; g.combat.boss = null; s.go(3); }, { who: [n] });
        }
        break;
      case 3:
        if (s.enter()) { g.audio.music('sita'); g.goal('', ''); }
        if (s.t > 1 && !s.talked) { s.talked = true; g.friend?.place(G(g, m.pos, -1.8, -1.6), 0.6); g.brother?.place(G(g, m.pos, 2, -1.8), -0.6); g.talk(fallen, cast, () => s.go(4)); }
        break;
      case 4: if (s.enter()) g.next(); break;
    }
  },
  /** How he fights: slowly, and it is enough. */
  giant(g, s, dt, steer) {
    const n = g.giant, m = g.m, dx = m.pos.x - n.pos.x, dz = m.pos.z - n.pos.z, d = Math.hypot(dx, dz);
    if (g.dialogue.active || g.film.on) return 0;
    n.daze = Math.max(0, (n.daze ?? 0) - dt); n.knees = n.daze > 0 ? Math.min(1, (n.knees ?? 0) + dt * 2) : Math.max(0, (n.knees ?? 0) - dt);
    if (n.daze > 0) return 0;
    s.throw -= dt;
    // The foot comes down: a red ring, and then the ground jumps.
    if (s.stomp > 0) {
      s.stomp -= dt; n.char.stamp = s.stomp > 0.25 ? 1 : 0;
      if (s.ring) s.ring.material.opacity = 0.35 + 0.4 * Math.abs(Math.sin(s.stomp * 9));
      if (s.stomp <= 0) {
        n.char.stamp = 0; const c = s.at; g.deeds.group.remove(s.ring); g.cam.shake = 1.6; g.audio.play('strike', 1, 0.35); g.audio.play('thud', 1, 0.3);
        for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, v = 8 + Math.random() * 9; g.fx.spawn('smoke', c.x, c.y + 0.3, c.z, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, 1.5, 1.4, 1.6); }
        const e = Math.hypot(m.pos.x - c.x, m.pos.z - c.z);
        if (e < 12.5 && m.pos.y < c.y + 1.4 && m.mode !== 'air') { g.combat.hurt(17, V((m.pos.x - c.x) / (e || 1), 0, (m.pos.z - c.z) / (e || 1)), { harm: 17, push: 10 }, { mind: {} }); m.skid = 0.4; }
        s.throw = Math.max(s.throw, 1.4);
      }
      return 0;
    }
    if (d < 17) {
      s.stomp = 1.35; s.at = onGround(g, n.pos.x + (dx / d) * 6.5, n.pos.z + (dz / d) * 6.5);
      s.ring = new THREE.Mesh(new THREE.RingGeometry(12.0, 12.5, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a2a', transparent: true, opacity: 0.7, depthWrite: false })); s.ring.position.copy(s.at).y += 0.5; g.deeds.group.add(s.ring);
      g.audio.play('grunt', 1, 0.4); return 0;
    }
    if (s.throw < 0 && s.stage === 0 && d > 18) {
      s.throw = 3.2; const k = Math.random() < 0.5 ? 1 : 3;
      const size = k > 1 ? 2.2 : 3.6, harm = k > 1 ? 11 : 17, to = (i) => G(g, m.pos, (Math.random() - 0.5) * 4 + m.vel.x + (i ? (i - 1.5) * 11 : 0), (Math.random() - 0.5) * 4 + m.vel.z);
      pitchStone(g, n, () => to(0), { size, harm, len: 1.3, more: (p) => { for (let i = 1; i < k; i++) hurl(g, p.clone().add(V((i - 1.5) * 4, 0, 0)), to(i), { size, harm }); } });
      g.audio.play('grunt', 1, 0.45);
    } else if (s.throw < 0) { s.throw = 4.5; s.rush = 2.2; g.audio.play('roar', 1, 0.45); }
    s.rush = Math.max(0, (s.rush ?? 0) - dt);
    // Back over his own dead he does not go; nor into the sea.
    const v = s.rush > 0 ? 8 : 3.2;
    return steer(V(m.pos.x, 0, m.pos.z), v) ? v : 0;
  },
  checkpoint(g, n) {
    g.hud.gauge(null); g.m.locked = false; g.bow.off = false; g.bow.marks.length = 0; g.deeds.tasks.length = 0;
    const q = g.giant; if (!q || q.hp <= 0) return false;
    q.hp = 60; q.knees = 0; q.daze = 0; q.char.stamp = 0; q.place(F(g, 6, 0), Math.PI);
    g.m.place(F(g, 70, 0), 0);
    return n === 1 ? 1 : false;
  },
  end(g) { g.hud.gauge(null); g.m.locked = false; g.bow.off = false; g.combat.boss = null; g.cam.cinematic = null; },
};

// ------------------------------------------------------------ Indrajit
const ID = say('Indrajit');
const snakes = [
  N('Indrajit fought from inside a cloud. His arrows turned to serpents in the air, and wound themselves about the two brothers until neither could move a finger.'),
];
const freed = [
  L('I could hear all of you. I could not open my eyes.', 'wonder open'),
  R('Who was that? He touched my face as my father used to.', 'wonder open'),
  B('Garuḍa, whom every serpent is afraid of. But listen: there is no time. Indrajit is in the grove of Nikumbhilā, pouring oil on a fire. If he finishes, nobody will ever see him again, and nobody will ever beat him.', 'fear point'),
  L('Let me go.', 'resolve fist'),
  pick('Lakṣmaṇa',
    { text: 'You have carried this for thirteen years, brother. Let me carry him.', how: 'tender open' },
    { text: 'He has shot at us from behind clouds for three days. I should like to see his face.', how: 'angry fist' }),
  R('Go, then. Come back. That is an order.', 'fear heart'),
];
const altarTalk = [
  ID('Uncle! You brought him here? You ate at our table. You taught me to tie my shoe. What sort of man sells his own blood?', 'angry point'),
  B('One who asked you all to stop, and was kicked for it.', 'sad open'),
  L('You have a habit of not being where one looks. Stand still for once.', 'stern point'),
  ID('For once, then.', 'proud nod'),
];
const afterDuel = [
  N('The birds had been silent for three days. One of them tried a note, to see if it was true.'),
  L('He was very good. I should like somebody to know that I said so.', 'sad open'),
  R('Sit down. You have eleven arrows in you. Sit down, Lakṣmaṇa! What would I have told our mother?', 'fear open'),
  pick('Lakṣmaṇa',
    { text: 'That I came back. It was an order.', how: 'joy open' },
    { text: 'I counted nine.', how: 'joy open' }),
];
const GROVE_GUARD = [{ title: 'The guard of the altar', men: 6, most: 4, at: 3, hp: 3, skill: 0.25 }];

const indrajitChapter = {
  id: 'indrajit', as: 'Lakṣmaṇa', music: 'night', needs: ['rama', 'lakshmana', 'vibhishana', 'guard'], setu: 9,
  title: 'The Archer Nobody Saw',
  line: 'He had once tied up the king of the gods, and led him home on a rope.',
  close: 'Rāvaṇa had other sons. He could not remember, that evening, what any of them were called.',
  sky: 'thunder',
  clock: [17.4, 4800],
  start(g) {
    be(g, 'lakshmana', 'Lakṣmaṇa'); siege(g, F);
    g.m.place(F(g, 70, 1.2), 0); g.cam.yaw = Math.PI;
    g.brother = g.cast.add('rama', { at: F(g, 70, -1.4), yaw: 0, name: 'Rāma' });
    g.friend = g.cast.add('vibhishana', { at: F(g, 74, 5), yaw: 0, name: 'Vibhīṣaṇa' });
    g.nik = nikumbhila(g);
  },
  update(g, s) {
    const m = g.m, cast = { 'Rāma': g.brother, 'Vibhīṣaṇa': g.friend }, K = g.nik;
    switch (s.i) {
      case 0:
        if (s.enter()) {
          g.goal('Arrows from a cloud', '');
          const c = m.pos.clone().lerp(g.brother?.pos ?? m.pos, 0.5), rope = coils(g, [() => m.pos, () => g.brother?.pos ?? m.pos]);
          let bird = null;
          m.locked = true;
          g.film.play([
            { t: 3.2, say: ['', snakes[0][1]], start: () => { g.audio.play('roar', 0.7, 0.7); }, each: (_, k, dt) => { if (Math.random() < dt * 16) { const to = V(c.x + (Math.random() - 0.5) * 5, c.y + 0.6 + Math.random(), c.z + (Math.random() - 0.5) * 4); g.deeds.shoot(to.clone().add(V(-14 + Math.random() * 4, 44, 26)), to, { speed: 58, glow: true, then: (d, p) => g.fx.burst('spark', p, 8, 4, 0.4, 0.12, 1) }); } rope.wrap(ease(clamp((k - 0.35) * 1.7, 0, 1))); }, cam: (k) => ({ pos: c.clone().add(V(3.6 - k, 1.4, 5.4 - k)), look: c.clone().add(V(0, 1.2, 0)), fov: 46 }) },
            { t: 2.6, start: () => { if (g.brother) { g.brother.knees = 1; } }, each: (_, k) => { rope.wrap(1); g.deeds.kneel = 0.9 * ease(k); }, cam: (k) => ({ pos: c.clone().add(V(2.2, 1.9 - k * 0.6, 3.2)), look: c.clone().add(V(0, 0.9, 0)), fov: 42 }) },
            { t: 3.6, say: ['', 'Then a wind came over the sea, and the serpents lifted their heads.'], start: () => { bird = new Beast(g, 'garuda', { at: c.clone().add(V(20, 46, -70)), yaw: 0, scale: 7.5, tint: '#fff4e0', metal: 0.12, rough: 0.42, glow: '#4a2606', glowing: 0.22 }); bird.beat = 1; bird.pace = 0.32; g.audio.play('conch', 0.9, 1.2); }, each: (_, k) => { g.deeds.kneel = 0.9; g.weather.over = Math.min(g.weather.over, 1 - 0.8 * ease(clamp(k * 1.5, 0, 1))); bird.pos.lerpVectors(c.clone().add(V(20, 46, -70)), c.clone().add(V(0, 7.4, -7)), ease(k)); bird.yaw = Math.atan2(c.x - bird.pos.x, c.z - bird.pos.z); bird.pitch = 0.35 * (1 - k) - 0.2; rope.wrap(1 - ease(clamp(k * 2.6 - 1.5, 0, 1)), true); if (k > 0.7) for (let i = 0; i < 3; i++) g.fx.spawn('spark', c.x + (Math.random() - 0.5) * 7, c.y + Math.random() * 3, c.z + (Math.random() - 0.5) * 7, 0, 1, 0, 1.6, 0.16); }, cam: (k) => ({ pos: c.clone().add(V(-3.4, 1.0, 7.5)), look: bird?.pos.clone().lerp(c, 0.35) ?? c, fov: 58 }) },
            { t: 2.6, start: () => { rope.off(); if (g.brother) g.brother.knees = 0; }, each: (_, k) => { g.weather.over = 0.2; g.deeds.kneel = 0.9 * (1 - ease(clamp(k * 2, 0, 1))); bird.pos.y = c.y + 7.4 + Math.sin(k * 5) * 0.4 + 40 * k * k * k; bird.pitch = -0.2 - 0.4 * k; }, cam: (k) => ({ pos: c.clone().add(V(4.6, 1.8, 7)), look: c.clone().add(V(0, mix(2.6, 6, k), -4)), fov: 56 }), end: () => { if (bird) { bird.herd.mesh.visible = false; bird.gone(); } } },
          ], () => { g.deeds.kneel = 0; m.locked = false; s.free = true; }, { who: [g.brother] });
        }
        if (s.free && !s.talked) { s.talked = true; rama(g); g.talk(freed, cast, () => { g.checkpoint = 1; s.go(1); }); }
        break;
      case 1:
        if (s.enter()) { g.goal('To the grove of Nikumbhilā', 'Vibhīṣaṇa knows the way. Look for the fire.', K, 'The altar'); }
        along(g, g.friend, 2.2, 1.6);
        if (m.pos.distanceTo(K) < 34) { g.checkpoint = 2; s.go(2); }
        break;
      case 2:
        if (s.enter()) {
          g.goal('Break the guard of the altar', '', K, 'The altar'); g.hud.setStrip(BOW); g.audio.music('havoc'); g.combat.felled = 0;
          if (!g.priest || !g.cast.list.includes(g.priest)) { g.priest = g.cast.add('guard', { at: G(g, K, 0, 3.6), yaw: Math.PI, scale: 1.3, name: 'Indrajit', hp: 26, peace: true, dye: '#6a1a3a', big: true }); g.priest?.char.bare(); }
          s.waves = new Waves(g, GROVE_GUARD, () => { const a = Math.atan2(m.pos.x - K.x, m.pos.z - K.z) + (Math.random() - 0.5) * 1.6; return G(g, K, Math.sin(a) * 9, Math.cos(a) * 9); });
        }
        if (g.priest) { g.priest.yaw = Math.atan2(K.x - g.priest.pos.x, K.z - g.priest.pos.z); }
        // The guard is falling; and the fire is climbing.
        if (Math.random() < g.dt * 30) g.fx.spawn('ember', K.x + (Math.random() - 0.5) * 2, K.y + 1, K.z + (Math.random() - 0.5) * 2, 0, 3, 0, 2, 0.12);
        if (s.waves.update(g.dt) === 'done') { g.checkpoint = 3; s.go(3); }
        break;
      case 3:
        if (s.enter()) {
          g.goal('Indrajit', ''); const n = g.priest; if (!n) { s.go(5); break; }
          const f = m.pos.clone().sub(K).setY(0).normalize(); m.place(G(g, K, f.x * 9, f.z * 9), Math.atan2(-f.x, -f.z)); g.friend?.place(G(g, K, f.x * 9.6 + f.z * 2, f.z * 9.6 - f.x * 2), Math.atan2(-f.x, -f.z)); n.place(G(g, K, f.x * 4.4, f.z * 4.4), Math.atan2(f.x, f.z));
          g.talk(altarTalk, { 'Indrajit': n, 'Vibhīṣaṇa': g.friend }, () => s.go(4));
        }
        break;
      case 4: {
        const n = g.priest;
        if (s.enter()) {
          g.goal('Shoot down Indrajit', 'He vanishes. Watch for the dust at his feet, and be ready when he comes back.'); g.hud.setStrip(BOW);
          n.peace = false; n.spare = true; n.hp = n.full = 26; g.combat.boss = n; g.friend?.walkTo(G(g, K, 22, 16), 5);
          new Duel(g, n, { center: K, r0: 7, r: 17, rate: 1.5, volley: 3, harm: 6, speed: 6.5, vanish: 7, glow: true });
        }
        g.target = n.veiled ? null : n.pos; g.targetLabel = 'Indrajit';
        if (n.hp < 13 && !s.half) { s.half = true; n.duel.rate = 1.1; n.duel.volley = 5; n.duel.vanish = 5; g.say('You are better than your brother. Do not tell him.', 'Indrajit', 4); g.checkpoint = 4; }
        if (n.hp <= 2.5 || n.hp <= 0) { n.peace = true; n.veiled = false; s.go(5); }
        break;
      }
      case 5: {
        const n = g.priest;
        if (s.enter()) {
          g.combat.boss = null; g.target = null; g.goal('', ''); m.locked = true; g.bow.off = true;
          if (!n || !g.cast.list.includes(n)) { s.hit = s.t; break; }
          n.pilot = () => 0; n.drawn = 0; n.hung = 0; n.behave = 'idle'; n.hp = Math.max(1, n.hp);
          // He shoots toward the low sun, and it lights his face; the altar is beside them.
          const f = U.uSunDir.value.clone().setY(0).normalize(), on = (d, w) => G(g, K, -f.x * d - f.z * (5.5 + w), -f.z * d + f.x * (5.5 + w)), yaw = Math.atan2(f.x, f.z);
          m.place(on(6, 0), yaw); n.place(on(0.2, 0), yaw + Math.PI); g.friend?.place(on(9, -2.5), yaw);
          n.root.position.copy(n.pos); n.root.updateMatrixWorld(true);
          const T = head(n), from = me(g), dir = T.clone().sub(from).normalize(), r = V(dir.z, 0, -dir.x); let a = null, hit = false;
          g.film.play([
            { t: 4.4, say: ['Lakṣmaṇa', 'If my brother has never told a lie, and never broken his word, then let this arrow find him.'], each: (_, k, dt) => { g.hero.char.pose.draw = g.bow.k = ease(clamp(k * 3, 0, 1)); g.hero.char.pull = ease(clamp(k * 1.6, 0, 1)); g.hero.char.loosed = false; if (Math.random() < dt * 50 * k) g.fx.spawn('ember', from.x + dir.x * 0.6 + (Math.random() - 0.5) * 0.6, from.y + (Math.random() - 0.5) * 0.4, from.z + dir.z * 0.6 + (Math.random() - 0.5) * 0.6, 0, 0.5, 0, 0.7, 0.04); }, cam: (k) => ({ pos: from.clone().addScaledVector(dir, 1.4 - 0.3 * k).addScaledVector(r, 0.9).add(V(0, 0.08, 0)), look: from.clone().add(V(0, 0.12, 0)), fov: mix(38, 30, k), blur: 0.6 }) },
            { t: 1.6, start: () => { a = g.deeds.shoot(from, T, { speed: from.distanceTo(T) / 1.1, big: 2, glow: true, then: (d, p) => { hit = true; g.flash = 0.6; g.audio.play('strike', 1, 0.6); g.audio.play('cry', 1, 0.8); g.combat.blood.spray(p, d, 0.9, 1.4); n.hp = 0; n.lies = 1e9; n.fling(d.clone().multiplyScalar(5).setY(2), p); } }); g.audio.play('whip', 1, 0.8); }, until: () => hit, each: () => { g.hero.char.loosed = true; }, cam: () => { const p = a?.o.position ?? from; return { pos: p.clone().addScaledVector(dir, -1.5).addScaledVector(r, 0.6).add(V(0, 0.3, 0)), look: p.clone().addScaledVector(dir, 2), fov: 56, solid: false }; } },
            threeSides(g, { at: () => n.char.ragdoll?.pt.chest.p.clone() ?? T.clone(), dir, size: 1.3, title: 'Indrajit is no more' }),
            { t: 3.2, start: () => { g.might.hold(1.4, 0.25); }, each: () => { g.hero.char.pose.draw = g.bow.k = 0; }, cam: (k) => ({ pos: n.pos.clone().addScaledVector(r, -4.2).add(V(0, 1.8, 0)), look: n.pos.clone().add(V(0, 0.8, 0)), fov: 46 }) },
          ], () => { s.hit = s.t; }, { who: [n] });
        }
        if (s.hit && !s.talked && s.t > s.hit + 0.2) {
          s.talked = true; m.locked = false; g.audio.music('dawn'); g.hud.fadeTo(true); s.fade = s.t;
        }
        if (s.fade && s.t > s.fade + 1 && !s.set) { s.set = true; const p = F(g, 70, 1); m.place(p, 0); g.cam.yaw = Math.PI; rama(g); g.friend?.place(G(g, p, 2.4, 1.8), -2.2); }
        if (s.set && s.t > s.fade + 1.8 && !s.end) { s.end = true; g.hud.fadeTo(false); g.talk(afterDuel, cast, () => s.go(6)); }
        break;
      }
      case 6: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    g.m.locked = false; g.bow.off = false; g.deeds.tasks.length = 0;
    for (const q of [...g.cast.list]) if (q.kind === 'guard') g.cast.remove(q);
    g.priest = null; g.combat.boss = null;
    if (n === 1) { g.m.place(F(g, 70, 1.2), 0); return 1; }
    const K = g.nik, p = G(g, K, 0, -24); g.m.place(p, 0); g.friend?.place(G(g, p, 2, -1), 0);
    if (n >= 3) { g.priest = g.cast.add('guard', { at: G(g, K, 0, -4), yaw: Math.PI, scale: 1.3, name: 'Indrajit', hp: 26, big: true, dye: '#6a1a3a' }); g.priest?.char.bare(); return 4; }
    return 2;
  },
  end(g) { g.m.locked = false; g.bow.off = false; g.combat.boss = null; },
};
const rama = (g) => { g.deeds.kneel = 0; const m = g.m; g.brother?.place(G(g, m.pos, -1.9, 1.4), Math.PI - 0.8); if (g.brother) g.brother.knees = 0; };

/** Level ground outside the wall for the altar of Nikumbhilā, among trees. */
function nikumbhila(g) {
  let best = null, bs = 1e9;
  for (let a = 0.5; a < 1.5; a += 0.06) for (let r = LANKA.wallR + 70; r < LANKA.wallR + 190; r += 10) {
    const x = Math.sin(a) * r, z = -Math.cos(a) * r, h = heightAt(x, z); let s = Math.abs(r - LANKA.wallR - 110) * 0.02;
    for (let i = 0; i < 8; i++) { const b = i * 0.785; for (const q of [8, 16]) s += Math.abs(heightAt(x + Math.cos(b) * q, z + Math.sin(b) * q) - h); }
    if (h > 6 && s < bs) { bs = s; best = V(x, h, z); }
  }
  const p = onGround(g, best.x, best.z);
  g.deeds.put('altar', p.clone().add(V(0, -0.1, 0)), { s: 0.9 });
  g.deeds.burn(p.clone().add(V(0, 0.7, 0)), 2.6);
  return p;
}

/** Serpents about whoever stands there: coils that close, and let go. */
function coils(g, who) {
  // Scales: a small lozenge pattern, dark along the back.
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#4b5233'; x.fillRect(0, 0, 64, 64);
  for (let j = 0; j < 9; j++) for (let i = -1; i < 9; i++) { const u = i * 8 + (j % 2) * 4, v = j * 8; x.fillStyle = v > 14 && v < 40 ? ((i + j) % 5 < 2 ? '#1b1d12' : '#33371f') : v > 48 ? '#a29668' : '#565c38'; x.beginPath(); x.moveTo(u + 4, v - 0.5); x.lineTo(u + 7.6, v + 4); x.lineTo(u + 4, v + 8.5); x.lineTo(u + 0.4, v + 4); x.fill(); }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.repeat.set(34, 1);
  const mat = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.2, roughness: 0.34, metalness: 0.05 }), made = [];
  for (const at of who) for (let q = 0; q < 3; q++) { const o = new THREE.Group(); g.deeds.group.add(o); made.push({ at, o, q, last: -1 }); }
  // How far from his middle the body's skin is, u of the way up.
  const girth = (h) => 0.17 + 0.075 * smoothstep(0.7, 1.02, h) - 0.02 * smoothstep(1.12, 1.4, h) + 0.05 * smoothstep(0.5, 0.05, h);
  const drop = (o) => o.traverse((m) => { m.geometry?.dispose(); });
  const build = (c, k) => {
    if (Math.abs(k - c.last) < 0.03 && k < 1) return;
    if (k === c.last) return;
    c.last = k; drop(c.o); c.o.clear();
    if (k < 0.02) return;
    const P = [], n = 110, turns = [3.2, 2.6, 3.6][c.q] * k, up = c.q === 1 ? -1 : 1, lo = [0.08, 0.5, 0.75][c.q], hi = [0.95, 1.38, 1.46][c.q];
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = up * u * turns * 6.28 + c.q * 2.3, h = lo + (hi - lo) * u * (0.25 + 0.75 * k) + 0.075 * Math.sin(a * 1.0 + c.q * 2) + 0.03 * Math.sin(u * 17 + c.q), loose = 1 - k;
      const r = girth(h) + 0.035 + (i % 2 ? 0 : 0.002) + loose * 0.3, tip = u > 0.93 ? (u - 0.93) * 2.2 : 0;
      P.push(V(Math.cos(a) * (r + tip) * 1.14, h + tip * 0.6, Math.sin(a) * (r + tip) * 0.92));
    }
    const curve = new THREE.CatmullRomCurve3(P), geo = new THREE.TubeGeometry(curve, 190, 0.036, 9), pos = geo.attributes.position, mid = V(0, 0, 0), e = V(0, 0, 0);
    // Thin at the tail, thick in the middle, narrow at the neck.
    for (let i = 0; i <= 190; i++) { const u = i / 190; curve.getPointAt(u, mid); const w = 0.25 + 0.95 * smoothstep(0, 0.3, u) - 0.35 * smoothstep(0.86, 0.98, u); for (let j = 0; j <= 9; j++) { const q = i * 10 + j; e.fromBufferAttribute(pos, q).sub(mid).multiplyScalar(w).add(mid); pos.setXYZ(q, e.x, e.y, e.z); } }
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true;
    const t = curve.getPointAt(1), d = curve.getTangentAt(1), hd = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10).scale(0.85, 0.52, 1.5), mat); skull.castShadow = true;
    const eye = new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#c05a00', emissiveIntensity: 0.8, roughness: 0.2 });
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), eye); b.position.set(s * 0.034, 0.013, 0.036); hd.add(b); }
    hd.add(skull); hd.position.copy(t).addScaledVector(d, 0.05); hd.lookAt(hd.position.clone().add(d)); 
    c.o.add(m, hd);
  };

  return { wrap(k, slip) { for (const c of made) { c.o.position.copy(c.at()); if (slip) c.o.position.y -= (1 - k) * 0.6; build(c, k); } }, off() { for (const c of made) { drop(c.o); g.deeds.group.remove(c.o); } map.dispose(); mat.dispose(); } };
}

// ------------------------------------------------------------ the last day
const lastDay = [
  N('There was nobody left to send. On the last day Rāvaṇa came out himself, standing up in his chariot, and the ground shook as it used to shake when he was young.'),
  RV('Ten times I have cut the string of my own life to please the gods. I will not beg it now from a man who walks about in bark.', 'proud fist'),
  R('Nobody asked you to beg. You were only asked to give back what was not yours.', 'stern open'),
  RV('It is too late for that.', 'angry shake'),
  R('Yes. I am sorry for it.', 'sad nod'),
];
const matali = [
  N('Then light fell on the field, and with it, down a road of air, came a chariot with two white horses.'),
  say('Mātali')('Indra sends you this, and me to drive it. The gods say that it is not a fair fight, one man on foot. Get up, Rāma! I have wanted to see this for a very long time.', 'joy open'),
  pick('Rāma',
    { text: 'Drive close to him. I should like to look him in the eye.', how: 'resolve nod' },
    { text: 'Keep the sun out of my eyes, and I will do the rest.', how: 'warm nod' }),
];
const wilt = [
  N('As often as a head fell another stood in its place, laughing. A hundred he had cut off, and there was no end to them. The sun stood still to watch.'),
  say('Mātali')('Why do you fight him as if you did not know? You have the arrow. You have had it since you were a boy in the forest. Remember!', 'plead open'),
];
const peace = [
  N('Mandodarī came out through the gate with her hair unbound, and sat down on the ground, and took his head in her lap.'),
  B('He was my brother. But I cannot light a fire for such a man.', 'sad shake'),
  R('Hatred ends with death. He is my brother now, as much as yours. Give him the fire of a king.', 'tender open'),
];
const tellSita = [
  H('Mother, it is finished. Rāvaṇa is dead. Rāma is well, and Lakṣmaṇa, and he has sent me first, so that you should not wait a moment longer than you must.', 'joy namaste'),
  N('Sītā opened Her mouth, and could not speak.'),
  S('I was looking for something to give you, Hanumān. There is no gold or jewel, and no kingdom in the three worlds, that is worth what you have just said.', 'joy heart'),
  S('I should like to see my husband now.', 'tender open'),
];
const fireTalk = [
  N('She came between the ranks of the vānaras, and they all stood on their toes. And Rāma looked at the ground.'),
  R('I have done what I had to do. You lived a year in his house. People will talk. You are free to go wherever you like.', 'sad open'),
  N('He said it as a man reads out something he has been given to read. His face was quite white.'),
  S('Is that what people will say? Then let them see. Lakṣmaṇa, build me a fire.', 'stern open'),
  S('If my heart has never once gone away from Rāma, then you, who see everything, look after me.', 'calm namaste'),
];
const agni = [
  say('Agni')('Take her. There is no fault in her. She came into my fire, and I was the one who was made clean.', 'tender open'),
  R('I never doubted it. Not for one breath. But I wanted nobody in the world to be able to say a word against her, ever.', 'sad plead'),
  S('You might have told me.', 'tender open'),
  pick('Rāma',
    { text: 'You would have forbidden it.', how: 'tender open' },
    { text: 'I know. I shall be sorry for it as long as I live.', how: 'sad heart' }),
  N('She looked at him for some time. Then she took his hand; and what had been parted for a year was whole again.'),
  R('Fourteen years end tomorrow. If I am one day late, my brother Bharata has sworn to walk into the fire. Hanumān, go ahead of us. Tell him we are coming home.', 'plead open'),
];

/** A war chariot with two horses, driven round a ring. */
class Car {
  constructor(g, { tint = '#ffffff', horse = '#ffffff', s = 1.15 } = {}) {
    this.g = g; this.s = s; this.o = g.deeds.put('chariot', V(0, 0, 0), { s });
    this.pair = [-1, 1].map(() => new Beast(g, 'horse', { tint: horse, scale: 1.15 }));
    this.pos = V(0, 0, 0); this.yaw = 0; this.pitch = 0; void tint;
  }
  put(p, yaw) { this.pos.copy(p); this.yaw = yaw; this.o.position.copy(p); this.o.rotation.set(0, yaw, 0); for (const [i, b] of this.pair.entries()) { const q = this.at((i ? 1 : -1) * 0.52, 0, 2.6); q.y = onGround(this.g, q.x, q.z).y - 0.1; b.pos.copy(q); b.yaw = yaw; } }
  /** On to p at v. */
  drive(p, yaw, dt) {
    const g = this.g, v = this.pos.distanceTo(p) / Math.max(dt, 1e-3);
    const f = V(Math.sin(yaw), 0, Math.cos(yaw)), a = onGround(g, p.x + f.x * 1.4, p.z + f.z * 1.4).y, b = onGround(g, p.x - f.x * 1.4, p.z - f.z * 1.4).y;
    this.pos.set(p.x, this.pos.y ? this.pos.y + ((a + b) / 2 - 0.1 - this.pos.y) * Math.min(1, dt * 10) : (a + b) / 2, p.z); this.yaw = yaw; this.pitch = Math.atan2(b - a, 2.8);
    this.o.position.copy(this.pos); this.o.rotation.set(this.pitch, yaw, Math.sin(this.g.story.steps.t * 17) * 0.006 * Math.min(1, v / 8), 'YXZ');
    for (const [i, h] of this.pair.entries()) { const q = this.at((i ? 1 : -1) * 0.52, 0, 2.7 + (i ? 0.06 : 0)); q.y = onGround(g, q.x, q.z).y - 0.1; h.pos.copy(q); h.yaw = yaw; h.pitch = this.pitch; }
    if (Math.random() < dt * v * 2.2) { const q = this.at((Math.random() < 0.5 ? 1 : -1) * 1.0, 0.1, -0.4); g.fx.spawn('smoke', q.x, q.y, q.z, -f.x * 2, 0.9, -f.z * 2, 1.5, 0.7, 1.2); }
  }
  at(x, y, z) { return V(x, y, z).multiplyScalar(this.s).applyAxisAngle(V(0, 1, 0), this.yaw).add(this.pos); }
  gone() { this.g.deeds.group.remove(this.o); for (const h of this.pair) { h.herd.mesh.visible = false; h.gone(); } }
}
const FLOOR = 0.94;

const lastChapter = {
  id: 'last', as: 'Rāma', music: 'havoc', needs: ['rama', 'lakshmana', 'vibhishana', 'ravana', 'sita', 'citizen', 'vanara', 'mandodari'], setu: 9,
  title: 'The Last Day',
  line: 'As the sky is like nothing but the sky, and the sea like nothing but the sea, that fight was like nothing but itself.',
  close: 'Vibhīṣaṇa was king of Laṅkā; and in the morning they would all go home.',
  clock: [11, 4800],
  start(g) {
    be(g, 'rama', 'Rāma'); siege(g, F); g.combat.max = g.combat.health = 80;
    g.mid = F(g, 46, 0); g.m.place(F(g, 66, 0), 0); g.cam.yaw = Math.PI;
    g.brother = g.cast.add('lakshmana', { at: F(g, 69, 3), yaw: 0, name: 'Lakṣmaṇa' });
    g.friend = g.cast.add('vibhishana', { at: F(g, 70, -3), yaw: 0, name: 'Vibhīṣaṇa' });
    g.king = g.cast.add('ravana', { at: F(g, 26, 0), yaw: Math.PI, name: 'Rāvaṇa', scale: 1.5, hp: 24, big: true, peace: true });
    if (g.king) g.king.full = 24;
    g.car = new Car(g, { horse: '#4a3830', s: 1.7 });
    this.board(g, F(g, 26, 0), Math.PI);
  },
  /** Rāvaṇa up in his chariot. */
  board(g, p, yaw) { g.car.put(p, yaw); const n = g.king; stow(n, g.car.at(0, FLOOR - 0.02, -0.1), yaw); },
  /** Where on the ring: a, the angle; lane out from its middle line. */
  ring(g, a, lane = 0) { return onGround(g, g.mid.x + Math.sin(a) * (27 + lane), g.mid.z + Math.cos(a) * (18 + lane * 0.8)); },
  update(g, s) {
    const m = g.m, n = g.king, dt = g.dt, cast = { 'Rāvaṇa': n, 'Lakṣmaṇa': g.brother, 'Vibhīṣaṇa': g.friend };
    if (!n) { if (!s.no) { s.no = true; g.next(); } return; }
    // Rāvaṇa's side of it: round the ring, and shooting.
    const drive = (v) => {
      g.ra = (g.ra ?? Math.PI) + dt * v; const p = this.ring(g, g.ra, Math.sin(g.ra * 3) * 2), q = this.ring(g, g.ra + 0.05, Math.sin((g.ra + 0.05) * 3) * 2);
      g.car.drive(p, Math.atan2(q.x - p.x, q.z - p.z), dt); stow(n, g.car.at(0, FLOOR - 0.02, -0.1), n.yaw, 'idle', n.hp > 0 && !n.peace ? 'chase' : 'ride');
      n.aimed = Math.atan2(m.pos.x - n.pos.x, m.pos.z - n.pos.z);
    };
    const shoot = (rate, volley, harm) => {
      s.w = (s.w ?? 1.6) - dt; n.drawn = s.w < 0.9 ? 1 : 0; n.yaw += angleDelta(n.yaw, n.aimed) * Math.min(1, dt * 7); n.char.pull = clamp(1 - s.w, 0, 1); n.char.loosed = false;
      if (s.w < 0) { s.w = rate * (0.8 + Math.random() * 0.4); n.char.loosed = true; const f = V(Math.sin(n.yaw), 0, Math.cos(n.yaw)); for (let i = 0; i < volley; i++) shaft(g, n.pos.clone().add(V(f.x * 1.2 + f.z * (i - (volley - 1) / 2) * 0.5, 2.3, f.z * 1.2 - f.x * (i - (volley - 1) / 2) * 0.5)), { harm, glow: Math.random() < 0.4, speed: 42, spread: 0.6 + volley * 0.3, lead: 0.5 * Math.random(), big: 1.6 }); }
    };
    switch (s.i) {
      case 0:
        if (s.enter()) { g.goal('The last day', ''); n.char.takeBow(); }
        this.board(g, F(g, 26, 0), Math.PI); g.ra = Math.PI;
        if (s.t > 0.8 && !s.talked) { s.talked = true; if (g.checkpoint) s.go(1); else g.talk(lastDay, cast, () => { g.checkpoint = 1; s.go(1); }); }
        break;
      case 1:
        if (s.enter()) {
          g.goal('Fight Rāvaṇa', 'He circles you in his chariot. Shoot, and keep moving.'); g.hud.setStrip(BOW);
          n.peace = false; n.spare = true; n.hp = n.full = 24; n.pilot = () => 0; g.combat.boss = n; g.brother?.walkTo(F(g, 86, 9), 5); g.friend?.walkTo(F(g, 86, -9), 5); g.audio.play('conch', 1, 0.8);
        }
        drive(0.30); shoot(2.3, 2, 6);
        if (n.hp <= 14) { n.hp = 14; n.peace = true; n.drawn = 0; g.combat.boss = null; g.checkpoint = 2; s.go(2); }
        break;
      case 2:
        // Indra's chariot.
        if (s.enter()) {
          g.goal('', ''); m.locked = true; const p = onGround(g, m.pos.x, m.pos.z), C = (g.mine = new Car(g, { horse: '#ffffff' })), from = p.clone().add(V(-46, 34, -26)), to = p.clone().add(V(2.6, 0, 0.6)), yaw = 1.9;
          g.driver = g.cast.add('citizen', { at: to, yaw, name: 'Mātali', dye: '#e8c87a', peace: true });
          const seat = () => stow(g.driver, C.at(-0.42, FLOOR, 0.35), C.yaw);
          g.film.play([
            { t: 3.4, start: () => { g.audio.play('conch', 0.8, 1.4); g.audio.play('bell', 0.6, 1); g.flash = 0.35; }, each: (_, k) => { const q = from.clone().lerp(to, ease(k)); q.y = Math.max(q.y, onGround(g, q.x, q.z).y - 0.1); C.put(q, Math.atan2(to.x - from.x, to.z - from.z)); for (const h of C.pair) h.pos.y = q.y; seat(); for (let i = 0; i < 4; i++) g.fx.spawn('spark', q.x + (Math.random() - 0.5) * 3, q.y + Math.random() * 3, q.z + (Math.random() - 0.5) * 3, 0, 0, 0, 1.6, 0.16); }, cam: (k) => ({ pos: p.clone().add(V(4.4, 1.5, 4.6)), look: C.pos.clone().add(V(0, 1.6, 0)), fov: 50 }) },
          ], () => { C.put(to, yaw); seat(); m.locked = false; g.talk(matali, { 'Mātali': g.driver }, () => s.go(3)); }, { who: [g.driver] });
        }
        drive(0.05); n.drawn = 0;
        break;
      case 3: {
        // Chariot against chariot. A and D steer; the bow is his.
        if (s.enter()) {
          g.goal('Rāma and Rāvaṇa', '<kbd>A</kbd> <kbd>D</kbd> steer out of the way of his arrows. Shoot when you bear on him.'); g.hud.setStrip(BOW);
          if (!g.mine) { g.mine = new Car(g); g.driver = g.cast.add('citizen', { at: m.pos, name: 'Mātali', dye: '#e8c87a', peace: true }); }
          g.pa = (g.ra ?? 0) + Math.PI; s.lane = s.lv = 0; n.peace = false; n.spare = true; n.hp = n.full = 16; n.pilot = () => 0; g.combat.boss = n; s.heads = g.heads ?? 0; m.setMode('ground'); m.locked = true;
          g.audio.play('conch', 1, 1); g.combat.health = g.combat.max;
        }
        const C = g.mine; drive(0.27 + 0.05 * s.heads); shoot(2.0 - 0.3 * s.heads, 3 + s.heads, 6);
        const f = V(Math.sin(C.yaw), 0, Math.cos(C.yaw)), side = V(Math.cos(g.cam.yaw), 0, -Math.sin(g.cam.yaw)).dot(V(f.z, 0, -f.x)) >= 0 ? 1 : -1;
        s.lv += ((g.input.move.x ?? 0) * side * 9 - s.lv) * Math.min(1, dt * 4); s.lane = clamp(s.lane + s.lv * dt, -6, 7);
        g.pa += dt * (0.27 + clamp(angleDelta(g.pa, g.ra + Math.PI) * 0.4, -0.12, 0.2));
        const p = this.ring(g, g.pa, s.lane), q = this.ring(g, g.pa + 0.05, s.lane + s.lv * 0.1), was = C.pos.clone();
        C.drive(p, Math.atan2(q.x - p.x, q.z - p.z), dt);
        m.pos.copy(C.at(0.25, FLOOR, -0.25)); m.vel.copy(C.pos).sub(was).multiplyScalar(1 / Math.max(dt, 1e-3)).setY(0); m.mode = 'ground'; m.locked = true; g.bow.aboard = true;
        if (!g.bow.k || g.bow.k < 0.1) m.heading = Math.atan2(n.pos.x - m.pos.x, n.pos.z - m.pos.z);
        stow(g.driver, C.at(-0.42, FLOOR, 0.35), C.yaw);
        g.target = n.pos; g.targetLabel = 'Rāvaṇa';
        if (n.hp <= 0.5 && !g.film.on) {
          // It falls; and there it is again.
          s.heads++; g.heads = s.heads; g.checkpoint = 3; n.hp = 1;
          const h = head(n), d = h.clone().sub(m.pos).setY(0).normalize();
          g.flash = 0.7; g.audio.play('strike', 1, 0.7); g.combat.blood.spray(h, d, 0.8, 1.2); g.cam.shake = 1; g.might.hold(0.9, 0.2);
          for (let i = 0; i < 50; i++) { const a = Math.random() * 6.28; g.fx.spawn('ember', h.x, h.y, h.z, Math.cos(a) * 3, Math.random() * 4, Math.sin(a) * 3, 1, 0.12); }
          g.audio.play('roar', 1, 0.7); n.char.act.flash = 'roar';
          if (s.heads >= 3) { n.peace = true; g.combat.boss = null; g.checkpoint = 4; s.go(4); break; }
          n.hp = n.full = 15; g.combat.health = Math.min(g.combat.max, g.combat.health + 30);
          g.say(s.heads === 1 ? 'The head rolled in the dust, crown and all. And another stood in its place, laughing.' : 'Again it fell; and again. There was no end to them.', '', 5);
        }
        break;
      }
      case 4:
        if (s.enter()) {
          g.target = null; g.goal('', ''); m.locked = true; g.bow.off = true; n.drawn = 0; g.bow.aboard = false;
          const a = F(g, 62, 0), b = F(g, 34, 0); g.mine?.put(a, 0.0); g.car.put(b, Math.PI);
          this.board(g, b, Math.PI); m.pos.copy(g.mine ? g.mine.at(0.25, FLOOR, -0.25) : a); m.heading = 0;
          if (g.mine) stow(g.driver, g.mine.at(-0.42, FLOOR, 0.35), 0);
          g.talk(wilt, { 'Mātali': g.driver, 'Rāvaṇa': n }, () => { s.told = true; }, { overheard: false });
        }
        if (!s.told) break;
        if (!s.heft) {
          g.goal('The arrow that Brahmā made', 'Hold <kbd>F</kbd>, and let go inside the gold.'); const h = me(g);
          g.cam.cinematic = { pos: h.clone().add(V(1.15, 0.12, 1.5)), look: h.clone().add(V(0, 0.05, 0)), rate: 3, fov: 42, cut: true };
          s.heft = new Heft(g, [{ text: 'Hold <b>F</b>: the arrow of Brahmā', rise: 0.62, lo: 0.86, hi: 0.985, each: (k) => { s.k = k; } }]);
        }
        if (s.fired) break;
        g.hero.char.pose.draw = g.bow.k = 1; g.hero.char.pull = s.k ?? 0; g.hero.char.loosed = false;
        for (let i = 0; i < 4 * (s.k ?? 0); i++) { const p = me(g); g.fx.spawn(i % 2 ? 'spark' : 'ember', p.x + (Math.random() - 0.5) * 1.4, p.y + (Math.random() - 0.5), p.z + 0.5 + (Math.random() - 0.5) * 1.2, 0, 0.7, 0, 0.9, 0.06); }
        if (s.heft.update(dt)) {
          s.fired = true; g.hud.gauge(null); const from = me(g), T = n.pos.clone().add(V(0, 2.0, 0)), dir = T.clone().sub(from).normalize(), r = V(dir.z, 0, -dir.x); let a = null, hit = false;
          g.film.play([
            { t: 2.6, start: () => { a = g.deeds.shoot(from, T, { speed: from.distanceTo(T) / 1.9, big: 2.6, glow: true, then: (d, p) => { hit = true; g.flash = 0.9; g.cam.shake = 1.4; g.audio.play('strike', 1, 0.5); g.audio.play('cry', 1, 0.55); g.audio.music('sita'); n.hp = 0; n.lies = 1e9; n.behave = 'idle'; g.combat.blood.spray(p, d, 0.9, 1.4); n.char.wound?.(p, d, 0.16); n.fling(d.clone().multiplyScalar(6).setY(2.6), p); } }); g.audio.play('whip', 1, 0.6); }, until: () => hit, each: () => { g.hero.char.loosed = true; if (a && !hit) { const p = a.o.position; for (let i = 0; i < 5; i++) g.fx.spawn('spark', p.x, p.y + (Math.random() - 0.5) * 0.4, p.z, 0, 0, 0, 0.9, 0.18); } }, cam: (k) => { const p = a?.o.position ?? from; return { pos: p.clone().addScaledVector(dir, -1.7).addScaledVector(r, 0.7).add(V(0, 0.3, 0)), look: p.clone().addScaledVector(dir, 2), fov: 56, solid: false }; } },
            threeSides(g, { at: () => n.char.ragdoll?.pt.chest.p.clone() ?? T.clone(), dir, size: 1.6, title: 'The arrow of Brahmā' }),
            { t: 4.2, start: () => { g.might.hold(2, 0.25); }, each: () => { g.hero.char.pose.draw = g.bow.k = 0; petals(g, 30); }, cam: (k) => ({ pos: n.pos.clone().addScaledVector(r, 6.5 - k).add(V(0, 2.4, 2)), look: n.pos.clone().add(V(0, 1.0, 0)), fov: 46 }) },
          ], () => { g.cam.cinematic = null; m.locked = false; g.bow.off = false; s.go(5); }, { who: [n] });
        }
        break;
      case 5:
        if (s.enter()) {
          g.checkpoint = 5; g.mine?.gone(); g.mine = null; if (g.driver) g.cast.remove(g.driver); m.place(F(g, 56, 0), 0); g.cam.yaw = Math.PI; g.cam.cut = true;
          g.friend?.place(F(g, 55, -2), 0.3); g.brother?.place(F(g, 57.4, 2.2), 0);
          const c = n.char.ragdoll?.pt?.chest?.p ?? n.pos; g.widow = g.cast.add('mandodari', { at: onGround(g, c.x + 1.0, c.z - 0.6), yaw: 2.2, name: 'Mandodarī', clip: 'cry' });
        }
        petals(g, 20);
        if (s.t > 1.4 && !s.talked) { s.talked = true; g.talk(peace, cast, () => s.go(6)); }
        break;
      case 6:
        // Hanumān brings her the news; the player is himself again for it.
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1 && !s.set) {
          s.set = true; g.bow.lay(); g.self = 'Hanumān'; m.locked = false; g.audio.music('sita');
          for (const x of [...g.cast.list]) g.cast.remove(x); g.car.gone();
          g.sita = g.cast.add('sita', { at: g.P.sita, yaw: g.P.sitaYaw, clip: 'sit', name: 'Sītā' });
          const p = g.P.sita.clone().add(V(Math.sin(g.P.sitaYaw) * 2.6, 0.2, Math.cos(g.P.sitaYaw) * 2.6)); m.place(p, g.P.sitaYaw + Math.PI); g.cam.cut = true;
        }
        if (s.t > 1.8 && !s.talked) { s.talked = true; g.hud.fadeTo(false); g.talk(tellSita, { 'Sītā': g.sita }, () => s.go(7)); }
        break;
      case 7:
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1 && !s.set) {
          s.set = true; m.locked = false; be(g, 'rama', 'Rāma'); g.bow.off = true; for (const x of [...g.cast.list]) g.cast.remove(x);
          const o = (g.pyreAt = F(g, 62, 0)); g.clock = 17.2; m.place(G(g, o, 0, -4.6), 0); g.cam.yaw = Math.PI;
          g.sita = g.cast.add('sita', { at: G(g, o, 0.2, -1.9), yaw: Math.PI, name: 'Sītā' });
          g.brother = g.cast.add('lakshmana', { at: G(g, o, 3.6, -5.6), yaw: -0.9, name: 'Lakṣmaṇa' }); g.friend = g.cast.add('vibhishana', { at: G(g, o, -3.9, -5.9), yaw: 0.8, name: 'Vibhīṣaṇa' });
          for (let i = 0; i < 8; i++) { const a = -0.9 + i * 0.26 + (i > 3 ? 0.2 : 0); g.cast.add('vanara', { at: G(g, o, Math.sin(a) * 9, Math.cos(a) * 9), yaw: a + Math.PI, scale: 1.1, dye: ['#caa06a', '#8a5a3a', '#e0c080', '#5a4030'][i % 4] }); }
        }
        if (s.t > 1.8 && !s.talked) { s.talked = true; g.hud.fadeTo(false); g.talk(fireTalk, { 'Sītā': g.sita, 'Lakṣmaṇa': g.brother, 'Vibhīṣaṇa': g.friend }, () => s.go(8)); }
        break;
      case 8:
        // The fire, that did not burn her.
        if (s.enter()) {
          const o = g.pyreAt, w = g.sita, wood = g.deeds.put('hearth', o.clone().add(V(0, -0.1, 0)), { s: 1.7 }); void wood; const fires = [];
          if (!w) { s.go(9); break; }
          const light = () => { if (fires.length) return; for (let i = 0; i < 7; i++) { const a = i * 0.9; fires.push(g.deeds.burn(o.clone().add(V(Math.cos(a) * (i ? 1.1 : 0), 0.2, Math.sin(a) * (i ? 1.1 : 0))), 1.5)); } g.audio.play('roar', 0.3, 0.4); };
          g.film.play([
            { t: 3.2, start: () => { light(); w.yaw = 0; w.char.hands = null; w.char.act.gesture('namaste', 4); }, each: (_, k) => { for (const f of fires) if (f) f.size = 1.5 * ease(k); }, cam: (k) => ({ pos: w.pos.clone().add(V(1.5, 1.6, 1.9 - 0.3 * k)), look: head(w), fov: 40, blur: 0.5 }) },
            { t: 3.6, start: () => { w.clip = null; s.w0 = w.pos.clone(); }, each: (_, k) => { const p = s.w0.clone().lerp(o, k), d = Math.hypot(p.x - o.x, p.z - o.z); p.y = mix(s.w0.y, o.y + 0.5, smoothstep(1.5, 0.7, d)); stow(w, p, Math.atan2(o.x - s.w0.x, o.z - s.w0.z), 'walk'); }, cam: (k) => ({ pos: o.clone().add(V(-4.4, 1.5, -4.6)), look: o.clone().add(V(0, 1.3, -0.5)), fov: 46 }) },
            { t: 3.4, start: () => { stow(w, V(o.x, o.y + 0.5, o.z), Math.PI); }, each: (_, k, dt) => { if (Math.random() < dt * 60) g.fx.spawn('spark', o.x + (Math.random() - 0.5) * 2.4, o.y + Math.random() * 3, o.z + (Math.random() - 0.5) * 2.4, 0, 2, 0, 1.4, 0.14); }, cam: (k) => ({ pos: m.pos.clone().add(V(0.9, 1.6, -1.1)), look: m.pos.clone().add(V(0, 1.6, 0.2)), fov: 38, blur: 0.6 }) },
            { t: 4.6, start: () => { g.flash = 0.5; g.audio.play('bell', 0.9, 0.7); }, each: (_, k, dt) => { for (const f of fires) if (f) f.size = 1.5 * (1 - ease(clamp(k * 1.4, 0, 1))); if (k > 0.3 && !s.walk) { s.walk = true; w.walkTo(G(g, m.pos, 0.1, 1.6), 1.1); } if (Math.random() < dt * 50) g.fx.spawn('petal', o.x + (Math.random() - 0.5) * 9, o.y + 6, o.z + (Math.random() - 0.5) * 9, 0, -1.4, 0, 5, 0.2); }, cam: (k) => ({ pos: m.pos.clone().add(V(2.4, 1.7, -2.6)), look: w.pos.clone().add(V(0, 1.4, 0)), fov: 44 }) },
          ], () => { for (const f of fires) if (f) f.size = 0; w.behave = 'idle'; w.yaw = Math.PI; s.done = s.t; }, { who: [w] });
        }
        if (s.done && !s.talked) { s.talked = true; g.talk(agni, { 'Sītā': g.sita, 'Lakṣmaṇa': g.brother }, () => s.go(9)); }
        break;
      case 9: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    g.m.locked = false; g.hud.gauge(null); g.bow.off = false; g.deeds.tasks.length = 0; g.cam.cinematic = null;
    g.bow.aboard = false;
    if (n === 1 && g.king) { g.king.hp = 24; g.m.place(F(g, 66, 0), 0); return 1; }
    if (n === 2 || n === 3) { if (g.king) { g.king.hp = 14; g.king.peace = false; } g.combat.max = 80; return 3; }
    return false;
  },
  end(g) { g.m.locked = false; g.hud.gauge(null); g.bow.off = false; g.combat.boss = null; g.cam.cinematic = null; g.hud.fadeTo(false); g.heads = 0; g.mine = null; g.ra = undefined; g.bow.aboard = false; },
};

// ------------------------------------------------------------ Lava and Kuśa
const Lv = say('Lava'), Ku = say('Kuśa'), Va = say('Vālmīki');
const twinsTalk = [
  N('Years afterwards people did talk, as Rāma had been afraid they would. A king belongs to his people, and it broke his heart. Sītā went away to the forest; and in Vālmīki’s hermitage she had two sons.'),
  Va('And what is the first thing about an arrow?', 'warm open'),
  Lv('That it does not come back.', 'joy open'),
  Va('Good. So yours have no points on them, until you are older. Go and practise. And do not bring anything home.', 'joy nod'),
  Ku('Lava! Look! There is a horse. There is writing on its head.', 'wonder point'),
];
const plate = [
  Ku('It says: this horse belongs to Rāma, king of Ayodhyā. Where it walks, the land is his. If anyone is brave enough to stop it, let him try.', 'think open'),
  Lv('Well, that is not very polite.', 'think open'),
  pick('Lava',
    { text: 'We are brave enough. Tie it to that tree.', how: 'resolve point' },
    { text: 'It only wants grass. It can stay with us.', how: 'warm open' }),
];
const soldiers = [
  say('Śatrughna')('Whose children are you? That is the king’s horse. Untie it, there are good boys, and nobody will be hurt.', 'stern open'),
  Lv('Can you read? It says, let him try. We are trying.', 'joy open'),
];
const TROOP = [
  { title: 'The king’s guard', men: 6, most: 3, at: 3, hp: 2, skill: 0.1 },
  { title: 'Śatrughna’s men', men: 6, most: 4, at: 4, hp: 2, skill: 0.15, name: 'Śatrughna', scale: 1.05, captain: 7, haste: 1.2, line: 'Śatrughna laughed, and got down off his elephant. A little later he stopped laughing.' },
];
const monkey = [
  Ku('Lava, there is an enormous monkey in the path, and he is crying.', 'wonder point'),
  H('Nobody is crying. There is something in my eye. You draw a bow like someone I know. Who is your mother?', 'tender open'),
  Lv('She is called the lady of the forest. She is the best person there is. Are you with them?', 'stern open'),
  H('I am. I suppose that you must take me prisoner.', 'tender namaste'),
  pick('Lava',
    { text: 'Hold out your hands, then. Is that too tight?', how: 'think open', then: [H('It is just right. Rāvaṇa’s son tied me up once. He did not do it half so well.', 'joy open')] },
    { text: 'You could break this vine if you wanted to.', how: 'think open', then: [H('I could. But look who tied it.', 'tender heart')] }),
];
const father = [
  R('Who has beaten my brother, and tied up Hanumān?', 'wonder open'),
  Ku('We did. Are you the one who wrote that on the horse?', 'stern open'),
  N('He looked from one to the other. He had seen that face before. He had seen it in a pool of water, when he was twelve years old.'),
  Va('Put down your bows, children. You must not shoot at him. He is in the song.', 'calm open'),
  Lv('Which one is he?', 'wonder open'),
  Va('All of it.', 'tender open'),
];
const songTalk = [
  N('So they sang it to him, as Vālmīki had taught them, before the whole court: the bow and the forest, the golden deer, the leap over the sea. It took many days. Nobody went home.'),
  Lv('And then he sent her away; and she lived among the trees, and never said an unkind word about him. That is where it stops.', 'sad open'),
  R('Whose sons are you?', 'plead open'),
  S('Yours.', 'tender open'),
  R('Come home. I have a golden statue in your place. It does not laugh at anything I say.', 'plead open'),
  S('I have laughed enough for both of us, watching these two. You have been a good king, Rāma. I am tired. I should like to go to my mother now.', 'tender open'),
  S('Earth, you had me first. If I never loved anyone but him, open your door.', 'calm namaste'),
];
const farewell = [
  N('The ground closed, and there was grass on it, and one flower that nobody knew the name of.'),
  Ku('Will she come back?', 'sad open'),
  R('No. But there is a song. Sing it again, from the beginning.', 'tender heart'),
  N('They sang it. They are still singing it. And at the back, behind everyone, somebody sits with his palms joined, and his eyes full of tears.'),
];

const twinsChapter = {
  id: 'twins', as: 'Lava', music: 'home', needs: ['boy', 'sage', 'rama', 'lakshmana', 'sita', 'citizen'],
  title: 'Lava and Kuśa',
  line: 'In a hermitage by the river two boys were learning a long song by heart.',
  close: 'Here ends the Rāmāyaṇa. Whoever has walked through it once may walk through it again.',
  clock: [8.4, 5400],
  start(g) {
    be(g, 'boy', 'Lava'); g.bow.blunt = true;
    const P = VALMIKI; g.m.place(V(P.x + 1, P.y + 0.1, P.z + 5), Math.PI); g.cam.yaw = 0;
    g.poet = g.cast.add('sage', { at: V(P.x, P.y, P.z + 1.8), yaw: 0, name: 'Vālmīki' });
    g.twin = g.cast.add('boy', { at: V(P.x - 1.6, P.y, P.z + 4.4), yaw: 2.4, name: 'Kuśa' });
    g.wife = g.cast.add('sita', { at: V(P.x + 7, P.y, P.z - 6), yaw: -0.6, name: 'Sītā', dye: '#c8783a' });
    g.horse = new Beast(g, 'horse', { at: G(g, P, 15, 31), yaw: -2.2, scale: 1.12 }); g.horse.neck = 1.2;
    g.deeds.burn(V(P.x + 4.4, P.y + 0.32, P.z - 2), 0.7);
  },
  update(g, s) {
    const m = g.m, P = VALMIKI, h = g.horse, twin = g.twin, cast = { 'Vālmīki': g.poet, 'Kuśa': twin }, dt = g.dt;
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Listen to Vālmīki', '');
        if (!s.talked && s.t > 0.8) { s.talked = true; g.talk(twinsTalk, cast, () => { g.checkpoint = 1; s.go(1); }); }
        break;
      case 1: {
        // Horses do not like to be run at.
        if (s.enter()) { g.goal('Catch the horse', 'Hold <kbd>C</kbd> and go up to it softly. If you run, so will it.', h.pos, 'Horse'); s.spots = [[15, 31], [-17, 30], [-24, 6], [22, 4], [3, 34]]; s.at = 0; }
        g.target = h.pos; g.targetLabel = 'Horse'; along(g, twin, 3.4, -1.6);
        const d = m.pos.distanceTo(h.pos);
        s.fear = clamp((s.fear ?? 0) + dt * (d < 15 && m.speed > 3.4 ? 1.8 : -0.35), 0, 1);
        if (s.fear >= 1 && !s.run) { s.run = true; s.fear = 0; s.at = (s.at + 1 + Math.floor(Math.random() * 3)) % s.spots.length; g.audio.play('grunt', 0.5, 2); g.hud.setStrip('It threw up its head, and was gone. Softly, Lava.'); }
        if (s.run) { const [x, z] = s.spots[s.at]; h.neck = 0; if (h.walk(G(g, P, x, z), 10, dt, 1.5)) s.run = false; } else { h.neck = d < 8 ? 0.2 : 1.2; h.look = clamp(angleDelta(h.yaw, Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z)), -1, 1) * smoothstep(16, 7, d); }
        if (d < 3 && !s.run) { g.hud.setPrompt('<kbd>F</kbd> Take hold of its mane'); if (g.pressed.act || g.input.held.act) { g.checkpoint = 2; s.go(2); } }
        break;
      }
      case 2:
        if (s.enter()) { twin?.place(G(g, m.pos, -1.4, 1.0), 1.6); g.goal('', ''); h.neck = 0; }
        if (!s.talked && s.t > 0.5) { s.talked = true; g.talk(plate, cast, () => s.go(3)); }
        break;
      case 3:
        if (s.enter()) {
          const q = G(g, P, 11, 12); g.goal('Tie it up at the hermitage', 'It will walk beside you.', q, 'Post'); s.q = q;
        }
        { const b = V(Math.sin(m.heading + 0.9) * 1.7, 0, Math.cos(m.heading + 0.9) * 1.7).add(m.pos); if (m.pos.distanceTo(h.pos) > 2.2) h.walk(G(g, b, 0, 0), clamp(m.pos.distanceTo(h.pos) * 1.6, 1, 7), dt, 0.3); }
        along(g, twin, 2, -1.5);
        if (m.pos.distanceTo(s.q) < 4) { g.checkpoint = 4; s.go(4); }
        break;
      case 4:
        if (s.enter()) {
          const q = G(g, P, 11, 12); h.pos.copy(q); h.pos.y -= 0.1; h.last.copy(h.pos); h.yaw = 2; g.poet && (g.poet.veiled = true); g.wife && (g.wife.veiled = true);
          m.place(G(g, P, 6, 14), 0); g.cam.yaw = Math.PI; twin?.place(G(g, P, 4, 13.4), 0); g.audio.play('conch', 0.7, 1.1); g.goal('The king’s men have come for it', '');
          g.uncle = g.cast.add('lakshmana', { at: G(g, P, 5.4, 19.5), yaw: Math.PI, name: 'Śatrughna', dye: '#3a6a4a', peace: true });
          for (let i = 0; i < 4; i++) g.cast.add('citizen', { at: G(g, P, 1 + i * 3, 24), yaw: Math.PI, name: '', peace: true, dye: '#6a3030' });
        }
        if (!s.talked && s.t > 0.8) { s.talked = true; g.talk(soldiers, { 'Śatrughna': g.uncle, 'Kuśa': twin }, () => { for (const n of [...g.cast.list]) if (n === g.uncle || n.kind === 'citizen') g.cast.remove(n); g.checkpoint = 5; s.go(5); }); }
        break;
      case 5: {
        if (s.enter()) {
          g.goal('Hold the horse against the king’s men', 'Your arrows have no points. They sting.'); g.hud.setStrip(BOW); g.audio.music('havoc'); g.combat.felled = 0;
          s.waves = new Waves(g, TROOP, () => { const a = (Math.random() - 0.5) * 1.5, r = 30 + Math.random() * 6; return G(g, P, Math.sin(a) * r, Math.cos(a) * r); }, g.waveFrom);
          s.waves.enter = (o) => { const p = s.waves.place(), n = g.cast.add(o.name ? 'lakshmana' : 'citizen', { at: p, behave: 'chase', yaw: Math.PI, foeman: true, gentle: true, dye: o.name ? '#3a6a4a' : '#6a3030', might: 0.6, ...o, scale: o.name ? 1.05 : 1 }); if (n) { n.full = n.hp; n.gentle = true; } return n; };
        }
        const r = s.waves.update(dt);
        if (twin) { const t = g.combat.foes()[0]; s.tw = (s.tw ?? 2) - dt; if (t) { twin.yaw = Math.atan2(t.pos.x - twin.pos.x, t.pos.z - twin.pos.z); twin.drawn = s.tw < 1 ? 1 : 0; if (s.tw < 0) { s.tw = 3.2; g.deeds.shoot(twin.pos.clone().add(V(0, 1.1, 0)), g.bow.chest(t), { stick: false, then: () => {} }); } } else twin.drawn = 0; }
        if (r === 'next') { g.waveFrom = s.waves.wave; g.checkpoint = 5; g.combat.health = g.combat.max; g.hud.setStrip('They ran like hens. Kuśa laughed until he had to sit down. Checkpoint.'); }
        if (r === 'done') { g.checkpoint = 6; s.go(6); }
        break;
      }
      case 6:
        if (s.enter()) {
          g.audio.music('sita'); if (twin) twin.drawn = 0; for (const n of [...g.cast.list]) if (n.kind === 'citizen' || n.foeman) g.cast.remove(n);
          g.ape = g.cast.add('hanuman', { at: G(g, P, 3, 30), yaw: Math.PI, name: 'Hanumān', peace: true }); g.ape?.walkTo(G(g, m.pos, 0.4, 3), 2.4); g.goal('Someone else is coming', ''); twin?.place(G(g, m.pos, -1.6, 0.2), 0); m.heading = 0;
        }
        if (!s.talked && (s.t > 9 || (s.t > 1 && g.ape && g.ape.pos.distanceTo(m.pos) < 4))) { s.talked = true; g.talk(monkey, { 'Hanumān': g.ape, 'Kuśa': twin }, () => s.go(7)); }
        break;
      case 7:
        if (s.enter()) {
          const a = g.ape; m.locked = true; if (!a) { s.done = true; break; }
          const f = V(Math.sin(a.yaw), 0, Math.cos(a.yaw)), r = V(f.z, 0, -f.x), w = a.pos.clone().addScaledVector(f, 0.42), vine = new THREE.Group(); g.deeds.group.add(vine); m.place(a.pos.clone().addScaledVector(f, 0.95).setY(m.pos.y), a.yaw + Math.PI);
          a.knees = 1; a.char.stowed = true;
          for (let i = 0; i < 4; i++) { const q = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 7, 26).scale(1.5, 1, 1).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5a7a2e', roughness: 0.8 })); q.position.y = i * 0.022; q.castShadow = true; q.rotation.y = a.yaw; vine.add(q); }
          g.film.play([
            { t: 4.6, each: (_, k) => { const y = a.pos.y + 0.80; w.y = y; a.char.hands = { L: w.clone().addScaledVector(r, 0.07), R: w.clone().addScaledVector(r, -0.07), w: ease(clamp(k * 4, 0, 1)), up: 0.9, curl: 0.3 }; vine.position.copy(w).addScaledVector(f, -0.12); vine.children.forEach((q, i) => { q.visible = k > 0.3 + i * 0.15; }); const u = k * 14; g.hero.char.hands = { L: w.clone().add(V(Math.cos(u) * 0.12, 0.05 + Math.sin(u) * 0.05, Math.sin(u) * 0.12)), R: w.clone().add(V(-Math.cos(u) * 0.12, 0.04, -Math.sin(u) * 0.12)), w: 1, up: 0.2, curl: 0.8 }; }, cam: (k) => ({ pos: w.clone().addScaledVector(r, 2.0).addScaledVector(f, 0.35).add(V(0, 0.55, 0)), look: w.clone().add(V(0, 0.22, 0)), fov: 42, blur: 0.4 }) },
          ], () => { g.hero.char.hands = null; m.locked = false; s.done = true; g.vine = vine; }, { who: [a] });
        }
        if (s.done) s.go(8);
        break;
      case 8:
        if (s.enter()) {
          m.place(G(g, P, 6, 12), 0); g.cam.yaw = Math.PI; twin?.place(G(g, P, 4.2, 12), 0);
          if (g.poet) { g.poet.veiled = false; g.poet.place(G(g, P, 8, 11.4), -0.2); }
          g.king = g.cast.add('rama', { at: G(g, P, 5, 27), yaw: Math.PI, name: 'Rāma', dye: null }); g.king?.walkTo(G(g, P, 5.2, 15.4), 2);
          if (g.ape) { g.ape.char.hands = null; g.ape.knees = 0; g.ape.char.stowed = false; g.ape.place(G(g, P, 1.4, 14), 1.4); } if (g.vine) g.deeds.group.remove(g.vine);
          g.goal('The king has come himself', '');
        }
        if (!s.talked && s.t > 5) { s.talked = true; g.talk(father, { 'Rāma': g.king, 'Vālmīki': g.poet, 'Kuśa': twin }, () => { g.checkpoint = 9; s.go(9); }); }
        break;
      case 9:
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1 && !s.set) {
          s.set = true; g.clock = 17.0; g.bow.off = true; h.herd.mesh.visible = false;
          const o = (g.ring = V(P.x, P.y, P.z + 14)); m.place(G(g, o, -0.8, -2.6), 0); g.cam.yaw = Math.PI; twin?.place(G(g, o, 0.8, -2.6), 0);
          g.king?.place(G(g, o, 0.4, 1.8), Math.PI); g.poet?.place(G(g, o, -3.6, -1.6), 0.9); g.ape?.place(G(g, o, 4.2, 1.2), -1.7); if (g.wife) { g.wife.veiled = false; g.wife.place(G(g, o, 3.2, -1.4), -1.1); }
          for (let i = 0; i < 8; i++) { const a = -1.1 + i * 0.31; g.cast.add(i % 2 ? 'citizen' : i % 4 ? 'sage' : 'lady', { at: G(g, o, Math.sin(a) * 6.4, Math.cos(a) * 6.4), yaw: a + Math.PI, peace: true }); }
        }
        if (s.t > 1.9 && !s.talked) { s.talked = true; m.locked = false; g.hud.fadeTo(false); g.talk(songTalk, { 'Rāma': g.king, 'Sītā': g.wife, 'Kuśa': twin, 'Vālmīki': g.poet }, () => s.go(10)); }
        break;
      case 10:
        if (s.enter()) earthOpens(g, () => { s.done = true; });
        if (s.done && !s.talked) { s.talked = true; g.audio.music('home'); g.talk(farewell, { 'Rāma': g.king, 'Kuśa': twin }, () => s.go(11)); }
        break;
      case 11: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    g.m.locked = false; if (g.hero.char) g.hero.char.hands = null;
    if (n === 5) { for (const q of [...g.cast.list]) if (q.foeman) g.cast.remove(q); g.combat.felled = 0; g.m.place(G(g, VALMIKI, 6, 14), 0); return 5; }
    if (n <= 1) { g.m.place(V(VALMIKI.x + 1, VALMIKI.y + 0.1, VALMIKI.z + 5), 0); return 1; }
    return false;
  },
  end(g) { g.bow.blunt = false; g.bow.off = false; g.m.locked = false; if (g.hero?.char) g.hero.char.hands = null; },
};

/** The Earth takes her daughter home: light out of the ground, a seat of flowers, and she is gone. */
function earthOpens(g, done) {
  const w = g.wife, o = V(g.ring.x + 2.4, g.ring.y, g.ring.z - 0.4);
  if (!w) { done(); return; }
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 0.9), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
  const shaftGeo = new THREE.CylinderGeometry(1.35, 1.5, 7, 40, 1, true), beam = new THREE.Mesh(shaftGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying float h; void main(){ h = position.y / 7. + .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; uniform float k; void main(){ gl_FragColor = vec4(vec3(1., .74, .34) * pow(1. - h, 2.) * k * .55, 1.); }' }));
  glow.position.copy(o).y += 0.06; beam.position.copy(o).y += 3.5; g.deeds.group.add(glow, beam);
  const light = (k) => { glow.material.opacity = k; beam.material.uniforms.k.value = k; glow.scale.setScalar(0.2 + 0.8 * k); };
  const y0 = o.y + 0.05, sparks = (n) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.5; g.fx.spawn('spark', o.x + Math.cos(a) * r, o.y + 0.1, o.z + Math.sin(a) * r, 0, 1.4 + Math.random(), 0, 2, 0.12); } };
  g.film.play([
    { t: 3.6, start: () => { g.audio.play('thud', 0.8, 0.3); g.audio.music('home'); w.place(V(o.x, y0, o.z), Math.atan2(g.king.pos.x - o.x, g.king.pos.z - o.z)); }, each: (_, k) => { light(ease(k)); g.cam.shake = 0.35 * (1 - k); sparks(2); }, cam: (k) => ({ pos: o.clone().add(V(-3.6, 1.5, -4.2 + k)), look: o.clone().add(V(0, 1.1, 0)), fov: 46 }) },
    { t: 4.2, start: () => { w.char.act.gesture('namaste', 6); }, each: () => { light(1); sparks(2); }, cam: (k) => { const f = V(Math.sin(w.yaw), 0, Math.cos(w.yaw)); return { pos: head(w).addScaledVector(f, 1.5 - 0.25 * k).add(V(f.z * 0.4, 0.02, -f.x * 0.4)), look: head(w).add(V(0, -0.05, 0)), fov: 34, blur: 0.6 }; } },
    { t: 5.4, each: (_, k) => { light(1 - 0.6 * smoothstep(0.8, 1, k)); sparks(3); stow(w, V(o.x, y0 - 2.3 * ease(k), o.z), w.yaw); }, cam: (k) => ({ pos: g.king.pos.clone().add(V(-1.3, 1.9, 2.1)), look: o.clone().add(V(0, mix(1.2, 0.3, k), 0)), fov: 44 }), end: () => { w.veiled = true; } },
    { t: 3.2, start: () => { g.audio.play('bell', 0.6, 0.6); }, each: (_, k, dt) => { light(0.4 * (1 - k)); if (Math.random() < dt * 30) g.fx.spawn('petal', o.x + (Math.random() - 0.5) * 3, o.y + 4, o.z + (Math.random() - 0.5) * 3, 0, -1, 0, 4, 0.18); }, cam: (k) => { const h = head(g.king), f = V(Math.sin(g.king.yaw), 0, Math.cos(g.king.yaw)); return { pos: h.clone().addScaledVector(f, 1.5).add(V(f.z * 0.5, 0, -f.x * 0.5)), look: h, fov: 32, blur: 0.6 }; } },
  ], () => { g.deeds.group.remove(glow, beam); done(); }, { who: [w, g.king] });
}

export const WAR = [searchChapter, angadaChapter, kumbhaChapter, indrajitChapter, lastChapter, twinsChapter];
export { giveRing, bowshot, target, wreath, flyOff };
