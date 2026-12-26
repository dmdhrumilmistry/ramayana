// The mainland places of the chapters before and after the leap: the hermits'
// huts by lake Pampā, Sugrīva's hearth on Ṛṣyamūka, the vānaras' city of
// Kiṣkindhā among its crags, Ayodhyā on the Sarayū; and Nala's bridge, which
// is laid span by span and may be taken away again.

import * as THREE from 'three';
import { Kit } from './kit.js';
import { assets } from './assets.js';
import { solidOf } from './solid.js';
import { painted } from '../render/paint.js';
import { heightAt } from './terrain.js';
import { mansion, torana, gopura, goldenWall, groveTemple, chhatri, PAL, seeded } from './architecture.js';
import { RISHYAMUKA, PAMPA, KISHKINDHA, AYODHYA, SETU, OSHADHI, SIDDHASHRAMA, MITHILA, CHITRAKUTA, PANCHAVATI, VALMIKI, CAVE, LEVELS } from './layout.js';
import { rng, lerp } from '../core/math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const THATCH = new THREE.Color('#c9a765'), BRICK = new THREE.Color('#b4694a');

/** An open hall and the lamps in it, about the kit's present place. */
function lit(k, lamps) {
  const at = k.world(0, 5, 0);
  return { at, half: new THREE.Vector3(36, 11, 36), glows: lamps.map(([x, y, z], i) => { const p = k.world(x, y, z); return { x: p.x, y: p.y, z: p.z, power: 19, ph: i * 5.7 }; }) };
}

/** The hill with the cave in it, of the same rock as the mountains. */
function caveRock(k) {
  const src = assets.parts.get('cave'), g = new THREE.BufferGeometry(), n = src.attributes.position.count, p = k.world(0, 0, 0);
  g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); g.setIndex(src.index);
  const col = new Uint8Array(n * 4), land = new Uint8Array(n * 4), N = src.attributes.normal, Q = src.attributes.position;
  const grass = seeded(77);
  for (let i = 0; i < n; i++) {
    // Turf has crept up over the back of it; within it is bare.
    const out = Q.getY(i) > 7 && N.getY(i) > 0.55 ? 1 : 0, r = out ? 0.12 + 0.3 * grass() : 1;
    col.set([170, 165, 158, 0], i * 4); land.set([r * 255, 0, 0, 255], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('land', new THREE.BufferAttribute(land, 4, true));
  const m = new THREE.Mesh(g, painted({ vertexColors: true, roughness: 0.95, shadowSide: THREE.DoubleSide }, { surface: 'ground' }));
  m.position.copy(p); m.castShadow = m.receiveShadow = true; m.userData.region = 'far';
  k.collider.addMesh(solidOf('cave', src), p.x, p.y, p.z, 1, 1, 1, 0, 'rock');
  return m;
}

/** Everything but the bridge; returns the named places. */
export function buildRealms(k) {
  const at = {};
  k.region = 'far';
  const ground = (x, z) => heightAt(x, z);
  const lamp = (x, y, z, s = 0.26) => { k.push(x, y, z); k.part('lamppost', 0, 0, 0, 1, 1, 1, { detail: true }); k.lamp(0, 3.3, 0, s, true); k.solidCyl(0, 0, 0, 0.14, 3.2); k.pop(); };

  // ---- Lake Pampā: three leaf huts and a fire on its western bank ----
  const shore = Math.PI * 0.86, sx = PAMPA.x + Math.cos(shore) * 176, sz = PAMPA.z + Math.sin(shore) * 176;
  for (const [dx, dz, yaw] of [[-9, 6, 1.9], [-12, -5, 1.3], [-4, -13, 0.6]]) {
    const x = sx + dx, z = sz + dz;
    k.site(x, z);
    k.push(x, Math.min(ground(x + 2, z), ground(x - 2, z), ground(x, z + 2), ground(x, z - 2)) + 0.05, z, yaw);
    k.part('hut', 0, 0, 0, 1, 1, 1, { tint: THATCH });
    k.pop();
  }
  k.push(sx, ground(sx, sz), sz); k.part('hearth', 0, 0, 0, 1, 1, 1, { tint: BRICK }); k.pop();
  at.hermitage = V(sx, ground(sx, sz), sz);
  at.pampa = V(PAMPA.x, 0, PAMPA.z);

  // ---- Ṛṣyamūka: where Sugrīva hid from his brother ----
  const R0 = RISHYAMUKA, ry = ground(R0.x, R0.z);
  k.site(R0.x, R0.z);
  k.push(R0.x, ry, R0.z);
  k.part('hearth', 0, 0, 0, 1, 1, 1, { tint: BRICK });
  k.pop();
  at.rishyamuka = V(R0.x, ry, R0.z);
  // Where five of them have lived for years: huts of leaves under the trees, and stones to sit on.
  for (const [dx, dz, yaw, s] of [[-15.5, -6, 1.25, 1], [-12, -15, 0.6, 0.9], [14.5, -13, -0.85, 1.05]]) {
    const x = R0.x + dx, z = R0.z + dz;
    k.site(x, z);
    k.push(x, Math.min(ground(x + 2, z), ground(x - 2, z), ground(x, z + 2), ground(x, z - 2)) + 0.05, z, yaw);
    k.part('hut', 0, 0, 0, s, s, s, { tint: THATCH });
    k.pop();
  }

  // ---- Kiṣkindhā ----
  const K = KISHKINDHA, gate = Math.PI / 2 - K.gate, Y = K.y;
  const polar = (a, r) => [K.x + Math.cos(a) * r, K.z + Math.sin(a) * r];
  {
    const Rw = 100, n = 30, gap = 0.155;
    for (let i = 0; i < n; i++) {
      const a0 = gate + gap + ((2 * Math.PI - 2 * gap) * i) / n, a1 = gate + gap + ((2 * Math.PI - 2 * gap) * (i + 1)) / n, [x, z] = polar((a0 + a1) / 2, Rw);
      k.site(x, z);
      k.push(K.x, Y, K.z);
      k.arc(Rw, 3.4, a0, a1, -5, 14, { out: 'ashlar', inn: 'ashlar', top: 'pave' }, PAL.stone, { bays: 4, rows: 3, solid: 'wall' });
      k.arcBand(Rw, 3.4, a0, a1, 8.1, 0.9, 0.3, 'vine', PAL.none, { bays: 4 });
      k.pop();
    }
    const [gx, gz] = polar(gate, Rw);
    gopura(k, gx, Y, gz, K.gate, 1, 'Kiṣkindhā');
    at.kishkindhaGate = V(gx, Y, gz);
    // A broad way from the gate to the hall, and the houses round the floor.
    for (const r of [78, 52]) { const [x, z] = polar(gate, r); torana(k, x, Y, z, K.gate, 14); }
    for (const r of [88, 70, 60, 44]) for (const s of [-1, 1]) { const [x, z] = polar(gate, r); lamp(x + Math.sin(gate) * s * 9, Y, z - Math.cos(gate) * s * 9); }
    for (let i = 1; i < 13; i++) {
      if (i === 6 || i === 7) continue;
      const a = gate + (i / 13) * Math.PI * 2, [x, z] = polar(a, 74);
      mansion(k, { x, z, y: Y, yaw: -a - Math.PI / 2, w: 19, d: 15, storeys: 2 + (i * 7) % 3, rnd: seeded(9100 + i), gold: i % 4 === 1, name: 'house', district: 'kishkindha' });
    }
    const back = gate + Math.PI, [hx, hz] = polar(back, 72);
    groveTemple(k, hx, Y, hz, K.gate, { hall: true });
    // The king's seat, at the back of the hall.
    k.site(hx, hz);
    k.push(hx, Y + 3, hz, K.gate);
    k.part('throne', 0, 0, -6.4, 0.68);
    for (const s of [-1, 1]) { k.stand('jar', s * 4.4, 0, -8, 1); k.lamp(s * 5.6, 6.0, -6, 0.3); }
    at.kishkindhaSeat = { at: k.world(0, 1.13, -6.32), yaw: K.gate, floor: Y + 3 };
    k.pop();
    at.kishkindha = V(K.x, Y, K.z);
    k.push(hx, Y + 3, hz, K.gate); at.halls = [lit(k, [[-5.6, 5.2, -5], [5.6, 5.2, -5], [-7, 5.2, 4], [7, 5.2, 4], [0, 5.6, 0]])]; k.pop();
    at.kishkindhaHall = V(hx, Y + 3, hz);
  }

  // ---- Ayodhyā ----
  {
    const A = AYODHYA, y = A.y, Rw = 188;
    const gates = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => ({ a }));
    goldenWall(k, A.x, A.z, Rw, y, gates);
    for (const g of gates) gopura(k, A.x + Math.cos(g.a) * Rw, y, A.z + Math.sin(g.a) * Rw, -g.a + Math.PI / 2, 1, 'Ayodhyā');
    for (const { a } of gates) {
      for (const r of [58, 104, 150]) torana(k, A.x + Math.cos(a) * r, y, A.z + Math.sin(a) * r, -a - Math.PI / 2, 15);
      for (let r = 46; r < Rw - 14; r += 13) for (const s of [-1, 1]) { const x = A.x + Math.cos(a) * r - Math.sin(a) * s * 9, z = A.z + Math.sin(a) * r + Math.cos(a) * s * 9; k.site(x, z); lamp(x, y, z); }
    }
    const rows = [[70, 8, [3, 4], 20, 20], [112, 16, [2, 4], 24, 20], [152, 24, [1, 3], 24, 20]];
    rows.forEach(([r, n, h, w, d], j) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        if (gates.some((g) => Math.abs(Math.atan2(Math.sin(a - g.a), Math.cos(a - g.a))) * r < w / 2 + 10)) continue;
        const rnd = seeded(7000 + j * 100 + i);
        mansion(k, { x: A.x + Math.cos(a) * r, z: A.z + Math.sin(a) * r, y, yaw: -a - Math.PI / 2, w, d, storeys: h[0] + Math.floor(rnd() * (h[1] - h[0] + 1)), rnd, gold: (i + j) % 7 === 3, pale: true, name: 'house', district: 'ayodhya' });
      }
    });
    // The hall of the kings, open on every side, facing the river.
    groveTemple(k, A.x, y, A.z, 0, { hall: true });
    k.site(A.x, A.z);
    k.push(A.x, y + 3, A.z);
    for (const s of [-1, 1]) k.part('throne', s * 1.15, 0, -6.6, 0.68);
    for (const s of [-1, 1]) for (const z of [-8, 0, 8]) { k.stand('jar', s * 13, 0, z, 0.9); k.lamp(s * 11.5, 6.4, z, 0.34); }
    k.part('chandelier', 0, 8.1, 2, 1, 1, 1, { soft: true });
    k.lamp(0, 6.9, 2, 0.4);
    at.halls.push(lit(k, [[-11.5, 5.4, -8], [11.5, 5.4, -8], [-11.5, 5.4, 8], [11.5, 5.4, 8], [-4.2, 4.4, -4], [4.2, 4.4, -4], [0, 6.0, 3]]));
    at.ayodhyaSeats = [-1, 1].map((s) => ({ at: k.world(s * 1.15, 1.13, -6.52), yaw: 0, floor: y + 3 }));
    k.pop();
    at.ayodhya = V(A.x, y, A.z);
    at.ayodhyaGate = V(A.x, y, A.z + Rw + 26);
    // Four kiosks on the river bank.
    for (const s of [-1.5, -0.5, 0.5, 1.5]) { const x = A.x + s * 34, z = A.z + Rw + 36, g = ground(x, z); k.site(x, z); k.push(x, g, z); k.box('ashlar', PAL.stone, 0, -0.6, 0, 5.4, 3, 5.4, { topTile: 'marble' }); chhatri(k, 0, 0.9, 0, 4, true); k.pop(); }
    // Rows of small lamps along the walls and round the hall, for the night he comes home.
    for (let i = 0; i < 200; i++) { const a = (i / 200) * Math.PI * 2; k.push(A.x + Math.cos(a) * (Rw - 2.2), y + 16.15, A.z + Math.sin(a) * (Rw - 2.2)); k.lamp(0, 0, 0, 0.16); k.pop(); }
    for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2, r = 34; k.push(A.x + Math.cos(a) * r, y + 0.12, A.z + Math.sin(a) * r); k.lamp(0, 0, 0, 0.13); k.pop(); }
  }
  // ---- The hermitages of the first and last books: leaf huts round a fire ----
  const huts = (P, list, fire = null) => {
    for (const [dx, dz, yaw, s = 1] of list) { k.site(P.x, P.z); k.push(P.x + dx, P.y + 0.02, P.z + dz, yaw, s); k.part('hut', 0, 0, 0, 1, 1, 1, { tint: THATCH }); k.pop(); }
    if (fire) { k.push(P.x + fire[1], P.y, P.z + fire[2]); k.part(fire[0], 0, 0, 0, 1, 1, 1, { tint: BRICK }); k.pop(); }
    return V(P.x, P.y, P.z);
  };
  at.siddhashrama = huts(SIDDHASHRAMA, [[-20, -8, 1.2], [-17, 9, 1.9], [-4, -22, 0.2], [14, -19, -0.6], [22, -4, -1.4]], ['altar', 0, 0]);
  at.chitrakuta = huts(CHITRAKUTA, [[0, -8, 0, 1.15]], ['hearth', 3.4, -1.5]);
  at.panchavati = huts(PANCHAVATI, [[0, -9, 0, 1.2]], ['hearth', 4.2, -2]);
  at.valmiki = huts(VALMIKI, [[-15, -9, 0.9], [2, -18, 0], [16, -10, -0.9], [-19, 6, 1.6]], ['hearth', 0, 0]);

  // ---- Mithilā: the hall of king Janaka, its court, and a ring of white houses ----
  {
    const M = MITHILA, y = M.y;
    groveTemple(k, M.x, y, M.z - 26, 0, { hall: true });
    for (let i = 0; i < 12; i++) {
      const a = Math.PI / 2 + ((i + 0.5) / 12) * Math.PI * 2, x = M.x + Math.cos(a) * 74, z = M.z + Math.sin(a) * 74, rnd = seeded(8300 + i);
      if (i === 0 || i === 11) continue;
      mansion(k, { x, z, y, yaw: -a - Math.PI / 2, w: 20, d: 15, storeys: 2 + (i * 5) % 3, rnd, gold: i % 5 === 2, pale: true, name: 'house', district: 'mithila' });
    }
    torana(k, M.x, y, M.z + 62, 0, 15); torana(k, M.x, y, M.z + 30, 0, 15);
    for (const s of [-1, 1]) for (const z of [70, 46, 14]) lamp(M.x + s * 9, y, M.z + z);
    k.site(M.x, M.z - 26);
    k.push(M.x, y + 3, M.z - 26);
    k.part('throne', 0, 0, -6.6, 0.62);
    for (const s of [-1, 1]) { k.stand('jar', s * 5, 0, -8, 0.9); k.lamp(s * 6, 6, -6, 0.3); }
    at.halls.push(lit(k, [[-5.6, 5.2, -5], [5.6, 5.2, -5], [-9, 5.2, 6], [9, 5.2, 6], [0, 5.8, 0]]));
    at.mithilaSeat = { at: k.world(0, 1.04, -6.55), yaw: 0, floor: y + 3 };
    k.pop();
    at.mithila = V(M.x, y, M.z); at.mithilaHall = V(M.x, y + 3, M.z - 26);
  }

  // ---- Svayaṃprabhā's cave: a dark passage, then a garden of gold ----
  {
    const C = CAVE, y = C.y;
    k.site(C.x, C.z);
    k.push(C.x, y - 0.35, C.z);
    at.caveRock = caveRock(k);
    k.pop();
    k.push(C.x, y, C.z - 9);
    for (let i = 0; i < 7; i++) { const a = 0.5 + i * 0.9, r = 11.2; k.part('lamppost', Math.cos(a) * r, 0, Math.sin(a) * r * 0.86, 0.72, 0.72, 0.72); k.lamp(Math.cos(a) * r, 2.4, Math.sin(a) * r * 0.86, 0.22, true); }
    for (const [x, z, s] of [[-7, -5, 1.4], [6.5, -6, 1.7], [8, 3.4, 1.2], [-8.4, 3, 1.1]]) k.stand('jar', x, 0, z, s);
    at.halls.push({ dark: true, at: k.world(0, 6, 9), half: V(20, 9, 23), glows: [...[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = 0.5 + i * 0.9, p = k.world(Math.cos(a) * 11.2, 2.4, Math.sin(a) * 9.6); return { x: p.x, y: p.y, z: p.z, power: 15, ph: i * 4.1 }; }), (() => { const p = k.world(0, 5.2, 0); return { x: p.x, y: p.y, z: p.z, power: 34, ph: 2 }; })()] });
    k.pop();
    at.cave = V(C.x, y, C.z); at.caveMouth = V(C.x, y, C.z + 27);
  }
  at.oshadhi = V(OSHADHI.x, ground(OSHADHI.x, OSHADHI.z), OSHADHI.z);
  k.region = '';
  return at;
}

/** Where the mainland's woods must not grow. */
export function cleared(x, z) {
  for (const p of LEVELS) if (Math.hypot(x - p.x, z - p.z) < p.r + 4) return true;
  if (z > -3700 && x < 1400) return false;
  const d = (p, r) => Math.hypot(x - p.x, z - p.z) < r;
  return d(KISHKINDHA, KISHKINDHA.r + 6) || d(AYODHYA, AYODHYA.r + 14) || d(RISHYAMUKA, 13) || [[-15.5, -6], [-12, -15], [14.5, -13]].some(([a, b]) => Math.hypot(x - RISHYAMUKA.x - a, z - RISHYAMUKA.z - b) < 6) || d(OSHADHI, 30) || Math.hypot(x - (PAMPA.x - 159), z - (PAMPA.z + 75)) < 20;
}

/**
 * Nala's bridge: great rocks heaped in the sea and a causeway of rough slabs
 * laid along them, in spans that can be shown one after another.
 */
export class Setu {
  constructor(mats, collider) {
    this.group = new THREE.Group();
    const { x0, z0, x1, z1, w, y } = SETU, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, yaw = Math.atan2(ux, uz);
    // It runs from where the land meets its deck to where it does again.
    const on = (s, o = 0) => [x0 + ux * s + uz * o, z0 + uz * s - ux * o];
    let a = 0, b = L;
    while (a < 200 && heightAt(...on(a)) > y) a += 2;
    while (a > -300 && heightAt(...on(a)) < y) a -= 2;
    while (b > L - 200 && heightAt(...on(b)) > y) b -= 2;
    while (b < L + 300 && heightAt(...on(b)) < y) b += 2;
    this.from = a; this.to = b; this.on = on; this.yaw = yaw; this.y = y;
    this.n = 9;
    this.spans = [];
    const R = rng(4242), step = 4.4, rock = [0, 1, 2].map((i) => assets.nature.get('rock' + i));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let j = 0; j < this.n; j++) {
      const set = { off: true }, first = collider.boxes.length, group = new THREE.Group(), kit = new Kit(mats, collider);
      const s0 = lerp(a, b, j / this.n), s1 = lerp(a, b, (j + 1) / this.n), n = Math.round((s1 - s0) / step);
      for (let i = 0; i < n; i++) {
        const c = s0 + ((i + 0.5) * (s1 - s0)) / n, len = (s1 - s0) / n;
        // Three slabs abreast, no two alike.
        const cuts = [-w / 2, -w / 6 + R.range(-0.9, 0.9), w / 6 + R.range(-0.9, 0.9), w / 2];
        for (let e = 0; e < 3; e++) {
          const mid = (cuts[e] + cuts[e + 1]) / 2, wide = cuts[e + 1] - cuts[e], [x, z] = on(c, mid), drop = R() * 0.10;
          kit.site(x, z);
          kit.push(x, y - drop, z, yaw + R.range(-0.012, 0.012));
          kit.box('stone', i % 5 === 2 ? PAL.sand : PAL.stone, 0, -0.55, 0, wide - 0.07, 1.1, len - 0.07, { bay: 4.6, topTile: 'stone', under: false });
          kit.pop();
        }
      }
      kit.build(group);
      // The heaped rocks: along both sides, and under it here and there.
      const lists = [[], [], []];
      for (let c = s0; c < s1; c += 5.2) for (const e of [-1, 1]) {
        const big = R.range(2.5, 4.6), [x, z] = on(c + R.range(-1.6, 1.6), e * (w / 2 + big * R.range(0.42, 0.72)));
        lists[Math.floor(R() * 3)].push([x, y - big * R.range(0.5, 0.85), z, big, R() * 6.28]);
      }
      lists.forEach((l, k) => {
        const im = new THREE.InstancedMesh(rock[k], mats.rock, l.length);
        l.forEach(([x, yy, z, big, turn], i) => {
          im.setMatrixAt(i, m.compose(p.set(x, yy, z), q.setFromAxisAngle(s.set(0, 1, 0), turn), s.set(big, big * 0.85, big)));
          collider.addMesh(solidOf('rock' + k, rock[k]), x, yy, z, big, big * 0.85, big, turn, 'rock');
        });
        im.castShadow = im.receiveShadow = true;
        im.computeBoundingSphere();
        group.add(im);
      });
      for (let i = first; i < collider.boxes.length; i++) collider.boxes[i].set = set;
      group.visible = false;
      this.group.add(group);
      this.spans.push({ set, group, s0, s1 });
    }
    this.laid = 0;
  }

  /** Show the first n spans (all of them: this.n). */
  lay(n) {
    this.laid = Math.max(0, Math.min(this.n, n));
    this.spans.forEach((sp, i) => { sp.set.off = i >= this.laid; sp.group.visible = i < this.laid; });
  }

  /** The middle of its deck, `s` metres past its beginning. */
  point(s, side = 0, out = new THREE.Vector3()) { const [x, z] = this.on(this.from + s, side); return out.set(x, this.y, z); }
  get length() { return this.to - this.from; }
  /** Where the next stones are wanted. */
  get end() { return this.laid ? this.spans[this.laid - 1].s1 - this.from : 0; }
}
