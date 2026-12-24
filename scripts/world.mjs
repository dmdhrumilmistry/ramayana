// Builds the world's models and textures in Blender and packs them for the web.
//
//   npm run world                 everything
//   npm run world -- parts        only: sheet | parts | nature | beasts | animals | waterlife | ground
//   npm run world -- --pack       repack what is already in .cache/world
//
// nature and ground use photographed surfaces: run `npm run photos` first.
// The shape of the land itself is `npm run land`.
//
// BLENDER_PYTHON names a Python with bpy installed (pip install bpy).

import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'scripts', 'blender', 'world');
const tmp = join(root, '.cache', 'world');
const out = join(root, 'public', 'world');
mkdirSync(tmp, { recursive: true });
mkdirSync(out, { recursive: true });

const python = process.env.BLENDER_PYTHON || 'python3';
const GLTF = '@gltf-transform/cli@4.5.1';
const argv = process.argv.slice(2);
const only = argv.filter((a) => !a.startsWith('--'));
const want = (k) => !only.length || only.includes(k);
const opts = { maxBuffer: 1 << 26 };

if (!argv.includes('--pack')) {
  const jobs = {
    sheet: [join(src, 'sheet.py'), tmp],
    parts: [join(src, 'parts.py'), join(tmp, 'parts.glb')],
    nature: [join(src, 'nature.py'), tmp],
    beasts: [join(src, 'beasts.py'), join(tmp, 'beasts.glb')],
    animals: [join(src, 'animals.py'), join(tmp, 'animals.glb')],
    waterlife: [join(src, 'waterlife.py'), join(tmp, 'waterlife.glb')],
    ground: [join(src, 'ground.py'), join(tmp, 'photo'), tmp],
  };
  await Promise.all(Object.entries(jobs).filter(([k]) => want(k)).map(async ([k, args]) => {
    await run(python, args, opts);
    console.log(`  modelled ${k}`);
  }));
}

const kb = (f) => Math.round(statSync(f).size / 1024);
const webp = (name, quality) => run(python, ['-c',
  'import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], quality=int(sys.argv[3]), method=6, exact=True)',
  join(tmp, `${name}.png`), join(out, `${name}.webp`), String(quality)]).then(() => console.log(`  ${name}.webp ${kb(join(out, `${name}.webp`))} KB`));
const glb = async (name) => {
  await run('npx', ['--yes', GLTF, 'meshopt', join(tmp, `${name}.glb`), join(out, `${name}.glb`), '--quantize-texcoord', '14', '--quantize-position', '14'], opts);
  console.log(`  ${name}.glb ${kb(join(out, `${name}.glb`))} KB`);
};
const work = [];
if (want('sheet')) {
  work.push(webp('sheet_color', 86), webp('sheet_normal', 88), webp('sheet_surface', 80));
  copyFileSync(join(tmp, 'tiles.json'), join(root, 'src', 'world', 'tiles.json'));
}
if (want('nature')) work.push(webp('nature_color', 86), webp('nature_normal', 86), glb('nature'));
if (want('parts')) work.push(glb('parts'));
if (want('ground')) work.push(webp('ground_color', 72), webp('ground_normal', 74));
if (want('beasts')) work.push(glb('beasts'));
if (want('animals')) work.push(glb('animals'));
if (want('waterlife')) work.push(glb('waterlife'));
await Promise.all(work);
