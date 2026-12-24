// The look of the world at a given hour. Every material, the sky, the ocean
// and the final pass read these shared uniforms, so moving `hour` repaints
// the whole scene from a golden afternoon to a moonlit night in one place.

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math.js';

export const U = {
  // The solid world as already drawn, for the water to refract and mirror:
  // colour, and in alpha how far away along the view (render/post.js).
  uBehind: { value: null },
  uProj: { value: new THREE.Matrix4() },
  uMirror: { value: 16 }, // steps a mirrored ray may take; 0 leaves only the sky in the water
  uWhirl: { value: new THREE.Vector3(0, 0, 0) }, // x, z, radius of the hole Siṃhikā opens in the sea
  uTime: { value: 0 },
  uWake: { value: new THREE.Vector4(0, 0, 1, 0) }, // x, z, size, strength of whoever stands or swims in the water
  uWakeDir: { value: new THREE.Vector4(0, 1, 0, 0) }, // heading x, z, and how fast (0..1)
  uSunDir: { value: new THREE.Vector3(0.4, 0.3, -0.8).normalize() },
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, // the light that casts shadows: sun by day, moon by night
  uMoonDir: { value: new THREE.Vector3(-0.5, 0.55, 0.66).normalize() },
  uSunColor: { value: new THREE.Color() },
  uSkyTop: { value: new THREE.Color() },
  uSkyHorizon: { value: new THREE.Color() },
  uSkyGlow: { value: new THREE.Color() },
  uFogColor: { value: new THREE.Color() },
  uFogDensity: { value: 0.0009 },
  uNight: { value: 0 },
  uStars: { value: 0 },
  uShadowTint: { value: new THREE.Color() },
  uFire: { value: 0 }, // 0..1, how much of Lanka is burning (reddens the sky)
  uPlayer: { value: new THREE.Vector3() },
  uSoft: { value: 1 }, // 1 where the picture has several samples a pixel for fine edges
  uHairSun: { value: new THREE.Color(1, 1, 1) }, // the key light, for the shine of hair
  uSeeThrough: { value: 1 }, // 0 in cinematics: foliage stays whole
};

// Key frames, hour 0..1: afternoon, golden, sunset, dusk, night.
// Colours are linear-ish RGB chosen by eye, painted rather than physical.
const KEYS = [
  { t: 0.0, elev: 0.55, sun: [1.9, 1.6, 1.2], top: [0.18, 0.34, 0.62], hor: [0.78, 0.74, 0.66], glow: [1.0, 0.75, 0.45], fog: [0.62, 0.62, 0.6], amb: 0.55, shadow: [0.32, 0.36, 0.55], stars: 0 },
  { t: 0.3, elev: 0.22, sun: [2.2, 1.35, 0.7], top: [0.16, 0.24, 0.5], hor: [0.95, 0.62, 0.38], glow: [1.4, 0.7, 0.3], fog: [0.75, 0.52, 0.4], amb: 0.45, shadow: [0.34, 0.26, 0.5], stars: 0 },
  { t: 0.5, elev: 0.04, sun: [2.1, 0.75, 0.35], top: [0.11, 0.12, 0.34], hor: [0.95, 0.42, 0.28], glow: [1.5, 0.5, 0.22], fog: [0.6, 0.34, 0.33], amb: 0.36, shadow: [0.3, 0.18, 0.42], stars: 0.1 },
  { t: 0.7, elev: -0.08, sun: [0.9, 0.35, 0.3], top: [0.05, 0.05, 0.16], hor: [0.42, 0.2, 0.3], glow: [0.7, 0.25, 0.25], fog: [0.22, 0.14, 0.22], amb: 0.26, shadow: [0.12, 0.1, 0.26], stars: 0.6 },
  { t: 1.0, elev: -0.3, sun: [0.55, 0.62, 0.95], top: [0.015, 0.02, 0.06], hor: [0.08, 0.09, 0.17], glow: [0.18, 0.2, 0.32], fog: [0.06, 0.07, 0.13], amb: 0.22, shadow: [0.04, 0.05, 0.14], stars: 1 },
];

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export const lighting = {
  hour: 0.3,
  ambient: 0.4,
  keyDir: new THREE.Vector3(),
  keyColor: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
};

/** Recompute every lighting uniform for `hour` in [0, 1]. */
export function setHour(hour) {
  hour = clamp(hour, 0, 1);
  lighting.hour = hour;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].t < hour) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = smoothstep(a.t, b.t, hour);
  const sun = mix3(a.sun, b.sun, t);
  const top = mix3(a.top, b.top, t);
  const hor = mix3(a.hor, b.hor, t);
  const glow = mix3(a.glow, b.glow, t);
  const fog = mix3(a.fog, b.fog, t);
  const sh = mix3(a.shadow, b.shadow, t);
  const elev = lerp(a.elev, b.elev, t);

  // The sun sets in the west (-X), slightly south.
  const az = -2.6;
  U.uSunDir.value.set(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev)).normalize();
  // A rising moon in the east.
  const mElev = lerp(0.05, 0.62, smoothstep(0.45, 1, hour));
  U.uMoonDir.value.set(Math.cos(0.5) * Math.cos(mElev), Math.sin(mElev), Math.sin(0.5) * Math.cos(mElev)).normalize();

  U.uSunColor.value.setRGB(...sun);
  U.uSkyTop.value.setRGB(...top);
  U.uSkyHorizon.value.setRGB(...hor);
  U.uSkyGlow.value.setRGB(...glow);
  U.uFogColor.value.setRGB(...fog);
  U.uShadowTint.value.setRGB(...sh);
  U.uNight.value = smoothstep(0.55, 0.95, hour);
  U.uStars.value = lerp(a.stars, b.stars, t);
  U.uFogDensity.value = lerp(0.00055, 0.0011, smoothstep(0.3, 1, hour));

  // The key light follows the sun until it is down, then the moon takes over.
  const night = U.uNight.value;
  lighting.keyDir.copy(U.uSunDir.value).lerp(U.uMoonDir.value, night).normalize();
  if (lighting.keyDir.y < 0.12) lighting.keyDir.y = 0.12;
  lighting.keyDir.normalize();
  U.uKeyDir.value.copy(lighting.keyDir);
  lighting.keyColor.setRGB(...sun).multiplyScalar(lerp(1, 0.55, night));
  U.uHairSun.value.copy(lighting.keyColor).multiplyScalar(0.9);
  lighting.ambient = lerp(a.amb, b.amb, t);
  lighting.hemiSky.setRGB(...top).lerp(new THREE.Color(...hor), 0.5).multiplyScalar(1.4);
  lighting.hemiGround.setRGB(...sh).multiplyScalar(0.8);
}

setHour(0.3);
