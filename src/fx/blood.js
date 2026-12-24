// Blood: a spray that flies and falls, and the stains it leaves where it lands.
// Stains lie on the ground they fell on, spread for a moment, darken as they
// dry and fade out. All of it can be turned off in the pause menu.

import * as THREE from 'three';

const MAX = 90, CELLS = 4;

/** Four splashes in one sheet: a pool with fingers, and drops flung from it. */
function sheet() {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  const R = S / CELLS;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < CELLS * CELLS; k++) {
    const cx = (k % CELLS + 0.5) * R, cy = (Math.floor(k / CELLS) + 0.5) * R;
    const blob = (x, y, r, rough) => {
      g.beginPath();
      const n = 30, w = [rnd() * 6, rnd() * 6, rnd() * 6];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * 6.2832, q = r * (1 + rough * (0.5 * Math.sin(a * 3 + w[0]) + 0.35 * Math.sin(a * 5 + w[1]) + 0.3 * Math.sin(a * 9 + w[2])));
        g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      g.fill();
    };
    blob(cx, cy, R * (0.12 + 0.09 * rnd()), 0.28);
    for (let i = 0; i < 13; i++) {
      const a = rnd() * 6.2832, d = R * (0.16 + 0.27 * rnd() ** 0.8), r = R * 0.034 * (1 - d / R) * (0.4 + rnd());
      blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0.15);
      if (rnd() < 0.5) { // a finger drawn out toward the drop
        g.beginPath(); g.moveTo(cx + Math.cos(a + 0.12) * R * 0.1, cy + Math.sin(a + 0.12) * R * 0.1);
        g.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); g.lineTo(cx + Math.cos(a - 0.12) * R * 0.1, cy + Math.sin(a - 0.12) * R * 0.1); g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export class Blood {
  /** ground(x, z, y): the height underfoot. */
  constructor(scene, fx, ground, normal) {
    this.fx = fx; this.ground = ground; this.normal = normal;
    this.on = localStorage.getItem('sundara.blood') !== 'off';
    this.share = 1; // fewer drops on small machines
    this.next = 0;
    this.live = [];
    this.falling = [];
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); // strength, dryness
    geo.setAttribute('aCell', this.cell);
    geo.setAttribute('aLook', this.look);
    const mat = new THREE.MeshStandardMaterial({ alphaMap: sheet(), color: 0xffffff, transparent: true, depthWrite: false, roughness: 0.3, envMapIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aCell; attribute vec2 aLook; varying vec2 vLook;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vAlphaMapUv = (uv + vec2(mod(aCell, ${CELLS}.), floor(aCell / ${CELLS}.))) / ${CELLS}.; vLook = aLook;`);
      sh.fragmentShader = 'varying vec2 vLook;\n' + sh.fragmentShader
        .replace('#include <alphamap_fragment>', `float thick = texture2D(alphaMap, vAlphaMapUv).g;
          diffuseColor.a *= smoothstep(.25, .75, thick) * vLook.x;
          diffuseColor.rgb = mix(vec3(.17, .004, .005), vec3(.055, .008, .006), vLook.y);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.34, .9, vLook.y);');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, none);
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  set(on) { this.on = on; localStorage.setItem('sundara.blood', on ? 'on' : 'off'); if (!on) this.clear(); }

  /** A blow at p drives blood along dir. k: 0 a scratch, 1 a crushing hit. */
  spray(p, dir, k, size = 1) {
    if (!this.on) return;
    const n = Math.round((10 + 34 * k) * this.share);
    for (let i = 0; i < n; i++) {
      const v = (1.2 + 5.5 * k) * (0.25 + Math.random()), w = 0.9 + 1.6 * k;
      const vx = dir.x * v + (Math.random() - 0.5) * w * 2, vy = 0.8 + dir.y * v + Math.random() * (1.5 + 2.4 * k), vz = dir.z * v + (Math.random() - 0.5) * w * 2;
      this.fx.spawn('blood', p.x, p.y, p.z, vx, vy, vz, 0.55 + Math.random() * 0.45, (0.018 + 0.05 * Math.random() ** 2.5) * size, 0);
      // Some of the drops are followed down to where they land.
      if (i % 5 === 0) this.fall(p, vx, vy, vz, (0.16 + 0.34 * Math.random() * (0.4 + k)) * size);
    }
    // A mist that hangs for a moment.
    for (let i = 0; i < 2 + 4 * k; i++) this.fx.spawn('mist', p.x, p.y, p.z, dir.x * (1 + 2 * k) + Math.random() - 0.5, 0.4 + Math.random() * 0.5, dir.z * (1 + 2 * k) + Math.random() - 0.5, 0.22 + 0.2 * Math.random(), (0.12 + 0.16 * k) * size, 1.6);
  }

  fall(p, vx, vy, vz, size) {
    let t = 0.4;
    for (let i = 0; i < 3; i++) {
      const y = this.ground(p.x + vx * t, p.z + vz * t, p.y + 0.5);
      t = (vy + Math.sqrt(Math.max(0, vy * vy + 19.6 * Math.max(0, p.y - y)))) / 9.8;
    }
    if (t > 2.5) return;
    this.falling.push({ t, x: p.x + vx * t, z: p.z + vz * t, y: p.y, size });
  }

  /** Blood that wells out from under one who lies there. */
  pool(x, z, y, size) { if (this.on) this.falling.push({ t: 0, x, z, y, size, slow: true }); }

  stain(f) {
    const y = this.ground(f.x, f.z, f.y + 0.4);
    const n = this.normal(f.x, f.z, y);
    if (n.y < 0.5) return;
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.live[i] = { x: f.x, y, z: f.z, n: n.clone(), size: f.size * 3.2, turn: Math.random() * 6.28, age: 0, slow: f.slow };
    this.cell.setX(i, Math.floor(Math.random() * CELLS * CELLS));
    this.cell.needsUpdate = true;
    this.mesh.visible = true;
  }

  clear() {
    this.live.length = this.falling.length = 0;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, none);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }

  update(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      if ((f.t -= dt) <= 0) { this.falling.splice(i, 1); this.stain(f); }
    }
    if (!this.mesh.visible) return;
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const s = this.live[i];
      if (!s) continue;
      s.age += dt;
      const grow = s.slow ? 1 - Math.exp(-s.age * 0.5) : 1 - 0.6 * Math.exp(-s.age * 14);
      const k = s.age > 55 ? Math.max(0, 1 - (s.age - 55) / 12) : 1;
      if (k <= 0) this.live[i] = null;
      any = true;
      _q.setFromUnitVectors(UP, s.n).multiply(_r.setFromAxisAngle(UP, s.turn));
      _s.setScalar(k > 0 ? s.size * grow : 0);
      this.mesh.setMatrixAt(i, _m.compose(_p.set(s.x, s.y, s.z).addScaledVector(s.n, 0.012), _q, _s));
      this.look.setXY(i, 0.94 * k, Math.min(1, s.age / 40));
    }
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true;
    if (!any) this.mesh.visible = false;
  }
}
const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();
