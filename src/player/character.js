// Characters are built in Blender (scripts/blender) on MakeHuman's base body
// (CC0): hair, costumes and jewellery sculpted around it, all painted with
// vertex colours and skinned to its skeleton, with motion-captured clips
// (CMU). The game adds what moves on its own: Hanumān's mace and his living
// tail that becomes the swing line, Rāvaṇa's sword, the guards' spears.
//
// Bone names follow Mixamo (optionally prefixed "mixamorig:"), so any
// Mixamo-compatible humanoid GLB with the same clips works.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { paint } from '../render/paint.js';
import { clamp, damp, smoothstep, lerp } from '../core/math.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

export function loadGLB(url) {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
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


function maceGeometry() {
  // The gadā: a ribbed golden head on a long haft with a pommel.
  const parts = [];
  const haft = new THREE.CylinderGeometry(0.035, 0.04, 1.1, 8);
  haft.translate(0, 0.55, 0);
  parts.push(haft);
  const head = new THREE.SphereGeometry(0.2, 16, 12);
  const p = head.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.12 * Math.max(0, Math.cos(a * 8));
    p.setXYZ(i, x * k, y * 1.15, z * k);
  }
  head.computeVertexNormals();
  head.translate(0, 1.25, 0);
  parts.push(head);
  const tip = new THREE.ConeGeometry(0.06, 0.16, 8);
  tip.translate(0, 1.55, 0);
  parts.push(tip);
  const pommel = new THREE.SphereGeometry(0.06, 8, 6);
  parts.push(pommel);
  return mergeAll(parts);
}

function mergeAll(geos) {
  const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIdx) if (g.attributes.uv) g.deleteAttribute('uv');
  let n = 0;
  for (const g of nonIdx) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  let o = 0;
  for (const g of nonIdx) {
    P.set(g.attributes.position.array, o * 3);
    N.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return out;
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
// Re-dressing: classify each mesh/material and repaint it.

function classify(name) {
  const n = name.toLowerCase();
  if (/lash|brow/.test(n)) return 'brow';
  if (/sunglass|earpiece|watch|badge|lenses/.test(n)) return 'gear';
  if (/eye|cornea|iris/.test(n)) return 'eye';
  if (/teeth|tongue|mouth/.test(n)) return 'mouth';
  if (/hair|buzz cut/.test(n)) return 'hair';
  if (/skin|^body|human/.test(n)) return 'skin';
  if (/shoe|boot|sandal|flip-flop|heel|oxford|sole/.test(n)) return 'shoe';
  if (/pearl|silver|gold|brass|bangle|comb|buckle|button|epaulette|chain|pendant|ring/.test(n)) return 'metal';
  if (/briefs/.test(n)) return 'under';
  return 'cloth';
}

/** The material's own name decides; the mesh name is only a fallback. */
function partName(o, m) {
  return m?.name ? m.name : o.name;
}

function specFor(look, name) {
  for (const [re, spec] of look.parts || []) if (re.test(name)) return spec;
  return look[classify(name)] ?? {};
}

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
const PAINTED = new WeakMap(); // source material -> { kind: painted clone }

/**
 * Keep each part's own textures (colour, normal, roughness) so the figure
 * stays crisp, apply the role's adjustments, and give it the painted
 * figure shading. Every clone of a kind shares its materials.
 */
function repaint(root, look, kind) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      if (!PAINTED.has(m)) PAINTED.set(m, {});
      const cache = PAINTED.get(m);
      if (cache[kind]) return cache[kind];
      const spec = specFor(look, partName(o, m));
      if (spec === 'hide') return (cache[kind] = HIDDEN);
      const nm = m.clone();
      if (spec.color != null) nm.color.multiply(new THREE.Color(spec.color));
      if (spec.roughness != null) nm.roughness = spec.roughness;
      if (spec.metalness != null) nm.metalness = spec.metalness;
      if (spec.emissive != null) { nm.emissive = new THREE.Color(spec.emissive); nm.emissiveIntensity = spec.emissiveIntensity ?? 1; }
      if (nm.transparent && !nm.alphaTest) nm.alphaTest = 0.02;
      paint(nm, { figure: true, ink: spec.ink ?? 0.6 });
      return (cache[kind] = nm);
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}


// --------------------------------------------------------------------------
// The tail: a verlet chain rooted at the hips. Swinging, the far end is
// pinned to the anchor and the chain becomes the line.

export class Tail {
  constructor(material, segs = 26) {
    this.n = segs;
    this.p = Array.from({ length: segs }, () => new THREE.Vector3());
    this.o = Array.from({ length: segs }, () => new THREE.Vector3());
    this.rest = 0.075;
    this.curve = new THREE.CatmullRomCurve3(this.p.map((v) => v.clone()));
    this.radial = 7;
    this.geo = new THREE.BufferGeometry();
    const verts = segs * this.radial;
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    const idx = [];
    for (let i = 0; i < segs - 1; i++) for (let j = 0; j < this.radial; j++) {
      const a = i * this.radial + j, b = i * this.radial + ((j + 1) % this.radial);
      const c = a + this.radial, d = b + this.radial;
      idx.push(a, c, b, b, c, d);
    }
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
    const R = this.radial;
    const t = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.n; i++) {
      const a = this.p[Math.max(0, i - 1)], b = this.p[Math.min(this.n - 1, i + 1)];
      t.subVectors(b, a).normalize();
      nrm.crossVectors(t, Math.abs(t.y) > 0.9 ? _v1.set(1, 0, 0) : up).normalize();
      bin.crossVectors(t, nrm).normalize();
      const u = i / (this.n - 1);
      // Thick at the root, tapering, with a tuft at the tip.
      const r = scale * (0.055 * (1 - u * 0.7) + 0.03 * smoothstep(0.88, 1, u)) * (1 + this.fire * 0.8);
      for (let j = 0; j < R; j++) {
        const ang = (j / R) * Math.PI * 2;
        const cx = Math.cos(ang), cz = Math.sin(ang);
        const k = (i * R + j) * 3;
        const nx = nrm.x * cx + bin.x * cz, ny = nrm.y * cx + bin.y * cz, nz = nrm.z * cx + bin.z * cz;
        pos[k] = this.p[i].x + nx * r; pos[k + 1] = this.p[i].y + ny * r; pos[k + 2] = this.p[i].z + nz * r;
        nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  get tip() { return this.p[this.n - 1]; }
}

// --------------------------------------------------------------------------

// The figures are modelled and coloured in Blender (scripts/blender); these
// are the finishing touches per role, by material name.
const METAL = { metalness: 0.9, roughness: 0.28 };
const EYES = { roughness: 0.15, ink: 0.3 };
export const LOOKS = {
  hanuman: { metal: METAL, eye: EYES, parts: [[/^gem/i, { emissive: 0x700010, emissiveIntensity: 1 }]] },
  sita: { metal: METAL, eye: EYES },
  ravana: { metal: METAL, eye: { ...EYES, emissive: 0x1a0800 }, parts: [[/^gem/i, { emissive: 0x0a2a90, emissiveIntensity: 1 }]] },
  guard: { metal: { metalness: 0.7, roughness: 0.45 }, eye: { ...EYES, emissive: 0x6a1a00 } },
  rakshasi: { metal: METAL, eye: { ...EYES, emissive: 0x4a3000 } },
  angada: { metal: METAL, eye: EYES, parts: [[/^gem/i, { emissive: 0x0a5020, emissiveIntensity: 1 }]] },
  jambavan: { metal: METAL, eye: EYES },
};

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
    this.root.add(model);
    this.bones = boneMap(model);
    model.updateMatrixWorld(true);
    this.baseHeight = bindHeight(this.bones);
    // Normalise to a target height so every export lines up.
    const target = opts.height ?? ({ hanuman: 1.95, ravana: 2.3, guard: 2.25, angada: 1.85, jambavan: 1.9 }[kind] ?? 1.7);
    this.unit = target / this.baseHeight;
    model.scale.setScalar(this.unit);
    repaint(model, LOOKS[kind], kind);
    // Level of detail: the small parts of the face are dropped at a distance.
    this.meshes = [];
    this.fine = [];
    this.casters = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      if (o.material === HIDDEN) { o.visible = false; return; }
      this.meshes.push(o);
      const name = partName(o, o.material);
      if (/lash|brow|teeth|tongue|mouth|details|ring|pendant|pearl|^eyes|^gem|^horn/i.test(name)) this.fine.push(o);
      // Only the large parts (body, main garments) cast shadows.
      const tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      const drawn = o.geometry.drawRange.count === Infinity ? tris : o.geometry.drawRange.count / 3;
      if (drawn > 2500) this.casters.push(o);
    });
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
    this.weights = {};
    this.ornaments = [];
    this.pose = { swing: 0, fly: 0, climb: 0, wallrun: 0, crouch: 0, fall: 0, swim: 0, strike: 0, sit: 0, carry: 0 };
    if (kind === 'hanuman') this.dressHanuman();
    if (kind === 'angada') {
      // A vānara: the same living tail as Hanumān's, in a golden coat.
      this.tailMat = paint(new THREE.MeshStandardMaterial({ color: 0xc8925a, roughness: 0.9 }), { pattern: 'skin', ink: 0.8 });
      this.tail = new Tail(this.tailMat, 20);
    }
    if (kind === 'ravana') this.dressRavana();
    if (kind === 'guard' || kind === 'rakshasi') this.dressGuard(kind);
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
    const gold = goldMat();
    // The mace.
    this.mace = new THREE.Mesh(once('mace', maceGeometry), gold);
    this.attach('RightHand', this.mace, [0, 0.06, 0.02], [0, 0, 0], 1);
    // The tail, in tawny fur.
    this.tailMat = paint(new THREE.MeshStandardMaterial({ color: 0xc27840, roughness: 0.9, emissive: 0x000000 }), { pattern: 'skin', ink: 0.8 });
    this.tail = new Tail(this.tailMat);
  }

  dressRavana() {
    // His sword "shining like the blue sky".
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.012), paint(new THREE.MeshStandardMaterial({ color: 0x9ab8ff, metalness: 1, roughness: 0.15, emissive: 0x102040 }), { figure: true }));
    blade.geometry.translate(0, 0.65, 0);
    this.attach('RightHand', blade, [0, 0.05, 0.02], [0, 0, 0], 1);
  }

  dressGuard(kind) {
    if (kind === 'guard') {
      const spear = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.6, 6), paint(new THREE.MeshStandardMaterial({ color: 0x4a2a1a }), { figure: true }));
      shaft.position.y = 0.6;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.4, 6), goldMat());
      tip.position.y = 2.05;
      spear.add(shaft, tip);
      this.attach('RightHand', spear, [0, 0.04, 0.02], [0, 0, 0], 1);
      const lantern = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2, 0.6) }));
      this.attach('LeftHand', lantern, [0, -0.15, 0.05], [0, 0, 0], 0.1);
      this.lantern = lantern;
    }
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
    const fwd = ctx.fwd, up = _up, right = ctx.right;
    const D = (x, y, z) => new THREE.Vector3().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(fwd, z).normalize();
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
      const ph = ctx.time * 6;
      aimBone(B.LeftArm, B.LeftForeArm, D(-0.35, 1, 0.3 + 0.2 * Math.sin(ph)), P.climb);
      aimBone(B.RightArm, B.RightForeArm, D(0.35, 1, 0.3 - 0.2 * Math.sin(ph)), P.climb);
      aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.2, -0.3 + 0.4 * Math.sin(ph), 0.7), P.climb);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.2, -0.3 - 0.4 * Math.sin(ph), 0.7), P.climb);
    }
    // Fall and crouch.
    if (P.fall > 0.01) {
      aimBone(B.LeftArm, B.LeftForeArm, D(-1, 0.4, 0.2), P.fall * 0.6);
      aimBone(B.RightArm, B.RightForeArm, D(1, 0.4, 0.2), P.fall * 0.6);
    }
    if (P.crouch > 0.01) {
      aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.1, -0.3, 1), P.crouch);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.1, -0.3, 1), P.crouch);
      aimBone(B.LeftLeg, B.LeftFoot, D(0, -1, -0.5), P.crouch);
      aimBone(B.RightLeg, B.RightFoot, D(0, -1, -0.5), P.crouch);
      aimBone(B.Spine, B.Spine1, D(0, 0.7, 0.7), P.crouch * 0.6);
    }
    if (P.strike > 0.01) {
      const t = 1 - P.strike;
      const swingDir = D(0.6 - 1.6 * smoothstep(0, 1, t), 0.9 - 1.5 * t, 0.6);
      aimBone(B.RightArm, B.RightForeArm, swingDir, Math.min(1, P.strike * 3));
      aimBone(B.RightForeArm, B.RightHand, swingDir, Math.min(1, P.strike * 3));
    }
    // Carrying the mace on the shoulder, as Hanumān is shown: the right arm
    // bent with the fist before the shoulder, the haft resting over it and
    // the head behind. (Held straight from the hand it would drag.)
    const carry = P.carry * (1 - Math.min(1, P.strike * 3));
    if (carry > 0.01 && B.RightArm) {
      aimBone(B.RightArm, B.RightForeArm, D(0.3, -0.85, 0.28), carry);
      aimBone(B.RightForeArm, B.RightHand, D(-0.12, 0.8, 0.55), carry);
    }
    if (this.mace) {
      const mace = this.mace;
      mace.quaternion.identity();
      if (carry > 0.01) {
        _q1.setFromUnitVectors(_v0.set(0, 1, 0), D(0.08, 0.5, -0.86));
        mace.parent.getWorldQuaternion(_q2).invert();
        _q2.multiply(_q1);
        mace.quaternion.slerp(_q2, carry);
      }
    }
    if (P.sit > 0.01) {
      aimBone(B.LeftUpLeg, B.LeftLeg, D(-0.2, 0, 1), P.sit);
      aimBone(B.RightUpLeg, B.RightLeg, D(0.2, 0, 1), P.sit);
      aimBone(B.LeftLeg, B.LeftFoot, D(0.2, -0.6, -0.6), P.sit);
      aimBone(B.RightLeg, B.RightFoot, D(-0.2, -0.6, -0.6), P.sit);
    }
  }

  /** Free what only this character holds (its bone texture). */
  dispose() {
    this.skeleton?.dispose();
    this.mixer.stopAllAction();
  }

  /** Show detail by distance from the camera: 0 near, 1 mid, 2 far. */
  lod(dist) {
    const level = dist < 24 ? 0 : dist < 70 ? 1 : 2;
    if (level === this.lodLevel) return;
    this.lodLevel = level;
    for (const o of this.fine) o.visible = level === 0;
    for (const o of this.casters) o.castShadow = level < 2;
    for (const o of this.ornaments) o.castShadow = level < 1;
  }

  update(dt, ctx) {
    this.mixer.update(dt);
    this.model.updateMatrixWorld(true);
    this.applyPoses(ctx);
  }
}

const _up = new THREE.Vector3(0, 1, 0);
const _v2 = new THREE.Vector3();
