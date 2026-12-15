// Generates the cast as rigged, animated GLB files with the ara3d CLI
// (MIT code; bodies from CC0 MakeHuman data; motion from the CMU Graphics Lab
// Motion Capture Database), then shrinks them for the web with glTF-Transform.
//
// Each role is designed from ara3d's body and garment parameters: build,
// ancestry, skin, hair, a wrapper worn as a dhoti or sari, drapes, sashes,
// armlets, bangles and gold. The game adds what ara3d has no part for:
// Hanumān's crown, muzzle, mace and tail, Rāvaṇa's crown and sword, the
// Rākṣasas' horns, spears and lanterns.
//
//   npm run characters            all five
//   npm run characters -- sita    just one
//
// The first run downloads the character data (about 50 MB) and caches it.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'characters');
const ARA = 'ara3d@0.28.0';
const GLTF = '@gltf-transform/cli@4.5.1';

const ANIMATIONS = [
  'idle', 'walk', 'run', 'jump_start', 'jump_air', 'jump_land', 'fall', 'roll_forward',
  'ledge_hang', 'swim_freestyle', 'punch', 'crouch', 'look_around', 'fight_idle',
  'talk_gestures', 'sit_idle', 'cry', 'bow',
];

const GOLD = '#d9a441';

const CAST = {
  // "His body was like a mountain... his face was red like the rising sun."
  hanuman: {
    gender: 1, age: 0.45, muscle: 1, weight: 0.52, height: 0.72, proportions: 0.85, attractiveness: 0.8,
    african: 0.3, asian: 0.1, caucasian: 0.6, skin: 'young_caucasian_male', skinTint: '#d48c5e',
    eyes: 'darkbrown', eyebrows: 'eyebrow003', hair: 'short02', hairTint: '#1a120c', facialHair: 'none',
    earrings: 'big_hoops', earringMetal: 'gold', expression: 'determined',
    outfit: 'none', top: 'none', jacket: 'none', bottom: 'wrapper_knee', shoes: 'none',
    accessories: ['waist_sash', 'arm_cuffs', 'gold_necklace', 'bangles'],
    garmentStyles: {
      wrapper_knee: { pattern: 'solid', color: '#e8781e' },
      waist_sash: { pattern: 'solid', color: '#b8241a', color2: GOLD },
      arm_cuffs: { color: GOLD }, gold_necklace: { color: GOLD }, bangles: { color: GOLD },
    },
    detail: 'medium',
  },
  // "She was clad in a single yellow cloth... beautiful, like a diamond covered in dust."
  sita: {
    gender: 0, age: 0.5, muscle: 0.4, weight: 0.42, height: 0.52, proportions: 0.9, attractiveness: 0.92,
    african: 0.25, asian: 0.1, caucasian: 0.65, breastSize: 0.5, skin: 'young_caucasian_female', skinTint: '#e6b088',
    eyes: 'blackbrown', eyebrows: 'eyebrow010', eyelashes: 'eyelashes02', hair: 'long01', hairTint: '#140c08',
    makeup: 0.35, earrings: 'pearl_drops', earringMetal: 'gold', expression: 'neutral',
    // A sari: blouse, an ankle-length wrap, and its end over the shoulder.
    outfit: 'none', top: 'silk_blouse', jacket: 'none', bottom: 'wrapper_long', shoes: 'none',
    accessories: ['shoulder_drape', 'bangles', 'fine_pendant'],
    garmentStyles: {
      silk_blouse: { pattern: 'solid', color: '#c8501e' },
      wrapper_long: { pattern: 'solid', color: '#e0b03a' },
      shoulder_drape: { pattern: 'solid', color: '#e6b840' },
      bangles: { color: GOLD }, fine_pendant: { color: GOLD },
    },
    detail: 'medium',
  },
  // "His complexion was like a dark cloud... robes of gold and crimson."
  ravana: {
    gender: 1, age: 0.56, muscle: 0.85, weight: 0.62, height: 0.92, proportions: 0.8, attractiveness: 0.7,
    african: 0.55, asian: 0.1, caucasian: 0.35, skin: 'young_caucasian_male', skinTint: '#7e86b4',
    eyes: 'blackbrown', eyebrows: 'eyebrow006', hair: 'short01', hairTint: '#0a0608', facialHair: 'mustache', beardColor: '#0a0608',
    earrings: 'big_hoops', earringMetal: 'gold', expression: 'determined',
    outfit: 'none', top: 'long_tunic', jacket: 'none', bottom: 'wrapper_long', shoes: 'slides',
    accessories: ['shoulder_drape', 'waist_sash', 'gold_chains', 'arm_cuffs', 'gold_ring'],
    garmentStyles: {
      long_tunic: { pattern: 'solid', color: '#9a1424' },
      wrapper_long: { pattern: 'solid', color: '#c8922e' },
      shoulder_drape: { pattern: 'solid', color: '#c8922e' },
      waist_sash: { pattern: 'solid', color: '#e0b04a', color2: '#9a1424' },
      gold_chains: { color: '#e0b04a' }, arm_cuffs: { color: GOLD }, gold_ring: { color: GOLD },
      slides: { pattern: 'nappa', color: '#c8922e' },
    },
    detail: 'medium',
  },
  // The Rākṣasa guards and Kiṅkaras: "fierce, with terrible forms".
  guard: {
    gender: 1, age: 0.5, muscle: 0.95, weight: 0.6, height: 0.85, attractiveness: 0.35,
    african: 0.55, asian: 0.2, caucasian: 0.25, skin: 'young_caucasian_male', skinTint: '#88a076',
    eyes: 'darkbrown', hair: 'none', facialHair: 'full_beard', beardColor: '#0c0806', expression: 'angry',
    outfit: 'none', top: 'none', jacket: 'none', bottom: 'wrapper_knee', shoes: 'tall_boots',
    accessories: ['leather_armor', 'arm_guards', 'crossed_straps'],
    garmentStyles: {
      wrapper_knee: { pattern: 'solid', color: '#5a1a14' },
      tall_boots: { pattern: 'leather', color: '#2a1a12' },
    },
    detail: 'low',
  },
  // The Rākṣasīs who guard Sītā in the grove.
  rakshasi: {
    gender: 0, age: 0.52, muscle: 0.6, weight: 0.62, height: 0.62, attractiveness: 0.45,
    african: 0.55, asian: 0.2, caucasian: 0.25, skin: 'young_caucasian_female', skinTint: '#a87ea4',
    eyes: 'darkbrown', hair: 'long01', hairTint: '#120a0e', earrings: 'big_hoops', earringMetal: 'gold', expression: 'angry',
    outfit: 'none', top: 'tunic', jacket: 'none', bottom: 'wrapper_long', shoes: 'none',
    accessories: ['bangles', 'bead_necklace', 'arm_cuffs'],
    garmentStyles: {
      tunic: { pattern: 'solid', color: '#2a3a6a', color2: GOLD },
      wrapper_long: { pattern: 'solid', color: '#4a1a3a' },
      bead_necklace: { color: '#d62828', color2: '#f2a516' },
      bangles: { color: GOLD }, arm_cuffs: { color: GOLD },
    },
    detail: 'low',
  },
};

const npx = (args) => execFileSync('npx', ['--yes', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const only = process.argv.slice(2);
mkdirSync(out, { recursive: true });
for (const [name, params] of Object.entries(CAST)) {
  if (only.length && !only.includes(name)) continue;
  const tmp = join(out, `.tmp-${name}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const paramsFile = join(tmp, `${name}.json`);
  writeFileSync(paramsFile, JSON.stringify({ name, ...params }, null, 2));
  console.log(`\n${name}`);
  // Drop any clip this version of ara3d doesn't know, and try again.
  for (;;) {
    try {
      process.stdout.write(npx([ARA, 'export', '--params', paramsFile, '--detail', params.detail, '--animations', ANIMATIONS.join(','), '--out', tmp]));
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
  // For the web: WebP textures at most 1024 px, keyframes resampled, and
  // meshopt-compressed geometry and animation. Materials keep their names
  // (the game dresses parts by them), so no palette or joining.
  const raw = glbs[0], small = join(tmp, 'small.glb');
  // Crowd roles (detail 'low') are also simplified to half their triangles.
  const simplify = params.detail === 'low'
    ? ['--simplify', 'true', '--simplify-ratio', '0.5', '--simplify-error', '0.002']
    : ['--simplify', 'false'];
  npx([GLTF, 'optimize', raw, small,
    '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', params.detail === 'low' ? '512' : '1024',
    '--palette', 'false', '--join', 'false', '--flatten', 'false', '--instance', 'false', ...simplify]);
  renameSync(small, join(out, `${name}.glb`));
  rmSync(tmp, { recursive: true, force: true });
  const kb = Math.round(statSync(join(out, `${name}.glb`)).size / 1024);
  console.log(`  -> public/characters/${name}.glb (${kb} KB)`);
}
