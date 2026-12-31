// Painted materials. Each is a MeshStandardMaterial (so it keeps real shadows,
// skinning and instancing) with extra shader code injected:
//   - the texture sheets baked in Blender: carved walls and gold for the
//     city (with windows that light at night), leaves and bark for nature,
//   - a watercolour wash: low-frequency hue drift,
//   - soft shadows tinted by the sky, and a rim that lifts silhouettes,
//   - painterly height fog that takes the sky's colour.

import * as THREE from 'three';
import { CARD_VERT_HEAD, CARD_VERT, CARD_FRAG_HEAD, CARD_COLOR } from './canopy.js';
import { U } from './look.js';
import { DROPS_GLSL, NOISE_GLSL } from './sky.js';
import { CLOUD, CLOUD_GLSL } from './clouds.js';

export const PATTERN = {
  none: 0, stone: 1, gold: 2, plaster: 3, tile: 4, leaf: 5, earth: 6, cloth: 7, skin: 8, water: 9,
};

/** How many wounds a figure can show at once. */
export const WOUNDS = 6;


const VERT_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
uniform float uTime;
uniform float uSway, uGale;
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
  #ifdef FIGURE
  vBind = position;
  #endif
}
`;

/** How many lamps light a room at once (uLamps in look.js). */
export const LAMPS = 7;

const FRAG_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
uniform vec3 uWhirl;
uniform vec3 uHouse[2];
uniform vec4 uLamps[${LAMPS}];
uniform float uIndoors;
uniform vec4 uBurn[8]; uniform float uBurnTop[8];
uniform float uTime, uNight, uFogDensity, uPattern, uWindows, uFire, uInk, uFigure, uSkin, uHair;
#ifdef HAS_METAL
varying float vMetal;
#endif
#ifdef HAS_ROOM
varying float vRoom;
#endif
uniform vec4 uRain; uniform float uWhite, uGale; uniform sampler2D uTopMap; uniform vec2 uTopAt;
uniform vec3 uFogColor, uSkyHorizon, uSkyTop, uSkyGlow, uSunDir, uShadowTint, uPlayer, uKeyDir;
uniform float uSeeThrough;
#if defined(STRANDS) || defined(WEAVE)
uniform vec3 uHairSun;
#endif
#ifdef PORES
uniform sampler2D uPores;
#endif
${NOISE_GLSL}

${CLOUD_GLSL}
/** Sun that comes down through the clouds to here. */
float cloudShade(vec3 p){
  vec2 q = p.xz + uKeyDir.xz / max(uKeyDir.y, .12) * (${((CLOUD.lo * 0.7 + CLOUD.hi * 0.3)).toFixed(1)} - p.y);
  return 1. - .62 * smoothstep(.02, .24, cloudBody(q, 0.)) * smoothstep(.10, .30, uKeyDir.y);
}

/** Is there nothing over this place? */
float openSky(vec3 p){
  if (uIndoors > .5 && uIndoors < 1.5 && all(lessThan(abs(p - uHouse[0]), uHouse[1]))) return 0.;
  vec2 d = abs(p.xz - uTopAt);
  if (max(d.x, d.y) > 31.) return 1.;
  // Softly from one metre of the map to the next, or the edge of the dry would be cut in squares.
  vec2 q = p.xz - .5, i = floor(q), f = smoothstep(.15, .85, q - i); float y = p.y + .7;
  vec4 t = vec4(texelFetch(uTopMap, ivec2(mod(i, 64.)), 0).r, texelFetch(uTopMap, ivec2(mod(i + vec2(1., 0.), 64.)), 0).r,
    texelFetch(uTopMap, ivec2(mod(i + vec2(0., 1.), 64.)), 0).r, texelFetch(uTopMap, ivec2(mod(i + 1., 64.)), 0).r);
  t = 1. - step(y, t);
  return mix(mix(t.x, t.y, f.x), mix(t.z, t.w, f.x), f.y);
}
${DROPS_GLSL}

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
  // Gold as gold reflects: far less red than it is painted.
  float metal = srf.b;
  float yellow = smoothstep(.15, .5, diffuseColor.r - diffuseColor.b) * metal;
  diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * vec3(1.12, 1.27, 2.2), vec3(1.)), yellow);
  #ifdef FINE
  {
    // Seen from close by, every surface has its own grain: beaten gold with
    // shallow dimples and rubbed high spots, stone with crystals and pits.
    float d = distance(vWPos, cameraPosition), near = 1. - smoothstep(9., 34., d);
    if (near > .01) {
      vec3 p = vWPos;
      if (metal > .5) {
        float s = mix(5.5, 15., .35), h0 = vnoise3(p * s);
        gBump = (vec3(vnoise3(p * s + vec3(.35, 0., 0.)), vnoise3(p * s + vec3(0., .35, 0.)), vnoise3(p * s + vec3(0., 0., .35))) - h0) * .62 * near;
        float rub = vnoise3(p * 1.7) * .6 + vnoise3(p * 41.) * .4;
        gWear = mix(0., (rub - .5) * .34, near);
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.86, .76, .62), vec3(1.04), smoothstep(.15, .75, rub + ao * .3 - .1)), near);
      } else {
        float g1 = vnoise3(p * 34.), g2 = vnoise3(p * 9.);
        diffuseColor.rgb *= 1. + ((g1 - .5) * .13 + (g2 - .5) * .12) * near;
        gBump = vec3(g1 - .5, g2 - .5, vnoise3(p * 27.) - .5) * .05 * near;
        gWear = (g2 - .5) * .22 * near;
      }
    }
  }
  #endif
  // Close to, a lit screen is no lamp: oiled paper with the flame somewhere
  // behind it, brighter low down, shadowed by its own frame.
  float dw = distance(vWPos, cameraPosition), nearW = smoothstep(46., 8., dw);
  float behindIt = .30 + .34 * vnoise(vWPos.xz * .9 + vWPos.y * 1.1 + h * 40.) + .16 * vnoise(vWPos.xz * 5. + vWPos.y * 6.);
  vPatternGlow = glow * lit * vec3(2.5, 1.22, .40) * flick * (.10 + uNight * 1.05) * mix(1., behindIt * .55, nearW);
  vRough = -1.;
  if (uFire > 0.) for (int i = 0; i < 8; i++) {
    // What burns goes black from the top down, in streaks; its seams glow,
    // and fire stands behind its windows.
    vec4 B = uBurn[i];
    if (B.w <= 0.) continue;
    float in_ = 1. - smoothstep(B.z * .90, B.z, distance(vWPos.xz, B.xy)), down = uBurnTop[i] - vWPos.y;
    if (in_ <= 0. || down > 30.) continue;
    float streak_ = fbm3(vec3(vWPos.x * .9, vWPos.y * .16, vWPos.z * .9)), fine = fbm3(vWPos * 2.3);
    float soot = in_ * B.w * smoothstep(.05, .55, streak_ * 1.35 - .02 - max(down, 0.) * .032);
    float inner = glow * in_ * B.w * smoothstep(26., 6., down);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.020, .016, .014) * (.5 + fine), soot * .90 * (1. - inner));
    if (soot > .4) vRough = .92;
    float seam = smoothstep(.020, .0, abs(fine - .5)) * smoothstep(.6, .95, soot) * smoothstep(9., 0., down) * smoothstep(.50, .68, vnoise3(vWPos * .55 + 9.));
    vPatternGlow = vPatternGlow * (1. - soot) + vec3(1.1, .20, .022) * seam * (.55 + .45 * sin(uTime * 2.1 + streak_ * 30.));
    vPatternGlow += inner * vec3(2.6, .72, .09) * (.45 + .85 * vnoise(vec2(vWPos.x + vWPos.z, vWPos.y * .8 - uTime * 3.)));
  }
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
  // Leaves right before the lens thin away, or they would show their insides.
  float dLens = distance(vWPos, cameraPosition);
  if (dLens < 2.6 && !((vMapUv.x > .5 && vMapUv.y > .5 && vMapUv.y < .75) || (vMapUv.x > .25 && vMapUv.x < .5 && vMapUv.y > .75)) && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > smoothstep(.7, 2.6, dLens)) discard;
  float wash = vnoise(vWPos.xz * .06 + vWPos.y * .05);
  diffuseColor.rgb *= mix(vec3(.88, .94, .92), vec3(1.10, 1.04, .92), wash);
  // Living green is never pure: some red and a little blue in it always.
  float pure = max(0., diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
  diffuseColor.rgb += pure * vec3(.40, -.10, .13);
  vPatternGlow = vec3(0.);
  vRough = mix(.92, .62, vThin);
}
`;

// A blade of grass: the colour of the turf it stands in, dark at the foot.
const BLADE_COLOR = /* glsl */ `
{
  float dry = vnoise(vWPos.xz * .021) * .6 + vnoise(vWPos.xz * .11 + 9.) * .4;
  diffuseColor.rgb = vColor.rgb * vec3(.150, .192, .058) * 1.5 * mix(vec3(.78, .92, .74), vec3(1.24, 1.04, .78), dry);
  vThin = .85;
  vPatternGlow = vec3(0.);
  vRough = .8;
}
`;

const BEAST_COLOR = /* glsl */ `
{
  diffuseColor.rgb *= vColor.rgb;
  vPatternGlow = vec3(0.);
  vRough = -1.;
}
`;

// The ground. Four photographed surfaces (rock, grass, scree, sand) laid by the
// weights each corner of the land carries (vLand: rock, scree, sand, open sky;
// grass is what is left) and settled by their own heights, so grass gives way
// between stones and not along a line. Rock is laid on from the side, or it
// would smear down the cliffs. Each has a near scale and a far one: from afar
// the near one averages to a flat tint, and a mountain needs its crags.
export const groundMaps = { color: { value: null }, normal: { value: null } };
const GROUND_HEAD = /* glsl */ `uniform vec4 uTrod;

precision highp sampler2DArray;
uniform sampler2DArray tGround, tGroundN;
varying vec4 vLand;
vec3 gNormal; float gRough;
struct Lay { vec3 c; vec3 n; };
Lay lay(float i, vec2 uv, vec2 dx, vec2 dy){
  Lay o;
  o.c = textureGrad(tGround, vec3(uv, i), dx, dy).rgb;
  #ifdef FINE
    o.n = textureGrad(tGroundN, vec3(uv, i), dx, dy).xyz * vec3(2., -2., 1.) - vec3(1., -1., 0.);
  #else
    o.n = vec3(0., 0., dot(o.c, vec3(.333)));
  #endif
  return o;
}
// One surface at its two scales; k runs from the near one to the far.
Lay both(float i, vec2 p, vec2 dx, vec2 dy, float near, float far, float k){
  Lay a, b;
  if (k < .995) a = lay(i, p * near, dx * near, dy * near);
  // The wide scale lies askew to the near one, so that the two never march in step.
  if (k > .005) { const mat2 A = mat2(.819, .574, -.574, .819); b = lay(i, A * p * far + .37, A * dx * far, A * dy * far); }
  if (k <= .005) return a;
  if (k >= .995) return b;
  a.c = mix(a.c, b.c, k); a.n = mix(a.n, b.n, k);
  return a;
}
`;
const GROUND_COLOR = /* glsl */ `
{
  if (uWhirl.z > 0. && distance(vWPos.xz, uWhirl.xy) < uWhirl.z) discard; // the sea bed opens under Siṃhikā's whirlpool
  vec3 p = vWPos, N = normalize(vWNorm);
  float d = length(p - cameraPosition);
  float R = length(p.xz);
  vec3 tint = vColor.rgb * 1.5;
  gNormal = N; gRough = .94;
  vec3 dx = dFdx(p), dy = dFdy(p);
  float paved = vColor.a;
  vec3 c = vec3(0.);
  if (paved < .99) {
    float k = smoothstep(18., 150., d);
    vec4 w = vec4(vLand.x, 0., vLand.y, vLand.z);
    // What the slope of this very spot says, finer than the corners know.
    w.x = max(w.x, smoothstep(.80, .66, N.y) * (1. - vLand.z));
    // Here and there the turf is worn through to the earth.
    float worn = smoothstep(.61, .82, vnoise(p.xz * .052 + 40.) * .62 + vnoise(p.xz * .31 + 7.) * .26 + vnoise(p.xz * 1.3) * .12);
    float mire = 0.;
    if (uTrod.w > 0.) {
      float clump = vnoise(p.xz * .075 + 3.) * .55 + vnoise(p.xz * .33 + 11.) * .30 + vnoise(p.xz * 1.7) * .15;
      float in_ = uTrod.w * smoothstep(1., .55, length(p.xz - uTrod.xy) / uTrod.z);
      worn = max(worn, 1.45 * in_ * smoothstep(.36, .56, clump));
      mire = in_ * smoothstep(.42, .70, clump) * (.6 + .4 * vnoise(p.xz * .5 + 20.));
    }
    float bare = w.z; w.z = max(w.z, worn * .66 * (1. - w.x) * (1. - w.w) * step(.4, p.y));
    w.y = max(0., 1. - w.x - w.z - w.w);
    Lay L0, L1, L2, L3;
    vec4 h = vec4(0.);
    if (w.x > .01) {
      vec3 b = pow(abs(N) * vec3(1., .75, 1.), vec3(5.)); b /= b.x + b.y + b.z;
      Lay x, y, z;
      vec3 cc = vec3(0.), nn = vec3(0.); float hh = 0.;
      if (b.x > .02) { x = both(0., p.zy, dx.zy, dy.zy, .125, .0135, k); cc += x.c * b.x; hh += x.n.z * b.x; nn += vec3(N.x, N.y + x.n.y, N.z + x.n.x) * b.x; }
      if (b.y > .02) { y = both(0., p.xz, dx.xz, dy.xz, .125, .0135, k); cc += y.c * b.y; hh += y.n.z * b.y; nn += vec3(N.x + y.n.x, N.y, N.z + y.n.y) * b.y; }
      if (b.z > .02) { z = both(0., p.xy, dx.xy, dy.xy, .125, .0135, k); cc += z.c * b.z; hh += z.n.z * b.z; nn += vec3(N.x + z.n.x, N.y + z.n.y, N.z) * b.z; }
      // Beds of harder and softer stone, faint and tilted.
      float bed = vnoise(vec2((p.y + p.x * .18 + p.z * .07) * .34 + vnoise(p.xz * .02) * 5., p.x * .006));
      L0.c = cc * (.74 + .52 * bed); L0.n = nn; h.x = hh;
    }
    // The turf is bent a little this way and that, or its repeats line up in rows.
    vec2 turf = p.xz + 2.6 * vec2(vnoise(p.xz * .23), vnoise(p.zx * .19 + 17.)) + 9. * vec2(vnoise(p.zx * .031 + 3.), vnoise(p.xz * .027));
    if (w.y > .01) { L1 = both(1., turf, dx.xz, dy.xz, .42, .041, k); h.y = L1.n.z * .8; }
    if (w.z > .01) { L2 = both(2., p.xz, dx.xz, dy.xz, .30, .032, k); h.z = L2.n.z; }
    if (w.w > .01) { L3 = both(3., p.xz, dx.xz, dy.xz, .27, .021, k); h.w = L3.n.z * .7; }
    vec4 q = w * 1.6 + h * .55 * step(.01, w);
    q = max(q - (max(max(q.x, q.y), max(q.z, q.w)) - .28), 0.) * step(.01, w);
    q /= q.x + q.y + q.z + q.w + 1e-4;
    // The grass is no lawn: dry and fresh patches, wide and narrow.
    float dry = vnoise(p.xz * .021) * .6 + vnoise(p.xz * .11 + 9.) * .4;
    if (q.y > 0.) {
      float wide = vnoise(p.xz * .0067 + 21.) * .65 + vnoise(p.xz * .017 + 3.) * .35;
      dry = clamp(dry * .62 + wide * .62 - .10, 0., 1.);
      // Fresh in the hollows, straw where it has stood in the sun, dark where herbs grow thick.
      L1.c *= mix(mix(vec3(.62, .80, .60), vec3(.95, 1.0, .74), smoothstep(.15, .5, dry)), vec3(1.42, 1.12, .74), smoothstep(.5, .85, dry));
      float herbs = smoothstep(.56, .72, vnoise(p.xz * .083 + 60.) * .6 + vnoise(p.xz * .47 + 13.) * .4);
      L1.c *= 1. - .30 * herbs * (1. - smoothstep(.6, .8, dry));
      // Tussocks: each a lit crown and a shaded foot, until they are too small to see.
      float tuss = vnoise(p.xz * 1.15 + 5.) * .6 + vnoise(p.xz * 2.7) * .4;
      L1.c *= 1. + (tuss - .5) * .75 * (1. - smoothstep(60., 260., d));
    }
    L1.c = mix(vec3(dot(L1.c, vec3(.3, .6, .1))), L1.c, .70);
    c = q.x * L0.c * mix(vec3(1.), tint, .55) + q.y * L1.c * tint + q.z * L2.c * mix(vec3(1.), tint, .5) * mix(vec3(1.), vec3(1.02, .86, .62), smoothstep(.02, .3, w.z - bare)) + q.w * L3.c;
    c *= mix(vec3(1.), vec3(.56, .50, .46), mire);
    #ifdef FINE
      float up = mix(1., .8, k);
      vec3 flat_ = vec3(N.x, N.y, N.z) + vec3(q.y * L1.n.x + q.z * L2.n.x * 1.1 + q.w * L3.n.x * .8, 0., q.y * L1.n.y + q.z * L2.n.y * 1.1 + q.w * L3.n.y * .8) * up;
      gNormal = normalize(mix(flat_, L0.n, q.x));
    #endif
    // Snow: told by a tint no other ground has.
    float snow = smoothstep(.90, .99, min(vColor.r, min(vColor.g, vColor.b))) * vLand.z;
    if (snow > 0.) {
      snow *= smoothstep(.30, .50, N.y + .12 * (vnoise(p.xz * .35) - .5) + .10 * (vnoise(p.xz * 2.1) - .5));
      c = mix(c, vec3(.74, .79, .87) * (.93 + .10 * vnoise(p.xz * .13)), snow);
      gRough = mix(gRough, .72, snow);
      #ifdef FINE
        gNormal = normalize(mix(gNormal, N + vec3(vnoise(p.xz * .7) - .5, 0., vnoise(p.zx * .7 + 5.) - .5) * .22, snow));
      #endif
    }
    // Ground the sea has just left is dark and shines.
    float edge_ = p.y + (vnoise(p.xz * .45) - .5) * .20, lake = smoothstep(-3420., -3620., p.z);
    float wet = mix(smoothstep(.86, .56, edge_) * .8 + .2 * smoothstep(1.6, .5, p.y), smoothstep(.34, .08, edge_) * .85 + .15 * smoothstep(.9, .3, edge_), lake);
    c *= mix(1., .50, wet); gRough = mix(gRough, .34, wet * step(-.5, p.y));
    if (p.y < 1.5 && p.y > -.4 && p.z > -3450.) {
      float close = smoothstep(70., 15., d);
      // The line of what the last tide left: weed, twigs, bits of shell.
      float line = smoothstep(.13, .0, abs(p.y - .92 - (vnoise(p.xz * .13) - .5) * .34)) * w.w * close;
      if (line > .01) {
        float weed = smoothstep(.60, .74, vnoise(p.xz * vec2(7., 11.)) * .6 + vnoise(p.zx * vec2(19., 27.)) * .4);
        c = mix(c, vec3(.055, .045, .028), weed * line * .85);
      }
      vec2 sq = floor(p.xz * 4.5); float sh = hash12(sq);
      if (sh > .93 && close > .1) {
        vec2 sd = (fract(p.xz * 4.5) - .5 - (vec2(hash12(sq + 3.1), hash12(sq + 7.7)) - .5) * .6) * mat2(cos(sh * 900.), sin(sh * 900.), -sin(sh * 900.), cos(sh * 900.));
        float shell = smoothstep(.115, .085, length(sd * vec2(1., 1.5 + sh)) * (1.5 - hash12(sq + 5.) * .6));
        c = mix(c, mix(vec3(.62, .55, .47), vec3(.55, .38, .32), hash12(sq + 11.)) * (.75 + .35 * sin(sd.x * 130.)), shell * w.w * close * smoothstep(1.4, 1., p.y));
      }
      // The last of each wave runs up the sand, thin as glass, and slides back.
      float a = sin(p.x * .021 + p.z * .013) * 2.6 + sin(p.z * .047 - p.x * .031) * 1.4, s = .5 + .5 * sin(uTime * .72 + a);
      float reach = -.05 + .44 * sqrt(uGale) * s * s * (.75 + .25 * sin(uTime * .19 + a * 2.3)) + (vnoise(p.xz * .8 + uTime * .05) - .5) * .09;
      float in_ = reach - p.y, film = smoothstep(.0, .03, in_) * smoothstep(-.16, -.02, p.y);
      if (in_ > -.02) {
        float lace = vnoise(p.xz * 5.5 + uTime * vec2(.3, -.2)) * .55 + vnoise(p.zx * 13. - uTime * .25) * .45;
        float foam = smoothstep(.10, .015, in_) * smoothstep(-.02, .01, in_) * smoothstep(.22, .55, lace) * smoothstep(-.16, -.02, p.y) + .55 * film * smoothstep(.52, .72, lace) * smoothstep(.34, .05, in_);
        gNormal = normalize(mix(gNormal, vec3((lace - .5) * .10, 1., (vnoise(p.xz * 4.) - .5) * .10), film));
        c = mix(c * mix(1., .86, film), vec3(.74, .76, .75), clamp(foam, 0., .92)); gRough = mix(gRough, .07, film * (1. - foam));
        vec3 V_ = normalize(cameraPosition - p); float f_ = .02 + .98 * pow(1. - clamp(dot(gNormal, V_), 0., 1.), 5.);
        vPatternGlow += mix(uSkyHorizon, uSkyTop, .35) * f_ * film * (1. - foam) * .8;
      }
    }
    // Sunlight broken up by the waves over it.
    if (p.y < -.05 && p.y > -14.) {
      vec2 u = p.xz * .42;
      float a = vnoise(u + uTime * vec2(.55, .3)), e = vnoise(u * 1.4 - uTime * vec2(.35, .5) + 7.);
      c *= 1. + (pow(1. - abs(a - e), 9.) * 1.5 - .25) * smoothstep(-14., -1., p.y) * (1. - uNight);
    }
  }
  if (paved > .01) {
    // Flagstones, laid in courses.
    vec2 uv = p.xz / 2.6;
    float row = floor(uv.y);
    uv.x += .5 * mod(row, 2.);
    vec2 q = fract(uv), id = floor(uv);
    vec2 w = fwidth(p.xz / 2.6) + .006;
    vec2 e = smoothstep(vec2(0.), w + .012, q) * smoothstep(vec2(0.), w + .012, 1. - q);
    float near = 1. - smoothstep(60., 190., d);
    float joint = mix(1., .42 + .58 * e.x * e.y, near);
    float vein = fbm3(vec3(p.xz * .8, hash12(id) * 40.));
    float worn = .80 + .26 * hash12(id) + .30 * (vein - .5) + .10 * (vnoise(p.xz * 9.) - .5) * near;
    vec3 flag = mix(vec3(.60, .53, .45), vec3(.68, .63, .57), hash12(id + 7.)) * worn * joint;
    flag *= mix(vec3(1.), vec3(.72, .50, .43), step(8.5, mod(row, 9.)) * .8); // a course of red stone
    float dust = smoothstep(.45, .8, vnoise(p.xz * .09) * .7 + vnoise(p.xz * .5) * .3);
    flag = mix(flag, vec3(.42, .33, .24), dust * .28);
    c = mix(c, flag, paved);
    gRough = mix(gRough, .62 + .25 * vein + .2 * dust, paved);
    #ifdef FINE
      // Each stone lies a little out of true, its edges rounded.
      vec2 lean = (vec2(hash12(id + 3.), hash12(id + 5.)) - .5) * .035;
      vec2 rim = (smoothstep(vec2(.05), vec2(0.), q) - smoothstep(vec2(.95), vec2(1.), q)) * .5;
      gNormal = normalize(mix(gNormal, N + vec3(lean.x - rim.x, 0., lean.y - rim.y) * near, paved));
    #endif
  }
  float open = vLand.w;
  diffuseColor.rgb = c * mix(vec3(.42, .44, .52), vec3(1.), smoothstep(.35, .97, open));
  vPatternGlow = vec3(0.);
  vRough = gRough;
}
`;

// The key light, and what stands in its way: near things by the fine shadow
// map, the wide land by the coarse one (farshade.js), and clouds over all.
const NEAR_SHADE = THREE.ShaderChunk.lights_fragment_begin.replace(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_DIR_LIGHTS; i \+\+ \) \{[\s\S]*?#pragma unroll_loop_end/, `
  directionalLight = directionalLights[0];
  getDirectionalLightInfo(directionalLight, directLight);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1
  if (receiveShadow) {
    vec3 at = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
    vec2 e = abs(at.xy - .5) * 2.;
    float out_ = max(smoothstep(.84, .97, max(e.x, e.y)), step(1., at.z)), shade_ = 1.;
    if (out_ < 1.) { directionalLightShadow = directionalLightShadows[0]; shade_ = getShadow(directionalShadowMap[0], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[0]); }
    if (out_ > 0.) { directionalLightShadow = directionalLightShadows[1]; shade_ = mix(shade_, getShadow(directionalShadowMap[1], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[1]), out_); }
    directLight.color *= shade_ * cloudShade(vWPos);
  }
  #endif
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);`);
if (NEAR_SHADE === THREE.ShaderChunk.lights_fragment_begin) console.warn('far shadows: three.js changed its shader');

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
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.60, .54, .56) * (.25 + .75 * max(dot(normalize(vWNorm), Vf), 0.)) * (.24 + .26 * uNight) * shade;
    float rimF = pow(max(1. - abs(dot(normalize(vWNorm), Vf)), 0.), 4.) * (1. - uHair * .75);
    reflectedLight.indirectDiffuse += (diffuseColor.rgb * .8 + .03) * (uSkyHorizon * .7 + uSkyGlow * .3) * rimF * .42;
    #ifdef WEAVE
    {
      // Silk: the nap of the threads catches light where the cloth turns away,
      // and thin folds let the sun through from behind.
      float nv = abs(dot(normalize(vWNorm), Vf));
      float nap = pow(1. - nv, 2.6) * (1. - metalnessFactor) * (1. - uWet * .7);
      reflectedLight.directDiffuse += (diffuseColor.rgb * .75 + .02) * uHairSun * nap * smoothstep(.0, .5, lit) * .55;
      reflectedLight.indirectDiffuse += (diffuseColor.rgb * .8 + .015) * uSkyHorizon * nap * .22;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * diffuseColor.rgb * uHairSun * max(0., -nl) * .16 * (1. - metalnessFactor);
    }
    #endif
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
        float jit = fract(vMapUv.x * 131.) * .10 + min(tone, .2) * .3;
        vec3 T1 = normalize(T + N * (.05 + jit * .5)), T2 = normalize(T - N * (.12 - jit * .4));
        float a = dot(T1, H), b = dot(T2, H);
        float s1 = pow(max(1. - a * a, 0.), 42.), s2 = pow(max(1. - b * b, 0.), 11.);
        float face = smoothstep(-.15, .45, dot(N, uKeyDir)) * smoothstep(.02, .35, lit);
        reflectedLight.directSpecular *= .15;
        reflectedLight.directSpecular += uHairSun * face * (mix(vec3(.030), diffuseColor.rgb / (tone + .02) * .030, .55) * 1.9 * s1 * mane + (diffuseColor.rgb * .75 + .012 * mane) * s2 * (.45 + .55 * mane) * (1. - .8 * smoothstep(.12, .45, tone)));
        reflectedLight.directDiffuse *= 1. - .30 * smoothstep(.25, .6, tone); // white hair is white, not a lamp
      }
    }
    #endif
  } else {
  // Metal has no colour of its own but what it mirrors: none of the matte
  // terms below may touch it, or gold turns to orange paint.
  #ifdef STANDARD
  float matte = 1. - metalnessFactor;
  reflectedLight.indirectSpecular *= mix(1., 1.75, metalnessFactor);
  #else
  const float matte = 1.;
  #endif
  reflectedLight.indirectDiffuse *= mix(vec3(1.), uShadowTint * 1.6 + .45, shade * .40);
  // Leaves let the sun through when it stands behind them.
  float through = pow(max(dot(normalize(vWPos - cameraPosition), uKeyDir), 0.), 3.) * .8 + .22 * max(0., -dot(normalize(vWNorm), uKeyDir));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * matte * vec3(1.15, 1.2, .45) * vThin * through * (1. - uNight * .85) * .9;
  // Warm rim along silhouettes facing the sky glow.
  vec3 V = normalize(cameraPosition - vWPos);
  float rim = pow(clamp(1. - dot(normalize(vWNorm), V), 0., 1.), 3.);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * matte * uSkyGlow * rim * .35 * (1. - uNight * .6);
  }
}
`;

// Rain on whatever stands in it: darker, for water fills the pores; smoother;
// and where it can stand it stands, with the sky in it.
const FRAG_WET = /* glsl */ `
if (uRain.x > .004) {
  vec3 wn = inverseTransformDirection(normal, viewMatrix), wg = normalize(vWNorm);
  float flatly = abs(wg.y), open = openSky(vWPos + wg * mix(1.5, .3, smoothstep(.3, .8, flatly)));
  float upw = smoothstep(.15, .85, flatly), far = length(vWPos - cameraPosition);
  // Down a wall it runs in streaks, from the top.
  float run = upw > .98 ? 0. : vnoise(vec2((vWPos.x + vWPos.z) * 2.6, vWPos.y * .22)) * .7 + .3 * vnoise(vec2((vWPos.x - vWPos.z) * 9., vWPos.y * .5));
  float wet = open * smoothstep(0., 1., uRain.x * 1.5 - (1. - upw) * (1. - run) * 1.1);
  #ifdef STANDARD
  float drinks = (1. - metalnessFactor) * smoothstep(.2, .6, roughnessFactor);
  roughnessFactor = mix(roughnessFactor, .24, wet * .72);
  #else
  float drinks = 1.;
  #endif
  diffuseColor.rgb *= mix(vec3(1.), vec3(.56, .57, .60), wet * drinks * (1. - vThin * .6));
  float pool = 0.;
  vec3 shine = wn;
  if (flatly > .955 && vThin < .01 && uRain.z > .01 && far < 130.) {
    float hollow = vnoise(vWPos.xz * .31) * .62 + vnoise(vWPos.xz * 1.17 + 4.) * .28 + vnoise(vWPos.xz * 5.3) * .10;
    pool = smoothstep(0., .07, hollow - 1.02 + uRain.z * .52) * smoothstep(.955, .985, flatly) * open;
    vec2 r = uRain.y > .02 && far < 16. ? dropRings(vWPos.xz, uTime, uRain.y) * smoothstep(16., 6., far) : vec2(0.);
    shine = normalize(mix(wn, vec3(-r.x * .20, 1., -r.y * .20), max(pool, 0.)));
    normal = normalize((viewMatrix * vec4(shine, 0.)).xyz);
    diffuseColor.rgb *= mix(1., .62, pool);
    #ifdef STANDARD
    roughnessFactor = mix(roughnessFactor, .05, pool);
    #endif
  }
  vec3 Vw = normalize(cameraPosition - vWPos), Rw = reflect(-Vw, shine);
  float f = .02 + .98 * pow(1. - clamp(dot(shine, Vw), 0., 1.), 5.);
  vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(Rw.y, 0., 1.), .6)) * smoothstep(-.15, .2, Rw.y);
  // Past the edge of a pool a wet floor still shines, but broken up by its own grain.
  float film = wet * upw * (1. - pool) * (vThin > .01 ? .15 : .75);
  diffuseColor.rgb *= 1. - pool * f;
  vPatternGlow += sky * (f * pool + min(f, .5) * film);
}
// Snow lies on whatever looks up, first in the hollows and on the ledges.
if (uWhite > .01) {
  vec3 wg = normalize(vWNorm);
  float up = vThin > .01 ? .55 + .45 * abs(wg.y) : wg.y, n = vnoise(vWPos.xz * .7) * .5 + vnoise(vWPos.xz * 3.7) * .3 + vnoise(vWPos.xz * 17.) * .2;
  float lies = smoothstep(.45, .75, up + (n - .5) * .3) * smoothstep(0., .25, uWhite * 1.35 - n) * openSky(vWPos + vec3(0., .3, 0.));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .84, .90), lies * .95);
  #ifdef STANDARD
  roughnessFactor = mix(roughnessFactor, .75, lies); metalnessFactor *= 1. - lies;
  #endif
}
`;

// Indoors: the sky does not come in, and the nearest lamps light what is there.
const FRAG_INDOORS = /* glsl */ `
if (uIndoors > 0. && all(lessThan(abs(vWPos - uHouse[0]), uHouse[1]))) {
  #ifdef STANDARD
  float metal = metalnessFactor, rough = roughnessFactor;
  #else
  float metal = 0., rough = .8;
  #endif
  vec3 Nw = inverseTransformDirection(normal, viewMatrix), Vw = normalize(cameraPosition - vWPos);
  vec3 lampD = vec3(0.), lampS = vec3(0.);
  float shine = exp2(mix(9., 2.5, rough));
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 L = uLamps[i].xyz - vWPos;
    float d2 = dot(L, L), f = uLamps[i].w / (d2 + 2.);
    L *= inversesqrt(d2 + .0001);
    float nl = dot(Nw, L);
    lampD += f * max(nl, 0.) * .85 + uLamps[i].w / (d2 + 90.) * (.55 + .45 * nl); // some of it comes back off the walls
    lampS += f * max(nl, 0.) * pow(max(dot(Nw, normalize(L + Vw)), 0.), shine) * (shine + 6.) * .05;
  }
  const vec3 WARM = vec3(1., .66, .34);
  // Under an open hall by night the lamps are added to the moonlight; within walls they are all there is.
  float open = step(1.5, uIndoors);
  vec2 off = smoothstep(.45, 1., abs(vWPos.xz - uHouse[0].xz) / uHouse[1].xz);
  float reach = mix(1., (1. - off.x) * (1. - off.y) * (uIndoors - 2.), open);
  lampD *= reach; lampS *= reach;
  vec3 F = mix(vec3(.04), diffuseColor.rgb, metal);
  reflectedLight.indirectDiffuse *= mix(.10, 1., open);
  reflectedLight.indirectSpecular *= mix(mix(.12, .16, metal), 1., open);
  reflectedLight.directDiffuse += diffuseColor.rgb * (1. - metal) * WARM * lampD * .40;
  reflectedLight.directSpecular += F * WARM * (lampS + metal * lampD * .30);
}
`;

const FRAG_FOG = /* glsl */ `
{
  float dist = length(vWPos - cameraPosition);
  float fh = exp(-max(vWPos.y, 0.) * .012);
  // Air takes the blue first and gives it back: distance goes blue before it goes pale.
  vec3 f = 1. - exp(-dist * uFogDensity * (.42 + .72 * fh) * mix(vec3(.62, .86, 1.16), vec3(1.), uNight));
  vec3 V = normalize(vWPos - cameraPosition);
  float sunward = pow(max(dot(V, uSunDir), 0.), 6.);
  vec3 fogC = mix(uFogColor, uSkyGlow * 1.1, sunward * .6);
  fogC += vec3(1., .3, .05) * uFire * .25;
  // At the edge of a sliver a value can be carried far past its ends: hold
  // it, or one pixel of thread flares red and blooms.
  gl_FragColor.rgb = mix(clamp(gl_FragColor.rgb, 0., 24.), fogC, clamp(f, vec3(0.), vec3(1.)));
}
`;

/** Fine skin detail, left out on the light tier. */
export const pores = { on: true };
/** Ground trodden bare by armies: x, z, how far, how much. */
export const trodden = { value: new THREE.Vector4(0, 0, 1, 0) };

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
    uBurn: U.uBurn, uBurnTop: U.uBurnTop,
    uInk: { value: opts.ink ?? 1 },
    uSway: { value: opts.sway ?? 0 },
    uFigure: { value: opts.figure ? 1 : 0 },
    uSkin: { value: opts.skin ? 1 : 0 },
    uHair: { value: opts.hair ? 1 : 0 },
    uWet: { value: 0 },
    uWetTop: { value: 0 },
  };
  if (opts.figure) own.uWound = { value: Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0)) };
  if (opts.figure) mat.userData.wet = own; // set by the one who wears it
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own);
    if (surface === 'ground') Object.assign(sh.uniforms, { tGround: groundMaps.color, tGroundN: groundMaps.normal, uTrod: trodden });
    if (opts.skin && pores.on) sh.uniforms.uPores = { value: poreTexture() };
    if (opts.skin) skinLight(sh);
    const defs = (opts.hair ? '#define STRANDS\nuniform float uSoft;\n' : '') + (opts.weave ? '#define WEAVE\n' : '') + (opts.figure ? `#define FIGURE\nuniform float uWet, uWetTop; uniform vec4 uWound[${WOUNDS}]; varying vec3 vBind;\n` : '') + (opts.skin && pores.on ? '#define PORES\n' : '') + (opts.metalAttr ? '#define HAS_METAL\n' : '') + (surface === 'sheet' ? '#define HAS_ROOM\n' : '') + (surface && mat.normalMap ? '#define USE_PACKED_NORMALMAP\n' : '') + ((surface === 'ground' || surface === 'sheet') && pores.on ? '#define FINE\n' : '');
    sh.vertexShader = defs + VERT_HEAD + sh.vertexShader;
    if (opts.flutter) {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += objectNormal * .13 * sin(uTime * 5. + position.x * 1.6 + position.z * 1.6 + position.y);`);
    }
    if (opts.reach) {
      // Undergrowth sinks into the ground at the edge of its circle.
      sh.uniforms.uReach = opts.reach;
      // Gusts run over the grass; the tips go with them and the feet stay.
      if (surface === 'blade') sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 at = instanceMatrix[3].xyz; float gust = sin(at.x * .16 + at.z * .11 - uTime * 1.9) * .5 + .5; gust *= gust;
          float b = position.y * position.y * (.07 + .26 * gust + .05 * sin(uTime * 5. + at.x * 7. + at.z * 3.));
          transformed.xz += vec2(.8, .6) * mat2(instanceMatrix[0].xz, instanceMatrix[2].xz) * b; }`);
      sh.vertexShader = 'uniform float uReach;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 io = instanceMatrix[3].xyz; float far = distance(io.xz, cameraPosition.xz) / uReach;
          float id = fract(io.x * 7.13 + io.z * 3.71);
          transformed *= smoothstep(1., .82, far + id * .35 - .1);
          vec2 push = io.xz - uPlayer.xz; float near = smoothstep(1.1, .2, length(push)) * step(abs(io.y - uPlayer.y), 1.2);
          transformed.xz += normalize((push + .001) * mat2(instanceMatrix[0].xz, instanceMatrix[2].xz)) * near * max(transformed.y, 0.) * .7; transformed.y *= 1. - near * .45; }`)
        .replace('void main() {', 'uniform vec3 uPlayer;\nvoid main() {');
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
          transformed.x += (sin(uTime * 1.3 + wo.x * .05 + wo.z * .07) + (uGale - 1.) * (.9 + .5 * sin(uTime * 2.9 + wo.x * .3 + position.x))) * k * .04;
          transformed.z += (cos(uTime * 1.1 + wo.z * .05) - (uGale - 1.) * (1.2 + .5 * sin(uTime * 2.6 + wo.z * .3 + position.z))) * k * .03;
        }`,
      );
    }
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_BODY);
    sh.fragmentShader = defs + FRAG_HEAD + 'vec3 vPatternGlow; float vRough; float vThin = 0.; vec3 gBump = vec3(0.); float gWear = 0.;\n' + sh.fragmentShader;
    if (surface === 'ground') {
      sh.vertexShader = 'attribute vec4 land;\nvarying vec4 vLand;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLand = land;');
      sh.fragmentShader = sh.fragmentShader.replace('vec3 vPatternGlow;', GROUND_HEAD + 'vec3 vPatternGlow;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNormal, 0.)).xyz);');
    }
    if (surface === 'sheet') sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal - (viewMatrix * vec4(gBump, 0.)).xyz);');
    if (surface === 'card') {
      Object.assign(sh.uniforms, { tTreeC: { value: opts.portraits.color }, tTreeN: { value: opts.portraits.normal }, uTreeRows: { value: opts.portraits.rows } });
      if (opts.over) sh.uniforms.uReach = opts.over;
      sh.vertexShader = (opts.over ? '#define HANDS_OVER\nuniform float uReach;\n' : '') + CARD_VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + CARD_VERT)
        // It stands for a round crown: its shade is asked for on the sunny side of that, or the tree would lie in its own.
        .replace('vWNorm = normalize(mat3(modelMatrix) * wn);', 'vWNorm = cardN; vWPos += uKeyDir * vPick.w * 1.15;')
        .replace('#include <shadowmap_vertex>', '#ifdef USE_SHADOWMAP\n worldPosition.xyz += uKeyDir * vPick.w * 1.15;\n#endif\n#include <shadowmap_vertex>');
      sh.fragmentShader = (opts.gilded ? '#define GILDED\nfloat gMetal = 0.;\n' : '') + CARD_FRAG_HEAD + sh.fragmentShader
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize((viewMatrix * vec4(gWN, 0.)).xyz); vec3 nonPerturbedNormal = normal;');
      if (opts.gilded) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = gMetal; roughnessFactor = mix(roughnessFactor, .34, gMetal);');
    }
    const own_color = { card: CARD_COLOR, ground: GROUND_COLOR, sheet: SHEET_COLOR, nature: NATURE_COLOR, blade: BLADE_COLOR, beast: BEAST_COLOR }[surface];
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', own_color ?? '#include <color_fragment>\n' + FRAG_COLOR)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n if (vRough >= 0.) roughnessFactor = vRough;\n roughnessFactor = clamp(roughnessFactor + gWear, .06, 1.);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' + (opts.figure ? '' : FRAG_WET) + ' totalEmissiveRadiance += vPatternGlow;\n diffuseColor.rgb = clamp(diffuseColor.rgb, 0., 1.);',
      )
      .replace('#include <lights_fragment_begin>', NEAR_SHADE)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT_END + FRAG_INDOORS)
      .replace('#include <fog_fragment>', FRAG_FOG);
    if (surface === 'card') sh.fragmentShader = sh.fragmentShader.replaceAll('normalize(vWNorm)', 'gWN');
    // Jewels carry their own metalness beside their colour: gold 1, stones less,
    // pearl none; and flowers, a trace over none, which are dull.
    if (opts.jewels) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      { float soft = step(.05, vColor.a) * step(vColor.a, .2);
        metalnessFactor = vColor.a < .2 ? 0. : clamp(vColor.a * 1.6, 0., 1.); roughnessFactor = mix(roughnessFactor, .85, soft); }`);
    if (opts.metalAttr) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = clamp(vMetal, 0., 1.); roughnessFactor = mix(roughnessFactor, .34, metalnessFactor);');
    // Leaf cards are lit as parts of a round crown, the same on both faces.
    if (surface === 'nature' || surface === 'blade') sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `
      float faceDirection = gl_FrontFacing ? 1. : -1.;
      vec3 normal = normalize(vNormal);
      #ifdef USE_NORMALMAP
      mat3 tbn = getTangentFrame(-vViewPosition, normal, vNormalMapUv);
      #endif
      vec3 nonPerturbedNormal = normal;`);
    // The eyeball lies in the shade of its lids.
    if (opts.eyes) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectSpecular *= .2 + .8 * vColor.r;`)
      // Teeth and tongue share the eyes' sheet: moist, not mirrors.
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (vMapUv.x > .625) roughnessFactor = .42;');
    // Hair cards are lit from the head's own roundness on both sides.
    if (opts.hair) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      // Hairs are finer than a pixel: a strand covers part of one. Cut on or
      // off they turn to shards, so the part is dealt out over the samples of
      // the pixel, or without samples over its neighbours.
      .replace('#include <alphatest_fragment>', `
      {
        vec2 tx = vMapUv * vec2(textureSize(map, 0));
        float lod = max(0., .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
        float a = min(1., diffuseColor.a * (1. + .16 * min(lod, 4.)));
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (uSoft > .5) {
        // Near, each hair is crisp; far off, many hairs share the pixel and
        // their cover is already the truth.
        float far = clamp(lod * .5, 0., 1.);
        a = mix(smoothstep(.12, .80, a), min(a * 1.25, 1.), far) + (n - .5) * .26;
        if (a < mix(.10, .06, far)) discard;
        diffuseColor.a = min(a, 1.);
        } else {
          if (a < mix(.34, .16, clamp(lod * .5, 0., 1.)) + .26 * n) discard;
          diffuseColor.a = 1.;
        }
      }`);
    if (opts.weave) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // The weave: thread over thread, where one is near enough to see it.
        vec2 q = vMapUv * vec2(textureSize(map, 0)) * 2.7;
        vec2 w = fwidth(q);
        float near = (1. - smoothstep(.35, 1.1, max(w.x, w.y))) * smoothstep(.50, .56, roughnessFactor); // not on leather or gold thread
        float up = sin(q.x) * sin(q.y);
        diffuseColor.rgb *= 1. + .13 * up * near;
        normal = normalize(normal + tbn * vec3(cos(q.x) * sin(q.y), sin(q.x) * cos(q.y), 0.) * .12 * near);
      }`);
    if (opts.figure) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `
      {
        // Water: cloth and hair drink it and go dark, and everything shines.
        float wet = uWet * smoothstep(uWetTop + .10, uWetTop - .06, vWPos.y) * (1. - metalnessFactor);
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.50, .49, .52), vec3(.86), uSkin), wet);
        roughnessFactor = mix(roughnessFactor, uSkin > .5 ? .24 : .30, wet * .85);
      }
      #ifndef STRANDS
      if (metalnessFactor < .5) {
        // Wounds: torn at the edge, wet within, and run down from.
        float torn = vnoise(vWPos.xz * 38. + vWPos.y * 47.) * .6 + vnoise(vWPos.xy * 120.) * .3, blood = 0., deep = 0.;
        for (int i = 0; i < ${WOUNDS}; i++) {
          vec4 w = uWound[i];
          if (w.w <= 0.) continue;
          vec3 q = (vBind - w.xyz) / w.w;
          deep = max(deep, 1. - smoothstep(.10, .34, length(q) + torn * .22));
          q.y *= q.y < 0. ? .36 : 1.3;
          blood = max(blood, 1. - smoothstep(.50, .74, length(q) + torn * .34));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.22, .008, .010), vec3(.075, .004, .006), deep), max(blood * .88, deep));
        roughnessFactor = mix(roughnessFactor, .20, blood);
      }
      #endif
      #include <lights_physical_fragment>`);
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
          // Leaves only: the stem and boughs stay whole, and the camera keeps clear of them.
          bool woody = (vMapUv.x > .5 && vMapUv.y > .5 && vMapUv.y < .75) || (vMapUv.x > .25 && vMapUv.x < .5 && vMapUv.y > .75);
          if (!woody && uSeeThrough > .5 && ((t > 0. && t < L - .8 && r < 1.15 + wob) || length(w) < 2. + wob)) discard;
        }`,
      );
    }
  };
  mat.customProgramCacheKey = () => `paint-${mat.type}-${pattern}-${surface}-${opts.metalAttr ? 1 : 0}${opts.gilded ? 'g' : ''}${opts.over ? 'o' : ''}-${opts.flutter ? 1 : 0}-${opts.windows ? 1 : 0}-${opts.sway ? 1 : 0}-${opts.hair ? 1 : 0}-${opts.weave ? 1 : 0}-${opts.jewels ? 1 : 0}-${opts.skin ? 1 + +pores.on : 0}-${opts.eyes ? 1 : 0}${surface === 'ground' || surface === 'sheet' ? +pores.on : ''}${opts.reach ? 'r' : ''}${opts.figure ? 'f' : ''}`;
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
  const reach = { value: 45 };
  const leafy = (o) => paint(new THREE.MeshLambertMaterial({ map: L.color, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, ...o }), { surface: 'nature', sway: 1 });
  const mats = {
    // Both faces of every carved stone: from below or behind, nothing is hollow.
    sheet: painted({ side: THREE.DoubleSide, shadowSide: THREE.BackSide, ...sheetMaps, envMapIntensity: 2.6 }, { surface: 'sheet' }),
    cloth: painted({ ...sheetMaps, side: THREE.DoubleSide }, { surface: 'sheet', flutter: true }),
    // Leaves cover much of the screen, so most trees use the light diffuse
    // model; only the grove's gold and silver trees need reflections.
    nature: leafy({ normalMap: L.normal, normalScale: new THREE.Vector2(0.8, -0.8) }),
    far: leafy({}),
    gilded: painted({ map: L.color, normalMap: L.normal, normalScale: new THREE.Vector2(0.8, -0.8), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 1.8 }, { surface: 'nature', sway: 1, metalAttr: true }),
    rock: paint(new THREE.MeshLambertMaterial({ map: L.color, normalMap: L.normal, normalScale: new THREE.Vector2(1.2, -1.2), vertexColors: true }), { surface: 'nature' }),
    pebble: paint(new THREE.MeshLambertMaterial({ map: L.color, vertexColors: true }), { surface: 'nature', reach }),
    cover: paint(new THREE.MeshLambertMaterial({ map: L.color, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide }), { surface: 'nature', sway: 3, reach, through: true }),
    beast: painted({ vertexColors: true, roughness: 0.42, envMapIntensity: 2 }, { surface: 'beast', metalAttr: true }),
  };
  mats.cover.userData.reach = reach;
  // The far trees' cards need their portraits taken first (canopy.js).
  mats.cards = (P) => {
    mats.portraits = P;
    mats.card = paint(new THREE.MeshLambertMaterial(), { surface: 'card', portraits: P });
    const over = { value: 0 };
    mats.cardShrub = paint(new THREE.MeshLambertMaterial(), { surface: 'card', portraits: P, over });
    mats.cardShrub.userData.reach = over;
    mats.cardGilded = paint(new THREE.MeshStandardMaterial({ metalness: 0, roughness: 0.85, envMapIntensity: 1.8 }), { surface: 'card', portraits: P, gilded: true });
  };
  assets.mats = mats;
  return mats;
}
