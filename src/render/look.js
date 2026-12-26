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
  uCloudSheet: { value: null }, uCloudSky: { value: null }, uCloudWind: { value: new THREE.Vector4(0, 0, 0.42, 0) }, // render/clouds.js
  uWhirl: { value: new THREE.Vector3(0, 0, 0) }, // x, z, radius of the hole Siṃhikā opens in the sea
  uTime: { value: 0 },
  // The weather (world/weather.js): how wet all is, how hard it rains, how far
  // the hollows are filled, how much cloud; and the height of whatever lies
  // uppermost round the lens, which keeps the rain off what is under it.
  uRain: { value: new THREE.Vector4(0, 0, 0, 0) }, uTopMap: { value: null }, uTopAt: { value: new THREE.Vector2(1e6, 1e6) },
  uBow: { value: 0 }, uWhite: { value: 0 }, // a rainbow; lying snow
  uGale: { value: 1 },
  // Rāvaṇa's house: its middle and half extent, and the lamps nearest to whoever is in it.
  uIndoors: { value: 0 },
  uHouse: { value: [new THREE.Vector3(), new THREE.Vector3(1, 1, 1)] },
  uLamps: { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, 0, 0, 0)) },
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
  uBurn: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uBurnTop: { value: new Array(8).fill(0) }, // the burning houses nearest: x, z, reach, how far gone; the height of each roof
  uFire: { value: 0 }, // 0..1, how much of Lanka is burning (reddens the sky)
  uPlayer: { value: new THREE.Vector3() },
  uSoft: { value: 1 }, // 1 where the picture has several samples a pixel for fine edges
  uHairSun: { value: new THREE.Color(1, 1, 1) }, // the key light, for the shine of hair
  uSeeThrough: { value: 1 }, // 0 in cinematics: foliage stays whole
};

// Key frames, hour 0..1: afternoon, golden, sunset, dusk, night.
// Colours are linear-ish RGB chosen by eye, painted rather than physical.
const KEYS = [
  { t: -0.6, elev: 1.05, sun: [2.0, 1.88, 1.66], top: [0.13, 0.31, 0.68], hor: [0.62, 0.73, 0.82], glow: [0.85, 0.78, 0.62], fog: [0.60, 0.67, 0.72], amb: 0.60, shadow: [0.30, 0.38, 0.55], stars: 0 },
  { t: 0.0, elev: 0.55, sun: [1.9, 1.6, 1.2], top: [0.18, 0.34, 0.62], hor: [0.78, 0.74, 0.66], glow: [1.0, 0.75, 0.45], fog: [0.62, 0.62, 0.6], amb: 0.55, shadow: [0.32, 0.36, 0.55], stars: 0 },
  { t: 0.3, elev: 0.22, sun: [2.2, 1.35, 0.7], top: [0.16, 0.24, 0.5], hor: [0.95, 0.62, 0.38], glow: [1.4, 0.7, 0.3], fog: [0.75, 0.52, 0.4], amb: 0.45, shadow: [0.34, 0.26, 0.5], stars: 0 },
  { t: 0.5, elev: 0.04, sun: [2.1, 0.75, 0.35], top: [0.11, 0.17, 0.36], hor: [0.86, 0.50, 0.34], glow: [1.45, 0.58, 0.24], fog: [0.52, 0.38, 0.35], amb: 0.36, shadow: [0.3, 0.18, 0.42], stars: 0.1 },
  { t: 0.7, elev: -0.08, sun: [0.9, 0.35, 0.3], top: [0.035, 0.055, 0.15], hor: [0.34, 0.22, 0.27], glow: [0.7, 0.30, 0.22], fog: [0.19, 0.155, 0.21], amb: 0.26, shadow: [0.12, 0.1, 0.26], stars: 0.6 },
  { t: 1.0, elev: -0.3, sun: [0.55, 0.62, 0.95], top: [0.015, 0.02, 0.06], hor: [0.08, 0.09, 0.17], glow: [0.18, 0.2, 0.32], fog: [0.06, 0.07, 0.13], amb: 0.22, shadow: [0.04, 0.05, 0.14], stars: 1 },
];

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const _c = new THREE.Color();
export const lighting = {
  hour: 0.3,
  ambient: 0.4,
  keyDir: new THREE.Vector3(),
  keyColor: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
};

/**
 * Recompute every lighting uniform for `hour`: 0 afternoon, 0.3 golden, 0.5
 * sunset, 0.7 dusk, 1 night (and below 0, towards noon). The story sets the
 * hour; its sun always goes down in the same quarter.
 */
export function setHour(hour) {
  hour = clamp(hour, 0, 1);
  const elev = paint(hour);
  const az = -2.6;
  U.uSunDir.value.set(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev)).normalize();
  // A rising moon in the east.
  const mElev = lerp(0.05, 0.62, smoothstep(0.45, 1, hour));
  U.uMoonDir.value.set(Math.cos(0.5) * Math.cos(mElev), Math.sin(mElev), Math.sin(0.5) * Math.cos(mElev)).normalize();
  const night = U.uNight.value;
  key(lighting.keyDir.copy(U.uSunDir.value).lerp(U.uMoonDir.value, night), 1);
}

const ELEV = KEYS.map((k) => k.elev);
/**
 * The same for a time of day in hours, 0..24: the sun comes up in the east at
 * six, stands high in the south at noon and goes down in the west at six; the
 * moon keeps the other half.
 */
export function setClock(h) {
  const a = ((h - 6) / 12) * Math.PI, tilt = 0.42;
  const s = U.uSunDir.value.set(Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt)).normalize();
  const elev = Math.asin(s.y);
  // The hour of the palette whose sun stands as high as this one.
  let i = 0;
  while (i < KEYS.length - 2 && ELEV[i + 1] > elev) i++;
  const k = clamp((ELEV[i] - elev) / (ELEV[i] - ELEV[i + 1]), 0, 1);
  paint(lerp(KEYS[i].t, KEYS[i + 1].t, k), h < 12 ? 1 : 0);
  U.uMoonDir.value.set(-Math.cos(a + 0.35), -Math.sin(a + 0.35) * Math.cos(0.3), Math.sin(a + 0.35) * Math.sin(0.3) + 0.25).normalize();
  // One light gives way to the other while both are too low to throw a shadow.
  const night = U.uNight.value;
  key(lighting.keyDir.copy(night < 0.5 ? s : U.uMoonDir.value), 0.12 + 0.88 * smoothstep(0.04, 0.5, Math.abs(night - 0.5)));
}

/** Point the light that casts shadows, never quite level with the ground. */
function key(dir, k) {
  dir.normalize();
  if (dir.y < 0.12) dir.y = 0.12;
  dir.normalize();
  U.uKeyDir.value.copy(dir);
  lighting.keyColor.multiplyScalar(k);
  U.uHairSun.value.copy(lighting.keyColor).multiplyScalar(0.9);
}

/** What the weather does to the light: cloud, falling water, a flash. */
export const gloom = { k: 0, rain: 0, flash: 0 };

/** Mix the colours of an hour; returns how high its sun stands. */
function paint(hour, morning = 0) {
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
  // Morning air is clean and cool: rose and pale gold, not the evening's rust.
  const low = morning * smoothstep(0.05, 0.4, hour) * smoothstep(1, 0.7, hour);
  hor[1] *= 1 + 0.16 * low; hor[2] *= 1 + 0.36 * low; fog[1] *= 1 + 0.14 * low; fog[2] *= 1 + 0.26 * low; glow[1] *= 1 + 0.15 * low; top[1] *= 1 + 0.25 * low; top[2] *= 1 + 0.15 * low;

  // Under a closed sky there is no sun, only its light spread over everything, and that is grey.
  const g = gloom.k, F = gloom.flash;
  if (g > 0) {
    const L = (hor[0] + hor[1] + hor[2]) * 0.2 + (top[0] + top[1] + top[2]) * 0.12, put = (c, r, v, b, k) => { c[0] = lerp(c[0], r * L, k); c[1] = lerp(c[1], v * L, k); c[2] = lerp(c[2], b * L, k); };
    const dark = 1 - 0.34 * smoothstep(0.7, 1, g) - 0.12 * gloom.rain;
    put(top, 0.60 * dark, 0.64 * dark, 0.70 * dark, g); put(hor, 0.93 * dark, 0.96 * dark, 0.98 * dark, g * 0.94);
    put(fog, 0.78 * dark, 0.81 * dark, 0.83 * dark, g); put(glow, 0.7 * dark, 0.72 * dark, 0.74 * dark, g * 0.95); put(sh, 0.47, 0.49, 0.53, g * 0.9);
    for (let j = 0; j < 3; j++) sun[j] *= 1 - 0.90 * smoothstep(0.15, 0.95, g);
  }
  if (F > 0) for (let j = 0; j < 3; j++) { const v = F * [0.62, 0.68, 0.86][j]; top[j] += v * 0.7; hor[j] += v; fog[j] += v * 0.5; sh[j] += v; }

  U.uSunColor.value.setRGB(...sun);
  U.uSkyTop.value.setRGB(...top);
  U.uSkyHorizon.value.setRGB(...hor);
  U.uSkyGlow.value.setRGB(...glow);
  U.uFogColor.value.setRGB(...fog);
  U.uShadowTint.value.setRGB(...sh);
  const night = (U.uNight.value = smoothstep(0.55, 0.95, hour));
  U.uStars.value = lerp(a.stars, b.stars, t) * (1 - smoothstep(0.2, 0.7, g));
  // Mist lies in the first light, and burns off.
  U.uFogDensity.value = lerp(0.00036, 0.0010, smoothstep(0.3, 1, hour)) * (1 + 0.7 * low) * (1 + 0.5 * g) + 0.0042 * gloom.rain * gloom.rain + 0.0007 * gloom.rain;
  lighting.keyColor.setRGB(...sun).multiplyScalar(lerp(1, 0.55, night));
  lighting.ambient = lerp(a.amb, b.amb, t) * (1 + 0.85 * g) + F * 0.9;
  lighting.hemiSky.setRGB(...top).lerp(_c.setRGB(...hor), 0.5).multiplyScalar(1.4);
  lighting.hemiGround.setRGB(...sh).multiplyScalar(0.8);
  return lerp(a.elev, b.elev, t);
}

setHour(0.3);
