// Trees and rocks, instanced. Every tree registers a trunk collider and a
// grip anchor in its crown so Hanumān can swing from tree to tree, as he
// did through the Aśoka grove "shaking down flowers".

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeNoise2 } from '../core/math.js';

const nz = makeNoise2(77);

function lumpy(radius, detail, seed, squash = 0.8) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = nz(v.x * 0.7 + seed, v.z * 0.7 + v.y * 0.5) * 0.28 + nz(v.x * 2 + seed, v.y * 2) * 0.1;
    v.multiplyScalar(1 + n);
    v.y *= squash;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function colorize(g, c) {
  const n = g.attributes.position.count;
  const C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // Lighter toward the top: sun-kissed leaf tips.
    const y = g.attributes.position.getY(i);
    const k = 0.8 + Math.min(0.4, Math.max(0, y * 0.05));
    C[i * 3] = c.r * k; C[i * 3 + 1] = c.g * k; C[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

function crown(clusters, color, seed, detail = 2) {
  const parts = clusters.map(([x, y, z, r], i) => {
    const g = lumpy(r, detail, seed + i * 3.1);
    g.translate(x, y, z);
    return colorize(g, color);
  });
  return mergeGeometries(parts);
}

function trunk(h, r0, r1, bend, color, lo = false) {
  const g = new THREE.CylinderGeometry(r1, r0, h, lo ? 5 : 7, lo ? 2 : 6, lo);
  g.translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / h;
    p.setX(i, p.getX(i) + Math.sin(y * 2.2) * bend);
  }
  g.computeVertexNormals();
  return colorize(g, color);
}

function palmFronds(color) {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const g = new THREE.PlaneGeometry(1.6, 7, 1, 6);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k) + 3.5;
      const x = p.getX(k) * (1 - y / 8);
      p.setXYZ(k, x, -y * y * 0.06, y);
    }
    g.rotateY(a);
    g.computeVertexNormals();
    parts.push(colorize(g, color));
  }
  return mergeGeometries(parts);
}

const BARK = new THREE.Color('#5a3d2b');
const PALM_BARK = new THREE.Color('#8a6a4a');
const SILVER_BARK = new THREE.Color('#c8ccd8');

export const TREE_TYPES = {
  ashoka: {
    trunk: (lo) => trunk(7, 0.55, 0.35, 0.4, BARK, lo),
    crown: (lo) => crown([[0, 9, 0, 3.6], [2.2, 8, 1, 2.6], [-2, 8.4, -0.6, 2.8], [0.4, 10.6, -1.6, 2.4], [-0.8, 7.4, 2, 2.4]], new THREE.Color('#2f6a2a'), 1, lo ? 0 : 2),
    blossom: (lo) => crown([[1.5, 10, 1.4, 1.4], [-1.8, 9.6, 0.6, 1.3], [0.4, 11.6, -1, 1.2], [2.4, 8.6, -1.2, 1.1], [-0.6, 8, 2.6, 1]], new THREE.Color('#ff3a24'), 2, lo ? 0 : 2),
    top: 12, r: 0.6, crownR: 4.5,
  },
  banyan: {
    trunk: (lo) => trunk(9, 1.1, 0.7, 0.6, BARK, lo),
    crown: (lo) => crown([[0, 12, 0, 5], [4, 10.5, 1, 3.8], [-3.6, 11, -1.4, 4], [1, 14, -2, 3.4], [-1, 10, 3.6, 3.6], [2.4, 11, -3.4, 3.2]], new THREE.Color('#2a5a24'), 3, lo ? 0 : 2),
    top: 16, r: 1.1, crownR: 6.5,
  },
  palm: {
    trunk: (lo) => trunk(14, 0.42, 0.28, 1.4, PALM_BARK, lo),
    crown: () => { const g = palmFronds(new THREE.Color('#4a7a26')); g.translate(1.3, 14, 0); return g; },
    top: 14.5, r: 0.45, crownR: 3,
  },
  silver: {
    trunk: (lo) => trunk(6, 0.4, 0.25, 0.5, SILVER_BARK, lo),
    crown: (lo) => crown([[0, 7.6, 0, 2.8], [1.8, 6.8, 0.6, 2], [-1.6, 7, -0.4, 2.2], [0.3, 9, -1, 1.8]], new THREE.Color('#dfe4f0'), 4, lo ? 0 : 2),
    blossom: (lo) => crown([[1, 8.6, 1, 1], [-1.4, 8.2, 0.4, 0.9], [0.3, 9.8, -0.8, 0.8], [1.8, 7.2, -1, 0.8]], new THREE.Color('#ffc040'), 5, lo ? 0 : 2),
    top: 10, r: 0.4, crownR: 3.4, gold: true,
  },
  golden: {
    trunk: (lo) => trunk(5, 0.35, 0.22, 0.3, new THREE.Color('#a07a3a'), lo),
    crown: (lo) => crown([[0, 6, 0, 2.4], [1.4, 5.4, 0.6, 1.8], [-1.3, 5.6, -0.4, 1.8]], new THREE.Color('#ffcc55'), 6, lo ? 0 : 2),
    top: 8, r: 0.35, crownR: 2.6, gold: true,
  },
  simshapa: {
    trunk: (lo) => trunk(16, 2.2, 1.3, 1.2, new THREE.Color('#4a3020'), lo),
    crown: (lo) => crown([[0, 22, 0, 9], [7, 19, 2, 6.5], [-6.5, 20, -2, 7], [2, 26, -3, 6], [-2, 18, 7, 6], [4, 20, -7, 6], [-5, 24, 4, 5]], new THREE.Color('#2c6030'), 7, lo ? 0 : 2),
    top: 30, r: 2.2, crownR: 11,
  },
  pine: {
    trunk: (lo) => trunk(10, 0.5, 0.3, 0.2, BARK, lo),
    crown: (lo) => crown([[0, 8, 0, 3], [0, 11, 0, 2.4], [0, 13.6, 0, 1.6]], new THREE.Color('#2a4a2a'), 8, lo ? 0 : 2),
    top: 15, r: 0.5, crownR: 3,
  },
};

/**
 * Plant trees. `list` is [{ type, x, y, z, s, yaw }]. Registers colliders and
 * anchors; returns a Group of InstancedMeshes with `update(camPos)` to call
 * each frame.
 *
 * Thousands of trees cover the world, so they come in two versions. Near
 * cells (HI_CELL metres square) hold full-detail trees that cast shadows;
 * far cells (LO_CELL) hold low-poly ones without. When a near cell comes
 * within HI_DIST of the camera its trees appear and their far copies are
 * collapsed to nothing, tree by tree, so nothing is drawn twice.
 */
const HI_CELL = 220, LO_CELL = 2400, HI_DIST = 260;

export function plantTrees(list, mats, collider, anchors) {
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tint = new THREE.Color();
  const geos = new Map(); // type -> { hi: [{geo, mat}], lo: [...] }
  const partsOf = (type) => {
    if (!geos.has(type)) {
      const T = TREE_TYPES[type];
      const make = (lo) => {
        const parts = [
          { geo: T.trunk(lo), mat: mats.bark },
          { geo: T.crown(lo), mat: T.gold ? mats.goldLeaf : mats.leaf },
        ];
        if (T.blossom) parts.push({ geo: T.blossom(lo), mat: T.gold && type === 'silver' ? mats.goldLeaf : mats.leaf });
        return parts;
      };
      geos.set(type, { hi: make(false), lo: make(true) });
    }
    return geos.get(type);
  };
  const bucket = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };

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
    sphere.setFromPoints(items.map((t) => new THREE.Vector3(t.x, t.y + TREE_TYPES[t.type].top * t.s * 0.5, t.z)));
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
      const near = c.sphere.distanceToPoint(cam) < HI_DIST;
      if (near !== c.near) setNear(c, near);
    }
  };

  for (const t of list) {
    const T = TREE_TYPES[t.type];
    const th = T.top * t.s;
    collider.add(t.x, t.y + th * 0.3, t.z, T.r * t.s, th * 0.3, T.r * t.s, 0, 'trunk');
    // The crown is soft: a thin box just inside it so you can perch on it.
    collider.add(t.x, t.y + th * 0.78, t.z, T.crownR * t.s * 0.55, th * 0.08, T.crownR * t.s * 0.55, 0, 'canopy');
    anchors.push({ x: t.x, y: t.y + th, z: t.z, kind: 'tree' });
  }
  return group;
}

/** Boulders on mountainsides. */
export function scatterRocks(list, mat, collider) {
  const g = colorize(lumpy(1, 1, 9, 0.7), new THREE.Color('#8a7a6e'));
  const im = new THREE.InstancedMesh(g, mat, list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  list.forEach((r, i) => {
    q.setFromAxisAngle(p.set(0, 1, 0), r.yaw);
    m.compose(p.set(r.x, r.y, r.z), q, s.set(r.s, r.s * 0.7, r.s * 1.1));
    im.setMatrixAt(i, m);
    collider.add(r.x, r.y, r.z, r.s * 0.75, r.s * 0.5, r.s * 0.8, r.yaw, 'rock');
  });
  im.castShadow = true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  return im;
}
