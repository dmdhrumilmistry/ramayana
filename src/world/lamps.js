// The lamps. A flame needs something to burn in: whatever does not stand on a
// post or hang in a chandelier gets a clay bowl on the floor, or a brass one on
// a chain from what is above it, or on an arm from the wall beside it.

import * as THREE from 'three';
import { U } from '../render/look.js';
import { painted } from '../render/paint.js';
import { heightAt } from './terrain.js';

const LOW = 0.9; // how far below its own middle the flame begins, in its own measure
const TALL = 1.3;

function flameShape() {
  const p = [[0.0, -0.9], [0.24, -0.72], [0.40, -0.40], [0.40, -0.02], [0.29, 0.45], [0.14, 1.0], [0.0, 1.6]];
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 7);
}

const flameStuff = () => new THREE.ShaderMaterial({
  transparent: true, uniforms: { uTime: U.uTime, uNight: U.uNight, uGale: U.uGale },
  vertexShader: /* glsl */ `
    uniform float uTime, uGale; varying vec3 vN, vV; varying float vH;
    void main(){
      vec4 at = modelMatrix * instanceMatrix * vec4(0., -.9, 0., 1.);
      float s = length(instanceMatrix[0].xyz), far = distance(at.xyz, cameraPosition), seed = dot(at.xz, vec2(1.7, 2.9));
      // Close by it is as small as a flame is; far off no smaller than can be seen.
      float k = clamp(far * .011 / max(s, .01), .44, 1.);
      vH = (position.y + .9) / 2.5;
      float beat = 1. + .10 * sin(uTime * 11. + seed) + .07 * sin(uTime * 27. + seed * 3.);
      vec3 p = vec3(position.x, (position.y + .9) * ${TALL} * mix(1., beat, vH), position.z) * s * k;
      p.xz += vH * vH * s * k * (vec2(sin(uTime * 7.3 + seed), cos(uTime * 6.1 + seed * 1.3)) * .16 + vec2(sin(uTime * 19. + seed), sin(uTime * 23. + seed)) * .06 + vec2(.10, -.22) * uGale);
      vec4 w = vec4(at.xyz + p, 1.);
      vN = normal; vV = cameraPosition - w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
      if (s < .001) gl_Position = vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uNight; varying vec3 vN, vV; varying float vH;
    void main(){
      float f = abs(dot(normalize(vN), normalize(vV)));
      float core = smoothstep(.35, .95, f) * smoothstep(1.02, .45, vH), a = smoothstep(.02, .55, f) * smoothstep(1., .82, vH);
      vec3 c = mix(vec3(3.2, .95, .14), vec3(5.4, 3.4, 1.35), core);
      // Blue at the wick, where it burns clean.
      c = mix(vec3(.25, .45, 1.6), c, smoothstep(.02, .20, vH)); a *= mix(.45, 1., smoothstep(.0, .22, vH));
      gl_FragColor = vec4(c * mix(.62, 1., uNight), a);
    }`,
});

/** The light a low lamp throws on the floor round it, beating with its flame and gone with it. */
const poolStuff = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uNight: U.uNight },
  vertexShader: /* glsl */ `
    attribute float aFloor; uniform float uTime, uNight; varying vec2 vP; varying float vK;
    void main(){
      float s = length(instanceMatrix[0].xyz); vec4 at = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
      float seed = dot(at.xz, vec2(1.7, 2.9)), R = .5 + s * 5.;
      vP = position.xz; vK = (.86 + .09 * sin(uTime * 11. + seed) + .06 * sin(uTime * 27. + seed * 3.)) * uNight * smoothstep(90., 60., distance(at.xyz, cameraPosition));
      gl_Position = projectionMatrix * viewMatrix * vec4(at.x + position.x * R, aFloor + .025, at.z + position.z * R, 1.);
      if (s < .001 || aFloor < -900. || vK < .01) gl_Position = vec4(2., 2., 2., 1.);
    }`,
  fragmentShader: /* glsl */ `
    varying vec2 vP; varying float vK;
    void main(){ float d = length(vP) * 5., k = 1. / (1. + d * d) - .0385; gl_FragColor = vec4(vec3(1., .50, .16) * max(0., k) * .55 * vK, 1.); }`,
});

/** A little bowl, pinched to a lip on one side where the wick lies. Its rim is at 0, its breadth 1. */
function bowlShape() {
  const p = [[0, -0.42], [0.26, -0.42], [0.42, -0.24], [0.5, 0.0], [0.44, 0.0], [0.34, -0.16], [0, -0.20]];
  const g = new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 12), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), lip = Math.max(0, x / 0.5) ** 6 * (1 - Math.min(1, Math.abs(z) * 3)); P.setX(i, x * (1 + 0.42 * lip)); P.setY(i, P.getY(i) + 0.05 * lip); }
  g.computeVertexNormals();
  return g;
}

export function buildLamps(kit, collider, group) {
  const flame = flameShape(), mat = flameStuff(), bowl = bowlShape(), poolMat = poolStuff(), disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rod = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0);
  const clay = painted({ color: '#ffffff', roughness: 0.8 }, { surface: 'beast' });
  const cells = new Map(), all = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
  for (const l of kit.lamps) {
    const key = `${Math.floor(l.x / 160)},${Math.floor(l.z / 160)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { lamps: [], bowls: [], rods: [] }));
    c.lamps.push(l);
    if (l.held) continue;
    // What bears it?
    const floor = Math.max(heightAt(l.x, l.z), collider.floorAt(l.x, l.z, l.y + 0.25)), on = l.y - floor < 0.6;
    const wide = Math.min(0.34, Math.max(0.15, l.s * 0.95));
    const turn = (l.x * 12.9 + l.z * 7.7) % 6.28;
    if (on) l.floor = floor;
    if (on) l.y = floor + wide * 0.44 + LOW * TALL * l.s;
    const rim = l.y - LOW * TALL * l.s + 0.01;
    c.bowls.push({ x: l.x - Math.cos(turn) * wide * 0.42, y: rim, z: l.z + Math.sin(turn) * wide * 0.42, wide, turn, brass: !on });
    if (on) continue;
    const over = collider.raycast(l.x, l.y + 0.05, l.z, 0, 1, 0, 3.4);
    if (over) { for (const [dx, dz] of [[0.45, 0], [-0.23, 0.39], [-0.23, -0.39]]) { const e = c.bowls.at(-1); c.rods.push([e.x + dx * wide, rim, e.z + dz * wide, e.x, l.y + 0.05 + over.t, e.z]); } continue; }
    let best = null;
    for (let k = 0; k < 8; k++) { const dx = Math.cos(k * 0.785), dz = Math.sin(k * 0.785), h = collider.raycast(l.x, rim - 0.1, l.z, dx, 0, dz, 1.6); if (h && (!best || h.t < best.t)) best = { t: h.t, dx, dz }; }
    if (best) { const e = c.bowls.at(-1); c.rods.push([e.x, rim - wide * 0.42, e.z, l.x + best.dx * best.t, rim - wide * 0.42 - 0.02, l.z + best.dz * best.t]); }
  }
  for (const c of cells.values()) {
    const lamps = new THREE.InstancedMesh(flame, mat, c.lamps.length);
    c.lamps.forEach((l, i) => { lamps.setMatrixAt(i, m.makeScale(l.s, l.s * TALL, l.s).setPosition(l.x, l.y, l.z)); l.mesh = lamps; l.i = i; });
    lamps.computeBoundingSphere(); lamps.renderOrder = 2;
    all.push([lamps, 900]); group.add(lamps);
    if (c.lamps.some((l) => l.floor != null)) {
      const g = disc.clone(); g.setAttribute('aFloor', new THREE.InstancedBufferAttribute(new Float32Array(c.lamps.map((l) => l.floor ?? -999)), 1));
      const o = new THREE.InstancedMesh(g, poolMat, c.lamps.length);
      o.instanceMatrix = lamps.instanceMatrix; // the same flames: what goes out there goes dark here
      o.boundingSphere = lamps.boundingSphere; o.renderOrder = 1; all.push([o, 90]); group.add(o);
    }
    if (c.bowls.length) {
      const o = new THREE.InstancedMesh(bowl, clay, c.bowls.length);
      c.bowls.forEach((e, i) => { o.setMatrixAt(i, m.compose(a.set(e.x, e.y, e.z), q.setFromAxisAngle(up, e.turn), s.setScalar(e.wide))); o.setColorAt(i, tint.set(e.brass ? '#9a6a28' : ['#8c4a2c', '#9c5636', '#7c4028'][i % 3])); });
      o.computeBoundingSphere(); o.receiveShadow = true; all.push([o, 70]); group.add(o);
    }
    if (c.rods.length) {
      const o = new THREE.InstancedMesh(rod, clay, c.rods.length);
      c.rods.forEach(([x, y, z, X, Y, Z], i) => { a.set(x, y, z); b.set(X, Y, Z).sub(a); const L = b.length(); o.setMatrixAt(i, m.compose(a, q.setFromUnitVectors(up, b.divideScalar(L)), s.set(0.011, L, 0.011))); o.setColorAt(i, tint.set('#8a6026')); });
      o.computeBoundingSphere(); all.push([o, 70]); group.add(o);
    }
  }
  return { update: (cam) => { for (const [o, far] of all) o.visible = o.boundingSphere.distanceToPoint(cam) < far; } };
}
