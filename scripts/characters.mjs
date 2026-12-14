// Generates the cast as rigged, animated GLB files with the ara3d CLI
// (MIT code; bodies from CC0 MakeHuman data; motion from the CMU Graphics Lab
// Motion Capture Database). The game re-dresses each one in code: Hanumān's
// fur, muzzle, crown and tail, Sītā's yellow garment, Rāvaṇa's crimson and
// gold, the Rākṣasas' horns, spears and lanterns.
//
//   npm run characters            all five
//   npm run characters -- sita    just one
//
// The first run downloads the character data (about 50 MB) and caches it.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'characters');
const ARA = 'ara3d@0.28.0';

const ANIMATIONS = [
  'idle', 'walk', 'run', 'jump_start', 'jump_air', 'jump_land', 'fall', 'roll_forward',
  'ledge_hang', 'swim_freestyle', 'punch', 'crouch', 'look_around', 'fight_idle',
  'talk_gestures', 'sit_idle', 'cry', 'bow',
];

// A body for each role. Clothing colours are repainted in the game.
const CAST = {
  hanuman: 'The Lifeguard',
  sita: 'The Bride',
  ravana: 'The Bodyguard',
  guard: 'The Security Guard',
  rakshasi: 'The Oracle',
};

const only = process.argv.slice(2);
mkdirSync(out, { recursive: true });
for (const [name, preset] of Object.entries(CAST)) {
  if (only.length && !only.includes(name)) continue;
  const tmp = join(out, `.tmp-${name}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  console.log(`\n${name}: ${preset}`);
  // Drop any clip this version of ara3d doesn't know, and try again.
  for (;;) {
    try {
      const log = execFileSync('npx', ['--yes', ARA, 'export', '--preset', preset, '--animations', ANIMATIONS.join(','), '--out', tmp], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      process.stdout.write(log);
      break;
    } catch (e) {
      const text = `${e.stdout || ''}${e.stderr || ''}`;
      const bad = text.match(/Unknown animation "([^"]+)"/);
      if (!bad || !ANIMATIONS.includes(bad[1])) { process.stderr.write(text); throw new Error(`ara3d export failed for ${name}.`); }
      console.log(`  (skipping unknown clip "${bad[1]}")`);
      ANIMATIONS.splice(ANIMATIONS.indexOf(bad[1]), 1);
    }
  }
  const glbs = readdirSync(tmp).filter((f) => f.endsWith('.glb')).map((f) => join(tmp, f));
  if (!glbs.length) throw new Error(`No GLB was written for ${name}.`);
  glbs.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  renameSync(glbs[0], join(out, `${name}.glb`));
  rmSync(tmp, { recursive: true, force: true });
  console.log(`  -> public/characters/${name}.glb`);
}
