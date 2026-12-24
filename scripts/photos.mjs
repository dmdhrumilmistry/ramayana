// Fetches the photographed surfaces the world is built with: rock, grass,
// scree, sand, bark, and the leaves, grasses and flowers its plants are made of.
// All from Poly Haven (polyhaven.com), CC0.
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

// Leaves laid out flat, as scanned: colour, cut-out and relief.
const leaves = join(dir, 'leaf');
mkdirSync(leaves, { recursive: true });
const LEAVES = ['island_tree_01/leaves', 'tree_small_02/leaves', 'jacaranda_tree/leaves', 'fir_sapling/twigs', 'pine_sapling_small/twig', 'periwinkle_plant', 'shrub_01', 'shrub_03', 'fern_02', 'grass_medium_01', 'grass_medium_02', 'grass_bermuda_01', 'celandine_01', 'dandelion_01', 'weed_plant_02', 'nettle_plant'];
await Promise.all(LEAVES.map(async (l) => {
  const [n, part] = l.split('/'), pre = part ? `${part}_` : '';
  if (['diff', 'alpha', 'nor'].every((k) => existsSync(join(leaves, `${n}_${k}.png`)) || existsSync(join(leaves, `${n}_${k}.jpg`)))) return;
  const all = await (await fetch(`https://api.polyhaven.com/files/${n}`, { headers: { 'User-Agent': 'asset-fetch' } })).json();
  const has = (...names) => names.map((k) => Object.keys(all).find((q) => q.toLowerCase() === k.toLowerCase())).find(Boolean);
  for (const [k, from] of [['diff', has(`${pre}diff`, 'Diffuse')], ['alpha', has(`${pre}alpha`, 'opacity')], ['nor', has(`${pre}nor_gl`)]]) {
    const at = all[from]['2k'] ?? all[from]['1k'], f = at.png && k === 'alpha' ? at.png : at.jpg ?? at.png;
    const res = await fetch(f.url);
    if (!res.ok) throw new Error(`${l} ${k}: ${res.status}`);
    writeFileSync(join(leaves, `${n}_${k}.${f.url.split('.').pop()}`), Buffer.from(await res.arrayBuffer()));
  }
}));
console.log(`${LEAVES.length} plants in ${leaves}`);
