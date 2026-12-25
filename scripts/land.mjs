// Wears down the mountains (scripts/blender/world/land.py): writes out the
// plain shapes of the land from src/world/terrain.js, has them eroded, and
// saves the result where the game reads it.
//
//   BLENDER_PYTHON=/path/to/python npm run land      (needs numpy and scipy)

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shapeAt, wearAt } from '../src/world/terrain.js';
import { LANKA, MAHENDRA } from '../src/world/layout.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = join(root, '.cache', 'world');
mkdirSync(tmp, { recursive: true });

const REGIONS = {
  mahendra: { cx: MAHENDRA.x, cz: MAHENDRA.z + 100, size: 1800, n: 451, w: 451, steps: 34, K: 0.042, creep: 0.04, talus: 1.0, seed: 5, relief: 46, summit: [MAHENDRA.x, MAHENDRA.z, MAHENDRA.h + 4] },
  lanka: { cx: LANKA.x, cz: LANKA.z, size: 2800, n: 561, w: 561, steps: 26, K: 0.05, creep: 0.04, talus: 1.0, seed: 8, relief: 44 },
  snows: { cx: 0, cz: -5724, size: 1128, n: 95, w: 701, steps: 30, K: 0.05, creep: 0.02, talus: 1.15, seed: 21, relief: 60 },
};
const meta = {}, blocks = [];
for (const [name, { cx, cz, size, n, w, ...r }] of Object.entries(REGIONS)) {
  const step = size / (n - 1), x0 = cx - step * (w - 1) / 2, z0 = cz - size / 2;
  meta[name] = { ...r, n, w, step, x0, z0 };
  const E = new Float32Array(n * w), M = new Float32Array(n * w);
  for (let j = 0; j < n; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    E[j * w + i] = shapeAt(x, z);
    // Nothing moves at the edge, where the plain land takes over.
    const edge = Math.min(i, j, w - 1 - i, n - 1 - j) * step;
    M[j * w + i] = wearAt(x, z) * Math.min(1, Math.max(0, edge / 120));
  }
  blocks.push(Buffer.from(E.buffer), Buffer.from(M.buffer));
}
const src = join(tmp, 'land.f32');
writeFileSync(src, Buffer.concat(blocks));
writeFileSync(src + '.json', JSON.stringify(meta));
execFileSync(process.env.BLENDER_PYTHON || 'python3', [join(root, 'scripts', 'blender', 'world', 'land.py'), src, join(root, 'public', 'world', 'land.bin'), join(root, 'src', 'world', 'land.json')], { stdio: 'inherit' });
