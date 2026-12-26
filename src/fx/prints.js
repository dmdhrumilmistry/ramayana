// Footprints. Sand, dust and snow keep the shape of a foot for a while; the
// sea takes them away, and so does the rain.

import * as THREE from 'three';
import { U } from '../render/look.js';
import { heightAt, landAt } from '../world/terrain.js';
import { swash } from '../render/water.js';

const MAX = 180, FAR = 26;

/** How deep the foot has pressed: heel, ball, the outer edge between them, five toes. (Left foot, toes up.) */
function sole() {
  const W = 64, S = 128, d = new Uint8Array(W * S * 4);
  const blob = (x, y, cx, cy, rx, ry) => Math.max(0, 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
  for (let j = 0; j < S; j++) for (let i = 0; i < W; i++) {
    const x = ((i + 0.5) / W) * 2 - 1, y = ((j + 0.5) / S) * 4 - 2;
    let h = Math.max(blob(x, y, 0.02, -1.25, 0.42, 0.50), blob(x, y, 0.02, 0.62, 0.60, 0.52) * 1.05, blob(x, y, -0.24, -0.25, 0.27, 1.05) * 0.85);
    [[0.42, 1.36, 0.19, 0.24], [0.10, 1.44, 0.125, 0.17], [-0.14, 1.38, 0.115, 0.16], [-0.35, 1.26, 0.105, 0.15], [-0.53, 1.10, 0.095, 0.14]].forEach(([a, b, c, e]) => { h = Math.max(h, blob(x, y, a, b, c, e)); });
    // What was pushed aside stands up round it.
    d[(j * W + i) * 4] = 255 * Math.min(1, Math.sqrt(Math.max(0, h)) * 1.15); d[(j * W + i) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, S);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class Prints {
  constructor(g) {
    this.g = g; this.next = 0; this.live = [];
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); // strength, left or right, on snow
    geo.setAttribute('aLook', this.look);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { tSole: { value: sole() }, uKeyDir: U.uKeyDir, uSunColor: U.uSunColor, uRain: U.uRain },
      vertexShader: /* glsl */ `attribute vec3 aLook; varying vec3 vLook; varying vec2 vUv, vSun; uniform vec3 uKeyDir;
        void main(){ vLook = aLook; vUv = uv; if (aLook.y < 0.) vUv.x = 1. - vUv.x;
          mat3 M = mat3(instanceMatrix); vSun = vec2(dot(normalize(M[0]), uKeyDir) * (aLook.y < 0. ? -1. : 1.), -dot(normalize(M[2]), uKeyDir));
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vLook; varying vec2 vUv, vSun; uniform sampler2D tSole; uniform vec3 uSunColor; uniform vec4 uRain;
        void main(){
          const vec2 e = vec2(1. / 40., 1. / 80.);
          float h = texture2D(tSole, vUv).r;
          vec2 s = vec2(texture2D(tSole, vUv + vec2(e.x, 0.)).r - texture2D(tSole, vUv - vec2(e.x, 0.)).r, texture2D(tSole, vUv + vec2(0., e.y)).r - texture2D(tSole, vUv - vec2(0., e.y)).r);
          // The wall toward the sun lies in shade, the one away from it is lit.
          float sun = clamp(dot(uSunColor, vec3(.4)), 0., 1.) * (1. - uRain.w * .8), l = dot(s, vSun) * sun * 1.1;
          float dark = clamp(h * .27 + max(-l, 0.) * .9, 0., .75), light = clamp(max(l, 0.) * .45 * (1. - h * .3), 0., .35);
          float a = max(dark, light) * vLook.x;
          if (a < .01) discard;
          gl_FragColor = vec4(mix(vec3(.05, .04, .03), vec3(.10, .14, .22), vLook.z) * step(light, dark) + uSunColor * .75 * step(dark, light), a);
        }` });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.count = MAX; this.mesh.renderOrder = 1;
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    g.scene.add(this.mesh);
  }

  /** How well the ground here takes a print: 0 not at all. */
  soft(x, y, z) {
    const h = heightAt(x, z);
    if (h < 0.04 || Math.abs(y - h) > 0.25) return 0; // in the water, or on something built
    const L = landAt(x, z);
    if (L.paved > 0.3) return 0;
    this.snowy = this.g.weather.white > 0.35 && this.g.weather.sees(x, h + 1.5, z);
    return this.snowy ? 1 : L.sand * (h < 1.4 ? 1 : 0.62) * (1 - L.rock);
  }

  /** The feet of one who walks: each leaves its mark as it comes down. */
  walk(c, pos, size, heading) {
    const legs = c.body?.legs;
    if (!legs) return;
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i], up = (l.at.y - pos.y) / size;
      if (up > 0.17) l.off = true;
      else if (l.off && up < 0.13) { l.off = false; this.press(l.at.x, pos.y, l.at.z, heading, size, i ? -1 : 1); }
    }
  }

  press(x, y, z, heading, size, side) {
    const k = this.soft(x, y, z);
    if (k < 0.3) return;
    const h = heightAt(x, z), i = this.next, e = 0.25;
    this.next = (i + 1) % MAX;
    _n.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
    _q.setFromUnitVectors(UP, _n).multiply(_r.setFromAxisAngle(UP, heading + Math.PI - side * 0.12));
    // The ankle stands over the heel; the print lies a little before it.
    _p.set(x + Math.sin(heading) * 0.075 * size, h, z + Math.cos(heading) * 0.075 * size).addScaledVector(_n, 0.012);
    this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(0.155 * size, 1, 0.30 * size)));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.live[i] = { x, y: h, z, k, left: 1, snow: this.snowy };
    this.look.setXYZ(i, k, side, this.snowy ? 1 : 0); this.look.needsUpdate = true;
    this.mesh.visible = true;
  }

  update(dt, time) {
    if (!this.mesh.visible) return;
    const rain = U.uRain.value.y, white = this.g.weather.rain * this.g.weather.snow;
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const p = this.live[i];
      if (!p || p.left <= 0) continue;
      any = true;
      p.left -= dt * (1 / 100 + rain / 9 + (p.snow ? white / 25 : 0) + (p.y < swash(p.x, p.z, time) ? 1.6 : 0));
      this.look.setX(i, p.k * Math.max(0, Math.min(1, p.left * 3)));
    }
    this.look.needsUpdate = true;
    this.mesh.visible = any;
  }

  near(p) { return p.distanceTo(this.g.camera.position) < FAR; }
}
const UP = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();
