// Inside Rāvaṇa's palace. The lowest storey of the white tower is a house one
// can walk through: a lamp-lit porch behind the grand stair, the hall of
// audience with its throne, the banquet hall, the music hall, the treasury,
// the hall where his women sleep, a bath, and the king's own chamber. Walls
// have two faces and real doorways; everything that stands here is solid.
//
// Local metres: the middle of the palace is (0, 0), north is -z, the floor is
// FLOOR up and the ceiling CEIL.

import * as THREE from 'three';
import { PAL } from './architecture.js';

export const HALF = 46, WALL = 1.5, FLOOR = 0.75, CEIL = 13.0;
const T = 0.9; // the thickness of an inner wall
const C = (h) => new THREE.Color(h);
const WARM = C('#f3dcb4'), DEEP = C('#e6b99a'), COOL = C('#cfdbe6');

/** A wall from a to b along x or z, with doorways [{ at, w, h }] cut in it.
 * near/far(i, n, j): the tiles of its two faces (near: to its left as it runs). */
export function wall(k, axis, line, a, b, y0, y1, thick, doors, faces, tint, tag = 'palace') {
  const P = (along, y, side) => (axis === 'x' ? [along, y, line + side] : [line + side, y, along]);
  const put = (s0, s1, lo, hi) => {
    if (s1 - s0 < 0.02 || hi - lo < 0.02) return;
    const n = Math.max(1, Math.round((s1 - s0) / 4.4)), rows = Math.max(1, Math.round((hi - lo) / 4.2)), base = Math.round((lo - y0) / 4.2);
    for (const side of [1, -1]) {
      // Seen from its own side, a face runs left to right.
      const flip = (axis === 'x') === (side > 0);
      const [o, e] = flip ? [s0, s1] : [s1, s0];
      const p = P(o, lo, (side * thick) / 2), q = P(e, lo, (side * thick) / 2);
      const pick = faces[side > 0 ? 1 : 0];
      if (pick) k.sheet(...p, q[0] - p[0], 0, q[2] - p[2], 0, hi - lo, 0, n, rows, (i, j) => pick(i, n, j + base), tint[side > 0 ? 1 : 0], 0.7, 1);
    }
    const c = P((s0 + s1) / 2, (lo + hi) / 2, 0), L = s1 - s0;
    k.solid(...c, axis === 'x' ? L : thick, hi - lo, axis === 'x' ? thick : L, tag);
  };
  let at = a;
  for (const d of [...doors].sort((p, q) => p.at - q.at)) {
    const l = d.at - d.w / 2, r = d.at + d.w / 2, top = y0 + d.h;
    put(at, l, y0, y1);
    put(l, r, top, y1);
    // The reveal: jambs and head in marble, a gold moulding round each face.
    for (const [s, dir] of [[l, 1], [r, -1]]) {
      const flip = (axis === 'x') === (dir > 0);
      const p = P(s, y0, flip ? thick / 2 : -thick / 2), q = P(s, y0, flip ? -thick / 2 : thick / 2);
      k.sheet(...p, q[0] - p[0], 0, q[2] - p[2], 0, d.h, 0, 1, 3, 'marble', PAL.none, 0.75, 1);
    }
    const p = P(l, top, thick / 2), v = P(0, 0, 0), u = P(1, 0, 0);
    const ux = (u[0] - v[0]) * d.w, uz = (u[2] - v[2]) * d.w;
    if (axis === 'x') k.sheet(p[0], top, p[2] - thick, ux, 0, uz, 0, 0, thick, Math.ceil(d.w / 2), 1, 'marble', PAL.none, 0.7, 0.7);
    else k.sheet(p[0] - thick, top, p[2] + d.w, 0, 0, -d.w, thick, 0, 0, Math.ceil(d.w / 2), 1, 'marble', PAL.none, 0.7, 0.7);
    const m = 0.34, out = thick + 0.26;
    const bar = (s, y, w, h) => { const c = P(s, y, 0); k.box('goldrough', PAL.none, c[0], c[1], c[2], axis === 'x' ? w : out, h, axis === 'x' ? out : w, { bay: 1.6, under: true }); };
    bar(l + m / 2 - 0.02, y0 + d.h / 2, m, d.h); bar(r - m / 2 + 0.02, y0 + d.h / 2, m, d.h); bar(d.at, top - m / 2 + 0.02, d.w, m);
    at = r;
  }
  put(at, b, y0, y1);
}

/** Everything inside. Returns the places the story needs, in the world. */
export function palaceInside(k) {
  const H = HALF - WALL, at = {}, sleepers = [], rooms = [];
  const spot = (x, z, y = FLOOR) => k.world(x, y, z);
  // Floors: a dark border and a pale field in each room, laid as one slab.
  k.solid(0, FLOOR / 2 - 0.5, 0, HALF * 2 - 0.4, FLOOR + 1, HALF * 2 - 0.4, 'palace');
  k.floor(0, FLOOR, 0, HALF * 2 - 0.3, HALF * 2 - 0.3, 'pave', PAL.none, 4.6);
  k.sheet(-H, CEIL, -H, H * 2, 0, 0, 0, 0, H * 2, 20, 20, (i, j) => ((i % 4 === 2 && j % 4 === 2) ? 'dome' : 'panel'), WARM, 0.75, 0.75);
  // What cannot be passed is as low as the coffers' beams.
  k.solid(0, CEIL + 0.18, 0, HALF * 2 - 0.4, 1, HALF * 2 - 0.4, 'palace');
  // Coffers: beams of dark wood across it both ways.
  for (let i = 1; i < 20; i++) { const u = -H + (i * H) / 10; k.box('wood', PAL.none, u, CEIL - 0.16, 0, 0.34, 0.32, H * 2, { solid: false, bay: 2, under: true }); k.box('wood', PAL.none, 0, CEIL - 0.11, u, H * 2, 0.22, 0.34, { solid: false, bay: 2, under: true }); }

  // The walls between the rooms.
  const paint = (a, b, c) => (i, n, j) => (j === 0 ? (i % 2 ? a : b) : j === 1 ? (i % 2 ? b : c) : 'panel');
  const hall = paint('niche', 'panel', 'triple'), soft = paint('niche', 'panel', 'niche'), rich = paint('panel', 'niche', 'niche');
  const D = (at, w = 4.6, h = 6.4) => ({ at, w, h });
  wall(k, 'x', -26, -H, H, FLOOR, CEIL, T, [D(0, 8, 8.6), D(-35), D(35)], [hall, hall], [WARM, WARM]);
  wall(k, 'x', 14, -H, H, FLOOR, CEIL, T, [D(-14, 4.2), D(14, 4.2), D(-33), D(33)], [soft, hall], [WARM, DEEP]);
  wall(k, 'z', -26, -H, -26.45, FLOOR, CEIL, T, [D(-36)], [soft, hall], [COOL, WARM]);
  wall(k, 'z', 26, -H, -26.45, FLOOR, CEIL, T, [D(-36)], [hall, rich], [WARM, DEEP]);
  wall(k, 'z', -20, -25.55, 13.55, FLOOR, CEIL, T, [D(-14, 5.4, 7.2), D(5, 5.4, 7.2)], [hall, hall], [DEEP, WARM]);
  wall(k, 'z', 20, -25.55, 13.55, FLOOR, CEIL, T, [D(-14, 5.4, 7.2), D(5, 5.4, 7.2)], [hall, soft], [WARM, DEEP]);
  wall(k, 'z', -18, 14.45, H, FLOOR, CEIL, T, [D(33)], [soft, rich], [COOL, DEEP]);
  wall(k, 'z', 18, 14.45, H, FLOOR, CEIL, T, [D(33)], [rich, soft], [DEEP, WARM]);
  // A gold frieze under the ceiling of each room, and beams across it.
  const room = (x0, z0, x1, z1, name) => {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    rooms.push({ name, x0, z0, x1, z1 });
    for (const [x, z, a, b] of [[cx, z0 + 0.2, w, 0.4], [cx, z1 - 0.2, w, 0.4], [x0 + 0.2, cz, 0.4, d - 0.8], [x1 - 0.2, cz, 0.4, d - 0.8]]) {
      k.box('gems', PAL.none, x, CEIL - 0.55, z, a, 1.1, b, { bay: 4.6, under: true });
      k.box('plinth', PAL.none, x, FLOOR + 0.25, z, a * 1, 0.5, b, { bay: 4.6, solid: false });
    }
  };
  const columns = (pts, s = 1) => { for (const [x, z] of pts) { k.part('column', x, FLOOR, z, 10.5 * s, CEIL - FLOOR - 0.02, 10.5 * s); k.box('marble', PAL.none, x, FLOOR + 0.2, z, 1.9 * s, 0.4, 1.9 * s, {}); } };
  const beams = (xs, z0, z1) => { for (const x of xs) k.box('goldrough', PAL.none, x, CEIL - 0.45, (z0 + z1) / 2, 0.9, 0.9, z1 - z0, { bay: 1.6, under: true }); };
  const chandelier = (x, z, s = 1) => {
    const flames = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832, l = [Math.cos(a) * 1.2 * s, -3.15 * s, Math.sin(a) * 1.2 * s]; flames.push({ at: new THREE.Vector3(...l), lamp: k.lamp(x + l[0], CEIL + l[1], z + l[2], 0.10 * s, true) }); }
    k.hung.push({ at: spot(x, z, CEIL), s: new THREE.Vector3(s, s * 1.5, s), flames, glow: k.glow(x, CEIL - 4.4 * s, z, 34 * s) });
  };
  const stand = (x, z, s = 0.72, light = 9) => k.stand('lamppost', x, FLOOR, z, s, s, s, { flame: 3.3 * s, lamp: k.lamp(x, FLOOR + 3.3 * s, z, 0.2, true), glow: k.glow(x, FLOOR + 3.6 * s, z, light) });
  const rug = (x, z, w, d, tile = 'red', edge = 'gems') => {
    k.box(edge, PAL.none, x, FLOOR + 0.012, z, w, 0.024, d, { solid: false, bay: 4.6, topTile: 'goldrough' });
    k.floor(x, FLOOR + 0.03, z, w - 0.5, d - 0.5, tile, PAL.none, 2.3);
  };
  const lies = (x, z, y, yaw, o = {}) => sleepers.push({ at: spot(x, z, y), yaw, ...o });

  // The porch: lamps, jars, the guards' benches.
  room(-25.55, -H, 25.55, -26.45, 'porch');
  columns([-20, -8, 8, 20].flatMap((x) => [[x, -40], [x, -31]]));
  beams([-14, 0, 14], -H, -26.5);
  chandelier(0, -35.5);
  for (const s of [-1, 1]) { stand(s * 24, -28.5); stand(s * 5.6, -28.2); }
  rug(0, -35.2, 6, 17);

  // The hall of audience: twelve columns, and the throne on the south wall.
  room(-19.55, -25.55, 19.55, 13.55, 'throne');
  columns([-12.5, 12.5].flatMap((x) => [-21, -14, -7, 0, 7].map((z) => [x, z])));
  beams([-12.5, 12.5], -25.5, 13.5);
  k.box('steps', PAL.none, 0, FLOOR + 0.2, 8.6, 12, 0.4, 9.2, { topTile: 'marble', bay: 4 });
  k.box('steps', PAL.none, 0, FLOOR + 0.6, 9.4, 9.6, 0.4, 7.4, { topTile: 'marble', bay: 3.2 });
  k.part('throne', 0, FLOOR + 0.8, 9.6, 1.12, 1.12, 1.12, { yaw: Math.PI });
  rug(0, -10.5, 5.4, 27.5);
  chandelier(0, -15, 1.25); chandelier(0, -1.5, 1.25);
  for (const s of [-1, 1]) { stand(s * 5.2, 5.6, 0.8, 12); stand(s * 17.8, -23.6); stand(s * 17.8, 11.6); }
  at.throne = spot(0, 6.2, FLOOR + 0.8);

  // The banquet hall: tables still laid, jars of wine, those who fell asleep there.
  room(-H, -25.55, -20.45, 13.55, 'banquet');
  columns([-19, -8, 3].flatMap((z) => [[-39, z], [-26, z]]));
  beams([-39, -26], -25.5, 13.5);
  for (const [i, z] of [-20, -10.5, -1, 8].entries()) {
    const x = -32.5 + (i % 2 ? 0.7 : -0.7);
    rug(x, z, 8.6, 6);
    k.stand('feast', x, FLOOR + 0.03, z, 1.25, 1.1, 1.25);
    k.part('rugbed', x, FLOOR + 0.03, z + 1.95, 1, 1, 1, { yaw: i % 2 ? 0 : Math.PI });
    if (i < 3) lies(x, z + 1.95, FLOOR + 0.17, i % 2 ? Math.PI / 2 : -Math.PI / 2, { feast: true, side: i % 2 ? 1 : -1 });
  }
  for (let i = 0; i < 9; i++) k.stand('jar', -43.2 + (i % 2) * 1.05, FLOOR, -13 + i * 1.02 + (i > 4 ? 6 : 0), 1, 1 + 0.12 * (i % 3), 1, { yaw: i });
  chandelier(-32.5, -14); chandelier(-32.5, 2.5);
  stand(-22, -23.6); stand(-22, 11.6);
  at.banquet = spot(-30, -5);

  // The hall of the women: couches in rows, instruments let fall.
  room(20.45, -25.55, H, 13.55, 'women');
  columns([-19, -8, 3].flatMap((z) => [[39.5, z], [25.5, z]]));
  beams([39.5, 25.5], -25.5, 13.5);
  rug(32.5, -6, 4.6, 34);
  let c = 0;
  for (const z of [-22, -16, -10, -4, 2, 8]) for (const s of [-1, 1]) {
    const x = 32.5 + s * 4.4, yaw = s > 0 ? 0 : Math.PI;
    k.part('couch', x, FLOOR, z, 1.05, 1, 1.05, { yaw });
    if (c % 5 !== 4) lies(x, z, FLOOR + 0.50, s > 0 ? Math.PI / 2 : -Math.PI / 2, { side: c % 2 ? 1 : -1, holds: c % 4 === 1 });
    if (c % 3 === 0) k.stand('vina', x - s * 0.1, FLOOR, z + 1.5, 1, 1, 1, { yaw: 0.4 + c });
    if (c % 3 === 1) k.stand('mridanga', x - s * 0.4, FLOOR, z + 1.4, 1, 1, 1, { yaw: c });
    c++;
  }
  chandelier(32.5, -14); chandelier(32.5, 2.5);
  stand(43, -23.6); stand(43, 11.6);
  at.women = spot(32.5, -8);

  // The music hall.
  room(-H, -H, -26.45, -26.45, 'music');
  rug(-35.5, -35.5, 12, 12, 'red');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.2832 + 0.4, x = -35.5 + Math.cos(a) * 4.4, z = -35.5 + Math.sin(a) * 4.4;
    k.stand(i % 2 ? 'mridanga' : 'vina', x, FLOOR + 0.03, z, 1.15, 1.15, 1.15, { yaw: -a + 1.2 });
    if (i % 2 === 0) k.part('rugbed', -35.5 + Math.cos(a) * 6.9, FLOOR, -35.5 + Math.sin(a) * 6.9, 0.9, 1, 0.9, { yaw: -a - Math.PI / 2 });
  }
  chandelier(-35.5, -35.5);
  for (const [x, z] of [[-43, -43], [-28, -43], [-43, -28]]) stand(x, z);
  at.music = spot(-35.5, -31);

  // The treasury.
  room(26.45, -H, H, -26.45, 'treasury');
  for (const [x, z, y] of [[42.8, -42.5, -1.57], [42.8, -39.6, -1.57], [42.8, -36.6, -1.57], [42.8, -31, -1.57], [30.5, -43.2, 0], [33.4, -43.2, 0], [36.4, -43.2, 0], [39.3, -43.2, 0], [29.3, -28.2, Math.PI], [40, -28.2, Math.PI]]) k.stand('chest', x, FLOOR, z, 1.2, 1.2, 1.2, { yaw: y });
  for (let i = 0; i < 7; i++) k.stand('jar', 28 + (i % 4) * 1.15, FLOOR, -40.5 + (i > 3 ? 1.1 : 0), 0.8, 0.85, 0.8, { yaw: i * 2 });
  k.box('panel', PAL.none, 35.6, FLOOR + 0.5, -35.6, 4.4, 1, 4.4, { topTile: 'marble', bay: 2.2 });
  k.stand('crownpot', 35.6, FLOOR + 1, -35.6, 1.7, 2.6, 1.7);
  chandelier(35.5, -35.5);
  stand(28.2, -31.5);
  at.treasury = spot(35.5, -31);

  // The bath: a round pool under the lamps.
  room(-H, 14.45, -18.45, H, 'bath');
  columns([[-41, 18.5], [-22, 18.5], [-41, 41], [-22, 41]]);
  k.push(-31.5, 0, 29.5);
  for (let i = 0; i < 20; i++) k.arc(6.4, 1.1, (i / 20) * 6.28319, ((i + 1) / 20) * 6.28319, FLOOR, 0.62, { out: 'marble', inn: 'marble', top: 'marble' }, PAL.none, { solid: 'wall' });
  k.pop();
  at.bath = spot(-31.5, 29.5);
  chandelier(-31.5, 29.5);
  stand(-41.5, 29.5); stand(-31.5, 42.6); stand(-21.5, 24);

  // The women's garden room, with its carved screens.
  room(18.45, 14.45, H, H, 'screens');
  columns([[24, 20], [39, 20], [24, 39], [39, 39]]);
  k.unlit(true);
  for (const [x, z, w, d] of [[31.5, 24.2, 8, 0.22], [31.5, 35.2, 8, 0.22]]) k.box('jali', PAL.none, x, FLOOR + 1.6, z, w, 3.2, d, { topTile: 'gold', bay: 3.2 });
  k.unlit(false);
  rug(31.5, 29.7, 9, 8);
  k.part('couch', 29, FLOOR + 0.03, 29.7, 1.05, 1, 1.05, { yaw: Math.PI / 2 }); k.part('couch', 34, FLOOR + 0.03, 29.7, 1.05, 1, 1.05, { yaw: Math.PI / 2 });
  lies(29, 29.7, FLOOR + 0.53, Math.PI, { side: 1 });
  k.stand('feast', 31.5, FLOOR + 0.03, 29.7, 0.8, 0.9, 0.8, { yaw: Math.PI / 2 });
  chandelier(31.5, 29.7);
  stand(42.8, 42.6); stand(42.8, 17); stand(20.6, 42.6);

  // The king's chamber: the crystal bed on its dais, and beside it hers.
  room(-17.55, 14.45, 17.55, H, 'chamber');
  columns([[-13, 19.5], [13, 19.5], [-13, 40.5], [13, 40.5]]);
  k.box('steps', PAL.none, 0, FLOOR + 0.2, 34.6, 17.4, 0.4, 15.6, { topTile: 'marble', bay: 4.35 });
  rug(0, 22, 9, 8.4);
  k.part('royalbed', -2.4, FLOOR + 0.4, 35.3, 1.12, 1.12, 1.12, { yaw: Math.PI });
  k.part('couch', 4.9, FLOOR + 0.4, 34.6, 1.25, 1.2, 1.25, { yaw: -Math.PI / 2 });
  at.king = { at: spot(-2.4, 35.94, FLOOR + 0.4 + 1.12 * 1.07), yaw: 0, side: 0 };
  at.queen = { at: spot(4.9, 34.7, FLOOR + 0.4 + 0.50 * 1.2), yaw: 0, side: 1 };
  at.bed = spot(1.4, 31);
  at.doors = [spot(-16.5, -49, 0), spot(16.5, -49, 0)];
  at.watch = [[spot(-14, -30), spot(14, -30)], [spot(-9, -22), spot(-9, 2), spot(9, 2), spot(9, -22)]];
  at.foot = spot(1.6, 28.6, FLOOR + 0.4); // where he stands to look
  k.stand('feast', 9.8, FLOOR, 24, 0.9, 1, 0.9, { yaw: 0.5 });
  k.stand('jar', 11.6, FLOOR, 25.2, 0.9, 0.9, 0.9); k.stand('vina', -8.6, FLOOR, 24.4, 1.2, 1.2, 1.2, { yaw: 0.7 });
  k.stand('chest', -15.4, FLOOR, 27, 1.2, 1.2, 1.2, { yaw: Math.PI / 2 });
  for (const s of [-1, 1]) { stand(s * 7.6, 31, 0.72, 15); stand(s * 16, 42.4); }
  chandelier(0, 23, 1);
  at.floorY = spot(0, 0).y;
  at.sleepers = sleepers;
  at.rooms = rooms;
  return at;
}
