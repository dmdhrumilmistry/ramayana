// Trees and rocks, instanced. The models come from Blender
// (scripts/blender/world/nature.py), each tree in a near version with real
// branches and leaf sprays and a light far one. Every tree registers its
// trunk, the crown one can stand on, and a grip anchor in its top so Hanumān
// can swing from tree to tree, as he did through the Aśoka grove "shaking
// down flowers".

import * as THREE from 'three';
import { assets } from './assets.js';
import { solidOf } from './solid.js';
import { card } from '../render/canopy.js';
import { FAR } from '../render/farshade.js';

// Wood, by where it lies on the leaf sheet: bark and palm bark, silver bark.
const wood = (u, v) => (u > 0.5 && v > 0.5 && v < 0.75) || (u > 0.25 && u < 0.5 && v > 0.75);

// h: trunk height; r: its radius; bend: how far it leans along x (the
// models' own numbers); perch: whether the crown can be stood on.
export const TREE_TYPES = {
  ashoka: { h: 7.6, r: 0.42, bend: 0.4 },
  banyan: { h: 9.6, r: 0.85, bend: 0.6 },
  palm: { h: 14, r: 0.32, bend: 1.4, perch: { r: 1.1, y: 13.9, h: 0.7 } },
  silver: { h: 6.6, r: 0.3, bend: 0.5 },
  golden: { h: 5.4, r: 0.27, bend: 0.3 },
  simshapa: { h: 17.5, r: 1.5, bend: 1.2 },
  pine: { h: 14.6, r: 0.34, bend: 0, perch: { r: 1.2, y: 12.2, h: 1.6 } },
};

/** The standing shape of a crown, measured from the far hull. */
function measure(type) {
  const T = TREE_TYPES[type];
  if (T.top) return T;
  const p = assets.nature.get(type + '_far').attributes.position;
  let top = 0;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  T.top = top;
  if (!T.perch) {
    const y = top * 0.70;
    let r = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > y) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
    T.perch = { r: r * 0.92, y, h: (top - y) * 0.94 };
  }
  T.top = Math.max(top, T.perch.y + T.perch.h);
  return T;
}

/** How thick the stem is at sixteen heights, by the middle of its bark. */
function girth(g, T) {
  const p = g.attributes.position, uv = g.attributes.uv, bins = Array.from({ length: 16 }, () => []);
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) / T.h;
    if (k < 0 || k >= 1 || !wood(uv.getX(i), uv.getY(i))) continue;
    const d = Math.hypot(p.getX(i) - Math.sin(k * 2.2) * T.bend, p.getZ(i));
    if (d < T.r * 2) bins[Math.floor(k * 16)].push(d);
  }
  let last = T.r;
  return bins.map((b) => { if (b.length > 3) last = Math.min(last, b.sort((x, y) => x - y)[b.length >> 1]); return last; });
}

const bucket = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };

/**
 * Plant trees. `list` is [{ type, x, y, z, s, yaw }]. Registers colliders and
 * anchors; returns a Group of InstancedMeshes with `update(camPos)` to call
 * each frame.
 *
 * Thousands of trees cover the world, so they come in two versions. Near
 * cells (HI_CELL metres square) hold full-detail trees that cast shadows;
 * far cells (LO_CELL) hold low-poly ones without. When a near cell comes
 * within treeRange.near of the camera its trees appear and their far copies are
 * collapsed to nothing, tree by tree, so nothing is drawn twice.
 */
const HI_CELL = 110, LO_CELL = 800;
// How far off the near trees appear; the graphics tier sets it.
export const treeRange = { near: 190 };

export function plantTrees(list, mats, collider, anchors) {
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tint = new THREE.Color();
  const partsOf = (type) => {
    const metal = type === 'silver' || type === 'golden';
    return { hi: [{ geo: assets.nature.get(type), mat: metal ? mats.gilded : mats.nature }], lo: [{ geo: card(mats.portraits, type), mat: metal ? mats.cardGilded : mats.card, hull: assets.nature.get(type + '_far'), dark: metal ? mats.gilded : mats.far }] };
  };

  // Sort trees into cells.
  const hiCells = new Map(), loCells = new Map();
  list.forEach((t, i) => {
    t.i = i;
    bucket(hiCells, `${Math.floor(t.x / HI_CELL)},${Math.floor(t.z / HI_CELL)}`, () => []).push(t);
    bucket(loCells, `${t.type}|${Math.floor(t.x / LO_CELL)},${Math.floor(t.z / LO_CELL)}`, () => []).push(t);
  });
  const matrixOf = (t) => {
    q.setFromAxisAngle(p.set(0, 1, 0), t.yaw ?? 0);
    return m.compose(p.set(t.x, t.y, t.z), q, s.setScalar(t.s));
  };
  const fill = (im, items, shadow) => {
    im.castShadow = shadow;
    im.receiveShadow = true;
    items.forEach((t, k) => {
      im.setMatrixAt(k, matrixOf(t));
      const v = 0.85 + ((t.i * 0.618) % 1) * 0.3;
      im.setColorAt(k, tint.setRGB(v, v, v));
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  // Far versions: where each tree sits in them, to collapse and restore it.
  const loSlot = new Map(); // tree index -> [{ im, k }]
  for (const [key, items] of loCells) {
    const type = key.split('|')[0];
    for (const part of partsOf(type).lo) {
      const im = new THREE.InstancedMesh(part.geo, part.mat, items.length);
      fill(im, items, false);
      items.forEach((t, k) => bucket(loSlot, t.i, () => []).push({ im, k }));
      // Its shadow on the wide land is cast by a copy that is never seen.
      const dark = new THREE.InstancedMesh(part.hull, part.dark, items.length);
      dark.instanceMatrix = new THREE.InstancedBufferAttribute(im.instanceMatrix.array.slice(), 16);
      dark.castShadow = true;
      dark.layers.set(FAR);
      dark.boundingSphere = im.boundingSphere.clone();
      group.add(dark);
    }
  }
  // Near versions, hidden until the camera comes close.
  const cells = [];
  for (const items of hiCells.values()) {
    const byType = new Map();
    for (const t of items) bucket(byType, t.type, () => []).push(t);
    const meshes = [];
    for (const [type, its] of byType) {
      for (const part of partsOf(type).hi) {
        const im = new THREE.InstancedMesh(part.geo, part.mat, its.length);
        fill(im, its, true);
        im.visible = false;
        meshes.push(im);
      }
    }
    const sphere = new THREE.Sphere();
    sphere.setFromPoints(items.map((t) => new THREE.Vector3(t.x, t.y + measure(t.type).top * t.s * 0.5, t.z)));
    sphere.radius += 12;
    cells.push({ items, meshes, sphere, near: false });
  }

  const setNear = (cell, near) => {
    cell.near = near;
    for (const im of cell.meshes) im.visible = near;
    const touched = new Set();
    for (const t of cell.items) {
      for (const { im, k } of loSlot.get(t.i)) {
        im.setMatrixAt(k, near ? zero : matrixOf(t));
        touched.add(im);
      }
    }
    for (const im of touched) im.instanceMatrix.needsUpdate = true;
  };
  const last = new THREE.Vector3(1e9, 0, 0);
  group.update = (cam) => {
    if (last.distanceToSquared(cam) < 16) return;
    last.copy(cam);
    for (const c of cells) {
      const d = c.sphere.distanceToPoint(cam);
      // Shadows only reach a little way round him.
      for (const im of c.meshes) im.castShadow = d < treeRange.near * 0.4;
      const near = d < treeRange.near * (c.near ? 1.08 : 1);
      if (near !== c.near) setNear(c, near);
    }
  };

  for (const t of list) {
    const T = measure(t.type), c = Math.cos(t.yaw ?? 0), sn = Math.sin(t.yaw ?? 0);
    // Trunk, roots and boughs as they are drawn.
    const at = (k) => Math.sin(k * 2.2) * T.bend * t.s;
    // What a climber needs: where the stem runs, how thick, and how high.
    if (!T.girth) T.girth = girth(assets.nature.get(t.type), T);
    const tree = { girth: T.girth, s: t.s, at: (k, out) => { const d = at(k); out.x = t.x + d * c; out.z = t.z - d * sn; return out; }, y: t.y, h: T.h * t.s, r: T.r * t.s, top: t.y + (T.perch.y + T.perch.h) * t.s };
    const stem = (x, y, z) => y < T.h && Math.hypot(x - Math.sin((y / T.h) * 2.2) * T.bend, z) < T.r * (y < T.h * 0.2 ? 4 : 1.7);
    for (const trunk of [true, false]) {
      const S = solidOf(t.type + trunk, assets.nature.get(t.type), (u, v, x, y, z) => wood(u, v) && stem(x, y, z) === trunk);
      if (S.lists.some(Boolean)) collider.addMesh(S, t.x, t.y, t.z, t.s, t.s, t.s, t.yaw ?? 0, trunk ? 'trunk' : 'bough').tree = tree;
    }
    // The crown is soft from the side and from below, but it holds him up.
    const dx = at(1);
    collider.addDome(t.x + dx * c * 0.4, t.y + T.perch.y * t.s, t.z - dx * sn * 0.4, T.perch.r * t.s, T.perch.h * t.s, 'canopy');
    anchors.push({ x: t.x + dx * c, y: t.y + T.top * t.s, z: t.z - dx * sn, kind: 'tree' });
  }
  return group;
}

/** Boulders on mountainsides: three carved rocks, turned and stretched. */
export function scatterRocks(list, mat, collider) {
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  // By square of land, so that what is behind or beyond is not drawn.
  const cells = new Map();
  list.forEach((r, i) => bucket(cells, `${i % 3},${Math.floor(r.x / 420)},${Math.floor(r.z / 420)}`, () => []).push(r));
  for (const [key, its] of cells) {
    const k = +key[0], g = assets.nature.get('rock' + k);
    const im = new THREE.InstancedMesh(g, mat, its.length);
    its.forEach((r, i) => {
      q.setFromAxisAngle(p.set(0, 1, 0), r.yaw);
      m.compose(p.set(r.x, r.y, r.z), q, s.set(r.s, r.s * 0.75, r.s * 1.1));
      im.setMatrixAt(i, m);
      collider.addMesh(solidOf('rock' + k, g), r.x, r.y, r.z, r.s, r.s * 0.75, r.s * 1.1, r.yaw, 'rock');
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.layers.enable(FAR);
    im.computeBoundingSphere();
    group.add(im);
  }
  group.update = (cam) => { for (const im of group.children) im.visible = im.boundingSphere.distanceToPoint(cam) < 1500; };
  return group;
}
