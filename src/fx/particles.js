// Billboard particles on the GPU: one instanced quad per particle, animated in
// the vertex shader from birth time, so the CPU only writes a particle once.
// Used for flames, embers, smoke, flower petals, splashes and catch bursts.

import * as THREE from 'three';
import { WATER } from '../render/post.js';
import { U } from '../render/look.js';

const KIND = { flame: 0, ember: 1, smoke: 2, petal: 3, splash: 4, spark: 5, bubble: 6, blood: 7, mist: 8, dust: 9 };

export class Particles {
  constructor(max = 6000) {
    this.max = max;
    this.cursor = 0;
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // xyz, birth
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // vel xyz, life
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // size, kind, seed, grow
    for (const a of [this.aPos, this.aVel, this.aMisc]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos);
    g.setAttribute('aVel', this.aVel);
    g.setAttribute('aMisc', this.aMisc);
    g.instanceCount = max;
    // Everything starts dead.
    for (let i = 0; i < max; i++) this.aVel.setW(i, -1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uNight: U.uNight, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aVel, aMisc;
        uniform float uTime;
        varying vec2 vUv; varying float vAge; varying float vKind; varying float vSeed; varying float vDist;
        void main(){
          float age = (uTime - aPos.w) / max(aVel.w, 1e-3);
          vAge = age; vKind = aMisc.y; vSeed = aMisc.z; vUv = uv;
          if (aVel.w < 0. || age < 0. || age > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float t = uTime - aPos.w;
          vec3 p = aPos.xyz + aVel.xyz * t;
          float k = aMisc.y;
          if (k < .5) p.y += t * t * 2.5;             // flame: buoyant
          else if (k < 1.5) p += vec3(sin(t*3.+aMisc.z*9.), 1.2, cos(t*2.6+aMisc.z*7.)) * t * 2.; // ember
          else if (k < 2.5) p.y += t * 3.;            // smoke rises
          else if (k < 3.5) { p.y -= t * 1.6; p.x += sin(t*2.+aMisc.z*20.)*1.5; p.z += cos(t*1.7+aMisc.z*13.)*1.5; } // petal flutter
          else if (k < 4.5 || (k > 6.5 && k < 7.5)) p.y -= 9.8 * t * t * .5;  // splash and blood fall
          else if (k > 8.5) p = aPos.xyz + aVel.xyz * (1. - exp(-t * 3.2)) / 3.2; // dust: soon spent on the air
          else if (k > 7.5) p.y -= t * t;
          else if (k > 5.5 && k < 6.5) { p.y += t * .5; p.x += sin(t * 7. + aMisc.z * 30.) * .05 * min(t, 1.); p.z += cos(t * 6. + aMisc.z * 17.) * .05 * min(t, 1.); } // a bubble wavers up
          float size = aMisc.x * (1. + aMisc.w * age);
          if (k < .5) size *= 1. - age * .6;
          vec4 mv = viewMatrix * vec4(p, 1.);
          float rot = aMisc.z * 6.28 + t * (k > 2.5 && k < 3.5 ? 3. : .4);
          vec2 c = position.xy;
          if ((k > 3.5 && k < 4.5) || (k > 6.5 && k < 7.5)) { // drops drawn out along their flight
            vec2 w = (viewMatrix * vec4(aVel.xyz - vec3(0., 9.8 * t, 0.), 0.)).xy;
            float l = length(w);
            rot = l > .3 ? atan(-w.x, w.y) : 0.;
            c *= mix(vec2(1.), vec2(.42, 1.) + vec2(0., min(l * .12, 1.1)), smoothstep(1.2, .3, aMisc.x));
          }
          c = vec2(c.x * cos(rot) - c.y * sin(rot), c.x * sin(rot) + c.y * cos(rot));
          if (k > 2.5 && k < 3.5) c.y *= .55;
          mv.xy += c * size;
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight, uFogDensity; uniform vec3 uFogColor;
        varying vec2 vUv; varying float vAge; varying float vKind; varying float vSeed; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 q = vUv * 2. - 1.;
          float r = length(q);
          float k = vKind;
          vec4 c;
          if (k < .5) {
            // Painted flame tongue: a teardrop with a hot core, broken edge.
            vec2 p = q; p.y += .3;
            float shape = 1. - smoothstep(.0, 1., length(vec2(p.x * (1.3 + p.y * .8), p.y * .8)));
            shape *= .6 + .7 * n(q * 3. + vSeed * 20. + vAge * 4.);
            float a = smoothstep(.15, .5, shape) * (1. - vAge);
            vec3 col = mix(vec3(3.5, .9, .15), vec3(4., 2.6, .8), smoothstep(.4, .9, shape));
            col = mix(col, vec3(1.2, .15, .05), vAge);
            c = vec4(col * a, a * .65);
          } else if (k < 1.5) {
            float a = smoothstep(1., .0, r) * (1. - vAge);
            c = vec4(vec3(4., 1.6, .3) * a, 0.);
          } else if (k < 2.5) {
            float a = smoothstep(1., .2, r) * (.6 + .4 * n(q * 2.5 + vSeed * 10.)) * sin(vAge * 3.14159) * .55;
            vec3 col = mix(vec3(.08, .06, .07), vec3(.3, .14, .08), (1. - vAge) * .6);
            c = vec4(col * a, a);
          } else if (k < 3.5) {
            float a = smoothstep(1., .7, r) * (1. - smoothstep(.8, 1., vAge));
            vec3 col = mix(vec3(1., .35, .3), vec3(1., .8, .9), vSeed);
            c = vec4(col * a * (1. - uNight * .6), a);
          } else if (k < 4.5) {
            // Torn water: thin at the edges, holes through it, gone as it falls.
            float a = smoothstep(1., .35, r + (n(q * 2.6 + vSeed * 31.) - .5) * 1.1) * smoothstep(1., .55, r) * (1. - vAge * vAge) * .55;
            c = vec4(vec3(.80, .88, .92) * a * (1. - uNight * .72), a);
          } else if (k > 8.5) {
            float a = smoothstep(1., .1, r + (n(q * 1.7 + vSeed * 17.) - .5) * .7) * smoothstep(0., .08, vAge) * (1. - vAge) * (1. - vAge) * .38;
            c = vec4(vec3(.46, .40, .32) * a * (1. - uNight * .8), a);
          } else if (k > 7.5) {
            float a = smoothstep(1., .1, r) * (.5 + .5 * n(q * 2.4 + vSeed * 13.)) * (1. - vAge) * .42;
            c = vec4(vec3(.20, .006, .008) * a * (1. - uNight * .55), a);
          } else if (k > 6.5) {
            // A drop of blood: dark, with one wet glint.
            float a = smoothstep(1., .72, r) * smoothstep(1., .9, vAge);
            float wet = smoothstep(.34, .1, length(q - vec2(-.25, .3)));
            c = vec4((vec3(.24, .008, .010) + wet * .22) * a * (1. - uNight * .6), a);
          } else if (k > 5.5) {
            // Air in water: a bright rim, a dark heart, and a spot of sky.
            float rim = smoothstep(.55, .92, r) * smoothstep(1., .94, r), spot = smoothstep(.28, .1, length(q - vec2(-.35, .4)));
            float a = step(r, 1.) * smoothstep(0., .06, vAge) * smoothstep(1., .96, vAge);
            c = vec4(vec3(.65, .9, .95) * (rim * .75 + spot * .9 + .06) * a * (1. - uNight * .7), a * (.10 + rim * .35));
          } else {
            float a = pow(smoothstep(1., 0., r), 3.) * (1. - vAge);
            c = vec4(vec3(3.2, 2., .6) * a, 0.);
          }
          float f = 1. - exp(-vDist * uFogDensity * .6);
          c.rgb = mix(c.rgb, uFogColor * c.a, f * .7);
          gl_FragColor = c;
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.layers.set(WATER);
  }

  spawn(kind, x, y, z, vx, vy, vz, life, size, grow = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.aPos.setXYZW(i, x, y, z, U.uTime.value);
    this.aVel.setXYZW(i, vx, vy, vz, life);
    this.aMisc.setXYZW(i, size, KIND[kind], Math.random(), grow);
    this.dirty = true;
    this.lo = Math.min(this.lo ?? i, i);
    this.hi = Math.max(this.hi ?? i, i);
  }

  burst(kind, p, n, speed, life, size, spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.random() * 2 - 1;
      const s = speed * (0.4 + Math.random() * 0.6);
      const c = Math.sqrt(1 - b * b);
      this.spawn(kind, p.x, p.y, p.z, Math.cos(a) * c * s * spread, Math.abs(b) * s, Math.sin(a) * c * s * spread, life * (0.6 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.6), 0.5);
    }
  }

  update() {
    if (!this.dirty) return;
    for (const a of [this.aPos, this.aVel, this.aMisc]) {
      a.clearUpdateRanges();
      if (this.hi >= this.lo) a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4);
      a.needsUpdate = true;
    }
    this.dirty = false;
    this.lo = undefined;
    this.hi = undefined;
  }
}

/** Speed flecks: ink streaks hung around the camera, visible at speed. */
export function makeFlecks(count = 900) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) seeds[i] = Math.random();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  g.instanceCount = count;
  const uniforms = { uVel: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uFire: U.uFire, uNight: U.uNight };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; uniform vec3 uVel, uCam; uniform float uAmt;
      varying float vA; varying vec2 vUv;
      void main(){
        float cell = 48.;
        vec3 p = aSeed * cell;
        p = mod(p - uCam, cell) + uCam - cell * .5;
        vec3 dir = length(uVel) > .01 ? normalize(uVel) : vec3(0., 0., 1.);
        float len = clamp(length(uVel) * .06, .1, 6.);
        vec4 a = viewMatrix * vec4(p, 1.);
        vec4 b = viewMatrix * vec4(p - dir * len, 1.);
        vec2 sd = normalize((b.xy / -b.z) - (a.xy / -a.z) + 1e-5);
        vec2 nrm = vec2(-sd.y, sd.x);
        vec4 mv = mix(a, b, position.y + .5);
        mv.xy += nrm * position.x * .03;
        vA = uAmt * smoothstep(48., 6., -mv.z) * smoothstep(.5, 3., -mv.z);
        vUv = position.xy + .5;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFire, uNight; varying float vA; varying vec2 vUv;
      void main(){
        vec3 c = mix(vec3(.8, .75, .9), vec3(2., .7, .2), uFire);
        c *= 1. - uNight * .5;
        gl_FragColor = vec4(c * vA * (1. - abs(vUv.x - .5) * 2.) * .35, 0.);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.layers.set(WATER);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}
