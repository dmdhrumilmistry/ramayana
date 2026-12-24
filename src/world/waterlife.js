// How the life of the waters is drawn: swimmers posed in the vertex shader,
// and beds of plants (the reef, the lotus colonies) drawn only round the
// camera, near ones finely and far ones lightly. The models are made in
// Blender by scripts/blender/world/waterlife.py.

import * as THREE from 'three';
import { paint } from '../render/paint.js';
import { U } from '../render/look.js';
import { loadGLB } from '../player/character.js';

const models = new Map(); // name -> { near, far }

export async function loadWaterlife(url) {
  const gltf = await loadGLB(url, true);
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const s = o.geometry, n = s.attributes.position.count, g = new THREE.BufferGeometry();
    const wide = (a, k) => { const out = new Float32Array(n * k); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = a.getComponent(i, j); return new THREE.BufferAttribute(out, k); };
    g.setAttribute('position', wide(s.attributes.position, 3));
    g.setAttribute('normal', wide(s.attributes.normal, 3));
    g.setAttribute('color', wide(s.attributes.color, 3));
    const r = new Float32Array(n * 4), a = s.attributes.uv, b = s.attributes.uv1;
    for (let i = 0; i < n; i++) { r[i * 4] = Math.round(a.getX(i) * 16); r[i * 4 + 1] = a.getY(i); r[i * 4 + 2] = b.getX(i); r[i * 4 + 3] = b.getY(i); }
    g.setAttribute('rig', new THREE.BufferAttribute(r, 4));
    g.setIndex(s.index);
    g.applyMatrix4(o.matrixWorld);
    const [name, far] = o.name.split('_');
    if (!models.has(name)) models.set(name, {});
    models.get(name)[far ? 'far' : 'near'] = g;
  });
  return models;
}

/** The parts of a geometry, shared, with room for attributes of its own. */
function shared(src) {
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a);
  g.setIndex(src.index);
  return g;
}

/** Colour and shine from the vertices; `thin` lets light through from behind. */
function skinned(mat, key, head, pose, { rough = 'mix(.72, .14, vRig.w)', thin = '0.', uniforms = {} } = {}) {
  paint(mat, { surface: 'beast' });
  const inner = mat.onBeforeCompile, k = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh) => {
    inner(sh);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'varying vec4 vRig;\n' + head + 'void main() {')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n vRig = rig; vec3 posed = position; { ${pose} }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = posed;');
    sh.fragmentShader = 'varying vec4 vRig;\n' + sh.fragmentShader.replace(/vRough = -1\.;/, `vRough = ${rough}; vThin = ${thin};`);
  };
  mat.customProgramCacheKey = () => key + k();
  return mat;
}

// -- swimmers ---------------------------------------------------------------------------------

const GAIT = { fish: 0, dolphin: 1, ray: 2, turtle: 3, shark: 4, croc: 5 };
const SWIM = /* glsl */ `
attribute vec4 rig;   // part, along the body, out along the fin, gloss
attribute vec4 aSwim; // phase, how hard, bend to one side, bend up or down
uniform float uGait, uLong;
void swim(inout vec3 p, inout vec3 n){
  float s = rig.y, o = rig.z, ph = aSwim.x, a = aSwim.y, side = p.x > 0. ? 1. : -1.;
  int part = int(rig.x + .5);
  // The wave that drives it runs down the body and grows towards the tail.
  float k = uGait == 0. ? 5.2 : uGait == 4. ? 6.0 : 4.4, w = ph - s * k;
  float grow = .10 - .28 * s + 1.18 * s * s, dgrow = -.28 + 2.36 * s;
  float amp = uLong * a * (uGait == 0. ? .085 : uGait == 4. ? .10 : uGait == 1. ? .085 : uGait == 5. ? .09 : 0.);
  float off = amp * grow * sin(w), d = -amp * (dgrow * sin(w) - grow * k * cos(w)) / uLong;
  if (part == 1) {
    if (uGait == 3.) { // the turtle rows with its paddles as with wings
      float f = sin(ph - o * .9) * (.62 * a + .06) + .05; p.y += abs(p.x) * f * o; p.z += o * uLong * .10 * cos(ph) * a; n.x -= side * f * .7; n = normalize(n);
    } else { // fins that steer and hold it still
      float f = sin(ph * .7 + side) * (uGait == 0. ? .55 : .10); p.y += o * f * abs(p.x) * .8; p.x += side * o * f * .02 * uLong;
    }
  }
  if (uGait == 2.) {
    float up = o * o * (2.6 - 1.6 * o), beat = sin(ph - o * 1.5 + s * .7);
    p.y += uLong * .26 * up * beat * (.35 + .65 * a); p.x *= 1. - .10 * o * abs(beat);
    n.x -= side * beat * o * .9; n = normalize(n);
  }
  if (uGait == 1.) { p.y += off; n.z -= n.y * d; } else if (uGait != 2. && uGait != 3.) { p.x += off; n.z -= n.x * d; }
  // It bends into its turns.
  float b = s - .35; p.x += aSwim.z * uLong * b * abs(b); p.y += aSwim.w * uLong * b * abs(b); n.z += (n.x * aSwim.z + n.y * aSwim.w) * 2. * abs(b);
  n = normalize(n);
}
`;

/** Instances of one kind of swimmer, fine or light. */
export class Swimmers {
  constructor(name, max, { gait = 'fish', long = 1, far = false, shadow = false } = {}) {
    const src = models.get(name), g = shared((far && src.far) || src.near);
    this.max = max;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSwim', this.a);
    const mat = skinned(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: name === 'sardine' ? 0.55 : 0.05, side: THREE.DoubleSide, envMapIntensity: 1.6 }), 'swim-', SWIM, 'swim(posed, objectNormal);',
      { uniforms: { uGait: { value: GAIT[gait] }, uLong: { value: long } } });
    const m = (this.mesh = new THREE.InstancedMesh(g, mat, max));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.castShadow = shadow;
    m.count = 0;
    m.name = 'swim-' + name;
  }

  begin() { this.mesh.count = 0; }

  put(matrix, tint, phase, hard, bend, lift) {
    const i = this.mesh.count;
    if (i >= this.max) return;
    this.mesh.setMatrixAt(i, matrix);
    this.mesh.setColorAt(i, tint);
    this.a.setXYZW(i, phase, hard, bend, lift);
    this.mesh.count = i + 1;
  }

  end() {
    const m = this.mesh;
    m.visible = m.count > 0;
    if (m.visible) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = this.a.needsUpdate = true;
  }
}

// -- beds of plants --------------------------------------------------------------------------

export const uOpen = { value: 1 }; // the lotus: 1 by day, 0 closed for the night

const BED = /* glsl */ `
attribute vec4 rig; attribute float aLevel; // how high its water stands
uniform float uReach, uOpen, uSwell; uniform vec3 uPlayer;
void bed(inout vec3 p, inout vec3 n){
  vec4 at = instanceMatrix[3];
  float id = fract(at.x * 7.13 + at.z * 3.71), t = uTime;
  mat3 M = mat3(instanceMatrix);
  #ifdef LOTUS
    if (rig.x > .5 && rig.x < 1.5) {
      // Each petal is hinged at the cup, and they close one row over another.
      float b = rig.y * 6.2831853, open = NIGHT > 0. ? 1. - uOpen * .72 : uOpen;
      open = clamp(open * 1.25 - id * .25, 0., 1.);
      float f = rig.z * 1.6 * (1. - open) + .02 * sin(t * 1.3 + b * 3. + id * 9.);
      vec2 d = vec2(sin(b), -cos(b)); float r = dot(p.xz, d) - .030, h = p.y - .036, s = sin(f), c = cos(f);
      p.xz += d * (r * c - h * s - r); p.y = .036 + r * s + h * c;
      float nr = dot(n.xz, d); n.xz += d * (nr * c - n.y * s - nr); n.y = nr * s + n.y * c;
    }
    // On the water it rides the ripples; on its stem it nods in the wind.
    float tall = smoothstep(.12, .4, at.y - aLevel), top = smoothstep(-1.4, 0., p.y);
    vec3 w = vec3(sin(t * 1.1 + at.x * .4 + id * 6.) * .05, 0., cos(t * .9 + at.z * .37 + id * 4.) * .04) * tall * top;
    w.y = (1. - tall) * .012 * sin(t * 1.4 + at.x * .9 + at.z * .7);
    n = normalize(n + vec3(sin(t * 1.2 + at.x), 0., cos(t * 1.1 + at.z)) * .05);
    // Whoever wades through pushes it aside.
    vec2 push = at.xz - uPlayer.xz; float near = smoothstep(1.5, .3, length(push)) * step(abs(at.y - uPlayer.y - .8), 2.6);
    w.xz += normalize(push + .001) * near * (.35 + .3 * tall) * top; w.y -= near * .10 * tall * top;
  #else
    float k = rig.y * uSwell;
    vec3 w = vec3(sin(t * .9 + at.x * .22 + rig.y * 1.6) + .4 * sin(t * 2.1 + id * 6. + rig.y * 3.), 0., .6 * cos(t * .7 + at.z * .25 + rig.y * 1.3)) * k * .11;
    vec2 push = at.xz - uPlayer.xz; float near = smoothstep(1.4, .2, length(push)) * step(abs(at.y - uPlayer.y), 2.5);
    w.xz += normalize(push + .001) * near * min(k, 1.) * .5;
    w.y = -dot(w.xz, w.xz) * .35;
  #endif
  float far = distance(at.xz, cameraPosition.xz) / uReach;
  p *= smoothstep(1., .84, far + id * .2);
  vec3 q = vec3(dot(M[0], w) / dot(M[0], M[0]), dot(M[1], w) / dot(M[1], M[1]), dot(M[2], w) / dot(M[2], M[2]));
  p += q;
}
`;

const NIGHT = { lily: 1 };

/**
 * Plants standing in cells about the camera. `cells(i, j)` gives a cell's
 * plants once, as { kind: Float32Array of 12 (basis x y z, place) and 3 (tint) each }.
 */
export class Beds {
  constructor(kinds, cells, { cell, reach, near, lotus = false, caps = {} }) {
    this.cells = cells;
    this.cell = cell;
    this.cache = new Map();
    this.uReach = { value: reach };
    this.near = near;
    this.group = new THREE.Group();
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.kinds = {};
    for (const kind of kinds) {
      const src = models.get(kind), [cn, cf] = caps[kind] ?? [40, 400];
      const make = (geo, max) => {
        const Mat = lotus || kind === 'oyster' ? THREE.MeshStandardMaterial : THREE.MeshLambertMaterial;
        const mat = new Mat({ vertexColors: true, side: THREE.DoubleSide });
        const head = (lotus ? `#define LOTUS\n#define NIGHT ${NIGHT[kind] ? '1.' : '0.'}\n` : '') + BED;
        skinned(mat, `bed-${lotus ? 'l' : 'r'}${NIGHT[kind] ?? 0}-`, head, 'bed(posed, objectNormal);',
          { rough: lotus ? '(vRig.x > .5 && vRig.x < 1.5) ? .58 : mix(.62, .10, vRig.w)' : 'mix(.85, .12, vRig.w)', thin: lotus ? '(vRig.x > .5 && vRig.x < 1.5) ? .30 + .65 * vRig.w : .35' : '.25',
            uniforms: { uReach: this.uReach, uOpen, uSwell: { value: 1 }, uPlayer: U.uPlayer } });
        const own = shared(geo), level = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
        level.setUsage(THREE.DynamicDrawUsage);
        own.setAttribute('aLevel', level);
        const im = new THREE.InstancedMesh(own, mat, max);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
        im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.receiveShadow = true;
        im.count = 0;
        im.name = 'bed-' + kind;
        this.group.add(im);
        return im;
      };
      this.kinds[kind] = { fine: make(src.near, cn), light: make(src.far, cf) };
    }
  }

  setReach(reach, near) { this.uReach.value = reach; this.near = near; this.at.set(1e9, 0, 0); }

  get(i, j) {
    const key = i + ',' + j;
    let c = this.cache.get(key);
    if (!c) {
      if (this.cache.size > 900) for (const k of [...this.cache.keys()].slice(0, 300)) this.cache.delete(k);
      this.cache.set(key, (c = this.cells(i, j)));
    }
    return c;
  }

  update(cam, on = true) {
    this.group.visible = on;
    if (!on || this.at.distanceToSquared(cam) < 6) return;
    this.at.copy(cam);
    const R = this.uReach.value, C = this.cell, n = Math.ceil(R / C), ci = Math.floor(cam.x / C), cj = Math.floor(cam.z / C), near2 = this.near * this.near;
    for (const k of Object.values(this.kinds)) k.fine.count = k.light.count = 0;
    // Nearest cells first, so that if there is ever no room it is far off.
    if (this.rings !== n) {
      this.rings = n; this.order = [];
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) <= n + 0.5) this.order.push([i, j]);
      this.order.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    }
    for (const [di, dj] of this.order) {
      const c = this.get(ci + di, cj + dj);
      if (!c) continue;
      for (const kind in c) {
        const k = this.kinds[kind], a = c[kind];
        for (let o = 0; o < a.length; o += 16) {
          const dx = a[o + 9] - cam.x, dy = a[o + 10] - cam.y, dz = a[o + 11] - cam.z, d2 = dx * dx + dz * dz;
          if (d2 > R * R) continue;
          let im = d2 + dy * dy < near2 ? k.fine : k.light;
          if (im.count >= im.instanceMatrix.count) { im = k.light; if (im.count >= im.instanceMatrix.count) continue; }
          im.geometry.attributes.aLevel.array[im.count] = a[o + 15];
          const e = im.count++ * 16, M = im.instanceMatrix.array, T = im.instanceColor.array;
          M[e] = a[o]; M[e + 1] = a[o + 1]; M[e + 2] = a[o + 2]; M[e + 3] = 0;
          M[e + 4] = a[o + 3]; M[e + 5] = a[o + 4]; M[e + 6] = a[o + 5]; M[e + 7] = 0;
          M[e + 8] = a[o + 6]; M[e + 9] = a[o + 7]; M[e + 10] = a[o + 8]; M[e + 11] = 0;
          M[e + 12] = a[o + 9]; M[e + 13] = a[o + 10]; M[e + 14] = a[o + 11]; M[e + 15] = 1;
          const q = (e / 16) * 3;
          T[q] = a[o + 12]; T[q + 1] = a[o + 13]; T[q + 2] = a[o + 14];
        }
      }
    }
    for (const k of Object.values(this.kinds)) for (const im of [k.fine, k.light]) {
      im.visible = im.count > 0;
      if (!im.visible) continue;
      im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, im.count * 16);
      im.instanceColor.clearUpdateRanges(); im.instanceColor.addUpdateRange(0, im.count * 3);
      im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = im.geometry.attributes.aLevel.needsUpdate = true;
    }
  }
}

/** Collects a cell's plants: put(kind, x, y, z, yaw, size, tint, tilt). */
export function bedList() {
  const out = {};
  return {
    put(kind, x, y, z, yaw, s, [r, g, b] = [1, 1, 1], { tall = 1, level = 0, tx = 0, tz = 0 } = {}) {
      const c = Math.cos(yaw) * s, n = Math.sin(yaw) * s;
      // Leaning by (tx, tz): the up axis tilts and the flat ones go with it.
      (out[kind] ??= []).push(c, -(c * tx - n * tz), -n, tx * s * tall, s * tall, tz * s * tall, n, -(n * tx + c * tz), c, x, y, z, r, g, b, level);
    },
    done() { for (const k in out) out[k] = Float32Array.from(out[k]); return out; },
  };
}
