// Assemble the world: Laṅkā on Trikūṭa, the Aśoka grove, Arista, Mahendra,
// the moats, the forests, the lamps. Returns everything gameplay needs to
// know about it: colliders, grip anchors, burnable roofs, named places.

import * as THREE from 'three';
import { Kit } from './kit.js';
import { assets } from './assets.js';
import { Collider } from './collide.js';
import { buildLamps } from './lamps.js';
import { Bazaar } from './bazaar.js';
import { groundRing, heightAt, landAt } from './terrain.js';
import { plantTrees, scatterRocks } from './nature.js';
import { mansion, torana, gopura, goldenWall, palace, pushpaka, groveTemple, guardianTemple, chhatri, PAL, seeded } from './architecture.js';
import { LANKA, GROVE, POOLS, POOL_DEPTH, TEMPLE_HILL, ARISTA, MAHENDRA, MAINLAND_Z, WORLD, RISHYAMUKA, PAMPA, KISHKINDHA, AYODHYA, OSHADHI, SIDDHASHRAMA, CHITRAKUTA, PANCHAVATI, VALMIKI, MITHILA } from './layout.js';
import { buildRealms, cleared, Setu } from './realms.js';
import { rng, angleDelta, makeNoise2, fbm, smoothstep } from '../core/math.js';


const copse = makeNoise2(41); // where woods stand
const AVENUES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const DIAGONALS = [-Math.PI / 4, Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];
const RING_ROAD = 272;

function onAvenue(a, r, w = 13) {
  for (const av of AVENUES) if (Math.abs(angleDelta(a, av)) * r < w) return true;
  for (const av of DIAGONALS) if (Math.abs(angleDelta(a, av)) * r < 8 && r > 150) return true;
  return false;
}

function inGrove(x, z, pad = 0) {
  return Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.r + pad;
}

export function buildWorld(mats) {
  const collider = new Collider();
  const kit = new Kit(mats, collider);
  const group = new THREE.Group();
  const roofs = [];
  const places = {};
  const R = rng(1234);
  const Y = LANKA.plateauY;

  // ---- The golden wall and its four gate towers ----
  goldenWall(kit, LANKA.x, LANKA.z, LANKA.wallR, Y, LANKA.gates);
  for (const g of LANKA.gates) {
    const x = LANKA.x + Math.cos(g.a) * LANKA.wallR, z = LANKA.z + Math.sin(g.a) * LANKA.wallR;
    roofs.push(gopura(kit, x, Y, z, -g.a + Math.PI / 2, 1, g.name));
    places[g.name] = new THREE.Vector3(Math.cos(g.a) * (LANKA.wallR + 40), Y, Math.sin(g.a) * (LANKA.wallR + 40));
    // Drawbridge over the moat.
    kit.site(x, z);
    kit.push(x, Y, z, -g.a + Math.PI / 2);
    kit.box('gems', PAL.none, 0, -0.6, 20, 12, 1.2, 34, { topTile: 'pave', bay: 4.6, under: true });
    for (const e of [-1, 1]) kit.box('parapet', PAL.none, e * 5.8, 0.5, 20, 0.35, 1.0, 34, { topTile: 'marble', bay: 4.6 });
    kit.pop();
  }

  // ---- Avenues: raised white-tiled roads lined with golden archways ----
  for (const a of AVENUES) {
    for (let r = 150; r < LANKA.wallR - 20; r += 46) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      torana(kit, x, heightAt(x, z), z, -a - Math.PI / 2, 16);
    }
    for (let r = 140; r < LANKA.wallR - 6; r += 12) {
      for (const s of [-1, 1]) {
        const x = Math.cos(a) * r + Math.cos(a + Math.PI / 2) * s * 10;
        const z = Math.sin(a) * r + Math.sin(a + Math.PI / 2) * s * 10;
        const y = heightAt(x, z);
        kit.lamp(x, y + 3.3, z, 0.26, true);
        kit.site(x, z);
        kit.push(x, y - 0.05, z, 0);
        kit.part('lamppost', 0, 0, 0, 1, 1, 1, { detail: true });
        kit.solidCyl(0, 0, 0, 0.14, 3.2);
        kit.pop();
      }
    }
  }

  // ---- Mansions on a polar grid of lots ----
  const rows = [
    { r0: 158, r1: 210, h: [5, 7] },
    { r0: 214, r1: 264, h: [4, 6] },
    { r0: 282, r1: 342, h: [3, 5] },
    { r0: 348, r1: 410, h: [2, 4] },
  ];
  const squares = [];
  for (const row of rows) {
    const rm = (row.r0 + row.r1) / 2;
    const depth = row.r1 - row.r0;
    let a = R() * 0.2;
    while (a < Math.PI * 2) {
      const lotW = R.range(26, 40);
      const da = lotW / rm;
      const am = a + da / 2;
      a += da;
      const x = Math.cos(am) * rm, z = Math.sin(am) * rm;
      if (onAvenue(am, rm, 15)) continue;
      if (inGrove(x, z, 22)) continue;
      if (Math.hypot(x - TEMPLE_HILL.x, z - TEMPLE_HILL.z) < TEMPLE_HILL.r + 14) continue;
      if (R() < 0.08) { squares.push({ x, z, a: am }); continue; }
      const storeys = R.int(row.h[0], row.h[1]);
      const w0 = lotW - R.range(5, 9), d0 = depth - R.range(10, 18);
      // The lots are wedges: at its narrow end a house may not reach its neighbour.
      const room = lotW * (rm - d0 / 2 - 5) / rm - 4.4;
      const roof = mansion(kit, {
        x, z, y: heightAt(x, z), yaw: -am - Math.PI / 2,
        w: Math.min(w0, room), d: d0, storeys, rnd: seeded(Math.floor(am * 1000) + row.r0),
        gold: R() < 0.22, name: 'mansion', district: 'city',
      });
      roofs.push(roof);
    }
  }
  places.squares = squares;
  // Public squares: wrestling grounds lit by lamps.
  for (const sq of squares) {
    const y = heightAt(sq.x, sq.z);
    kit.site(sq.x, sq.z);
    kit.push(sq.x, y, sq.z, -sq.a);
    kit.box('plinth', PAL.none, 0, -0.25, 0, 20, 1.5, 20, { topTile: 'pave', bay: 4.6 });
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      kit.part('lamppost', u * 9, 0.5, v * 9, 1.8, 1.8, 1.8);
      kit.lamp(u * 9, 6.4, v * 9, 0.5);
      kit.anchor(u * 9, 6.4, v * 9, 'pole');
    }
    kit.pop();
  }

  // ---- Rāvaṇa's palace, its moats, and the Pushpaka ----
  const py = heightAt(0, 0);
  const house = palace(kit, 0, py - 0.5, 0);
  places.inside = house.inside;
  roofs.push(...house.map((r) => ((r.district = 'palace'), r)));
  places.palace = new THREE.Vector3(0, py, 0);
  // "Hung suspended in the air" at the palace centre, just above its crown.
  const pushY = py + 122;
  roofs.push(pushpaka(kit, 0, pushY, 0));
  places.pushpaka = new THREE.Vector3(0, pushY + 2, 0);
  // Moats "adorned with lotuses and lilies": two rings between stone kerbs,
  // bridged where the avenues cross them, and the deep one round the walls.
  const moats = [];
  for (const [r0, r1] of [[124, 134], [142, 150]]) {
    const y0 = Math.max(heightAt(r0, 0), heightAt(r1, 0));
    moats.push({ r0, r1, y: y0 + 0.82 });
    for (let i = 0; i < 48; i++) {
      const a0 = (i / 48) * Math.PI * 2, a1 = ((i + 1) / 48) * Math.PI * 2;
      kit.site(Math.cos(a0) * r0, Math.sin(a0) * r0);
      kit.push(0, y0, 0, 0);
      for (const rr of [r0 - 0.6, r1 + 0.6]) {
        kit.arc(rr, 1.2, a0, a1, -1.6, 2.6, { out: 'vine', inn: 'vine' }, PAL.none, { bays: 4, solid: 'kerb' });
        kit.arc(rr, 1.44, a0, a1, 1.0, 0.2, { out: 'marble', inn: 'marble', top: 'marble', under: 'plaster' }, PAL.none, { bays: 4, ao0: 1 });
      }
      kit.pop();
    }
    for (const a of AVENUES) {
      const mid = (r0 + r1) / 2, len = r1 - r0 + 4.4, x = Math.cos(a) * mid, z = Math.sin(a) * mid;
      kit.site(x, z);
      kit.push(x, y0, z, -a + Math.PI / 2);
      kit.box('gems', PAL.none, 0, 0.6, 0, 13, 1.6, len, { topTile: 'pave', bay: 4.6, under: true });
      for (const e of [-1, 1]) kit.box('parapet', PAL.none, e * 6.3, 1.9, 0, 0.4, 1.0, len, { topTile: 'marble', bay: 4.6 });
      for (const e of [0, Math.PI]) {
        kit.push(0, 0, 0, e);
        for (let n = 0; n < 6; n++) kit.box('steps', PAL.none, 0, (1.4 * (6 - n)) / 7 / 2 - 0.4, len / 2 + 0.5 * (n + 0.5), 11, (1.4 * (6 - n)) / 7 + 0.8, 0.5, { topTile: 'stone', bay: 4.6 });
        kit.pop();
      }
      kit.pop();
    }
  }
  // The outer moat: a dug channel with earth banks, deep enough to swim.
  moats.push({ r0: LANKA.moatR0 - 5, r1: LANKA.moatR1 + 5, y: Y - 1.7, open: true });
  places.moats = moats;

  // ---- The guardian deity's temple on its hill ----
  guardianTemple(kit, TEMPLE_HILL.x, heightAt(TEMPLE_HILL.x, TEMPLE_HILL.z), TEMPLE_HILL.z);
  places.guardianTemple = new THREE.Vector3(TEMPLE_HILL.x, heightAt(TEMPLE_HILL.x, TEMPLE_HILL.z), TEMPLE_HILL.z);

  // ---- The Aśoka grove ----
  const gy = heightAt(GROVE.x, GROVE.z);
  // Its surrounding wall, which Hanumān ran along in the moonlight.
  for (let i = 0; i < 44; i++) {
    const am = ((i + 0.5) / 44) * Math.PI * 2;
    const x = GROVE.x + Math.cos(am) * GROVE.r, z = GROVE.z + Math.sin(am) * GROVE.r;
    kit.site(x, z);
    kit.push(x, heightAt(x, z), z, -am + Math.PI / 2);
    if (i === 33) {
      // Golden, gem-encrusted arches at the entrance.
      for (const s of [-1, 1]) {
        kit.box('panel', PAL.none, s * 5.6, 5, 0, 2.6, 10, 2.6, { topTile: 'gold', bay: 2.6 });
        kit.part('finial', s * 5.6, 10, 0, 1.4, 2.6, 1.4);
      }
      kit.part('arch', 0, 6.4, 0, 9.4, 9, 9);
      kit.box('gems', PAL.none, 0, 11.3, 0, 13.4, 0.9, 1.6, { topTile: 'gold', bay: 4.6, under: true });
      kit.lamp(0, 9.7, 1.0, 0.34);
      kit.anchor(0, 12, 0, 'arch');
      places.groveGate = kit.world(0, 0, -6);
    } else {
      const len = (2 * Math.PI * GROVE.r) / 44 + 0.3;
      kit.walls(0, -1.4, 0, len, 1.4, 1.6, 'ashlar', PAL.stone);
      kit.walls(0, 0, 0, len, 7, 1.6, (side, b) => (b % 2 ? 'niche' : 'panel'), PAL.cream, { bay: 5 });
      kit.solid(0, 3.4, 0, len, 7.6, 1.6, 'gardenwall');
      kit.eave(PAL.tileGreen, 0, 7.9, 0, len, 0.3, 1.0, 0.75);
      kit.solid(0, 7.4, 0, len, 0.7, 1.9);
    }
    kit.pop();
  }
  groveTemple(kit, GROVE.temple.x, heightAt(GROVE.temple.x, GROVE.temple.z), GROVE.temple.z, 0.5);
  places.groveTemple = new THREE.Vector3(GROVE.temple.x, gy, GROVE.temple.z);
  // Bathing pools with golden steps.
  const pools = [];
  for (const { i, a, x, z, r } of POOLS) {
    const y0 = heightAt(x + r + 4, z);
    pools.push({ x, z, r, y: y0 + 0.30 });
    kit.site(x, z);
    kit.push(x, y0, z, a);
    for (let s = 0; s < 16; s++) {
      const b = (s / 16) * Math.PI * 2;
      kit.push(Math.cos(b) * (r + 0.5), 0, Math.sin(b) * (r + 0.5), -b + Math.PI / 2);
      kit.box('gems', PAL.none, 0, 0.1, 0, 4.4 + i * 0.4, 0.8, 1.1, { topTile: 'gold' });
      kit.pop();
    }
    // Four steps go down into the water, all the way round.
    for (let k = 0; k < 4; k++) for (let s = 0; s < 24; s++) {
      const a0 = (s / 24) * Math.PI * 2, a1 = ((s + 1) / 24) * Math.PI * 2;
      kit.arc(r - 0.3 - k * 0.55, 0.62, a0, a1, -POOL_DEPTH - 0.4, POOL_DEPTH + 0.35 - k * 0.42, { inn: 'steps', top: 'marble' }, PAL.none, { bays: 1, solid: 'step' });
    }
    kit.pop();
  }
  pools.push({ x: places.inside.bath.x, z: places.inside.bath.z, r: 5.9, y: places.inside.bath.y + 0.44, indoors: true });
  places.pools = pools;
  places.simshapa = new THREE.Vector3(GROVE.simshapa.x, gy, GROVE.simshapa.z);
  places.sita = new THREE.Vector3(GROVE.simshapa.x + 7, heightAt(GROVE.simshapa.x + 7, GROVE.simshapa.z + 5), GROVE.simshapa.z + 5);
  places.sitaYaw = Math.PI * 0.8;
  // The low stone seat under the simshapa where Sītā waits.
  kit.site(places.sita.x, places.sita.z);
  kit.push(places.sita.x, places.sita.y, places.sita.z, places.sitaYaw);
  // A worn slab on two blocks.
  for (const e of [-1, 1]) kit.box('ashlar', PAL.stone, -0.04 + e * 0.52, 0.06, -0.70, 0.34, 0.46, 0.54, { topTile: 'stone', bay: 1.2 });
  kit.box('steps', PAL.stone, -0.04, 0.335, -0.70, 1.66, 0.13, 0.76, { topTile: 'stone', bay: 1.6 });
  kit.pop();

  // ---- Trees ----
  const trees = [];
  // A tree stands with the downhill side of its root flare in the earth, and
  // does not grow where the ground falls away under it.
  const ring = {}, close = [];
  let crowded = 0;
  // Trees keep company: woods with clear pasture between, thick in the
  // hollows where water runs and thin on the dry backs.
  const wooded = (x, z) => {
    const g = landAt(x, z);
    if (g.rock > 0.7) return R() < 0.08;
    const n = fbm(copse, x * 0.0055, z * 0.0055, 3) * 0.5 + 0.5;
    return R() < 0.03 + 0.97 * smoothstep(0.46, 0.60, n + 0.10 * g.damp - 0.06);
  };
  const addTree = (type, x, z, s = 1) => {
    const foot = s * (type === 'simshapa' ? 2.4 : type === 'banyan' ? 1.5 : 0.7);
    groundRing(x, z, foot, ring);
    if (ring.hi - ring.lo > foot * 1.5) return;
    // Nor where a house, its eaves or a balcony would stand in the stem.
    const room = s * (type === 'palm' || type === 'pine' ? 1.6 : 2.6);
    for (const b of collider.near(x, z, room, close)) {
      if (b.cy + b.hy < ring.lo + 1.5 || b.cy - b.hy > ring.lo + 15 * s) continue;
      const dx = x - b.cx, dz = z - b.cz, u = Math.abs(dx * b.c - dz * b.s) - b.hx, v = Math.abs(dx * b.s + dz * b.c) - b.hz;
      if (Math.max(u, v) < room) { crowded++; return; }
    }
    trees.push({ type, x, y: ring.lo - 0.12, z, s, yaw: R() * 6.28 });
  };
  // The grove: silver trees with golden flowers, ashokas "made entirely of flowers".
  addTree('simshapa', GROVE.simshapa.x, GROVE.simshapa.z, 1);
  for (let i = 0; i < 140; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * (GROVE.r - 8);
    const x = GROVE.x + Math.cos(a) * r, z = GROVE.z + Math.sin(a) * r;
    if (Math.hypot(x - GROVE.simshapa.x, z - GROVE.simshapa.z) < 22) continue;
    if (Math.hypot(x - GROVE.temple.x, z - GROVE.temple.z) < 26) continue;
    if (pools.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 4)) continue;
    const t = R();
    addTree(t < 0.5 ? 'ashoka' : t < 0.8 ? 'silver' : 'golden', x, z, R.range(0.85, 1.25));
  }
  // Palms along the avenues inside the walls; trees in palace court gardens.
  for (const a of AVENUES) for (let r = 168; r < 410; r += 23) for (const s of [-1, 1]) {
    const x = Math.cos(a) * r + Math.cos(a + Math.PI / 2) * s * 14, z = Math.sin(a) * r + Math.sin(a + Math.PI / 2) * s * 14;
    if (!inGrove(x, z, 4)) addTree('palm', x, z, R.range(0.9, 1.15));
  }
  // Forest on Trikūṭa's slopes outside the wall.
  for (let i = 0, n = 0; n < 1300 && i < 9000; i++) {
    const a = R() * Math.PI * 2, r = R.range(LANKA.moatR1 + 18, LANKA.islandR - 40);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < 3) continue;
    if (Math.abs(angleDelta(a, -Math.PI / 2)) * r < 14 && r < 700) continue; // keep the north road clear
    if (h >= 14 && !wooded(x, z)) continue;
    n++;
    const t = R();
    addTree(h < 14 ? 'palm' : t < 0.5 ? 'banyan' : t < 0.75 ? 'ashoka' : 'palm', x, z, R.range(0.8, 1.4));
  }
  // Arista's slopes.
  for (let i = 0, n = 0; n < 280 && i < 3000; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * ARISTA.r * 1.1;
    const x = ARISTA.x + Math.cos(a) * r, z = ARISTA.z + Math.sin(a) * r;
    if (heightAt(x, z) < 4 || r < 30 || !wooded(x, z)) continue;
    n++;
    addTree(R() < 0.6 ? 'pine' : 'banyan', x, z, R.range(0.8, 1.3));
  }
  // Mahendra and the mainland coast.
  for (let i = 0, n = 0; n < 1800 && i < 12000; i++) {
    const a = R() * Math.PI * 2, r = R.range(50, MAHENDRA.r * 1.9);
    const x = MAHENDRA.x + Math.cos(a) * r, z = MAHENDRA.z + Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < 3 || !wooded(x, z)) continue;
    n++;
    if (cleared(x, z)) { R(); R(); continue; }
    addTree(h > 220 ? 'pine' : R() < 0.5 ? 'banyan' : R() < 0.6 ? 'palm' : 'ashoka', x, z, R.range(0.8, 1.5));
  }
  for (let i = 0, n = 0; n < 900 && i < 9000; i++) {
    const x = R.range(-WORLD.size / 2.2, WORLD.size / 2.2), z = R.range(MAINLAND_Z - 1800, MAINLAND_Z + 200);
    const h = heightAt(x, z);
    if (h < 3 || Math.hypot(x - MAHENDRA.x, z - MAHENDRA.z) < MAHENDRA.r * 1.9 || cleared(x, z) || !wooded(x, z)) continue;
    n++;
    addTree(h < 12 ? 'palm' : 'banyan', x, z, R.range(0.9, 1.6));
  }
  // Round Pampā, up Ṛṣyamūka and about Kiṣkindhā's crags; the plain of Ayodhyā; pines under the snow.
  const woods = (cx, cz, r0, r1, n, tries, pick, thick = false) => {
    for (let i = 0, k = 0; k < n && i < tries; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R.range(r0 * r0, r1 * r1)), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = heightAt(x, z);
      if (h < 1.6 || cleared(x, z) || !(thick || wooded(x, z))) continue;
      k++;
      addTree(pick(h, R()), x, z, R.range(0.85, 1.45));
    }
  };
  woods(PAMPA.x, PAMPA.z, PAMPA.r, PAMPA.r + 130, 170, 900, (h, u) => (u < 0.4 ? 'ashoka' : u < 0.7 ? 'banyan' : 'palm'), true);
  woods(RISHYAMUKA.x, RISHYAMUKA.z, 17, 58, 34, 400, (h, u) => (u < 0.45 ? 'ashoka' : u < 0.8 ? 'banyan' : 'pine'), true);
  woods(RISHYAMUKA.x, RISHYAMUKA.z, 18, 460, 420, 3000, (h, u) => (h > 150 && u < 0.6 ? 'pine' : u < 0.6 ? 'banyan' : 'ashoka'));
  woods(KISHKINDHA.x, KISHKINDHA.z, KISHKINDHA.r + 8, 420, 260, 2000, (h, u) => (u < 0.5 ? 'banyan' : u < 0.8 ? 'ashoka' : 'pine'));
  woods(AYODHYA.x, AYODHYA.z, AYODHYA.r + 20, 520, 280, 2200, (h, u) => (u < 0.5 ? 'banyan' : u < 0.85 ? 'ashoka' : 'palm'));
  // Tāṭakā's forest stands close and dark; the other hermitages have their own trees.
  woods(SIDDHASHRAMA.x, SIDDHASHRAMA.z, 40, 210, 300, 1800, (h, u) => (u < 0.72 ? 'banyan' : u < 0.9 ? 'ashoka' : 'palm'), true);
  woods(CHITRAKUTA.x, CHITRAKUTA.z, 25, 150, 110, 700, (h, u) => (u < 0.5 ? 'ashoka' : u < 0.8 ? 'banyan' : 'pine'), true);
  woods(PANCHAVATI.x, PANCHAVATI.z, 38, 170, 130, 1000, (h, u) => (h < 6 ? 'palm' : u < 0.5 ? 'banyan' : 'ashoka'), true);
  woods(VALMIKI.x, VALMIKI.z, 35, 150, 110, 900, (h, u) => (u < 0.5 ? 'banyan' : 'ashoka'), true);
  woods(MITHILA.x, MITHILA.z, MITHILA.r + 8, 260, 90, 800, (h, u) => (u < 0.5 ? 'banyan' : 'ashoka'));
  for (let i = 0; i < 5; i++) { const a = 0.55 + i * 1.02; addTree('banyan', PANCHAVATI.x - Math.cos(a) * 25, PANCHAVATI.z - Math.sin(a) * 25, 1.25); } // the five banyans, north about the hut
  for (const [P, r, n] of [[SIDDHASHRAMA, 31, 7], [VALMIKI, 27, 5]]) for (let i = 0; i < n; i++) { const a = Math.PI * 1.02 + (i / (n - 1)) * Math.PI * 0.96; addTree(i % 2 ? 'ashoka' : 'banyan', P.x + Math.cos(a) * r, P.z + Math.sin(a) * r, 1.05); }
  woods(OSHADHI.x, OSHADHI.z, 90, 620, 300, 2600, () => 'pine');
  // Where no undergrowth comes up: water, paths, floors.
  const bare = (x, z) => {
    if (z < -4100) return cleared(x, z);
    const r = Math.hypot(x, z);
    if (r < LANKA.moatR1 + 12 && r > LANKA.wallR - 4) return true;
    if (Math.abs(x) < 8 && z < 0 && r < 760) return true;
    if (Math.hypot(x - MAHENDRA.x, z - MAHENDRA.z) < 13) return true;
    if (inGrove(x, z, 0)) return Math.hypot(x - GROVE.temple.x, z - GROVE.temple.z) < 21 || Math.hypot(x - places.sita.x, z - places.sita.z) < 2.5 || pools.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 1.6);
    return Math.hypot(x - TEMPLE_HILL.x, z - TEMPLE_HILL.z) < TEMPLE_HILL.r * 0.5;
  };
  const anchors = kit.anchors;
  if (import.meta.env?.DEV) console.info(`${trees.length} trees, ${crowded} left out for want of room`);
  const forest = plantTrees(trees, mats, collider, anchors);
  group.add(forest);

  // Rocks on Arista and Mahendra.
  const rocks = [];
  // A boulder lies with its whole foot in the ground, however that slopes.
  const addRock = (x, z, s) => {
    groundRing(x, z, s * 0.85, ring);
    if (ring.hi - ring.lo > s * 1.7 || ring.lo < -2) return;
    rocks.push({ x, y: ring.lo + s * 0.34, z, s, yaw: R() * 6 });
  };
  for (const [c, n] of [[ARISTA, 140], [MAHENDRA, 220], [RISHYAMUKA, 90], [OSHADHI, 90]]) {
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * c.r;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const s = R.range(1.2, 5.5);
      if (r < 34 + s) continue; // the summits stay clear
      addRock(x, z, s);
      // Pieces that have broken off and rolled a little way down.
      for (let k = R.int(1, 4); k--;) {
        const b = R() * Math.PI * 2, d = s * R.range(1.1, 2.4);
        addRock(x + Math.cos(b) * d, z + Math.sin(b) * d, s * R.range(0.12, 0.34));
      }
    }
  }
  // Stones about the fire on Ṛṣyamūka, and a tumble of crags at the brow of it.
  for (const [a, r, s] of [[0.5, 5.4, 0.62], [1.5, 6.4, 0.5], [2.35, 5.6, 0.7], [4.4, 6.6, 0.55], [0.2, 21, 3.2], [0.32, 24.5, 2.1], [0.05, 25, 4.4], [3.5, 23, 3.6], [3.7, 20.5, 1.7], [3.3, 27, 4.8]]) addRock(RISHYAMUKA.x + Math.cos(a) * r, RISHYAMUKA.z + Math.sin(a) * r, s);
  const boulders = scatterRocks(rocks, mats.rock, collider);
  group.add(boulders);

  // The launch rock on Mahendra's summit.
  const my = heightAt(MAHENDRA.x, MAHENDRA.z);
  kit.site(MAHENDRA.x, MAHENDRA.z);
  kit.push(MAHENDRA.x, my, MAHENDRA.z, 0);
  // Two broad steps and a block, all founded well below the turf.
  kit.box('ashlar', PAL.darkStone, 0, -1.2, 0, 18.4, 3.4, 18.4, { topTile: 'stone' });
  kit.box('ashlar', PAL.darkStone, 0, -0.95, 0, 16.2, 3.9, 16.2, { topTile: 'stone' });
  kit.box('ashlar', PAL.darkStone, 0, 0.0, 0, 14, 3.2, 14, { topTile: 'pave' });
  // The kiosk stands beside it on a footing of its own.
  kit.box('ashlar', PAL.darkStone, -14.5, -1.1, -14.5, 6.6, 3.0, 6.6, { topTile: 'marble' });
  chhatri(kit, -14.5, 0.4, -14.5, 5, false);
  kit.pop();
  places.mahendra = new THREE.Vector3(MAHENDRA.x, my + 1.6, MAHENDRA.z);
  places.arista = new THREE.Vector3(ARISTA.x, heightAt(ARISTA.x, ARISTA.z), ARISTA.z);

  Object.assign(places, buildRealms(kit));
  group.add(places.caveRock); delete places.caveRock;
  kit.build(group);
  const setu = new Setu(mats, collider);
  group.add(setu.group);

  // ---- The bazaars, where the streets leave room for them ----
  const bazaar = new Bazaar(kit, collider);
  {
    const B = bazaar, off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    for (const a of AVENUES) { B.street(0, 0, a, 12.2, 216, 262, 7.4, 'city'); B.street(0, 0, a, 12.2, 290, 380, 8.2, 'city', 0.5); }
    // The ring road, where the avenues cross it.
    const near = (a) => !AVENUES.some((v) => off(a, v) * RING_ROAD > 15 && off(a, v) * RING_ROAD < 74);
    B.ring(0, 0, 263.5, 190, 'city', { out: true, chance: 0.6, skip: near }); B.ring(0, 0, 282.5, 200, 'city', { chance: 0.6, skip: near });
    for (const q of squares) B.ring(q.x, q.z, 7.4, 4, 'city', { from: -q.a, chance: 0.85 });
    const K = KISHKINDHA, ka = Math.PI / 2 - K.gate;
    B.ring(K.x, K.z, 54, 24, 'kishkindha', { chance: 0.7, skip: (a) => Math.min(off(a, ka), off(a, ka + Math.PI)) * 54 < 17 });
    const A = AYODHYA;
    for (let i = 0; i < 4; i++) B.street(A.x, A.z, i * Math.PI / 2, 12.2, 50, 172, 7.6, 'ayodhya', 0.6);
    const M = MITHILA;
    B.ring(M.x, M.z, 52, 20, 'mithila', { chance: 0.7, skip: (a) => Math.abs(Math.cos(a)) * 52 < 17 });
    for (const e of [1, -1]) B.street(M.x, M.z, e * Math.PI / 2, 10.5, 34, 84, 7.4, 'mithila', 0.8);
    // Wells and carts.
    const some = (name, n, r, spots) => { for (const [x, z] of spots) { if (!n) break; if (B.single(name, x, z, r, undefined, name === 'cart' ? 2.6 : r)) n--; } };
    const about = (c, r0, r1, n) => Array.from({ length: n }, () => { const a = R() * 6.2832, r = R.range(r0, r1); return [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]; });
    some('well', 3, 1.5, about({ x: 0, z: 0 }, 268, 278, 40)); some('cart', 7, 1.2, about({ x: 0, z: 0 }, 266, 279, 60));
    some('well', 1, 1.5, about(K, 34, 48, 30)); some('cart', 2, 1.2, about(K, 44, 60, 30));
    some('well', 2, 1.5, about(A, 60, 150, 60)); some('cart', 5, 1.2, about(A, 40, 160, 90));
    some('well', 1, 1.5, about(M, 30, 46, 30)); some('cart', 2, 1.2, about(M, 38, 56, 40));
    bazaar.build(mats, group);
    places.stalls = bazaar.stalls;
  }
  const lamps = buildLamps(kit, collider, group);

  const detail = { bodies: kit.bodies, update: (cam, dist, shadows, way) => {
    kit.updateDetail(cam, dist, shadows);
    lamps.update(cam);
    bazaar.update(cam, Math.max(0.55, Math.min(1.2, dist / 120)), way);
    boulders.update(cam);
  } };
  return { detail, bazaar, group, collider, anchors, roofs, places, lamps: kit.lamps, glows: kit.glows, loose: kit.loose, hung: kit.hung, moats, pools, forest, bare, setu };
}

/** Still water: rings for the moats, discs for the grove pools. */
export function buildMoatWater(moats, pools, makeWaterMesh) {
  const g = new THREE.Group();
  // Each corner of the water knows how deep it is there.
  const add = (geo, y) => {
    const p = geo.attributes.position, bed = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) bed[i] = y - heightAt(p.getX(i), p.getZ(i));
    geo.setAttribute('bed', new THREE.BufferAttribute(bed, 1));
    geo.translate(0, y, 0); // (so that its bounds are where it lies)
    g.add(makeWaterMesh(geo, y));
  };
  for (const m of moats) add(new THREE.RingGeometry(m.r0, m.r1, m.open ? 256 : 96, m.open ? 8 : 1).rotateX(-Math.PI / 2), m.y);
  for (const p of pools) add(new THREE.CircleGeometry(p.r + 0.2, 48).rotateX(-Math.PI / 2).translate(p.x, 0, p.z), p.y);
  return g;
}
