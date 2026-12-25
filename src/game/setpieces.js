// The sea crossing's three trials, and the rings that mark a flight path.
//   Maināka: a golden-peaked mountain bursts from the sea in your path.
//   Surasa: a cavernous mouth "set with rows of fierce teeth" rises and
//     widens; shrink to the size of a thumb and pass through.
//   Simhika: she seizes your shadow on the water; dive into her mouth.
// All are modelled in Blender (scripts/blender/world/beasts.py, parts.py).

import * as THREE from 'three';
import { U } from '../render/look.js';
import { WATER } from '../render/post.js';
import { NOISE_GLSL } from '../render/sky.js';
import { assets } from '../world/assets.js';
import { damp, smoothstep } from '../core/math.js';
import { heightAt } from '../world/terrain.js';
import { MAINAKA, SURASA, SIMHIKA } from '../world/layout.js';

const _v = new THREE.Vector3();

/** A model from the beasts file; those named *_eyes burn with their own light. */
function model(name, color = null) {
  const mesh = new THREE.Mesh(assets.beasts.get(name), color ? new THREE.MeshBasicMaterial({ vertexColors: true, color, toneMapped: false }) : assets.mats.beast);
  mesh.castShadow = !color;
  mesh.receiveShadow = !color;
  return mesh;
}

// ---------------------------------------------------------------- rings
export class Rings {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.geo = assets.parts.get('ring');
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 0.7), transparent: true, opacity: 0.85, depthWrite: false });
    this.next = 0;
    this.list = [];
  }

  /**
   * points: [{p: Vector3, r}] in order. Whatever course is asked for, every
   * ring hangs clear of the land and the sea, and so does the way between
   * one ring and the next.
   */
  set(points) {
    this.clear();
    const land = (x, z) => Math.max(0, heightAt(x, z));
    const lift = (pt) => {
      let floor = -Infinity;
      for (let a = 0; a < 12; a++) for (const k of [0, 0.55, 1.1]) {
        const x = pt.p.x + Math.cos(a * Math.PI / 6) * pt.r * k, z = pt.p.z + Math.sin(a * Math.PI / 6) * pt.r * k;
        floor = Math.max(floor, land(x, z));
      }
      pt.p.y = Math.max(pt.p.y, floor + pt.r * 1.1 + 8);
    };
    points.forEach(lift);
    for (let pass = 0; pass < 6; pass++) for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1];
      for (let k = 1; k < 24; k++) {
        const t = k / 24, need = land(a.p.x + (b.p.x - a.p.x) * t, a.p.z + (b.p.z - a.p.z) * t) + 14 - (a.p.y + (b.p.y - a.p.y) * t);
        // The nearer ring takes most of the rise.
        if (need > 0) { a.p.y += need * (1 - t) * 1.2; b.p.y += need * t * 1.2; }
      }
    }
    points.forEach((pt, i) => {
      const m = new THREE.Mesh(this.geo, this.mat.clone());
      m.layers.set(WATER);
      m.renderOrder = 4;
      m.position.copy(pt.p);
      m.scale.setScalar(pt.r);
      const nxt = points[i + 1]?.p ?? pt.p.clone().add(_v.subVectors(pt.p, points[i - 1]?.p ?? pt.p));
      m.lookAt(nxt);
      this.group.add(m);
      this.list.push({ mesh: m, p: pt.p.clone(), r: pt.r, n: new THREE.Vector3().subVectors(nxt, pt.p).normalize(), done: false });
    });
    this.next = 0;
  }

  clear() {
    for (const r of this.list) this.group.remove(r.mesh);
    this.list.length = 0;
    this.next = 0;
  }

  get target() { return this.list[this.next]?.p ?? null; }
  get remaining() { return this.list.length - this.next; }

  /** Returns true when the player passed the next ring this tick, or flew on through a later one. */
  update(dt, prev, pos, time) {
    let passed = false;
    this.list.forEach((r, i) => {
      const on = i === this.next;
      r.mesh.material.opacity = r.done ? Math.max(0, r.mesh.material.opacity - dt * 2) : on ? 0.95 : i < this.next + 4 ? 0.4 : 0.12;
      r.mesh.rotation.z += dt * (on ? 1.2 : 0.3);
      const s = r.r * (on ? 1 + 0.04 * Math.sin(time * 6) : 1);
      r.mesh.scale.setScalar(s);
    });
    for (let i = this.next; i < Math.min(this.list.length, this.next + 3); i++) {
      const r = this.list[i], d = pos.distanceTo(r.p);
      const a = _v.subVectors(prev, r.p).dot(r.n), b = _v.subVectors(pos, r.p).dot(r.n);
      if (!((a < 0 && b >= 0 && d < r.r * 1.35) || d < r.r * 0.6)) continue;
      while (this.next <= i) this.list[this.next++].done = true;
      passed = true;
      break;
    }
    return passed;
  }
}

// ---------------------------------------------------------------- Maināka
// A mountain with golden peaks, raised from below the sea. Its mesh is a square
// grid, so the ground under him is read from the very triangles drawn.
const MAI_R = 170, MAI_N = 112;

export class Mainaka {
  constructor(scene) {
    this.mesh = model('mainaka');
    const p = this.mesh.geometry.attributes.position, w = MAI_N + 1;
    this.H = new Float32Array(w * w).fill(-80);
    let top = 0;
    for (let i = 0; i < p.count; i++) {
      const ix = Math.round(((p.getX(i) + MAI_R) / (2 * MAI_R)) * MAI_N), iz = Math.round(((p.getZ(i) + MAI_R) / (2 * MAI_R)) * MAI_N);
      this.H[iz * w + ix] = p.getY(i);
      top = Math.max(top, p.getY(i));
    }
    this.top = top;
    this.mesh.position.set(MAINAKA.x, -top - 20, MAINAKA.z);
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.rise = 0;
    this.active = false;
    this.peak = new THREE.Vector3(MAINAKA.x + 18, 0, MAINAKA.z - 10);
  }

  /** Height of the mountain at a point measured from its middle. */
  height(x, z) {
    const w = MAI_N + 1, u = ((x + MAI_R) / (2 * MAI_R)) * MAI_N, v = ((z + MAI_R) / (2 * MAI_R)) * MAI_N;
    if (u < 0 || v < 0 || u >= MAI_N || v >= MAI_N) return -80;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, H = this.H, k = j * w + i;
    const h00 = H[k], h11 = H[k + w + 1];
    return a > b ? h00 + a * (H[k + 1] - h00) + b * (h11 - H[k + 1]) : h00 + b * (H[k + w] - h00) + a * (h11 - H[k + w]);
  }

  start() { this.active = true; this.rise = 0; this.mesh.visible = true; this.mesh.position.y = -this.top - 20; }
  stop() { this.active = false; this.mesh.visible = false; }

  update(dt, player, fx) {
    if (!this.active) return;
    const d = Math.hypot(player.pos.x - MAINAKA.x, player.pos.z - MAINAKA.z);
    if (d < 1100) this.rise = Math.min(1, this.rise + dt / 6);
    const base = -this.top - 20 + (this.top + 60) * smoothstep(0, 1, this.rise);
    if (this.rise > 0 && this.rise < 1) {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, r = MAI_R * (0.55 + Math.random() * 0.4);
        fx.spawn('splash', MAINAKA.x + Math.cos(a) * r, 1, MAINAKA.z + Math.sin(a) * r, Math.cos(a) * 8, 18 + Math.random() * 18, Math.sin(a) * 8, 2.5, 9, 1.5);
      }
    }
    this.mesh.position.y = base;
    this.peak.y = base + this.height(18, -10) + 4;
    // Solid ground: lift the player out of the mountain and turn what is
    // left of his speed along the slope.
    const lx = player.pos.x - MAINAKA.x, lz = player.pos.z - MAINAKA.z;
    const gy = base + this.height(lx, lz);
    if (player.pos.y < gy + 0.5 && d < MAI_R) {
      player.pos.y = gy + 0.5;
      const e = 2;
      _v.set(this.height(lx - e, lz) - this.height(lx + e, lz), 2 * e, this.height(lx, lz - e) - this.height(lx, lz + e)).normalize();
      const vn = player.vel.dot(_v);
      if (vn < 0) player.vel.addScaledVector(_v, -vn);
      if (player.mode === 'fly' && player.vel.y < 4) player.vel.y = 4;
    }
  }
}

// The whirlpool's water: dark glass drawn down in spirals of torn foam.
function whirlMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vP, vW, vN;
      void main() {
        vP = position;
        vN = normalize(mat3(modelMatrix) * normal);
        vW = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uFogDensity;
      uniform vec3 uSkyHorizon, uSkyTop, uSunColor, uFogColor, uSunDir, uMoonDir;
      varying vec3 vP, vW, vN;
      ${NOISE_GLSL}
      void main() {
        float r = length(vP.xz), a = atan(vP.z, vP.x);
        float k = clamp(r / 74., 0., 1.);
        // Coordinates that wind tighter toward the heart and slide inward.
        float wind = a + 5.5 * log(max(r, 2.)) + uTime * .35;
        vec2 q = vec2(cos(wind), sin(wind)) * 2.2;
        float n = fbm3(vec3(q, r * .10 + uTime * .8));
        float fine = fbm3(vec3(q * 3.5, r * .35 + uTime * 1.6));
        float arms = sin(wind * 5. + n * 3.5) * .5 + .5;
        float foam = smoothstep(.62, .98, arms * .7 + fine * .55) * (.35 + .65 * k);
        foam = max(foam, .7 * smoothstep(.95, 1.02, k + (fine - .5) * .12));
        vec3 N = normalize(vN * sign(vN.y + 1e-4) + vec3(n - .5, 0., fine - .5) * .7);
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1. - max(dot(N, V), 0.), 4.) * .7 + .05;
        vec3 body = mix(vec3(.004, .016, .03), vec3(.015, .14, .19), k * k) * mix(1., .4, uNight);
        vec3 col = mix(body, mix(uSkyHorizon, uSkyTop, .4), fres * (.3 + .7 * k));
        vec3 L = normalize(mix(uSunDir, uMoonDir, uNight));
        col += uSunColor * pow(max(dot(N, normalize(L + V)), 0.), 120.) * 1.5;
        col = mix(col, mix(vec3(.86, .92, .92), vec3(.30, .36, .50), uNight) * (.35 + .65 * k), foam * .85);
        col = mix(col, uFogColor, 1. - exp(-length(vW - cameraPosition) * uFogDensity * .7));
        gl_FragColor = vec4(col, 1.);
      }`,
  });
}

// ---------------------------------------------------------------- Surasa
const TALL = 60; // how many times a woman's size she is

export class Surasa {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.add(model('surasa'), model('surasa_eyes', new THREE.Color(3.2, 2.6, 1.6)));
    this.group.visible = false;
    scene.add(this.group);
    // Her own form: a woman to the waist in the sea, seven hoods above her.
    this.nagas = new THREE.Group();
    this.nagas.add(model('nagas'), model('nagas_eyes', new THREE.Color(3.0, 2.4, 1.2)));
    this.nagas.visible = false; this.nagas.scale.setScalar(TALL);
    scene.add(this.nagas);
    this.she = null; this.up = 0; // how far out of the sea she is, 0..1
    this.active = false;
    this.size = 0;
    this.want = 30;
    this.centre = new THREE.Vector3(SURASA.x, 60, SURASA.z);
    this.passed = false;
    this.bounces = 0;
  }

  /** She comes in her own form, facing north to where he comes from. */
  come(g, yaw = Math.PI) {
    this.yaw = yaw; this.leaving = null;
    this.she ??= g.cast.add('surasa', { at: new THREE.Vector3(SURASA.x, 0, SURASA.z), yaw, scale: TALL, name: 'Surasā', peace: true });
    if (!this.she) return;
    this.she.behave = 'ride'; this.she.step = 'idle';
    this.group.visible = this.active = false;
    this.stand(0, 0);
  }
  stand(up, time) {
    const n = this.she, k = this.up = up;
    this.nagas.visible = k > 0.001 && !!n;
    if (!n) return;
    const y = -0.86 * TALL - (1 - k) * 1.75 * TALL + Math.sin(time * 0.7) * 0.6;
    n.pos.set(SURASA.x, y, SURASA.z); n.yaw = this.yaw;
    n.root.position.copy(n.pos); n.root.rotation.set(0, n.yaw, 0);
    this.nagas.position.copy(n.pos); this.nagas.rotation.set(Math.sin(time * 0.9) * 0.012, n.yaw, Math.sin(time * 0.6) * 0.02);
  }
  /** Back under the water, in her own time. */
  leave(g) { if (this.she) this.leaving = g; }
  go(g) { if (this.she && g.cast.list.includes(this.she)) g.cast.remove(this.she); this.she = null; this.nagas.visible = false; this.up = 0; }

  start() { this.active = true; this.size = 0; this.want = 30; this.passed = false; this.bounces = 0; this.faced = false; this.group.visible = true; }
  stop() { this.active = false; this.group.visible = false; }

  update(dt, player, prev, time) {
    if (this.leaving) { this.stand(Math.max(0, this.up - dt * 0.3), time); if (this.up <= 0) { this.go(this.leaving); this.leaving = null; } }
    else if (this.she) this.stand(this.up, time);
    if (!this.active) return null;
    let ev = null;
    const d = player.pos.distanceTo(this.centre);
    if (d < 900) this.size = damp(this.size, this.want, 1.2, dt);
    // "She then expanded her mouth to twenty miles": she widens as you come.
    if (d < 400 && !this.passed) this.want = 55 + 10 * Math.sin(time * 0.8);
    const s = this.size;
    this.group.position.copy(this.centre);
    this.group.position.y = 60 - (1 - s / 55) * 60;
    this.group.scale.setScalar(Math.max(0.01, s));
    // Face the player while far; hold still once he commits to the pass.
    if (d > 260 || !this.faced) {
      this.group.lookAt(player.pos.x, this.group.position.y, player.pos.z);
      this.faced = d <= 260;
    }
    // Crossing the mouth plane.
    const n = _v.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    const a = n.dot(new THREE.Vector3().subVectors(prev, this.group.position));
    const b = n.dot(new THREE.Vector3().subVectors(player.pos, this.group.position));
    const radial = new THREE.Vector3().subVectors(player.pos, this.group.position).addScaledVector(n, -b).length();
    if (a > 0 && b <= 0 && radial < s * 1.3 && !this.passed) {
      if (player.size < 0.5 && radial < s * 0.85) {
        this.passed = true;
        ev = 'through';
        this.want = 0;
      } else {
        // Too large: the jaws close on you and spit you back.
        player.vel.reflect(n).multiplyScalar(0.6);
        player.vel.addScaledVector(n, 30);
        player.pos.addScaledVector(n, 4);
        this.faced = false;
        this.bounces++;
        ev = 'bounce';
      }
    }
    if (this.passed && this.size < 0.5) this.stop();
    return ev;
  }
}

// ---------------------------------------------------------------- Simhika
export class Simhika {
  constructor(scene) {
    this.group = new THREE.Group();
    // The whirlpool turns; she waits at its heart, jaws open to the sky.
    this.whirl = model('whirl');
    this.whirl.material = whirlMaterial();
    this.whirl.castShadow = false;
    this.group.add(this.whirl, model('simhika'), model('simhika_eyes', new THREE.Color(2.6, 1.1, 0.8)));
    this.group.position.set(SIMHIKA.x, 0.5, SIMHIKA.z);
    this.group.visible = false;
    scene.add(this.group);
    this.active = false;
    this.grip = 0;
    this.burst = false;
    this.mouth = new THREE.Vector3(SIMHIKA.x, -10, SIMHIKA.z);
  }

  start() { this.active = true; this.grip = 0; this.burst = false; this.group.visible = true; this.group.scale.setScalar(0.01); }
  stop(m) { this.active = false; this.group.visible = false; U.uWhirl.value.z = 0; if (m) { m.pull = null; m.shadowGrabbed = 0; } }

  update(dt, m, fx) {
    if (!this.active) return null;
    let ev = null;
    const d = Math.hypot(m.pos.x - SIMHIKA.x, m.pos.z - SIMHIKA.z);
    this.whirl.rotation.y -= dt * 0.8;
    U.uWhirl.value.set(SIMHIKA.x, SIMHIKA.z, 74 * this.group.scale.x);
    if (!this.burst) {
      // Her power reaches up to the shadow on the water.
      if (d < 420 && this.grip === 0) { this.grip = 0.01; ev = 'seize'; }
      if (this.grip > 0) {
        this.grip = Math.min(1, this.grip + dt * 0.6);
        this.group.scale.setScalar(damp(this.group.scale.x, 1, 2, dt));
        m.shadowGrabbed = this.grip;
        m.pull = { x: SIMHIKA.x, y: -20, z: SIMHIKA.z, force: 30 * this.grip, drag: 0.5 * this.grip };
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 60;
          fx.spawn('splash', SIMHIKA.x + Math.cos(a) * r, 1, SIMHIKA.z + Math.sin(a) * r, -Math.sin(a) * 10, 4 + Math.random() * 6, Math.cos(a) * 10, 1.5, 4, 1);
        }
        if (m.pos.distanceTo(this.mouth) < 22 || (d < 26 && m.pos.y < 6)) {
          this.burst = true;
          ev = 'burst';
          m.pull = null;
          m.shadowGrabbed = 0;
          m.pos.set(SIMHIKA.x + 30, 4, SIMHIKA.z + 30);
          m.vel.set(20, 50, 40);
          fx.burst('splash', m.pos, 120, 30, 2.5, 8, 1);
          fx.burst('spark', m.pos, 80, 40, 1.2, 0.8, 1);
        }
      }
    } else {
      this.group.scale.setScalar(damp(this.group.scale.x, 0.01, 1.5, dt));
      if (this.group.scale.x < 0.03) this.stop(m);
    }
    return ev;
  }
}
