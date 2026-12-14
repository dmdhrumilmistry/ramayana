// The architecture of Laṅkā, after the book: mansions "some golden and others
// as white as the moon", golden archways hung with creepers and gems, a
// golden wall with belled pennants, gate towers, Rāvaṇa's palace "like a great
// white cloud", and the floating Pushpaka. All pieces are drawn through Kit.

import * as THREE from 'three';
import { geo } from './kit.js';

export const PAL = {
  white: new THREE.Color('#efe7d6'),
  moon: new THREE.Color('#e4e6ec'),
  cream: new THREE.Color('#ead9b8'),
  saffron: new THREE.Color('#e08a2c'),
  vermilion: new THREE.Color('#b8361f'),
  coral: new THREE.Color('#e0705a'),
  lapis: new THREE.Color('#2c4a9a'),
  teal: new THREE.Color('#2f7d79'),
  stone: new THREE.Color('#b9a58a'),
  darkStone: new THREE.Color('#7a6a5a'),
  gold: new THREE.Color('#ffc15a'),
  paleGold: new THREE.Color('#ffd98c'),
  redGold: new THREE.Color('#f09040'),
  silver: new THREE.Color('#d8dce6'),
  wood: new THREE.Color('#6a3f26'),
  ruby: new THREE.Color('#ff2850'),
  emerald: new THREE.Color('#20e090'),
  sapphire: new THREE.Color('#3070ff'),
  crystal: new THREE.Color('#bfe8ff'),
  cloth: [new THREE.Color('#d0302a'), new THREE.Color('#f0b020'), new THREE.Color('#e8e0d0'), new THREE.Color('#3050b0'), new THREE.Color('#a02070')],
};

const WALLS = [PAL.white, PAL.moon, PAL.cream, PAL.white, PAL.coral, PAL.saffron, PAL.moon];

/** A small domed kiosk (chhatri) on four pillars, crowned with a finial. */
export function chhatri(k, x, y, z, s, goldTop = true) {
  const pr = s * 0.07;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.cyl('plain', PAL.white, x + a * s * 0.38, y + s * 0.35, z + b * s * 0.38, pr, s * 0.7, 6, false);
  }
  k.box('plain', PAL.cream, x, y + s * 0.74, z, s * 1.05, s * 0.1, s * 1.05, false);
  k.shape(geo.dome(12), goldTop ? 'gold' : 'plain', goldTop ? PAL.gold : PAL.white, x, y + s * 0.78, z, s * 0.9, s * 0.75);
  k.shape(geo.kalasha(), 'gold', PAL.gold, x, y + s * 1.5, z, s * 0.22, s * 0.4);
  k.anchor(x, y + s * 1.9, z, 'finial');
  k.solid(x, y + s * 0.8, z, s * 0.9, s * 1.6, s * 0.9);
}

/** A row of pointed finials along a ridge from (x0) to (x1) at height y. */
function finials(k, x0, x1, y, z, n, s) {
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
    k.shape(geo.kalasha(), 'gold', PAL.gold, x, y, z, s, s * 1.8);
  }
}

/**
 * A mansion of Laṅkā. `lot`: { x, z, yaw, w, d, storeys, rnd, gold }.
 * Returns its roof record so the fire can find it.
 */
export function mansion(k, lot) {
  const { x, z, yaw, w, d, rnd } = lot;
  const storeys = lot.storeys;
  k.site(x, z);
  k.push(x, lot.y, z, yaw);
  const wallC = lot.gold ? PAL.paleGold : WALLS[Math.floor(rnd() * WALLS.length)];
  const wallMat = lot.gold ? 'gold' : 'plaster';
  const trim = rnd() < 0.6 ? PAL.gold : PAL.vermilion;
  const trimMat = trim === PAL.gold ? 'gold' : 'plain';
  // Plinth and steps.
  k.box('stone', PAL.stone, 0, 1, 0, w + 3, 2, d + 3);
  k.box('stone', PAL.stone, 0, 0.5, d / 2 + 2.6, w * 0.4, 1, 2.2, false);
  let y = 2;
  let sw = w, sd = d;
  const h = 4.6;
  for (let s = 0; s < storeys; s++) {
    k.box(wallMat, wallC, 0, y + h / 2, 0, sw, h, sd, true, 'wall');
    // Cornice.
    k.box(trimMat, trim, 0, y + h + 0.25, 0, sw + 1.2, 0.5, sd + 1.2, false);
    // A balcony with a parapet on alternate storeys, on the front.
    if (s % 2 === 1 && sd > 10) {
      k.box('plain', PAL.white, 0, y + 0.3, sd / 2 + 1.4, sw * 0.7, 0.6, 2.8, true);
      k.box(trimMat, trim, 0, y + 1.1, sd / 2 + 2.7, sw * 0.7, 1, 0.25, false);
    }
    // Corner pilasters.
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      k.box('plain', PAL.white, a * sw / 2, y + h / 2, b * sd / 2, 0.8, h, 0.8, false);
    }
    y += h + 0.5;
    if (s < storeys - 1 && rnd() < 0.45) { sw *= 0.86; sd *= 0.86; }
  }
  const top = y;
  // Roof form.
  const form = lot.form ?? Math.floor(rnd() * 4);
  let peak = top;
  if (form === 0) {
    // Great onion dome with corner kiosks.
    const dw = Math.min(sw, sd) * 0.72;
    k.box('plain', PAL.white, 0, top + 1, 0, dw * 1.05, 2, dw * 1.05, true);
    k.shape(geo.dome(16), 'gold', PAL.gold, 0, top + 2, 0, dw, dw * 0.95);
    k.shape(geo.kalasha(), 'gold', PAL.gold, 0, top + 2 + dw * 0.9, 0, dw * 0.12, dw * 0.3);
    k.solid(0, top + 2 + dw * 0.35, 0, dw * 0.7, dw * 0.7, dw * 0.7);
    peak = top + 2 + dw * 1.2;
    k.anchor(0, peak, 0, 'finial');
    if (sw > 14) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) chhatri(k, a * (sw / 2 - 2), top, b * (sd / 2 - 2), 3.4);
  } else if (form === 1) {
    // Stepped vimana tower, tiled, with a gold crown.
    const vw = Math.min(sw, sd) * 0.8;
    const vh = vw * 1.3;
    k.shape(geo.vimana(5), 'tile', rnd() < 0.5 ? PAL.vermilion : PAL.coral, 0, top, 0, vw, vh);
    k.solid(0, top + vh * 0.35, 0, vw * 0.8, vh * 0.7, vw * 0.8);
    k.shape(geo.dome(12), 'gold', PAL.gold, 0, top + vh * 0.98, 0, vw * 0.32, vw * 0.3);
    k.shape(geo.kalasha(), 'gold', PAL.gold, 0, top + vh * 0.98 + vw * 0.28, 0, vw * 0.08, vw * 0.2);
    peak = top + vh + vw * 0.5;
    k.anchor(0, peak, 0, 'finial');
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.anchor(a * vw * 0.45, top + vh * 0.2, b * vw * 0.45, 'corner');
  } else if (form === 2) {
    // Barrel-vaulted śālā roof with a ridge of finials.
    const bh = Math.min(sw, sd) * 0.45;
    k.shape(geo.barrel(), 'gold', PAL.redGold, 0, top, 0, sw * 0.9, bh * 2, sd * 0.7);
    k.solid(0, top + bh * 0.45, 0, sw * 0.9, bh * 0.9, sd * 0.6);
    finials(k, -sw * 0.38, sw * 0.38, top + bh, 0, Math.max(3, Math.round(sw / 5)), 1.2);
    peak = top + bh + 2;
    k.anchor(-sw * 0.38, peak, 0, 'finial');
    k.anchor(sw * 0.38, peak, 0, 'finial');
  } else {
    // Roof terrace with a parapet and kiosks; a garden on top.
    k.box(trimMat, trim, 0, top + 0.6, sd / 2, sw, 1.2, 0.4, false);
    k.box(trimMat, trim, 0, top + 0.6, -sd / 2, sw, 1.2, 0.4, false);
    k.box(trimMat, trim, sw / 2, top + 0.6, 0, 0.4, 1.2, sd, false);
    k.box(trimMat, trim, -sw / 2, top + 0.6, 0, 0.4, 1.2, sd, false);
    chhatri(k, -sw / 2 + 3, top, -sd / 2 + 3, 4.2);
    chhatri(k, sw / 2 - 3, top, sd / 2 - 3, 4.2);
    peak = top + 8;
  }
  // Flagpole with pennant.
  if (rnd() < 0.5) {
    k.cyl('plain', PAL.wood, sw / 2 - 1, peak, -sd / 2 + 1, 0.12, 8, 5, false);
    k.box('cloth', PAL.cloth[Math.floor(rnd() * PAL.cloth.length)], sw / 2 + 0.8, peak + 3.2, -sd / 2 + 1, 3.6, 1.8, 0.05, false);
    k.anchor(sw / 2 - 1, peak + 4, -sd / 2 + 1, 'pole');
  }
  // Roof corner anchors for swinging across streets.
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.anchor(a * sw / 2, top, b * sd / 2, 'eave');
  // Lamps by the door.
  k.lamp(-w * 0.25, 3.2, d / 2 + 1.6, 0.35);
  k.lamp(w * 0.25, 3.2, d / 2 + 1.6, 0.35);
  const roof = k.roof(0, top, 0, sw, sd, lot.name || 'mansion');
  roof.peak = k.world(0, peak, 0).y;
  roof.district = lot.district;
  k.pop();
  return roof;
}

/** A golden torana archway across a road, studded with gem lamps. */
export function torana(k, x, y, z, yaw, span) {
  k.site(x, z);
  k.push(x, y, z, yaw);
  const ph = 11;
  for (const s of [-1, 1]) {
    k.cyl('gold', PAL.gold, s * span / 2, ph / 2, 0, 0.6, ph, 10, true);
    k.box('stone', PAL.stone, s * span / 2, 0.5, 0, 2, 1, 2, false);
  }
  k.box('gold', PAL.gold, 0, ph + 0.5, 0, span + 3, 1, 1.2, true);
  k.box('gold', PAL.redGold, 0, ph + 2.2, 0, span + 1, 0.6, 0.8, false);
  k.put(geo.arch(), 'gold', PAL.gold, 0, ph - 0.2, 0, span * 0.98, span * 0.5, 4);
  finials(k, -span / 2, span / 2, ph + 2.5, 0, 5, 1);
  k.anchor(0, ph + 3, 0, 'arch');
  k.anchor(-span / 2, ph + 1, 0, 'arch');
  k.anchor(span / 2, ph + 1, 0, 'arch');
  const gems = [PAL.ruby, PAL.emerald, PAL.sapphire];
  for (let i = 0; i < 7; i++) {
    const gx = -span / 2 + (span * (i + 0.5)) / 7;
    k.lamp(gx, ph + 0.5, 0.7, 0.32);
    k.put(geo.ico(0), 'gem', gems[i % 3], gx, ph + 0.5, -0.7, 0.6, 0.6, 0.6);
  }
  // Hanging flower creepers.
  for (let i = 0; i < 6; i++) {
    const gx = -span / 2 + 1 + ((span - 2) * i) / 5;
    k.box('leaf', new THREE.Color('#3f7a2a'), gx, ph - 1.4, 0, 0.4, 2.6, 0.4, false);
    k.put(geo.ico(0), 'gem', PAL.coral, gx, ph - 2.8, 0, 0.6, 0.6, 0.6);
  }
  k.pop();
}

/** A gate tower (gopura) straddling the wall at angle `a`. */
export function gopura(k, x, y, z, yaw, scale = 1, name = 'gate') {
  k.site(x, z);
  k.push(x, y, z, yaw, 1);
  const W = 30 * scale, D = 18 * scale, H = 50 * scale;
  const gap = 9 * scale;
  // Two piers and a lintel leave a passage.
  for (const s of [-1, 1]) k.box('stone', PAL.stone, s * (W + gap) / 4, 8 * scale, 0, (W - gap) / 2, 16 * scale, D);
  k.box('stone', PAL.stone, 0, 15 * scale, 0, gap + 0.2, 2 * scale, D);
  // Tapering tiers.
  const tiers = 7;
  let y0 = 16 * scale;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const tw = W * (1 - t * 0.55), td = D * (1 - t * 0.4);
    const th = (H - 16 * scale) / tiers;
    const c = i % 2 ? PAL.gold : PAL.paleGold;
    k.box('gold', c, 0, y0 + th / 2, 0, tw, th * 0.85, td, true);
    k.box('plain', PAL.vermilion, 0, y0 + th * 0.92, 0, tw + 0.8, th * 0.16, td + 0.8, false);
    // Niches of sculpted figures, as gem lights.
    for (let n = -2; n <= 2; n++) k.lamp(n * tw * 0.18, y0 + th * 0.45, td / 2 + 0.2, 0.25);
    y0 += th;
  }
  const bw = W * 0.45;
  k.shape(geo.barrel(), 'gold', PAL.gold, 0, y0, 0, bw, D * 0.35, D * 0.5);
  finials(k, -bw * 0.4, bw * 0.4, y0 + D * 0.17, 0, 5, 2.2 * scale);
  k.anchor(0, y0 + 4 * scale, 0, 'gopura');
  k.anchor(-bw * 0.4, y0 + 3 * scale, 0, 'gopura');
  k.anchor(bw * 0.4, y0 + 3 * scale, 0, 'gopura');
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.anchor(a * W / 2, 16 * scale, b * D / 2, 'corner');
  const roof = k.roof(0, y0, 0, bw, D * 0.4, name);
  k.pop();
  return roof;
}

/** The golden wall: a ring of segments, towers and belled pennants. */
export function goldenWall(k, cx, cz, R, y, gates) {
  const segs = 64;
  const H = 16, T = 5;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    // Leave a gap at each gate.
    const nearGate = gates.some((g) => Math.abs(Math.atan2(Math.sin(am - g.a), Math.cos(am - g.a))) < 0.06);
    const x = cx + Math.cos(am) * R, z = cz + Math.sin(am) * R;
    const len = 2 * R * Math.sin((a1 - a0) / 2) + 0.6;
    k.site(x, z);
    k.push(x, y, z, -am + Math.PI / 2);
    if (!nearGate) {
      k.box('gold', PAL.gold, 0, H / 2, 0, len, H, T, true, 'wall');
      // Crenellations.
      for (let c = 0; c < 5; c++) k.box('gold', PAL.paleGold, -len / 2 + (len * (c + 0.5)) / 5, H + 0.8, T / 2 - 0.5, len / 7, 1.6, 1, false);
      k.box('stone', PAL.stone, 0, H + 0.1, 0, len, 0.2, T, false);
    }
    // A tower every four segments.
    if (i % 4 === 0 && !nearGate) {
      k.cyl('gold', PAL.gold, 0, (H + 8) / 2, 0, 4.4, H + 8, 12, true);
      chhatri(k, 0, H + 8, 0, 6);
      // Pennant with tiny golden bells.
      k.cyl('plain', PAL.wood, 2.4, H + 14, 0, 0.12, 12, 5, false);
      k.box('cloth', PAL.cloth[i % PAL.cloth.length], 2.4 + 2.2, H + 18, 0, 4.4, 2.4, 0.05, false);
      for (let b = 0; b < 4; b++) k.put(geo.sphere(6, 4), 'gold', PAL.gold, 2.4 + 0.8 + b * 1.1, H + 16.6, 0, 0.35, 0.35, 0.35);
      k.anchor(2.4, H + 20, 0, 'pole');
      k.lamp(0, H + 2, -4.6, 0.4);
    }
    k.pop();
  }
}

/** The palace of Rāvaṇa on Trikūṭa's summit, "like a great white cloud". */
export function palace(k, cx, y, cz) {
  const roofs = [];
  // Gold brick walls with latticed gates around the palace court.
  const R = 118;
  for (let i = 0; i < 40; i++) {
    const am = ((i + 0.5) / 40) * Math.PI * 2;
    const gate = i % 10 === 5;
    const x = cx + Math.cos(am) * R, z = cz + Math.sin(am) * R;
    k.site(x, z);
    k.push(x, y, z, -am + Math.PI / 2);
    if (!gate) k.box('gold', PAL.redGold, 0, 5, 0, 19, 10, 3, true, 'wall');
    else {
      for (const s of [-1, 1]) k.box('gold', PAL.redGold, s * 7, 6, 0, 5, 12, 4);
      k.box('gold', PAL.gold, 0, 11, 0, 9, 2, 4);
      k.anchor(0, 12.5, 0, 'arch');
    }
    k.pop();
  }
  // The great white palace: stacked terraces rising like a cloud.
  k.site(cx, cz);
  k.push(cx, y, cz, 0);
  const tiers = [
    [92, 14, PAL.white], [74, 12, PAL.moon], [58, 12, PAL.white], [44, 11, PAL.moon], [32, 10, PAL.white], [22, 9, PAL.moon],
  ];
  let ty = 0;
  for (const [w, h, c] of tiers) {
    k.box('plaster', c, 0, ty + h / 2, 0, w, h, w, true, 'palace');
    k.box('gold', PAL.gold, 0, ty + h + 0.4, 0, w + 2, 0.8, w + 2, false);
    // Kiosks at the corners of each terrace.
    if (w > 30) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) chhatri(k, a * (w / 2 - 4), ty + h + 0.8, b * (w / 2 - 4), w > 60 ? 7 : 5);
    // Small domes along each edge.
    if (w > 50) for (let s = -1; s <= 1; s += 2) for (let j = -1; j <= 1; j++) {
      k.shape(geo.dome(12), 'gold', PAL.gold, j * w * 0.25, ty + h + 0.8, s * (w / 2 - 3), 5, 5);
      k.shape(geo.dome(12), 'gold', PAL.gold, s * (w / 2 - 3), ty + h + 0.8, j * w * 0.25, 5, 5);
    }
    ty += h + 0.8;
  }
  // The crowning dome.
  k.shape(geo.dome(20), 'gold', PAL.gold, 0, ty, 0, 20, 22);
  k.shape(geo.kalasha(), 'gold', PAL.gold, 0, ty + 21, 0, 3, 7);
  k.solid(0, ty + 8, 0, 14, 16, 14);
  k.anchor(0, ty + 28, 0, 'crown');
  // Grand stairs on the north face.
  for (let s = 0; s < 7; s++) k.box('stone', PAL.white, 0, s + 0.5, -46 - s * 1.6 + 11, 24, 1, 1.6 * (7 - s), true);
  k.pop();
  // Seven-storied mansions in the courtyard.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    const r = 82;
    roofs.push(mansion(k, { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, y, yaw: -a - Math.PI / 2, w: 18, d: 16, storeys: 6 + (i % 2), rnd: seeded(i + 90), form: i % 2 ? 0 : 1, name: 'mansion in the palace court', district: 'palace' }));
  }
  return roofs;
}

/** The Pushpaka: a flying mansion that "shone like the midday sun". */
export function pushpaka(k, x, y, z) {
  k.site(x, z);
  k.push(x, y, z, 0.3);
  // Hull: a lotus-shaped stepped platform.
  k.put(geo.cyl(16, 1.3), 'gold', PAL.gold, 0, -2, 0, 34, 4, 34);
  k.put(geo.cyl(16, 0.6), 'gold', PAL.redGold, 0, -6, 0, 26, 4, 26);
  k.put(geo.cone(16), 'gold', PAL.gold, 0, -11, 0, 14, 6, 14);
  k.solid(0, -2, 0, 30, 4, 30);
  // Petals.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    k.put(geo.sphere(8, 6), 'gold', PAL.paleGold, Math.cos(a) * 17.5, -1.5, Math.sin(a) * 17.5, 5, 1.6, 2.4, 0, -a, 0);
  }
  // Crystal pleasure houses, golden stairs, and a central tower.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    chhatri(k, Math.cos(a) * 11, 0, Math.sin(a) * 11, 5, i % 2 === 0);
  }
  k.box('plaster', PAL.white, 0, 4, 0, 10, 8, 10, true);
  k.shape(geo.vimana(4), 'gold', PAL.gold, 0, 8, 0, 9, 9);
  k.shape(geo.dome(14), 'gold', PAL.gold, 0, 16.5, 0, 4, 4);
  k.anchor(0, 21, 0, 'pushpaka');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.lamp(Math.cos(a) * 16, 0.4, Math.sin(a) * 16, 0.45);
    k.anchor(Math.cos(a) * 16, 0, Math.sin(a) * 16, 'pushpaka');
  }
  // The swan at the prow.
  k.put(geo.sphere(10, 8), 'plain', PAL.white, 0, 1, -17, 3, 2.2, 4.5);
  k.put(geo.cyl(8), 'plain', PAL.white, 0, 3.4, -18.8, 0.7, 4, 0.7, 0.3, 0, 0);
  k.put(geo.sphere(8, 6), 'plain', PAL.white, 0, 5.4, -19.4, 1.2, 1, 1.6);
  k.put(geo.cone(6), 'gold', PAL.gold, 0, 5.3, -20.4, 0.4, 1.2, 0.4, -Math.PI / 2, 0, 0);
  // Its deck is a perch the mid-air dash can reach.
  const deck = k.roof(0, 0.1, 0, 28, 28, 'pushpaka');
  deck.district = 'palace';
  k.pop();
  return deck;
}

/** The temple of a thousand marble pillars in the Aśoka grove. */
export function groveTemple(k, x, y, z, yaw) {
  k.site(x, z);
  k.push(x, y, z, yaw);
  const W = 34, D = 26;
  k.box('stone', PAL.moon, 0, 1.5, 0, W, 3, D);
  // Coral steps.
  for (let s = 0; s < 4; s++) k.box('plain', PAL.coral, 0, s * 0.75 + 0.375, D / 2 + 3 - s * 0.8, 12, 0.75, 2.4 + s * 0.2, true);
  const nx = 10, nz = 8;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    k.cyl('plain', PAL.moon, -W / 2 + 2 + (i * (W - 4)) / (nx - 1), 3 + 4, -D / 2 + 2 + (j * (D - 4)) / (nz - 1), 0.45, 8, 8, i === 0 || j === 0 || i === nx - 1 || j === nz - 1);
  }
  k.box('gold', PAL.gold, 0, 11.5, 0, W + 1, 1, D + 1, true);
  k.box('plain', PAL.white, 0, 13, 0, W - 6, 2, D - 6, true);
  k.shape(geo.vimana(4), 'gold', PAL.gold, 0, 14, 0, 14, 14);
  k.shape(geo.kalasha(), 'gold', PAL.gold, 0, 28, 0, 2, 4);
  k.anchor(0, 31, 0, 'finial');
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { chhatri(k, a * (W / 2 - 2.5), 12, b * (D / 2 - 2.5), 3.6); }
  k.pop();
}

/** The guardian deity's temple on its hill: a tall stepped tower. */
export function guardianTemple(k, x, y, z) {
  k.site(x, z);
  k.push(x, y, z, 0.2);
  k.box('stone', PAL.darkStone, 0, 2, 0, 36, 4, 36);
  k.box('stone', PAL.stone, 0, 9, 0, 26, 10, 26, true);
  k.shape(geo.vimana(8), 'stone', PAL.darkStone, 0, 14, 0, 24, 46);
  k.solid(0, 30, 0, 18, 32, 18);
  k.shape(geo.dome(14), 'gold', PAL.gold, 0, 59, 0, 8, 7);
  k.shape(geo.kalasha(), 'gold', PAL.gold, 0, 65, 0, 2, 5);
  k.anchor(0, 70, 0, 'finial');
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.anchor(a * 9, 30, b * 9, 'corner');
    k.lamp(a * 13.5, 6, b * 13.5, 0.6);
  }
  k.pop();
}

export function seeded(n) {
  let s = (n * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
