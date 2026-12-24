// Fetches the photographed surfaces the world is built with: rock, grass,
// scree, sand, bark. All from Poly Haven (polyhaven.com), CC0.
//
//   npm run photos      into .cache/world/photo

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'world', 'photo');
mkdirSync(dir, { recursive: true });
const NAMES = ['rock_face_03', 'leafy_grass', 'rocky_trail', 'coast_sand_01', 'bark_brown_02', 'palm_tree_bark', 'marble_01'];
await Promise.all(NAMES.flatMap((n) => ['diff', 'nor_gl', 'disp'].map(async (k) => {
  const file = join(dir, `${n}_${k}.jpg`);
  if (existsSync(file)) return;
  const res = await fetch(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${n}/${n}_${k}_1k.jpg`);
  if (!res.ok) throw new Error(`${n} ${k}: ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
})));
console.log(`${NAMES.length} surfaces in ${dir}`);
