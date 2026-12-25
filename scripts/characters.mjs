// Builds the cast as rigged, animated GLB files.
//
// 1. ara3d (MIT; CC0 MakeHuman data; CMU motion capture) exports MakeHuman's
//    base body shaped to each role, with its skeleton, weights and clips.
// 2. Blender (scripts/blender/figure, run with bpy) refines the body and
//    dresses it: painted skin with real pores and muscle, eyes, face shapes
//    for speech and blinking, combed hair, draped and simulated cloth with
//    woven borders, and modelled jewellery, all skinned to the bones.
// 3. glTF-Transform shrinks the result for the web.
//
//   npm run characters                    the whole cast
//   npm run characters -- sita            just one
//   npm run characters -- --reuse-rigs    keep skeletons already in .cache/rigs
//   npm run characters -- --pack          only repack figures already in .cache/fig
//
// BLENDER_PYTHON names a Python with bpy installed (pip install bpy
// scipy pillow). The first ara3d run downloads about 50 MB and caches it.

import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
  // Aṅgada, the young crown prince of the vānaras.
  angada: {
    gender: 1, age: 0.3, muscle: 0.85, weight: 0.48, height: 0.66, proportions: 0.85, attractiveness: 0.75,
    african: 0.3, asian: 0.15, caucasian: 0.55, skin: 'young_caucasian_male', skinTint: '#c8925a',
    eyes: 'darkbrown', eyebrows: 'eyebrow003', hair: 'short02', hairTint: '#3a220e', facialHair: 'none',
    earrings: 'big_hoops', earringMetal: 'gold', expression: 'determined',
    outfit: 'none', top: 'none', jacket: 'none', bottom: 'wrapper_knee', shoes: 'none',
    accessories: ['waist_sash', 'arm_cuffs', 'gold_necklace', 'bangles'],
    garmentStyles: {
      wrapper_knee: { pattern: 'solid', color: '#2e7a4a' },
      waist_sash: { pattern: 'solid', color: '#e0b04a', color2: '#2e7a4a' },
      arm_cuffs: { color: GOLD }, gold_necklace: { color: GOLD }, bangles: { color: GOLD },
    },
    detail: 'low',
  },
  // Jāmbavān, the aged king of the bears.
  jambavan: {
    gender: 1, age: 0.92, muscle: 0.75, weight: 0.82, height: 0.6, proportions: 0.6, attractiveness: 0.5,
    african: 0.45, asian: 0.15, caucasian: 0.4, skin: 'old_caucasian_male', skinTint: '#9a7a62',
    eyes: 'darkbrown', eyebrows: 'eyebrow006', hair: 'short02', hairTint: '#d8d0c2', facialHair: 'full_beard', beardColor: '#e8e0d0',
    expression: 'neutral',
    outfit: 'none', top: 'none', jacket: 'none', bottom: 'wrapper_knee', shoes: 'none',
    accessories: ['shoulder_drape', 'waist_sash'],
    garmentStyles: {
      wrapper_knee: { pattern: 'solid', color: '#8a4a1e' },
      shoulder_drape: { pattern: 'solid', color: '#c8782e' },
      waist_sash: { pattern: 'solid', color: '#5a2a14', color2: GOLD },
    },
    detail: 'low',
  },
  // "She was clad in a single yellow cloth... beautiful, like a diamond covered in dust."
  sita: {
    gender: 0, age: 0.5, muscle: 0.4, weight: 0.42, height: 0.52, proportions: 0.9, attractiveness: 0.92,
    african: 0.25, asian: 0.1, caucasian: 0.65, breastSize: 0.5, skin: 'young_caucasian_female', skinTint: '#e6b088',
    eyes: 'darkbrown', eyebrows: 'eyebrow010', eyelashes: 'eyelashes02', hair: 'long01', hairTint: '#140c08',
    makeup: 0.35, earrings: 'pearl_drops',
    // MakeHuman's face sliders: an oval face, a soft narrow jaw and small chin,
    // large eyes, a fine nose, full lips, a slender neck.
    modifiers: {
      'head/head-oval': 0.7, 'chin/chin-width': -0.5, 'chin/chin-bones': -0.45, 'chin/chin-prominent': -0.3,
      'chin/chin-height': -0.2, 'chin/chin-jaw-drop': -0.25, 'cheek/cheek-volume': 0.3, 'cheek/cheek-volume:decr|incr': 0.3,
      'cheek/cheek-bones': 0.3, 'cheek/cheek-bones:decr|incr': 0.3, 'eyes/eye-scale': 0.35, 'eyes/eye-scale:decr|incr': 0.35,
      'nose/nose-scale-horiz': -0.3, 'nose/nose-volume': -0.35, 'nose/nose-point-width': -0.35, 'nose/nose-nostrils-width': -0.3,
      'mouth/mouth-upperlip-volume': 0.45, 'mouth/mouth-lowerlip-volume': 0.45, 'mouth/mouth-cupidsbow': 0.4,
      'neck/neck-scale-horiz': -0.35, 'neck/neck-scale-depth': -0.25,
    }, earringMetal: 'gold', expression: 'neutral',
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
    modifiers: {
      'chin/chin-width': -0.3, 'chin/chin-bones': -0.3, 'eyes/eye-scale': 0.2, 'eyes/eye-scale:decr|incr': 0.2,
      'mouth/mouth-upperlip-volume': 0.3, 'mouth/mouth-lowerlip-volume': 0.3, 'neck/neck-scale-horiz': -0.25,
    },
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
  // The people of the land: townsfolk of Lanka, forest sages and the vānaras
  // of the search party. Their cloth is pale, for the game to dye.
  citizen: {
    gender: 1, age: 0.42, muscle: 0.6, weight: 0.5, height: 0.6, proportions: 0.8, attractiveness: 0.7,
    african: 0.4, asian: 0.15, caucasian: 0.45, skin: 'young_caucasian_male', eyes: 'darkbrown', expression: 'neutral',
  },
  lady: {
    gender: 0, age: 0.44, muscle: 0.4, weight: 0.5, height: 0.5, proportions: 0.85, attractiveness: 0.85,
    african: 0.45, asian: 0.15, caucasian: 0.4, breastSize: 0.5, skin: 'young_caucasian_female', eyes: 'darkbrown', expression: 'neutral',
    modifiers: { 'head/head-round': 0.4, 'chin/chin-width': -0.35, 'chin/chin-bones': -0.3, 'eyes/eye-scale': 0.25, 'eyes/eye-scale:decr|incr': 0.25, 'mouth/mouth-lowerlip-volume': 0.35, 'neck/neck-scale-horiz': -0.25 },
  },
  sage: {
    gender: 1, age: 0.85, muscle: 0.4, weight: 0.36, height: 0.55, proportions: 0.65, attractiveness: 0.6,
    african: 0.3, asian: 0.15, caucasian: 0.55, skin: 'old_caucasian_male', eyes: 'darkbrown', expression: 'neutral',
  },
  vanara: {
    gender: 1, age: 0.4, muscle: 0.75, weight: 0.55, height: 0.5, proportions: 0.7, attractiveness: 0.6,
    african: 0.35, asian: 0.2, caucasian: 0.45, skin: 'young_caucasian_male', eyes: 'darkbrown', expression: 'neutral',
  },
};

const npx = (args) => execFileSync('npx', ['--yes', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// Usage:
//   node scripts/characters.mjs --rigs [names]   export rigs only (skeleton + mocap) to .cache/rigs
//   node scripts/characters.mjs [names]          rigs, then Blender, then compress to public/characters
const argv = process.argv.slice(2);
const rigsOnly = argv.includes('--rigs');
const packOnly = argv.includes('--pack');
const reuseRigs = packOnly || argv.includes('--reuse-rigs');
const only = argv.filter((a) => !a.startsWith('--'));
const rigDir = join(root, '.cache', 'rigs');
const builtDir = join(root, '.cache', 'fig');
mkdirSync(rigDir, { recursive: true });
mkdirSync(builtDir, { recursive: true });
mkdirSync(out, { recursive: true });

/** The skeleton and motion-capture clips for a role, as an uncompressed GLB. */
function exportRig(name, params) {
  const tmp = join(rigDir, `.tmp-${name}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const paramsFile = join(tmp, `${name}.json`);
  // Bare: the body's skin and weights are used, its clothes and hair are not
  // (without underwear the skin is whole; the costume covers it).
  writeFileSync(paramsFile, JSON.stringify({
    name, ...params, outfit: 'none', top: 'none', jacket: 'none', bottom: 'none', shoes: 'none',
    accessories: [], hair: 'none', facialHair: 'none', earrings: 'none', underwear: false, detail: 'medium',
  }, null, 2));
  for (;;) {
    try {
      process.stdout.write(npx([ARA, 'export', '--params', paramsFile, '--detail', 'medium', '--animations', ANIMATIONS.join(','), '--out', tmp]));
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
  const rig = join(rigDir, `${name}.glb`);
  renameSync(glbs[0], rig);
  rmSync(tmp, { recursive: true, force: true });
  return rig;
}

// Blender as a Python module (pip install bpy); BLENDER_PYTHON points at its interpreter.
const blenderPython = process.env.BLENDER_PYTHON || 'python3';

const run = promisify(execFile);
const opts = { maxBuffer: 1 << 26 };

async function build(name, rig) {
  const built = join(builtDir, `${name}.glb`);
  if (!packOnly) await run(blenderPython, [join(root, 'scripts', 'blender', 'figure', 'figure.py'), name, rig, built], opts);
  // For the web: WebP textures, meshopt geometry and animation, keyframes
  // resampled. Materials and meshes keep their names (the game finishes and
  // swaps parts by them).
  const lean = join(builtDir, `${name}.lean.glb`);
  const file = join(out, `${name}.glb`);
  await run('npx', ['--yes', GLTF, 'optimize', built, lean, '--compress', 'false', '--texture-compress', 'webp', '--texture-size', '2048',
    '--palette', 'false', '--join', 'false', '--flatten', 'false', '--instance', 'false', '--simplify', 'false', '--prune-attributes', 'false'], opts);
  // The hair sheet is mostly fine noise: it takes far less with nothing to see.
  await run('npx', ['--yes', GLTF, 'webp', lean, lean, '--pattern', '*hair*', '--quality', '45', '--effort', '80'], opts);
  // Every part shares one skin, so they must share one quantization grid.
  await run('npx', ['--yes', GLTF, 'meshopt', lean, file, '--quantization-volume', 'scene', '--quantize-texcoord', '14'], opts);
  rmSync(lean);
  console.log(`  ${name} -> public/characters/${name}.glb (${Math.round(statSync(file).size / 1024)} KB)`);
}

// Those of the other books: the princes, the vānara king, Rāvaṇa's brother and his queen.
Object.assign(CAST, {
  rama: { ...CAST.angada, age: 0.42, muscle: 0.88, weight: 0.46, height: 0.80, proportions: 0.95, attractiveness: 1, african: 0.35, asian: 0.1, caucasian: 0.55 },
  lakshmana: { ...CAST.angada, age: 0.36, muscle: 0.92, weight: 0.46, height: 0.76, proportions: 0.95, attractiveness: 0.95, african: 0.2, asian: 0.1, caucasian: 0.7 },
  sugriva: { ...CAST.hanuman, age: 0.52, height: 0.74, weight: 0.56 },
  vibhishana: { ...CAST.ravana, age: 0.6, muscle: 0.65, weight: 0.52, height: 0.78, attractiveness: 0.8 },
  mandodari: { ...CAST.sita, age: 0.54, height: 0.56, weight: 0.44 },
  // The mother of the nāgas, in her own form.
  surasa: { rig: 'mandodari' },
  // Hanumān as his mother knew him: his own rig, made a small child's in child.py.
  child: { rig: 'hanuman' },
  // Lava and Kuśa in Vālmīki's hermitage; and Daśaratha or Janaka.
  boy: { rig: 'lakshmana' },
  king: { rig: 'sage' },
});

const names = Object.keys(CAST).filter((n) => !only.length || only.includes(n));
const rigs = {};
for (const name of names) {
  const of = CAST[name].rig ?? name, cached = join(rigDir, `${of}.glb`);
  rigs[name] = (reuseRigs || of !== name) && existsSync(cached) ? cached : exportRig(of, CAST[of]);
}
// Each figure takes a minute or two on one core: work on three at a time.
if (!rigsOnly) {
  const queue = [...names];
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const n = queue.shift(); await build(n, rigs[n]); } }));
}
