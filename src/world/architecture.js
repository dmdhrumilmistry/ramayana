// The architecture of Laṅkā, after the book: mansions "some golden and others
// as white as the moon", golden archways hung with creepers and gems, a
// golden wall with belled pennants, gate towers, Rāvaṇa's palace "like a great
// white cloud", and the floating Pushpaka. Every piece is modelled in Blender
// and set out here through Kit; each solid registers a shape that fits it.

import * as THREE from 'three';

const C = (h) => new THREE.Color(h);
export const PAL = {
  white: C('#fbf6ea'), moon: C('#e9edf6'), cream: C('#f3e2bd'), saffron: C('#f0a458'), coral: C('#ee9a84'), rose: C('#f2c4b0'),
  sky: C('#a9c6dc'), mint: C('#b4d2bc'), stone: C('#c2ae92'), darkStone: C('#85735f'), sand: C('#d9c4a0'),
  tileRed: C('#b4452c'), tileBlue: C('#3c6a92'), tileGreen: C('#3f7a62'), tileGold: C('#d99a3a'), none: C('#ffffff'),
  ruby: C('#ff1c48'), emerald: C('#12d888'), sapphire: C('#2a6cff'),
  cloth: [C('#c8281f'), C('#f0a818'), C('#efe4cc'), C('#2a4eb0'), C('#a01c68')],
};

const WALLS = [PAL.white, PAL.moon, PAL.cream, PAL.white, PAL.coral, PAL.saffron, PAL.rose, PAL.sky, PAL.mint];
const ROOFS = [PAL.tileRed, PAL.tileRed, PAL.tileBlue, PAL.tileGreen];
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

/** A small domed kiosk (chhatri) on four pillars, crowned with a finial. */
export function chhatri(k, x, y, z, s, goldTop = true) {
  k.part('chhatri_legs', x, y, z, s, s, s, { detail: true });
  k.part(goldTop ? 'chhatri_top' : 'chhatri_top_white', x, y, z, s, s, s);
  k.anchor(x, y + s * 1.86, z, 'finial');
  // Floor, four pillars and a domed canopy: he can stand inside it.
  k.solid(x, y + s * 0.035, z, s, s * 0.07, s);
  for (const [a, b] of CORNERS) k.solidCyl(x + a * s * 0.4, y, z + b * s * 0.4, s * 0.045, s * 0.67);
  k.solid(x, y + s * 0.77, z, s * 1.02, s * 0.2, s * 1.02);
  k.solidDome(x, y + s * 0.87, z, s * 0.84, s * 0.66);
}

/** A row of finials along a ridge from x0 to x1 at height y. */
function finials(k, x0, x1, y, z, n, s) {
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
    k.part('finial', x, y, z, s, s * 1.8, s);
  }
}

/** A great dome on a drum. Returns the height of its tip. */
function greatDome(k, x, y, z, w, h, { white = false, drum = 2 } = {}) {
  if (drum) {
    k.box('triple', PAL.none, x, y + drum / 2, z, w * 1.05, drum, w * 1.05, { topTile: 'marble', bay: 4.6 });
    k.band('lotus', PAL.none, x, y + drum - 0.7, z, w * 1.05, w * 1.05, 0.7, 0.3);
  }
  k.part(white ? 'dome_white' : 'dome', x, y + drum, z, w, h, w);
  if (!white) k.part('dome_d', x, y + drum, z, w, h, w, { detail: true });
  k.part('crownpot', x, y + drum + h * 0.95, z, w * 0.15, h * 0.32, w * 0.15);
  k.solidDome(x, y + drum, z, w, h);
  return y + drum + h * 1.27;
}

/** A stepped temple tower. Returns the height of its tip. */
function vimana(k, x, y, z, w, h, tiers, tint) {
  k.part(`vimana${tiers}`, x, y, z, w, h, w, { tint });
  k.part(`vimana${tiers}_d`, x, y, z, w, h, w, { tint, detail: true });
  for (let i = 0; i < tiers; i++) {
    const b = (1 - (i / tiers) * 0.72) * 0.86 * w;
    k.solid(x, y + ((i + 0.46) / tiers) * h, z, b, (h / tiers) * 0.92, b);
  }
  const cw = w * 0.34;
  k.part('dome', x, y + h * 0.98, z, cw, cw * 0.95, cw);
  k.part('crownpot', x, y + h * 0.98 + cw * 0.9, z, cw * 0.28, cw * 0.62, cw * 0.28);
  k.solidDome(x, y + h * 0.98, z, cw, cw * 0.95);
  return y + h * 0.98 + cw * 1.5;
}

/** A wagon-vaulted roof. */
function vaultRoof(k, x, y, z, w, h, d) {
  k.part('barrel', x, y, z, w, h * 2, d);
  // Three stacked blocks follow the vault's curve.
  for (const [t0, t1] of [[0, 0.45], [0.45, 0.78], [0.78, 0.97]]) {
    const half = Math.sqrt(Math.max(0, 1 - ((t0 + t1) / 2) ** 2.4));
    k.solid(x, y + h * (t0 + t1) / 2, z, w, h * (t1 - t0), d * half);
  }
}

/** A parapet round the edge of a flat roof. */
function parapet(k, w, d, y, h = 1.1, gate = false) {
  const t = 0.3;
  for (const [x, z, a, b] of [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d - t * 2], [-w / 2 + t / 2, 0, t, d - t * 2]]) {
    if (gate && z > 0) continue;
    k.box('parapet', PAL.none, x, y + h / 2, z, a, h, b, { topTile: 'marble', bay: 4.6 });
  }
}

/** Steps up to a platform's front, solid enough to walk. */
function stairs(k, x, z, w, h, n, run = 0.55) {
  for (let i = 0; i < n; i++) {
    const hh = h * (1 - i / n);
    k.box('steps', PAL.none, x, hh / 2, z + run * (i + 0.5), w, hh, run, { topTile: 'stone', bay: 4.6 });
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
  const wall = lot.gold ? PAL.none : WALLS[Math.floor(rnd() * WALLS.length)];
  const roofC = ROOFS[Math.floor(rnd() * ROOFS.length)];
  // Plinth and steps.
  k.box('plinth', PAL.none, 0, 1, 0, w + 3, 2, d + 3, { topTile: 'pave', bay: 4.6 });
  k.solid(0, -1, 0, w + 3, 2, d + 3); // its footing, where the ground dips
  k.sheet(-(w + 3) / 2, -2, (d + 3) / 2, w + 3, 0, 0, 0, 2, 0, Math.round((w + 3) / 4.6), 1, 'ashlar', PAL.stone, 0.7, 0.9);
  k.sheet((w + 3) / 2, -2, -(d + 3) / 2, -(w + 3), 0, 0, 0, 2, 0, Math.round((w + 3) / 4.6), 1, 'ashlar', PAL.stone, 0.7, 0.9);
  k.sheet((w + 3) / 2, -2, (d + 3) / 2, 0, 0, -(d + 3), 0, 2, 0, Math.round((d + 3) / 4.6), 1, 'ashlar', PAL.stone, 0.7, 0.9);
  k.sheet(-(w + 3) / 2, -2, -(d + 3) / 2, 0, 0, d + 3, 0, 2, 0, Math.round((d + 3) / 4.6), 1, 'ashlar', PAL.stone, 0.7, 0.9);
  stairs(k, 0, (d + 3) / 2, w * 0.36, 2, 5);
  let y = 2;
  let sw = w, sd = d;
  const h = 4.6;
  const style = Math.floor(rnd() * 3);
  for (let s = 0; s < storeys; s++) {
    const mid = (n) => Math.floor(n / 2);
    k.walls(0, y, 0, sw, h, sd, (side, i, n) => {
      if (lot.gold) return s === 0 && side === 0 && i === mid(n) ? 'door' : (i + s) % 2 ? 'fort' : 'panel';
      if (s === 0) return side === 0 && i === mid(n) ? 'door' : (i + side) % 2 ? 'niche' : 'window';
      if (style === 0) return (i + s) % 2 ? 'triple' : 'window';
      if (style === 1) return s % 2 ? 'triple' : i === mid(n) ? 'jali' : 'window';
      return s % 3 === 2 ? 'jali' : (i + side) % 3 === 0 ? 'niche' : 'window';
    }, wall, { ao0: 0.72 });
    k.solid(0, y + h / 2, 0, sw, h, sd, 'wall');
    // A bracketed cornice; under every other storey a sloping tiled eave.
    let shrunk = false;
    const nextW = sw * 0.86, nextD = sd * 0.86;
    if (s < storeys - 1 && rnd() < 0.45) shrunk = true;
    k.band(lot.gold ? 'gems' : 'cornice', PAL.none, 0, y + h - 0.35, 0, sw, sd, 0.85, 0.5, { topTile: shrunk || s === storeys - 1 ? null : 'marble' });
    k.solid(0, y + h + 0.08, 0, sw + 1, 0.84, sd + 1);
    if (shrunk) {
      // The storey steps back behind a terrace with a rail.
      k.floor(0, y + h + 0.5, 0, sw + 1, sd + 1, 'pave', PAL.none);
      k.push(0, 0, 0);
      parapet(k, sw + 0.6, sd + 0.6, y + h + 0.5, 0.95);
      k.pop();
    } else if (s < storeys - 1 && s % 2 === 0) k.eave(roofC, 0, y + h + 1.15, 0, sw, sd, 1.25, 0.72);
    // Hanging windows and balconies on the front and back.
    if (s > 0 && sw > 9) {
      const side = s % 2 ? 0 : Math.PI;
      if (rnd() < 0.55) {
        const n = sw > 20 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const px = n === 1 ? 0 : (i ? 1 : -1) * sw * 0.25;
          k.push(0, y, 0, side);
          k.part('jharokha', px, 0.35, sd / 2, 1, 0.84, 1, { tint: wall, detail: true });
          k.solid(px, 0.35 + 1.5, sd / 2 + 0.6, 3.1, 2.7, 1.2);
          k.solid(px, 0.35 + 2.85, sd / 2 + 0.5, 3.2, 0.6, 1.0);
          k.pop();
        }
      } else if (sd > 10) {
        const bw = sw * 0.62;
        k.push(0, y, 0, side);
        k.part('balcony', 0, 0.1, sd / 2, bw, 1, 1);
        for (let i = 0; i < 4; i++) k.part('corbel', (i / 3 - 0.5) * bw * 0.86, 0.12, sd / 2, 1, 1, 1, { detail: true });
        k.solid(0, 0.24, sd / 2 + 1.3, bw, 0.28, 2.6);
        k.solid(0, 0.9, sd / 2 + 2.6, bw, 1.05, 0.18);
        k.pop();
      }
    }
    y += h + 0.5;
    if (shrunk) { sw = nextW; sd = nextD; }
  }
  const top = y;
  k.floor(0, top, 0, sw + 1, sd + 1, 'pave', PAL.none);
  // Roof form.
  const form = lot.form ?? Math.floor(rnd() * 4);
  let peak = top;
  if (form === 0) {
    // Great onion dome with corner kiosks.
    const dw = Math.min(sw, sd) * 0.72;
    peak = greatDome(k, 0, top, 0, dw, dw * 0.95);
    k.anchor(0, peak, 0, 'finial');
    if (sw > 14) for (const [a, b] of CORNERS) chhatri(k, a * (sw / 2 - 2), top, b * (sd / 2 - 2), 3.4);
  } else if (form === 1) {
    // Stepped vimana tower with a gold crown.
    const vw = Math.min(sw, sd) * 0.86;
    const vh = vw * 1.3;
    peak = vimana(k, 0, top, 0, vw, vh, 5, lot.gold ? PAL.cream : wall);
    k.anchor(0, peak, 0, 'finial');
    for (const [a, b] of CORNERS) k.anchor(a * vw * 0.45, top + vh * 0.2, b * vw * 0.45, 'corner');
  } else if (form === 2) {
    // Wagon-vaulted śālā roof with a ridge of finials.
    const bh = Math.min(sw, sd) * 0.42;
    k.box('vine', PAL.none, 0, top + 0.5, 0, sw * 0.94, 1, sd * 0.74, { topTile: 'marble', bay: 4.6 });
    vaultRoof(k, 0, top + 1, 0, sw * 0.9, bh, sd * 0.7);
    finials(k, -sw * 0.38, sw * 0.38, top + 1 + bh * 0.98, 0, Math.max(3, Math.round(sw / 5)), 1.2);
    peak = top + bh + 3;
    k.anchor(-sw * 0.38, peak, 0, 'finial');
    k.anchor(sw * 0.38, peak, 0, 'finial');
  } else {
    // Roof terrace with a parapet and kiosks.
    parapet(k, sw, sd, top);
    chhatri(k, -sw / 2 + 3, top, -sd / 2 + 3, 4.2);
    chhatri(k, sw / 2 - 3, top, sd / 2 - 3, 4.2);
    if (sw > 15) greatDome(k, 0, top, 0, Math.min(sw, sd) * 0.32, Math.min(sw, sd) * 0.32, { white: true, drum: 1.2 });
    peak = top + 8;
  }
  // Flagpole with pennant.
  if (rnd() < 0.5) flag(k, sw / 2 - 1, top, -sd / 2 + 1, peak - top + 8, PAL.cloth[Math.floor(rnd() * PAL.cloth.length)], 3.6);
  // Roof corner anchors for swinging across streets.
  for (const [a, b] of CORNERS) k.anchor(a * sw / 2, top, b * sd / 2, 'eave');
  // Lamps by the door.
  for (const s of [-1, 1]) {
    k.part('lamppost', s * w * 0.25, 2, d / 2 + 0.9, 0.62, 0.62, 0.62, { detail: true });
    k.lamp(s * w * 0.25, 4.05, d / 2 + 0.9, 0.24);
  }
  const roof = k.roof(0, top, 0, sw, sd, lot.name || 'mansion');
  roof.peak = k.world(0, peak, 0).y;
  roof.district = lot.district;
  k.pop();
  return roof;
}

/** A mast with a pennant; the tail can catch near its top. */
function flag(k, x, y, z, h, color, size) {
  k.part('post', x, y, z, 2.6, h, 2.6);
  k.part('finial', x, y + h, z, 0.42, 0.8, 0.42, { detail: true });
  k.part('pennant', x + 0.1, y + h - size * 0.42, z, size, size * 0.6, size, { tint: color, cloth: true });
  k.solidCyl(x, y, z, 0.16, h);
  k.anchor(x, y + h * 0.94, z, 'pole');
}

/** A golden torana archway across a road, studded with gem lamps. */
export function torana(k, x, y, z, yaw, span) {
  k.site(x, z);
  k.push(x, y, z, yaw);
  const ph = 11;
  for (const s of [-1, 1]) {
    k.box('plinth', PAL.none, (s * span) / 2, 0.2, 0, 2.4, 1.6, 2.4, { topTile: 'marble' });
    k.part('post', (s * span) / 2, 1, 0, 13, ph - 1, 13);
    k.solidCyl((s * span) / 2, 0, 0, 0.75, ph);
  }
  k.box('gems', PAL.none, 0, ph + 0.5, 0, span + 3, 1, 1.2, { topTile: 'gold', bay: 4.6, under: true });
  k.box('lotus', PAL.none, 0, ph + 2.3, 0, span + 1, 0.8, 0.8, { topTile: 'gold', bay: 3.4, under: true });
  for (const s of [-0.36, -0.12, 0.12, 0.36]) k.part('gem', s * span, ph + 1.45, 0.05, 0.7, 0.7, 0.7, { tint: PAL.ruby });
  k.part('arch', 0, ph - span * 0.27, 0, span * 0.93, span * 0.5, 9);
  finials(k, -span / 2, span / 2, ph + 2.7, 0, 5, 1);
  k.anchor(0, ph + 3, 0, 'arch');
  k.anchor(-span / 2, ph + 1, 0, 'arch');
  k.anchor(span / 2, ph + 1, 0, 'arch');
  for (let i = 0; i < 7; i++) k.lamp(-span / 2 + (span * (i + 0.5)) / 7, ph + 1.45, 0.0, 0.2);
  for (let i = 0; i < 6; i++) k.part('garland', -span / 2 + 1 + ((span - 2) * i) / 5, ph, 0.3, 2.2, 1.6 + 0.9 * Math.abs(i - 2.5) / 2.5, 2.2, { detail: true });
  k.pop();
}

/** A gate tower (gopura) straddling the wall. */
export function gopura(k, x, y, z, yaw, scale = 1, name = 'gate') {
  k.site(x, z);
  k.push(x, y, z, yaw, 1);
  const W = 30 * scale, D = 18 * scale, H = 50 * scale;
  const gap = 9 * scale;
  // Two piers and a lintel leave a passage.
  for (const s of [-1, 1]) {
    const px = (s * (W + gap)) / 4, pw = (W - gap) / 2;
    k.box('plinth', PAL.none, px, 0.8, 0, pw + 0.8, 2.4, D + 0.8, { topTile: 'marble', bay: 4.6, solid: false });
    // Its footing goes down past the moat's bank and water.
    k.box('ashlar', PAL.stone, px, -3.2, 0, pw + 0.9, 5.8, D + 0.9, { solid: false });
    k.walls(px, 2, 0, pw, 13.2 * scale, D, (side, i, n, j) => (side % 2 ? (j % 2 ? 'jali' : 'niche') : j % 2 ? 'triple' : 'niche'), PAL.sand, { rows: 3 });
    k.band('cornice', PAL.none, px, 15 * scale, 0, pw, D, 1.2, 0.6);
    k.solid(px, 8 * scale, 0, pw, 16 * scale, D);
    k.lamp(px, 7.2, D / 2 + 1.4, 0.3);
    k.part('lamppost', px, 0, D / 2 + 1.4, 2.0, 2.05, 2.0, { detail: true });
  }
  k.box('lotus', PAL.none, 0, 15 * scale, 0, gap + 0.2, 2 * scale, D, { topTile: 'marble', bay: 4.6, under: true });
  for (const s of [-1, 1]) {
    k.push(0, 0, 0, s > 0 ? 0 : Math.PI);
    k.part('arch', 0, 9.6 * scale, D / 2 + 0.1, gap * 1.02, gap * 0.62, 5);
    k.pop();
  }
  // Tapering tiers, each a storey of niches with shrines on its ledge.
  const tiers = 7;
  let y0 = 16 * scale;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const tw = W * (1 - t * 0.55), td = D * (1 - t * 0.4);
    const th = (H - 16 * scale) / tiers;
    k.walls(0, y0, 0, tw, th, td, (side, b, n) => (Math.abs(b - (n - 1) / 2) < 1 ? 'jali' : (b + i) % 2 ? 'niche' : 'triple'), i % 2 ? PAL.cream : PAL.white);
    k.box('niche', PAL.cream, 0, y0 + th * 0.45, 0, tw * 0.24, th * 0.9, td + 1.3, { topTile: 'marble' });
    k.solid(0, y0 + th / 2, 0, tw, th, td);
    k.band('gems', PAL.none, 0, y0 + th * 0.84, 0, tw, td, th * 0.16, 0.5, { topTile: null });
    k.floor(0, y0 + th, 0, tw + 1, td + 1, 'gold', PAL.none, 6);
    const nw = W * (1 - ((i + 1) / tiers) * 0.55);
    for (const [a, b] of CORNERS) k.part('chhatri_top', a * (nw / 2 + (tw - nw) * 0.2), y0 + th * 0.62, b * (td / 2 - 0.7), 1.9, 1.9, 1.9, { detail: true });
    for (let n = -2; n <= 2; n++) k.lamp(n * tw * 0.18, y0 + th * 0.92, td / 2 + 0.62, 0.17);
    y0 += th;
  }
  const bw = W * 0.45;
  vaultRoof(k, 0, y0, 0, bw, D * 0.26, D * 0.5);
  finials(k, -bw * 0.4, bw * 0.4, y0 + D * 0.255, 0, 5, 1.7 * scale);
  k.anchor(0, y0 + 4 * scale + 3, 0, 'gopura');
  k.anchor(-bw * 0.4, y0 + 3 * scale + 3, 0, 'gopura');
  k.anchor(bw * 0.4, y0 + 3 * scale + 3, 0, 'gopura');
  for (const [a, b] of CORNERS) k.anchor((a * W) / 2, 16 * scale, (b * D) / 2, 'corner');
  const roof = k.roof(0, y0, 0, bw, D * 0.4, name);
  k.pop();
  return roof;
}

/** The golden wall: a ring of segments, towers and belled pennants. */
export function goldenWall(k, cx, cz, R, y, gates) {
  const segs = 64;
  const H = 16, T = 5;
  const turn = (a, g) => Math.atan2(Math.sin(a - g.a), Math.cos(a - g.a));
  for (let i = 0; i < segs; i++) {
    const am = ((i + 0.5) / segs) * Math.PI * 2;
    let a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    // At a gate the wall runs on only to the gate tower's flank.
    const g = gates.find((q) => Math.abs(turn(am, q)) < 0.06), nearGate = !!g;
    // (The gate's angle is taken on the same turn as the segment's.)
    if (g) { const ga = am - turn(am, g); if (turn(am, g) > 0) a0 = ga + 14.6 / R; else a1 = ga - 14.6 / R; }
    const bays = Math.max(1, Math.round(((a1 - a0) * R) / 5.3));
    k.site(cx + Math.cos(am) * R, cz + Math.sin(am) * R);
    k.push(cx, y, cz, 0);
    k.arc(R, T, a0, a1, 0, H, { out: 'fort', inn: 'fort', top: 'pave' }, PAL.none, { bays, rows: 3, solid: 'wall' });
    k.arc(R, T + 0.5, a0, a1, -4, 4, { out: 'ashlar', inn: 'ashlar', top: 'marble' }, PAL.stone, { bays, ao0: 0.7, ao1: 0.9, solid: 'wall' });
    k.arcBand(R, T, a0, a1, H - 1.1, 1.1, 0.35, 'lotus', PAL.none, { bays, top: 'gold' });
    k.pop();
    const mid = (a0 + a1) / 2, len = 2 * (R + T / 2) * Math.sin((a1 - a0) / 2);
    k.push(cx + Math.cos(mid) * R, y, cz + Math.sin(mid) * R, -mid + Math.PI / 2);
    const n = Math.max(2, Math.round(len / 7));
    for (let c = 0; c < n; c++) k.part('merlon', -len / 2 + (len * (c + 0.5)) / n, H - 0.06, T / 2 - 0.35, len / n / 1.2, 1.9, 1.2);
    k.solid(0, H + 0.9, T / 2 - 0.35, len, 1.8, 0.6);
    k.pop();
    k.push(cx + Math.cos(am) * R, y, cz + Math.sin(am) * R, -am + Math.PI / 2);
    // A tower every four segments.
    if (i % 4 === 0 && !nearGate) {
      k.part('tower', 0, 0, 0, 1, 1, 1);
      k.part('tower', 0, -3, 0, 1.02, 0.18, 1.02);
      k.solidCyl(0, 0, 0, 4.7, H + 7.2);
      chhatri(k, 0, H + 7.2, 0, 6);
      flag(k, 4.3, H + 7.2, 0, 12, PAL.cloth[i % PAL.cloth.length], 4.4);
      k.lamp(0, H + 5.2, -5.1, 0.32);
    }
    k.pop();
  }
}

/** The palace of Rāvaṇa on Trikūṭa's summit, "like a great white cloud". */
export function palace(k, cx, y, cz) {
  const roofs = [];
  // Golden walls with latticed gates around the palace court.
  const R = 118;
  for (let i = 0; i < 40; i++) {
    const am = ((i + 0.5) / 40) * Math.PI * 2;
    const a0 = (i / 40) * Math.PI * 2, a1 = ((i + 1) / 40) * Math.PI * 2;
    const gate = i % 10 === 5;
    k.site(cx + Math.cos(am) * R, cz + Math.sin(am) * R);
    if (!gate) {
      k.push(cx, y, cz, 0);
      k.arc(R, 3.5, a0, a1, -4, 4.9, { out: 'ashlar', inn: 'ashlar', top: 'marble', end: 'ashlar' }, PAL.stone, { bays: 4, ao0: 0.7, ao1: 0.95, solid: 'wall' });
      k.arc(R, 3, a0, a1, 0.9, 9.1, { out: 'panel', inn: 'panel', top: 'marble', end: 'panel' }, PAL.none, { bays: 4, rows: 2, solid: 'wall' });
      k.arcBand(R, 3, a0, a1, 9.6, 1.1, 0.2, 'parapet', PAL.none, { bays: 4, top: 'gold', end: 'gold' });
      k.arc(R - 1.4, 0.2, a0, a1, 10, 0.7, { out: 'marble' }, PAL.none, { bays: 4 });
      k.arc(R + 1.4, 0.2, a0, a1, 10, 0.7, { inn: 'marble' }, PAL.none, { bays: 4 });
      k.pop();
      k.push(cx + Math.cos(am) * R, y, cz + Math.sin(am) * R, -am + Math.PI / 2);
      k.solid(0, 10.35, 0, 18.7, 0.7, 3.4);
      k.pop();
    } else {
      k.push(cx + Math.cos(am) * R, y, cz + Math.sin(am) * R, -am + Math.PI / 2);
      for (const s of [-1, 1]) {
        k.box('fort', PAL.none, s * 7, 4, 0, 5, 16, 4, { topTile: 'marble' });
        chhatri(k, s * 7, 12, 0, 3.6);
      }
      k.box('gems', PAL.none, 0, 11, 0, 9, 2, 3.9, { topTile: 'gold', under: true, bay: 4.5 });
      for (const s of [0, Math.PI]) { k.push(0, 0, 0, s); k.part('arch', 0, 5.7, 1.9, 9.4, 8.2, 4); k.pop(); }
      k.anchor(0, 12.5, 0, 'arch');
      k.pop();
    }
  }
  // The great white palace: stacked terraces rising like a cloud.
  k.site(cx, cz);
  k.push(cx, y, cz, 0);
  const tiers = [
    [92, 14, PAL.white], [74, 12, PAL.moon], [58, 12, PAL.white], [44, 11, PAL.moon], [32, 10, PAL.white], [22, 9, PAL.moon],
  ];
  let ty = 0;
  tiers.forEach(([w, h, c], t) => {
    const rows = Math.round(h / 4.6);
    k.walls(0, ty, 0, w, h, w, (side, i, n, j) => {
      const m = Math.abs(i - (n - 1) / 2);
      if (j === 0 && t === 0 && m < 1) return 'door';
      return j === rows - 1 ? 'triple' : (i + j) % 3 === 0 ? 'niche' : (i + j) % 3 === 1 ? 'window' : t % 2 ? 'triple' : 'window';
    }, c, { rows, ao0: 0.7 });
    k.solid(0, ty + h / 2, 0, w, h, w, 'palace');
    k.band('cornice', PAL.none, 0, ty + h - 0.7, 0, w, w, 1.5, 1.0, { topTile: null });
    k.floor(0, ty + h + 0.8, 0, w + 2, w + 2, 'pave', PAL.none, 7);
    k.solid(0, ty + h + 0.05, 0, w + 2, 1.5, w + 2);
    // A bay standing forward on each face, and hanging windows either side.
    for (let q = 0; q < 4; q++) {
      k.push(0, 0, 0, (q * Math.PI) / 2);
      if (t > 0) {
        const bw = w * 0.22;
        k.box('triple', c, 0, ty + h / 2, w / 2, bw, h, 2.4, { bay: bw / Math.max(1, Math.round(bw / 4.6)), topTile: 'marble' });
        k.band('gems', PAL.none, 0, ty + h - 0.6, w / 2, bw, 2.4, 0.9, 0.3);
      }
      const n = w > 50 ? 3 : w > 30 ? 2 : 1;
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const px = s * w * (0.18 + (0.27 * (i + 0.6)) / n);
        k.part('jharokha', px, ty + h - 6.6, w / 2, 1.1, 1.05, 1.1, { tint: c, detail: true });
        k.solid(px, ty + h - 4.8, w / 2 + 0.6, 3.5, 3.6, 1.3);
      }
      if (t < 5) parapetSide(k, w + 1.6, (w + 1.6) / 2, ty + h + 0.8);
      k.pop();
    }
    // Kiosks at the corners of each terrace, small domes along its edges.
    if (w > 30) for (const [a, b] of CORNERS) chhatri(k, a * (w / 2 - 4), ty + h + 0.8, b * (w / 2 - 4), w > 60 ? 7 : 5);
    if (w > 50) {
      for (let s = -1; s <= 1; s += 2) for (let j = -1; j <= 1; j++) {
        for (const [px, pz] of [[j * w * 0.25, s * (w / 2 - 3.4)], [s * (w / 2 - 3.4), j * w * 0.25]]) greatDome(k, px, ty + h + 0.8, pz, 5, 5, { drum: 0 });
      }
    }
    ty += h + 0.8;
  });
  // The crowning dome.
  greatDome(k, 0, ty - 1.2, 0, 20, 23, { drum: 2 });
  k.anchor(0, ty + 28, 0, 'crown');
  // Grand stairs up the north face to the first terrace, walkable.
  const flight = 28;
  for (let s = 0; s < flight; s++) {
    const hh = 14.8 * (1 - s / flight);
    k.box('steps', PAL.none, 0, hh / 2, -47 - 0.62 * (s + 0.5), 20, hh, 0.62, { topTile: 'marble', bay: 5 });
  }
  k.pop();
  // Seven-storied mansions in the courtyard.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    const r = 82;
    roofs.push(mansion(k, { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, y, yaw: -a - Math.PI / 2, w: 18, d: 16, storeys: 6 + (i % 2), rnd: seeded(i + 90), form: i % 2 ? 0 : 1, name: 'mansion in the palace court', district: 'palace' }));
  }
  return roofs;
}

function parapetSide(k, w, z, y) {
  // Open in the middle, where the stairs arrive.
  const gap = 22, side = (w - gap) / 2;
  // Each side stops short at one end, where the next one's begins.
  if (side < 3) { k.box('parapet', PAL.none, -0.15, y + 0.55, z - 0.15, w - 0.3, 1.1, 0.3, { topTile: 'marble', bay: 4.6 }); return; }
  for (const s of [-1, 1]) k.box('parapet', PAL.none, s * (gap / 2 + side / 2) - (s > 0 ? 0.15 : 0), y + 0.55, z - 0.15, side - (s > 0 ? 0.3 : 0), 1.1, 0.3, { topTile: 'marble', bay: 4.6 });
}

/** The Pushpaka: a flying mansion that "shone like the midday sun". */
export function pushpaka(k, x, y, z) {
  k.site(x, z);
  k.push(x, y, z, 0.3);
  // Its prow, and the swan that draws it, look north.
  k.push(0, 0, 0, Math.PI);
  k.part('pushpaka', 0, 0, 0, 1, 1, 1);
  k.solidCyl(0, -2.4, 0, 15.2, 2.4);
  k.solidCyl(0, -5.5, 0, 12, 3.1);
  k.solidCyl(0, -9, 0, 6, 3.5);
  k.solid(0, 2.2, 0, 9.5, 4.4, 9.5);
  k.solid(0, 4.75, 0, 13.4, 0.9, 13.4);
  k.solid(0, 6.8, 0, 7, 3.6, 7);
  k.solid(0, 9.2, 0, 7.4, 1.6, 7.4);
  k.solidDome(0, 9.9, 0, 6.6, 6.6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, px = Math.sin(a) * 10.5, pz = Math.cos(a) * 10.5, s = 4.4;
    k.solid(px, s * 0.77, pz, s, s * 0.2, s);
    k.solidDome(px, s * 0.87, pz, s * 0.84, s * 0.66);
  }
  k.solidDome(0, 0.2, 15.6, 2.8, 3.2);
  k.pop();
  k.anchor(0, 21, 0, 'pushpaka');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.lamp(Math.cos(a) * 14.9, 0.5, Math.sin(a) * 14.9, 0.3);
    k.anchor(Math.cos(a) * 16, 0, Math.sin(a) * 16, 'pushpaka');
  }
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
  k.box('plinth', PAL.none, 0, 1.0, 0, W, 4, D, { topTile: 'pave', bay: 4.6 });
  stairs(k, 0, D / 2, 12, 3, 7, 0.6);
  const nx = 10, nz = 8;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
    const px = -W / 2 + 2 + (i * (W - 4)) / (nx - 1), pz = -D / 2 + 2 + (j * (D - 4)) / (nz - 1);
    if (!edge && (i + j) % 2) continue;
    k.part(edge ? 'column' : 'pillar', px, 3, pz, 8, 8, 8, { detail: !edge });
    k.solidCyl(px, 3, pz, 0.5, 8);
  }
  k.box('gems', PAL.none, 0, 11.5, 0, W + 1, 1, D + 1, { topTile: 'pave', bay: 4.6, under: true });
  k.eave(PAL.tileGold, 0, 11.4, 0, W + 1, D + 1, 1.8, 0.9);
  parapet(k, W, D, 12);
  k.box('triple', PAL.white, 0, 13.4, 0, W - 10, 2.8, D - 9, { topTile: 'marble', bay: 2.8 });
  k.band('lotus', PAL.none, 0, 14.2, 0, W - 10, D - 9, 0.6, 0.35);
  const peak = vimana(k, 0, 14.8, 0, 14, 14, 4, PAL.cream);
  k.anchor(0, peak, 0, 'finial');
  for (const [a, b] of CORNERS) chhatri(k, a * (W / 2 - 2.5), 12, b * (D / 2 - 2.5), 3.6);
  k.pop();
}

/** The guardian deity's temple on its hill: a tall stepped tower. */
export function guardianTemple(k, x, y, z) {
  k.site(x, z);
  k.push(x, y, z, 0.2);
  k.box('ashlar', PAL.darkStone, 0, 1, 0, 36, 6, 36, { topTile: 'pave' });
  stairs(k, 0, 18, 10, 4, 8, 0.6);
  k.walls(0, 4, 0, 26, 10, 26, (side, i, n, j) => (j === 0 && side === 0 && Math.abs(i - (n - 1) / 2) < 1 ? 'door' : (i + j) % 2 ? 'niche' : 'jali'), PAL.stone, { rows: 2 });
  k.solid(0, 9, 0, 26, 10, 26);
  k.band('cornice', PAL.stone, 0, 13, 0, 26, 26, 1.1, 0.7);
  k.floor(0, 14.02, 0, 27, 27, 'pave', PAL.none);
  const peak = vimana(k, 0, 14, 0, 24, 46, 8, PAL.sand);
  k.anchor(0, peak, 0, 'finial');
  for (const [a, b] of CORNERS) {
    k.anchor(a * 9, 30, b * 9, 'corner');
    k.part('lamppost', a * 15.5, 4, b * 15.5, 0.9, 0.9, 0.9, { detail: true });
    k.lamp(a * 15.5, 7.0, b * 15.5, 0.34);
    chhatri(k, a * 11.2, 14, b * 11.2, 3.4);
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
