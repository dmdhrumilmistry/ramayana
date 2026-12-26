// Where things touch the ground the sky's light does not reach. Under every
// foot, under one who sits or lies, and under what stands about, the ground
// is darker, in the shade as in the sun: without it they seem to float.

import * as THREE from 'three';

const MAX = 220, FAR = 34;
// Bone, its rest above the ground, how wide it darkens, how deeply, how high it still does.
const TOUCH = [['LeftFoot', 0.09, 0.3, 0.8, 0.35], ['RightFoot', 0.09, 0.3, 0.8, 0.35], ['Hips', 0.12, 0.56, 0.9, 1.9], ['Spine2', 0.14, 0.5, 0.7, 0.8], ['Head', 0.12, 0.3, 0.7, 0.5]];

function soft() {
  const S = 64, d = new Uint8Array(S * S * 4).fill(255);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2), k = Math.max(0, 1 - r * r);
    d[(y * S + x) * 4 + 1] = 255 * k * k * (2 - k);
  }
  const t = new THREE.DataTexture(d, S, S);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class Footing {
  /** ground(x, z, y): the height underfoot; normal(x, z, y): how it lies there. */
  constructor(scene, ground, normal) {
    this.ground = ground; this.normal = normal; this.n = 0;
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.deep = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.deep.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aDeep', this.deep);
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: soft(), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aDeep; varying float vDeep;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvDeep = aDeep;');
      sh.fragmentShader = 'varying float vDeep;\n' + sh.fragmentShader.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vDeep;');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  put(x, y, z, r, deep) {
    if (this.n >= MAX || deep < 0.02) return;
    this.mesh.setMatrixAt(this.n, _m.compose(_p.set(x, y, z).addScaledVector(_n, 0.014), _q, _s.set(r, 1, r)));
    this.deep.setX(this.n++, deep);
  }

  /** One who stands, sits or lies about here; size 1 is a man's height. */
  body(bones, pos, size, near) {
    const y0 = this.ground(pos.x, pos.z, pos.y + 0.5 * size);
    if (y0 < 0.02 || pos.y - y0 > 1.4 * size) return;
    _n.copy(this.normal(pos.x, pos.z, y0));
    if (_n.y < 0.45) return;
    _q.setFromUnitVectors(UP, _n);
    for (const [name, rest, wide, deep, high] of TOUCH) {
      const b = bones[name];
      if (!b) continue;
      const e = b.matrixWorld.elements, x = e[12], z = e[14], y = y0 - (_n.x * (x - pos.x) + _n.z * (z - pos.z)) / _n.y;
      const h = Math.max(0, (e[13] - y) / size - rest), k = 1 - h / high;
      if (k > 0) this.put(x, y, z, (wide + 0.3 * h) * size, deep * k * k * near);
    }
  }

  /** people: [{ bones, pos, size }]; things: what stands loose about the world. */
  update(lens, people, things) {
    this.n = 0;
    for (const p of people) {
      const d = p.pos.distanceTo(lens), f = FAR * Math.max(1, p.size);
      if (d < f) this.body(p.bones, p.pos, p.size, Math.min(1, (f - d) / (f * 0.3)));
    }
    _n.copy(UP); _q.identity();
    for (const o of things) {
      if (o.broken) continue;
      const d = o.p.distanceTo(lens);
      if (d > FAR) continue;
      // How low it reaches as it lies now.
      const m = _m.makeRotationFromQuaternion(o.q).elements, low = Math.abs(m[1]) * o.half.x + Math.abs(m[5]) * o.half.y + Math.abs(m[9]) * o.half.z;
      const y = this.ground(o.p.x, o.p.z, o.p.y - low + 0.1), h = o.p.y - low - y;
      if (h > 0.6) continue;
      this.put(o.p.x, y, o.p.z, Math.min(1.8, Math.max(o.half.x, o.half.z) * 1.85), 0.92 * (1 - Math.max(0, h) / 0.6) * Math.min(1, (FAR - d) / 10));
    }
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = this.deep.needsUpdate = true;
  }
}
const UP = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();
