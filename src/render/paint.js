// Painted materials. Each is a MeshStandardMaterial (so it keeps real shadows,
// skinning and instancing) with extra shader code injected:
//   - the texture sheets baked in Blender: carved walls and gold for the
//     city (with windows that light at night), leaves and bark for nature,
//   - a watercolour wash: low-frequency hue drift,
//   - soft shadows tinted by the sky, and a rim that lifts silhouettes,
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
#ifdef HAS_METAL
attribute float metal;
varying float vMetal;
#endif
#ifdef HAS_ROOM
attribute float room;
varying float vRoom;
#endif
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
  #ifdef HAS_METAL
  vMetal = metal;
  #endif
  #ifdef HAS_ROOM
  vRoom = room;
  #endif
  vWNorm = normalize(mat3(modelMatrix) * wn);
}
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
uniform vec3 uWhirl;
uniform float uTime, uNight, uFogDensity, uPattern, uWindows, uFire, uInk, uFigure, uSkin, uHair;
#ifdef HAS_METAL
varying float vMetal;
#endif
#ifdef HAS_ROOM
varying float vRoom;
#endif
uniform vec3 uFogColor, uSkyHorizon, uSkyGlow, uSunDir, uShadowTint, uPlayer, uKeyDir;
uniform float uSeeThrough;
#ifdef STRANDS
uniform vec3 uHairSun;
#endif
#ifdef PORES
uniform sampler2D uPores;
#endif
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
  if (kind < 6.5) {
    // The sea bed opens under Siṃhikā's whirlpool.
    if (uWhirl.z > 0. && distance(p.xz, uWhirl.xy) < uWhirl.z) discard;
    // The ground: grass, strata on the steep, flagstones in the city
    float R = length(p.xz);
    float d = length(p - cameraPosition);
    float fine = 1. - smoothstep(40., 160., d);
    vec3 c = vec3(.80 + .36 * grain);
    float steep = smoothstep(.86, .66, n.y);
    float strata = vnoise(vec2(p.y * .8 + vnoise3(p * .06) * 7., (p.x + p.z) * .05));
    c *= mix(vec3(1.), vec3(.66 + .62 * strata) * vec3(1.04, 1., .95), steep);
    float blades = vnoise(p.xz * vec2(9., 7.)) * .6 + vnoise(p.zx * 23.) * .4;
    c *= mix(1., .72 + .56 * blades, fine * (1. - steep));
    float city = smoothstep(429., 426., R) * step(119., R) * smoothstep(70.6, 71.4, p.y) * smoothstep(75.5, 74.5, p.y) * smoothstep(.97, .985, n.y) * smoothstep(104., 107., length(p.xz - vec2(215., 150.)));
    if (city > 0.) {
      vec2 uv = p.xz / 2.6;
      float row = floor(uv.y);
      uv.x += .5 * mod(row, 2.);
      vec2 q = fract(uv), id = floor(uv);
      vec2 w = fwidth(p.xz / 2.6) + .012;
      vec2 e = smoothstep(vec2(0.), w + .02, q) * smoothstep(vec2(0.), w + .02, 1. - q);
      float joint = mix(1., .52 + .48 * e.x * e.y, 1. - smoothstep(60., 190., d));
      float worn = .86 + .24 * hash12(id) + .12 * (fbm2(p.xz * 1.3) - .5);
      vec3 flag = mix(vec3(.93, .82, .70), vec3(1.0, .93, .86), hash12(id + 7.)) * worn * joint;
      // A darker border of inlay every ninth course.
      flag *= mix(vec3(1.), vec3(.80, .56, .48), step(8.5, mod(row, 9.)) * .8);
      c = mix(c, flag, city);
    }
    return c;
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

// The city's sheet. Vertex colour is the building's own paint, laid only where
// the sheet's surface map asks for it (red); vertex alpha is baked occlusion.
const SHEET_COLOR = /* glsl */ `
{
  vec3 srf = texture2D(roughnessMap, vRoughnessMapUv).rgb;
  diffuseColor.rgb *= mix(vec3(1.), vColor.rgb, srf.r);
  float ao = vColor.a;
  diffuseColor.rgb *= mix(vec3(.40, .36, .38), vec3(1.), ao);
  float stain = vnoise(vWPos.xz * .11 + vWPos.y * vec2(.13, -.09));
  diffuseColor.rgb *= mix(vec3(.90, .90, .93), vec3(1.05, 1.02, .97), stain);
  // Rain streaks and dust gather low down and under ledges.
  float streak = vnoise(vec2((abs(vWNorm.x) > .5 ? vWPos.z : vWPos.x) * 1.9, vWPos.y * .12));
  diffuseColor.rgb *= 1. - .16 * smoothstep(.5, .8, streak) * (1. - abs(vWNorm.y)) * srf.r;
  // Lamplight behind the screens: some rooms are lit, some asleep.
  float glow = texture2D(normalMap, vNormalMapUv).b;
  float h = vRoom;
  float lit = step(h, .66);
  float flick = .88 + .12 * sin(uTime * 2.7 + h * 50.);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(.30, .26, .30), vec3(1.), lit), glow);
  vPatternGlow = glow * lit * vec3(2.5, 1.22, .40) * flick * (.10 + uNight * 1.05);
  vRough = -1.;
}
`;

// Leaves, bark and rock. The normal map's blue is how far light passes
// through; the metal attribute gilds the grove's gold and silver trees.
const NATURE_COLOR = /* glsl */ `
{
  diffuseColor.rgb *= vColor.rgb;
  #ifdef USE_NORMALMAP
  vThin = texture2D(normalMap, vNormalMapUv).b;
  #else
  vThin = .5;
  #endif
  float wash = vnoise(vWPos.xz * .06 + vWPos.y * .05);
  diffuseColor.rgb *= mix(vec3(.88, .94, .92), vec3(1.10, 1.04, .92), wash);
  vPatternGlow = vec3(0.);
  vRough = mix(.92, .62, vThin);
}
`;

const BEAST_COLOR = /* glsl */ `
{
  diffuseColor.rgb *= vColor.rgb;
  vPatternGlow = vec3(0.);
  vRough = -1.;
}
`;

const FRAG_LIGHT_END = /* glsl */ `
{
  // How much of this pixel faces away from the key light: lay
  // a shadow tint into it.
  float lit = clamp(dot(reflectedLight.directDiffuse, vec3(.333)) / max(dot(diffuseColor.rgb, vec3(.333)), .02), 0., 4.);
  float shade = 1. - smoothstep(.05, .8, lit);
  if (uFigure > .5) {
    // Figures are lit as solid things: no hatching, paper or bands. Skin
    // lets a little warm light through where it turns from the sun, and a
    // thin rim of sky separates every figure from the city behind.
    vec3 Vf = normalize(cameraPosition - vWPos);
    float nl = dot(normalize(vWNorm), uKeyDir);
    float wrap = smoothstep(-.35, .15, nl) * (1. - smoothstep(.05, .5, nl));
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .26, .13) * wrap * uSkin * .10 * (1. - uNight * .7);
    reflectedLight.indirectDiffuse *= mix(vec3(1.), uShadowTint * .9 + .75, shade * .3);
    // After dark a soft fill from the eye's side keeps faces readable.
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.60, .54, .56) * (.25 + .75 * max(dot(normalize(vWNorm), Vf), 0.)) * (.17 + .33 * uNight) * shade;
    float rimF = pow(max(1. - abs(dot(normalize(vWNorm), Vf)), 0.), 4.) * (1. - uHair * .75);
    reflectedLight.indirectDiffuse += (diffuseColor.rgb * .8 + .03) * (uSkyHorizon * .7 + uSkyGlow * .3) * rimF * .42;
    #ifdef STRANDS
    {
      // Hair shines across its strands, in two bands: the light off the
      // surface, and deeper, broader, the light that has been through it.
      vec3 px = dFdx(vWPos), py = dFdy(vWPos);
      vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
      float turn = ux.x * uy.y - uy.x * ux.y;
      vec3 T = (py * ux.x - px * uy.x) * sign(turn);
      if (dot(T, T) > 1e-14) {
        vec3 N = normalize(vWNorm);
        // Along the scalp, whichever way the card itself is tipped.
        T = normalize(T) ; T = normalize(T - N * dot(T, N) * .8);
        vec3 H = normalize(uKeyDir + Vf);
        float tone = dot(diffuseColor.rgb, vec3(.333));
        float mane = step(vMapUv.y, .75); // long hair; the rest of the sheet is fur
        float jit = fract(vMapUv.x * 61.) * .16 + tone * .3;
        vec3 T1 = normalize(T + N * (.05 + jit * .5)), T2 = normalize(T - N * (.12 - jit * .4));
        float a = dot(T1, H), b = dot(T2, H);
        float s1 = pow(max(1. - a * a, 0.), 42.), s2 = pow(max(1. - b * b, 0.), 11.);
        float face = smoothstep(-.15, .45, dot(N, uKeyDir)) * smoothstep(.02, .35, lit);
        reflectedLight.directSpecular *= .15;
        reflectedLight.directSpecular += uHairSun * face * (vec3(.02 + .055 * smoothstep(.08, .0, tone)) * s1 * mane + (diffuseColor.rgb * .34 + .012 * mane) * s2 * (.45 + .55 * mane));
      }
    }
    #endif
  } else {
  reflectedLight.indirectDiffuse *= mix(vec3(1.), uShadowTint * 1.6 + .45, shade * .40);
  // Leaves let the sun through when it stands behind them.
  float through = pow(max(dot(normalize(vWPos - cameraPosition), uKeyDir), 0.), 3.) * .8 + .22 * max(0., -dot(normalize(vWNorm), uKeyDir));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.15, 1.2, .45) * vThin * through * (1. - uNight * .85) * .9;
  // Warm rim along silhouettes facing the sky glow.
  vec3 V = normalize(cameraPosition - vWPos);
  float rim = pow(clamp(1. - dot(normalize(vWNorm), V), 0., 1.), 3.);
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

/** Fine skin detail, left out on the light tier. */
export const pores = { on: true };
let poreTex = null;
/** Pores and the fine creases between them, as slopes in a tiling sheet. */
function poreTexture() {
  if (poreTex) return poreTex;
  const n = 256, h = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Cells: distance to the nearest of many points, deep at the points.
  const cells = 30, pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + rnd()) / cells * n, (j + rnd()) / cells * n, 0.5 + rnd()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ci = Math.floor((x / n) * cells), cj = Math.floor((y / n) * cells);
    let a = 1e9, b = 1e9, w = 1;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const q = pts[((cj + dj + cells) % cells) * cells + ((ci + di + cells) % cells)];
      let dx = Math.abs(q[0] - x), dy = Math.abs(q[1] - y);
      dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy);
      const r = Math.hypot(dx, dy);
      if (r < a) { b = a; a = r; w = q[2]; } else if (r < b) b = r;
    }
    h[y * n + x] = -1.1 * w * Math.exp(-(a * a) / 4.5) - 0.55 * Math.exp(-((b - a) ** 2) / 3) + rnd() * 0.12;
  }
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const p = (y * n + x) * 4;
    d[p] = 128 + 90 * (at(x - 1, y) - at(x + 1, y)); d[p + 1] = 128 + 90 * (at(x, y - 1) - at(x, y + 1));
    d[p + 2] = 235 + 60 * at(x, y); d[p + 3] = 255;
  }
  poreTex = new THREE.DataTexture(d, n, n);
  poreTex.wrapS = poreTex.wrapT = THREE.RepeatWrapping;
  poreTex.magFilter = THREE.LinearFilter; poreTex.minFilter = THREE.LinearMipmapLinearFilter;
  poreTex.generateMipmaps = true; poreTex.anisotropy = 4; poreTex.needsUpdate = true;
  return poreTex;
}

/**
 * Skin: light enters, scatters and comes out a little way off, red furthest.
 * So red wraps furthest past the edge of the light and sees the least of the
 * surface's relief, while the shine sees all of it.
 */
function skinLight(sh) {
  const pars = THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance *', `
    float ndl = dot(geometryNormal, directLight.direction), soft = dot(gSoft, directLight.direction);
    vec3 n3 = vec3(mix(ndl, soft, .75), mix(ndl, soft, .35), mix(ndl, soft, .15));
    const vec3 far = vec3(.24, .10, .05);
    vec3 within = directLight.color * pow(saturate((n3 + far) / (1. + far)), vec3(1.30, 1.10, 1.05));
    reflectedLight.directDiffuse += within *`);
  if (pars === THREE.ShaderChunk.lights_physical_pars_fragment) console.warn('skin light: three.js changed its shader');
  sh.fragmentShader = 'vec3 gSoft;\n' + sh.fragmentShader
    .replace('#include <lights_physical_pars_fragment>', pars)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      gSoft = nonPerturbedNormal;
      #ifdef PORES
      {
        vec3 fine = texture2D(uPores, vNormalMapUv * 19.).xyz;
        normal = normalize(normal + tbn * vec3((fine.xy - .5) * .62, 0.));
        diffuseColor.rgb *= mix(1., fine.z * 1.09, .55);
      }
      #endif`);
}

/**
 * Patch a standard material into the painted style.
 * opts: { pattern | surface, sway, flutter, metalAttr, figure, skin, hair }
 */
export function paint(mat, opts = {}) {
  const pattern = PATTERN[opts.pattern ?? 'none'] ?? 0;
  const surface = opts.surface ?? null; // 'sheet' | 'nature' | 'beast'
  mat.userData.painted = true;
  const own = {
    uPattern: { value: pattern },
    uWindows: { value: opts.windows ? 1 : 0 },
    uInk: { value: opts.ink ?? 1 },
    uSway: { value: opts.sway ?? 0 },
    uFigure: { value: opts.figure ? 1 : 0 },
    uSkin: { value: opts.skin ? 1 : 0 },
    uHair: { value: opts.hair ? 1 : 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own);
    if (opts.skin && pores.on) sh.uniforms.uPores = { value: poreTexture() };
    if (opts.skin) skinLight(sh);
    const defs = (opts.hair ? '#define STRANDS\n' : '') + (opts.skin && pores.on ? '#define PORES\n' : '') + (opts.metalAttr ? '#define HAS_METAL\n' : '') + (surface === 'sheet' ? '#define HAS_ROOM\n' : '') + (surface && mat.normalMap ? '#define USE_PACKED_NORMALMAP\n' : '');
    sh.vertexShader = defs + VERT_HEAD + sh.vertexShader;
    if (opts.flutter) {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += objectNormal * .13 * sin(uTime * 5. + position.x * 1.6 + position.z * 1.6 + position.y);`);
    }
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
    sh.fragmentShader = defs + FRAG_HEAD + 'vec3 vPatternGlow; float vRough; float vThin = 0.;\n' + sh.fragmentShader;
    const own_color = { sheet: SHEET_COLOR, nature: NATURE_COLOR, beast: BEAST_COLOR }[surface];
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', own_color ?? '#include <color_fragment>\n' + FRAG_COLOR)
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
    if (opts.metalAttr) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vMetal; roughnessFactor = mix(roughnessFactor, .34, vMetal);');
    // Leaf cards are lit as parts of a round crown, the same on both faces.
    if (surface === 'nature') sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `
      float faceDirection = gl_FrontFacing ? 1. : -1.;
      vec3 normal = normalize(vNormal);
      #ifdef USE_NORMALMAP
      mat3 tbn = getTangentFrame(-vViewPosition, normal, vNormalMapUv);
      #endif
      vec3 nonPerturbedNormal = normal;`);
    // The eyeball lies in the shade of its lids.
    if (opts.eyes) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectSpecular *= .2 + .8 * vColor.r;`);
    // Hair cards are lit from the head's own roundness on both sides.
    if (opts.hair) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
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
  mat.customProgramCacheKey = () => `paint-${mat.type}-${pattern}-${surface}-${opts.metalAttr ? 1 : 0}-${opts.flutter ? 1 : 0}-${opts.windows ? 1 : 0}-${opts.sway ? 1 : 0}-${opts.hair ? 1 : 0}-${opts.skin ? 1 + +pores.on : 0}-${opts.eyes ? 1 : 0}`;
  return mat;
}

/** Convenience: a painted standard material. */
export function painted(params, opts) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...params });
  return paint(m, opts);
}

/** The shared material set for the world, over the loaded texture sheets. */
export function makeMaterials(assets) {
  const { color, normal, surface } = assets.sheet, L = assets.leaves;
  const sheetMaps = { map: color, normalMap: normal, normalScale: new THREE.Vector2(1.1, -1.1), roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, vertexColors: true };
  const leafy = (o) => paint(new THREE.MeshLambertMaterial({ map: L.color, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, ...o }), { surface: 'nature', sway: 1 });
  const mats = {
    sheet: painted({ ...sheetMaps, envMapIntensity: 2.6 }, { surface: 'sheet' }),
    cloth: painted({ ...sheetMaps, side: THREE.DoubleSide }, { surface: 'sheet', flutter: true }),
    // Leaves cover much of the screen, so most trees use the light diffuse
    // model; only the grove's gold and silver trees need reflections.
    nature: leafy({ normalMap: L.normal, normalScale: new THREE.Vector2(0.8, -0.8) }),
    far: leafy({}),
    gilded: painted({ map: L.color, normalMap: L.normal, normalScale: new THREE.Vector2(0.8, -0.8), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 1.8 }, { surface: 'nature', sway: 1, metalAttr: true }),
    rock: paint(new THREE.MeshLambertMaterial({ map: L.color, normalMap: L.normal, normalScale: new THREE.Vector2(1.2, -1.2), vertexColors: true }), { surface: 'nature' }),
    beast: painted({ vertexColors: true, roughness: 0.42, envMapIntensity: 2 }, { surface: 'beast', metalAttr: true }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, 0.9), toneMapped: false }),
  };
  assets.mats = mats;
  return mats;
}
