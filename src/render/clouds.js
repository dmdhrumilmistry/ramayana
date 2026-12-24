// Clouds with a body. A slab of air is marched from below through a tiling
// sheet of noise, with the sun's way through it at every step, and laid into a
// picture of the whole sky. The picture is painted a strip a frame, so it costs
// next to nothing; the dome (sky.js) and the shadows on the land (paint.js)
// read what is needed from it and from the sheet.

import * as THREE from 'three';
import { U } from './look.js';

export const CLOUD = { lo: 900, hi: 1750, wide: 5200 }; // metres: foot, crown, and how far the sheet reaches before it repeats

/** Shared by the march and the shadows: how thick it is over a place. */
export const CLOUD_GLSL = /* glsl */ `
uniform sampler2D uCloudSheet;
uniform vec4 uCloudWind; // drift x, z; how much of the sky is covered; unused
float cloudBody(vec2 q, float lod){
  vec4 s = textureLod(uCloudSheet, q / ${CLOUD.wide.toFixed(1)} + uCloudWind.xy, lod);
  float open = textureLod(uCloudSheet, q / ${(CLOUD.wide * 4.7).toFixed(1)} + uCloudWind.xy * .4 + .31, 0.).r;
  return s.r * .78 + s.g * .22 + (open - .5) * .55 - 1. + uCloudWind.z;
}
`;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const SHEET = /* glsl */ `
varying vec2 vUv;
vec2 h2(vec2 p, float n){ p = mod(p, n); vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float val(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 a = h2(i, n) * 2. - 1., b = h2(i + vec2(1, 0), n) * 2. - 1., c = h2(i + vec2(0, 1), n) * 2. - 1., d = h2(i + 1., n) * 2. - 1.; vec2 g = fract(p);
  return .5 + .7 * mix(mix(dot(a, g), dot(b, g - vec2(1, 0)), f.x), mix(dot(c, g - vec2(0, 1)), dot(d, g - 1.), f.x), f.y); }
float cell(vec2 p, float n){ vec2 i = floor(p), f = fract(p); float m = 1.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), q = o + h2(i + o, n) - f; m = min(m, dot(q, q)); } return 1. - sqrt(m); }
void main(){
  float a = 0., k = .5, n = 5., wsum = 0.;
  for (int i = 0; i < 5; i++) { a += k * val(vUv * n + float(i) * 3.7, n); wsum += k; k *= .5; n *= 2.; }
  a /= wsum;
  float w1 = cell(vUv * 9., 9.) * .6 + cell(vUv * 18., 18.) * .28 + cell(vUv * 36., 36.) * .12;
  float w2 = cell(vUv * 24., 24.) * .55 + cell(vUv * 48., 48.) * .30 + cell(vUv * 96., 96.) * .15;
  float big = clamp((a - .28) * 2.0, 0., 1.);
  gl_FragColor = vec4(mix(big, sqrt(big * w1), .55), w1, w2, a);
}`;

// The picture: straight up in the middle, the horizon round the rim.
const MARCH = /* glsl */ `
varying vec2 vUv;
uniform vec3 uEye, uKeyDir;
uniform float uSteps;
${CLOUD_GLSL}
const float LO = ${CLOUD.lo.toFixed(1)}, HI = ${CLOUD.hi.toFixed(1)};
float gap; // metres between one step and the next: nothing finer is to be seen
float thick(vec3 p, bool fine){
  float h = (p.y - LO) / (HI - LO);
  if (h < 0. || h > 1.) return 0.;
  float b = cloudBody(p.xz, max(0., log2(gap / 14.)));
  // Flat below, heaped above: the taller the thicker its body stands.
  float d = b - h * h * .62 - smoothstep(.10, .0, h) * .30;
  if (d <= -.12) return 0.;
  if (fine) {
    vec4 e = textureLod(uCloudSheet, p.xz / 760. + vec2(h * .31, -h * .23) + uCloudWind.xy * 3., max(0., log2(gap / 2.2)));
    vec4 e2 = textureLod(uCloudSheet, p.zx / 1500. + vec2(-h * .27, h * .39), max(0., log2(gap / 4.4)));
    d -= (1. - e.b) * .20 * (.4 + h) + (1. - e2.g) * .16;
    d += .10;
  }
  return clamp(d * 4.2, 0., 1.);
}
void main(){
  vec2 q = vUv * 2. - 1.;
  float r = length(q);
  if (r > 1.02) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  float up = max(.012, cos(min(r, 1.) * 1.5708));
  vec3 d = vec3(r > 1e-4 ? q / r : vec2(0.), up).xzy; d.xz *= sqrt(1. - up * up);
  // The earth is round: far off the slab comes down to the horizon.
  float bend = 1. / (d.y + .035);
  float t0 = (LO - uEye.y) * bend, t1 = (HI - uEye.y) * bend;
  if (t0 < 0. || t0 > 26000.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  t1 = min(t1, t0 + 5200.);
  float n = uSteps, dt = (t1 - t0) / n, T = 1., sun = 0., amb = 0.;
  vec3 L = normalize(vec3(uKeyDir.x, max(uKeyDir.y, .10), uKeyDir.z));
  gap = dt;
  for (float i = 0.; i < n; i++) {
    float t = t0 + (i + .5) * dt, h = (t - t0) / ((HI - uEye.y) * bend - t0);
    vec3 p = vec3(uEye.x + d.x * t, LO + h * (HI - LO), uEye.z + d.z * t);
    float a = thick(p, true);
    if (a <= .001) continue;
    // How much cloud lies between this and the sun.
    float s = 0.;
    s += thick(p + L * 45., true) * 60.; s += thick(p + L * 130., false) * 110.; s += thick(p + L * 300., false) * 190.;
    float lit = mix(exp(-s * .016), exp(-s * .0042) * .55, .42);
    lit *= 1. - .55 * exp(-a * 5.); // the thin edge toward him is darker than the heap behind it
    float sig = a * .0125, tr = exp(-sig * dt);
    sun += T * (1. - tr) * lit; amb += T * (1. - tr) * (.34 + .66 * h);
    T *= tr;
    if (T < .012) { T = 0.; break; }
  }
  // Far cloud is lost in the haze.
  float haze = exp(-t0 * .000075) * smoothstep(1.0, .955, r);
  gl_FragColor = vec4(sun * haze, amb * haze, 0., mix(1., T, haze));
}`;

export class Clouds {
  constructor(renderer, size = 1024, steps = 28) {
    this.renderer = renderer;
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const flat = { depthTest: false, depthWrite: false, vertexShader: VERT };
    const sheet = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    this.draw(new THREE.ShaderMaterial({ ...flat, fragmentShader: SHEET }), sheet);
    U.uCloudSheet.value = sheet.texture;
    this.sky = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.HalfFloatType });
    this.eye = { value: new THREE.Vector3() };
    this.march = new THREE.ShaderMaterial({ ...flat, fragmentShader: MARCH, uniforms: { uCloudSheet: U.uCloudSheet, uCloudWind: U.uCloudWind, uKeyDir: U.uKeyDir, uEye: this.eye, uSteps: { value: steps } } });
    this.size = size;
    this.strips = 16; this.next = 0;
    U.uCloudSky.value = this.sky.texture;
  }

  draw(mat, target) {
    const r = this.renderer, was = r.getRenderTarget();
    this.quad.material = mat;
    r.setRenderTarget(target); r.render(this.scene, this.cam); r.setRenderTarget(was);
  }

  /** The whole sky at once (`all`), or the next strip of it. */
  update(eye, all = false) {
    const w = U.uCloudWind.value, t = U.uTime.value;
    w.x = t * 0.0011; w.y = t * 0.0004;
    this.eye.value.set(eye.x, Math.min(eye.y, CLOUD.lo - 120), eye.z);
    // Carried off elsewhere, or the sun put in another place: all of it anew.
    (this.was ??= { eye: new THREE.Vector3(1e9, 0, 0), key: new THREE.Vector3() });
    if (this.was.eye.distanceTo(this.eye.value) > 60 || this.was.key.dot(U.uKeyDir.value) < 0.9995) all = true;
    this.was.eye.copy(this.eye.value); this.was.key.copy(U.uKeyDir.value);
    const s = this.sky, n = this.strips, h = this.size / n;
    if (!all) { s.scissorTest = true; s.scissor.set(0, this.next * h, this.size, h); this.next = (this.next + 5) % n; }
    const auto = this.renderer.autoClear; this.renderer.autoClear = false;
    this.draw(this.march, s);
    this.renderer.autoClear = auto;
    s.scissorTest = false;
  }
}
