// Weather. Clouds close over, it rains, stone and earth turn dark and shine,
// water stands in the hollows, and it dries again. Every surface reads the same
// few numbers (uRain), and a small map of what lies uppermost round the lens
// (uTopMap) says where the rain is let in: under a roof it stays dry.

import * as THREE from 'three';
import { WATER } from '../render/post.js';
import { U, gloom } from '../render/look.js';
import { AIR } from '../fx/particles.js';
import { clamp, damp, lerp, smoothstep } from '../core/math.js';
import { wind } from '../player/soft.js';
import { heightAt } from './terrain.js';
import { HIMALAYA } from './layout.js';

const N = 64, HALF = 31, OPEN = -1e4; // cells of a metre each way
/** What each kind asks for: cloud, rain, thunder, wind. */
export const SKIES = {
  clear: { over: 0, rain: 0, bolt: 0, wind: 1 },
  cloudy: { over: 0.62, rain: 0, bolt: 0, wind: 1.3 },
  drizzle: { over: 0.8, rain: 0.3, bolt: 0, wind: 1.2 },
  rain: { over: 0.95, rain: 0.75, bolt: 0.15, wind: 1.7 },
  storm: { over: 1, rain: 1, bolt: 1, wind: 2.6 },
  thunder: { over: 1, rain: 0, bolt: 0.8, wind: 2.2 }, // dry, and dark
  snow: { over: 0.8, rain: 0.9, bolt: 0, wind: 1.1, snow: 1 },
};

const _a = new THREE.Vector3();
const LIT = /* glsl */ `uniform vec3 uSkyHorizon, uSkyTop, uFogColor; uniform float uFogDensity, uNight;`;

export class Weather {
  constructor(g, { drops = 3000, splashes = 420 } = {}) {
    this.g = g;
    this.kind = 'clear';
    this.over = 0; this.rain = 0; this.wet = 0; this.pool = 0; this.snow = 0; this.white = 0; this.gale = 1;
    this.flash = 0; this.nextBolt = 6; this.rolls = [];
    this.open = 1; // is the lens under the sky, softly
    this.data = new Float32Array(N * N).fill(OPEN);
    this.keys = new Int32Array(N * N * 2).fill(1e9);
    this.map = new THREE.DataTexture(this.data, N, N, THREE.RedFormat, THREE.FloatType);
    this.map.minFilter = this.map.magFilter = THREE.NearestFilter; this.map.needsUpdate = true;
    U.uTopMap.value = this.map;
    this.scan = 0;
    // Cells from the middle outward, so that what is near is known first.
    this.order = [];
    for (let j = -HALF; j <= HALF; j++) for (let i = -HALF; i <= HALF; i++) this.order.push([i, j]);
    this.order.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    this.group = new THREE.Group(); this.group.visible = false;
    g.scene.add(this.group);
    this.group.add((this.fall = this.streaks(drops)), (this.hits = this.splash(splashes)));
    this.bolt = this.lightning(); g.scene.add(this.bolt);
  }

  // ------------------------------------------------------------ what is seen
  base(n, shape) {
    const q = new THREE.PlaneGeometry(1, 1), G = new THREE.InstancedBufferGeometry();
    G.index = q.index; G.setAttribute('position', q.attributes.position); G.setAttribute('uv', q.attributes.uv);
    const s = new Float32Array(n * 4);
    for (let i = 0; i < s.length; i++) s[i] = Math.random();
    G.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4));
    G.instanceCount = n;
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...shape,
      uniforms: { uTime: U.uTime, uTopMap: U.uTopMap, uTopAt: U.uTopAt, uRain: (this.now ??= { value: new THREE.Vector4() }), uSkyHorizon: U.uSkyHorizon, uSkyTop: U.uSkyTop, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity, uNight: U.uNight, uBlow: { value: new THREE.Vector2() }, uSnow: { value: 0 }, uFell: { value: 0 }, uShut: { value: 0 }, uLand: { value: 0 } } });
    const m = new THREE.Mesh(G, mat); m.frustumCulled = false; m.renderOrder = 7; m.layers.set(WATER);
    return m;
  }

  streaks(n) {
    return this.base(n, {
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime, uSnow, uFell, uShut; uniform vec2 uBlow, uTopAt; uniform vec4 uRain; uniform sampler2D uTopMap;
        varying float vA; varying vec2 vUv;
        void main(){
          vUv = uv; vA = 0.;
          gl_Position = vec4(2., 2., 2., 1.);
          if (seed.w > uRain.y) return;
          // A box of air that goes with the lens; what leaves it at one side comes in at the other.
          vec3 box = vec3(21., 14., 21.);
          float speed = mix(9.5 + seed.w * 2.5, 1.1 + seed.w * .7, uSnow);
          vec3 v = vec3(uBlow.x, -1., uBlow.y) * vec3(1., speed, 1.);
          vec3 p = seed.xyz * box + vec3(uBlow.x, -speed, uBlow.y) * uFell;
          p += uSnow * vec3(sin(uTime * .9 + seed.x * 40.), 0., cos(uTime * .8 + seed.z * 40.)) * .5;
          vec3 at = cameraPosition + vec3(0., 2.5, 0.);
          p = mod(p - at, box) - box * .5 + at;
          vec2 d = abs(p.xz - uTopAt);
          if (max(d.x, d.y) < 31.) { float top = texelFetch(uTopMap, ivec2(mod(floor(p.xz), 64.)), 0).r; if (p.y < top) return; }
          if (p.y < 0.) return;
          vec3 to = p - cameraPosition; float far = length(to);
          vec3 dir = normalize(v), side = normalize(cross(dir, to));
          // It falls through the length of its streak while the eye is open.
          // (From under a roof one sees it best, against the dark of the arch.)
          float len = mix(speed * mix(.042, .062, uShut), .0, uSnow), wide = max(mix(.0038, .012 + seed.w * .016, uSnow), far * mix(.0030, .0030, uSnow));
          vec3 up = uSnow > .5 ? normalize(cross(side, to)) * wide : dir * len;
          p += side * position.x * wide * (uSnow > .5 ? 1. : 2.) + up * position.y;
          vA = smoothstep(.5, 1.6, far) * smoothstep(10.5, mix(5., 8.5, uShut), length(to.xz)) * mix(mix(.40, mix(.17, .55, uShut), smoothstep(1.5, 5., far)), .9, uSnow) * min(1., (uRain.y - seed.w) * 8.);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        ${LIT} uniform float uSnow; varying float vA; varying vec2 vUv;
        void main(){
          vec2 q = vUv * 2. - 1.;
          float a = vA * mix((1. - q.x * q.x) * smoothstep(1., .3, abs(q.y)), smoothstep(1., .35, length(q)), uSnow);
          // A drop holds the whole sky, small and upside down.
          vec3 c = mix(uSkyHorizon * 1.55 + .05, vec3(.80, .85, .92) * (dot(uSkyHorizon, vec3(.4)) + .08), uSnow);
          gl_FragColor = vec4(c * a, a);
        }`,
    });
  }

  splash(n) {
    return this.base(n, {
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime, uSnow; uniform vec2 uTopAt; uniform vec4 uRain; uniform sampler2D uTopMap;
        varying float vA, vT; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vUv = uv; vA = 0.; gl_Position = vec4(2., 2., 2., 1.);
          if (seed.w > uRain.y || uSnow > .5) return;
          float k = uTime * (3.2 + seed.z) + seed.x * 17., n = floor(k); vT = fract(k);
          float a = h(vec2(n, seed.x)) * 6.2832, r = sqrt(h(vec2(seed.y, n))) * 13.;
          vec2 at = cameraPosition.xz + vec2(cos(a), sin(a)) * r;
          float top = texelFetch(uTopMap, ivec2(mod(floor(at), 64.)), 0).r;
          if (top < -100. || top > cameraPosition.y + 2.) return;
          vec3 p = vec3(at.x, max(top, 0.) + .01, at.y), to = p - cameraPosition; float far = length(to);
          float size = (.020 + .035 * h(vec2(n, seed.z))) * (.35 + .65 * vT);
          vec3 side = normalize(vec3(to.z, 0., -to.x));
          p += side * position.x * size * 1.7 + vec3(0., (position.y + .5) * size, 0.);
          vA = (1. - vT) * smoothstep(13., 6., far) * smoothstep(.4, 1.2, far) * .6;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        ${LIT} varying float vA, vT; varying vec2 vUv;
        void main(){
          // A crown: thrown up and outward, and fallen in on itself.
          float x = abs(vUv.x * 2. - 1.), y = vUv.y, arc = .25 + .75 * sqrt(max(0., 1. - pow(x - .62, 2.) * 7.));
          float a = smoothstep(.22, .0, abs(y - arc * (1. - vT * .5))) * smoothstep(1., .75, x) + smoothstep(.16, .0, y) * smoothstep(1., .4, x) * .7;
          a *= vA; vec3 c = uSkyHorizon * 1.15 + .04;
          gl_FragColor = vec4(c * a, a);
        }`,
    });
  }

  lightning() {
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 6 * 180), 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 10, 14), toneMapped: false, fog: false, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    m.frustumCulled = false; m.visible = false; m.layers.set(WATER); m.renderOrder = -1;
    return m;
  }

  /** A bolt from the cloud to the ground, `far` metres off; forked. */
  strike(far = 700 + Math.random() * 1900, turn = null) {
    const C = this.g.camera, a = turn ?? Math.atan2(C.getWorldDirection(new THREE.Vector3()).x, C.getWorldDirection(new THREE.Vector3()).z) + (Math.random() - 0.5) * 2.2;
    const x = C.position.x + Math.sin(a) * far, z = C.position.z + Math.cos(a) * far, sx = Math.cos(a), sz = -Math.sin(a);
    const P = this.bolt.geometry.attributes.position; let n = 0;
    const seg = (ax, ay, bx, by, w) => {
      if (n + 6 > P.count) return;
      for (const [u, y, s] of [[ax, ay, -w], [ax, ay, w], [bx, by, -w], [bx, by, -w], [ax, ay, w], [bx, by, w]]) P.setXYZ(n++, x + sx * (u + s), y, z + sz * (u + s));
    };
    const run = (u, y, to, w, lean) => {
      while (y > to && n < P.count) {
        const d = 18 + Math.random() * 34, v = u + (Math.random() - 0.5) * d * 1.5 + lean * d;
        seg(u, y, v, y - d, w); u = v; y -= d;
        if (w > 0.8 * far * 0.0009 && Math.random() < 0.13) run(u, y, Math.max(to, y - 160 - Math.random() * 260), w * 0.45, (Math.random() - 0.5) * 1.6);
      }
    };
    run((Math.random() - 0.5) * 200, 980, Math.max(0, heightAt(x, z)), far * 0.0011, (Math.random() - 0.5) * 0.3);
    P.needsUpdate = true; this.bolt.geometry.setDrawRange(0, n);
    this.flash = 1; this.lit = 0.34; this.again = 0.09 + Math.random() * 0.08;
    this.rolls.push({ t: Math.min(9, far / 340), gain: clamp(1.25 - far / 3200, 0.3, 1), rate: 0.8 + Math.random() * 0.35 });
  }

  /** Fewer drops for a slower machine. */
  tier({ drops, splashes }) { this.fall.geometry.instanceCount = Math.min(drops, this.fall.geometry.attributes.seed.count); this.hits.geometry.instanceCount = Math.min(splashes, this.hits.geometry.attributes.seed.count); }

  // ------------------------------------------------------------ what it does
  /** Let it be so: at once, or as weather comes. */
  set(kind, now = false) {
    this.kind = SKIES[kind] ? kind : 'clear';
    if (!now) return;
    const S = SKIES[this.kind];
    this.over = S.over; this.rain = S.rain; this.snow = S.snow ? 1 : 0; this.gale = S.wind;
    this.wet = S.rain && !S.snow ? 1 : 0; this.pool = this.wet * S.rain; this.white = S.rain * this.snow; this.nextBolt = 3 + Math.random() * 5; this.rolls.length = 0; this.flash = 0; this.bow = 0;
    this.apply();
  }

  /** Does the sky reach down to here? */
  sees(x, y, z) {
    const i = Math.floor(x), j = Math.floor(z), k = (((j % N) + N) % N) * N + (((i % N) + N) % N);
    return !(this.keys[k * 2] === i && this.keys[k * 2 + 1] === j) || this.data[k] < y;
  }

  /** What lies uppermost round the lens, looked up a few places at a time. */
  survey(at, budget) {
    const cx = Math.floor(at.x), cz = Math.floor(at.z), C = this.g.world.collider;
    U.uTopAt.value.set(cx + 0.5, cz + 0.5);
    if (cx !== this.cx || cz !== this.cz) { this.cx = cx; this.cz = cz; this.scan = 0; }
    // After a cut the lens is somewhere else, and must know at once what is roofed.
    if (Math.hypot(cx - (this.lx ?? 1e9), cz - (this.lz ?? 1e9)) > 6) budget = Math.max(budget, 1000);
    this.lx = cx; this.lz = cz;
    let looked = 0;
    while (this.scan < this.order.length && budget > 0 && looked++ < 1400) {
      const [di, dj] = this.order[this.scan++], i = cx + di, j = cz + dj, k = (((j % N) + N) % N) * N + (((i % N) + N) % N);
      if (this.keys[k * 2] === i && this.keys[k * 2 + 1] === j) continue;
      this.keys[k * 2] = i; this.keys[k * 2 + 1] = j;
      this.data[k] = Math.max(heightAt(i + 0.5, j + 0.5), C.floorAt(i + 0.5, j + 0.5, 1e4));
      budget--; this.stale = true;
    }
    if (this.stale) { this.stale = false; this.map.needsUpdate = true; }
  }

  /** Oil lamps set on the ground go out in the rain, and are lit again when it is over. */
  douse(dt) {
    if ((this.douseT = (this.douseT ?? 0) - dt) > 0) return;
    this.douseT = 0.4;
    const L = this.g.world.lamps, c = this.g.camera.position, wet = U.uRain.value.y > 0.25, dry = U.uRain.value.y < 0.02;
    if ((!wet && !this.doused) || !L) return;
    this.doused = false;
    for (const l of L) {
      if (l.damp && dry) { l.damp = false; if (!l.out) this.g.loose.flame(l, _a.set(l.x, l.y, l.z), l.s); } else if (l.damp) this.doused = true;
      else if (wet && !l.out && l.mesh && Math.abs(l.x - c.x) < 30 && Math.abs(l.z - c.z) < 30 && l.y - heightAt(l.x, l.z) < 1 && this.sees(l.x, l.y + 0.4, l.z)) { l.damp = this.doused = true; this.g.loose.flame(l, _a.set(l.x, l.y, l.z), 0); if (Math.hypot(l.x - c.x, l.z - c.z) < 18) this.g.fx.spawn('smoke', l.x, l.y + 0.1, l.z, 0.2, 0.7, -0.3, 1.4, 0.18, 1.5); }
    }
  }

  update(dt) {
    this.douse(dt);
    const g = this.g, S = SKIES[this.kind], cam = g.camera.position;
    const step = (v, to, up, down) => (v < to ? Math.min(to, v + dt / up) : Math.max(to, v - dt / down));
    this.over = step(this.over, S.over, 26, 34);
    // It does not rain before the clouds have closed.
    this.rain = step(this.rain, this.over > 0.55 * S.over + 0.1 ? S.rain : 0, 14, 11);
    this.gale = step(this.gale, S.wind, 9, 14);
    // On the Himālaya it falls as snow.
    if (S.rain > 0) this.snow = S.snow || (cam.z < HIMALAYA.z0 - 250 && cam.z > -6350 && cam.y > 90) ? 1 : 0;
    const wets = this.rain * (1 - this.snow), was = this.wet;
    this.wet = wets > 0.03 ? Math.min(1, this.wet + dt * (0.03 + wets * 0.09)) : Math.max(0, this.wet - dt / (70 + 90 * this.over));
    this.pool = wets > 0.2 ? Math.min(1, this.pool + dt * wets * 0.022) : Math.max(0, this.pool - dt / 170);
    this.white = this.rain * this.snow > 0.1 ? Math.min(1, this.white + dt * this.rain / 55) : Math.max(0, this.white - dt / 90);
    // Sun on the last of the rain, low enough, and opposite to it: a bow.
    const elev = U.uSunDir.value.y;
    const bow = (this.wet > 0.25 && this.rain < 0.3 && wets < 0.3 && was >= this.wet ? 1 : 0) * smoothstep(0.75, 0.35, this.over) * smoothstep(0.02, 0.1, elev) * smoothstep(0.66, 0.5, elev);
    this.bow = damp(this.bow ?? 0, bow, 0.35, dt);

    if (S.bolt && this.over > 0.8 && !g.film?.on) {
      this.nextBolt -= dt * (0.35 + S.bolt);
      if (this.nextBolt < 0) { this.nextBolt = 7 + Math.random() * 15; this.strike(); }
    }
    this.flash = Math.max(0, this.flash - dt * 5.5);
    if (this.again > 0 && (this.again -= dt) <= 0) this.flash = 0.8;
    this.lit = Math.max(0, (this.lit ?? 0) - dt);
    this.bolt.visible = this.lit > 0 && this.flash > 0.12;
    for (const r of this.rolls) if ((r.t -= dt) <= 0) { g.audio.play('thunder', r.gain, r.rate); r.done = true; }
    this.rolls = this.rolls.filter((r) => !r.done);

    if (this.rain > 0.01 || this.wet > 0.01 || this.white > 0.01) this.survey(cam, 150);
    const y = cam.y, sees = this.sees(cam.x, y, cam.z) && U.uIndoors.value !== 1;
    this.open = damp(this.open, sees ? 1 : 0, 4, dt);
    this.apply(dt);
  }

  apply(dt = 0) {
    const falling = this.rain > 0.01;
    U.uRain.value.set(this.wet, this.rain * (1 - this.snow), this.pool, this.over);
    U.uWhite.value = this.white;
    U.uBow.value = this.bow ?? 0;
    U.uGale.value = this.gale;
    U.uCloudWind.value.z = lerp(0.42, 1.0, this.over);
    gloom.k = this.over; gloom.rain = this.rain; gloom.flash = this.flash;
    AIR.uWind.value.set(2.4 * this.gale, 0, -6 * this.gale);
    wind.set(0.6, 0, 0.35).multiplyScalar(1 + 0.9 * (this.gale - 1));
    this.group.visible = falling;
    if (!falling) return;
    this.fell = ((this.fell ?? 0) + dt) % 4000;
    const u = this.fall.material.uniforms, bx = 0.75 * this.gale, bz = -1.5 * this.gale;
    u.uFell.value = this.fell; u.uShut.value = 1 - this.open; u.uSnow.value = this.snow; u.uBlow.value.set(bx, bz);
    this.now.value.set(0, this.rain, 0, 0); // snow counts here; what the ground is told of is only water
    this.hits.material.uniforms.uSnow.value = this.snow;
    this.hits.visible = this.snow < 0.5;
  }
}
