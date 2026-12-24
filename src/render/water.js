// The southern ocean, the moats and the pools. The sea is a camera-following
// grid of Gerstner waves that flatten as they come into the shallows; the
// moats and pools are still. Both share one surface: ripples from a tiling
// sheet, a true Fresnel reflection of the sky, water that takes the light
// out of what lies under it by depth (so a clear shallow shows its bed and a
// deep sea none), foam on the shore, and rings and a wake about the swimmer.

import * as THREE from 'three';
import { U } from './look.js';
import { NOISE_GLSL } from './sky.js';
import { clamp, smoothstep } from '../core/math.js';
import { heightAt } from '../world/terrain.js';
import { WORLD } from '../world/layout.js';

const X0 = WORLD.cx - WORLD.size / 2, Z0 = WORLD.cz - WORLD.size / 2;
const NEAR = 0.1; // how much finer the net is at its middle
let bed = null; // { data, res }: the ground under the sea, as the shader sees it

export function bakeHeightTexture(res = 768) {
  const data = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      data[j * res + i] = heightAt(X0 + ((i + 0.5) / res) * WORLD.size, Z0 + ((j + 0.5) / res) * WORLD.size);
    }
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.FloatType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  bed = { data, res };
  return tex;
}

function bedAt(x, z) {
  if (!bed) return -100;
  const { data, res } = bed;
  const u = clamp(((x - X0) / WORLD.size) * res - 0.5, 0, res - 1.001), v = clamp(((z - Z0) / WORLD.size) * res - 0.5, 0, res - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * res + i;
  return (data[k] * (1 - a) + data[k + 1] * a) * (1 - b) + (data[k + res] * (1 - a) + data[k + res + 1] * a) * b;
}

// The swell: (dirX, dirZ, steepness, wavelength). A wind sea: long waves close
// to the wind, short ones spread wider, no two lengths in step.
const SWELL = [[0.80, 0.60, 0.085, 83], [0.55, 0.84, 0.085, 47], [0.97, 0.26, 0.085, 29], [0.36, 0.93, 0.08, 18.7], [1.0, -0.12, 0.075, 12.1], [0.05, 1.0, 0.07, 7.9]];
// Waves come in sets: they rise and lie down again over some hundred metres.
const SETS = [[0.0213, 0.0087], [-0.0109, 0.0171]];
const sets = (x, z, t) => 0.78 + 0.32 * Math.sin(x * SETS[0][0] + z * SETS[0][1] - t * 0.11) + 0.26 * Math.sin(x * SETS[1][0] + z * SETS[1][1] + t * 0.07);
const vec4 = (w) => `vec4(${w.map((n) => n.toFixed(3)).join(', ')})`;

const WAVES = /* glsl */ `
float sets(vec2 p, float t){ return .78 + .32 * sin(p.x * .0213 + p.y * .0087 - t * .11) + .26 * sin(p.x * -.0109 + p.y * .0171 + t * .07); }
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

const BED = /* glsl */ `
uniform sampler2D tHeight; uniform vec4 uWorld;
float bedAt(vec2 p){
  float res = float(textureSize(tHeight, 0).x);
  vec2 u = clamp((p - uWorld.xy) / uWorld.z * res - .5, vec2(0.), vec2(res - 1.001));
  ivec2 i = ivec2(floor(u)); vec2 f = fract(u);
  return mix(mix(texelFetch(tHeight, i, 0).r, texelFetch(tHeight, i + ivec2(1, 0), 0).r, f.x),
             mix(texelFetch(tHeight, i + ivec2(0, 1), 0).r, texelFetch(tHeight, i + ivec2(1, 1), 0).r, f.x), f.y);
}
`;

let ripples = null;
/** Wind ripples: many small waves of whole periods, as slopes in one tile. */
function rippleSheet() {
  if (ripples) return ripples;
  const n = 256, d = new Uint8Array(n * n * 4), w = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (w.length < 34) {
    const kx = Math.round((rnd() - 0.5) * 34), ky = Math.round((rnd() - 0.35) * 30), k = Math.hypot(kx, ky);
    if (k < 2 || k > 20) continue;
    w.push([kx, ky, rnd() * 6.283, 1.15 / k ** 0.62]);
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let sx = 0, sy = 0, h = 0;
    for (const [kx, ky, ph, a] of w) {
      const t = 6.28318 * ((kx * x + ky * y) / n) + ph, k = Math.hypot(kx, ky);
      // Sharpened crests, as wind draws them.
      const c = Math.cos(t) * Math.exp(Math.sin(t) - 1) * a;
      sx += (c * kx) / k; sy += (c * ky) / k; h += Math.exp(Math.sin(t) - 1) * a;
    }
    const p = (y * n + x) * 4;
    d[p] = clamp(128 + sx * 62, 0, 255); d[p + 1] = clamp(128 + sy * 62, 0, 255); d[p + 2] = clamp(h * 34, 0, 255); d[p + 3] = 255;
  }
  ripples = new THREE.DataTexture(d, n, n);
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
  ripples.magFilter = THREE.LinearFilter; ripples.minFilter = THREE.LinearMipmapLinearFilter;
  ripples.generateMipmaps = true; ripples.anisotropy = 4; ripples.needsUpdate = true;
  return ripples;
}

/**
 * `still`: a moat or pool, whose geometry carries the depth of its water in a
 * `bed` attribute. `hole`: leave out the middle, where the near sea lies.
 */
export function makeWater({ level = 0, size = 3600, seg = 220, amp = 1, heightTex, still = false, hole = 0 } = {}) {
  const uniforms = {
    ...U,
    uLevel: { value: level },
    uAmp: { value: amp },
    tHeight: { value: heightTex },
    tRipple: { value: rippleSheet() },
    uWorld: { value: new THREE.Vector4(X0, Z0, WORLD.size, 0) },
    uHole: { value: hole },
    uCell: { value: (size / seg) * NEAR },
    uWarp: { value: still || hole ? 0 : (12 * (1 - NEAR)) / NEAR / (size * size) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    defines: still ? { STILL: 1 } : {},
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime, uLevel, uAmp, uCell, uWarp;
      varying vec3 vW; varying vec3 vN; varying float vCrest; varying float vDepth; varying float vAmp; varying vec2 vP;
      #ifdef STILL
      attribute float bed;
      #else
      ${BED}
      #endif
      ${WAVES}
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.);
        #ifdef STILL
          vDepth = bed; vCrest = 0.; vN = vec3(0., 1., 0.); vAmp = 0.; vP = wp.xz;
          wp.y = uLevel;
        #else
          vec2 p = wp.xz;
          vDepth = uLevel - bedAt(p);
          // Waves lie down as the bottom rises, and far off toward the horizon.
          float off = distance(p, cameraPosition.xz);
          float amp = uAmp * (.12 + .88 * smoothstep(1., 16., vDepth)) * sets(p, uTime) * (1. - smoothstep(1100., 1700., off));
          vAmp = amp; vP = p;
          // The net widens outward; a wave finer than its mesh is left to the shading.
          float mesh = uCell * (1. + uWarp * off * off);
          vec3 tang = vec3(1., 0., 0.), bin = vec3(0., 0., 1.);
          vec3 o = vec3(0.);
          ${SWELL.map((w) => `o += gerstner(${vec4(w)}, p, uTime, amp * smoothstep(.42, .22, mesh / ${w[3].toFixed(1)}), tang, bin);`).join('\n          ')}
          wp.xyz += o;
          wp.y = uLevel + o.y;
          vN = normalize(cross(bin, tang));
          vCrest = o.y;
        #endif
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uFogDensity, uFire, uHole;
      uniform vec3 uSunDir, uMoonDir, uSkyTop, uSkyHorizon, uSkyGlow, uSunColor, uFogColor, uWhirl;
      uniform vec4 uWake, uWakeDir;
      uniform sampler2D tRipple;
      varying vec3 vW; varying vec3 vN; varying float vCrest; varying float vDepth; varying float vAmp; varying vec2 vP;
      ${NOISE_GLSL}
      ${WAVES}
      void main(){
        if (uWhirl.z > 0. && distance(vW.xz, uWhirl.xy) < uWhirl.z) discard;
        if (uHole > 0. && max(abs(vW.x - cameraPosition.x), abs(vW.z - cameraPosition.z)) < uHole) discard;
        float dist = length(vW - cameraPosition);
        vec3 V = (cameraPosition - vW) / dist;
        // Ripples at two scales, drifting apart; the finer dies off far away.
        #ifdef STILL
          const float S = .16, K = .35;
        #else
          const float S = .052, K = .85;
        #endif
        vec3 r1 = texture2D(tRipple, vW.xz * S + uTime * vec2(.013, .021)).xyz;
        vec3 r2 = texture2D(tRipple, vW.zx * S * 2.7 + uTime * vec2(-.031, .024)).xyz;
        float calm = 1. / (1. + dist * .004);
        vec2 slope = ((r1.xy - .5) + (r2.yx - .5) * .7) * K * calm;

        // Rings spreading from whoever is in the water, and the wake behind.
        float froth = 0.;
        vec2 wd = vW.xz - uWake.xy;
        float wr = length(wd);
        if (uWake.w > .01 && wr < 14.) {
          float s = uWake.z;
          float ring = sin(wr * 9. / s - uTime * 9.) * exp(-wr * .42 / s) * smoothstep(.1 * s, .5 * s, wr);
          slope += wd / max(wr, .01) * ring * .5 * uWake.w;
          float back = -dot(wd, uWakeDir.xy), side = abs(dot(wd, vec2(-uWakeDir.y, uWakeDir.x)));
          float go = uWakeDir.z;
          // The V of the bow wave, and torn water where the feet kick.
          float e = (side - back * .36) / (.10 * s + max(back, 0.) * .05), rim = (wr - .34 * s) / (.12 * s);
          float arm = exp(-e * e) * smoothstep(-.4 * s, .3 * s, back) * exp(-back * .32 / s);
          slope += vec2(-uWakeDir.y, uWakeDir.x) * sign(dot(wd, vec2(-uWakeDir.y, uWakeDir.x))) * arm * .7 * go;
          float torn = r2.z * 1.4 + vnoise(vW.xz * 7. / s + uTime * 2.) * .8;
          froth = smoothstep(.85, 1.5, torn * (exp(-side * side * 7. / (s * s)) * smoothstep(-.2 * s, .5 * s, back) * exp(-back * .5 / s) * go * 1.5
            + exp(-rim * rim) * (.45 + .5 * go) + arm * go * .55) * 1.6 * uWake.w);
        }
        vec3 Nw = vN;
        float crest = vCrest, pinch = 0.;
        #ifndef STILL
        {
          // The same waves again, pixel by pixel; those too fine to see fade.
          float px = dist * .0016 / max(V.y, .08);
          vec3 tang = vec3(1., 0., 0.), bin = vec3(0., 0., 1.), o = vec3(0.);
          ${SWELL.map((w) => `o += gerstner(${vec4(w)}, vP, uTime, vAmp * smoothstep(.5, .12, px / ${w[3].toFixed(1)}), tang, bin);`).join('\n          ')}
          Nw = normalize(cross(bin, tang));
          crest = o.y;
          pinch = 1. - (tang.x * bin.z - tang.z * bin.x); // the surface drawn together at a crest
          // Slicks and gusts: the wind does not ruffle it all alike.
          slope *= .55 + .9 * vnoise(vW.xz * .0065 + uTime * .02) * (.6 + .8 * vnoise(vW.xz * .031 - uTime * .05));
        }
        #endif
        vec3 N = normalize(Nw + vec3(-slope.x, 0., -slope.y));

        vec3 L = normalize(mix(uSunDir, uMoonDir, uNight));
        vec3 light = mix(vec3(1.), vec3(.10, .13, .22), uNight);
        #ifdef STILL
          vec3 deep = vec3(.018, .085, .078) * light, shallow = vec3(.075, .21, .17) * light;
        #else
          vec3 deep = vec3(.006, .045, .085) * light, shallow = vec3(.03, .26, .27) * light;
        #endif

        if (!gl_FrontFacing) {
          // From below: the sky squeezed into a bright window overhead, and
          // round it the water's own dimness mirrored back.
          float c = abs(dot(N, V));
          float window = smoothstep(.60, .74, c);
          vec3 above = mix(uSkyHorizon, uSkyTop, .4) * 1.1 + uSkyGlow * .3;
          gl_FragColor = vec4(mix(shallow * .8, above, window * .85), .96);
          return;
        }

        float depth = max(vDepth, 0.);
        float nv = max(dot(N, V), 0.);
        float fres = .02 + .98 * pow(1. - nv, 5.);
        fres = min(fres, .82);
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(R.y, .45)) * .92;
        sky += uSkyGlow * pow(max(dot(R, uSunDir), 0.), 8.) * .5 * (1. - uNight);

        // What the water does to light passing down to the bed and back.
        float path = depth * (1. + .8 / max(nv, .3));
        float clear = exp(-path * .30);
        vec3 body = mix(deep, shallow, exp(-depth * .13));
        // Light caught in the thin tops of the waves.
        body += shallow * max(crest, 0.) * .14 * (.4 + .6 * pow(max(dot(-V, L), 0.), 2.));
        vec3 col = mix(body, sky, fres);
        float alpha = 1. - clear * (1. - fres);

        // Sun or moon on the ripples.
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.), 420.) * 5. + pow(max(dot(N, H), 0.), 60.) * .16;
        vec3 shine = mix(uSunColor, vec3(.9, .95, 1.15), uNight) * spec * (.25 + .75 * fres / (.02 + fres));
        col += min(shine, vec3(2.2));
        alpha = max(alpha, min(1., spec));

        // Foam where the swell breaks on the shore, and on the highest crests.
        float lace = r1.z * .55 + r2.z * .6;
        #ifndef STILL
          float shore = smoothstep(2.6, 0., depth);
          float bands = sin(depth * 3.4 + uTime * 1.3 + vnoise(vW.xz * .12) * 7.) * .5 + .5;
          float foam = shore * smoothstep(.62, 1.05, bands * .55 + lace * .8);
          // White horses: only where a crest pinches, torn into lace.
          foam += smoothstep(.30, .52, pinch + lace * .16 - .09) * smoothstep(.35, .75, lace) * .55 * smoothstep(700., 150., dist);
        #else
          float foam = smoothstep(.16, .0, depth) * .35;
        #endif
        foam = clamp(foam + froth, 0., .92);
        vec3 foamC = mix(vec3(.72, .73, .71), vec3(.13, .16, .23), uNight) * (.75 + .25 * lace);
        col = mix(col, foamC, foam);
        alpha = max(alpha, foam);
        // Burning Lanka reflected.
        col += vec3(1.2, .4, .1) * uFire * fres * .5;
        float f = 1. - exp(-dist * uFogDensity * .7);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, clamp(max(alpha, f), 0., 1.));
      }`,
  });
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  // A net close-meshed round the camera and wide far out.
  if (!still && !hole) {
    const P = geo.attributes.position, warp = (v) => { const u = (2 * v) / size; return (size / 2) * (NEAR * u + (1 - NEAR) * u * u * u); };
    for (let i = 0; i < P.count; i++) P.setXYZ(i, warp(P.getX(i)), 0, warp(P.getZ(i)));
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = still;
  mesh.userData.follow = !still && (size / seg) * (hole ? 1 : NEAR * 2);
  return mesh;
}

/** How high the sea stands at (x, z), matching the shader. */
export function waveHeight(x, z, t, amp = 1) {
  const a0 = amp * (0.12 + 0.88 * smoothstep(1, 16, -bedAt(x, z))) * sets(x, z, t);
  let px = x, pz = z, y = 0;
  // The waves also carry the surface sideways: find the point that is here.
  for (let n = 0; n < 3; n++) {
    let ox = 0, oz = 0;
    y = 0;
    for (const [dx, dz, s, len] of SWELL) {
      const k = (Math.PI * 2) / len, c = Math.sqrt(9.8 / k), l = Math.hypot(dx, dz);
      const f = k * ((dx / l) * px + (dz / l) * pz - c * t), a = (s / k) * a0;
      ox += (dx / l) * a * Math.cos(f); oz += (dz / l) * a * Math.cos(f);
      y += a * Math.sin(f);
    }
    px = x - ox; pz = z - oz;
  }
  return y;
}
