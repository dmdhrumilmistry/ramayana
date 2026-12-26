// The open world. When a chapter is behind him Hanumān may wander the whole
// land with all his powers: day and night turn, the people of the story are
// where the story has left them, and there are places to find, courses to fly,
// Sītā's fallen jewels and the reef's pearls to gather, and Rākṣasa bands to
// break up. What he has found and done is kept between visits.

import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { LANKA, GROVE, TEMPLE_HILL, ARISTA, MAHENDRA, RISHYAMUKA, PAMPA, KISHKINDHA, AYODHYA, OSHADHI, SETU, MAINAKA } from '../world/layout.js';
import { onGround, Waves } from './deeds.js';
import { lighting } from '../render/look.js';
import { rng } from '../core/math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const KEY = 'sundara.journal';
const CLOCKS = { dawn: 5.8, noon: 12, dusk: 17.7, night: 22 };

/** What there is to find: id, name, where, how near, and what he thinks of it. */
const placesOf = (P) => [
  ['mahendra', 'Mount Mahendra', P.mahendra, 60, 'From this rock he leapt. The print of his feet is still in it.'],
  ['shore', 'The Southern Shore', V(SETU.x0, 0, SETU.z0 - 40), 90, 'Here the vānaras sat down to die, before anybody remembered who he was.'],
  ['pampa', 'Lake Pampā', P.pampa, 165, 'Red lotuses and blue, and water so clear that the fish think they are flying.'],
  ['hermitage', 'Śabarī’s Hermitage', P.hermitage, 26, 'An old woman waited here all her life for one guest, and he came.'],
  ['rishyamuka', 'Ṛṣyamūka', P.rishyamuka, 40, 'Vālī could not set foot on this hill. For Sugrīva it was the size of the world.'],
  ['kishkindha', 'Kiṣkindhā', P.kishkindha, 70, 'The city of the vānaras, in its ring of crags. It smells of honey.'],
  ['ayodhya', 'Ayodhyā', P.ayodhya, 150, 'The city that cannot be fought against. It has never needed to be.'],
  ['sarayu', 'The Sarayū', V(1800, 0, -4470), 60, 'It comes down from the snows, and it remembers everyone who has bathed in it.'],
  ['nandigrama', 'Bharata’s Gate', P.ayodhyaGate, 24, 'Fourteen years a prince sat here in the dust and kept a kingdom for his brother.'],
  ['oshadhi', 'The Hill of Herbs', P.oshadhi, 60, 'He put it back a little crooked. Nobody has complained.'],
  ['snows', 'The Snow Mountains', V(-1100, 0, -5850), 260, 'The abode of snow. The air is thin, and quite silent.'],
  ['mainaka', 'Maināka’s Water', V(MAINAKA.x, 0, MAINAKA.z), 170, 'Somewhere below, a golden mountain is waiting to offer someone a rest.'],
  ['reef', 'The Reef', V(-1010, -6, 480), 170, 'Coral like a drowned garden, and fishes of every colour there is.'],
  ['landing', 'The Northern Shore of Laṅkā', V(20, 0, -LANKA.islandR + 90), 80, 'He came down here with the sun behind him, and looked up at the wall.'],
  ['northgate', 'The Northern Gate', V(0, LANKA.plateauY, -LANKA.wallR), 40, 'Laṅkā herself once stood here with her fist raised.'],
  ['southgate', 'The Southern Gate', V(0, LANKA.plateauY, LANKA.wallR), 40, 'It looks out on a sea that nobody has crossed.'],
  ['eastgate', 'The Eastern Gate', V(LANKA.wallR, LANKA.plateauY, 0), 40, 'The sun comes in at it every morning, whoever is king.'],
  ['westgate', 'The Western Gate', V(-LANKA.wallR, LANKA.plateauY, 0), 40, 'The gate of evening. Its bells are the lowest.'],
  ['palace', 'Rāvaṇa’s Palace', P.inside.throne, 45, 'Crystal and gold and lapis, and lamps that burn all night. It is a very lonely house.'],
  ['pushpaka', 'Puṣpaka', P.pushpaka, 32, 'It goes wherever its master thinks. It would rather have had another master.'],
  ['grove', 'The Aśoka Grove', V(GROVE.x, 0, GROVE.z), 80, 'The trees have grown again where he uprooted them.'],
  ['simshapa', 'The Simshapa Tree', P.simshapa, 16, 'He sat in its branches a whole night, and hardly dared to breathe.'],
  ['caitya', 'The Temple on the Hill', V(TEMPLE_HILL.x, TEMPLE_HILL.h + LANKA.plateauY, TEMPLE_HILL.z), 40, 'A thousand pillars once. He borrowed one.'],
  ['arista', 'Mount Ariṣṭa', P.arista, 50, 'It sank into the earth when he sprang from it, and has been a shorter mountain since.'],
].map(([id, name, at, r, line]) => ({ id, name, at, r, line }));

/** Courses through the air: [id, name, start, points]. */
const flights = (P) => {
  const ring = (c, r, n, y, wob = 20, from = 0) => Array.from({ length: n }, (_, i) => { const a = from + ((i + 1) / n) * Math.PI * 2; return V(c.x + Math.cos(a) * r, y + Math.sin(i * 1.9) * wob, c.z + Math.sin(a) * r); });
  const way = (list) => list.map((p) => V(...p));
  return [
    { id: 'wall', name: 'Round the golden wall', at: V(0, 0, -LANKA.wallR - 60), pts: ring(LANKA, LANKA.wallR + 60, 14, LANKA.plateauY + 40, 14, -Math.PI / 2) },
    { id: 'pampa', name: 'The swans’ way', at: V(PAMPA.x + 60, 0, PAMPA.z + 150), pts: [...ring(PAMPA, 150, 5, 34, 10, 1.2), V(RISHYAMUKA.x, 230, RISHYAMUKA.z), V(KISHKINDHA.x + 120, 190, KISHKINDHA.z + 110), V(KISHKINDHA.x, 165, KISHKINDHA.z), V(KISHKINDHA.x - 190, 215, KISHKINDHA.z + 190), V(RISHYAMUKA.x + 60, 150, RISHYAMUKA.z + 330), V(PAMPA.x, 40, PAMPA.z)] },
    { id: 'river', name: 'Down the Sarayū', at: V(1610, 0, -4610), pts: way([[1800, 34, -4470], [1930, 34, -4445], [2060, 34, -4420], [2160, 34, -4330], [2250, 34, -4240], [2240, 34, -4070], [2230, 34, -3900], [2295, 30, -3700], [2360, 30, -3500], [2330, 40, -3200]]) },
    { id: 'snow', name: 'The ridge of the snows', at: V(OSHADHI.x, OSHADHI.y, OSHADHI.z), pts: Array.from({ length: 11 }, (_, i) => V(OSHADHI.x - 150 - i * 190, 430 + 40 * Math.sin(i * 1.4), -5700 - 90 * Math.sin(i * 0.9))) },
    { id: 'bridge', name: 'The length of the bridge', at: V(SETU.x0, 0, SETU.z0 - 40), pts: Array.from({ length: 12 }, (_, i) => { const t = (i + 0.5) / 12; return V(SETU.x0 + (SETU.x1 - SETU.x0) * t + Math.sin(i * 1.7) * 26, 44 + 12 * Math.sin(i * 2.3), SETU.z0 + (SETU.z1 - SETU.z0) * t); }) },
  ];
};

const BANDS = [
  { id: 'shorewatch', name: 'the shore watch', at: [260, -830], waves: [{ title: 'The shore watch', men: 5, most: 3, at: 2, hp: 3, skill: 0.25 }] },
  { id: 'janasthana', name: 'the raiders of Janasthāna', at: [-1180, -4480], waves: [{ title: 'Raiders of Janasthāna', men: 7, most: 4, at: 3, hp: 3, skill: 0.3, name: 'Triśiras’ captain', scale: 1.55, captain: 11, haste: 1 }] },
  { id: 'riverband', name: 'the band by the river', at: [1500, -4180], waves: [{ title: 'The river band', men: 6, most: 4, at: 3, hp: 4, skill: 0.35, name: 'Virādha’s son', scale: 1.7, captain: 13, haste: 0.95 }] },
  { id: 'southwood', name: 'the watch of the southern wood', at: [-240, 720], waves: [{ title: 'The southern watch', men: 8, most: 5, at: 3, hp: 4, skill: 0.4, name: 'The watch-captain', scale: 1.7, captain: 15, haste: 0.85 }] },
];

const H = (t, how) => ['Hanumān', t, how];
/** What the people of the story say when he looks in on them. */
const TALK = {
  'Aṅgada': [
    [['Aṅgada', 'I still come up here in the evenings. I could see you for a long time, that day, and then I could not.', 'warm sweep'], H('And were you afraid?', 'warm open'), ['Aṅgada', 'I counted waves. I got to nine thousand.', 'joy open']],
    [['Aṅgada', 'My father could stand on four shores in one morning, to say his prayers. I have tried it. I get as far as breakfast.', 'joy open'], H('He would laugh with you.', 'tender heart')],
  ],
  'Jāmbavān': [
    [['Jāmbavān', 'When I was young I walked round Viṣṇu three times while he measured the world in two steps. Now my knees complain about the stairs.', 'warm open'], H('Your tongue is still quick, grandfather. That was the part we needed.', 'joy namaste')],
    [['Jāmbavān', 'Do you remember what I told you on this hill?', 'think open'], H('I forget it every morning, and every morning I remember you.', 'tender heart')],
  ],
  'Sugrīva': [
    [['Sugrīva', 'It is a fine thing to be king. One is given honey all day long. One is also asked about drains.', 'joy open'], H('You had fewer drains on Ṛṣyamūka.', 'joy open'), ['Sugrīva', 'I had fewer everything. Sit down. Have some honey.', 'warm open']],
  ],
  'Vibhīṣaṇa': [
    [['Vibhīṣaṇa', 'I open the windows every morning. My brother kept them shut. He said that the sea was too loud.', 'sad open'], H('It sounds like people coming home.', 'tender open'), ['Vibhīṣaṇa', 'Yes. That is what it sounds like now.', 'warm nod']],
  ],
  'Rāma': [
    [['Rāma', 'You have been a long way today. There is snow on your shoulder.', 'warm open'], H('I went to see if everything was where we left it.', 'joy open'), ['Rāma', 'And was it?', 'joy open'], H('All but one mountain. It is nearly straight.', 'think')],
    [['Rāma', 'Of all the days in the forest, do you know which one I go back to? The day a hermit with very good grammar came down to a lake.', 'joy heart'], H('I had practised it on the way down.', 'tender open')],
  ],
  'Sītā': [
    [['Sītā', 'There is an aśoka tree outside my window. They thought it would make me sad. I asked them to leave it.', 'tender open'], H('Why, Mother?', 'wonder open'), ['Sītā', 'One morning a monkey spoke to me out of a tree. I like to be ready.', 'joy heart']],
  ],
  'Lakṣmaṇa': [
    [['Lakṣmaṇa', 'Fourteen years I did not sleep, so they say. I have slept since. It is overrated.', 'think open'], H('You could try it lying down.', 'joy open')],
  ],
};

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

class Wander {
  constructor(g) {
    this.g = g;
    const j = read();
    this.journal = { found: [], jewels: [], pearls: [], bands: [], best: {}, clock: 7.2, at: null, ...j };
    this.places = placesOf(g.P);
    for (const p of this.places) if (p.at.y === 0) p.at = p.at.clone().setY(Math.max(0, heightAt(p.at.x, p.at.z)));
    this.flights = flights(g.P);
    for (const f of this.flights) {
      f.at = onGround(g, f.at.x, f.at.z);
      // No course runs through a hill: lift the rings until the way between them is clear.
      for (let k = 0; k < 40; k++) {
        let low = false;
        f.pts.forEach((p, i) => {
          const a = i ? f.pts[i - 1] : V(f.at.x, f.at.y + 25, f.at.z);
          for (let t = 0.1; t <= 1.001; t += 0.1) if (a.y + (p.y - a.y) * t < heightAt(a.x + (p.x - a.x) * t, a.z + (p.z - a.z) * t) + 20) { p.y += 6; if (i && t < 0.6) a.y += 6; low = true; break; }
        });
        if (!low) break;
      }
    }
    this.strew();
    this.people = [];
    this.fightOn = null;
    this.course = null;
    this.talks = {};
    this.saveT = 4;
    this.tick = 0;
  }

  get found() { return new Set(this.journal.found); }
  save() {
    const p = this.g.m.pos;
    this.journal.clock = this.g.clock ?? this.journal.clock;
    if (this.g.m.mode === 'ground' && !this.fightOn) this.journal.at = [p.x, p.y, p.z, this.g.m.heading];
    localStorage.setItem(KEY, JSON.stringify(this.journal));
  }

  /** Twelve of Sītā's jewels where they fell along Rāvaṇa's way, and eight pearls on the reef. */
  strew() {
    const g = this.g, R = rng(1008), jewels = [], pearls = [];
    // His road through the air ran from the forest, over Ṛṣyamūka and Mahendra, to Laṅkā.
    const road = [[-1420, -4040], [-1900, -4480], [-1650, -4620], [-1200, -4300], [-820, -4250], [-420, -4080], [-140, -3960], [80, -3820], [330, -3560], [-280, -880], [120, -620], [230, 80]];
    for (const [i, [x, z]] of road.entries()) {
      let p = null;
      for (let k = 0; k < 30 && !p; k++) {
        const q = onGround(g, x + (R() - 0.5) * 60, z + (R() - 0.5) * 60);
        if (heightAt(q.x, q.z) > 1.5 && q.y < heightAt(q.x, q.z) + 0.6) p = q;
      }
      if (p) jewels.push({ i, p: p.add(V(0, 0.5, 0)) });
    }
    for (let i = 0, k = 0; i < 8 && k < 400; k++) {
      const a = 2.2 + R() * 1.4, r = LANKA.islandR + 20 + R() * 110, x = Math.cos(a) * r, z = Math.sin(a) * r, h = heightAt(x, z);
      if (h > -5 || h < -20 || pearls.some((q) => Math.hypot(q.p.x - x, q.p.z - z) < 40)) continue;
      pearls.push({ i: i++, p: V(x, h + 0.45, z) });
    }
    this.group = new THREE.Group();
    const gem = new THREE.OctahedronGeometry(0.2, 0), ball = new THREE.SphereGeometry(0.16, 16, 12);
    const mats = ['#ff3b4a', '#38c0ff', '#ffd24a', '#5be08a'].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, roughness: 0.12, metalness: 0.1 }));
    const white = new THREE.MeshStandardMaterial({ color: '#fff4ea', emissive: '#a89c94', emissiveIntensity: 0.6, roughness: 0.18, metalness: 0.2 });
    const put = (l, geo, mat, had) => l.filter((e) => !had.includes(e.i)).map((e) => { e.o = new THREE.Mesh(geo, mat(e.i)); e.o.position.copy(e.p); this.group.add(e.o); return e; });
    this.jewels = put(jewels, gem, (i) => mats[i % 4], this.journal.jewels);
    this.pearls = put(pearls, ball, () => white, this.journal.pearls);
    this.count = { jewels: jewels.length, pearls: pearls.length };
    g.scene.add(this.group);
  }

  /** Who of the story is where, by how far the story has gone. */
  cast() {
    const g = this.g, P = g.P, at = g.unlocked(), done = g.finished();
    const L = [], add = (o) => L.push(o), C = (id) => g.order.indexOf(id);
    const M = P.mahendra;
    add({ kind: 'angada', name: 'Aṅgada', at: onGround(g, M.x + 7, M.z + 9), yaw: 2.6 });
    add({ kind: 'jambavan', name: 'Jāmbavān', at: onGround(g, M.x + 3.6, M.z + 10.4), yaw: 2.9, clip: 'sit', rock: true });
    if (at > C('crown') || done) add({ kind: 'sugriva', name: 'Sugrīva', at: V(P.kishkindhaSeat.at.x, P.kishkindhaSeat.floor + 0.05, P.kishkindhaSeat.at.z), yaw: P.kishkindhaSeat.yaw, seat: P.kishkindhaSeat });
    if (done) {
      const [a, b] = P.ayodhyaSeats, on = (s, dx = 0, dz = 0) => V(s.at.x + dx, s.floor + 0.05, s.at.z + dz);
      add({ kind: 'rama', name: 'Rāma', at: on(a), yaw: 0, seat: a });
      add({ kind: 'sita', name: 'Sītā', at: on(b), yaw: 0, seat: b });
      add({ kind: 'lakshmana', name: 'Lakṣmaṇa', at: on(a, -2.6, 0.8), yaw: 0.6 });
      const t = P.inside.throne;
      add({ kind: 'vibhishana', name: 'Vibhīṣaṇa', at: V(t.x + 2, t.y, t.z - 6), yaw: Math.PI });
    }
    return L;
  }

  start(fromPrev) {
    const g = this.g, m = g.m;
    g.sizes = [0.35, 1, 2.6];
    m.canFly = true;
    g.clock = this.journal.clock; g.dayLength = 1500;
    const deck = g.unlocked() > g.order.indexOf('bridge') || g.finished();
    g.world.setu.lay(deck ? g.world.setu.n : 0);
    g.household.on = !g.finished();
    if (!fromPrev) {
      const a = this.journal.at;
      if (a) { m.place(V(a[0], a[1] + 0.3, a[2]), a[3]); g.cam.yaw = a[3] + Math.PI; } else this.goTo(this.places[0]);
    } else if (m.pos.y < -20) this.goTo(this.places[0]);
    this.group.visible = true;
    this.sky(this.journal.sky ?? 'changing', true);
    this.who = this.cast().map((o) => ({ o, n: null }));
    this.score = null;
    this.status();
  }

  /** The weather wished for; 'changing' lets it come and go. */
  sky(kind, now = false) {
    this.wish = this.journal.sky = kind;
    this.skyT = 70 + Math.random() * 110;
    this.g.weather.set(kind === 'changing' ? 'clear' : kind, now);
  }

  /** Mostly fair, now and then a spell of cloud, and out of the cloud sometimes rain. */
  turnOfSky(dt) {
    if (this.wish !== 'changing' || (this.skyT -= dt) > 0) return;
    const W = this.g.weather, x = Math.random(), was = W.kind;
    const to = was === 'clear' ? 'cloudy' : was === 'cloudy' ? (x < 0.35 ? 'clear' : x < 0.6 ? 'drizzle' : x < 0.88 ? 'rain' : 'storm') : was === 'storm' ? 'rain' : x < 0.75 ? 'clear' : 'cloudy';
    W.set(to);
    this.skyT = to === 'clear' ? 190 + Math.random() * 200 : to === 'cloudy' ? 60 + Math.random() * 70 : 80 + Math.random() * 90;
  }

  /** The nearest way in to a place that is open ground. */
  goTo(pl) {
    const g = this.g, P = pl.at, near = Math.min(pl.r * 0.6, 26);
    let best = null;
    const inHouse = pl.id === 'palace' || pl.id === 'pushpaka';
    for (let k = 0; k < 60 && !best; k++) {
      const a = k * 2.4, r = inHouse ? k * 0.12 : (k / 60) * near + 2, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
      const p = inHouse ? V(x, P.y + 0.6, z) : onGround(g, x, z);
      if (heightAt(x, z) < 0.6) continue;
      const q = p.clone().add(V(0, 1.2, 0)), hits = [];
      g.world.collider.resolveSphere(q, 0.5, hits);
      if (hits.length) continue;
      best = p;
    }
    if (!best) {
      // Out in the water: the nearest shore, or a hover above it.
      for (let r = 40; r < 700 && !best; r += 20) for (let a = 0; a < 6.28; a += 0.4) { const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; if (heightAt(x, z) > 1.5) { best = onGround(g, x, z); break; } }
      best ??= V(P.x, 40, P.z);
    }
    g.m.place(best.add(V(0, 0.2, 0)), Math.atan2(P.x - best.x, P.z - best.z) || 0);
    g.cam.yaw = g.m.heading + Math.PI;
    g.cam.cut = true;
  }

  status(extra = '') {
    const j = this.journal, c = this.count;
    this.g.goal(extra || 'Go where you like', `Places ${j.found.length} of ${this.places.length} · jewels ${j.jewels.length} of ${c.jewels} · pearls ${j.pearls.length} of ${c.pearls} · bands ${j.bands.length} of ${BANDS.length} · courses ${Object.keys(j.best).length} of ${this.flights.length}`);
  }

  update(dt) {
    const g = this.g, m = g.m, j = this.journal, t = performance.now() / 1000;
    this.tick -= dt; this.saveT -= dt;
    this.turnOfSky(dt);
    if (this.saveT < 0) { this.saveT = 5; this.save(); }
    for (const l of [this.jewels, this.pearls]) for (const e of l) {
      const d = e.p.distanceTo(m.pos);
      e.o.visible = d < 260;
      if (!e.o.visible || e.got) continue;
      e.o.rotation.y = t * 1.3 + e.i; e.o.position.y = e.p.y + 0.10 * Math.sin(t * 2 + e.i);
      if (l === this.jewels && Math.random() < dt * 5) g.fx.spawn('spark', e.p.x + (Math.random() - 0.5) * 0.8, e.p.y + Math.random() * 0.6, e.p.z + (Math.random() - 0.5) * 0.8, 0, 1.6, 0, 1.6, 0.13);
      if (d < 1.9 * Math.max(1, m.size) + 0.6) {
        e.got = true; this.group.remove(e.o);
        const name = l === this.jewels ? 'jewels' : 'pearls';
        j[name].push(e.i);
        g.audio.chime(j[name].length); g.fx.burst('spark', e.p, 40, 5, 0.9, 0.16, 1);
        g.hud.setStrip(name === 'jewels' ? (j.jewels.length === this.count.jewels ? 'That is the last of them. She shall have them all again.' : ['An anklet bell. She let it fall so that someone would find the way.', 'A bead of coral, still on its thread.', 'An earring, bent where it struck the rock.', 'A chip of sapphire, bright as the day it fell.'][e.i % 4]) : (j.pearls.length === this.count.pearls ? 'Eight pearls, a necklace’s worth. The Ocean is generous to people who ask him nicely.' : 'A pearl, warm from the shallow water.'));
        this.status(); this.save();
      }
    }
    if (!this.fightOn && !this.course) this.near(dt); else if (this.course) this.race(dt); else this.fight(dt);
    if (this.tick < 0) {
      this.tick = 0.5;
      this.meet();
      this.music();
      for (const pl of this.places) {
        if (j.found.includes(pl.id) || Math.hypot(pl.at.x - m.pos.x, pl.at.z - m.pos.z) > pl.r || Math.abs(m.pos.y - pl.at.y) > Math.max(70, pl.r)) continue;
        if (pl.id === 'palace' && !g.indoors.has(m.pos)) continue;
        j.found.push(pl.id);
        g.hud.showCard('Found', pl.name, pl.line);
        g.audio.play('bell', 0.7, 0.9); g.audio.sting('win');
        this.status(); this.save();
        break;
      }
    }
  }

  /** People come to be there as he draws near. */
  meet() {
    const g = this.g, eye = g.m.pos;
    for (const w of this.who) {
      const d = w.o.at.distanceTo(eye);
      if (!w.n && d < 150) {
        if (g.cast.models[w.o.kind] === undefined) { g.fetch([w.o.kind]); continue; }
        const { kind, ...o } = w.o;
        w.n = g.cast.add(kind, { ...o, talk: () => { const T = TALK[o.name], k = (this.talks[o.name] = (this.talks[o.name] ?? -1) + 1); return T[k % T.length]; } });
      } else if (w.n && d > 210) { if (g.cast.list.includes(w.n)) g.cast.remove(w.n); w.n = null; }
    }
  }

  music() {
    const g = this.g, p = g.m.pos, night = lighting.hour > 0.7, r = Math.hypot(p.x, p.z);
    const want = this.fightOn ? 'havoc' : this.course ? 'leap' : g.indoors.has(p) ? 'night' : Math.hypot(p.x - GROVE.x, p.z - GROVE.z) < GROVE.r ? 'sita' : r < LANKA.wallR + 40 ? (night ? 'night' : 'city') : Math.hypot(p.x - AYODHYA.x, p.z - AYODHYA.z) < AYODHYA.r + 40 ? 'home' : night ? 'night' : heightAt(p.x, p.z) < -2 && r > LANKA.islandR && p.z > -3300 ? 'leap' : 'dawn';
    if (want !== this.score) { this.score = want; g.audio.music(want); }
  }

  /** Things to begin: a course, a fight. */
  near() {
    const g = this.g, m = g.m, j = this.journal;
    const act = (html) => { g.hud.setPrompt(html); if (!g.pressed.act) return false; g.pressed.act = false; return true; };
    for (const f of this.flights) {
      const d = f.at.distanceTo(m.pos);
      if (d < 200 && Math.random() < 0.35) g.fx.spawn('spark', f.at.x + (Math.random() - 0.5) * 1.6, f.at.y + Math.random() * 2, f.at.z + (Math.random() - 0.5) * 1.6, 0, 5 + Math.random() * 5, 0, 1.6, 0.22);
      if (d < 7 * Math.max(1, m.size) && m.mode === 'ground' && act(`<kbd>F</kbd> ${f.name}: fly the course${j.best[f.id] ? ` · best ${j.best[f.id].toFixed(1)} s` : ''}`)) {
        g.rings.set(f.pts.map((p) => ({ p: p.clone(), r: 20 })));
        this.course = { f, t: 0 };
        g.audio.play('conch', 0.8);
        g.goal(f.name, 'Leap, and fly through every ring. The clock starts when you do.');
        g.cam.faceTo(g.rings.target, m.pos);
        return;
      }
    }
    for (const b of BANDS) {
      if (j.bands.includes(b.id)) continue;
      const p = (b.p ??= onGround(g, b.at[0], b.at[1])), d = Math.hypot(p.x - m.pos.x, p.z - m.pos.z);
      if (d < 190 && !b.fire) b.fire = g.deeds.burn(p, 1.5);
      if (d < 26 && Math.abs(m.pos.y - p.y) < 14 && m.mode === 'ground') {
        const R = Math.random;
        this.fightOn = { b, w: new Waves(g, b.waves, () => { const a = R() * 6.28, r = 11 + R() * 9; return onGround(g, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); }) };
        g.audio.play('roar', 1, 1); g.combat.at = 2;
        g.goal(`Break up ${b.name}`, 'Strike with <kbd>F</kbd>, dodge with <kbd>Q</kbd>. Run far enough and they will let you go.');
        return;
      }
    }
  }

  race(dt) {
    const g = this.g, c = this.course, j = this.journal;
    if (g.m.mode !== 'ground' || c.t > 0) c.t += dt;
    g.target = g.rings.target; g.targetLabel = `${g.rings.remaining} rings`;
    g.hud.setTimer(c.t.toFixed(1));
    if (g.rings.remaining === 0) {
      const old = j.best[c.f.id], win = !old || c.t < old;
      if (win) j.best[c.f.id] = c.t;
      g.hud.showCard(win ? (old ? 'A better time' : 'Course flown') : 'Course flown', c.f.name, `${c.t.toFixed(1)} seconds${old ? ` · best ${Math.min(old, c.t).toFixed(1)}` : ''}`);
      g.audio.sting('win');
      this.quit();
    } else if ((g.m.mode === 'ground' || g.m.mode === 'swim') && c.t > 6) {
      c.idle = (c.idle ?? 0) + dt;
      g.hud.setPrompt('<kbd>F</kbd> Give up the course');
      if (g.pressed.act || c.idle > 25) this.quit();
    } else c.idle = 0;
  }
  quit() { this.g.rings.clear(); this.g.hud.setTimer(''); this.course = null; this.status(); this.save(); }

  fight(dt) {
    const g = this.g, { b, w } = this.fightOn;
    if (Math.hypot(b.p.x - g.m.pos.x, b.p.z - g.m.pos.z) > 130) { this.leave(); g.hud.setStrip('He left them to their fire.'); return; }
    if (w.update(dt) !== 'done') return;
    this.journal.bands.push(b.id);
    g.hud.showCard('Broken up', b.name[0].toUpperCase() + b.name.slice(1), 'They will trouble nobody on this road again.');
    g.audio.sting('win'); g.audio.play('conch', 0.7);
    if (b.fire) { g.deeds.quench(b.fire); b.fire = null; }
    this.fightOn = null;
    this.status(); this.save();
  }
  leave() {
    const g = this.g;
    for (const n of [...g.cast.list]) if (n.kind === 'guard' && n.behave !== 'patrol' && !g.household.here?.includes(n)) g.cast.remove(n);
    g.combat.boss = null; g.combat.arena = null; this.fightOn = null; this.status();
  }

  /** Death, or a fall out of the world: back to the nearest place he knows. */
  back() {
    if (this.fightOn) this.leave();
    if (this.course) this.quit();
    const p = this.g.m.pos, L = this.places.filter((q) => this.journal.found.includes(q.id));
    L.sort((a, b) => a.at.distanceTo(p) - b.at.distanceTo(p));
    this.goTo(L[0] ?? this.places[0]);
  }

  stop() { this.save(); this.group.visible = false; if (this.course) this.g.rings.clear(); for (const b of BANDS) b.fire = null; this.fightOn = this.course = null; this.g.hud.setTimer(''); }
}

export const ROAM = {
  id: 'roam',
  title: 'The Whole Land',
  line: 'From the snows to Laṅkā, and nowhere he must be.',
  start(g, fromPrev) { (g.wander ??= new Wander(g)).start(fromPrev); },
  update(g) { g.wander.update(g.dt); },
  checkpoint(g) { g.wander.back(); return 0; },
  end(g) { g.wander.stop(); g.household.on = false; g.household.empty(); },
  /** Rest until a time of day. */
  wait(g, h) { g.hud.fadeTo(true); setTimeout(() => { g.clock = CLOCKS[h] ?? g.clock; g.hud.fadeTo(false); }, 700); },
};
