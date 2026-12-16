// Painted materials. Each is a MeshStandardMaterial (so it keeps real shadows,
// skinning and instancing) with extra shader code injected:
//   - world-space surface patterns (ashlar courses, hammered gold, lime
//     plaster, roof tiles, leaves, earth) so no texture files are needed,
//   - a watercolour wash: low-frequency hue drift and paper grain,
//   - cool ink hatching laid into the shadowed side,
//   - lit lamp windows that wake up at night,
//   - painterly height fog that takes the sky's colour.

import * as THREE from 'three';
import { U } from './look.js';
import { NOISE_GLSL } from './sky.js';

export const PATTERN = {
  none: 0, stone: 1, gold: 2, plaster: 3, tile: 4, leaf: 5, earth: 6, cloth: 7, skin: 8, water: 9,
};

const VERT_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
uniform float uTime;
uniform float uSway;
`;

const VERT_BODY = /* glsl */ `
{
  vec4 wp = vec4(transformed, 1.0);
  vec3 wn = objectNormal;
  #ifdef USE_BATCHING
    wp = batchingMatrix * wp;
  #endif
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    wn = mat3(instanceMatrix) * wn;
  #endif
  wp = modelMatrix * wp;
  vWPos = wp.xyz;
  vWNorm = normalize(mat3(modelMatrix) * wn);
}
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
uniform float uTime, uNight, uFogDensity, uPattern, uWindows, uFire, uInk, uFigure;
uniform vec3 uFogColor, uSkyHorizon, uSkyGlow, uSunDir, uShadowTint, uPlayer;
uniform float uSeeThrough;
${NOISE_GLSL}

vec3 triBlend(vec3 n){ vec3 b = pow(abs(n), vec3(4.)); return b / (b.x + b.y + b.z); }

// Pattern albedo modulation. Returns a multiplier for the base colour,
// and writes an emissive contribution (lit windows, embers).
vec3 surfacePattern(vec3 p, vec3 n, float kind, inout vec3 glow, inout float rough){
  vec3 b = triBlend(n);
  float grain = fbm3(p * 1.7);
  if (kind < .5) return vec3(1.);
  if (kind < 1.5) { // stone: coursed ashlar blocks with mortar lines
    vec2 uv = abs(n.y) > .7 ? p.xz : (b.x > b.z ? p.zy : p.xy);
    uv *= vec2(.9, 1.6);
    float row = floor(uv.y);
    uv.x += mod(row, 2.) * .5;
    vec2 f = fract(uv);
    float mortar = smoothstep(.0, .05, f.x) * smoothstep(1., .95, f.x) * smoothstep(.0, .07, f.y) * smoothstep(1., .93, f.y);
    float blockTone = .85 + .3 * hash12(floor(uv));
    return vec3(mix(.55, 1., mortar) * blockTone * (.85 + .3 * grain));
  }
  if (kind < 2.5) { // gold: hammered leaf, warmer in the hollows
    float h = fbm3(p * 6.);
    rough = .25 + .35 * h;
    return mix(vec3(.75, .55, .3), vec3(1.15, 1.05, .9), h);
  }
  if (kind < 3.5) { // lime plaster with lamp-lit windows
    float stain = fbm3(p * .35);
    vec3 m = vec3(.82 + .28 * stain) * (.92 + .1 * grain);
    if (uWindows > .5 && abs(n.y) < .3) {
      vec2 uv = b.x > b.z ? p.zy : p.xy;
      vec2 cell = floor(uv / vec2(3.2, 4.2));
      vec2 f = fract(uv / vec2(3.2, 4.2));
      float win = step(.3, f.x) * step(f.x, .7) * step(.25, f.y) * step(f.y, .78);
      float arch = step(length((f - vec2(.5, .78)) * vec2(1., 1.4)), .2);
      win = max(win, arch * step(.78, f.y));
      float lit = step(.38, hash12(cell + floor(p.y * .0)));
      float flick = .85 + .15 * sin(uTime * 3. + hash12(cell) * 40.);
      glow += win * lit * vec3(2.4, 1.25, .45) * flick * (.15 + uNight);
      m = mix(m, vec3(.12, .08, .06), win * (1. - lit));
    }
    return m;
  }
  if (kind < 4.5) { // roof tiles in rows
    vec2 uv = (b.y > .5 ? p.xz : (b.x > b.z ? p.zy : p.xy)) * vec2(1.4, 2.2);
    float r = fract(uv.y);
    float t = smoothstep(.0, .25, r) * (.75 + .25 * hash12(floor(uv)));
    return vec3(.7 + .35 * t);
  }
  if (kind < 5.5) { // foliage: clustered leaves, lighter tips
    float l = fbm3(p * 1.3 + vec3(0., uTime * .05, 0.));
    float l2 = vnoise3(p * 6.);
    return vec3(.6 + .6 * l) * (.85 + .3 * l2);
  }
  if (kind < 6.5) { // earth, handled by terrain shader colours; add grit
    return vec3(.85 + .3 * grain);
  }
  if (kind < 7.5) { // woven cloth
    vec2 uv = (b.x > b.z ? p.zy : p.xy) * 12.;
    float w = .9 + .1 * sin(uv.x * 3.14) * sin(uv.y * 3.14);
    return vec3(w * (.9 + .2 * grain));
  }
  if (kind < 8.5) { // skin and fur: fine strands
    float s = vnoise3(p * vec3(40., 8., 40.));
    return vec3(.9 + .2 * s);
  }
  return vec3(1.);
}
`;

const FRAG_COLOR = /* glsl */ `
{
  vec3 glowAdd = vec3(0.);
  float roughMod = -1.;
  if (uFigure < .5) {
    vec3 pm = surfacePattern(vWPos, normalize(vWNorm), uPattern, glowAdd, roughMod);
    // Watercolour wash: slow hue drift across large surfaces.
    float wash = fbm3(vWPos * .045);
    vec3 washTint = mix(vec3(1.06, .97, .9), vec3(.92, .98, 1.07), wash);
    diffuseColor.rgb *= pm * washTint;
  }
  vPatternGlow = glowAdd;
  vRough = roughMod;
}
`;

const FRAG_LIGHT_END = /* glsl */ `
{
  // How much of this pixel faces away from the key light: lay cool ink
  // hatching and a shadow tint into it, like a wash over a pen drawing.
  float lit = clamp(dot(reflectedLight.directDiffuse, vec3(.333)) / max(dot(diffuseColor.rgb, vec3(.333)), .02), 0., 4.);
  float shade = 1. - smoothstep(.05, .8, lit);
  vec2 sp = gl_FragCoord.xy;
  if (uFigure > .5) {
    // Figures keep their own texture detail: no hatching or paper, a lifted
    // shadow side and a bright rim so they read against the city.
    reflectedLight.indirectDiffuse *= mix(vec3(1.), uShadowTint * 1.3 + .65, shade * .35);
    float bandsF = floor(lit * 4. + .5) / 4.;
    reflectedLight.directDiffuse *= mix(1., clamp(bandsF / max(lit, .001), .7, 1.25), .2);
    vec3 Vf = normalize(cameraPosition - vWPos);
    float rimF = pow(1. - max(dot(normalize(vWNorm), Vf), 0.), 2.5);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * (uSkyGlow * .9 + vec3(.25)) * rimF * (1. - uNight * .5);
  } else {
  float hatch = smoothstep(.55, .9, sin((sp.x + sp.y) * .55 + vnoise(sp * .03) * 6.) * .5 + .5);
  float paper = vnoise(sp * .35) * .5 + vnoise(sp * 1.1) * .5;
  reflectedLight.indirectDiffuse *= mix(vec3(1.), uShadowTint * 1.6 + .45, shade * .45);
  reflectedLight.indirectDiffuse *= 1. - hatch * shade * shade * .14 * uInk;
  reflectedLight.directDiffuse *= .9 + paper * .2;
  // Soft bands on the lit side, the hallmark of a painted surface.
  float bands = floor(lit * 3. + .5) / 3.;
  reflectedLight.directDiffuse *= mix(1., clamp(bands / max(lit, .001), .6, 1.3), .35);
  // Warm rim along silhouettes facing the sky glow.
  vec3 V = normalize(cameraPosition - vWPos);
  float rim = pow(1. - max(dot(normalize(vWNorm), V), 0.), 3.);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uSkyGlow * rim * .35 * (1. - uNight * .6);
  }
}
`;

const FRAG_FOG = /* glsl */ `
{
  float dist = length(vWPos - cameraPosition);
  float fh = exp(-max(vWPos.y, 0.) * .012);
  float f = 1. - exp(-dist * uFogDensity * (.5 + fh));
  vec3 V = normalize(vWPos - cameraPosition);
  float sunward = pow(max(dot(V, uSunDir), 0.), 6.);
  vec3 fogC = mix(uFogColor, uSkyGlow * 1.1, sunward * .6);
  fogC += vec3(1., .3, .05) * uFire * .25;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, clamp(f, 0., 1.));
}
`;

/**
 * Patch a standard material into the painted style.
 * opts: { pattern, windows, ink, sway }
 */
export function paint(mat, opts = {}) {
  const pattern = PATTERN[opts.pattern ?? 'none'] ?? 0;
  mat.userData.painted = true;
  const own = {
    uPattern: { value: pattern },
    uWindows: { value: opts.windows ? 1 : 0 },
    uInk: { value: opts.ink ?? 1 },
    uSway: { value: opts.sway ?? 0 },
    uFigure: { value: opts.figure ? 1 : 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own);
    sh.vertexShader = VERT_HEAD + sh.vertexShader;
    if (opts.sway) {
      // Wind: sway foliage by height above its local origin.
      sh.vertexShader = sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 wo = (modelMatrix * vec4(0.,0.,0.,1.)).xyz;
          #ifdef USE_INSTANCING
            wo = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz;
          #endif
          float k = max(transformed.y, 0.) * uSway;
          transformed.x += sin(uTime * 1.3 + wo.x * .05 + wo.z * .07) * k * .04;
          transformed.z += cos(uTime * 1.1 + wo.z * .05) * k * .03;
        }`,
      );
    }
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_BODY);
    sh.fragmentShader = FRAG_HEAD + 'vec3 vPatternGlow; float vRough;\n' + sh.fragmentShader;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n if (vRough >= 0.) roughnessFactor = vRough;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vPatternGlow;',
      )
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT_END)
      .replace('#include <fog_fragment>', FRAG_FOG);
    if (opts.sway) {
      // Foliage is not in the camera's collider, so open a hole through any
      // leaves at the lens or on the line from the camera to Hanumān.
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          vec3 w = vWPos - cameraPosition;
          vec3 ab = uPlayer + vec3(0., 1.1, 0.) - cameraPosition;
          float L = length(ab);
          vec3 d = ab / max(L, 1e-3);
          float t = dot(w, d);
          float r = length(w - d * t);
          float wob = .25 * hash12(floor(vWPos.xz * 2.) + floor(vWPos.y * 2.));
          if (uSeeThrough > .5 && ((t > 0. && t < L - .8 && r < 1.15 + wob) || length(w) < 2. + wob)) discard;
        }`,
      );
    }
  };
  mat.customProgramCacheKey = () => `paint-${pattern}-${opts.windows ? 1 : 0}-${opts.sway ? 1 : 0}`;
  return mat;
}

/** Convenience: a painted standard material. */
export function painted(params, opts) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...params });
  return paint(m, opts);
}

/** The shared material set for architecture and nature. */
export function makeMaterials() {
  return {
    stone: painted({ vertexColors: true, roughness: 0.9 }, { pattern: 'stone' }),
    gold: painted({ vertexColors: true, metalness: 0.85, roughness: 0.35, emissive: 0x3a1a00, emissiveIntensity: 0.25 }, { pattern: 'gold', ink: 0.5 }),
    plaster: painted({ vertexColors: true, roughness: 0.8 }, { pattern: 'plaster', windows: true }),
    plain: painted({ vertexColors: true, roughness: 0.85 }, { pattern: 'plaster' }),
    tile: painted({ vertexColors: true, roughness: 0.7 }, { pattern: 'tile' }),
    leaf: painted({ vertexColors: true, roughness: 0.9 }, { pattern: 'leaf', sway: 1 }),
    bark: painted({ vertexColors: true, roughness: 0.95 }, { pattern: 'stone', ink: 0.7 }),
    cloth: painted({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }, { pattern: 'cloth', sway: 0.6 }),
    gem: painted({ vertexColors: true, metalness: 0.2, roughness: 0.15, emissive: 0x220011, emissiveIntensity: 1 }, { pattern: 'none', ink: 0.3 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, 0.9), toneMapped: false }),
  };
}
