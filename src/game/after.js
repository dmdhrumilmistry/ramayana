// Four chapters from after the return: the bridge of stones, the battle at the
// northern gate, the mountain of herbs, and the road home to Ayodhyā. The
// events are those of Krishna Dharma's retelling, much shortened; every word
// spoken here is the game's own.

import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { LANKA, SETU } from '../world/layout.js';
import { assets } from '../world/assets.js';
import { onGround, Waves } from './deeds.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const N = (t) => ['', t];
const say = (who) => (t, how) => [who, t, how];
const H = say('Hanumān'), R = say('Rāma'), L = say('Lakṣmaṇa'), S = say('Sugrīva'), B = say('Vibhīṣaṇa'), J = say('Jāmbavān');

/** A crag to be carried: rock, its foot at the origin; r: how far its middle is above that. */
function crag(g, size, green = false) {
  const o = new THREE.Group(), geo = assets.nature.get('rock1'), b = (geo.computeBoundingBox(), geo.boundingBox);
  const k = size / (b.max.x - b.min.x), m = new THREE.Mesh(geo, g.mats.rock);
  m.scale.setScalar(k); m.castShadow = m.receiveShadow = true;
  o.add(m);
  if (green) {
    // Pines and herbs still growing on it.
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, d = Math.sqrt((i + 0.4) / 13) * size * 0.33, t = new THREE.Mesh(assets.nature.get(i % 3 ? 'fern' : 'pine_far'), g.mats.nature);
      t.position.set(Math.cos(a) * d, b.max.y * k * (0.93 - 0.55 * (d / (size * 0.5)) ** 2) - 0.2, Math.sin(a) * d);
      t.scale.setScalar(i % 3 ? 2.2 : 0.55); t.rotation.y = a; t.castShadow = true;
      o.add(t);
    }
  }
  return { o, low: -b.min.y * k, high: b.max.y * k };
}

const shoreYaw = Math.atan2(SETU.x1 - SETU.x0, SETU.z1 - SETU.z0);

// ------------------------------------------------------------ the bridge
const refuge = [
  N('Rāma heard Hanumān’s news twice through, and embraced him, saying that he had nothing else to give. Then the whole army of the vānaras marched to the sea. There a Rākṣasa came down out of the sky with empty hands.'),
  B('I am Rāvaṇa’s brother. I told him to give Sītā back, and he called me a traitor before the whole court. I have left my home and my children. I have come to take shelter with Rāma.', 'plead namaste'),
  S('A brother of Rāvaṇa! Today he leaves his own king; tomorrow he will leave us. Bind him.', 'angry point'),
  R('Hanumān has been inside that city. What does he say?', 'think open'),
  { choose: [
    { text: 'When they would have killed me, he alone spoke against it. I trust him.', how: 'resolve open', set: { vibhishana: 'trust' } },
    { text: 'A spy would have come in disguise, and with a better story. I believe him.', how: 'think open', set: { vibhishana: 'reason' } },
  ] },
  R('And if he were a spy, I should still take him in. Whoever comes to me but once and says “I am yours”, I give him safety from everything there is. That is my vow.', 'tender open'),
  B('Then I am yours; and Laṅkā’s secrets with me.', 'tender namaste'),
  N('For three days Rāma sat before the Ocean and asked him for a way across. At last the Ocean rose, and said that Nala, the builder’s son, could lay stones upon the water, and that he himself would hold them up.'),
  L('Then we want stones. A great many, and large.', 'joy open'),
  H('How large?', 'joy open'),
];
const crossing = [
  N('On the fifth day the last span touched Laṅkā. From the sky the gods saw it lying across the sea like the parting in a woman’s hair.'),
  S('Rāma, the way is long, and the stones are rough. Let Hanumān carry you.', 'warm open'),
  { choose: [
    { text: 'It is the thing I like best in the world.', how: 'joy heart' },
    { text: 'You are no weight, my lord. I carry you all the time.', how: 'tender heart' },
  ] },
];

const bridgeChapter = {
  id: 'bridge', music: 'leap', needs: ['rama', 'lakshmana', 'sugriva', 'vibhishana', 'vanara'], setu: 1,
  title: 'A Bridge of Stones',
  line: 'They wrote Rāma’s name on the rocks, and the rocks lay on the water like boats.',
  close: 'An army of vānaras stood on the shore of Laṅkā, and the city shut its gates.',
  clock: [8.4, 4800],
  start(g) {
    g.sizes = [1, 2.6]; g.m.sizeTarget = 1;
    g.m.canFly = true;
    const B0 = g.world.setu, at = (s, o) => { const [x, z] = B0.on(B0.from + s, o); return onGround(g, x, z); };
    g.shoreAt = at;
    g.m.place(at(-24, -2), shoreYaw + Math.PI);
    g.princes = [['rama', -30, 1, 'Rāma'], ['lakshmana', -31, 3.2, 'Lakṣmaṇa'], ['sugriva', -30, -4.8, 'Sugrīva'], ['vibhishana', -27, 3.6, 'Vibhīṣaṇa']].map(([k, s, o, name]) => g.cast.add(k, { at: at(s, o), yaw: shoreYaw, name }));
    // The builders, busy about the head of the bridge.
    for (let i = 0; i < 8; i++) {
      const a = at(-4 - (i % 4) * 5, (i % 2 ? 1 : -1) * (9 + i)), b = at(-46 - i * 3, (i % 2 ? 1 : -1) * (12 + i));
      g.cast.add('vanara', { at: a, path: [b, a], behave: 'patrol', speed: 3.4, dye: ['#caa06a', '#8a5a3a', '#e0c080', '#5a4030'][i % 4] });
    }
    // Crags to be fetched, up the beach on either hand.
    g.crags = [[-70, 46, 7], [-92, -40, 8], [-64, 92, 9], [-120, 6, 10]].map(([s, o, size]) => {
      const c = crag(g, size), p = at(s, o);
      c.o.position.copy(p).y += c.low * 0.55;
      g.deeds.group.add(c.o);
      return { ...c, size, p: c.o.position.clone(), state: 'here' };
    });
  },
  update(g, s) {
    const m = g.m, B0 = g.world.setu, [rama, lak, sug, vib] = g.princes;
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Speak with Rāma', '');
        if (s.talked || m.mode !== 'ground') break;
        s.talked = true;
        g.talk(refuge, { 'Vibhīṣaṇa': vib, 'Rāma': rama, 'Sugrīva': sug, 'Lakṣmaṇa': lak }, () => { m.sizeTarget = 2.6; g.sizes = [2.6]; g.checkpoint = 1; s.go(1); });
        break;
      case 1: {
        const next = g.crags.find((c) => c.state === 'here');
        if (!next) { s.go(3); break; }
        if (s.enter()) { const k = g.crags.length - g.crags.filter((c) => c.state === 'here').length; g.goal(`Fetch a crag for the bridge (${k} of ${g.crags.length})`, 'Go up to it and press <kbd>F</kbd>.', next.p, 'Crag'); }
        const near = g.crags.find((c) => c.state === 'here' && Math.hypot(c.p.x - m.pos.x, c.p.z - m.pos.z) < c.size * 0.6 + 3.4);
        if (near && m.mode === 'ground') {
          g.hud.setPrompt('<kbd>F</kbd> Lift the crag');
          if (g.pressed.act) {
            near.state = 'held'; s.held = near; g.held = near;
            g.deeds.lift(near.o, near.low / 2.6 + 0.15);
            g.audio.play('thud', 1, 0.6); g.audio.play('grunt', 0.6, 0.8); g.cam.shake = 0.5;
            for (let i = 0; i < 24; i++) { const a = Math.random() * 6.28; g.fx.spawn('smoke', near.p.x + Math.cos(a) * near.size * 0.4, near.p.y, near.p.z + Math.sin(a) * near.size * 0.4, Math.cos(a) * 3, 1, Math.sin(a) * 3, 1.4, 1, 2); }
            s.go(2);
          }
        }
        break;
      }
      case 2: {
        const end = B0.point(B0.end + 14, 0, s.end ??= V(0, 0, 0));
        if (s.enter()) g.goal('Set the crag at the end of the bridge', 'Run along the stones, or leap and fly over them. It falls when you are above the place.', end, 'Bridge end');
        g.target = end;
        const near = Math.hypot(end.x - m.pos.x, end.z - m.pos.z);
        if (!s.falling && near < 24 && m.pos.y < 90) {
          const l = g.deeds.drop();
          s.falling = { o: l.object, v: V(m.vel.x * 0.4, Math.min(0, m.vel.y), m.vel.z * 0.4) };
          g.deeds.group.add(l.object);
          g.held.state = 'laid';
        }
        const f = s.falling;
        if (f) {
          f.v.y -= 22 * g.dt;
          f.o.position.addScaledVector(f.v, g.dt);
          f.o.position.x += (end.x - f.o.position.x) * Math.min(1, g.dt * 2); f.o.position.z += (end.z - f.o.position.z) * Math.min(1, g.dt * 2);
          f.o.rotation.x += g.dt * 0.5;
          if (f.o.position.y < 0) {
            const p = f.o.position.clone().setY(0.3);
            g.audio.play('splash', 1, 0.6); g.audio.play('thud', 0.7, 0.5); g.cam.shake = Math.max(g.cam.shake, 0.7);
            for (let i = 0; i < 150; i++) { const a = Math.random() * 6.28, r = Math.random() * 5, v = 4 + Math.random() * 13; g.fx.spawn('splash', p.x + Math.cos(a) * r, 0.3, p.z + Math.sin(a) * r, Math.cos(a) * v * 0.4, v, Math.sin(a) * v * 0.4, 1.6, 0.35 + Math.random() * 0.5, 0.5); }
            g.deeds.group.remove(f.o);
            B0.lay(B0.laid + 2);
            const k = g.crags.filter((c) => c.state === 'laid').length;
            g.audio.chime(k);
            g.hud.setStrip(['', 'Nala set it in its place, and wrote two letters on it. It did not sink.', 'Behind him came ten thousand others, each with a tree or a boulder on his head, all shouting the same name.', 'By now the fish had come up to look.', 'And there, ahead, was the other shore.'][k]);
            s.go(1);
          }
        }
        break;
      }
      case 3:
        if (s.enter()) { B0.lay(B0.n); g.checkpoint = 3; g.goal('Go back to Rāma', 'He waits at the head of the bridge.', g.shoreAt(-24, 0), 'Rāma'); }
        if (!s.talked && m.mode === 'ground' && m.pos.distanceTo(g.shoreAt(-28, 0)) < 13) {
          s.talked = true;
          g.sizes = [1]; m.sizeTarget = 1;
          g.talk(crossing, { 'Sugrīva': sug, 'Rāma': rama, 'Lakṣmaṇa': lak }, () => s.go(4));
        }
        break;
      case 4: {
        const far = B0.point(B0.length + 6, 0, s.far ??= V(0, 0, 0)); far.y = heightAt(far.x, far.z);
        if (s.enter()) { g.sizes = [2.6]; m.sizeTarget = 2.6; }
        if (s.t > 1.2 && !s.up) {
          s.up = true;
          g.deeds.ride(rama, 1); g.deeds.ride(lak, -1); g.deeds.puff();
          g.audio.play('conch', 0.9);
          g.cam.faceTo(far, m.pos);
          g.goal('Carry Rāma and Lakṣmaṇa across to Laṅkā', 'Run over the bridge, or fly.', far, 'Laṅkā');
        }
        if (s.up && m.mode === 'ground' && Math.hypot(far.x - m.pos.x, far.z - m.pos.z) < 26) s.go(5);
        break;
      }
      case 5:
        if (s.enter()) {
          g.deeds.alight(); g.sizes = [1]; m.sizeTarget = 1;
          g.audio.play('trumpet', 0.5, 0.8);
          s.wait = 1.6;
        }
        if (s.wait > 0) {
          s.wait -= g.dt;
          if (s.wait <= 0) g.talk([
            R('So this is where She has been.', 'sad open'),
            H('Beyond that wall, under a simshapa tree. When I left Her She was looking north.', 'tender point'),
            L('She will hear us coming.', 'resolve fist'),
          ], { 'Rāma': rama, 'Lakṣmaṇa': lak }, () => s.go(6));
        }
        break;
      case 6: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    if (g.deeds.load && g.held) { g.deeds.drop(); g.held.state = 'here'; g.deeds.group.add(g.held.o); g.held.o.position.copy(g.held.p); g.held.o.rotation.set(0, 0, 0); }
    if (g.deeds.riders.length) return false;
    g.sizes = [2.6]; g.m.sizeTarget = 2.6;
    g.m.place(g.shoreAt(-40, 0), shoreYaw);
    return n;
  },
};

// ------------------------------------------------------------ the battle
const TEACH = '<kbd>F</kbd> quick · <kbd>G</kbd> or right mouse heavy · <kbd>F</kbd><kbd>G</kbd> throws them up · <kbd>F</kbd><kbd>F</kbd><kbd>G</kbd> whirls · <kbd>Q</kbd> steps aside · <kbd>V</kbd> when the bar is half full or more';
const field = (d, side) => V(side, 0, -LANKA.wallR - 32 - d); // d metres out from the northern gate
const COMPANIES = [
  { title: 'Dhūmrākṣa’s guard', men: 7, most: 3, at: 3, hp: 3, skill: 0.25, name: 'Dhūmrākṣa', scale: 1.65, captain: 13, haste: 1, line: 'Dhūmrākṣa of the smoke-coloured eyes came out laughing, swinging an iron mace.' },
  { title: 'Akampana’s guard', men: 7, most: 4, at: 3, hp: 4, skill: 0.35, name: 'Akampana', scale: 1.75, captain: 17, haste: 0.85, line: 'Then Akampana, whom even the gods could not make tremble, drove the vānaras before him.' },
];
const beforeBattle = [
  N('Aṅgada was sent as an envoy, to offer Rāvaṇa peace a last time. He came back over the wall with four guards hanging from his arms. The next morning the gates opened.'),
  S('They will break on us like the sea on a reef. Hanumān, hold the northern gate!', 'proud fist'),
  { choose: [
    { text: 'I have knocked at this gate before.', how: 'joy fist' },
    { text: 'Let nobody stand behind me. There will be things flying.', how: 'resolve point' },
  ] },
];
const nightfall = [
  N('Twice they had been beaten. When the sun went down Indrajit, Rāvaṇa’s eldest son, came back alone. Nobody saw him. He had made himself invisible, and he shot from behind the clouds.'),
];
const alive = [
  N('The arrows fell all night. When they stopped there was nobody left standing on the field but Hanumān and Vibhīṣaṇa, who went from one to another with a torch.'),
  B('Here is Jāmbavān. Grandfather, do you live?', 'sad open'),
  J('I know your voice, but I cannot open my eyes. Tell me one thing. Is Hanumān alive?', 'sad'),
  B('You do not ask for Rāma, nor for Sugrīva? Only for Hanumān?', 'wonder open'),
  J('If he lives, then all these dead are living. If he is dead, then we who live are dead men.', 'sad'),
  { choose: [
    { text: 'I am here, grandfather.', how: 'tender namaste' },
    { text: 'I am here. Tell me what to do, and it is done.', how: 'resolve heart' },
  ] },
];

const gateChapter = {
  id: 'gate', music: 'havoc', needs: ['rama', 'lakshmana', 'sugriva', 'vibhishana', 'vanara'], setu: 9, flows: true,
  title: 'The Battle at the Gate',
  line: 'The gates of Laṅkā opened, and the Rākṣasas came out like bees from a burning tree.',
  clock: [10, 4800],
  start(g) {
    g.sizes = [1.7]; g.m.sizeTarget = 1.7;
    g.m.canFly = false;
    g.combat.felled = 0;
    const p = onGround(g, field(34, 0).x, field(34, 0).z);
    g.m.place(p, 0);
    g.cam.yaw = Math.PI;
    g.princes = [['rama', 62, -4, 'Rāma'], ['lakshmana', 63, 3, 'Lakṣmaṇa'], ['sugriva', 44, 6, 'Sugrīva'], ['vibhishana', 66, 9, 'Vibhīṣaṇa']].map(([k, d, e, name]) => { const f = field(d, e); return g.cast.add(k, { at: onGround(g, f.x, f.z), yaw: 0, name }); });
    // The vānaras fight on either hand.
    g.pairs = [];
    for (let i = 0; i < 4; i++) {
      const e = [-19, 18, -27, 27][i], d = [22, 25, 36, 38][i], a = field(d, e), b = field(d - 3, e);
      const v = g.cast.add('vanara', { at: onGround(g, a.x, a.z), yaw: 0, scale: 1.25, dye: ['#caa06a', '#8a5a3a', '#e0c080', '#5a4030'][i] });
      const r = g.cast.add('guard', { at: onGround(g, b.x, b.z), yaw: Math.PI, scale: 1.12, hp: 3, peace: true });
      if (v && r) { v.foe = r; r.foe = v; g.pairs.push([v, r]); }
    }
  },
  update(g, s) {
    const m = g.m, [rama, lak, sug, vib] = g.princes;
    // A vānara whose foe has been struck down looks for nobody else.
    for (const [v, r] of g.pairs) if (v.behave === 'spar' && (r.hp <= 0 || !g.cast.list.includes(r) || r.behave === 'chase')) { v.behave = 'idle'; if (v.mind) v.mind.blow = null; }
    if (s.i < 2) for (const p of [rama, lak]) if (p && s.on) {
      p.wait = (p.wait ?? 1 + Math.random() * 3) - g.dt;
      p.drawn = p.wait < 1.1 ? 1 : 0;
      if (p.wait < 0) {
        p.wait = 2.5 + Math.random() * 3;
        const from = p.pos.clone().add(V(0, 1.5, 0)), to = V((Math.random() - 0.5) * 60, LANKA.plateauY + 8 + Math.random() * 8, -LANKA.wallR - 6);
        p.yaw = Math.atan2(to.x - from.x, to.z - from.z);
        g.deeds.shoot(from, to, { speed: 90 });
      }
    }
    switch (s.i) {
      case 0:
        if (s.enter()) {
          g.goal('Stand by the vānaras', '');
          const go = () => { s.on = true; for (const [v, r] of g.pairs) { v.behave = 'spar'; if (r.behave === 'idle') r.behave = 'spar'; r.peace = false; } g.audio.play('conch', 1, 0.8); g.audio.play('roar', 1, 1.1); s.go(1); s.on = true; };
          if (g.waveFrom) go(); else g.talk(beforeBattle, { 'Sugrīva': sug, 'Rāma': rama }, go);
        }
        break;
      case 1: {
        if (s.enter()) {
          s.on = true;
          g.goal('Hold the northern gate', '');
          g.hud.setStrip(TEACH);
          s.waves = new Waves(g, COMPANIES, () => { const e = field(4 + Math.random() * 5, (Math.random() - 0.5) * 9); return onGround(g, e.x, e.z); }, g.waveFrom);
        }
        const r = s.waves.update(g.dt);
        if (r === 'next') { g.checkpoint = 1; g.waveFrom = s.waves.wave; g.combat.health = g.combat.max; g.audio.play('conch', 0.6, 0.8); g.hud.setStrip('Hanumān tore a peak from the hillside and threw it, and there was no more of Dhūmrākṣa. Checkpoint.'); }
        if (r === 'done') s.go(2);
        break;
      }
      case 2:
        if (s.enter()) { g.goal('The sun goes down', ''); g.audio.play('conch', 0.8, 0.7); for (const [v, r] of g.pairs) for (const n of [v, r]) if (g.cast.list.includes(n) && n.behave === 'spar') n.behave = 'idle'; }
        if (g.clock > 9 && g.clock < 20.4) g.clock += g.dt * (g.clock < 16 ? 4 : 0.8);
        if (s.t > 5 && !s.talked) { s.talked = true; g.audio.music('night'); g.talk(nightfall, {}, () => s.go(3)); }
        break;
      case 3: {
        // Arrows out of an empty sky.
        if (s.enter()) {
          g.goal('Arrows from an empty sky', ''); s.rain = 0; m.locked = true;
          const c = (rama?.pos ?? m.pos).clone();
          s.eye = c.clone().add(V(-9, 5, 11)); s.c = g.fieldMid = c;
        }
        if (g.clock > 9 && g.clock < 20.4) g.clock += g.dt * (g.clock < 16 ? 4 : 0.8);
        g.cam.cinematic = { pos: s.eye, look: s.c.clone().add(V(0, 1.6, 0)), rate: 3, fov: 46 };
        s.rain += g.dt * (s.t < 5 ? 11 : 0);
        while (s.rain > 1) {
          s.rain--;
          const to = onGround(g, s.c.x + (Math.random() - 0.5) * 22, s.c.z + (Math.random() - 0.5) * 18), from = to.clone().add(V(-26 + Math.random() * 8, 70, 24));
          g.deeds.shoot(from, to, { speed: 80, glow: true, then: (d, at) => g.fx.burst('spark', at, 6, 4, 0.4, 0.12, 1) });
        }
        if (s.t > 2.6 && !s.fell) {
          s.fell = true;
          for (const p of [lak, rama]) if (p) { p.drawn = 0; p.lies = 1e9; p.fling(V(0.6, 1.4, -2.2), p.pos.clone().add(V(0, 1.2, 0))); }
          g.audio.play('cry', 0.7, 0.9);
        }
        if (s.t > 3.4 && !s.down) { s.down = true; for (const n of g.cast.list) if ((n.kind === 'vanara' || n === sug) && n.behave !== 'down') { n.lies = 1e9; n.fling(V((Math.random() - 0.5) * 2, 1.4, -1.6), n.pos.clone().add(V(0, 1.2, 0))); } }
        if (s.t > 6.6) { g.cam.cinematic = null; m.locked = false; s.go(4); }
        break;
      }
      case 4:
        if (s.enter()) {
          const c = g.fieldMid ?? m.pos;
          const j = g.cast.add('jambavan', { at: onGround(g, c.x + 6, c.z + 4), yaw: 2.6, name: 'Jāmbavān', clip: 'sit', rock: true });
          vib?.place(onGround(g, c.x + 4.6, c.z + 5.6), 0.4);
          g.sizes = [1]; m.sizeTarget = 1;
          m.place(onGround(g, c.x + 5.8, c.z + 7.4), Math.PI);
          g.talk(alive, { 'Vibhīṣaṇa': vib, 'Jāmbavān': j }, () => s.go(5));
        }
        break;
      case 5: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g) {
    for (const n of [...g.cast.list]) if (n.behave === 'chase' || n.behave === 'flung' || n.behave === 'down') g.cast.remove(n);
    const f = field(34, 0);
    g.m.place(onGround(g, f.x, f.z), 0);
    g.combat.felled = 0;
    return 1;
  },
  end(g) { g.m.locked = false; g.cam.cinematic = null; },
};

// ------------------------------------------------------------ the herbs
const errand = [
  J('Go north, over the sea and the whole length of the land, to the snow mountains. Between the peaks of Ṛṣabha and Kailāsa stands a hill that shines at night. Four herbs grow on it. One of them wakes the dead.', 'warm point'),
  J('But bring them before the sun is up. After that not even they will help.', 'sad open'),
  H('It is a long way there. It will be shorter coming back.', 'resolve nod'),
];
const awake = [
  N('The wind went over the mountain and carried the scent of the herbs across the field. Wounds closed. The fallen sat up and rubbed their eyes, as if they had only slept.'),
  L('I dreamt that a hill was flying.', 'wonder open'),
  R('Hanumān. What have you done with that mountain?', 'wonder open'),
  { choose: [
    { text: 'The herbs hid from me, so I brought everything. You may choose.', how: 'joy open' },
    { text: 'I did not know which leaf it was, and there was no time to ask.', how: 'warm open' },
  ] },
  R('If I lived as long as Brahmā I could not repay you for this one night. So I shall stay in your debt, and be glad of it.', 'tender heart'),
  J('Now put it back where you found it, before the snow mountains notice.', 'joy point'),
];

const herbsChapter = {
  id: 'herbs', music: 'leap', needs: ['rama', 'lakshmana', 'sugriva', 'vibhishana', 'vanara'], setu: 9,
  title: 'The Mountain of Herbs',
  line: 'To the snows and back again, before the sun could rise.',
  close: 'Before anyone had finished thanking him he had carried the mountain back to its place.',
  clock: [0.2, 2100], // about six minutes to sunrise
  start(g) {
    g.sizes = [1, 2.6];
    g.m.canFly = true;
    const at = (d, e) => { const f = field(d, e); return onGround(g, f.x, f.z); };
    g.fallen = [['rama', 62, -4, 'Rāma'], ['lakshmana', 64, 1, 'Lakṣmaṇa'], ['sugriva', 57, 8, 'Sugrīva'], ['vanara', 50, -9], ['vanara', 70, -10], ['vanara', 74, 5]].map(([k, d, e, name]) => {
      const n = g.cast.add(k, { at: at(d, e), yaw: Math.random() * 6, name });
      if (n) { n.lies = 1e9; n.hp = 0; n.fling(V(0, 0.6, -0.8), n.pos.clone().add(V(0, 1.1, 0))); }
      return n;
    });
    g.elder = g.cast.add('jambavan', { at: at(55, -1), yaw: 2.6, name: 'Jāmbavān', clip: 'sit', rock: true });
    g.cast.add('vibhishana', { at: at(56, 3), yaw: 0.4, name: 'Vibhīṣaṇa' });
    g.m.place(at(51.5, -0.6), Math.PI);
    g.cam.yaw = 0;
    // The hill, and what shines on it.
    const o = g.P.oshadhi;
    g.herbs = [0, 1, 2, 3].map((i) => {
      const a = i * 1.7 + 0.5, p = onGround(g, o.x + Math.cos(a) * (13 + i * 2), o.z + Math.sin(a) * (13 + i * 2)), props = [];
      for (let k = 0; k < 6; k++) props.push(g.deeds.put(k % 2 ? 'fern' : 'sedge', onGround(g, p.x + Math.cos(k * 1.05) * 0.8, p.z + Math.sin(k * 1.05) * 0.8), { from: 'nature', yaw: k * 2, s: 1.2, mat: g.mats.nature }));
      return { p, props, gone: false, hue: i };
    });
  },
  update(g, s) {
    const m = g.m, o = g.P.oshadhi, home = V(0, 0, -LANKA.wallR - 90);
    // Sunrise is at six.
    const left = ((6 - g.clock) / 24) * g.dayLength;
    if (s.i > 0 && s.i < 5) {
      g.hud.setTimer(left > 0 ? `Sunrise in ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : 'Sunrise');
      if (g.clock > 6 && g.clock < 20) { g.fail('The sun has risen, and the herbs have lost their power.'); return; }
    }
    const shine = (p, k) => { if (Math.random() < g.dt * k) g.fx.spawn('spark', p.x + (Math.random() - 0.5) * 2.4, p.y + Math.random() * 0.8, p.z + (Math.random() - 0.5) * 2.4, 0, 0.7 + Math.random() * 0.6, 0, 1.8, 0.16); };
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Listen to Jāmbavān', '');
        if (s.talked || m.mode !== 'ground' || s.t < 1.4) break;
        s.talked = true;
        g.talk(errand, { 'Jāmbavān': g.elder }, () => { g.checkpoint = 1; g.clock = 0.2; s.go(1); });
        break;
      case 1:
        if (s.enter()) { g.cam.faceTo(o, m.pos); g.goal('Fly north to the shining hill', 'Hold <kbd>Space</kbd> standing still and let go; hold <kbd>Shift</kbd> to fly your fastest.', o, 'Hill of herbs'); }
        if (m.pos.z < -4700 && !s.said) { s.said = true; g.hud.setStrip('Under him went the sea, and Mahendra, and the dark plains; and then the snow began to shine.'); }
        if (m.pos.distanceTo(o) < 260) for (const h of g.herbs) shine(h.p, 30);
        if (m.mode === 'ground' && Math.hypot(m.pos.x - o.x, m.pos.z - o.z) < 34) { g.checkpoint = 2; g.clockAt = g.clock; s.go(2); }
        break;
      case 2: {
        const here = g.herbs.filter((h) => !h.gone), gone = 4 - here.length;
        if (s.enter()) s.shown = -1;
        if (s.shown !== gone) { s.shown = gone; g.goal(`Gather the shining herbs (${gone} of 4)`, 'Go up to them.'); }
        for (const h of here) {
          shine(h.p, 34);
          if (Math.hypot(h.p.x - m.pos.x, h.p.z - m.pos.z) < 3.6 && m.mode === 'ground') {
            h.gone = true;
            for (const p of h.props) g.deeds.group.remove(p);
            g.fx.burst('spark', h.p, 40, 4, 1, 0.16, 1); g.audio.play('bell', 0.4, 2.2);
            g.hud.setStrip(['It was there, shining. He put out his hand, and there was only grass.', 'The second one hid as well.', 'They knew that someone had come to take them, and they went out one after another like lamps.', 'The hill was dark.'][gone]);
          }
        }
        here.sort((a, b) => a.p.distanceTo(m.pos) - b.p.distanceTo(m.pos));
        if (here[0]) { g.target = here[0].p; g.targetLabel = 'Herb'; }
        else if (!s.talked) {
          s.talked = true;
          g.talk([
            H('So. You will not come out, even for Rāma?', 'stern open'),
            H('Very well. Then we shall all go together.', 'resolve fist'),
          ], {}, () => s.go(3));
        }
        break;
      }
      case 3:
        if (s.enter()) { g.sizes = [2.6]; m.sizeTarget = 2.6; g.goal('Take the whole peak', 'Stand at the top of the hill and press <kbd>F</kbd>.', o, 'Peak'); }
        if (m.mode === 'ground' && Math.hypot(m.pos.x - o.x, m.pos.z - o.z) < 26 && s.t > 0.6) {
          g.hud.setPrompt('<kbd>F</kbd> Lift the mountain');
          if (g.pressed.act) {
            const c = crag(g, 21, true);
            g.deeds.lift(c.o, c.low / 2.6 + 0.1);
            g.peak = c;
            g.cam.shake = 1.4; g.audio.play('thud', 1, 0.4); g.audio.play('roar', 1, 0.7); g.audio.play('strike', 0.7, 0.4);
            for (let i = 0; i < 120; i++) { const a = Math.random() * 6.28, r = 4 + Math.random() * 10; g.fx.spawn('smoke', m.pos.x + Math.cos(a) * r, m.pos.y + 0.3, m.pos.z + Math.sin(a) * r, Math.cos(a) * 6, 2 + Math.random() * 3, Math.sin(a) * 6, 2.5, 1.6, 2); }
            g.checkpoint = 4; g.clockAt = g.clock;
            s.go(4);
          }
        }
        break;
      case 4:
        if (s.enter()) { g.cam.faceTo(home, m.pos); g.goal('Carry the mountain back to Laṅkā', 'Before the sun is up.', V(0, LANKA.plateauY, -LANKA.wallR - 90), 'Laṅkā'); }
        if (g.deeds.load) { const p = g.deeds.load.object.position; for (let k = 0; k < 2; k++) shine(V(p.x + (Math.random() - 0.5) * 14, p.y + (g.peak?.high ?? 5), p.z + (Math.random() - 0.5) * 14), 40); }
        if (m.mode === 'ground' && Math.hypot(m.pos.x - home.x, m.pos.z - home.z) < 70) s.go(5);
        break;
      case 5:
        if (s.enter()) {
          g.hud.setTimer('');
          g.goal('The scent goes out over the field', '');
          const l = g.deeds.drop();
          if (l) { const p = onGround(g, m.pos.x + 24, m.pos.z - 6); g.deeds.group.add(l.object); l.object.position.copy(p).y += (g.peak?.low ?? 4) * 0.7; }
          g.audio.play('thud', 1, 0.5); g.cam.shake = 0.8;
          g.sizes = [1]; m.sizeTarget = 1;
        }
        for (const n of g.fallen) if (n) shine(n.pos, 14);
        if (s.t > 2 && !s.up) {
          s.up = true;
          g.audio.play('bell', 0.8, 1); g.audio.music('home');
          for (const n of g.fallen) if (n) { const r = n.char.ragdoll; if (r) { n.yaw = r.yaw(); n.char.rise(); } n.hp = 5; n.behave = 'idle'; n.down = 0; }
          m.locked = true;
        }
        if (s.up && s.t > 5 && !s.talked) {
          s.talked = true;
          m.locked = false;
          const [rama, lak] = g.fallen, c = rama?.pos ?? m.pos;
          m.place(onGround(g, c.x + 1.2, c.z + 3), Math.PI);
          lak?.place(onGround(g, c.x + 2.2, c.z + 0.3), 0);
          g.talk(awake, { 'Rāma': rama, 'Lakṣmaṇa': lak, 'Jāmbavān': g.elder }, () => s.go(6));
        }
        break;
      case 6: if (s.enter()) g.next(); break;
    }
  },
  checkpoint(g, n) {
    if (g.clock > 5.9 && g.clock < 20) g.clock = Math.min(g.clockAt ?? 0.2, 3.4);
    const o = g.P.oshadhi;
    if (n === 1) { const f = field(50, 0); g.m.place(onGround(g, f.x, f.z), Math.PI); return 1; }
    g.m.place(onGround(g, o.x, o.z), 0);
    if (n === 4 && !g.deeds.load) return 3;
    return n;
  },
  end(g) { g.hud.setTimer(''); g.m.locked = false; },
};

// ------------------------------------------------------------ home
const LAST = [{ title: 'Rāvaṇa’s last guard', men: 9, most: 5, at: 3, hp: 3, skill: 0.35 }];
const lastDay = [
  N('Kumbhakarṇa was dead, and Indrajit, and all the great captains. On the last day Rāvaṇa came out himself.'),
  say('Rāvaṇa')('Ten times I have cut the string of my own life to please the gods. I will not beg it now from a man who walks about in bark.', 'proud fist'),
  R('Nobody asked you to beg. You were only asked to give back what was not yours.', 'stern open'),
  say('Rāvaṇa')('It is too late for that.', 'angry shake'),
  R('Yes. I am sorry for it.', 'sad nod'),
];
const tellSita = [
  H('Mother, it is finished. Rāvaṇa is dead. Rāma is well, and Lakṣmaṇa, and he has sent me first, so that you should not wait a moment longer than you must.', 'joy namaste'),
  N('Sītā opened Her mouth, and could not speak.'),
  H('Will you say nothing to me?', 'plead open'),
  ['Sītā', 'I was looking for something to give you, Hanumān. There is no gold or jewel, and no kingdom in the three worlds, that is worth what you have just said.', 'joy heart'],
  { choose: [
    { text: 'I have seen you smile. I am paid.', how: 'tender heart' },
    { text: 'These women frightened you all year. Say the word, and I will frighten them.', how: 'stern point', then: [['Sītā', 'No. They did as their king told them. Let there be somebody in Laṅkā today who is not afraid.', 'tender shake']] },
  ] },
  ['Sītā', 'I should like to see my husband now.', 'tender open'],
  N('So She was brought out of the garden, and what had been parted for a year was whole again. The gods filled the sky to look at it, and Vibhīṣaṇa was made king of Laṅkā.'),
  R('Fourteen years end tomorrow. If I am one day late, my brother Bharata has sworn to walk into the fire. Hanumān, go ahead of us. Tell him we are coming home.', 'plead open'),
];
const bharata = [
  N('Outside the city Bharata sat on the ground, thin and in deerskin, before a pair of wooden sandals. Beside him a fire had been laid, and was not yet lit.'),
  H('Prince, the one you grieve for asks after your health. He is coming. He is well. You will see him today.', 'joy namaste'),
  N('Bharata stood up, and fell down, and got up again, and held on to Hanumān, and wept on his shoulder.'),
  ['Bharata', 'Are you a god, or a man? For this news I would give you a hundred thousand cows. Sit down. No, stand up. Tell me everything. How is he coming? Is he thin?', 'joy open'],
  { choose: [
    { text: 'He is coming through the air, in a chariot like a mountain of flowers.', how: 'joy sweep' },
    { text: 'He is not so thin as you are.', how: 'tender open' },
  ] },
  ['Bharata', 'Light the lamps! Every lamp there is! Sweep the road, and hang the gates with flowers. He is coming home.', 'joy fist'],
];
const crowning = [
  N('That night there was no dark street in Ayodhyā. Vasiṣṭha poured the water of the four seas over Rāma’s head, and Bharata held the white umbrella, and would not let anybody else have it.'),
  R('I have given presents to everyone but one. I do not know what to give him.', 'warm open'),
  ['Sītā', 'I do.', 'joy nod'],
  N('She unclasped the pearls that Rāma had put about Her neck, and looked at Hanumān, and he came and bowed, and She put them on him. They lay on his chest like moonlight on a mountain.'),
  R('Now ask me for something yourself.', 'tender open'),
  { choose: [
    { text: 'As long as people tell your story, let me live to hear it.', how: 'tender namaste', set: { boon: 'story' } },
    { text: 'Let me never want anything but to serve you.', how: 'tender heart', set: { boon: 'serve' } },
  ] },
  R('So be it. As long as the hills stand and the rivers run, they will tell it. And wherever they do, there you shall be.', 'tender heart'),
];

const ayodhyaChapter = {
  id: 'ayodhya', music: 'havoc', needs: ['rama', 'lakshmana', 'sugriva', 'vibhishana', 'citizen', 'vanara'], setu: 9,
  title: 'The Road Home',
  line: 'Fourteen years to the day. Every window in Ayodhyā had a lamp in it.',
  close: 'Wherever this story is told, it is said, one listener sits at the back with his palms joined and his eyes full of tears. The whole land is open to you now.',
  clock: [11, 4800],
  clearing: (g) => { const s = g.P.ayodhyaSeats[0].at; return { x: s.x + 1.7, z: s.z + 6, r: 17 }; },
  start(g) {
    g.sizes = [1.7]; g.m.sizeTarget = 1.7;
    g.m.canFly = false;
    g.combat.felled = 0;
    const at = (d, e) => { const f = field(d, e); return onGround(g, f.x, f.z); };
    g.fieldAt = at;
    g.m.place(at(56, 5), 0);
    g.cam.yaw = Math.PI;
    g.princes = [['rama', 58, -2, 'Rāma'], ['lakshmana', 63, 1, 'Lakṣmaṇa']].map(([k, d, e, name]) => g.cast.add(k, { at: at(d, e), yaw: 0, name }));
    g.king = g.cast.add('ravana', { at: at(20, 0), yaw: Math.PI, name: 'Rāvaṇa', scale: 1.5 });
  },
  update(g, s) {
    const m = g.m, [rama, lak] = g.princes, king = g.king;
    switch (s.i) {
      case 0:
        if (s.enter()) {
          g.goal('The last day', '');
          if (g.checkpoint) { s.go(1); break; }
          g.talk(lastDay, { 'Rāvaṇa': king, 'Rāma': rama }, () => { g.checkpoint = 1; s.go(1); });
        }
        break;
      case 1:
        if (s.enter()) {
          g.goal('Keep Rāvaṇa’s guard away from Rāma', 'Strike with <kbd>F</kbd>, dodge with <kbd>Q</kbd>.');
          s.waves = new Waves(g, LAST, () => g.fieldAt(12 + Math.random() * 8, (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 12)));
          g.audio.play('roar', 1, 0.7);
        }
        // The two archers' duel goes on over their heads.
        s.shot = (s.shot ?? 2) - g.dt;
        if (rama) { rama.drawn = s.shot < 1.2 ? 1 : 0; if (king) rama.yaw = Math.atan2(king.pos.x - rama.pos.x, king.pos.z - rama.pos.z); }
        if (s.shot < 0 && king && rama) {
          s.shot = 2.6 + Math.random() * 1.6;
          g.deeds.shoot(rama.pos.clone().add(V(0, 1.55, 0)), king.pos.clone().add(V((Math.random() - 0.5) * 2, 2.4, 0)), { speed: 70, then: (d, p) => { g.fx.burst('spark', p, 18, 8, 0.4, 0.14, 1); g.audio.play('clang', 0.5, 0.8); king.char.reel.hit(d, 0.6); } });
        }
        if (s.waves.update(g.dt) === 'done') s.go(2);
        break;
      case 2: {
        if (s.enter()) {
          g.goal('', '');
          m.locked = true;
          g.say('Then Rāma set to his string the arrow that Brahmā had made, with the wind in its feathers and the sun in its head.', '', 6);
          if (rama) { rama.drawn = 1; if (king) rama.yaw = Math.atan2(king.pos.x - rama.pos.x, king.pos.z - rama.pos.z); }
        }
        const from = (rama?.pos ?? m.pos).clone().add(V(0, 1.55, 0)), to = (king?.pos ?? g.fieldAt(20, 0)).clone().add(V(0, 1.95, 0));
        g.cam.cinematic = s.t < 4.2 ? { pos: from.clone().add(V(2.1, 0.5, 2.6)), look: from.clone().add(V(-0.3, 0, 0)), rate: 5, fov: 40 } : { pos: to.clone().add(V(4.4, 0.8, -6.5)), look: to, rate: 9, fov: 44 };
        if (s.t < 4 && Math.random() < g.dt * 40) g.fx.spawn('ember', from.x + 0.1, from.y + (Math.random() - 0.5) * 0.4, from.z + 0.8, 0, 0.4, 0, 0.6, 0.025);
        if (s.t > 4 && !s.sent) {
          s.sent = true;
          g.audio.play('conch', 0.8, 1.2);
          g.deeds.shoot(from, to, { speed: 30, big: 2, glow: true, then: (d, p) => {
            g.flash = 0.9; g.cam.shake = 1; g.audio.play('strike', 1, 0.6); g.audio.play('cry', 0.9, 0.6);
            if (king) { king.hp = 0; king.lies = 1e9; g.combat.blood.spray(p, d, 0.9, 1.4); king.char.wound(p, d, 0.16); king.fling(d.clone().multiplyScalar(5).setY(2), p); }
            s.hit = s.t;
          } });
        }
        if (s.hit && s.t > s.hit + 3.4) {
          g.cam.cinematic = null; m.locked = false; if (rama) rama.drawn = 0;
          g.checkpoint = 3; s.go(3);
        }
        break;
      }
      case 3:
        if (s.enter()) {
          g.audio.music('sita');
          g.sizes = [1]; m.sizeTarget = 1; m.canFly = true;
          g.sita = g.cast.add('sita', { at: g.P.sita, yaw: g.P.sitaYaw, clip: 'sit', name: 'Sītā' });
          g.goal('Tell Sītā', 'Over the wall, to the grove. You may fly.', g.P.sita, 'Sītā');
          g.hud.setStrip('The bow fell from Rāvaṇa’s hand. For a moment there was no sound at all, and then it began to rain flowers.');
        }
        if (Math.random() < g.dt * 40 && s.t < 14) { const c = g.camera.position; g.fx.spawn('petal', c.x + (Math.random() - 0.5) * 30, c.y + 9, c.z + (Math.random() - 0.5) * 30, 0, -2, 0, 7, 0.3); }
        if (!s.talked && m.mode === 'ground' && m.pos.distanceTo(g.P.sita) < 5.5) {
          s.talked = true;
          if (rama && g.sita) rama.place(g.P.sita.clone().add(V(-3.2, 0, 1.4)), 1.4);
          g.talk(tellSita, { 'Sītā': g.sita, 'Rāma': rama }, () => { g.checkpoint = 4; s.go(4); });
        }
        break;
      case 4:
        if (s.enter()) {
          g.audio.music('leap');
          const p = g.P.ayodhyaGate;
          g.brother = g.cast.add('lakshmana', { at: onGround(g, p.x + 2, p.z + 2), yaw: 0, name: 'Bharata' });
          g.pyre = g.deeds.put('hearth', onGround(g, p.x + 4.4, p.z + 1.6).add(V(0, 0.1, 0)));
          g.goal('Fly ahead to Ayodhyā and find Bharata', 'North over the sea, then east of the great mountain to the river.', p, 'Bharata');
          m.sizeTarget = 1; g.sizes = [1, 2.6];
        }
        if (!s.talked && m.mode === 'ground' && m.pos.distanceTo(g.P.ayodhyaGate) < 9) {
          s.talked = true; g.sizes = [1]; m.sizeTarget = 1;
          g.talk(bharata, { 'Bharata': g.brother }, () => { g.checkpoint = 5; s.go(5); });
        }
        break;
      case 5: {
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; }
        if (s.t > 1.1 && !s.set) {
          s.set = true;
          for (const n of [...g.cast.list]) g.cast.remove(n);
          g.clock = 20.6;
          g.audio.music('home');
          const [sa, sb] = g.P.ayodhyaSeats, c = sa.at.clone().add(sb.at).multiplyScalar(0.5), hall = (x, z) => V(c.x + x, sa.floor + 0.05, c.z + z);
          s.rama = g.cast.add('rama', { at: hall(-1.15, 0), yaw: 0, name: 'Rāma', seat: sa });
          s.sita = g.cast.add('sita', { at: hall(1.15, 0), yaw: 0, name: 'Sītā', seat: sb });
          g.cast.add('lakshmana', { at: hall(-4.2, 0.6), yaw: 0.7, name: 'Lakṣmaṇa' });
          g.cast.add('lakshmana', { at: hall(4.2, 0.6), yaw: -0.7, name: 'Bharata' });
          g.cast.add('sugriva', { at: hall(-5.6, 4.2), yaw: 1.7, name: 'Sugrīva' });
          g.cast.add('vibhishana', { at: hall(5.6, 4.2), yaw: -1.7, name: 'Vibhīṣaṇa' });
          g.cast.add('angada', { at: hall(-5.8, 6.4), yaw: 1.9, name: 'Aṅgada' });
          g.cast.add('jambavan', { at: hall(5.8, 6.4), yaw: -1.9, name: 'Jāmbavān' });
          for (let i = 0; i < 6; i++) g.cast.add(['citizen', 'sage', 'vanara'][i % 3], { at: hall((i % 2 ? 1 : -1) * (3 + (i >> 1) * 1.1), 9.5 + (i >> 1)), yaw: Math.PI });
          m.place(hall(0, 5.2), Math.PI);
          g.cam.yaw = 0; g.cam.cut = true;
        }
        if (s.t > 2.6 && !s.talked) { s.talked = true; m.locked = false; g.hud.fadeTo(false); g.talk(crowning, { 'Rāma': s.rama, 'Sītā': s.sita }, () => s.go(6)); }
        break;
      }
      case 6:
        if (s.enter()) { g.goal('Rāma is king', 'Jaya Śrī Rāma.'); g.fx.burst('petal', g.m.pos.clone().add(V(0, 5, 0)), 300, 8, 6, 0.3, 1); g.audio.play('conch', 0.9); }
        if (s.t > 4) g.next();
        break;
    }
  },
  checkpoint(g, n) {
    if (n === 1) {
      for (const x of [...g.cast.list]) if (x.kind === 'guard') g.cast.remove(x);
      g.combat.felled = 0;
      g.m.place(g.fieldAt(52, 4), 0);
      return 1;
    }
    if (n === 3) { if (g.sita && g.cast.list.includes(g.sita)) g.cast.remove(g.sita); g.m.place(g.fieldAt(50, 3), 0); return 3; }
    if (n === 4) { for (const x of [g.brother]) if (x && g.cast.list.includes(x)) g.cast.remove(x); g.m.place(g.P.sita.clone().add(V(4, 1, 4)), Math.PI); return 4; }
    if (n >= 5) return 5;
    return false;
  },
  end(g) { g.m.locked = false; g.cam.cinematic = null; g.hud.fadeTo(false); },
};

export const AFTER = [bridgeChapter, gateChapter, herbsChapter, ayodhyaChapter];
