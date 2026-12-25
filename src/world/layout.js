// Where things are. North is -Z. Units are metres; the book's miles are
// compressed so the whole journey fits in a few minutes of flight.

export const SEA = 0;

export const LANKA = {
  x: 0, z: 0,
  islandR: 1050,
  plateauR: 470,     // Trikūṭa's summit, where the city stands
  plateauY: 72,
  wallR: 430,        // the golden wall
  moatR0: 440, moatR1: 462,
  palaceR: 120,      // Rāvaṇa's walled palace on the summit
  gates: [
    { name: 'northern gate', a: -Math.PI / 2 },
    { name: 'eastern gate', a: 0 },
    { name: 'southern gate', a: Math.PI / 2 },
    { name: 'western gate', a: Math.PI },
  ],
};

// The Aśoka grove: Rāvaṇa's walled garden beside the palace.
export const GROVE = { x: 215, z: 150, r: 105, simshapa: { x: 222, z: 160 }, temple: { x: 175, z: 205 } };

// The grove's bathing pools: round, dug and lined, deep enough to swim.
export const POOLS = [0, 1, 2, 3].map((i) => {
  const a = i * 1.7 + 0.4;
  return { i, a, x: GROVE.x + Math.cos(a) * 58, z: GROVE.z + Math.sin(a) * 58, r: 9 + i };
}).filter((p) => Math.hypot(p.x - GROVE.temple.x, p.z - GROVE.temple.z) >= 30);
export const POOL_DEPTH = 2.3;

// The hill of the guardian deity's temple, inside the walls to the west.
export const TEMPLE_HILL = { x: -260, z: 120, r: 70, h: 26 };

// Arista: the mountain on Lanka's northern shore, launch for the return.
export const ARISTA = { x: -320, z: -860, r: 260, h: 210 };

// The mainland and Mount Mahendra across the sea to the north.
export const MAINLAND_Z = -3300;
export const MAHENDRA = { x: 120, z: -3900, r: 520, h: 330 };

// Maināka rises from the sea midway on the leap.
export const MAINAKA = { x: 60, z: -2050 };
export const SURASA = { x: -40, z: -1600 };
export const SIMHIKA = { x: 30, z: -1250 };

// The mainland beyond Mahendra, for the chapters before and after the leap.
// Ṛṣyamūka, the hill where Sugrīva hid; lake Pampā at its foot; and Kiṣkindhā,
// the vānaras' city, in a bowl of the hills behind.
export const RISHYAMUKA = { x: -1900, z: -4520, r: 400, h: 150 };
export const PAMPA = { x: -1480, z: -4270, r: 118 };
export const KISHKINDHA = { x: -2180, z: -5060, r: 112, y: 58, gate: 0.95 }; // gate: the way it faces
// Ayodhyā in the plain, on the Sarayū, which runs down to the sea.
export const AYODHYA = { x: 1950, z: -4720, r: 205, y: 24 };
export const SARAYU = { w: 30, way: [[1560, -4980], [1640, -4640], [1800, -4470], [2060, -4420], [2250, -4240], [2230, -3900], [2360, -3500], [2300, -2900]] };
// The snow mountains, and the peak on which the healing herbs grow.
export const HIMALAYA = { z0: -5150, z1: -5880 };
export const OSHADHI = { x: 250, z: -5660, r: 330, y: 372 };
// Lesser places of the mainland, each on ground made level (r) and easing back
// into the land's own shape over f: Viśvāmitra's hermitage in Tāṭakā's forest,
// Janaka's Mithilā, the hut on Citrakūṭa, the five banyans of Pañcavaṭī by the
// river, Vālmīki's hermitage, and the hill with Svayaṃprabhā's cave in it.
export const SIDDHASHRAMA = { x: 750, z: -4535, r: 34, y: 24, f: 40 };
export const MITHILA = { x: 1060, z: -4850, r: 90, y: 26, f: 70 };
export const CHITRAKUTA = { x: 1200, z: -4285, r: 20, y: 41, f: 40 };
export const PANCHAVATI = { x: 2160, z: -3790, r: 32, y: 13, f: 28 };
export const VALMIKI = { x: 1930, z: -4345, r: 30, y: 17, f: 36 };
export const CAVE = { x: 800, z: -3728, r: 32, y: 40, f: 40 };
export const LEVELS = [SIDDHASHRAMA, MITHILA, CHITRAKUTA, PANCHAVATI, VALMIKI, CAVE];
// Nala's bridge: from the mainland to Laṅkā's northern shore.
export const SETU = { x0: 470, z0: -3230, x1: 210, z1: -960, w: 11, y: 2.6 };

export const WORLD = { size: 9600, cx: 0, cz: -1500 };
