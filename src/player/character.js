// Characters are built in Blender (scripts/blender) on MakeHuman's base body
// (CC0): hair, costumes and jewellery modelled over it and
// skinned to its skeleton, with motion-captured clips
// (CMU). The game adds what moves on its own: Hanumān's mace and his living
// tail that becomes the swing line, Rāvaṇa's sword, the guards' spears.
//
// Bone names follow Mixamo (optionally prefixed "mixamorig:"), so any
// Mixamo-compatible humanoid GLB with the same clips works.

import * as THREE from 'three';
import { Pain, sleepPose, handTo } from './pain.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { paint, WOUNDS } from '../render/paint.js';
import { Reel, sweep, course } from '../game/combat.js';
import { fend } from './shape.js';
import { assets } from '../world/assets.js';
import { clamp, damp, smoothstep, lerp } from '../core/math.js';
import { lendFigure } from '../render/lean.js';
import { get } from '../core/net.js';
import { Acting } from './acting.js';
import { Soft } from './soft.js';
import { Body, gait, shift, turnWorld } from './body.js';
import { Ragdoll, restPose } from './ragdoll.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
let last = Promise.resolve();
/** Files come side by side, but are unpacked one by one: together they would need all the memory there is. */
async function fetchModel(url) {
  const file = await get(url), turn = last.then(() => unpack(file, url.slice(0, url.lastIndexOf('/') + 1)));
  last = turn.catch(() => {});
  return turn;
}
async function unpack(file, from) {
  const g = await loader.parseAsync(file, from);
  await lendFigure(g);
  return g;
}

/** `once`: whoever asks takes it over, and it is not kept for another. */
export function loadGLB(url, once = false) {
  if (!cache.has(url)) {
    cache.set(url, fetchModel(url).then((g) => {
      // The bones of cloth and hair are the game's to move, not the clips'.
      for (const c of g.animations) c.tracks = c.tracks.filter((t) => !t.name.startsWith('soft'));
      g.parser = null; // and with it the file
      if (once) cache.delete(url);
      return g;
    }).catch((e) => { cache.delete(url); throw e; })); // asked again, it is fetched again
  }
  return cache.get(url);
}

export function boneName(n) {
  return n.replace(/^mixamorig[:_]?/i, '').replace(/^.*:/, '');
}

/** Map of normalized bone name to bone. */
export function boneMap(root) {
  const m = {};
  root.traverse((o) => { if (o.isBone) m[boneName(o.name)] = o; });
  return m;
}

/** Find a clip whose name contains any of the keys. */
export function findClip(clips, keys) {
  const base = (c) => c.name.toLowerCase().replace(/^.*[|:]/, '');
  for (const k of keys) {
    const c = clips.find((c) => base(c) === k);
    if (c) return c;
  }
  for (const k of keys) {
    const c = clips.find((c) => c.name.toLowerCase().includes(k));
    if (c) return c;
  }
  return null;
}

// --------------------------------------------------------------------------
// Aim a bone so the direction to its child points along a world direction.
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _v0 = new THREE.Vector3(), _v1 = new THREE.Vector3();
const _t = new THREE.Vector3(), _nrm = new THREE.Vector3(), _bin = new THREE.Vector3();
export function aimBone(bone, child, dirWorld, weight) {
  if (!bone || !child || weight <= 0) return;
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_q0);
  _v0.copy(child.position).normalize().applyQuaternion(_q0);
  _q1.setFromUnitVectors(_v0, _v1.copy(dirWorld).normalize());
  _q1.multiply(_q0); // desired world rotation
  bone.parent.getWorldQuaternion(_q2).invert();
  _q2.multiply(_q1);
  bone.quaternion.slerp(_q2, weight);
  bone.updateMatrixWorld(true);
}

// --------------------------------------------------------------------------
// Ornaments, built once and parented to bones.

// Ornament materials and geometry are shared by every character.
let GOLD_MAT = null;
function goldMat() {
  return (GOLD_MAT ??= paint(new THREE.MeshStandardMaterial({ color: 0xffc35a, metalness: 0.9, roughness: 0.28, emissive: 0x3a1800, emissiveIntensity: 0.3 }), { figure: true, ink: 0.4 }));
}

const shared = new Map();
const once = (key, make) => { if (!shared.has(key)) shared.set(key, make()); return shared.get(key); };


/** A weapon or lamp modelled in Blender, wearing the city's sheet. */
function prop(name) {
  const m = new THREE.Mesh(assets.parts.get(name), assets.mats.sheet);
  return m;
}

/** A bow with a string that can be drawn, and an arrow to lay on it. */
function bow() {
  const o = new THREE.Group(), wood = prop('bow'), T = [new THREE.Vector3(0, 0.845, -0.135), new THREE.Vector3(0, -0.845, -0.135)];
  const geo = new THREE.CylinderGeometry(0.0032, 0.0032, 1, 5).translate(0, 0.5, 0), mat = new THREE.MeshStandardMaterial({ color: '#efe4c8', roughness: 0.7 });
  const S = T.map(() => new THREE.Mesh(geo, mat)), arrow = prop('arrow');
  arrow.visible = false;
  o.add(wood, ...S, arrow);
  /** Bring the string to p (in the bow's own measure); null: let it go straight. */
  o.draw = (p, laid) => {
    const q = p ?? new THREE.Vector3(0, 0, -0.135);
    S.forEach((m, i) => { m.position.copy(T[i]); const d = q.clone().sub(T[i]), l = d.length(); m.scale.y = l; m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)); });
    arrow.visible = !!laid;
    if (laid) { const d = new THREE.Vector3(0.012, 0.03, 0.02).sub(q).normalize(); arrow.position.copy(q).addScaledVector(d, 0.47); arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); }
  };
  o.draw(null, false);
  return o;
}

/** Height of the character in its bind pose, from the head bone. */
function bindHeight(bones) {
  const head = bones.HeadTop_End || bones.Head;
  if (!head) return 1.75;
  const v = new THREE.Vector3();
  head.getWorldPosition(v);
  return Math.max(1, v.y + (bones.HeadTop_End ? 0 : 0.12));
}

// --------------------------------------------------------------------------
// The figures are finished in Blender: skin, cloth, gold, hair and eyes each
// have a material there. Here they only get the scene's light and fog, and
// what glTF cannot say (hair lit as a mass, wet eyes).

const FINISH = {
  Skin: { skin: true },
  Eyes: { eyes: true }, // shaded by the lids
  Hair: { hair: true },
  Cloth: { weave: true },
  Gold: { jewels: true },
};
const PAINTED = new WeakMap(); // source material -> painted clone

function finish(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    const m = o.material;
    if (!PAINTED.has(m)) {
      const nm = m.clone();
      if (m.name === 'Hair') { nm.roughness = 0.85; nm.alphaTest = 0.4; nm.transparent = false; nm.side = THREE.DoubleSide; nm.depthWrite = true; nm.alphaToCoverage = true; }
      if (m.name === 'Eyes') { nm.roughness = 0.08; nm.envMapIntensity = 2.2; }
      if (m.name === 'Gold') nm.envMapIntensity = 2.4;
      for (const t of [nm.map, nm.normalMap]) if (t) t.anisotropy = 4;
      PAINTED.set(m, paint(nm, { figure: true, ...FINISH[m.name] }));
    }
    o.material = PAINTED.get(m);
  });
}

const DYED = new Map(); // material or geometry, and colour -> the dyed copy

/** Cloth is woven pale for the people of the land; each has their own dye. */
function dyeCloth(m, color) {
  const key = m.uuid + color;
  if (!DYED.has(key)) {
    const nm = m.clone();
    nm.color.set(color);
    DYED.set(key, paint(nm, { figure: true, ...FINISH[m.name] }));
  }
  return DYED.get(key);
}

/** The same for the one plain mesh of the distance: its pale corners only. */
function dyeFar(geo, color) {
  const key = geo.uuid + color;
  if (!DYED.has(key)) {
    const g = geo.clone(), a = g.attributes.color, c = new THREE.Color(color), out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) {
      const v = [a.getX(i), a.getY(i), a.getZ(i)], hi = Math.max(...v), pale = smoothstep(0.62, 0.72, Math.min(...v) / Math.max(hi, 1e-4)) * smoothstep(0.06, 0.14, hi);
      const k = [c.r, c.g, c.b];
      for (let j = 0; j < a.itemSize; j++) out[i * a.itemSize + j] = j < 3 ? v[j] * (1 + (k[j] - 1) * pale) : a.getComponent(i, j);
    }
    g.setAttribute('color', new THREE.BufferAttribute(out, a.itemSize));
    DYED.set(key, g);
  }
  return DYED.get(key);
}

// --------------------------------------------------------------------------
// The tail: a verlet chain rooted at the hips. Swinging, the far end is
// pinned to the anchor and the chain becomes the line.

let furTex = null;
/** Strands of fur seen end-on and combed: alpha is how tall each one stands. */
function furTexture() {
  if (furTex) return furTex;
  const n = 128, d = new Uint8Array(n * n * 4), h = new Float32Array(n * n);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 1500; k++) {
    const x = Math.floor(rnd() * n), y0 = Math.floor(rnd() * n), len = 5 + Math.floor(rnd() * 11), tall = 0.45 + 0.55 * rnd();
    for (let i = 0; i < len; i++) for (let w = 0; w < 2; w++) {
      const p = ((y0 + i) % n) * n + ((x + w) % n);
      h[p] = Math.max(h[p], tall * (1 - 0.5 * w) * Math.sin(((i + 1) / (len + 1)) * Math.PI) ** 0.4);
    }
  }
  for (let p = 0; p < n * n; p++) {
    const v = 150 + 105 * h[p];
    d.set([v, v, v, 255 * h[p]], p * 4);
  }
  furTex = new THREE.DataTexture(d, n, n);
  furTex.colorSpace = THREE.SRGBColorSpace;
  furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping;
  furTex.magFilter = THREE.LinearFilter;
  furTex.minFilter = THREE.LinearMipmapLinearFilter;
  furTex.generateMipmaps = true;
  furTex.needsUpdate = true;
  return furTex;
}

/** Fur for a living tail, in the wearer's own colour. */
export function furMaterial(color) {
  return paint(new THREE.MeshStandardMaterial({ color, map: furTexture(), vertexColors: true, alphaTest: 0.4, roughness: 0.85, emissive: 0x000000, envMapIntensity: 0.6 }), { figure: true });
}

export class Tail {
  constructor(material, segs = 26) {
    this.n = segs;
    this.p = Array.from({ length: segs }, () => new THREE.Vector3());
    this.o = Array.from({ length: segs }, () => new THREE.Vector3());
    this.rest = 0.075;
    this.curve = new THREE.CatmullRomCurve3(this.p.map((v) => v.clone()));
    // A core and a few shells of fur over it, each thinner than the last.
    this.radial = 11;
    this.layers = 6;
    const R = this.radial, L = this.layers, verts = segs * R * L;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    const uv = new Float32Array(verts * 2), col = new Float32Array(verts * 4);
    const idx = [];
    for (let l = 0; l < L; l++) for (let i = 0; i < segs; i++) for (let j = 0; j < R; j++) {
      const v = (l * segs + i) * R + j, q = l / (L - 1);
      uv[v * 2] = (j / (R - 1)) * 2; uv[v * 2 + 1] = (i / (segs - 1)) * 9;
      const s = 0.42 + 0.58 * q; // darker toward the skin
      col[v * 4] = col[v * 4 + 1] = col[v * 4 + 2] = s;
      col[v * 4 + 3] = l === 0 ? 4 : 1.15 - 0.75 * q;
      if (i < segs - 1 && j < R - 1) idx.push(v, v + 1, v + R, v + 1, v + R + 1, v + R);
    }
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.init = false;
    this.fire = 0;
  }

  update(dt, root, dirBack, scale, anchor, extend) {
    const n = this.n;
    const rest = this.rest * scale;
    // A teleport (or a respawn) starts the chain afresh.
    if (this.init && this.p[0].distanceTo(root) > 6 * Math.max(1, scale)) this.init = false;
    if (!this.init) {
      for (let i = 0; i < n; i++) { this.p[i].copy(root).addScaledVector(dirBack, i * rest); this.o[i].copy(this.p[i]); }
      this.init = true;
    }
    this.p[0].copy(root);
    this.o[0].copy(root);
    this.time = (this.time || 0) + dt;
    // The tail's own shape: out from the base of the spine, then a long arc
    // rising behind him, a little to his left, to curl above his shoulder,
    // as Hanumān's tail is drawn. Each link is drawn toward that shape (more
    // firmly near the root) and otherwise moves freely, so it streams behind
    // a run and swings after a stop, but never drags on the ground.
    const side = _v1.crossVectors(dirBack, _up).normalize(); // his left
    const back = _v2.copy(dirBack).multiplyScalar(0.9).addScaledVector(side, 0.42).normalize();
    const R = 0.6 * scale;
    const cx = root.x + back.x * 0.12 * scale, cy = root.y + 0.52 * scale, cz = root.z + back.z * 0.12 * scale;
    const damp = Math.pow(0.9, dt * 60);
    const g = -9.8 * dt * dt * 0.3;
    for (let i = 1; i < n; i++) {
      const p = this.p[i], o = this.o[i];
      const vx = (p.x - o.x) * damp, vy = (p.y - o.y) * damp, vz = (p.z - o.z) * damp;
      o.copy(p);
      p.x += vx; p.y += vy + g; p.z += vz;
      const t = i / (n - 1);
      const phi = -1.75 + 3.25 * t;
      const sway = 0.05 * scale * t * Math.sin(this.time * 1.7 + t * 3);
      const tx = cx + R * (Math.cos(phi) * back.x) + side.x * sway;
      const ty = cy + R * Math.sin(phi);
      const tz = cz + R * (Math.cos(phi) * back.z) + side.z * sway;
      const k = 1 - Math.pow(1 - (0.32 * (1 - t) + 0.07), dt * 60);
      p.x += (tx - p.x) * k; p.y += (ty - p.y) * k; p.z += (tz - p.z) * k;
    }
    if (anchor) {
      // Pin the tip to the anchor; distribute the chain along the line with a sag.
      const L = root.distanceTo(anchor);
      for (let i = 1; i < n; i++) {
        const t = i / (n - 1);
        const s = Math.pow(t, 0.8) * extend;
        const target = _v0.copy(root).lerp(anchor, s);
        target.y -= Math.sin(Math.PI * s) * L * 0.03;
        this.p[i].lerp(target, 0.5);
      }
    } else {
      for (let k = 0; k < 3; k++) {
        for (let i = 1; i < n; i++) {
          const a = this.p[i - 1], b = this.p[i];
          const d = _v0.subVectors(b, a);
          const l = d.length() || 1e-6;
          const diff = (l - rest) / l;
          if (i > 1) { a.addScaledVector(d, diff * 0.5); b.addScaledVector(d, -diff * 0.5); }
          else b.addScaledVector(d, -diff);
        }
      }
    }
    this.rebuild(scale);
  }

  rebuild(scale) {
    const pos = this.geo.attributes.position.array, nor = this.geo.attributes.normal.array;
    const R = this.radial, L = this.layers, ring = this.n * R;
    const t = _t, nrm = _nrm, bin = _bin;
    for (let i = 0; i < this.n; i++) {
      const a = this.p[Math.max(0, i - 1)], b = this.p[Math.min(this.n - 1, i + 1)];
      t.subVectors(b, a).normalize();
      // Carry the frame along the chain, so the fur never twists or flips.
      if (i === 0) nrm.crossVectors(t, Math.abs(t.y) > 0.9 ? _v1.set(1, 0, 0) : _up);
      else nrm.addScaledVector(t, -nrm.dot(t));
      nrm.normalize();
      bin.crossVectors(t, nrm);
      const u = i / (this.n - 1);
      // Thick at the root, slender along its length, with a full tuft.
      const tuft = smoothstep(0.78, 0.90, u) * (1 - smoothstep(0.93, 1, u) * 0.9);
      const r = scale * (0.036 * (1 - u * 0.62)) * (1 + this.fire * 0.8) * (i === this.n - 1 ? 0.2 : 1);
      const fur = scale * (0.020 + 0.050 * tuft), comb = fur * 0.9;
      for (let j = 0; j < R; j++) {
        const ang = (j / (R - 1)) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
        const nx = nrm.x * c + bin.x * s, ny = nrm.y * c + bin.y * s, nz = nrm.z * c + bin.z * s;
        for (let l = 0; l < L; l++) {
          const k = (l * ring + i * R + j) * 3, q = l / (L - 1), o = r + fur * q, w = comb * q * q;
          pos[k] = this.p[i].x + nx * o + t.x * w; pos[k + 1] = this.p[i].y + ny * o + t.y * w; pos[k + 2] = this.p[i].z + nz * o + t.z * w;
          nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
        }
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  get tip() { return this.p[this.n - 1]; }
}

// --------------------------------------------------------------------------

/**
 * The skin of the legs that lies deep under cloth (its baked shade is dark) is
 * never to be seen; drawn, it shows through the folds as black holes when the
 * calf swings back. Done once for each model.
 */
function bare(mesh) {
  const g = mesh.geometry;
  if (g.userData.bare || !g.index || !g.attributes.color) return;
  g.userData.bare = true;
  const leg = new Set(mesh.skeleton.bones.map((b, i) => (/(Left|Right)(Up)?Leg$/.test(b.name) ? i : -1)).filter((i) => i >= 0));
  const { skinIndex: J, skinWeight: W, color: C } = g.attributes, n = C.count, dark = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (leg.has(J.getComponent(i, k))) w += W.getComponent(i, k);
    dark[i] = w > 0.6 && C.getX(i) < 0.30 ? 1 : 0;
  }
  const I = g.index.array, out = [];
  for (let i = 0; i < I.length; i += 3) if (dark[I[i]] + dark[I[i + 1]] + dark[I[i + 2]] < 3) out.push(I[i], I[i + 1], I[i + 2]);
  if (out.length < I.length) g.setIndex(new THREE.BufferAttribute(I.constructor.from(out), 1));
  // What is left near the hem draws in, the more the deeper it lies.
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (leg.has(J.getComponent(i, k))) w += W.getComponent(i, k);
    const d = 0.032 * w * Math.min(1, Math.max(0, (0.85 - C.getX(i)) / 0.45));
    if (d > 0) P.setXYZ(i, P.getX(i) - N.getX(i) * d, P.getY(i) - N.getY(i) * d, P.getZ(i) - N.getZ(i) * d);
  }
  P.needsUpdate = true;
}

/**
 * A dressed, animated character.
 * kind: hanuman | sita | ravana | guard | rakshasi | angada | jambavan
 */
export class Character {
  constructor(gltf, kind, opts = {}) {
    this.kind = kind;
    this.root = new THREE.Group();
    const model = SkeletonUtils.clone(gltf.scene);
    this.model = model;
    // The clone gives every part its own copy of the skeleton; all parts of
    // one skin share the same joints, so bind them to one. One set of bone
    // matrices per character per frame instead of one per part.
    let skeleton = null;
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      if (!skeleton) { skeleton = o.skeleton; return; }
      const same = o.skeleton.bones.length === skeleton.bones.length && o.skeleton.bones.every((b, i) => b === skeleton.bones[i]);
      if (same) o.skeleton = skeleton;
    });
    this.skeleton = skeleton;
    model.traverse((o) => { if (o.isSkinnedMesh && o.name === 'Body') bare(o); });
    this.root.add(model);
    this.bones = boneMap(model);
    model.updateMatrixWorld(true);
    this.baseHeight = bindHeight(this.bones);
    let chains = null;
    model.traverse((o) => { if (o.userData.soft) chains = JSON.parse(o.userData.soft); });
    // Normalise to a target height so every export lines up.
    const target = opts.height ?? ({ hanuman: 1.95, ravana: 2.3, guard: 2.25, angada: 1.85, jambavan: 1.9, rama: 2.0, lakshmana: 1.96, sugriva: 1.94, vibhishana: 2.2, mandodari: 1.76, surasa: 1.76, sage: 1.78, child: 1.95, boy: 1.5, king: 1.82, citizen: 1.84, lady: 1.68, vanara: 1.7 }[kind] ?? 1.7);
    this.unit = target / this.baseHeight;
    this.soft = chains ? new Soft(chains, this.bones, model) : null; // measured before the figure is scaled
    model.scale.setScalar(this.unit);
    this.restPose = restPose(this);
    this.body = new Body(this);
    this.clipPose = Object.entries(this.bones).filter(([n]) => !n.startsWith('soft')).map(([, b]) => ({ b, q: b.quaternion.clone(), p: b.position.clone() }));
    finish(model);
    // Level of detail: the full figure near by, one plain mesh far off.
    this.near = [];
    this.far = null;
    this.faces = []; // meshes with face shapes
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; // bounds follow the bind pose, not the clip
      if (o.name === 'Far') { this.far = o; o.visible = false; } else this.near.push(o);
      if (o.morphTargetDictionary) this.faces.push(o);
    });
    this.act = new Acting(this);
    this.lodLevel = -1;
    this.mixer = new THREE.AnimationMixer(model);
    this.clips = gltf.animations || [];
    this.actions = {};
    const want = {
      idle: ['idle', 'stand', 'breath'],
      walk: ['walk'],
      run: ['run', 'jog'],
      jump: ['jump start', 'jump_start', 'jump'],
      air: ['jump (in air)', 'in air', 'jump_air', 'fall'],
      fall: ['fall', 'in air'],
      land: ['jump land', 'jump_land', 'land'],
      roll: ['forward roll', 'roll_forward', 'roll'],
      hang: ['ledge hang', 'ledge_hang', 'hang'],
      swim: ['swim_freestyle', 'swim_breaststroke', 'swim'],
      punch: ['punch', 'punch_combo', 'strike', 'attack'],
      crouch: ['crouch'],
      look: ['look around', 'look_around'],
      fight: ['fighting stance', 'fight_idle', 'fighting', 'sword_idle'],
      talk: ['talk with gestures', 'talk_gestures', 'talk'],
      sit: ['sit_idle', 'sit idle', 'sit'],
      cry: ['cry', 'crying', 'sad'],
      bow: ['bow'],
    };
    for (const [k, keys] of Object.entries(want)) {
      const c = findClip(this.clips, keys);
      if (c) {
        const a = this.mixer.clipAction(c);
        if (Object.values(this.actions).includes(a)) continue;
        a.play();
        a.setEffectiveWeight(0);
        this.actions[k] = a;
      }
    }
    this.gait = gait(this); // metres a second of its walk and run
    this.weights = {};
    this.ornaments = [];
    this.reel = new Reel();
    this.blow = null; // { B, u, pitch }: a blow on its way
    this.pain = new Pain(this);
    this.pose = { ward: 0, arms: 0, swing: 0, fly: 0, climb: 0, wallrun: 0, crouch: 0, fall: 0, swim: 0, strike: 0, sit: 0, carry: 0, tread: 0, hold: 0, draw: 0, kneel: 0, knees: 0, roar: 0 };
    if (kind === 'hanuman') this.dressHanuman();
    if (kind === 'angada') {
      // A vānara: the same living tail as Hanumān's, in a golden coat.
      this.tailMat = furMaterial(0xf0c890);
      this.tail = new Tail(this.tailMat, 20);
    }
    if (kind === 'sugriva') this.tail = new Tail((this.tailMat = furMaterial(0xe0a860)), 20);
    if (kind === 'rama' || kind === 'lakshmana' || kind === 'boy') this.dressPrince();
    if (kind === 'child') this.tail = new Tail((this.tailMat = furMaterial(0xdc9a62)), 18);
    if (kind === 'vanara') this.tail = new Tail((this.tailMat = furMaterial(0xc09058)), 20);
    if (kind === 'ravana') this.dressRavana();
    if (kind === 'guard' || kind === 'rakshasi') this.dressGuard(kind);
  }

  /** Give the clothes a colour. */
  dye(color) {
    for (const o of this.near) if (o.material.name === 'Cloth') o.material = dyeCloth((o.userData.undyed ??= o.material), color);
    if (this.far) this.far.geometry = dyeFar((this.far.userData.undyed ??= this.far.geometry), color);
  }

  attach(boneKey, mesh, pos = [0, 0, 0], rot = [0, 0, 0], worldScale = 1) {
    const b = this.bones[boneKey];
    if (!b) return null;
    // Bones live inside the scaled model (and maybe a scaled armature):
    // undo their world scale so ornaments are given in metres.
    this.model.updateMatrixWorld(true);
    const ws = b.getWorldScale(new THREE.Vector3()).x || 1;
    mesh.scale.multiplyScalar(worldScale / ws);
    mesh.position.set(pos[0] / ws, pos[1] / ws, pos[2] / ws);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = true;
    b.add(mesh);
    this.ornaments.push(mesh);
    return mesh;
  }

  dressHanuman() {
    // The crown, jewellery and dhoti are modelled with the figure; the mace
    // and the living tail are added here.
    this.mace = prop('mace');
    this.attach('RightHand', this.mace, [0, 0.06, 0.02], [0, 0, 0], 1);
    // The tail, in tawny fur.
    this.tailMat = furMaterial(0xdc9a62);
    this.tail = new Tail(this.tailMat);
  }

  /** Sling the mace across his back, or take it in hand again. */
  stow(on) {
    const m = this.mace, hand = this.bones.RightHand, back = this.bones.Spine2 ?? this.bones.Spine1;
    if (!back || (m.parent === back) === on) return;
    (m.home ??= { p: m.position.clone(), s: m.scale.x });
    if (on) {
      back.add(m);
      // Along the spine from the left hip to over the right shoulder.
      m.position.set(0, 0, 0);
      back.updateWorldMatrix(true, false);
      const inv = _q2.setFromRotationMatrix(_m0.extractRotation(back.matrixWorld)).invert();
      const up = _v0.setFromMatrixPosition(this.bones.Neck.matrixWorld).sub(_v1.setFromMatrixPosition(this.bones.Hips.matrixWorld)).normalize();
      const right = _v1.setFromMatrixPosition(this.bones.RightArm.matrixWorld).sub(_v2.setFromMatrixPosition(this.bones.LeftArm.matrixWorld)).normalize();
      const rear = _v2.crossVectors(up, right).normalize().negate();
      const s = this.root.scale.x, ws = back.getWorldScale(_v3).x || 1;
      const dir = up.clone().multiplyScalar(0.9).addScaledVector(right, 0.42).normalize();
      m.quaternion.copy(_q1.setFromUnitVectors(_v3.set(0, 1, 0), dir)).premultiply(inv);
      m.position.copy(rear).multiplyScalar(0.19).addScaledVector(dir, -0.18).multiplyScalar(s / ws).applyQuaternion(inv);
    } else {
      hand.add(m);
      m.position.copy(m.home.p);
      m.quaternion.identity();
    }
  }

  /** A bow slung across the back, and the same bow in the hand when he draws it. */
  dressPrince() {
    this.slung = this.attach('Spine2', bow(), [0.02, 0.05, -0.19], [0, Math.PI, 0.62], 1);
    this.bow = this.attach('LeftHand', bow(), [0, 0.075, 0.03], [0, 0, 0], 1.05);
    this.bow.visible = false;
  }

  /** Anyone may take up a bow, laying aside what he holds. */
  takeBow() { if (this.bow) return; this.bare(); this.arm = null; this.dressPrince(); }
  /** With nothing in his hands. */
  bare(k = true) { for (const o of [this.arm, this.lantern]) if (o) o.visible = !k; }

  /** Bow arm out, string hand at the cheek. */
  drawBow(k, D) {
    const B = this.bones, up = Math.tan(this.aimUp ?? 0), pull = this.pull ?? 1, sc = this.root.scale.x;
    // He stands side-on to the mark: the chest turned, the face not.
    const side = _q2.setFromAxisAngle(D(0, 1, 0), 0).clone(), axis = new THREE.Vector3().crossVectors(D(0, 0, 1).clone(), D(1, 0, 0)).normalize();
    const turn = (n, a) => B[n] && turnWorld(B[n], side.setFromAxisAngle(axis, a * k));
    for (const n of ['Spine', 'Spine1', 'Spine2']) turn(n, 0.30 + 0.09 * pull);
    turn('Neck', -0.45 - 0.13 * pull); turn('Head', -0.45 - 0.14 * pull);
    this.model.updateMatrixWorld(true);
    const F = D(0, up, 1).normalize().clone(), X = D(-1, 0, 0).clone(), Y = new THREE.Vector3().crossVectors(F, X);
    aimBone(B.LeftArm, B.LeftForeArm, F, k);
    aimBone(B.LeftForeArm, B.LeftHand, F, k);
    this.act.palm('Left', F.clone(), D(1, 0, 0.35).clone(), k, { curl: 1.05 });
    this.model.updateMatrixWorld(true);
    _m0.makeBasis(X, Y, F);
    _q1.setFromRotationMatrix(_m0);
    this.bow.parent.getWorldQuaternion(_q2).invert();
    this.bow.quaternion.copy(_q2.multiply(_q1));
    this.bow.updateMatrixWorld(true);
    // His fingers have the string, straight behind the grip; it comes back with them.
    const nock = new THREE.Vector3(0, 0.03, -0.14 - 0.47 * pull), held = this.loosed ? 0 : 1;
    const at = this.bow.localToWorld(nock.clone());
    // Loosed: the hand flies back past his ear, and then for another arrow.
    if (!held) at.addScaledVector(F, -0.42 * sc).addScaledVector(D(1, 0, 0), 0.10 * sc);
    handTo(B, 'Right', at.addScaledVector(F, -0.03 * sc), D, k, D(0.9, 0.25, -0.9));
    this.act.palm('Right', D(-0.35, up * 0.6, 1).clone(), D(-1, 0, -0.35).clone(), k, { curl: held ? 0.8 : 0.3 });
    this.bow.draw(k > 0.6 && held ? nock : null, k > 0.6 && held);
  }

  dressRavana() {
    // His sword "shining like the blue sky".
    this.arm = this.attach('RightHand', prop('sword'), [0, 0.07, 0.03], [0, 0, 0], 1.15);
  }

  dressGuard(kind) {
    if (kind !== 'guard') return;
    this.arm = this.attach('RightHand', prop('spear'), [0, 0.07, 0.03], [Math.PI, 0, 0], 1.1);
    this.lantern = prop('lantern');
    this.attach('LeftHand', this.lantern, [0, 0.09, 0.03], [Math.PI, 0, 0], 1);
  }

  /** Where the head of the mace is, or would be were it in his hand. */
  maceHead(out) {
    this.bones.RightHand.getWorldPosition(out);
    const s = this.root.scale.x, h = this.root.rotation.y;
    // Carried aslant: up, and back over the shoulder.
    out.x += (-Math.sin(h) * 0.86 - Math.cos(h) * 0.08) * 0.85 * s;
    out.y += 0.5 * 0.85 * s;
    out.z += (-Math.cos(h) * 0.86 + Math.sin(h) * 0.08) * 0.85 * s;
    return out;
  }

  /** Blend clip weights toward targets. */
  setWeights(targets, dt, rate = 8) {
    for (const [k, a] of Object.entries(this.actions)) {
      const w = damp(this.weights[k] ?? 0, targets[k] ?? 0, rate, dt);
      this.weights[k] = w;
      a.setEffectiveWeight(w);
    }
  }

  /** Procedural pose layers applied after the clips. */
  applyPoses(ctx) {
    const B = this.bones;
    const P = this.pose;
    const fwd = ctx.fwd, up = ctx.up ?? _up, right = ctx.right;
    const D = (x, y, z) => new THREE.Vector3().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(fwd, z).normalize();
    if (ctx.asleep) { sleepPose(this, D, ctx.asleep.side ?? 0, ctx.time, ctx.asleep.holds); return; }
    // Swing: arms up along the line, knees tucked, the body hangs from the tail.
    if (P.swing > 0.01) {
      const toA = ctx.toAnchor || D(0, 1, 0.3);
      aimBone(B.RightArm, B.RightForeArm, toA, P.swing * 0.8);
      aimBone(B.RightForeArm, B.RightHand, toA, P.swing * 0.8);
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.6, -0.3, 0.6), P.swing * 0.7);
      aimBone(B.LeftUpLeg, B.LeftLeg, D(0, -0.5, 0.8), P.swing * 0.7);
      aimBone(B.LeftLeg, B.LeftFoot, D(0, -1, -0.2), P.swing * 0.7);
      aimBone(B.RightUpLeg, B.RightLeg, D(0, -0.8, 0.5), P.swing * 0.7);
    }
    // Flight: the iconic pose, one arm reaching ahead, the mace held back.
    if (P.fly > 0.01) {
      aimBone(B.Spine, B.Spine1, D(0, 0.2, 1), P.fly * 0.6);
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.1, 0.25, 1), P.fly);
      aimBone(B.LeftForeArm, B.LeftHand, D(0, 0.2, 1), P.fly);
      aimBone(B.RightArm, B.RightForeArm, D(0.5, 0.2, -0.6), P.fly * 0.9);
      aimBone(B.LeftUpLeg, B.LeftLeg, D(0, -0.4, -1), P.fly * 0.8);
      aimBone(B.RightUpLeg, B.RightLeg, D(0, -0.7, -0.4), P.fly * 0.8);
      aimBone(B.RightLeg, B.RightFoot, D(0, -0.3, -1), P.fly * 0.8);
      aimBone(B.Head, B.HeadTop_End, D(0, 0.6, 1), P.fly * 0.5);
    }
    // Climb: hands reaching up the wall in turn.
    if (P.climb > 0.01) {
      const ph = this.climbed ?? (this.reached ?? 0) * 3.1;
      const s = Math.sin(ph), hug = this.climbed != null;
      if (hug) {
        // Round a stem: the arms go about it, the knees grip it from the sides.
        aimBone(B.LeftArm, B.LeftForeArm, D(-0.55, 0.55 + 0.45 * s, 0.75), P.climb);
        aimBone(B.RightArm, B.RightForeArm, D(0.55, 0.55 - 0.45 * s, 0.75), P.climb);
        aimBone(B.LeftForeArm, B.LeftHand, D(0.35, 0.35 + 0.3 * s, 0.9), P.climb);
        aimBone(B.RightForeArm, B.RightHand, D(-0.35, 0.35 - 0.3 * s, 0.9), P.climb);
        aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.75, -0.25 - 0.4 * s, 0.7), P.climb);
        aimBone(B.RightUpLeg, B.RightLeg, D(0.75, -0.25 + 0.4 * s, 0.7), P.climb);
        aimBone(B.LeftLeg, B.LeftFoot, D(0.35, -0.85, 0.25), P.climb);
        aimBone(B.RightLeg, B.RightFoot, D(-0.35, -0.85, 0.25), P.climb);
      } else {
        aimBone(B.LeftArm, B.LeftForeArm, D(-0.35, 1, 0.3 + 0.2 * s), P.climb);
        aimBone(B.RightArm, B.RightForeArm, D(0.35, 1, 0.3 - 0.2 * s), P.climb);
        aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.2, -0.3 + 0.4 * s, 0.7), P.climb);
        aimBone(B.RightUpLeg, B.RightLeg, D(0.2, -0.3 - 0.4 * s, 0.7), P.climb);
      }
    }
    // Fall and crouch.
    if (P.fall > 0.01) {
      aimBone(B.LeftArm, B.LeftForeArm, D(-1, 0.4, 0.2), P.fall * 0.6);
      aimBone(B.RightArm, B.RightForeArm, D(1, 0.4, 0.2), P.fall * 0.6);
    }
    if (P.crouch > 0.01) {
      // The legs are bent by body.stand: the hips go down, the feet stay.
      aimBone(B.Spine, B.Spine1, D(0, 0.7, 0.7), P.crouch * 0.6);
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.35, -0.75, -0.65), P.crouch * 0.7);
    }
    // In a fight the weapon is held ready before him.
    if (P.arms > 0.01 && !this.blow) {
      aimBone(B.RightArm, B.RightForeArm, D(0.45, -0.75, 0.35), P.arms * 0.9);
      aimBone(B.RightForeArm, B.RightHand, D(-0.05, 0.12, 1), P.arms * 0.9);
      this.point = D(-0.12, 0.42, 1); this.pointW = P.arms;
    }
    if (P.ward > 0.01) {
      // The shaft raised across him to take a blow.
      aimBone(B.RightArm, B.RightForeArm, D(0.5, 0.05, 0.8), P.ward);
      aimBone(B.RightForeArm, B.RightHand, D(-0.1, 0.75, 0.7), P.ward);
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.5, 0.05, 0.8), P.ward);
      aimBone(B.LeftForeArm, B.LeftHand, D(0.1, 0.75, 0.7), P.ward);
      this.point = D(-1, 0.25, 0.25); this.pointW = Math.max(P.arms, P.ward);
    }
    if (P.roar > 0.01) {
      // Chest out, arms flung wide, head back.
      for (const [n, q] of [['Spine1', 0.14], ['Spine2', 0.16], ['Neck', 0.14], ['Head', 0.16]]) if (B[n]) turnWorld(B[n], _q2.setFromAxisAngle(D(1, 0, 0), q * P.roar));
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.92, 0.05, -0.18), P.roar); aimBone(B.LeftForeArm, B.LeftHand, D(-0.55, 0.75, 0.25), P.roar);
      aimBone(B.RightArm, B.RightForeArm, D(0.92, 0.05, -0.18), P.roar); aimBone(B.RightForeArm, B.RightHand, D(0.55, 0.75, 0.25), P.roar);
    }
    if (this.blow) this.swing(this.blow, D);
    this.sway(ctx);
    const seat = ctx.seated ? this.weights.sit ?? 0 : 0;
    if (seat > 0.01) this.settle(seat, D);
    // Carrying the mace on the shoulder, as Hanumān is shown: the right arm
    // bent with the fist before the shoulder, the haft resting over it and
    // the head behind. (Held straight from the hand it would drag.)
    const carry = P.carry * (1 - Math.min(1, P.strike * 1.2));
    if (carry > 0.01 && B.RightArm) {
      aimBone(B.RightArm, B.RightForeArm, D(0.3, -0.85, 0.28), carry);
      aimBone(B.RightForeArm, B.RightHand, D(-0.12, 0.8, 0.55), carry);
    }
    if (P.kneel > 0.01) {
      // Down on his right knee, the left foot flat before him.
      const k = P.kneel, s = this.root.scale.x;
      shift(B.Hips, _v0.set(0, -0.44 * s * k, 0));
      aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.16, -0.06, 1), k); aimBone(B.LeftLeg, B.LeftFoot, D(0, -1, -0.12), k);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.10, -1, 0.10), k); aimBone(B.RightLeg, B.RightFoot, D(0, -0.14, -1), k);
      this.kneeOn(k, ['Right']);
      for (const n of ['Spine', 'Spine1']) turnWorld(B[n], _q2.setFromAxisAngle(D(1, 0, 0), -0.16 * k));
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.30, -0.80, 0.55), k * 0.8); aimBone(B.RightArm, B.RightForeArm, D(0.30, -0.80, 0.55), k * 0.8);
    }
    if (this.stamp > 0.01) {
      // The right foot lifted, to be brought down hard (or because someone is lifting it).
      const k = Math.min(1, this.stamp);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.12, -1 + 0.95 * k, 0.95 * k), Math.min(1, k * 4)); aimBone(B.RightLeg, B.RightFoot, D(0.04, -1, 0.05), Math.min(1, k * 4));
    }
    if (this.stoop > 0.01) for (const [n, a] of [['Hips', -0.55], ['Spine', -0.35], ['Spine1', -0.35], ['Spine2', -0.22], ['Head', 0.5]]) turnWorld(B[n], _q2.setFromAxisAngle(D(1, 0, 0), a * this.stoop)); // bent right over
    if (P.knees > 0.01) {
      // On both knees, sitting back a little on the heels.
      const k = P.knees;
      shift(B.Hips, _v0.set(0, -0.50 * this.root.scale.x * k, 0));
      for (const [n, x] of [['Left', -0.12], ['Right', 0.12]]) { aimBone(B[n + 'UpLeg'], B[n + 'Leg'], D(x, -0.92, 0.42), k); aimBone(B[n + 'Leg'], B[n + 'Foot'], D(0, -0.06, -1), k); }
      this.kneeOn(k, ['Left', 'Right']);
      for (const n of ['Spine', 'Spine1']) turnWorld(B[n], _q2.setFromAxisAngle(D(1, 0, 0), 0.10 * k));
    }
    if (P.hold > 0.01) {
      // Both arms up under a burden.
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.42, 1, 0.10), P.hold); aimBone(B.RightArm, B.RightForeArm, D(0.42, 1, 0.10), P.hold);
      aimBone(B.LeftForeArm, B.LeftHand, D(0.02, 1, 0.04), P.hold); aimBone(B.RightForeArm, B.RightHand, D(-0.02, 1, 0.04), P.hold);
    } else this.act.hands(aimBone, D);
    this.pain.apply(this.dt ?? 0.016, D, fwd, this.root.scale.x, !!this.blow || P.ward > 0.5);
    // Treading water: the hands scull flat before him, the legs circle.
    if (P.tread > 0.01) {
      const t = ctx.time * 3.4, a = Math.sin(t), b = Math.cos(t), L = Math.sin(t * 1.25), M = Math.cos(t * 1.25);
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.75, -0.35 + 0.08 * b, 0.45 + 0.25 * a), P.tread);
      aimBone(B.RightArm, B.RightForeArm, D(0.75, -0.35 + 0.08 * b, 0.45 + 0.25 * a), P.tread);
      aimBone(B.LeftForeArm, B.LeftHand, D(-0.35 - 0.45 * a, 0.12 * b, 0.9), P.tread);
      aimBone(B.RightForeArm, B.RightHand, D(0.35 + 0.45 * a, 0.12 * b, 0.9), P.tread);
      aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.22, -0.85, 0.30 + 0.38 * L), P.tread);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.22, -0.85, 0.30 - 0.38 * L), P.tread);
      aimBone(B.LeftLeg, B.LeftFoot, D(-0.1, -1, -0.30 + 0.45 * M), P.tread);
      aimBone(B.RightLeg, B.RightFoot, D(0.1, -1, -0.30 - 0.45 * M), P.tread);
    }
    // Holding something out, or holding on to it: { L, R } in the world, w how far.
    if (this.hands) for (const [side, k] of [['Left', 'L'], ['Right', 'R']]) if (this.hands[k]) {
      this.model.updateMatrixWorld(true);
      handTo(B, side, this.hands[k], D, this.hands.w ?? 1);
      this.act.palm(side, D(0, 0, 1).clone(), D(side === 'Left' ? 1 : -1, this.hands.up ?? 0.5, 0).clone(), this.hands.w ?? 1, { curl: this.hands.curl ?? 0.45 });
    }
    if (this.arm && !this.mace) this.hold(this.arm, this.point, this.pointW);
    if (this.mace) {
      const mace = this.mace;
      this.stow(!!this.stowed);
      if (this.stowed) return;
      if (this.blow) return this.hold(mace, this.point, this.pointW);
      if (P.roar > 0.3) return this.hold(mace, D(0.35, 0.92, 0.1), P.roar); // held up to the sky
      mace.quaternion.identity();
      if (mace.home) mace.position.copy(mace.home.p);
      if (carry > 0.01) {
        _q1.setFromUnitVectors(_v0.set(0, 1, 0), D(0.08, 0.5, -0.86));
        mace.parent.getWorldQuaternion(_q2).invert();
        _q2.multiply(_q1);
        mace.quaternion.slerp(_q2, carry);
      }
    }
    if (this.bow) {
      this.bow.visible = P.draw > 0.35; this.slung.visible = !this.bow.visible;
      if (P.draw > 0.01) this.drawBow(P.draw, D);
    }
    if (P.sit > 0.01) {
      aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.2, 0, 1), P.sit);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.2, 0, 1), P.sit);
      aimBone(B.LeftLeg, B.LeftFoot, D(0.2, -0.6, -0.6), P.sit);
      aimBone(B.RightLeg, B.RightFoot, D(-0.2, -0.6, -0.6), P.sit);
    }
  }

  /** A blow: hips and chest turn into it, the arm follows, the weapon whips after. */
  swing({ B: S, u, pitch = 0, stop = null }, D) {
    const B = this.bones, w = smoothstep(0, 0.16, u) * (1 - smoothstep(0.80, 1, u));
    const dir = (lag, out = 0) => {
      const [a, e] = course(S, u, lag, pitch, stop), q = a + out;
      return D(-Math.sin(q) * Math.cos(e), Math.sin(e), Math.cos(q) * Math.cos(e));
    };
    const k = sweep(S, u, 0, stop), turn = (S.from[0] + (S.to[0] - S.from[0]) * k) * 0.30;
    const bend = S.lift && S.two ? (0.3 - k) * 0.7 : S.from[1] > 1 ? (k - 0.35) * 0.65 : 0.12 * Math.sin(Math.PI * k);
    // One much taller than his mark stoops to it.
    const stoop = Math.max(0, -pitch - 0.25) * 1.9 * smoothstep(S.hit[0] * 0.35, S.hit[1], u);
    // The trunk.
    for (const [n, q] of [['Spine', 0.35], ['Spine1', 0.35], ['Spine2', 0.30]]) if (B[n]) {
      turnWorld(B[n], _q2.setFromAxisAngle(_up, turn * q * w));
      turnWorld(B[n], _q2.setFromAxisAngle(D(1, 0, 0), -(bend + stoop) * q * w));
    }
    if (S.stab) {
      // A thrust: drawn back past the hip, then driven out to arm's length.
      const out = u < S.hit[0] ? -smoothstep(0, S.hit[0] * 0.8, u) : -1 + 2 * smoothstep(S.hit[0], S.hit[1], u) - 0.9 * smoothstep(S.hit[1] + 0.12, 1, u);
      const p = pitch * 0.8;
      aimBone(B.RightArm, B.RightForeArm, D(0.35, -0.55 + 0.35 * Math.max(0, out), 0.15 + 0.85 * out), w);
      aimBone(B.RightForeArm, B.RightHand, D(-0.08, -0.02 + p, 1), w);
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.25, -0.55, 0.65 + 0.2 * out), w);
      aimBone(B.LeftForeArm, B.LeftHand, D(0.35, 0.05, 1), w);
      this.point = D(-0.03, p, 1); this.pointW = w;
      return;
    }
    aimBone(B.RightArm, B.RightForeArm, dir(0), w);
    aimBone(B.RightForeArm, B.RightHand, dir(0.035), w);
    if (S.from[1] > 1 || S.two) { // both hands on it
      aimBone(B.LeftArm, B.LeftForeArm, dir(0, -0.35), w);
      aimBone(B.LeftForeArm, B.LeftHand, dir(0.035, -0.5), w);
    } else { // the other arm swings wide against it
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.75, -0.35, 0.45 - 0.9 * k), w * 0.8);
      aimBone(B.LeftForeArm, B.LeftHand, D(-0.35, 0.15, 0.75), w * 0.7);
    }
    this.point = dir(0.07); this.pointW = w;
  }

  /** Struck, the trunk and head go with the blow and come back. */
  sway() {
    const l = this.reel.step(this.dt ?? 0.016);
    if (l < 0.004) return;
    const B = this.bones;
    _v3.copy(this.reel.x).normalize();
    for (const [n, q] of [['Hips', 0.12], ['Spine', 0.30], ['Spine1', 0.30], ['Neck', 0.35], ['Head', 0.35]]) if (B[n]) turnWorld(B[n], _q2.setFromAxisAngle(_v3, l * q));
  }

  /** Lay a weapon in the hand along a direction in the world. */
  /** Kneeling: the knee is on the ground, no higher and no lower. */
  kneeOn(k, legs) {
    const s = this.root.scale.x, y = Math.min(...legs.map((n) => _v0.setFromMatrixPosition(this.bones[n + 'Leg'].matrixWorld).y));
    shift(this.bones.Hips, _v0.set(0, (this.root.position.y + 0.075 * s - y) * k, 0));
  }

  hold(prop, dir, w) {
    prop.home ??= { p: prop.position.clone(), s: prop.scale.x, q: prop.quaternion.clone() };
    prop.quaternion.copy(prop.home.q ?? _q1.identity());
    prop.position.copy(prop.home.p);
    if (!dir || !(w > 0.01)) return;
    prop.parent.getWorldQuaternion(_q2).invert();
    prop.quaternion.slerp(_q2.multiply(_q1.setFromUnitVectors(_v0.set(0, 1, 0), dir)), Math.min(1, w));
  }

  /** Open a wound where p (in the world) lies on him, r metres across. */
  wound(p, dir, r) {
    if (!this.wounds) {
      // From now on his skin and cloth are his own. (Each piece of him is
      // kept in its own measure, so each is told of the wound in that.)
      this.wounds = []; this.torn = [];
      for (const o of this.near) {
        const m = o.material;
        if (!m.userData.wet || !o.skeleton || !/Skin|Cloth/.test(m.name)) continue;
        o.material = paint(m.clone(), { figure: true, ...FINISH[m.name] });
        this.torn.push(o);
      }
      this.onHurt?.();
    }
    // Where that is on the body at rest: by the bone nearest to it.
    const sk = this.skeleton;
    let best = -1, bd = 1e9;
    for (const k of ['Spine', 'Spine1', 'Spine2', 'Head', 'Neck', 'Hips', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg']) {
      const i = sk.bones.indexOf(this.bones[k]);
      if (i < 0) continue;
      const d = _v3.setFromMatrixPosition(sk.bones[i].matrixWorld).distanceToSquared(p);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return;
    const n = this.wounds.length < WOUNDS ? this.wounds.length : Math.floor(Math.random() * WOUNDS), bone = sk.bones[best];
    this.wounds[n] = this.torn.map((o) => {
      const m = _m1.copy(o.skeleton.boneInverses[o.skeleton.bones.indexOf(bone)] ?? _m1.identity()).invert().multiply(_m2.copy(bone.matrixWorld).invert());
      _v3.copy(p).applyMatrix4(m);
      return new THREE.Vector4(_v3.x, _v3.y, _v3.z, r * m.getMaxScaleOnAxis() * this.root.scale.x);
    });
    this.bleed(1);
  }

  /** Show the wounds, k: 1 fresh, 0 healed. */
  bleed(k) {
    (this.torn ?? []).forEach((o, j) => o.material.userData.wet.uWound.value.forEach((v, i) => {
      const w = this.wounds[i]?.[j];
      if (w && WOUNDS_ON.on) v.set(w.x, w.y, w.z, w.w * k); else v.set(0, 0, 0, 0);
    }));
  }

  heal() {
    this.pain.clear();
    if (this.wounds) { this.wounds.length = 0; this.bleed(0); } }

  /** Free what only this character holds (its bone texture). */
  dispose() {
    for (const o of this.torn ?? []) o.material.dispose();
    this.skeleton?.dispose();
    this.mixer.stopAllAction();
  }

  /** Show detail by distance from the camera: 0 near, 1 mid, 2 far. */
  lod(dist) {
    const level = dist < 22 ? 0 : dist < 70 ? 1 : 2;
    if (level === this.lodLevel) return;
    this.lodLevel = level;
    const full = level === 0 || !this.far;
    for (const o of this.near) { o.visible = full; o.castShadow = full && o.name !== 'Eyes'; }
    if (this.far) { this.far.visible = !full; this.far.castShadow = level === 1; }
    for (const o of this.ornaments) o.castShadow = level < 1;
  }

  /** Lose his footing: thrown at `vel`, he falls as a body falls. */
  fall(vel, at) {
    this.root.updateMatrixWorld(true);
    this.ragdoll = new Ragdoll(this, vel, this.root.scale.x, at);
    this.blow = null;
    return this.ragdoll;
  }

  /** Get up from where he lies: the clips take over from the fallen pose. */
  rise(time = 0.8) {
    const from = new Map();
    for (const [n, b] of Object.entries(this.bones)) if (!n.startsWith('soft')) from.set(b, b.quaternion.clone());
    this.rising = { from, hips: this.bones.Hips.getWorldPosition(new THREE.Vector3()), t: 0, time };
    this.ragdoll = null;
  }

  /** Sat down: the hands rest in the lap or on the knees, her knees together, and the back is easy. */
  settle(w, D) {
    const B = this.bones, she = SHE.has(this.kind);
    if (!B.LeftUpLeg || !B.LeftForeArm) return;
    for (const [side, s] of [['Left', -1], ['Right', 1]]) {
      if (she) {
        aimBone(B[side + 'UpLeg'], B[side + 'Leg'], D(0.02 * s, -0.10, 1), w);
        aimBone(B[side + 'Leg'], B[side + 'Foot'], D(0.02 * s, -1, side === 'Left' ? 0.02 : -0.08), w);
        aimBone(B[side + 'Arm'], B[side + 'ForeArm'], D(0.20 * s, -0.96, 0.16), w);
        aimBone(B[side + 'ForeArm'], B[side + 'Hand'], D(-0.52 * s, side === 'Left' ? -0.16 : -0.22, 0.80), w);
        this.act.palm(side, D(-0.80 * s, -0.12, 0.55), D(0, side === 'Left' ? -1 : 1, 0.1), w, { curl: 0.28 });
      } else if (this.kind !== 'ravana') {
        aimBone(B[side + 'Arm'], B[side + 'ForeArm'], D(0.30 * s, -0.90, 0.34), w);
        aimBone(B[side + 'ForeArm'], B[side + 'Hand'], D(-0.08 * s, -0.24, 1), w);
        this.act.palm(side, D(-0.10 * s, -0.45, 1), D(0, -1, -0.3), w, { curl: 0.35 });
      }
    }
  }

  /**
   * ctx: fwd, right, toAnchor, time; planted (0..1) and ground(x, z, y) to
   * stand on it; gaze, a point to look at; lean (0..1) how far weight tells.
   */
  update(dt, ctx) {
    const scale = this.root.scale.x, near = this.lodLevel <= 0;
    this.dt = dt;
    if (this.ragdoll) {
      this.model.rotation.set(0, 0, 0);
      this.root.updateMatrixWorld(true);
      this.ragdoll.pose(ctx.sink ?? 0);
      if (this.act.flash === 'pain') this.act.show(dt, this.faces);
      else {
        const f = this.act.face;
        for (const k in f) f[k] = damp(f[k], k === 'blink' ? 0.86 : k === 'aa' ? 0.22 : 0, 5, dt);
        this.act.write(this.faces);
      }
    } else {
      this.body.weigh(dt, this.root.position, this.root.rotation.y, scale, ctx.lean ?? ctx.planted ?? 0);
      // The mixer writes a bone only when its clip moves it, so what was
      // laid over the last frame has to be taken off first.
      for (const k of this.clipPose) { k.b.quaternion.copy(k.q); k.b.position.copy(k.p); }
      this.mixer.update(dt);
      for (const k of this.clipPose) { k.q.copy(k.b.quaternion); k.p.copy(k.b.position); }
      this.root.updateMatrixWorld(true);
      this.act.update(dt);
      this.applyPoses(ctx);
      if (this.lodLevel < 2 && !ctx.asleep) {
        this.body.stand(dt, scale, (ctx.planted ?? 0) * (1 - Math.max(this.pose.kneel, this.pose.knees, Math.min(1, (this.stamp ?? 0) * 6))), ctx.ground, ctx.seated, Math.max(this.pose.crouch, this.pain.knees));
        if (ctx.cling) this.body.cling(this.pose.climb, scale, ctx.cling);
        this.body.look(dt, ctx.gaze ?? null, near);
        this.act.head(dt);
        if (ctx.solid) this.body.clear(dt, ctx.solid, scale);
      }
      if (this.rising) this.riseOn(dt);
      // What he holds goes through no one, himself included.
      const held = this.mace && !this.stowed ? this.mace : this.mace ? null : this.arm;
      if (held && near && !ctx.asleep) {
        const own = (this.itself ??= { char: this, skip: (l) => l.side === 'Right' && l.part === 'arm' }), all = ctx.others ?? NONE;
        fend(held, !!this.mace, this.mace && !this.blow ? [own, ...all] : all, !!this.blow?.B.stab);
      }
      if (near && this.faces.length) this.act.show(dt, this.faces);
    }
    this.soft?.update(dt, this.unit * scale, this.lodLevel < 2, ctx.asleep ? ctx.floor : ctx.planted || this.ragdoll ? this.root.position.y - (ctx.sink ?? 0) : -Infinity);
  }

  riseOn(dt) {
    const r = this.rising;
    r.t += dt / r.time;
    const k = smoothstep(0, 1, r.t);
    for (const [b, q] of r.from) b.quaternion.copy(_q0.copy(q).slerp(b.quaternion, k));
    const H = this.bones.Hips;
    _v0.setFromMatrixPosition(H.matrixWorld).lerp(r.hips, 1 - k);
    H.position.copy(H.parent.worldToLocal(_v0));
    this.root.updateMatrixWorld(true);
    // He pushes himself up off the ground, not out of it.
    let low = 0;
    const y0 = this.root.position.y + 0.07 * this.root.scale.y;
    for (const n of ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase']) if (this.bones[n]) low = Math.max(low, y0 - (n.endsWith('Base') ? 0.05 * this.root.scale.y : 0) - _v0.setFromMatrixPosition(this.bones[n].matrixWorld).y);
    if (low > 0) shift(H, _v0.set(0, low, 0));
    if (r.t >= 1) this.rising = null;
  }
}

const _up = new THREE.Vector3(0, 1, 0), NONE = [], SHE = new Set(['sita', 'lady', 'mandodari', 'rakshasi', 'surasa']);
const _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
/** Whether wounds are shown (the pause menu's choice). */
export const WOUNDS_ON = { on: localStorage.getItem('sundara.blood') !== 'off' };
