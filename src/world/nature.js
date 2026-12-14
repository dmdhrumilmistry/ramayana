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

function crown(clusters, color, seed) {
  const parts = clusters.map(([x, y, z, r], i) => {
    const g = lumpy(r, 2, seed + i * 3.1);
    g.translate(x, y, z);
    return colorize(g, color);
  });
  return mergeGeometries(parts);
}

function trunk(h, r0, r1, bend, color) {
  const pts = [];
  const g = new THREE.CylinderGeometry(r1, r0, h, 7, 6);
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
    trunk: () => trunk(7, 0.55, 0.35, 0.4, BARK),
    crown: () => crown([[0, 9, 0, 3.6], [2.2, 8, 1, 2.6], [-2, 8.4, -0.6, 2.8], [0.4, 10.6, -1.6, 2.4], [-0.8, 7.4, 2, 2.4]], new THREE.Color('#2f6a2a'), 1),
    blossom: () => crown([[1.5, 10, 1.4, 1.4], [-1.8, 9.6, 0.6, 1.3], [0.4, 11.6, -1, 1.2], [2.4, 8.6, -1.2, 1.1], [-0.6, 8, 2.6, 1]], new THREE.Color('#ff3a24'), 2),
    top: 12, r: 0.6, crownR: 4.5,
  },
  banyan: {
    trunk: () => trunk(9, 1.1, 0.7, 0.6, BARK),
    crown: () => crown([[0, 12, 0, 5], [4, 10.5, 1, 3.8], [-3.6, 11, -1.4, 4], [1, 14, -2, 3.4], [-1, 10, 3.6, 3.6], [2.4, 11, -3.4, 3.2]], new THREE.Color('#2a5a24'), 3),
    top: 16, r: 1.1, crownR: 6.5,
  },
  palm: {
    trunk: () => trunk(14, 0.42, 0.28, 1.4, PALM_BARK),
    crown: () => { const g = palmFronds(new THREE.Color('#4a7a26')); g.translate(1.3, 14, 0); return g; },
    top: 14.5, r: 0.45, crownR: 3,
  },
  silver: {
    trunk: () => trunk(6, 0.4, 0.25, 0.5, SILVER_BARK),
    crown: () => crown([[0, 7.6, 0, 2.8], [1.8, 6.8, 0.6, 2], [-1.6, 7, -0.4, 2.2], [0.3, 9, -1, 1.8]], new THREE.Color('#dfe4f0'), 4),
    blossom: () => crown([[1, 8.6, 1, 1], [-1.4, 8.2, 0.4, 0.9], [0.3, 9.8, -0.8, 0.8], [1.8, 7.2, -1, 0.8]], new THREE.Color('#ffc040'), 5),
    top: 10, r: 0.4, crownR: 3.4, gold: true,
  },
  golden: {
    trunk: () => trunk(5, 0.35, 0.22, 0.3, new THREE.Color('#a07a3a')),
    crown: () => crown([[0, 6, 0, 2.4], [1.4, 5.4, 0.6, 1.8], [-1.3, 5.6, -0.4, 1.8]], new THREE.Color('#ffcc55'), 6),
    top: 8, r: 0.35, crownR: 2.6, gold: true,
  },
  simshapa: {
    trunk: () => trunk(16, 2.2, 1.3, 1.2, new THREE.Color('#4a3020')),
    crown: () => crown([[0, 22, 0, 9], [7, 19, 2, 6.5], [-6.5, 20, -2, 7], [2, 26, -3, 6], [-2, 18, 7, 6], [4, 20, -7, 6], [-5, 24, 4, 5]], new THREE.Color('#2c6030'), 7),
    top: 30, r: 2.2, crownR: 11,
  },
  pine: {
    trunk: () => trunk(10, 0.5, 0.3, 0.2, BARK),
    crown: () => crown([[0, 8, 0, 3], [0, 11, 0, 2.4], [0, 13.6, 0, 1.6]], new THREE.Color('#2a4a2a'), 8),
    top: 15, r: 0.5, crownR: 3,
  },
};

/**
 * Plant trees. `list` is [{ type, x, y, z, s, yaw }]. Registers colliders and
 * anchors; returns a Group of InstancedMeshes.
 */
export function plantTrees(list, mats, collider, anchors) {
  const group = new THREE.Group();
  const byType = new Map();
  for (const t of list) {
    if (!byType.has(t.type)) byType.set(t.type, []);
    byType.get(t.type).push(t);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const tint = new THREE.Color();
  for (const [type, items] of byType) {
    const T = TREE_TYPES[type];
    const parts = [
      { geo: T.trunk(), mat: mats.bark },
      { geo: T.crown(), mat: T.gold ? mats.goldLeaf : mats.leaf },
    ];
    if (T.blossom) parts.push({ geo: T.blossom(), mat: T.gold && type === 'silver' ? mats.goldLeaf : mats.leaf });
    for (const part of parts) {
      const im = new THREE.InstancedMesh(part.geo, part.mat, items.length);
      im.castShadow = true;
      im.receiveShadow = true;
      items.forEach((t, i) => {
        q.setFromAxisAngle(p.set(0, 1, 0), t.yaw ?? 0);
        m.compose(p.set(t.x, t.y, t.z), q, s.setScalar(t.s));
        im.setMatrixAt(i, m);
        const v = 0.85 + ((i * 0.618) % 1) * 0.3;
        im.setColorAt(i, tint.setRGB(v, v, v));
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    }
    for (const t of items) {
      const th = T.top * t.s;
      collider.add(t.x, t.y + th * 0.3, t.z, T.r * t.s, th * 0.3, T.r * t.s, 0, 'trunk');
      // The crown is soft: a thin box just inside it so you can perch on it.
      collider.add(t.x, t.y + th * 0.78, t.z, T.crownR * t.s * 0.55, th * 0.08, T.crownR * t.s * 0.55, 0, 'canopy');
      anchors.push({ x: t.x, y: t.y + th, z: t.z, kind: 'tree' });
    }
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
