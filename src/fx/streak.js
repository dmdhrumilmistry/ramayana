// The path of an arrow, drawn on the air behind it: too thin and too quick to
// be seen by itself, it leaves a bright line that hangs a moment and fades.

import * as THREE from 'three';

const N = 40, SEG = 14, LONG = 64, FADE = 0.6; // ribbons, their joints; places kept of its way; how long it hangs afterwards
const _a = new THREE.Vector3(), _p = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Vector3();
export const TINT = { ours: new THREE.Color(1.7, 1.4, 0.85), holy: new THREE.Color(2.4, 1.35, 0.42), theirs: new THREE.Color(1.9, 0.5, 0.24) };

export class Streaks {
  constructor(scene, layer) {
    this.list = [];
    const g = (this.geo = new THREE.BufferGeometry()), V = N * (SEG + 1) * 2;
    this.pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.at = new THREE.BufferAttribute(new Float32Array(V * 2), 2).setUsage(THREE.DynamicDrawUsage); // strength, across
    this.col = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aAt', this.at); g.setAttribute('aCol', this.col);
    const ix = [];
    for (let n = 0; n < N; n++) for (let i = 0; i < SEG; i++) { const o = (n * (SEG + 1) + i) * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setIndex(ix); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec2 aAt; attribute vec3 aCol; varying vec2 vAt; varying vec3 vCol; void main(){ vAt = aAt; vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vAt; varying vec3 vCol; void main(){ float q = 1. - abs(vAt.y * 2. - 1.); float a = vAt.x * (smoothstep(0., .9, q) * .55 + smoothstep(.55, 1., q) * .45); gl_FragColor = vec4(vCol * a, a * .8); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
    this.mesh.layers.set(layer);
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Follow an arrow: a = { o, v, left }. */
  add(a, tint, wide = 1) {
    if (this.list.length >= N) this.list.shift();
    this.list.push({ a, tint, wide, pts: [a.o.position.clone()], gone: 0 });
  }
  clear() { this.list.length = 0; this.mesh.visible = false; }

  update(dt, eye) {
    this.list = this.list.filter((s) => s.gone < FADE);
    this.mesh.visible = this.list.length > 0;
    let v = 0;
    for (const s of this.list) {
      const P = s.pts;
      if (s.a.left > 0) { if (P[P.length - 1].distanceToSquared(s.a.o.position) > 1e-4) P.push(s.a.o.position.clone()); if (P.length > LONG) P.shift(); }
      else { if (!s.gone) P.push(s.a.o.position.clone()); s.gone += dt; }
      // It goes from the bow's end first, as breath does from a cold pane.
      const out = s.gone / FADE, L = P.length - 1;
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG, f = u * L, n = Math.min(L, Math.floor(f)), m = Math.min(L, n + 1); // 0 at the bow
        _p.lerpVectors(P[n], P[m], f - n);
        _a.subVectors(P[Math.min(L, n + 2)], P[Math.max(0, n - 1)]);
        const far = _e.subVectors(eye, _p).length();
        _w.crossVectors(_a, _e);
        // Seen end-on it has no side to show: then any side will do.
        if (_w.lengthSq() < 1e-5) _w.set(0, 1, 0);
        // A line some three points wide on the picture, however far away.
        _w.normalize().multiplyScalar(Math.max(0.016, far * 0.0026) * s.wide * (0.45 + 0.55 * u));
        const near = Math.min(1, Math.max(0, (far - 0.8) / 1.6)); // not across the lens
        for (let side = 0; side < 2; side++, v++) {
          const q = side ? 1 : -1;
          this.pos.setXYZ(v, _p.x + _w.x * q, _p.y + _w.y * q, _p.z + _w.z * q);
          this.at.setXY(v, (0.1 + 0.9 * u * u) * Math.min(1, Math.max(0, 1 + u * 0.9 - out * 1.9)) * near, side);
          this.col.setXYZ(v, s.tint.r, s.tint.g, s.tint.b);
        }
      }
    }
    if (!v) return;
    this.pos.needsUpdate = this.at.needsUpdate = this.col.needsUpdate = true;
    this.geo.setDrawRange(0, this.list.length * SEG * 6);
  }
}
