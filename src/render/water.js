// The southern ocean, the moats and the pools. The sea is a camera-following
// grid of Gerstner waves that flatten as they come into the shallows; the
// moats and pools are still. Both share one surface: ripples from a tiling
// sheet, a true Fresnel reflection of the sky, water that takes the light
// out of what lies under it by depth (so a clear shallow shows its bed and a
// deep sea none), foam on the shore, and rings and a wake about the swimmer.

import * as THREE from 'three';
import { U } from './look.js';
import { WATER } from './post.js';
import { DROPS_GLSL, NOISE_GLSL } from './sky.js';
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
export function rippleSheet() {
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
    transparent: true, // drawn after the solid world, which it refracts and mirrors itself
    blending: THREE.NoBlending,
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
          float amp = uAmp * (.12 + .88 * smoothstep(1., 16., vDepth)) * (.05 + .95 * smoothstep(-3800., -3350., p.y)) * sets(p, uTime) * (1. - smoothstep(1100., 1700., off));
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
      uniform vec4 uWake, uWakeDir, uRain;
      uniform sampler2D tRipple, uBehind;
      uniform mat4 uProj; uniform float uMirror;
      varying vec3 vW; varying vec3 vN; varying float vCrest; varying float vDepth; varying float vAmp; varying vec2 vP;
      ${NOISE_GLSL}
      ${WAVES}
      ${DROPS_GLSL}
      float far(vec2 uv){ ivec2 s = textureSize(uBehind, 0); return texelFetch(uBehind, clamp(ivec2(uv * vec2(s)), ivec2(0), s - 1), 0).a; }
      // The same between its pixels (it is half the size of the screen), but
      // never across an edge.
      float farOn(vec2 uv){
        ivec2 s = textureSize(uBehind, 0) - 1; vec2 p = uv * vec2(s + 1) - .5, f = fract(p); ivec2 i = ivec2(floor(p)), o = ivec2(1, 0);
        #define AT(q) texelFetch(uBehind, clamp(q, ivec2(0), s), 0).a
        vec4 d = vec4(AT(i), AT(i + o), AT(i + o.yx), AT(i + 1));
        float lo = min(min(d.x, d.y), min(d.z, d.w)), hi = max(max(d.x, d.y), max(d.z, d.w));
        return hi - lo > .04 * lo ? far(uv) : mix(mix(d.x, d.y, f.x), mix(d.z, d.w, f.x), f.y);
      }
      vec3 shot(vec3 v){ vec4 c = uProj * vec4(v, 1.); return vec3(c.xy / c.w * .5 + .5, -v.z); }
      /**
       * What the water mirrors: a ray from it, walked over the picture of the
       * solid world. rgb, and how sure it is. Past everything it takes the
       * sky as drawn, clouds and all.
       */
      vec4 mirror(vec3 p, vec3 d, float jitter){
        float t = .25 + length(p) * .012, last = 0.;
        float grow = pow(900. / t, 1. / uMirror);
        t *= 1. + (grow - 1.) * jitter * .15;
        // A ray that leads away cannot meet what stands nearer than the water:
        // that only hides the view of it, like leaves before the camera.
        float near = d.z < 0. ? shot(p).z * .97 : 0.;
        for (float i = 0.; i < 32.; i++) {
          if (i >= uMirror) break;
          vec3 q = p + d * t;
          if (q.z > -.2) return vec4(0.);
          vec3 s = shot(q);
          // Past the side of the picture, what stands at its edge goes on.
          s.x = clamp(s.x, .002, .998);
          if (s.y < 0. || s.y > 1.) return vec4(0.);
          float z = far(s.xy);
          if (s.z > z && z > near) {
            // Went behind something: close in on where it was met.
            float a = last, b = t;
            for (int k = 0; k < 5; k++) { float m = (a + b) * .5; vec3 h = shot(p + d * m); h.x = clamp(h.x, .002, .998); if (h.z > far(h.xy)) b = m; else a = m; }
            vec3 h = shot(p + d * b);
            h.x = clamp(h.x, .002, .998);
            float over = h.z - far(h.xy);
            if (over < 1.5 + b * .35) {
              float e = smoothstep(0., .04, h.y) * smoothstep(0., .04, 1. - h.y);
              return vec4(textureLod(uBehind, h.xy, 1.2 + min(b * .02, 1.6)).rgb, e);
            }
          }
          last = t; t *= grow;
        }
        vec3 s = shot(p + d * 4000.);
        s.x = clamp(s.x, .002, .998);
        if (s.y < 0. || s.y > 1. || far(s.xy) < 2500.) return vec4(0.);
        float e = smoothstep(0., .06, s.y) * smoothstep(0., .06, 1. - s.y);
        return vec4(textureLod(uBehind, s.xy, 2.).rgb, e);
      }
      void main(){
        if (uWhirl.z > 0. && distance(vW.xz, uWhirl.xy) < uWhirl.z) discard;
        if (uHole > 0. && max(abs(vW.x - cameraPosition.x), abs(vW.z - cameraPosition.z)) < uHole) discard;
        float dist = length(vW - cameraPosition);
        vec3 V = (cameraPosition - vW) / dist;
        // Ripples at two scales, drifting apart; the finer dies off far away.
        #ifdef STILL
          const float S = .13, K = .15;
        #else
          const float S = .052;
          // Inland it is a lake: calmer, and green with what lives in it.
          float inland = smoothstep(-3420., -3620., vW.z), K = mix(.85, .30, inland);
        #endif
        vec3 r1 = texture2D(tRipple, vW.xz * S + uTime * vec2(.013, .021)).xyz;
        vec3 r2 = texture2D(tRipple, vW.zx * S * 2.7 + uTime * vec2(-.031, .024)).xyz;
        float calm = 1. / (1. + dist * .004);
        // A third, broad and turned, so that no tile is ever seen to repeat.
        vec2 broad = texture2D(tRipple, mat2(.8, .6, -.6, .8) * vW.xz * S * .21 + uTime * vec2(.006, -.004)).xy - .5;
        vec2 slope = ((r1.xy - .5) + (r2.yx - .5) * .7 + broad * .8) * K * calm;

        // Rain beats the small waves flat and pits the face of the water.
        if (uRain.y > .01) {
          slope *= 1. - .35 * uRain.y;
          if (dist < 34.) slope += dropRings(vW.xz * .8, uTime, uRain.y) * .42 * smoothstep(34., 8., dist);
          slope += (vnoise(vW.xz * 5. + uTime * 7.) - .5) * .10 * uRain.y * smoothstep(10., 40., dist);
        }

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
        vec3 light = mix(vec3(1.), vec3(.10, .13, .22), uNight) * (1. - .62 * uRain.w);
        #ifdef STILL
          vec3 deep = vec3(.014, .040, .030) * light, shallow = vec3(.050, .105, .070) * light;
          const vec3 TAKE = vec3(.62, .30, .42);
        #else
          vec3 deep = mix(vec3(.004, .028, .045), vec3(.012, .036, .030), inland) * light, shallow = mix(vec3(.018, .150, .160), vec3(.045, .092, .062), inland) * light;
          vec3 TAKE = mix(vec3(.36, .075, .060), vec3(.46, .20, .30), inland);
        #endif

        if (!gl_FrontFacing) {
          // From below: the sky squeezed into a bright window overhead, and
          // round it the water's own dimness mirrored back.
          float c = abs(dot(N, V));
          float window = smoothstep(.60, .74, c);
          vec2 up = clamp(gl_FragCoord.xy / vec2(textureSize(uBehind, 0) * 2) + (mat3(viewMatrix) * (N - vec3(0., 1., 0.))).xy * .12, vec2(.002), vec2(.998));
          vec3 above = texture2D(uBehind, up).rgb;
          gl_FragColor = vec4(mix(shallow * .8, above, window * .85), 1.);
          return;
        }

        // The world under the surface, bent by the ripples: seen through as
        // much water as truly lies between.
        vec3 v0 = (viewMatrix * vec4(vW, 1.)).xyz;
        vec2 uv = shot(v0).xy;
        vec3 Nv = mat3(viewMatrix) * (N - Nw * .6);
        // The picture's distances are kept in half precision: far off they go
        // by steps, which would draw stripes along a beach. A grain as large
        // as the step hides them.
        float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) * exp2(floor(log2(max(-v0.z, 1.))) - 10.) * 1.5;
        float under = max(farOn(uv) + v0.z + grain, 0.);
        vec2 bent = clamp(uv + Nv.xy * vec2(.16, .22) * min(1., under * .35) / (1. + dist * .06), vec2(.002), vec2(.998));
        float gap = farOn(bent) + v0.z + grain;
        // Something stands before the water there, or out of it beyond?
        float beyond = farOn(bent);
        vec3 there = vec3((bent * 2. - 1.) * beyond / vec2(uProj[0][0], uProj[1][1]), -beyond);
        if (gap <= 0. || (beyond < 60. && cameraPosition.y + dot(viewMatrix[1].xyz, there) > vW.y - .005 + beyond * .002)) { bent = uv; gap = under; }
        gap *= dist / max(-v0.z, .01);                    // along the ray, not the lens axis
        float depth = min(gap * max(V.y, .06), 400.);     // straight down
        // Water behind the edge of what was drawn still knows its bed.
        if (gap > 2000.) depth = max(vDepth, 0.);
        float nv = max(dot(N, V), 0.);
        float fres = .02 + .98 * pow(1. - nv, 5.);
        fres = min(fres, .92);
        vec3 bed3 = vW - V * min(gap, 200.);
        vec3 seen = textureLod(uBehind, bent, min(gap * .12, 1.6)).rgb;
        // The ripples gather the sun into bright threads on the bed.
        float c1 = texture2D(tRipple, bed3.xz * .11 + uTime * vec2(.017, .023)).z, c2 = texture2D(tRipple, bed3.zx * .13 - uTime * vec2(.021, .015)).z;
        float thread = pow(1. - abs(c1 - c2) * 2.6, 8.);
        seen *= 1. + (thread * 1.5 - .35) * smoothstep(.15, .9, depth) * exp(-depth * .22) * (1. - uNight) * smoothstep(60., 20., dist);
        // Light goes down into water steeper than it came: where the bed falls away
        // the straight line of sight misses it, the bent one does not.
        float path = gap;
        #ifndef STILL
          path = min(gap, (max(vDepth, 0.) + .15) / sqrt(1. - (1. - V.y * V.y) * .565) * 1.1);
        #endif
        vec3 left = exp(-min(path * 1.15, 60.) * TAKE);
        #ifdef STILL
          float column = depth;
        #else
          float column = max(depth, vDepth); // (a fish near the top does not make the sea shallow)
        #endif
        vec3 body = mix(deep, shallow, exp(-column * .16));
        // Light caught in the thin tops of the waves.
        body += shallow * max(crest, 0.) * .16 * (.4 + .6 * pow(max(dot(-V, L), 0.), 2.));
        #ifndef STILL
          seen *= 1. - .5 * smoothstep(6., 20., column); // dim down there, with no bed to throw the light back
        #endif
        vec3 through = seen * left + body * (1. - left);

        // What it mirrors. A ripple smears a reflection up and down more than
        // across, so the mirrored ray leans on a calmer surface.
        // Far off, where many ripples share a pixel, it is calmer still.
        float ease = .5 / (1. + dist * .012);
        vec3 Nm = normalize(vec3(N.x * ease, 1., N.z * ease));
        vec3 Rm = reflect(-V, Nm);
        Rm.y = abs(Rm.y);
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(R.y, .45)) * .92;
        sky += uSkyGlow * pow(max(dot(R, uSunDir), 0.), 8.) * .5 * (1. - uNight);
        if (uMirror > 0. && fres > .025) {
          vec4 m = mirror(v0, normalize(mat3(viewMatrix) * Rm), fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453));
          sky = mix(sky, m.rgb, m.a);
        }
        vec3 col = mix(through, sky, fres);

        // Sun or moon on the ripples.
        vec3 H = normalize(L + V);
        // Near by, the light breaks up on ripples finer than those that bend the view.
        vec2 fine2 = (texture2D(tRipple, vW.xz * .47 + uTime * vec2(-.05, .04)).xy - .5) + (texture2D(tRipple, vW.zx * 1.31 + uTime * vec2(.07, .05)).xy - .5) * .8;
        vec3 Ns = normalize(N + vec3(fine2.x, 0., fine2.y) * .42 * smoothstep(90., 6., dist));
        float spec = pow(max(dot(Ns, H), 0.), 620.) * 6. + pow(max(dot(N, H), 0.), 60.) * .14;
        vec3 shine = mix(uSunColor, vec3(.9, .95, 1.15), uNight) * spec * (.25 + .75 * fres / (.02 + fres));
        col += min(shine, vec3(2.2));

        // Foam where the swell breaks on the shore, and on the highest crests.
        float lace = r1.z * .55 + r2.z * .6;
        #ifndef STILL
          // (The bed's map is coarse: by the sand, what is seen is truer.)
          float bedd = max(max(vDepth, 0.), min(depth, 4.)), shore = smoothstep(2.6, 0., bedd);
          float bands = sin(bedd * 3.4 + uTime * 1.3 + vnoise(vW.xz * .12) * 7.) * .5 + .5;
          // Lace that thins away from the sand, torn at two sizes.
          float fine = texture2D(tRipple, vW.xz * .31 + uTime * vec2(.02, -.013)).z * .6 + texture2D(tRipple, vW.zx * .83 - uTime * .017).z * .4;
          float foam = .62 * smoothstep(.0, .42, shore * (.12 + .80 * bands * bands) - 1.7 * (.99 - fine) + .12) * (1. - .93 * inland); // a lake has no surf
          // White horses: only where a crest pinches, torn into lace.
          foam += smoothstep(.30, .52, pinch + lace * .16 - .09) * smoothstep(.35, .75, lace) * .55 * smoothstep(700., 150., dist);
        #else
          float foam = 0.;
        #endif
        // A bright rim where it laps against rock, wall or leg; still water
        // has next to none.
        #ifdef STILL
          foam += smoothstep(.05, .0, depth) * smoothstep(.55, .95, lace) * .22;
        #else
          foam += smoothstep(.12, .0, depth) * smoothstep(.45, .85, lace) * .4 * (1. - .7 * inland);
        #endif
        foam = clamp(foam + froth, 0., .92);
        vec3 foamC = mix(vec3(.72, .73, .71), vec3(.13, .16, .23), uNight) * (.75 + .25 * lace);
        col = mix(col, foamC, foam);
        #ifndef STILL
        // A lake ends in a ragged lip a hair thin, not along the edges of the land's net.
        if (inland > 0. && depth < .3) {
          float lip = smoothstep(.0, .05, depth - (vnoise(vW.xz * 1.6) * .6 + vnoise(vW.xz * 5.7) * .3 + vnoise(vW.xz * 17.) * .1) * .15);
          col = mix(textureLod(uBehind, uv, 0.).rgb, col, mix(1., lip, inland));
        }
        #endif
        // Burning Lanka reflected.
        col += vec3(1.2, .4, .1) * uFire * fres * .5;
        float f = 1. - exp(-dist * uFogDensity * .7);
        // Far out it takes the very colour the sky has there, so that the two
        // meet in haze and not along a ruled line.
        float sdh = max(dot(normalize(vec3(-V.x, 0., -V.z)), uSunDir), 0.);
        vec3 brink = uSkyHorizon + uSkyGlow * (pow(sdh, 6.) * .9 + pow(sdh, 2.) * .25 * exp(-abs(uSunDir.y) * 3.));
        col = mix(col, mix(uFogColor, brink, smoothstep(.55, .97, f)), f);
        // At the edge of a sliver the values handed over can run far past
        // their ends; one such pixel would blaze across the whole picture.
        if (!(dot(col, col) < 1e5)) col = brink; else col = max(col, 0.);
        gl_FragColor = vec4(col, 1.);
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
  mesh.layers.set(WATER);
  mesh.userData.follow = !still && (size / seg) * (hole ? 1 : NEAR * 2);
  return mesh;
}

/** How far up the sand the sea runs just now: the height it reaches. (paint.js has the same sum.) */
export function swash(x, z, t) {
  if (z < -3450) return -9;
  const a = Math.sin(x * 0.021 + z * 0.013) * 2.6 + Math.sin(z * 0.047 - x * 0.031) * 1.4, s = 0.5 + 0.5 * Math.sin(t * 0.72 + a);
  return -0.05 + 0.44 * Math.sqrt(U.uGale.value) * s * s * (0.75 + 0.25 * Math.sin(t * 0.19 + a * 2.3));
}

/** How high the sea stands at (x, z), matching the shader. */
export function waveHeight(x, z, t, amp = 1) {
  const a0 = amp * (0.12 + 0.88 * smoothstep(1, 16, -bedAt(x, z))) * (0.05 + 0.95 * smoothstep(-3800, -3350, z)) * sets(x, z, t); // inland water is calm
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
