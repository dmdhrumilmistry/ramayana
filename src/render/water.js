// The southern ocean and the moats. A camera-following grid with summed
// Gerstner waves; colour from depth (read from a baked height texture),
// a painted fresnel to the sky, a sun or moon glitter path, and breaking
// foam along every shore.

import * as THREE from 'three';
import { U } from './look.js';
import { NOISE_GLSL } from './sky.js';
import { heightAt } from '../world/terrain.js';
import { WORLD } from '../world/layout.js';

export function bakeHeightTexture(res = 768) {
  const data = new Float32Array(res * res);
  const x0 = WORLD.cx - WORLD.size / 2, z0 = WORLD.cz - WORLD.size / 2;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      data[j * res + i] = heightAt(x0 + ((i + 0.5) / res) * WORLD.size, z0 + ((j + 0.5) / res) * WORLD.size);
    }
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.FloatType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const WAVES = /* glsl */ `
// Four Gerstner waves: (dirX, dirZ, steepness, wavelength)
const vec4 W0 = vec4( 0.8,  0.6, .22, 62.);
const vec4 W1 = vec4(-0.4,  0.9, .18, 31.);
const vec4 W2 = vec4( 0.95,-0.3, .14, 17.);
const vec4 W3 = vec4( 0.2, -1.0, .10,  9.);
vec3 gerstner(vec4 w, vec2 p, float t, float amp, inout vec3 tang, inout vec3 bin){
  float k = 6.28318 / w.w;
  float c = sqrt(9.8 / k);
  vec2 d = normalize(w.xy);
  float f = k * (dot(d, p) - c * t);
  float a = w.z / k * amp;
  tang += vec3(-d.x * d.x * (w.z * amp * sin(f)), d.x * (w.z * amp * cos(f)), -d.x * d.y * (w.z * amp * sin(f)));
  bin  += vec3(-d.x * d.y * (w.z * amp * sin(f)), d.y * (w.z * amp * cos(f)), -d.y * d.y * (w.z * amp * sin(f)));
  return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
}
`;

export function makeWater({ level = 0, size = 3600, seg = 220, amp = 1, heightTex, still = false } = {}) {
  const uniforms = {
    ...U,
    uLevel: { value: level },
    uAmp: { value: amp },
    tHeight: { value: heightTex },
    uWorld: { value: new THREE.Vector4(WORLD.cx - WORLD.size / 2, WORLD.cz - WORLD.size / 2, WORLD.size, 0) },
    uStill: { value: still ? 1 : 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    vertexShader: /* glsl */ `
      uniform float uTime, uLevel, uAmp;
      varying vec3 vW; varying vec3 vN; varying float vCrest;
      ${WAVES}
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.);
        vec2 p = wp.xz;
        vec3 tang = vec3(1., 0., 0.), bin = vec3(0., 0., 1.);
        vec3 o = vec3(0.);
        o += gerstner(W0, p, uTime, uAmp, tang, bin);
        o += gerstner(W1, p, uTime, uAmp, tang, bin);
        o += gerstner(W2, p, uTime, uAmp, tang, bin);
        o += gerstner(W3, p, uTime, uAmp, tang, bin);
        wp.xyz += o;
        wp.y = uLevel + o.y;
        vW = wp.xyz;
        vN = normalize(cross(bin, tang));
        vCrest = o.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLevel, uNight, uFogDensity, uFire, uStill;
      uniform vec3 uSunDir, uMoonDir, uSkyTop, uSkyHorizon, uSkyGlow, uSunColor, uFogColor;
      uniform sampler2D tHeight; uniform vec4 uWorld; uniform vec3 uWhirl;
      varying vec3 vW; varying vec3 vN; varying float vCrest;
      ${NOISE_GLSL}
      void main(){
        if (uWhirl.z > 0. && distance(vW.xz, uWhirl.xy) < uWhirl.z) discard;
        vec2 huv = (vW.xz - uWorld.xy) / uWorld.z;
        float ground = texture2D(tHeight, huv).r;
        float depth = uLevel - ground;
        // Fine ripples from noise derivatives.
        vec2 q = vW.xz * .12 + uTime * vec2(.05, .03);
        float e = .3;
        float n0 = fbm2(q), nx = fbm2(q + vec2(e, 0.)), nz = fbm2(q + vec2(0., e));
        vec3 N = normalize(vN + vec3(n0 - nx, 0., n0 - nz) * 1.6);
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1. - max(dot(N, V), 0.), 4.) * .85 + .05;
        // Painted reflection of the sky band facing the eye.
        vec3 R = reflect(-V, N);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(R.y, 0., 1.), .5));
        sky += uSkyGlow * pow(max(dot(R, uSunDir), 0.), 8.) * .8;
        // Body colour by depth: turquoise shallows, deep indigo sea.
        vec3 shallow = vec3(.08, .42, .42), deep = vec3(.01, .06, .14);
        vec3 body = mix(shallow, deep, smoothstep(0., 22., depth));
        body *= mix(vec3(1.), vec3(.25, .3, .5), uNight);
        body += uSkyGlow * .08;
        vec3 col = mix(body, sky, fres);
        // Glitter path toward the sun, or the moon at night.
        vec3 L = normalize(mix(uSunDir, uMoonDir, uNight));
        vec3 Hh = normalize(L + V);
        float spec = pow(max(dot(N, Hh), 0.), 240.);
        float glit = step(.62, vnoise(vW.xz * 2.2 + uTime * 1.7));
        col += mix(uSunColor * 4., vec3(1.4, 1.45, 1.7), uNight) * spec * (1.2 + 3. * glit);
        // Shore foam: bands that breathe with the swell.
        float shore = smoothstep(3.5, 0., depth) * step(-.5, depth);
        float bands = sin(depth * 3. - uTime * 1.8 + fbm2(vW.xz * .1) * 6.) * .5 + .5;
        float foam = shore * smoothstep(.45, .8, bands * (.6 + .6 * fbm2(vW.xz * .4 + uTime * .2)));
        foam += smoothstep(1.2, 2.4, vCrest) * .5 * (1. - uStill);
        vec3 foamC = mix(vec3(.95, .92, .85), vec3(.35, .38, .5), uNight);
        col = mix(col, foamC, clamp(foam, 0., .9));
        // Burning Lanka reflected.
        col += vec3(1.2, .4, .1) * uFire * fres * .5;
        // Fog.
        float dist = length(vW - cameraPosition);
        float f = 1. - exp(-dist * uFogDensity * .7);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.follow = !still;
  return mesh;
}

/** Wave height at a point, matching the shader, for floating and splashes. */
export function waveHeight(x, z, t, amp = 1) {
  const W = [[0.8, 0.6, 0.22, 62], [-0.4, 0.9, 0.18, 31], [0.95, -0.3, 0.14, 17], [0.2, -1, 0.1, 9]];
  let y = 0;
  for (const w of W) {
    const k = (Math.PI * 2) / w[3];
    const c = Math.sqrt(9.8 / k);
    const l = Math.hypot(w[0], w[1]);
    const f = k * ((w[0] / l) * x + (w[1] / l) * z - c * t);
    y += (w[2] / k) * amp * Math.sin(f);
  }
  return y;
}
