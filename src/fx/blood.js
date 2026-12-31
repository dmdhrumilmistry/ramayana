// Blood: a spray that flies and falls, and the stains it leaves where it lands.
// Stains lie on the ground they fell on, spread for a moment, darken as they
// dry and fade out. All of it can be turned off in the pause menu.

import * as THREE from 'three';

const MAX = 90, CELLS = 4;

/**
 * Sixteen stains in one sheet, as how deep the blood lies: the first eight
 * dropped straight down (a pool with a broken edge and a few satellites), the
 * others thrown (long drops that point the way they flew, and fine spatter).
 */
function sheet() {
  const S = 512, R = S / CELLS, data = new Uint8Array(S * S * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const P = Float32Array.from({ length: 1024 }, rnd);
  const noise = (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (i, j) => P[((X + i) * 37 + (Y + j) * 131) & 1023];
    return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
  };
  for (let k = 0; k < CELLS * CELLS; k++) {
    const thrown = k >= 8, drops = [];
    if (!thrown) {
      const n = 3 + Math.floor(rnd() * 4), r = 0.10 + 0.05 * rnd();
      for (let i = 0; i < n; i++) { const a = rnd() * 6.28, d = i ? r * (0.5 + rnd() * 0.8) : 0; drops.push([Math.cos(a) * d, Math.sin(a) * d, r * (i ? 0.4 + rnd() * 0.5 : 1), 1, 1]); }
      for (let i = 0; i < 22; i++) { const a = rnd() * 6.28, d = 0.17 + 0.25 * rnd() ** 1.4; drops.push([Math.cos(a) * d, Math.sin(a) * d, 0.004 + 0.016 * rnd() ** 3, 1, 0.8]); }
    } else {
      for (let i = 0; i < 46; i++) {
        const far = rnd(), a = (rnd() - 0.5) * (0.5 + 0.5 * rnd()), d = -0.36 + 0.76 * far, r = 0.006 + 0.032 * rnd() ** 3.2 * (1.2 - far * 0.6);
        drops.push([Math.sin(a) * (d + 0.44) * 0.62, d, r, 1.5 + 2.2 * rnd() * far, 0.55 + 0.45 * rnd()]);
      }
    }
    const ox = (k % CELLS) * R, oy = Math.floor(k / CELLS) * R, q = k * 17.3;
    for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
      let u = (x + 0.5) / R - 0.5, v = 0.5 - (y + 0.5) / R; // (down the sheet is forward on the ground)
      const e = Math.max(Math.abs(u), Math.abs(v));
      u += (noise(u * 9 + q, v * 9) - 0.5) * 0.055 + (noise(u * 30 + q, v * 30) - 0.5) * 0.02; v += (noise(u * 9, v * 9 + q) - 0.5) * 0.055 + (noise(u * 30, v * 30 + q) - 0.5) * 0.02;
      let t = 0;
      for (const [dx, dy, r, long, w] of drops) { const a = (u - dx) / r, b = (v - dy) / (r * long), m = a * a + b * b; if (m < 4) t += w * Math.exp(-m * 1.1); }
      t *= 1 - Math.max(0, (e - 0.44) / 0.06);
      const i = ((oy + y) * S + ox + x) * 4, c = Math.max(0, Math.min(255, t * 190));
      data[i] = data[i + 1] = data[i + 2] = c; data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4; t.needsUpdate = true;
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
          // Deep in the middle, thin toward the edge, where it dries to a dark line;
          // what soaks in is seen through.
          float lies = smoothstep(.30, .40, thick), rim = lies * (1. - smoothstep(.40, .62, thick)), deep = smoothstep(.45, .95, thick);
          diffuseColor.a *= lies * mix(.62, .93, max(deep, rim * .8)) * vLook.x * mix(1., .80, vLook.y);
          diffuseColor.rgb = mix(mix(vec3(.20, .012, .008), vec3(.085, .004, .004), max(deep, rim * .75)), mix(vec3(.085, .026, .014), vec3(.036, .010, .007), max(deep, rim * .7)), vLook.y);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.55, .22, deep), .92, smoothstep(.1, .8, vLook.y));');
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
      this.fx.spawn('blood', p.x, p.y, p.z, vx, vy, vz, 0.55 + Math.random() * 0.45, (0.018 + 0.05 * Math.random() ** 2.5) * Math.sqrt(size), 0);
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
    const v = Math.hypot(vx, vz);
    this.falling.push({ t, x: p.x + vx * t, z: p.z + vz * t, y: p.y, size: size * (v > 2.6 ? 1.25 : 0.9), way: v > 2.6 ? Math.atan2(vx, vz) : null });
  }

  /** Blood that wells out from under one who lies there. */
  pool(x, z, y, size) { if (this.on) this.falling.push({ t: 0, x, z, y, size, slow: true }); }

  stain(f) {
    const y = this.ground(f.x, f.z, f.y + 0.4);
    const n = this.normal(f.x, f.z, y);
    if (n.y < 0.5) return;
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.live[i] = { x: f.x, y, z: f.z, n: n.clone(), size: f.size * 3.2, turn: f.way ?? Math.random() * 6.28, age: 0, slow: f.slow };
    this.cell.setX(i, (f.way != null ? 8 : 0) + Math.floor(Math.random() * 8));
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
