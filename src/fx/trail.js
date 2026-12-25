// The air torn by the mace: a ribbon through the last places its head has
// been, brightest at the head, gone in a sixth of a second.

import * as THREE from 'three';

const N = 22, LIFE = 0.16;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Trail {
  constructor(scene, layer) {
    this.pts = []; // { a, b, t, k }
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.at = new THREE.BufferAttribute(new Float32Array(N * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage); // strength, across
    g.setAttribute('position', this.pos); g.setAttribute('aAt', this.at);
    const ix = [];
    for (let i = 0; i < N - 1; i++) { const o = i * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setIndex(ix); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(1, 0.78, 0.42) } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec2 aAt; varying vec2 vAt; void main(){ vAt = aAt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 uCol; varying vec2 vAt; void main(){ float a = vAt.x * vAt.x * smoothstep(0., .35, vAt.y) * smoothstep(1., .82, vAt.y); gl_FragColor = vec4(uCol * a * .55, a * .10); }',
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
    this.mesh.layers.set(layer);
    scene.add(this.mesh);
  }

  /** on: 0..1 how strongly it shows now. prop: the mace; tip, neck: heights along it. */
  update(dt, on, prop, neck, tip) {
    for (const p of this.pts) p.t += dt;
    while (this.pts.length && this.pts[this.pts.length - 1].t > LIFE) this.pts.pop();
    if (on > 0 && prop) {
      prop.updateWorldMatrix(true, false);
      _a.set(0, neck, 0).applyMatrix4(prop.matrixWorld); _b.set(0, tip, 0).applyMatrix4(prop.matrixWorld);
      const l = this.pts[0];
      if (!l || l.b.distanceToSquared(_b) > 0.0004) { this.pts.unshift({ a: _a.clone(), b: _b.clone(), t: 0, k: on }); if (this.pts.length > N) this.pts.pop(); }
    }
    const n = this.pts.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i], k = p.k * (1 - p.t / LIFE);
      this.pos.setXYZ(i * 2, p.a.x, p.a.y, p.a.z); this.pos.setXYZ(i * 2 + 1, p.b.x, p.b.y, p.b.z);
      this.at.setXY(i * 2, k, 0); this.at.setXY(i * 2 + 1, k, 1);
    }
    this.pos.needsUpdate = this.at.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
  }
}
