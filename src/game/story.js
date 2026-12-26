// The story, chapter by chapter. The eight here are the Sundara Kāṇḍa, from
// Mount Mahendra to the return leap; what goes before them is in before.js and
// what comes after in after.js, and roam.js is the open world. Every quoted
// line here is from Krishna Dharma's retelling; the objectives in between are
// the game's own words.

import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { LANKA, GROVE, MAHENDRA, ARISTA, MAINAKA, SURASA, SIMHIKA } from '../world/layout.js';
import { clamp, rng } from '../core/math.js';
import * as S from './scripts.js';
import { trodden } from '../render/paint.js';
import { Waves } from './deeds.js';
import { BEFORE } from './before.js';
import { FIRST } from './princes.js';
import { WAR } from './war.js';
import { AFTER } from './after.js';
import { ROAM } from './roam.js';
import { lankaComes, lankaFalls, ashore, surasaRises, surasaOpens, mainakaRises, shadowCaught, tailLit } from './scenes.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Q = {
  leap: 'With a great cry of “Victory to Rāma!” Hanumān sprang upwards with tremendous force, pressing the mountain deep into the earth.',
  sky: 'Hanumān flew forcefully into the morning sky.',
  mainaka: 'The golden-peaked mountain rose swiftly and shone beautifully, with Nāgas and Kinnaras sporting on its slopes.',
  surasa: 'As the Nāga grew even further Hanumān suddenly contracted himself down to the size of a thumb.',
  boon: '“I have honored Brahmā’s boon. Now let me pass and fulfill my mission. I wish you well.”',
  shadow: 'Desiring to devour him, she used her mystic power to suddenly seize his shadow as it sped over the water. Hanumān felt his progress arrested.',
  island: 'Soon he saw in the distance a large island which appeared like a mass of clouds on the horizon.',
  normal: 'Hanumān returned to his normal size in order to avoid being seen.',
  sailing: 'The city gave off a roaring sound and appeared like the capital of the gods. To Hanumān it seemed to be sailing in the air.',
  gate: 'Reaching the northern gate Hanumān sat in thought.',
  moon: 'That night the full moon rose in a clear sky, appearing like a swan swimming in a lake.',
  deity: 'As he approached the wall, however, the presiding deity of Lanka came before him. She was fierce and ugly and she gave out a horrible yell.',
  blow: 'Unmoved by that blow and becoming furious, Hanumān clenched his fist and hit her but without his full force, as she was a woman. Nevertheless, struck by Hanumān, the demon goddess fell prostrate to the ground.',
  pass: 'The Rākṣasī told Hanumān to proceed into the city and then she disappeared.',
  cat: 'Hanumān assumed a form no bigger than a cat.',
  road: 'He moved along the main road, which was lit by celestial gems studding the golden archways along its sides.',
  pushpaka: 'Hanumān was astonished to see the mountain-like chariot, which hung suspended in the air.',
  house: 'Within, lamps burned like the eyes of a sleeping serpent. Hanumān went from hall to hall without a sound.',
  snoring: 'Hanumān looked with disgust upon the great demon, who lay snoring like an elephant.',
  flowers: 'Those trees, with their thousands of bright red blossoms appearing in every season, seemed as though made entirely of flowers.',
  diamond: 'The woman was clad in soiled garments, but She was beautiful, like a diamond covered in dust.',
  ring: 'He handed it to Sītā and She immediately recognized it. She was now convinced by Hanumān.',
  veil: 'She sat lost in thought of Rāma for some time, looking like the bright moon seen through a veil of clouds.',
  jewel: '“Give this gem to Rāma and say to Him, ‘Even as Viṣṇu rescued the Goddess Earth from the depths of the ocean, You should descend into the midst of the Rākṣasas and save Me.’”',
  thousand: '“Victory to Rāma and Lakṣman! I am Hanumān, the son of the wind-god, and I am here as Rāma’s servant. Not even a thousand Rāvaṇas can withstand me.”',
  brahmastra: 'Indrajit fitted to his bow the special arrow he reserved for the brahmāstra. He chanted the mantras sacred to Brahmā and released the missile.',
  boonB: 'Hanumān had been given a boon by Brahmā that the brahmāstra would only be effective upon him for a short while. He knew he would soon be released.',
  cold: 'At once Hanumān felt the fire on his tail to be cold.',
  rooftops: 'He bounded across the rooftops and made his way toward the city’s northern gate.',
  molten: 'Molten gold and silver flowed in rivulets carrying sparkling gems of every description.',
  ablaze: 'It seemed as if the whole of the Trikuta mountain was ablaze. Huge scarlet and orange flames leapt up and dense palls of black smoke hung like clouds around the mountain.',
  charanas: '“Hanumān has achieved a great and marvelous feat. This city of Lanka, thickly crowded with demons, has been burnt on all sides. It now stands as if shrieking and yet the gentle Sītā has not been harmed in the least.”',
  accomplished: 'Hanumān rose high into the sky and soared away from Lanka, his mission accomplished.',
};

/** A tiny step machine shared by the chapters. */
class Steps {
  constructor(fresh = false) { this.i = 0; this.t = 0; this.entered = false; this.fresh = fresh; }
  /** On to step i. In a `fresh` chapter whatever the last step noted here is forgotten. */
  go(i) {
    if (this.fresh) for (const k of Object.keys(this)) if (k !== 'fresh') delete this[k];
    this.i = i; this.t = 0; this.entered = false;
  }
  enter() { if (this.entered) return false; this.entered = true; return true; }
}

const northGate = () => V(0, LANKA.plateauY, -LANKA.wallR - 30);
const northRampart = () => V(0, LANKA.plateauY + 14, -LANKA.wallR);

const SUNDARA = [
  // ------------------------------------------------------------------ 1
  {
    id: 'mahendra', music: 'dawn', flows: true,
    title: 'Mount Mahendra',
    line: 'Hanumān bounds to Mahendra, whose peak pierces the clouds.',
    hour: 0.12,
    start(g) {
      const p = g.P.mahendra.clone().add(V(-30, 0, 70));
      p.y = heightAt(p.x, p.z) + 0.3;
      g.m.place(p, Math.PI);
      g.m.canFly = false;
      g.sizes = [1];
      g.cam.yaw = 0;
      // The search party: Aṅgada and Jāmbavān, waiting on the slope.
      const help = () => S.angadaHelp();
      g.vanaras = {
        'Aṅgada': g.cast.add('angada', { at: p.clone().add(V(2, 0, -4.5)), yaw: 0.35, name: 'Aṅgada', talk: help }),
        'Jāmbavān': g.cast.add('jambavan', { at: p.clone().add(V(-2.2, 0, -4.2)), yaw: -0.4, name: 'Jāmbavān', talk: help, clip: 'sit', rock: true }),
      };
    },
    update(g, s) {
      switch (s.i) {
        case 0:
          // Jāmbavān reminds him who he is.
          if (s.enter()) g.goal('Listen to Jāmbavān', '');
          // Wait until he is standing on the slope, so the scene never
          // freezes him in mid-air.
          if (s.talking || g.m.mode !== 'ground') break;
          s.talking = true;
          if (!g.flags.awakened && (g.vanaras['Jāmbavān'] || g.vanaras['Aṅgada'])) g.talk(S.jambavanAwakens, g.vanaras, () => { g.flags.awakened = true; s.go(1); });
          else s.go(1);
          break;
        case 1:
          if (s.enter()) {
            g.fetch(['surasa']); // she will be wanted soon
            g.goal('Swing through the trees on Mahendra’s slopes', 'Hold <kbd>E</kbd> or right mouse near a treetop; let go on the upswing. Ask Aṅgada (<kbd>F</kbd>) if unsure.');
          }
          if (g.ev.catch || s.t > 40) s.go(2);
          break;
        case 2:
          if (s.enter()) g.goal('Climb to the launch rock on the summit', 'Run up walls and trees; vault low walls; <kbd>Space</kbd> again in mid-air dashes to a perch.', g.P.mahendra, 'Summit');
          if (g.m.pos.distanceTo(g.P.mahendra) < 12 && g.m.mode === 'ground') s.go(3);
          break;
        case 3:
          if (s.enter()) {
            g.m.canFly = true;
            g.cam.faceTo(V(0, 0, 0), g.m.pos);
            g.goal('The great leap: face Lanka, to the south', 'Stand still, hold <kbd>Space</kbd> until the ring is full, then let go.', V(0, 60, 0), 'Lanka');
          }
          if (g.ev.flight) {
            g.say(Q.leap, '', 6);
            g.say(Q.sky, '', 4);
            g.fx.burst('petal', g.m.pos, 400, 22, 7, 0.5, 1);
            g.audio.play('conch', 0.8);
            g.cam.shake = 1;
            g.next();
          }
          break;
      }
    },
  },
  // ------------------------------------------------------------------ 2
  {
    id: 'leap', music: 'leap', flows: true, needs: ['surasa'],
    title: 'The Great Leap',
    line: 'Eight hundred miles of open sea between Mahendra and Lanka.',
    hour: 0.2,
    start(g, fromPrev) {
      g.m.canFly = true;
      g.sizes = [1];
      // (If he took off from somewhere else, the leap still begins at Mahendra.)
      if (!fromPrev || g.m.pos.distanceTo(g.P.mahendra) > 900) {
        const p = g.P.mahendra.clone().add(V(0, 60, 80));
        g.m.place(p, 0);
        g.m.startFlight(V(0, 0, 1));
        g.cam.yaw = Math.PI;
      }
      const pts = [];
      for (let z = MAHENDRA.z + 500; z < MAINAKA.z - 300; z += 260) pts.push({ p: V(MAHENDRA.x + (z - MAHENDRA.z) * -0.03, 150 - (z - MAHENDRA.z) * 0.02, z), r: 16 });
      g.rings.set(pts);
      g.mainaka.start();
    },
    update(g, s) {
      g.setHour(0.2 + 0.15 * clamp((g.m.pos.z - MAHENDRA.z) / (MAHENDRA.z * -1), 0, 1), 0.3);
      if (s.i) g.checkpoint = s.i;
      switch (s.i) {
        case 0:
          if (s.enter()) g.goal('Fly south through the rings', 'Steer with the view. <kbd>Shift</kbd> to speed, <kbd>Q</kbd> to dive.', null);
          g.target = g.rings.target;
          g.targetLabel = `${g.rings.remaining} rings`;
          if (g.rings.remaining === 0) s.go(1);
          if (g.m.mode !== 'fly' && g.m.mode !== 'air') g.hud.setPrompt('In the air, <kbd>Shift</kbd> + <kbd>Space</kbd> takes flight again.');
          break;
        case 1:
          if (s.enter()) {
            if (!g.flags.metMainaka && g.mainaka.rise < 0.5) { g.flags.metMainaka = true; g.cam.cut = true; mainakaRises(g, () => { g.cam.yaw = Math.atan2(g.m.pos.x - g.mainaka.peak.x, g.m.pos.z - g.mainaka.peak.z); }); }
            g.say(Q.mainaka); g.goal('Maināka rises from the sea', 'Touch his golden peak respectfully, then fly on. Do not rest.', g.mainaka.peak, 'Peak'); 
          }
          g.target = g.mainaka.peak;
          if (!s.talked && g.m.pos.distanceTo(g.mainaka.peak) < 45) {
            s.talked = true;
            g.audio.play('bell', 0.8);
            g.fx.burst('spark', g.mainaka.peak, 120, 20, 1.5, 0.5, 1);
            g.talk(S.mainaka, {}, () => s.go(2));
          }
          break;
        case 2:
          if (!s.met) {
            // The sea is empty, until he is nearly over the place.
            if (s.enter()) g.goal('Fly on to the south', '', V(g.surasa.centre.x, 90, g.surasa.centre.z), 'South');
            if (g.film.on || g.dialogue.active) break;
            const jaws = () => surasaOpens(g, () => { s.met = true; });
            if (g.flags.metSurasa) { s.met = true; break; }
            if (g.m.pos.distanceTo(g.surasa.centre) < 470) { g.flags.metSurasa = true; g.goal('', ''); surasaRises(g, () => g.talk(S.surasa, { 'Surasā': g.surasa.she }, jaws)); }
            break;
          }
          if (!s.jaws) {
            s.jaws = true;
            if (!g.surasa.active) g.surasa.start();
            g.sizes = [1, 0.3];
            g.goal('Surasa, mother of the Nāgas, blocks the sky', 'Her jaws only widen. Shrink (<kbd>X</kbd>) to the size of a thumb and fly through.', g.surasa.centre, 'Surasa');
          }
          g.target = g.surasa.centre;
          if (g.setEv === 'bounce') g.hud.setStrip('She opens her mouth wider than you can grow. Become small.');
          if (g.setEv === 'through') {
            g.m.sizeTarget = 1;
            g.sizes = [1];
            g.audio.play('bell', 0.8, 1.5);
            // In her own form again, she lets him go.
            surasaRises(g, () => g.talk([['', Q.surasa], ['Hanumān', Q.boon.replace(/[“”]/g, '')], ['Surasā', 'Go, best of monkeys, and may you succeed. I only wished to test your strength.', 'warm open']], { 'Surasā': g.surasa.she }, () => { g.surasa.leave(g); s.go(3); g.cam.yaw = Math.PI; g.cam.cut = true; }), { back: true });
          }
          break;
        case 3:
          if (s.enter()) { g.simhika.start(); g.goal('Fly on toward Lanka', '', V(SIMHIKA.x, 90, SIMHIKA.z), 'South'); }
          if (g.setEv === 'seize') {
            g.say(Q.shadow, '', 6);
            g.audio.play('roar', 0.8, 0.7);
            if (!g.flags.caught) { g.flags.caught = true; shadowCaught(g); }
            g.goal('Simhika holds your shadow', 'Dive (<kbd>Q</kbd>) straight into her open mouth and tear your way out.', g.simhika.mouth, 'Simhika');
          }
          if (g.simhika.grip > 0) g.target = g.simhika.mouth;
          if (g.setEv === 'burst') {
            g.m.startFlight(V(0, 0, 1));
            g.m.vel.y = 45;
            g.audio.play('strike', 1, 0.6);
            g.cam.shake = 1.2;
            g.hud.setStrip('He tore her apart and burst out from her side; she fell dead into the sea.');
            s.go(4);
          }
          break;
        case 4:
          if (s.enter()) { g.say(Q.island, '', 5); g.say(Q.normal, '', 4); g.goal('Land on the shore of Lanka', 'Lose height near the coast, or press <kbd>E</kbd> to drop out of flight.', V(0, 10, -LANKA.islandR + 40), 'Lanka'); }
          if (g.m.mode === 'ground' && Math.hypot(g.m.pos.x, g.m.pos.z) < LANKA.islandR && !s.shore) { s.shore = true; g.mainaka.stop(); ashore(g, V(0, 0, 0), () => g.next()); }
          break;
      }
    },
    checkpoint(g, n) {
      const back = [null, [g.mainaka.peak, -260, 40], [g.surasa.centre, -300, 0], [V(SIMHIKA.x, 90, SIMHIKA.z), -420, 0], [V(0, 90, -LANKA.islandR), -420, 0]][n];
      g.surasa.stop(); g.surasa.go(g); g.simhika.stop(g.m); g.rings.clear();
      g.sizes = [1]; g.m.sizeTarget = 1;
      g.m.place(back[0].clone().add(V(0, back[2], back[1])), 0);
      g.m.startFlight(V(0, 0, 1));
      g.cam.yaw = Math.PI;
      return n;
    },
    end(g) { g.mainaka.stop(); g.surasa.stop(); g.surasa.go(g); g.simhika.stop(g.m); g.rings.clear(); },
  },
  // ------------------------------------------------------------------ 3
  {
    id: 'island', music: 'city', flows: true,
    title: 'The Golden City',
    line: 'Trikuta’s summit, ringed by a golden wall hung with small golden bells.',
    hour: 0.42,
    start(g, fromPrev) {
      g.m.canFly = false;
      g.sizes = [1];
      if (!fromPrev) {
        const p = V(20, 0, -LANKA.islandR + 90);
        p.y = heightAt(p.x, p.z) + 1;
        g.m.place(p, Math.PI);
        g.cam.yaw = 0;
      }
    },
    update(g, s) {
      switch (s.i) {
        case 0:
          if (s.enter()) { g.say(Q.sailing, '', 6); g.goal('Make your way up Trikuta to the northern gate', 'Swing from the forest canopy; climb what you can’t run.', northGate(), 'Northern gate'); }
          if (g.m.pos.distanceTo(northGate()) < 30) s.go(1);
          break;
        case 1:
          if (s.enter()) { g.say(Q.gate, '', 3); g.goal('Wait for nightfall', 'Rest here a moment.'); g.talk(S.atTheGate, {}, () => { s.waited = true; }); }
          if (!s.waited) break;
          g.setHour(1, 0.09);
          if (s.t > 2 && !s.moon && g.hour > 0.8) { s.moon = true; g.say(Q.moon, '', 6); g.audio.play('bellLow', 0.6); }
          if (g.hour > 0.97 && s.t > 6) s.go(2);
          break;
        case 2:
          if (s.enter()) {
            g.say(Q.deity, '', 6);
            g.audio.play('roar', 1);
            const at = northGate().add(V(0, 0, 14));
            s.deity = g.cast.add('rakshasi', { at, yaw: Math.PI, scale: 1.9, clip: 'fight', name: 'Laṅkā', hp: 14, skill: 0.35, gentle: true, speed: 4.8, peace: true });
            g.goal('The presiding deity of Lanka bars the way', 'Strike with <kbd>F</kbd>, three in a row to break her guard. Dodge with <kbd>Q</kbd>.', at, 'Lanka');
            g.checkpoint = 2;
            if (s.deity) { s.deity.restClip = 'fight'; const met = g.flags.metLanka; g.flags.metLanka = true; lankaComes(g, s.deity, () => g.talk(met ? S.lankaAgain : S.lankaBars, { 'Laṅkā': s.deity }, () => {
              // She has struck the first blow; now it is a fight.
              const n = s.deity;
              n.full = n.hp; n.peace = false; n.behave = 'chase';
              g.combat.boss = n;
              g.combat.hurt(12, V(0, 0, 1), { harm: 12, push: 9 }, n);
            })); }
          }
          if (!s.deity) { if (s.t > 7) s.go(3); break; }
          g.target = s.deity.pos;
          s.deity.lies = 1e9; // she will get up again, humbled
          if (s.deity.hp <= 0) { g.combat.boss = null; s.go(3); }
          break;
        case 3:
          if (s.enter()) {
            g.say(Q.blow, '', 7);
            s.done = false;
            const tell = () => g.talk(S.lankaYields, s.deity ? { 'Laṅkā': s.deity } : {}, () => { s.done = true; });
            if (s.deity) lankaFalls(g, s.deity, tell); else tell();
          }
          if (s.done) g.next();
          break;
      }
    },
    checkpoint(g) {
      for (const n of [...g.cast.list]) g.cast.remove(n);
      g.m.place(northGate().add(V(0, 1, -14)), 0);
      g.cam.yaw = Math.PI;
      return 2;
    },
  },
  // ------------------------------------------------------------------ 4
  {
    id: 'night', music: 'night', flows: true,
    title: 'Search by Moonlight',
    line: 'House after house, under a full moon, no bigger than a cat.',
    hour: 1,
    start(g) {
      g.sizes = [0.35, 1];
      g.m.sizeTarget = 0.35;
      g.m.size = 0.35;
      const p = V(0, 0, -LANKA.wallR + 18);
      p.y = heightAt(p.x, p.z) + 1;
      g.m.place(p, Math.PI);
      g.cam.yaw = 0;
      g.stealth = true;
      // Patrols along the avenues and around the palace.
      const R = rng(77);
      const avenues = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
      for (const a of avenues) {
        for (const [r0, r1] of [[170, 260], [290, 400]]) {
          const off = R.range(-6, 6);
          const p0 = V(Math.cos(a) * r0 + Math.cos(a + 1.57) * off, 0, Math.sin(a) * r0 + Math.sin(a + 1.57) * off);
          const p1 = V(Math.cos(a) * r1 + Math.cos(a + 1.57) * off, 0, Math.sin(a) * r1 + Math.sin(a + 1.57) * off);
          g.cast.add('guard', { at: p0, path: [p1, p0], behave: 'patrol', speed: 1.5 });
        }
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const path = [0, 1, 2].map((k) => { const b = a + k * 0.35; return V(Math.cos(b) * 112, 0, Math.sin(b) * 112); });
        g.cast.add('guard', { at: path[0], path: [...path, path[1]], behave: 'patrol', speed: 1.3 });
      }
      // Rāvaṇa asleep in his house, and all his household with him.
      g.household.reset(true);
    },
    update(g, s) {
      const palace = V(0, heightAt(0, 0), -110);
      const tree = simshapaTop(g);
      switch (s.i) {
        case 0:
          if (s.enter()) { g.say(Q.cat, '', 3); g.say(Q.road, '', 5); g.goal('Search the city for Sītā', 'Keep to the shadows. Lantern-bearers see far; a cat-sized monkey is hard to see.', palace, 'Rāvaṇa’s palace'); }
          if (g.m.pos.distanceTo(palace) < 30) { g.checkpoint = 1; s.go(1); }
          break;
        case 1:
          if (s.enter()) g.goal('Rise to the Pushpaka above the palace', 'Climb the terraces to the golden crown and grow to your own size (<kbd>X</kbd>). Then swing (<kbd>E</kbd>) or dash (<kbd>Space</kbd> in mid-air) up to its deck.', g.P.pushpaka, 'Pushpaka');
          if (g.m.pos.distanceTo(g.P.pushpaka) < 30) { g.say(Q.pushpaka, '', 5); g.checkpoint = 2; s.go(2); }
          break;
        case 2: {
          const I = g.P.inside, door = I.doors.reduce((a, b) => (a.distanceTo(g.m.pos) < b.distanceTo(g.m.pos) ? a : b));
          if (s.enter()) g.goal('Go into Rāvaṇa’s house', 'Its doors stand on either side of the great stair. Move softly: the watch still walks.', door, 'Door');
          g.target = door;
          if (g.indoors.has(g.m.pos)) { g.say(Q.house, '', 6); g.checkpoint = 3; s.go(3); }
          break;
        }
        case 3: {
          const need = 3, seen = Math.min(need, g.household.seen);
          if (s.enter()) s.shown = -1;
          if (s.shown !== seen) { s.shown = seen; g.goal(`Look among the sleepers for Sītā (${seen} of ${need})`, 'Go up to someone asleep and look closer. The women’s hall lies east of the throne, the banquet hall west.', g.P.inside.women, 'Women’s hall'); }
          if (seen >= need) { g.checkpoint = 4; s.go(4); }
          break;
        }
        case 4:
          if (s.enter()) { s.talked = false; g.goal('Find the king’s own chamber', 'South of the hall of audience, behind the throne.', g.P.inside.bed, 'Rāvaṇa’s chamber'); }
          if (!s.talked && g.household.queen && g.m.mode === 'ground' && g.m.pos.distanceTo(g.P.inside.bed) < 6) {
            s.talked = true;
            g.checkpoint = 5;
            g.talk(S.mandodari, {}, () => s.go(5));
          }
          break;
        case 5:
          if (s.enter()) g.goal('Run along the wall of the Aśoka grove', 'Its gate faces the palace.', g.P.groveGate, 'Grove');
          if (Math.hypot(g.m.pos.x - GROVE.x, g.m.pos.z - GROVE.z) < GROVE.r + 4) { g.say(Q.flowers, '', 6); g.checkpoint = 6; s.go(6); }
          break;
        case 6:
          if (s.enter()) g.goal('Climb the simshapa tree at the heart of the grove', '', tree, 'Simshapa');
          if (g.m.pos.distanceTo(tree) < 9) g.next();
          break;
      }
    },
    checkpoint(g, n) {
      const spots = [null, V(0, 0, -162), V(0, 0, -100), g.P.pushpaka.clone().add(V(0, 0, -20)), V(0, 0, 0).copy(g.P.inside.doors[1]), g.P.inside.throne.clone().add(V(0, 0, -14)), g.P.inside.throne.clone().add(V(0, 0, -14)), g.P.groveGate.clone()];
      const p = spots[n]?.clone();
      if (!p) return false;
      p.y = Math.max(p.y, heightAt(p.x, p.z)) + 0.3;
      g.m.place(p, Math.PI);
      return true;
    },
    end(g) { g.stealth = false; g.household.empty(); g.household.on = false; },
  },
  // ------------------------------------------------------------------ 5
  {
    id: 'sita', music: 'sita', flows: true,
    title: 'Sītā',
    line: 'Dawn in the Aśoka grove. Rāvaṇa comes, illumined by torches.',
    hour: 0.85,
    start(g, fromPrev) {
      g.sizes = [0.35, 1];
      g.m.sizeTarget = 0.35;
      if (!fromPrev) g.m.place(simshapaTop(g), 0);
      g.sita = g.cast.add('sita', { at: g.P.sita, yaw: g.P.sitaYaw, clip: 'sit', name: 'Sītā' });
      g.flags.metSita = false;
      const R = rng(5);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + 0.4;
        g.cast.add('rakshasi', { at: g.P.sita.clone().add(V(Math.cos(a) * 9, 0, Math.sin(a) * 9)), yaw: R() * 6, clip: i % 2 ? 'look' : 'idle', name: i === 1 ? 'Trijaṭā' : 'Rākṣasī' });
      }
    },
    update(g, s) {
      g.setHour(0.62, 0.05);
      const sp = g.P.sita;
      switch (s.i) {
        case 0:
          if (s.enter()) {
            g.say(Q.diamond, '', 6);
            g.goal('Stay hidden in the simshapa', 'Listen.');
            s.heard = false;
            const who = {};
            if (g.sita) who['Sītā'] = g.sita;
            const rs = g.cast.list.filter((n) => n.kind === 'rakshasi');
            if (rs[0]) who['Rākṣasī'] = rs[0];
            if (rs[1]) who['Trijaṭā'] = rs[1];
            s.wait = 3;
            s.who = who;
          }
          if (s.wait > 0) { s.wait -= g.dt; if (s.wait <= 0) g.talk(S.trijata, s.who, () => { s.heard = true; }, { overheard: true }); }
          if (s.heard && s.t > 6) s.go(1);
          break;
        case 1:
          if (s.enter()) {
            // They come in through the golden arches; we join them on the path.
            const from = g.P.groveGate.clone().lerp(sp, 0.75);
            const dir = sp.clone().sub(from).setY(0).normalize();
            const side = V(-dir.z, 0, dir.x);
            const yaw = Math.atan2(dir.x, dir.z);
            s.ravana = g.cast.add('ravana', { at: from.clone(), yaw });
            s.train = [];
            for (let i = 0; i < 6; i++) {
              const at = from.clone().addScaledVector(dir, -3 - Math.floor(i / 2) * 2.5).addScaledVector(side, i % 2 ? 1.6 : -1.6);
              s.train.push(g.cast.add('guard', { at, yaw }));
            }
            s.ravana?.walkTo(sp.clone().addScaledVector(dir, -4.5), 1.6);
            s.train.forEach((n, i) => n?.walkTo(sp.clone().addScaledVector(dir, -9 - Math.floor(i / 2) * 2.5).addScaledVector(side, (i % 2 ? 1 : -1) * (3 + i)), 1.6));
            g.hud.setStrip('Rāvaṇa comes to the grove at dawn, illumined on all sides by bright torches.');
          }
          if (s.ravana) {
            const r = s.ravana.pos;
            if (s.ravana.behave !== 'idle') g.cam.cinematic = { pos: V(r.x + 10, r.y + 7, r.z + 14), look: V(r.x, r.y + 1.6, r.z), rate: 1.5, fov: 45 };
            else if (!s.speaks) {
              // What Hanumān hears from the leaves.
              s.speaks = true;
              g.cam.cinematic = null;
              g.talk(S.ravanaThreatens, { 'Rāvaṇa': s.ravana, 'Sītā': g.sita }, () => { s.said = true; }, { overheard: true });
            }
          }
          if (s.said || (!s.ravana && s.t > 4) || (!s.speaks && s.t > 40)) s.go(2);
          break;
        case 2:
          if (s.enter()) {
            g.cam.cinematic = null;
            g.cam.cut = true;
            const gate = g.P.groveGate;
            if (s.ravana) { s.ravana.clip = null; s.ravana.walkTo(gate, 1.6); }
            for (const n of s.train || []) n?.walkTo(gate, 1.6);
            s.ready = false;
            g.talk(S.fromTheBranches, {}, () => {
              s.ready = true;
              g.goal('Go to Sītā and speak with her', 'Climb down and press <kbd>F</kbd> beside her.', sp, 'Sītā');
              if (g.sita) g.sita.talk = () => { g.sita.talk = null; g.flags.metSita = true; return S.sitaTalk; };
            });
          }
          if (s.t > 18) { if (s.ravana) g.cast.remove(s.ravana); for (const n of s.train || []) if (n) g.cast.remove(n); s.train = []; s.ravana = null; }
          if (g.flags.metSita && !g.dialogue.active) s.go(3);
          break;
        case 3:
          if (s.enter()) {
            g.say(Q.veil, '', 6);
            g.ring?.removeFromParent(); g.ring = null;
            g.m.sizeTarget = 0.35;
          }
          if (s.t > 4) g.next();
          break;
      }
    },
    end(g) { g.m.locked = false; g.cam.cinematic = null; },
  },
  // ------------------------------------------------------------------ 6
  {
    id: 'havoc', music: 'havoc', flows: true,
    title: 'Havoc in the Grove',
    line: 'Before leaving, Hanumān tests the Rākṣasas’ strength.',
    hour: 0.05,
    start(g) {
      g.sizes = [1.7];
      g.m.sizeTarget = 1.7;
      // Stand just outside the garden gate, facing out toward the city.
      const out = g.P.groveGate.clone().sub(V(GROVE.x, 0, GROVE.z)).setY(0).normalize();
      g.gateOut = out;
      const p = g.P.groveGate.clone().addScaledVector(out, 20);
      p.y = heightAt(p.x, p.z) + 2;
      g.m.place(p, Math.atan2(out.x, out.z));
      g.cam.yaw = Math.atan2(-out.x, -out.z);
      g.cam.pitch = 0.35;
      g.combat.felled = 0;
      g.waveT = 0;
    },
    update(g, s) {
      const gate = g.P.groveGate;
      switch (s.i) {
        case 0:
          if (s.enter()) {
            s.fight = false;
            if (g.waveFrom) s.fight = true;
            else g.talk(S.beforeHavoc, {}, () => {
              s.fight = true;
              g.say(Q.thousand, 'Hanumān', 7);
              g.audio.play('roar', 1, 1.2);
              g.cam.shake = 0.8;
            });
            if (!g.cast.has('guard')) { s.go(1); break; }
            g.goal('Hold the garden gate against the Kiṅkarās', 'Strike with the iron bar: <kbd>F</kbd> quick, <kbd>G</kbd> heavy. Step aside: <kbd>Q</kbd>.', null);
            g.hud.setStrip('<kbd>F</kbd><kbd>F</kbd><kbd>F</kbd><kbd>F</kbd> smashes · <kbd>F</kbd><kbd>G</kbd> throws them up · <kbd>F</kbd><kbd>F</kbd><kbd>G</kbd> whirls · <kbd>V</kbd> when the bar is half full: the roar; full: the storm');
s.waves = new Waves(g, WAVES, () => {
              const base = Math.atan2(g.gateOut.z, g.gateOut.x), a = base + (Math.random() - 0.5) * 1.9, r = 26 + Math.random() * 16;
              return gate.clone().add(V(Math.cos(a) * r, 0, Math.sin(a) * r));
            }, g.waveFrom);
          }
          if (!s.fight) break;
          {
            // They come in companies, each with its captain behind it.
            const r = s.waves.update(g.dt);
            if (r === 'done') { s.go(1); break; }
            if (r === 'next') {
              g.audio.play('conch', 0.6, 0.8);
              g.checkpoint = 1; g.waveFrom = s.waves.wave;
              g.combat.health = g.combat.max;
              g.hud.setStrip('Checkpoint');
            }
          }
          break;
        case 1:
          if (s.enter()) {
            for (const n of g.cast.list) if (n.behave === 'chase') { n.behave = 'idle'; n.peace = true; }
            g.combat.boss = null;
            g.say(Q.brahmastra, '', 6);
            g.say(Q.boonB, '', 6);
            g.audio.play('ignite', 1, 0.5);
            g.flash = 1;
            g.m.locked = true;
          }
          if (s.t > 10) { g.m.locked = false; g.next(); }
          break;
      }
    },
    checkpoint(g) {
      for (const n of [...g.cast.list]) g.cast.remove(n);
      g.m.place(g.P.groveGate.clone().addScaledVector(g.gateOut, 20), Math.atan2(g.gateOut.x, g.gateOut.z));
      return 0;
    },
    end(g) { g.m.locked = false; },
  },
  // ------------------------------------------------------------------ 7
  {
    id: 'fire', music: 'fire', needs: ['vibhishana'],
    close: 'He put out his tail in the sea, and remembered with a start that Sītā was in the city. But fire does not burn what it honours. She was safe.',
    title: 'Lanka Ablaze',
    line: '“Set his tail alight. Then parade him around the city.”',
    hour: 0.3,
    start(g) {
      g.sizes = [1, 2.2];
      g.m.sizeTarget = 1;
      g.m.canFly = false;
      const p = V(0, 0, 300);
      p.y = heightAt(p.x, p.z) + 1;
      g.m.place(p, Math.PI);
      g.cam.yaw = 0;
      g.fire.reset();
      g.tailFire = false;
      g.timeLeft = 300;
      // Rāvaṇa's court: the king, his general Prahasta and his brother.
      const f = V(Math.sin(Math.PI), 0, Math.cos(Math.PI));
      const at = (d, side) => p.clone().addScaledVector(f, d).add(V(side, 0, 0));
      g.court = {
        'Rāvaṇa': g.cast.add('ravana', { at: at(7, 0), yaw: 0, name: 'Rāvaṇa' }),
        'Prahasta': g.cast.add('guard', { at: at(4.5, 3), yaw: -0.6, name: 'Prahasta', clip: 'look' }),
        'Vibhīṣaṇa': g.cast.add('vibhishana', { at: at(4.5, -3), yaw: 0.6, name: 'Vibhīṣaṇa' }),
      };
      for (let i = 0; i < 4; i++) g.court['g' + i] = g.cast.add('guard', { at: at(-2 - (i >> 1) * 2, i % 2 ? 2.5 : -2.5), yaw: Math.PI, clip: 'fight' });
    },
    update(g, s) {
      g.setHour(0.42, 0.01);
      switch (s.i) {
        case 0:
          if (s.enter()) {
            const speakers = {};
            for (const k of ['Rāvaṇa', 'Prahasta', 'Vibhīṣaṇa']) if (g.court[k]) speakers[k] = g.court[k];
            s.free = false; g.bound = true;
            g.goal('Rāvaṇa’s court', 'You are bound. Answer them.');
            g.talk(S.court, speakers, () => {
              g.checkpoint = 1;
              tailLit(g, () => {
              s.free = true; g.bound = false;
              g.hud.setStrip('Hanumān shrank, slipped his bonds, grew again and sprang onto the rooftops.');
              for (const [k, n] of Object.entries(g.court)) if (n) g.cast.remove(n);
              g.court = {};
              });
            });
          }
          if (s.free) s.go(1);
          break;
        case 1:
          if (s.enter()) { g.say(Q.cold, '', 4); g.say(Q.rooftops, '', 5); g.goal('Set Lanka ablaze', 'Run, leap and swing across the roofs: the flaming tail lights them. <kbd>X</kbd> to grow.', V(0, 0, -LANKA.wallR)); }
          g.timeLeft -= g.dt;
          g.objectiveSub(`${g.fire.count} / 30 mansions burning`);
          g.hud.setTimer(`${Math.floor(g.timeLeft / 60)}:${String(Math.floor(g.timeLeft % 60)).padStart(2, '0')}`);
          if (g.fire.count >= 30) { g.hud.setTimer(''); s.go(2); }
          else if (g.timeLeft <= 0) { g.hud.setTimer(''); g.fail('The fire did not take hold. Try again.'); }
          break;
        case 2:
          if (s.enter()) { g.say(Q.molten, '', 5); g.say(Q.ablaze, '', 7); g.goal('Stand on the northern rampart', '', northRampart(), 'Rampart'); }
          if (g.m.pos.distanceTo(northRampart()) < 22 && g.m.pos.y > LANKA.plateauY + 6) s.go(3);
          break;
        case 3:
          if (s.enter()) {
            s.heard = false;
            g.talk([
              ['Hanumān', 'What have I done? The whole city is burning. What if Sītā has burned with it?', 'fear plead'],
              ['The Cāraṇas', Q.charanas.replace(/[“”]/g, '')],
              ['Hanumān', 'She is safe! The fire could not touch Her, any more than it could burn my tail.', 'joy fist'],
            ], {}, () => { s.heard = true; });
          }
          if (s.heard) s.go(4);
          break;
        case 4:
          if (s.enter()) g.goal('Quench your tail in the sea', 'Arista rises on the northern shore.', V(0, 0, -LANKA.islandR - 40), 'Sea');
          if (g.m.sea && (g.m.mode === 'swim' || g.m.wade > 0.45)) {
            g.tailFire = false;
            g.fx.burst('smoke', g.m.pos, 60, 6, 4, 4, 1);
            g.audio.play('splash', 1);
            g.next();
          }
          break;
      }
    },
    checkpoint(g, n) {
      // After the court: straight back onto the roofs with a fresh fire.
      if (n !== 1) return false;
      for (const k of Object.keys(g.court || {})) if (g.court[k]) g.cast.remove(g.court[k]);
      g.court = {};
      const p = V(0, 0, 300);
      p.y = heightAt(p.x, p.z) + 1;
      g.m.place(p, Math.PI);
      g.fire.reset();
      g.tailFire = true;
      g.timeLeft = 300;
      return true;
    },
    end(g) { g.hud.setTimer(''); },
  },
  // ------------------------------------------------------------------ 8
  {
    id: 'home', music: 'home',
    close: 'They came to Rāma dancing, their mouths full of honey, and Hanumān said the two words he had carried across the sea: “I saw Her.”',
    title: 'Return',
    line: 'From Arista, back across the sea to the waiting monkeys.',
    hour: 0.18,
    start(g) {
      g.tailFire = false;
      g.m.canFly = true;
      g.sizes = [0.35, 1, 2.6];
      g.m.sizeTarget = 1;
      const p = g.P.arista.clone().add(V(14, 0, -10));
      p.y = Math.max(heightAt(p.x, p.z), g.world.collider.floorAt(p.x, p.z, p.y + 30)) + 1;
      g.m.place(p, Math.PI);
      g.cam.yaw = 0;
      const pts = [];
      const a = g.P.arista, b = g.P.mahendra;
      for (let i = 1; i <= 12; i++) {
        const t = i / 13;
        const p = a.clone().lerp(b, t);
        p.y = 120 + Math.sin(t * Math.PI) * 80 + Math.sin(i * 1.7) * 25;
        p.x += Math.sin(i * 0.9) * 90;
        pts.push({ p, r: 18 });
      }
      pts.push({ p: b.clone().add(V(0, 20, 0)), r: 26 });
      g.rings.set(pts);
      g.raceT = null;
      g.splits = [];
    },
    update(g, s) {
      g.setHour(0.12, 0.02);
      switch (s.i) {
        case 0:
          if (s.enter()) g.goal('Leap from the summit of Arista', 'Hold <kbd>Space</kbd> standing still, release at full charge.');
          if (g.ev.flight) { g.say(Q.accomplished, '', 5); g.raceT = 0; s.go(1); }
          break;
        case 1: {
          if (s.enter()) g.goal('Race home to Mahendra', 'Thread every ring.');
          g.raceT += g.dt;
          g.target = g.rings.target;
          g.targetLabel = `${g.rings.remaining} rings`;
          const best = JSON.parse(localStorage.getItem('sundara.best') || 'null');
          if (g.ringPassed) {
            g.splits.push(g.raceT);
            const k = g.splits.length - 1;
            if (best && best[k] != null) {
              const d = g.raceT - best[k];
              g.hud.setTimer(`${fmt(g.raceT)} <span class="delta ${d < 0 ? 'ahead' : 'behind'}">${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}</span>`);
            }
          } else if (!g.splits.length || g.raceT - g.splits[g.splits.length - 1] > 2.5) g.hud.setTimer(fmt(g.raceT));
          if (g.rings.remaining === 0) {
            if (!best || g.raceT < best[best.length - 1]) localStorage.setItem('sundara.best', JSON.stringify(g.splits));
            g.hud.setTimer(`${fmt(g.raceT)}${best ? ` · best ${fmt(Math.min(g.raceT, best[best.length - 1]))}` : ''}`);
            s.go(2);
          }
          break;
        }
        case 2: {
          const home = g.P.mahendra;
          if (s.enter()) {
            g.goal('Land among the vānaras on Mahendra', 'Drop out of flight with <kbd>E</kbd>.', home, 'Mahendra');
            const p = home.clone();
            g.vanaras = {
              'Aṅgada': g.cast.add('angada', { at: p.clone().add(V(4, 0, 6)), yaw: Math.PI, name: 'Aṅgada' }),
              'Jāmbavān': g.cast.add('jambavan', { at: p.clone().add(V(-3, 0, 7)), yaw: Math.PI, name: 'Jāmbavān' }),
            };
          }
          if (g.m.mode === 'ground' && g.m.pos.distanceTo(home) < 40) s.go(3);
          break;
        }
        case 3:
          if (s.enter()) {
            g.hud.setStrip('The vānaras stood with joined palms as he came down upon Mahendra, which shook with the force of his landing.');
            const n = g.vanaras['Aṅgada'] || g.vanaras['Jāmbavān'];
            if (n) {
              // Palms joined, they come over to him; then they talk.
              for (const v of Object.values(g.vanaras)) v?.char.act?.gesture?.('namaste', 3.2);
              for (const v of Object.values(g.vanaras)) if (v) v.walkTo(g.m.pos.clone().add(V(v === n ? 1.8 : -1.8, 0, 2.5)), 2.2);
            }
            s.wait = n ? 2.5 : 0;
          }
          if (s.wait > 0) { s.wait -= g.dt; if (s.wait <= 0) g.talk(S.seenSita, g.vanaras, () => s.go(4)); }
          else if (s.wait === 0) { s.wait = -1; g.talk(S.seenSita, {}, () => s.go(4)); }
          break;
        case 4:
          if (s.enter()) g.next();
          break;
      }
    },
    end(g) { g.rings.clear(); g.hud.setTimer(''); },
  },
];


function simshapaTop(g) {
  let best = null, bd = 1e9;
  for (const a of g.world.anchors) {
    if (a.kind !== 'tree') continue;
    const d = Math.hypot(a.x - GROVE.simshapa.x, a.z - GROVE.simshapa.z);
    if (d < bd) { bd = d; best = a; }
  }
  return best ? V(best.x, best.y - 2, best.z) : g.P.simshapa.clone().add(V(0, 18, 0));
}

function fmt(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// Who comes against him in the grove, company by company.
const WAVES = [
  { title: 'The Kiṅkarās', men: 8, most: 5, at: 3, hp: 3, skill: 0.15, name: 'Jambumālī', scale: 1.75, captain: 13, haste: 1, line: 'Then came Jambumālī, the mighty son of Prahasta, sent out to avenge them.' },
  { title: 'The ministers’ sons', men: 7, most: 6, at: 4, hp: 4, skill: 0.35, name: 'Prince Akṣa', scale: 1.6, captain: 16, haste: 0.78, line: 'Last came Akṣa, Rāvaṇa’s young son, quick and without fear.' },
];

// The whole story, in its order; the books written later slip in between.
const every = [...BEFORE, ...FIRST, ...WAR, ...SUNDARA, ...AFTER], byId = (id) => every.find((c) => c.id === id);
/** Those met in most chapters, and all whom one chapter needs before it can begin. */
export const CORE = ['sita', 'ravana', 'guard', 'rakshasi', 'angada', 'jambavan'];
export const peopleOf = (c) => [...new Set([...(c.alone ? [] : CORE), ...(c.needs ?? [])])];
const ORDER = ['sun', 'tataka', 'bow', 'exile', 'panchavati', 'deer', 'pampa', 'crown', 'search', ...SUNDARA.map((c) => c.id), 'bridge', 'angada', 'gate', 'herbs', 'kumbha', 'indrajit', 'last', 'ayodhya', 'twins'];
export const CHAPTERS = ORDER.map(byId).filter(Boolean);
/** These may be played from the start, whatever has been finished. */
export const OPEN = CHAPTERS.findIndex((c) => c.id === 'mahendra');
export const indexOf = (id) => CHAPTERS.findIndex((c) => c.id === id);

/** Runs the current chapter. */
export class Story {
  constructor(g) {
    this.g = g;
    this.index = -1; // its place in the story; -1 in the open world
    this.now = null;
    this.steps = new Steps();
    this.waiting = false;
  }

  get chapter() { return this.now; }
  get id() { return this.now?.id; }

  /** what: a chapter's number or id, or 'roam' for the open world. */
  begin(what, fromPrev = false, asked = false) {
    const g = this.g;
    const i = typeof what === 'number' ? what : indexOf(what), c = what === 'roam' ? ROAM : CHAPTERS[i];
    if (!c) return;
    // Its people are fetched the first time they are wanted.
    const miss = asked ? [] : peopleOf(c).filter((k) => !g.cast.models[k]);
    if (miss.length) {
      const mine = (this.waiting = {}); // another chapter chosen meanwhile takes its place
      g.hud.fadeTo(true);
      g.fetch(miss).then(() => { if (this.waiting !== mine) return; this.waiting = false; g.hud.fadeTo(false); this.begin(what, fromPrev, true); });
      return;
    }
    if (this.waiting) { this.waiting = false; g.hud.fadeTo(false); }
    this.now?.end?.(g);
    g.film?.stop();
    g.dialogue?.cancel();
    // Whoever was being played, it is Hanumān again, unless the chapter says otherwise.
    g.self = 'Hanumān';
    g.bow.off = false;
    g.bow.lay();
    g.hero.wear(null);
    if (g.hero.char) g.hero.char.root.visible = true;
    g.absent = false;
    g.hud.gauge(null);
    g.combat.max = 100;
    g.cast.clear();
    g.deeds.clear();
    g.household.reset(false);
    g.loose?.reset();
    g.rings.clear();
    g.hud.clearSay();
    g.hud.setStrip('');
    g.hud.setTimer('');
    g.target = null;
    g.goalTarget = null;
    g.checkpoint = 0;
    g.waveFrom = 0;
    trodden.value.w = 0;
    g.seen = 0;
    g.combat.reset();
    g.stealth = false;
    g.clock = c.clock?.[0] ?? null; // an hour of the real day, for the chapters that keep one
    g.dayLength = c.clock?.[1];
    g.weather.set(c.sky ?? 'clear', !fromPrev);
    // Laṅkā burns in one chapter only, and still smokes in the next.
    if (c.id !== 'home') g.fire.reset();
    g.fire.setLit(c.id === 'fire' || g.fire.count > 0);
    g.world.setu.lay(c.setu ?? 0);
    g.tailFire = false;
    g.m.locked = false;
    g.m.sizeTarget = 1;
    g.cam.cinematic = null;
    this.index = c === ROAM ? -1 : i;
    if (this.now !== c) g.combat.falls = 0;
    this.now = c;
    this.steps = new Steps(!SUNDARA.includes(c));
    g.flags.metLanka = false;
    if (!fromPrev && c.hour != null) g.setHour(c.hour, 0);
    c.start(g, fromPrev);
    if (!fromPrev) g.m.size = g.m.sizeTarget; // behind the dark he need not be seen growing
    g.cam.cut = true;
    this.aim = fromPrev ? 0 : 0.5;
    if (c === ROAM) g.hud.showCard('The open world', c.title, c.line);
    else {
      g.hud.showCard(`Chapter ${i + 1}`, c.title, c.line);
      g.unlock(i);
      if (fromPrev) g.audio.sting('win');
    }
    if (c.music) g.audio.music(c.music);
    if (c.id === 'leap' && fromPrev && g.m.mode === 'fly') g.opening.launch(); else g.opening.begin();
  }

  update(dt) {
    const c = this.now;
    if (!c || this.waiting || this.g.failing) return;
    this.steps.t += dt;
    c.update(this.g, this.steps);
    // A chapter that starts on foot starts facing its first marked goal, so
    // the first push of W goes somewhere useful.
    const g = this.g;
    if (this.aim > 0) {
      this.aim -= dt;
      const t = g.goalTarget;
      if (t && g.m.mode === 'ground' && !g.cam.cinematic) {
        const dx = t.x - g.m.pos.x, dz = t.z - g.m.pos.z;
        g.m.heading = Math.atan2(dx, dz);
        g.cam.yaw = Math.atan2(-dx, -dz);
        g.cam.face = null;
        g.cam.cut = true;
        this.aim = 0;
      }
    }
  }

  /** Restart at the chapter's last checkpoint (or its start). */
  retry() {
    const g = this.g, c = this.now, cp = g.checkpoint;
    g.film?.stop();
    g.dialogue?.cancel();
    if (c.checkpoint && (cp || c === ROAM)) {
      g.seen = 0;
      const to = c.checkpoint(g, cp); // true, or the step to take up again
      if (to !== false) { g.combat.reset(); g.cam.cinematic = null; g.m.locked = false; this.steps.go(typeof to === 'number' ? to : cp); g.cam.cut = true; return; }
    }
    this.begin(c === ROAM ? 'roam' : this.index);
  }
}
