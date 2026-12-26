// One herd of one kind of animal: a single instanced mesh, posed in the vertex
// shader. The models (scripts/blender/world/animals.py) mark each point with
// the joint it follows; each animal hands over its stride, the set of its neck
// and how it holds itself, and the legs, ears, tail, trunk and wings follow.

import * as THREE from 'three';
import { paint } from '../render/paint.js';
import { loadGLB } from '../player/character.js';

const RIG = /* glsl */ `
attribute vec4 rig;     // part, first joint, second joint, mask
attribute vec4 aStride; // phase, length of step, neck down, head down
attribute vec4 aHold;   // neck aside, running, young, lying
attribute vec4 aLife;   // own time, trunk curl, how far wings beat, wings let down
uniform vec3 jFront, jHind; uniform vec2 jNeck, jHead, jTail, jTrunk; uniform vec3 jEar, jHorn; uniform vec4 jWing; uniform float jLegs, jBig;
varying vec3 vRest; varying float vMask;
void turnX(inout vec3 p, inout vec3 n, vec2 c, float a){ // c = (z, y)
  float s = sin(a), k = cos(a); vec2 q = p.yz - c.yx;
  p.yz = vec2(q.x * k - q.y * s, q.x * s + q.y * k) + c.yx;
  n.yz = vec2(n.y * k - n.z * s, n.y * s + n.z * k);
}
void turnY(inout vec3 p, inout vec3 n, vec2 c, float a){ // c = (x, z)
  float s = sin(a), k = cos(a); vec2 q = p.xz - c;
  p.xz = vec2(q.x * k + q.y * s, -q.x * s + q.y * k) + c;
  n.xz = vec2(n.x * k + n.z * s, -n.x * s + n.z * k);
}
void turnZ(inout vec3 p, inout vec3 n, vec2 c, float a){ // c = (x, y)
  float s = sin(a), k = cos(a); vec2 q = p.xy - c;
  p.xy = vec2(q.x * k - q.y * s, q.x * s + q.y * k) + c;
  n.xy = vec2(n.x * k - n.y * s, n.x * s + n.y * k);
}
void creature(inout vec3 p, inout vec3 n){
  vRest = p; vMask = rig.w;
  int part = int(rig.x + .5);
  float w1 = rig.y, w2 = rig.z, t = aLife.x, side = p.x > 0. ? 1. : -1., lie = aHold.w;
  if (part >= 1 && part <= 4) {
    bool front = part <= 2, left = part == 1 || part == 3;
    float walk = front ? (left ? .25 : .75) : (left ? 0. : .5);
    float run = front ? (left ? .52 : .64) : (left ? 0. : .10);
    if (jLegs < 3.) walk = run = left ? 0. : .5;
    float ph = 6.2832 * (aStride.x + mix(walk, run, aHold.y));
    float s = sin(ph), up = max(0., cos(ph)); up *= up;
    vec3 J = front ? jFront : jHind;
    float hip = -s * aStride.y - (front ? 0. : up * aStride.y * .35);
    float knee = up * min(aStride.y * 3.2, 1.5) * (front || jLegs < 3. ? 1. : -.75);
    if (jLegs < 3.) knee = up * min(aStride.y * 2., 1.2);
    vMask = 0.;
    if (lie > 0.) {
      hip = mix(hip, front ? -1.20 : -1.25, lie); knee = mix(knee, front ? 2.75 : -.15, lie);
      p.x += side * w1 * lie * (front ? .06 : .07) * J.y;
    }
    turnX(p, n, vec2(J.x, J.z), knee * w2);
    turnX(p, n, J.xy, hip * w1);
  } else if (part == 5 || part == 7 || part == 8 || part == 9 || part == 12) {
    if (part == 9) { p = mix(p, vec3(side * jHorn.x, jHorn.z, jHorn.y), aHold.z * .97); w1 = w2 = 1.; vMask = 0.; }
    if (part == 7 || part == 8) {
      if (jBig > .5) turnY(p, n, vec2(side * jEar.x, jEar.y), -side * w1 * (.18 + .22 * sin(t * 1.7) + .10 * sin(t * .43)));
      else { float f = pow(max(0., sin(t * .9 + side * .7)), 24.); turnZ(p, n, vec2(side * jEar.x, jEar.z), side * (.10 * sin(t * .7) + f * .7 * sin(t * 21.))); }
      w1 = w2 = 1.;
    }
    if (part == 12) {
      // The trunk curls along its length, and swings.
      turnZ(p, n, vec2(0., jTrunk.y), w2 * .22 * sin(t * .8));
      turnX(p, n, jTrunk, w2 * (.12 * sin(t * .55) - aLife.y));
      w1 = w2 = 1.;
    }
    p.yz += (p.yz - jHead.yx) * w2 * aHold.z * .16; // the young have large heads
    turnX(p, n, jHead, aStride.w * w2);
    turnY(p, n, vec2(0., jHead.x), aHold.x * .5 * w2);
    p.yz += normalize(jHead.yx - jNeck.yx) * w1 * max(aStride.z, 0.) * .15 * length(jHead - jNeck);
    turnY(p, n, vec2(0., jNeck.x), aHold.x * .5 * w1);
    turnX(p, n, jNeck, aStride.z * w1);
  } else if (part == 6) {
    float sw = pow(max(0., sin(t * .37)), 3.);
    if (jLegs > 3.) { turnZ(p, n, vec2(0., jTail.y), w1 * (.10 * sin(t * 1.3) + .75 * sw * sin(t * 4.2))); turnX(p, n, jTail, w1 * aHold.y * .9); }
    else turnY(p, n, vec2(0., jTail.x), w1 * (.05 * sin(t * .8) - aHold.x * .3));
  } else if (part == 10 || part == 11) {
    float beat = sin(t * 11.) * aLife.z, up = .10 + .62 * beat - 1.28 * aLife.w, tip = .55 * cos(t * 11.) * aLife.z - .10 + 1.0 * aLife.w;
    turnZ(p, n, vec2(side * jWing.z, jWing.w), side * tip * w2);
    turnZ(p, n, vec2(side * jWing.x, jWing.y), side * up * w1);
  }
  // The back rises and dips with the stride.
  p.y += jFront.y * aStride.y * (.05 * cos(12.5664 * aStride.x) + aHold.y * .10 * sin(6.2832 * aStride.x)) - lie * jFront.y * .59;
  if (aHold.y > 0. && jLegs > 3.) turnX(p, n, vec2(0., jFront.y), aHold.y * aStride.y * .14 * cos(6.2832 * aStride.x));
}
`;

const HIDE = /* glsl */ `
  {
    diffuseColor.rgb *= vColor.rgb;
    // Short hair lying back along the body, where it is near enough to see.
    float near = 1. - smoothstep(.0018, .006, length(fwidth(vRest)));
    if (near > 0. && jBig < .5) {
      float h = hair(vRest * vec3(420., 420., 90.)) * .6 + hair(vRest * vec3(900., 900., 200.)) * .4;
      diffuseColor.rgb *= 1. + (h - .5) * .5 * near;
    }
    if (jBig > .5) { // cracks and dust of an elephant's skin
      float h = hair(vRest * vec3(46., 60., 46.)), k = hair(vRest * vec3(120., 95., 120.));
      diffuseColor.rgb *= 1. - .30 * (1. - smoothstep(.0, .12, abs(h - .5))) * smoothstep(.02, .004, length(fwidth(vRest))) + (k - .5) * .22;
    }
    float eye = step(.52, vMask), spot = min(vMask * 2., 1.) * (1. - eye);
    if (spot > .02) {
      // Rows of white spots.
      vec2 q = vec2(vRest.z * 15., vRest.y * 17.); q.x += step(1., mod(q.y, 2.)) * .5;
      vec2 c = floor(q), f = fract(q) - .5 - (vec2(hair(vec3(c, 1.) * 7.), hair(vec3(c, 5.) * 7.)) - .5) * .5;
      float r = length(f), w = fwidth(r) + .03;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .78, .66), (1. - smoothstep(.20 - w, .20 + w, r)) * spot);
    }
    vPatternGlow = vec3(0.);
    vRough = eye > .5 ? .06 : -1.;
  }
`;
const HAIR = /* glsl */ `
varying vec3 vRest; varying float vMask; uniform float jBig;
float hash3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float hair(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

const kinds = new Map();
/** Load the models once: name -> { near, far, rig }. */
export async function loadCreatures(url) {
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
    const k = kinds.get(name) ?? {};
    k[far ? 'far' : 'near'] = g;
    k.rig = { ...o.userData };
    kinds.set(name, k);
  });
  return kinds;
}

const v2 = (a) => new THREE.Vector2(a?.[0] ?? 0, a?.[1] ?? 0), v3 = (a) => new THREE.Vector3(a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0);

/** An instanced mesh of one kind, with room for `max`. */
export class Herd {
  constructor(name, max, { far = false } = {}) {
    const k = kinds.get(name), R = k.rig;
    const g = new THREE.BufferGeometry(), src = (far && k.far) || k.near;
    for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a);
    g.setIndex(src.index);
    this.data = ['aStride', 'aHold', 'aLife'].map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, a);
      return a;
    });
    const own = {
      jFront: { value: v3(R.front) }, jHind: { value: v3(R.hind) }, jNeck: { value: v2(R.neck) }, jHead: { value: v2(R.head) }, jTail: { value: v2(R.tail) },
      jTrunk: { value: v2(R.trunk) }, jEar: { value: v3(R.ear) }, jHorn: { value: v3(R.horn) }, jWing: { value: new THREE.Vector4(...(R.wing ?? [0, 0, 0, 0])) },
      jLegs: { value: R.legs ?? 4 }, jBig: { value: name === 'elephant' ? 1 : 0 },
    };
    const sheen = { peacock: 0.35, swan: 0.6, bird: 0.7, vulture: 0.62, elephant: 0.85 }[name] ?? 0.68;
    const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: sheen, metalness: name === 'peacock' ? 0.35 : 0, side: name === 'peacock' || name === 'vulture' || name === 'garuda' ? THREE.DoubleSide : THREE.FrontSide }), { surface: 'beast' });
    const inner = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    mat.onBeforeCompile = (sh) => {
      inner(sh);
      Object.assign(sh.uniforms, own);
      sh.vertexShader = RIG + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 posed = position; creature(posed, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = posed;');
      sh.fragmentShader = HAIR + sh.fragmentShader.replace(/diffuseColor\.rgb \*= vColor\.rgb;\s*vPatternGlow = vec3\(0\.\);\s*vRough = -1\.;/, HIDE);
    };
    mat.customProgramCacheKey = () => 'creature-' + key();
    const m = (this.mesh = new THREE.InstancedMesh(g, mat, max));
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, own);
      sh.vertexShader = RIG + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, nn = vec3(0., 1., 0.); creature(transformed, nn);');
    };
    depth.customProgramCacheKey = () => 'creature-depth';
    m.customDepthMaterial = depth;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    m.name = 'herd-' + name;
    this.max = max;
  }

  begin() { this.mesh.count = 0; }

  /** Draw one: its matrix, colour, and the three sets of four (see RIG). */
  put(matrix, tint, stride, hold, life) {
    const i = this.mesh.count;
    if (i >= this.max) return;
    this.mesh.setMatrixAt(i, matrix);
    this.mesh.setColorAt(i, tint);
    this.data[0].setXYZW(i, ...stride); this.data[1].setXYZW(i, ...hold); this.data[2].setXYZW(i, ...life);
    this.mesh.count = i + 1;
  }

  end() {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
    for (const a of this.data) a.needsUpdate = true;
  }
}
