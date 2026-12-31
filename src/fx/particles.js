// Billboard particles on the GPU: one instanced quad per particle, animated in
// the vertex shader from birth time, so the CPU only writes a particle once.
// Used for flames, embers, smoke, flower petals, splashes and catch bursts.

import * as THREE from 'three';
import { WATER } from '../render/post.js';
import { U } from '../render/look.js';

const KIND = { flame: 0, ember: 1, smoke: 2, petal: 3, splash: 4, spark: 5, bubble: 6, blood: 7, mist: 8, dust: 9, plume: 10 };
// Smoke is drawn before all else that floats, so that flame and spark show through it.
const SMOKY = { smoke: 1, plume: 1 };

export const AIR = { uHero: { value: new THREE.Vector3(0, -1e4, 0) }, uWind: { value: new THREE.Vector3(2.4, 0, -6) } };

export class Particles {
  constructor(max = 6000, smoky = null) {
    this.max = max;
    this.smoky = smoky;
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
      uniforms: { uTime: U.uTime, uNight: U.uNight, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity, uBehind: U.uBehind, uSkyHorizon: U.uSkyHorizon, uSkyTop: U.uSkyTop, uSunColor: U.uSunColor, ...AIR },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aVel, aMisc;
        uniform float uTime; uniform vec3 uHero, uWind;
        varying float vClear, vSize; varying vec2 vUv; varying float vAge; varying float vKind; varying float vSeed; varying float vDist;
        void main(){
          float age = (uTime - aPos.w) / max(aVel.w, 1e-3);
          vAge = age; vKind = aMisc.y; vSeed = aMisc.z; vUv = uv;
          if (aVel.w < 0. || age < 0. || age > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float t = uTime - aPos.w;
          vec3 p = aPos.xyz + aVel.xyz * t;
          float k = aMisc.y;
          if (k > 9.5) { // the smoke of a burning house: up while it is hot, then off on the wind, rolling
            p.y = aPos.y + aVel.y * (1. - exp(-t * .16)) / .16;
            p.xz = aPos.xz + aVel.xz * t + uWind.xz * (t * .30 + t * t * .040);
            p += vec3(sin(t * .5 + aMisc.z * 40.), .5 * sin(t * .37 + aMisc.z * 23.), cos(t * .43 + aMisc.z * 31.)) * t * .42;
          }
          else if (k < .5) p.y += t * t * 1.6;        // flame: buoyant
          else if (k < 1.5) p += vec3(sin(t*3.+aMisc.z*9.), 1.2, cos(t*2.6+aMisc.z*7.)) * t * 2.; // ember
          else if (k < 2.5) p.y += t * 3.;            // smoke rises
          else if (k < 3.5) { p.y -= t * 1.6; p.x += sin(t*2.+aMisc.z*20.)*1.5; p.z += cos(t*1.7+aMisc.z*13.)*1.5; } // petal flutter
          else if (k < 4.5 || (k > 6.5 && k < 7.5)) p.y -= 9.8 * t * t * .5;  // splash and blood fall
          else if (k > 8.5 && k < 9.5) p = aPos.xyz + aVel.xyz * (1. - exp(-t * 3.2)) / 3.2; // dust: soon spent on the air
          else if (k > 7.5 && k < 8.5) p.y -= t * t;
          else if (k > 5.5 && k < 6.5) { p.y += t * .5; p.x += sin(t * 7. + aMisc.z * 30.) * .05 * min(t, 1.); p.z += cos(t * 6. + aMisc.z * 17.) * .05 * min(t, 1.); } // a bubble wavers up
          float size = aMisc.x * (1. + aMisc.w * (k > 9.5 ? sqrt(age) : age));
          if (k < .5) size *= 1. - age * .45;
          vec4 mv = viewMatrix * vec4(p, 1.);
          float rot = aMisc.z * 6.28 + t * (k > 2.5 && k < 3.5 ? 3. : k > 9.5 ? .10 * (aMisc.z - .5) : .4);
          vec2 c = position.xy;
          if (k < .5) { // a tongue stands up, and leans as the wind and its own rise take it
            vec3 w = mat3(viewMatrix) * (aVel.xyz + vec3(0., 3. + 3.2 * t, 0.));
            rot = atan(-w.x, max(w.y, .8)) + (aMisc.z - .5) * .5;
            c = vec2(c.x * .80, (c.y + .22) * 1.65);
          }
          if ((k > 3.5 && k < 4.5) || (k > 6.5 && k < 7.5)) { // drops drawn out along their flight
            vec2 w = (viewMatrix * vec4(aVel.xyz - vec3(0., 9.8 * t, 0.), 0.)).xy;
            float l = length(w);
            rot = l > .3 ? atan(-w.x, w.y) : 0.;
            c *= mix(vec2(1.), vec2(.42, 1.) + vec2(0., min(l * .12, 1.1)), smoothstep(1.2, .3, aMisc.x));
          }
          c = vec2(c.x * cos(rot) - c.y * sin(rot), c.x * sin(rot) + c.y * cos(rot));
          if (k > 2.5 && k < 3.5) c.y *= .55;
          mv.xy += c * size;
          vDist = -mv.z; vSize = size;
          // Neither fire nor smoke may blind: what is close before the eye, or
          // hangs between the eye and him, thins away.
          vClear = 1.;
          if (k < .5 || (k > 1.5 && k < 2.5) || k > 7.5) {
            vec3 C = (viewMatrix * vec4(p, 1.)).xyz, Q = (viewMatrix * vec4(uHero, 1.)).xyz;
            vClear = smoothstep(size * .25 + .4, size * 1.1 + 2.5, length(C));
            float far = length(Q); vec3 D = Q / max(far, .01);
            float along = dot(C, D), off = length(C - D * along), wide = size * .55 + 1.4;
            vClear *= mix(1., smoothstep(wide * .5, wide * 1.5, off), step(far, 60.) * smoothstep(far + size * .5, far - size * .3, along) * .94);
            if (vClear < .02) { gl_Position = vec4(2., 2., 2., 1.); return; }
          }
          // Nor may a petal or a spark at the very lens be a disc across the picture.
          else if (k < 7.5) { vClear = smoothstep(size * 2. + .15, size * 7. + .9, length(mv.xyz)); if (vClear < .02) { gl_Position = vec4(2., 2., 2., 1.); return; } }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight, uFogDensity, uTime; uniform vec3 uFogColor, uSkyHorizon, uSkyTop, uSunColor; uniform sampler2D uBehind;
        varying float vClear, vSize; varying vec2 vUv; varying float vAge; varying float vKind; varying float vSeed; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fb(vec2 p){ return n(p) * .55 + n(p * 2.1 + 7.3) * .29 + n(p * 4.3 + 3.1) * .16; }
        void main(){
          vec2 q = vUv * 2. - 1.;
          float r = length(q);
          float k = vKind;
          vec4 c;
          // Fire and smoke end softly against whatever they touch.
          float meet = 1.;
          if (k < .5 || (k > 1.5 && k < 2.5) || k > 7.5) {
            ivec2 s = textureSize(uBehind, 0);
            float solid = texelFetch(uBehind, clamp(ivec2(gl_FragCoord.xy * .5), ivec2(0), s - 1), 0).a;
            meet = solid > 0. ? clamp((solid - vDist) / max(vSize * .28, .12), 0., 1.) : 1.;
            if (meet <= 0.) discard;
          }
          if (k < .5) {
            // A tongue of flame: broad at the foot, drawn to a point, its edge
            // eaten by the air that streams up past it; hottest low and within.
            float y = vUv.y, up = uTime * 1.7 + vSeed * 40.;
            float sway = (fb(vec2(q.x * 1.3 + vSeed * 17., y * 2.2 - up)) - .5) * (.25 + y * 1.25);
            float half_ = .78 * pow(max(1. - y, 0.), .72) * smoothstep(-.02, .10, y);
            float body = 1. - abs(q.x + sway) / max(half_, .02);
            float eaten = fb(vec2(q.x * 2.6 + vSeed * 9., y * 3.4 - up * 1.35));
            float d = body + (eaten - .55) * (.7 + 1.5 * y) - vAge * vAge * .9;
            float a = smoothstep(.0, .42, d) * smoothstep(0., .10, vAge) * (1. - smoothstep(.62, 1., vAge));
            float heat = clamp(d * 1.0 + .22 - y * .6 - vAge * .5, 0., 1.);
            vec3 col = mix(vec3(.45, .045, .006), vec3(1.75, .36, .030), smoothstep(.0, .45, heat));
            col = mix(col, vec3(2.6, 1.22, .24), smoothstep(.45, 1., heat));
            // Flame laid on flame grows no brighter than flame.
            c = vec4(col * a, a * .86) * meet * vClear;
          } else if (k < 1.5) {
            float a = smoothstep(1., .0, r) * (1. - vAge);
            c = vec4(vec3(4., 1.6, .3) * a, 0.);
          } else if (k < 2.5 || k > 9.5) {
            bool plume = k > 9.5;
            // Rolling smoke: lobes on lobes, lit from the sky above and, near
            // its source, by the fire below.
            vec2 w = q * (plume ? 1.15 : 1.5) + vSeed * vec2(37., 19.);
            float t = uTime * (plume ? .10 : .3);
            float f1 = fb(w + t), f2 = fb(w * 1.9 + vec2(f1 * 1.6, -t * 1.4));
            float dens = smoothstep(1., .25, r + (f1 - .5) * .95 + (f2 - .5) * .45);
            float a = dens * (plume ? smoothstep(0., .07, vAge) * pow(1. - vAge, 1.15) * .80 : sin(vAge * 3.14159) * .5);
            vec3 N = normalize(vec3(q * .8 + (vec2(f2, f1) - .5) * 2.2, .75));
            vec3 sky = mix(uFogColor, uSkyHorizon, .5) * .55 + uSkyTop * max(N.y, 0.) * .7 + uSunColor * .05 * max(N.x * .5 + N.y * .6, 0.);
            vec3 col = (plume ? mix(vec3(.10, .085, .08), vec3(.30, .28, .28), smoothstep(.1, .8, vAge)) : vec3(.42, .38, .35)) * (.55 + .75 * f2) * (sky + .05);
            if (plume) col += vec3(1.25, .36, .06) * exp(-vAge * 9.) * (.25 + .75 * max(-N.y * .8 + .3, 0.)) * (.4 + .9 * f1);
            c = vec4(col * a, a) * meet * vClear;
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
            // The heavy ones are no beads: torn, and thinner in places.
            float torn = smoothstep(.025, .06, vSize), rough = n(q * 2.1 + vSeed * 23. + vAge * 2.) - .5;
            float a = smoothstep(1., .72, r + rough * torn * 1.3) * smoothstep(1., .9, vAge) * mix(1., .82 + rough * .3, torn);
            float wet = smoothstep(.34, .1, length(q - vec2(-.25, .3))) * mix(1., .35, torn);
            c = vec4((vec3(mix(.24, .15, torn), .008, .010) + wet * .22) * a * (1. - uNight * .6), a);
          } else if (k > 5.5) {
            // Air in water: a bright rim, a dark heart, and a spot of sky.
            float rim = smoothstep(.55, .92, r) * smoothstep(1., .94, r), spot = smoothstep(.28, .1, length(q - vec2(-.35, .4)));
            float a = step(r, 1.) * smoothstep(0., .06, vAge) * smoothstep(1., .96, vAge);
            c = vec4(vec3(.65, .9, .95) * (rim * .75 + spot * .9 + .06) * a * (1. - uNight * .7), a * (.10 + rim * .35));
          } else {
            float a = pow(smoothstep(1., 0., r), 3.) * (1. - vAge);
            c = vec4(vec3(3.2, 2., .6) * a, 0.);
          }
          if (k > .5 && k < 6.5 && !(k > 1.5 && k < 2.5)) c *= vClear;
          float f = 1. - exp(-vDist * uFogDensity * .6);
          c.rgb = mix(c.rgb, uFogColor * c.a, f * .7);
          gl_FragColor = c;
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.layers.set(WATER);
    if (smoky) { this.mesh.renderOrder = 4; return; }
    this.smoke = new Particles(Math.round(max / 4), true);
    this.mesh.add(this.smoke.mesh);
  }

  spawn(kind, x, y, z, vx, vy, vz, life, size, grow = 0) {
    if (this.smoke && SMOKY[kind]) return this.smoke.spawn(kind, x, y, z, vx, vy, vz, life, size, grow);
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
    this.smoke?.update();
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
