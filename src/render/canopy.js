// Trees far off. A wood on a hill is thousands of trees, each a few score
// pixels high: too many for their real leaves, and a low solid hull in their
// place looks like a cut-out. So each kind of tree has its portrait taken as
// the game starts, from the real model: eight sides round, at eye height and
// from above, colour in one sheet and the turn of the leaves in another. A far
// tree is one card that shows the side one looks at, lit by the same sun.

import * as THREE from 'three';

export const SIDES = 8, ROWS = 2;
const ELEV = [0.07, 0.75]; // how high the lens stands for each row, in radians
const CELL = 192;

const VERT = /* glsl */ `
attribute vec4 color;
#ifdef METAL
attribute float metal;
#endif
varying vec3 vN; varying vec2 vU; varying vec4 vC; varying float vM;
void main() {
  vN = normal; vU = uv; vC = color;
  #ifdef METAL
  vM = metal;
  #else
  vM = 0.;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
const FRAG = /* glsl */ `
layout(location = 0) out vec4 oC;
layout(location = 1) out vec4 oN;
uniform sampler2D tMap, tNor;
varying vec3 vN; varying vec2 vU; varying vec4 vC; varying float vM;
void main() {
  vec4 c = texture(tMap, vU);
  if (c.a < .42) discard;
  // Kept as the square root, which is near enough to how the eye counts it.
  oC = vec4(sqrt(clamp(c.rgb * vC.rgb, 0., 1.)), 1.);
  vec3 n = normalize(vN);
  float thin = texture(tNor, vU).b;
  #ifdef METAL
  thin = vM;
  #endif
  oN = vec4(n * .5 + .5, .25 + .75 * thin);
}`;

/** Portraits of the given kinds: { color, normal, of: { type: { row, r, y } } }, r: half the side of the picture in metres, y: the height of its middle. */
export function portraits(renderer, assets, types) {
  const rt = new THREE.WebGLRenderTarget(CELL * SIDES * ROWS, CELL * types.length, { count: 2, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  for (const t of rt.textures) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2; t.colorSpace = THREE.NoColorSpace; }
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200), of = {};
  const make = (metal) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, defines: metal ? { METAL: 1 } : {}, uniforms: { tMap: { value: assets.leaves.color }, tNor: { value: assets.leaves.normal } }, vertexShader: VERT.replace(/attribute/g, 'in').replace(/varying/g, 'out'), fragmentShader: FRAG.replace(/varying/g, 'in') });
  const mats = [make(false), make(true)], mesh = new THREE.Mesh(undefined, mats[0]);
  scene.add(mesh);
  const was = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, col: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha() };
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = false; renderer.clear();
  types.forEach((type, row) => {
    const geo = assets.nature.get(type); mesh.geometry = geo; mesh.material = mats[+!!geo.attributes.metal];
    if (!geo.boundingBox) geo.computeBoundingBox();
    const b = geo.boundingBox, y = (b.min.y + b.max.y) / 2, wide = Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z));
    const r = Math.hypot((b.max.y - b.min.y) / 2, wide * 0.5) * 1.02 > wide ? Math.max((b.max.y - b.min.y) / 2 * 1.12, wide) : wide;
    of[type] = { row, r, y };
    cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.updateProjectionMatrix();
    for (let e = 0; e < ROWS; e++) for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2, c = Math.cos(ELEV[e]);
      cam.position.set(Math.sin(a) * c * 80, y + Math.sin(ELEV[e]) * 80, Math.cos(a) * c * 80); cam.up.set(0, 1, 0); cam.lookAt(0, y, 0);
      rt.viewport.set((e * SIDES + i) * CELL, row * CELL, CELL, CELL); rt.scissor.copy(rt.viewport); rt.scissorTest = true;
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
    }
  });
  rt.viewport.set(0, 0, rt.width, rt.height); rt.scissorTest = false;
  renderer.setRenderTarget(was.rt); renderer.setClearColor(was.col, was.a); renderer.autoClear = was.auto;
  for (const m of mats) m.dispose();
  return { color: rt.textures[0], normal: rt.textures[1], of, rows: types.length, rt };
}

/** The card for one kind of tree. */
export function card(P, type) {
  const T = P.of[type], g = new THREE.PlaneGeometry(1, 1), n = 4;
  g.setAttribute('portrait', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [T.row, T.r, T.y]).flat()), 3));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-T.r, T.y - T.r, -T.r), new THREE.Vector3(T.r, T.y + T.r, T.r));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, T.y, 0), T.r * 1.5);
  return g;
}

export const CARD_VERT_HEAD = /* glsl */ `
attribute vec3 portrait;
uniform vec3 uKeyDir;
varying vec2 vTurn; varying vec2 vCell; varying vec4 vPick;
`;
// The card turns to the lens; which two sides lie nearest the look, and which row, go on to the fragment.
export const CARD_VERT = /* glsl */ `
vec3 cardN;
{
  vec3 X = instanceMatrix[0].xyz, Y = instanceMatrix[1].xyz, Z = instanceMatrix[2].xyz;
  float s2 = max(dot(X, X), 1e-8), s = sqrt(s2);
  vec3 mid = (instanceMatrix * vec4(0., portrait.z, 0., 1.)).xyz, d = normalize(cameraPosition - mid);
  float up_ = clamp(asin(clamp(d.y, -1., 1.)), -.2, 1.2);
  vec3 flat_ = normalize(vec3(d.x, 0., d.z) + vec3(1e-4, 0., 0.));
  vec3 look = normalize(flat_ * cos(up_) + vec3(0., sin(up_), 0.));
  vec3 right = normalize(cross(vec3(0., 1., 0.), look)), top = cross(look, right);
  vec3 off = (right * position.x + top * position.y) * 2. * portrait.y * s + (mid - instanceMatrix[3].xyz);
  if (dot(X, X) < 1e-7) off = vec3(0.);
  #ifdef HANDS_OVER
  { float far = distance(instanceMatrix[3].xz, cameraPosition.xz) / max(uReach, .1), id = fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.71);
    off *= smoothstep(.72, .90, far + id * .35 - .1); }
  #endif
  transformed = vec3(dot(X, off), dot(Y, off), dot(Z, off)) / s2;
  float a = atan(dot(X, flat_), dot(Z, flat_)) / 6.2831853;
  vPick = vec4(fract(a + 1.) * ${SIDES}., smoothstep(${(ELEV[0] + 0.12).toFixed(3)}, ${(ELEV[1] - 0.12).toFixed(3)}, up_), portrait.x, s * portrait.y);
  vCell = uv; vTurn = vec2(X.x, X.z) / s;
  cardN = look;
}
`;
export const CARD_FRAG_HEAD = /* glsl */ `
uniform sampler2D tTreeC, tTreeN;
uniform float uTreeRows;
varying vec2 vTurn; varying vec2 vCell; varying vec4 vPick;
vec3 gWN = vec3(0., 1., 0.);
`;
export const CARD_COLOR = /* glsl */ `
{
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), n2 = fract(n * 7.31 + .5);
  float i = floor(vPick.x), f = vPick.x - i;
  i = mod(i + step(n, smoothstep(.25, .75, f)), ${SIDES}.) + step(n2, vPick.y) * ${SIDES}.;
  vec2 grid = vec2(${SIDES * ROWS}., uTreeRows), at = (vec2(i, vPick.z) + clamp(vCell, .006, .994)) / grid;
  vec2 dx = dFdx(vCell) / grid, dy = dFdy(vCell) / grid;
  vec4 c = textureGrad(tTreeC, at, dx, dy), m = textureGrad(tTreeN, at, dx, dy);
  float lod = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)) * ${(CELL * SIDES * ROWS) ** 2}.));
  // Averaged, thin twigs and leaf edges fall below the cut: raise it as the picture shrinks.
  if (c.a * (1. + .30 * min(lod, 4.)) < .42 + (n2 - .5) * .22) discard;
  vec3 k = c.rgb / max(c.a, .01); k *= k;
  float t = clamp((m.a / max(c.a, .01) - .25) / .75, 0., 1.);
  vec3 q = m.rgb / max(c.a, .01) * 2. - 1.;
  gWN = normalize(vec3(q.x * vTurn.x - q.z * vTurn.y, q.y, q.x * vTurn.y + q.z * vTurn.x) + 1e-4);
  diffuseColor = vec4(k * vColor.rgb, 1.);
  float wash = vnoise(vWPos.xz * .06 + vWPos.y * .05);
  diffuseColor.rgb *= mix(vec3(.88, .94, .92), vec3(1.10, 1.04, .92), wash);
  float pure = max(0., diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
  diffuseColor.rgb += pure * vec3(.40, -.10, .13);
  vPatternGlow = vec3(0.);
  #ifdef GILDED
  vThin = .3; gMetal = t;
  #else
  vThin = t;
  #endif
  vRough = mix(.92, .62, vThin);
}
`;
