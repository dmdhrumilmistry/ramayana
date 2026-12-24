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

export const WORLD = { size: 9600, cx: 0, cz: -1500 };
