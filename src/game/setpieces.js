// The sea crossing's three trials, and the rings that mark a flight path.
//   Maināka: a golden-peaked mountain bursts from the sea in your path.
//   Surasa: a cavernous mouth "set with rows of fierce teeth" rises and
//     widens; shrink to the size of a thumb and pass through.
//   Simhika: she seizes your shadow on the water; dive into her mouth.

import * as THREE from 'three';
import { painted } from '../render/paint.js';
import { damp, smoothstep, makeNoise2, fbm } from '../core/math.js';
import { MAINAKA, SURASA, SIMHIKA } from '../world/layout.js';

const _v = new THREE.Vector3();

// ---------------------------------------------------------------- rings
export class Rings {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.geo = new THREE.TorusGeometry(1, 0.06, 8, 48);
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 0.7), transparent: true, opacity: 0.85, depthWrite: false });
    this.next = 0;
    this.list = [];
  }

  /** points: [{p: Vector3, r}] in order. */
  set(points) {
    this.clear();
    points.forEach((pt, i) => {
      const m = new THREE.Mesh(this.geo, this.mat.clone());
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

  /** Returns true when the player passed the next ring this tick. */
  update(dt, prev, pos, time) {
    let passed = false;
    this.list.forEach((r, i) => {
      const on = i === this.next;
      r.mesh.material.opacity = r.done ? Math.max(0, r.mesh.material.opacity - dt * 2) : on ? 0.95 : i < this.next + 4 ? 0.4 : 0.12;
      r.mesh.rotation.z += dt * (on ? 1.2 : 0.3);
      const s = r.r * (on ? 1 + 0.04 * Math.sin(time * 6) : 1);
      r.mesh.scale.setScalar(s);
    });
    const r = this.list[this.next];
    if (!r) return false;
    const a = _v.subVectors(prev, r.p).dot(r.n), b = new THREE.Vector3().subVectors(pos, r.p).dot(r.n);
    const within = pos.distanceTo(r.p) < r.r * 1.35;
    if ((a < 0 && b >= 0 && within) || pos.distanceTo(r.p) < r.r * 0.6) {
      r.done = true;
      this.next++;
      passed = true;
    }
    return passed;
  }
}

// ---------------------------------------------------------------- Maināka
// A heightfield mountain with three golden peaks, raised from below the sea.
const MAI_R = 170, MAI_H = 240;
const maiNoise = makeNoise2(31);
function mainakaHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r > MAI_R) return -40;
  const t = 1 - r / MAI_R;
  let h = MAI_H * Math.pow(t, 1.6);
  h += fbm(maiNoise, x * 0.02, z * 0.02, 4) * 30 * t;
  h += Math.abs(maiNoise(x * 0.045, z * 0.045)) * -18 * t;
  for (const [px, pz, ph] of [[18, -10, 40], [-40, 30, 22], [35, 45, 16]]) {
    const d = Math.hypot(x - px, z - pz);
    h += ph * Math.max(0, 1 - d / 38) ** 2;
  }
  return h - 40 * (1 - t) ** 3;
}

export class Mainaka {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(MAI_R * 2, MAI_R * 2, 110, 110);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    let top = 0;
    for (let i = 0; i < p.count; i++) top = Math.max(top, mainakaHeight(p.getX(i), p.getZ(i)));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const h = mainakaHeight(x, z);
      p.setY(i, h);
      // Golden peaks above green and grey flanks, wet dark rock at the foot.
      const k = h / top;
      const gold = smoothstep(0.7, 0.86, k + fbm(maiNoise, x * 0.05, z * 0.05, 2) * 0.06);
      const green = smoothstep(0.15, 0.35, k) * (1 - gold);
      const c = [0.26, 0.24, 0.22];
      c[0] += green * -0.08 + gold * 0.75; c[1] += green * 0.1 + gold * 0.45; c[2] += green * -0.08 + gold * 0.02;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.top = top;
    this.mesh = new THREE.Mesh(g, painted({ vertexColors: true, roughness: 0.55, metalness: 0.3 }, { pattern: 'earth', ink: 0.9 }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.position.set(MAINAKA.x, -top - 20, MAINAKA.z);
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.rise = 0;
    this.active = false;
    this.peak = new THREE.Vector3(MAINAKA.x + 18, 0, MAINAKA.z - 10);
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
    this.peak.y = base + mainakaHeight(18, -10) + 4;
    // Solid ground: lift the player out of the mountain.
    const lx = player.pos.x - MAINAKA.x, lz = player.pos.z - MAINAKA.z;
    const gy = base + mainakaHeight(lx, lz);
    if (player.pos.y < gy + 0.5 && d < MAI_R) {
      player.pos.y = gy + 0.5;
      if (player.vel.y < 0) player.vel.y = player.mode === 'fly' ? 8 : 0;
    }
  }
}

// ---------------------------------------------------------------- Surasa
export class Surasa {
  constructor(scene) {
    this.group = new THREE.Group();
    const flesh = painted({ color: 0x2c1630, roughness: 0.5, metalness: 0.1, emissive: 0x120208 }, { pattern: 'skin', ink: 1 });
    const scale = painted({ color: 0x1b3a36, roughness: 0.4, metalness: 0.4 }, { pattern: 'leaf', ink: 1 });
    const ivory = painted({ color: 0xf1e6cc, roughness: 0.35, emissive: 0x201810 }, { pattern: 'none', ink: 0.8 });
    // The lips: a thick torus, the throat behind it a dark funnel.
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.22, 16, 64), scale);
    const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.05, 2.4, 48, 1, true), flesh);
    throat.material.side = THREE.DoubleSide;
    throat.rotation.x = Math.PI / 2;
    throat.position.z = -1.2;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.5, 0.4) }));
    glow.position.z = -2.3;
    this.group.add(lip, throat, glow);
    // Rows of fierce teeth.
    const tooth = new THREE.ConeGeometry(0.06, 0.32, 6);
    tooth.rotateX(Math.PI / 2);
    for (let row = 0; row < 2; row++) {
      const n = 34 - row * 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + row * 0.05;
        const t = new THREE.Mesh(tooth, ivory);
        const rr = 0.92 - row * 0.14;
        t.position.set(Math.cos(a) * rr, Math.sin(a) * rr, -0.1 - row * 0.3);
        t.lookAt(0, 0, -0.6 - row * 0.3);
        t.scale.setScalar(1 - row * 0.25);
        this.group.add(t);
      }
    }
    // Eyes above the jaws.
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.4) }));
      e.position.set(s * 0.55, 1.35, 0.2);
      this.group.add(e);
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.group.visible = false;
    scene.add(this.group);
    this.active = false;
    this.size = 0;
    this.want = 30;
    this.centre = new THREE.Vector3(SURASA.x, 60, SURASA.z);
    this.passed = false;
    this.bounces = 0;
  }

  start() { this.active = true; this.size = 0; this.want = 30; this.passed = false; this.bounces = 0; this.faced = false; this.group.visible = true; }
  stop() { this.active = false; this.group.visible = false; }

  update(dt, player, prev, time) {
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
    // A whirl in the sea: a dark funnel with spiral foam, a maw at its heart.
    const g = new THREE.CylinderGeometry(70, 4, 50, 64, 12, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = (y + 25) / 50;
      const a = Math.atan2(z, x) + (1 - t) * 3;
      const r = Math.hypot(x, z);
      p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
    }
    g.computeVertexNormals();
    g.translate(0, -25, 0);
    this.mat = painted({ color: 0x0c1a24, roughness: 0.15, metalness: 0.5, emissive: 0x050208, side: THREE.DoubleSide }, { pattern: 'water', ink: 1 });
    const funnel = new THREE.Mesh(g, this.mat);
    const maw = new THREE.Mesh(new THREE.CircleGeometry(12, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.2, 0.15) }));
    maw.rotation.x = -Math.PI / 2;
    maw.position.y = -46;
    this.group.add(funnel, maw);
    this.group.position.set(SIMHIKA.x, 0.5, SIMHIKA.z);
    this.group.visible = false;
    scene.add(this.group);
    this.active = false;
    this.grip = 0;
    this.burst = false;
    this.mouth = new THREE.Vector3(SIMHIKA.x, -10, SIMHIKA.z);
  }

  start() { this.active = true; this.grip = 0; this.burst = false; this.group.visible = true; this.group.scale.setScalar(0.01); }
  stop(m) { this.active = false; this.group.visible = false; if (m) { m.pull = null; m.shadowGrabbed = 0; } }

  update(dt, m, fx) {
    if (!this.active) return null;
    let ev = null;
    const d = Math.hypot(m.pos.x - SIMHIKA.x, m.pos.z - SIMHIKA.z);
    this.group.rotation.y += dt * 0.8;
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
