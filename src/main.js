// Sundara: Hanumān's Leap. Boot, world, cast, the fixed-step loop.

import * as THREE from 'three';
import { Household } from './game/household.js';
import { Indoors } from './world/indoors.js';
import { Loose } from './world/loose.js';
import { FarShade } from './render/farshade.js';
import { Clouds } from './render/clouds.js';
import { U, lighting, setHour, setClock, gloom } from './render/look.js';
import { makeSky, makeSurround } from './render/sky.js';
import { pores, makeMaterials } from './render/paint.js';
import { portraits } from './render/canopy.js';
import { TREE_TYPES } from './world/nature.js';
import { lendShapes, lendTo } from './render/lean.js';
import { Post } from './render/post.js';
import { Cover, Shrubs } from './world/cover.js';
import { Meadow } from './world/meadow.js';
import { makeWater, bakeHeightTexture, waveHeight, rippleSheet } from './render/water.js';
import { buildTerrain, heightAt, landAt, normalAt } from './world/terrain.js';
import { buildWorld, buildMoatWater } from './world/lanka.js';
import { loadAssets, loadLandFile, assets } from './world/assets.js';
import { treeRange } from './world/nature.js';
import { Input } from './core/input.js';
import { clamp, damp, smoothstep } from './core/math.js';
import { Motor } from './player/motor.js';
import { ChaseCam } from './player/camera.js';
import { Character, Tail, furMaterial, loadGLB, WOUNDS_ON } from './player/character.js';
import { Opening } from './game/film.js';
import { AIR, Particles, makeFlecks } from './fx/particles.js';
import { Audio } from './audio/audio.js';
import { Hud } from './ui/hud.js';
import { Cast } from './game/npcs.js';
import { Combat, BLOWS, spinOf } from './game/combat.js';
import { Might } from './game/might.js';
import { Scenes } from './game/scenes.js';
import { Archery } from './game/archery.js';
import { Trail } from './fx/trail.js';
import { Streaks } from './fx/streak.js';
import { gauge } from './player/shape.js';
import { Blood } from './fx/blood.js';
import { Fire } from './game/fire.js';
import { Rings, Mainaka, Surasa, Simhika } from './game/setpieces.js';
import { Story, CHAPTERS, OPEN, CORE, peopleOf, indexOf } from './game/story.js';
import { Deeds } from './game/deeds.js';
import { Dialogue } from './game/dialogue.js';
import { Contact } from './game/contact.js';
import { Footing } from './fx/footing.js';
import { Prints } from './fx/prints.js';
import { Weather } from './world/weather.js';
import { Finisher } from './game/finisher.js';
import { Life } from './game/life.js';
import { Folk } from './game/folk.js';
import { loadCreatures } from './world/creatures.js';
import { Waters } from './game/waters.js';
import { loadWaterlife } from './world/waterlife.js';

const canvas = document.getElementById('game');
const hud = new Hud(document.getElementById('ui'));
const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches;
// `ratio` caps the device pixel ratio; `minScale` is how far the automatic
// resolution may drop below it to hold the frame rate.
const QUALITY = {
  high: { ratio: 1.5, shadow: 2048, wide: 2048, terrain: 1, samples: 4, mirror: 20, minScale: 0.6, trees: 240, detail: 170, cover: { reach: 54, density: 1 }, meadow: { reach: 24, each: 50 } },
  medium: { ratio: 1.25, shadow: 1536, wide: 2048, terrain: 0.75, samples: 2, mirror: 14, minScale: 0.55, trees: 130, detail: 95, cover: { reach: 36, density: 0.7 }, meadow: { reach: 15, each: 42 } },
  low: { ratio: 1, shadow: 1024, wide: 1024, terrain: 0.5, samples: 0, mirror: 0, minScale: 0.5, trees: 64, detail: 70, cover: null },
};
const TIERS = ['low', 'medium', 'high'];
/** How many drops hang in the air, and how many break on the ground. */
const FALL = { high: { drops: 5200, splashes: 700 }, medium: { drops: 3000, splashes: 380 }, low: { drops: 1500, splashes: 160 } };
const FLAMES = { low: 0.4, medium: 0.7, high: 1 };

// 'auto' (the default) guesses a tier from what the device says about
// itself, then moves it up or down from the measured frame time in play.
function deviceTier() {
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* no WebGL info: judge by the rest */ }
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  const px = screen.width * screen.height * Math.min(devicePixelRatio, 2) ** 2;
  const weak = /SwiftShader|llvmpipe|Software|Mali-[T4]|Mali-G[57]\d|Adreno \(TM\) [3-6]\d\d|PowerVR|Intel.*(HD Graphics|UHD Graphics [56]\d\d)|GMA/i;
  const strong = /RTX|GTX 1[06-9]\d0|RX [5-9]\d\d\d|Radeon Pro|Apple M\d (Pro|Max|Ultra)|Apple M[3-9]/i;
  let tier = 1;
  if (strong.test(gpu)) tier = 2;
  if (weak.test(gpu) || cores <= 4 || mem <= 4) tier = 0;
  if (coarse) tier = Math.min(tier, cores >= 8 && mem >= 6 && !weak.test(gpu) ? 1 : 0);
  if (px > 9e6 && tier === 2) tier = 1; // a 5K panel at full ratio costs as much as a weaker GPU
  return { tier: TIERS[tier], gpu, cores, mem };
}

let qualitySetting = params.get('q') || localStorage.getItem('sundara.quality') || 'auto';
if (qualitySetting !== 'auto' && !QUALITY[qualitySetting]) qualitySetting = 'auto';
const auto = qualitySetting === 'auto' && !params.has('fixed');
const device = qualitySetting === 'auto' ? deviceTier() : null;
let qualityName = device ? device.tier : qualitySetting;
let Qs = QUALITY[qualityName];
if (device) console.info('graphics: auto →', qualityName, device);

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
// How far the story has been opened: kept as a chapter's name, since chapters
// have been added between the others. Older saves counted along older lists.
const WAS = ['sun', 'pampa', 'crown', 'mahendra', 'leap', 'island', 'night', 'sita', 'havoc', 'fire', 'home', 'bridge', 'gate', 'herbs', 'ayodhya'];
const reached = () => {
  const id = localStorage.getItem('sundara.reach');
  if (id && indexOf(id) >= 0) return indexOf(id);
  const v = localStorage.getItem('sundara.open'), old = Number(localStorage.getItem('sundara.unlocked') || 0);
  const at = v != null ? Number(v) : old > 0 ? old + 3 : -1;
  if (!(at >= 0)) return -1;
  // All of it finished, as it then was: on to what has been added after.
  if (localStorage.getItem('sundara.done') === '1' && localStorage.getItem('sundara.reach') == null) return Math.min(indexOf('ayodhya') + 1, CHAPTERS.length - 1);
  return indexOf(WAS[Math.min(at, WAS.length - 1)]);
};
const unlocked = () => Math.max(0, reached());
const mayPlay = (i) => i >= 0 && i < CHAPTERS.length && i <= Math.max(unlocked(), OPEN);
const mayRoam = () => unlocked() > 0; // once any chapter has been finished

let startChapter = null;
hud.title({ onPlay: (i) => { startChapter = i; g.input?.lockMouse(); tryStart(); }, chapters: CHAPTERS, mayPlay, mayRoam: mayRoam() });

// ------------------------------------------------------------------ boot
const g = { hud, flags: {}, sizes: [1], hour: 0.3, hourTarget: 0.3, hourRate: 0, ev: {}, pressed: {}, flash: 0, seen: 0, dt: 1 / 60 };
let ready = false;

async function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Qs.ratio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  g.renderer = renderer;
  const scene = (g.scene = new THREE.Scene());
  const camera = (g.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.25, 14000));
  const post = (g.post = new Post(renderer, { samples: Qs.samples, shade: qualityName !== 'low' }));

  // The device took the graphics away and has given them back empty.
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());

  // Characters load while the world builds.
  lendTo(renderer, qualityName === 'low' ? 1024 : 4096);
  const base = import.meta.env.BASE_URL + 'characters/';
  // Only those the coming chapter needs are waited for; the rest follow while it is played.
  const asked = params.get('chapter') ?? localStorage.getItem('sundara.last'), next = CHAPTERS[asked == null ? unlocked() : Math.max(0, Number.isNaN(Number(asked)) ? indexOf(asked) : Number(asked) - 1)] ?? CHAPTERS[0];
  const kinds = ['hanuman', ...peopleOf(next)];
  const models = {};
  const modelsReady = Promise.all(kinds.map((k) => loadGLB(base + k + '.glb').then((m) => (models[k] = m), (e) => { console.warn(`No ${k} model:`, e?.message || e); models[k] = null; })));

  // So do the city's pieces and textures; the world waits for those.
  const landReady = loadLandFile(import.meta.env.BASE_URL);
  const beastsReady = loadCreatures(import.meta.env.BASE_URL + 'world/animals.glb');
  const swimmersReady = loadWaterlife(import.meta.env.BASE_URL + 'world/waterlife.glb');
  const worldReady = loadAssets(import.meta.env.BASE_URL, { half: qualityName === 'low' });
  treeRange.near = Qs.trees;
  U.uMirror.value = Qs.mirror;

  hud.progress(0.05, 'Painting the sky…');
  await nextFrame();
  const sky = makeSky();
  scene.add(sky);

  hud.progress(0.12, 'Raising Trikuta and Mahendra…');
  await nextFrame();
  await landReady;
  pores.on = qualityName !== 'low';
  scene.add((g.terrain = buildTerrain(Qs.terrain)));

  hud.progress(0.3, 'Building Lanka…');
  await nextFrame();
  await worldReady;
  const mats = (g.mats = makeMaterials(assets));
  mats.cards(portraits(renderer, assets, [...Object.keys(TREE_TYPES), 'bush']));
  const world = (g.world = buildWorld(mats));
  scene.add(world.group);
  g.P = world.places;

  if (Qs.cover) scene.add((g.cover = new Cover(mats, world.bare, Qs.cover)).group);
  scene.add((g.shrubs = new Shrubs(mats, world.bare, { reach: Qs.cover?.reach ?? 0, far: Qs.trees > 100 ? 460 : 330 })).group);

  if (Qs.meadow) scene.add((g.meadow = new Meadow(world.bare, (x, z, y) => world.collider.floorAt(x, z, y), Qs.meadow)).mesh);

  hud.progress(0.62, 'Filling the ocean…');
  await nextFrame();
  const heightTex = bakeHeightTexture(coarse ? 512 : 768);
  const ocean = makeWater({ seg: qualityName === 'low' ? 130 : 190, level: 0, heightTex });
  scene.add(ocean);
  post.composite.uniforms.tSpark.value = rippleSheet();
  // A calm far sea out to the horizon, under the near waves.
  const farSea = makeWater({ level: -1.2, size: 40000, seg: 80, amp: 0, heightTex, hole: 1720 });
  farSea.renderOrder = -1;
  scene.add((g.farSea = farSea));
  scene.add(buildMoatWater(world.moats, world.pools, (geo, y) => {
    const m = makeWater({ level: y, size: 1, seg: 1, heightTex, still: true });
    m.geometry.dispose();
    m.geometry = geo;
    return m;
  }));
  world.swell = (x, z) => waveHeight(x, z, U.uTime.value);

  hud.progress(0.72, 'Mapping the city…');
  await nextFrame();
  hud.buildMap(world);
  lendShapes(world.group.children.filter((o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh).map((o) => o.geometry));

  // Light.
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Qs.shadow, Qs.shadow);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 900;
  scene.add(hemi, sun, sun.target);
  g.far = new FarShade(scene, Qs.wide);
  g.clouds = new Clouds(renderer, qualityName === 'low' ? 640 : 1024, qualityName === 'low' ? 22 : 40);
  g.lights = { hemi, sun };
  g.indoors = new Indoors(world.places, world.glows);
  g.loose = new Loose(world.loose, world.hung, world, g.mats, scene);

  // Image-based light from the painted sky, for gold and water.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = makeSky();
  envSky.material = sky.material;
  envScene.add(envSky, makeSurround());
  g.refreshEnv = (all = true) => {
    if (all) g.clouds.update(camera.position, true);
    g.envT = 0;
    g.env?.dispose();
    g.env = pmrem.fromScene(envScene, 0, 0.1, 20000);
    scene.environment = g.env.texture;
    g.envHour = g.hour; g.envOver = gloom.k;
    (g.envSun ??= new THREE.Vector3()).copy(U.uSunDir.value);
  };
  scene.environmentIntensity = 0.3;

  hud.progress(0.8, 'Waking Hanumān…');
  await modelsReady;
  const missing = kinds.filter((k) => !models[k]);
  g.missing = missing;

  // The player.
  const m = (g.m = new Motor(world));
  m.place(g.P.mahendra.clone(), 0);
  const cam = (g.cam = new ChaseCam(camera, world.collider));
  const hero = (g.hero = { char: null, tail: null });
  if (models.hanuman) {
    hero.char = new Character(models.hanuman, 'hanuman');
    hero.char.root.rotation.order = 'YXZ';
    scene.add(hero.char.root);
    hero.tail = hero.char.tail;
  } else {
    hero.tail = new Tail(furMaterial(0xdc9a62));
  }
  scene.add(hero.tail.mesh);
  hero.tailMat = hero.tail.mesh.material;
  // He has other bodies than his own: the child he was, and a mendicant's when
  // he goes disguised. Each is moved by everything that moves him.
  const self = { ...hero };
  hero.wear = (kind) => {
    if ((kind ?? null) === (hero.worn ?? null)) return;
    const gltf = kind && models[kind];
    if (kind && !gltf) return;
    if (hero.worn) { scene.remove(hero.char.root); if (hero.tail !== self.tail) scene.remove(hero.tail.mesh); hero.char.dispose(); }
    hero.worn = gltf ? kind : null;
    if (gltf) {
      hero.char = new Character(gltf, kind);
      hero.char.root.rotation.order = 'YXZ';
      scene.add(hero.char.root);
      hero.tail = hero.char.tail ?? self.tail;
      if (hero.char.tail) scene.add(hero.tail.mesh);
    } else { hero.char = self.char; hero.tail = self.tail; }
    hero.tailMat = hero.tail.mesh.material;
    if (self.char) self.char.root.visible = !gltf;
    self.tail.mesh.visible = !gltf;
    hero.tailless = !!gltf && !hero.char.tail; // a holy man has none
    hero.tail.init = false;
    soaked.mats = null;
    cam.cut = true;
  };

  g.fx = new Particles(coarse ? 3000 : 6000);
  scene.add(g.fx.mesh);
  const flecks = makeFlecks(coarse ? 400 : 900);
  scene.add(flecks);
  g.flecks = flecks;
  g.audio = new Audio();
  g.cast = new Cast(g, models);
  // Figures that only some places need are fetched when they are first wanted.
  const coming = {};
  g.fetch = (list) => Promise.all(list.map((k) => (models[k] ? null : (coming[k] ??= loadGLB(base + k + '.glb').then((m) => (models[k] = m), (e) => { console.warn(`No ${k} model:`, e?.message || e); models[k] = null; delete coming[k]; })))));
  const lie = (x, z, y) => (g.world.collider.floorAt(x, z, y + 0.3) > heightAt(x, z) + 0.05 ? UP : normalAt(x, z));
  g.footing = new Footing(scene, footing, lie);
  g.deeds = new Deeds(g);
  g.household = new Household(g);
  g.combat = new Combat(g, new Blood(scene, g.fx, footing, lie));
  if (coarse) g.combat.blood.share = 0.5;
  g.might = new Might(g);
  g.prints = new Prints(g);
  g.weather = new Weather(g, FALL[qualityName]);
  g.film = new Scenes(g);
  g.finisher = new Finisher(g);
  g.bow = new Archery(g);
  g.streaks = new Streaks(scene, g.fx.mesh.layers.mask === 1 ? 0 : Math.log2(g.fx.mesh.layers.mask));
  g.trail = new Trail(scene, g.fx.mesh.layers.mask === 1 ? 0 : Math.log2(g.fx.mesh.layers.mask));
  g.sweep = localStorage.getItem('sundara.sweep') !== '0'; // motion blur
  await beastsReady;
  g.life = new Life(g, qualityName);
  g.contact = new Contact(g);
  g.folk = new Folk(g, qualityName);
  await swimmersReady;
  g.waters = new Waters(g, qualityName);
  g.fire = new Fire(g);
  g.fire.share = FLAMES[qualityName] * (coarse ? 0.75 : 1);
  g.rings = new Rings(scene);
  g.mainaka = new Mainaka(scene);
  g.surasa = new Surasa(scene);
  g.simhika = new Simhika(scene);
  g.input = new Input(canvas, document.getElementById('ui'));
  g.input.onUnlock = () => { if (playing && !paused && !mapOpen && !choosing) setPaused(true); };
  if (coarse) hud.enableTouch(g.input);

  // Story hooks.
  g.story = new Story(g);
  g.dialogue = new Dialogue(g, hud);
  g.opening = new Opening(g);
  g.talk = (script, cast = {}, done = null, opts) => g.dialogue.start(script, cast, done, opts);
  // Choices made in conversation are remembered between visits.
  const KEEP = ['resolve', 'mainaka', 'mandodari', 'trust', 'carry', 'jewel', 'havoc'];
  try { Object.assign(g.flags, JSON.parse(localStorage.getItem('sundara.flags') || '{}')); } catch { /* fresh */ }
  g.saveFlags = () => localStorage.setItem('sundara.flags', JSON.stringify(Object.fromEntries(KEEP.filter((k) => k in g.flags).map((k) => [k, g.flags[k]]))));
  g.goal = (text, sub = '', target = null, label = '') => {
    const c = g.story.chapter;
    hud.objective(g.story.index < 0 ? c.title : `${g.story.index + 1} · ${c.title}`, text, sub);
    g.goalTarget = target;
    g.goalLabel = label;
  };
  g.objectiveSub = (t) => { const e = hud.obj.querySelector('.sub'); if (e.textContent !== t) e.textContent = t; };
  g.say = (text, who, time) => hud.say(text, who, time);
  // The teller's voice: he waits his turn, and falls silent when cut short.
  const aloud = (who, text) => { const v = g.audio.voice.say(who, text, g.hero.worn === 'child'); telling = v; return v; };
  let telling = null, titled = 0;
  hud.busy = () => g.dialogue.active || (g.audio.voice.speaking && g.audio.voice.now !== telling) || (telling && !telling.over);
  hud.tell = (n) => aloud(n.who, n.text);
  hud.hushed = () => { clearTimeout(titled); if (telling && !telling.over) g.audio.voice.stop(); telling = null; };
  hud.told = (line) => { clearTimeout(titled); if (line) titled = setTimeout(() => { if (!g.dialogue.active && !g.audio.voice.speaking) aloud('', line); }, 900); };
  g.setHour = (h, rate = 0) => { g.hourTarget = h; g.hourRate = rate; if (!rate) g.hour = h; };
  // A chapter is finished: some run straight into the next; after the others he
  // may go on, or stay and wander.
  g.next = () => {
    const i = g.story.index;
    if (g.story.waiting || choosing || i < 0) return;
    g.unlock(Math.min(i + 1, CHAPTERS.length - 1));
    if (i === CHAPTERS.length - 1) localStorage.setItem('sundara.done', '1');
    if (CHAPTERS[i].flows) g.story.begin(i + 1, true);
    else finished(i);
  };
  g.order = CHAPTERS.map((c) => c.id);
  g.finished = () => localStorage.getItem('sundara.done') === '1';
  g.unlocked = unlocked;
  g.unlock = (i) => {
    localStorage.setItem('sundara.reach', CHAPTERS[Math.max(i, unlocked())].id);
    localStorage.setItem('sundara.last', CHAPTERS[g.story.index]?.id ?? '');
  };
  g.fail = (msg) => {
    if (g.failing) return;
    g.failing = true;
    g.audio.sting('lose');
    hud.fadeTo(true);
    hud.setStrip(msg);
    setTimeout(() => { g.story.retry(); g.failing = false; hud.fadeTo(false); }, 900);
  };

  g.setHour(0.12);
  applyLight();
  g.refreshEnv();

  // Warm up shaders so the first frame of play doesn't hitch.
  hud.progress(0.92, 'Mixing paint…');
  await nextFrame();
  camera.position.set(g.P.mahendra.x + 60, g.P.mahendra.y + 30, g.P.mahendra.z + 90);
  camera.lookAt(g.P.mahendra);
  resize();
  // One of each figure, briefly in view, so their shaders (and the near
  // trees') are ready before they first appear in play.
  const warm = [];
  for (const k of kinds) {
    if (!models[k] || k === 'hanuman') continue;
    const c = new Character(models[k], k);
    c.root.position.copy(camera.position).add(new THREE.Vector3(0, -1, -4).applyQuaternion(camera.quaternion));
    scene.add(c.root);
    warm.push(c);
  }
  world.forest?.traverse((o) => { if (o.isInstancedMesh) o.userData.wasVisible = o.visible, (o.visible = true); });
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
  post.render(scene, camera);
  for (const c of warm) { scene.remove(c.root); c.dispose(); }
  world.forest?.traverse((o) => { if (o.isInstancedMesh) o.visible = o.userData.wasVisible; });

  hud.progress(1, '');
  g.notice = () => {
    if (!missing.length) return;
    hud.showNotice(`The character models (${missing.join(', ')}) haven’t been generated yet. Run <kbd>npm run characters</kbd> once, then reload. Until then the story plays without ${missing.includes('hanuman') ? 'a body for Hanumān (only his tail) and ' : ''}the missing cast.`);
    setTimeout(() => hud.showNotice(''), 14000);
  };
  ready = true;
  hud.ready(unlocked() > 0 ? 'Continue' : 'Begin');
  addEventListener('resize', resize);
  if (params.has('chapter')) { const c = params.get('chapter'); startChapter = c === 'roam' ? c : Number.isNaN(Number(c)) ? Math.max(0, indexOf(c)) : Number(c) - 1; }
  tryStart();
  requestAnimationFrame(frame);
  (async () => { for (const k of CORE) await g.fetch([k]); })();
}

function resize() {
  const w = innerWidth, h = innerHeight;
  g.renderer.setSize(w, h, false);
  g.camera.aspect = w / h;
  g.camera.updateProjectionMatrix();
  // Post applies the pixel ratio and its own render scale itself.
  g.post.setSize(w, h);
}

// Automatic resolution: when frames run long, render the scene at a lower
// scale (the composite upsamples to the canvas); when there is headroom for
// a while, climb back. A drop holds off any climb for a few seconds so it
// does not oscillate around a vsync limit. On 'auto', a device still slow at
// the lowest scale drops a tier (shadows, anti-aliasing, pixel ratio), and
// one with lots of room at full scale for a long while climbs a tier, but
// never back up to a tier it has already dropped from.
const adapt = { t: 0, n: 0, sum: 0, good: 0, hold: 0, slow: 0, fast: 0, ceiling: 2 };
function adaptResolution(dt) {
  if (params.has('fixed')) return;
  adapt.t += dt; adapt.sum += dt; adapt.n++;
  adapt.hold = Math.max(0, adapt.hold - dt);
  if (adapt.t < 1) return;
  const ms = (adapt.sum / adapt.n) * 1000;
  adapt.t = adapt.sum = adapt.n = 0;
  const post = g.post;
  let scale = post.scale;
  if (ms > 22 && scale > Qs.minScale) {
    scale = Math.max(Qs.minScale, scale * (ms > 40 ? 0.75 : 0.88));
    adapt.good = 0; adapt.hold = 6;
  } else if (ms < 17.6 && scale < 1 && !adapt.hold) {
    if (++adapt.good >= 3) { scale = Math.min(1, scale * 1.08); adapt.good = 0; }
  } else adapt.good = 0;
  if (scale !== post.scale) { post.scale = scale; resize(); }
  if (!auto) return;
  const i = TIERS.indexOf(qualityName);
  adapt.slow = ms > 24 && scale <= Qs.minScale + 1e-3 ? adapt.slow + 1 : 0;
  adapt.fast = ms < 12 && scale >= 1 ? adapt.fast + 1 : 0;
  if (adapt.slow >= 3 && i > 0) { adapt.ceiling = i - 1; setTier(TIERS[i - 1]); }
  else if (adapt.fast >= 15 && i < adapt.ceiling) setTier(TIERS[i + 1]);
}

// Apply a tier to the running game. Terrain density is fixed at boot; the
// rest changes live.
g.setTier = setTier;
Object.defineProperty(g, 'tier', { get: () => qualityName });
let shadowBeat = 0;
function setTier(name) {
  qualityName = name;
  Qs = QUALITY[name];
  treeRange.near = Qs.trees;
  U.uMirror.value = Qs.mirror;
  g.cover?.setOptions(Qs.cover ?? { reach: 0, density: 0 });
  if (g.shrubs?.near) g.shrubs.uReach.value = Qs.cover?.reach ?? 0;
  adapt.slow = adapt.fast = adapt.good = 0; adapt.hold = 6;
  const { renderer, post, lights } = g;
  renderer.setPixelRatio(Math.min(devicePixelRatio, Qs.ratio));
  const sh = lights.sun.shadow;
  if (sh.mapSize.x !== Qs.shadow) {
    sh.mapSize.set(Qs.shadow, Qs.shadow);
    sh.map?.dispose(); sh.map = null;
  }
  if (g.meadow) { g.meadow.on = !!Qs.meadow; if (Qs.meadow) g.meadow.uReach.value = Math.min(Qs.meadow.reach, g.meadow.R * 3); }
  g.far.setSize(Qs.wide);
  g.life?.setTier(name);
  if (g.fire) g.fire.share = FLAMES[name] * (coarse ? 0.75 : 1);
  g.weather?.tier(FALL[name]);
  g.waters?.setTier(name);
  g.folk?.setTier(name);
  post.setSamples(Qs.samples);
  post.shade = name !== 'low';
  post.scale = 1;
  resize();
  if (paused) hud.showPause(true, pauseState());
}

let playing = false, paused = false;
// A browser gives no sound before the first touch: the music waits for it, not for the game.
for (const e of ['click', 'keydown', 'touchend']) addEventListener(e, () => { if (!playing && g.audio && !g.audio.ctx) { g.audio.music('dawn'); g.audio.start(); } });
function tryStart() {
  if (!ready || startChapter == null) return;
  let to = startChapter;
  startChapter = null;
  hud.hideTitle();
  g.audio.start();
  playing = true;
  hud.layer.classList.add('on');
  g.notice();
  // Going on from where he left off.
  if (to === 'go') { const i = indexOf(localStorage.getItem('sundara.last')); to = i >= 0 ? i : unlocked(); }
  g.story.begin(typeof to === 'number' ? clamp(to, 0, CHAPTERS.length - 1) : to);
}

// The end of a chapter: what now?
let choosing = false;
function finished(i) {
  choosing = true;
  g.audio.sting('win');
  g.hud.clearSay();
  document.exitPointerLock?.();
  g.input.clearAll();
  const next = CHAPTERS[i + 1];
  if (CHAPTERS[i].close) hud.told(CHAPTERS[i].close);
  hud.showDone({ title: CHAPTERS[i].title, end: CHAPTERS[i].close ?? '', next: next && `${i + 2}. ${next.title}` }, (a) => {
    choosing = false;
    hud.showDone(null);
    g.input.clearAll();
    g.input.lockMouse();
    if (a === 'next') g.story.begin(i + 1);
    else if (a === 'again') g.story.begin(i);
    else g.story.begin('roam', true);
  });
}

// The full map stops the game while it is open, like the pause menu.
let mapOpen = false;
function setMap(v) {
  if (v === mapOpen || !playing || choosing) return;
  mapOpen = v;
  if (v) { setPaused(false); document.exitPointerLock?.(); }
  hud.showBigMap(v, g.m.pos);
  g.input.clearAll();
  if (!v) g.input.lockMouse();
}
hud.onMap = () => setMap(!mapOpen);
const roaming = () => g.story?.id === 'roam' && g.wander;
hud.onTravel = (pl) => { if (!roaming() || g.wander.fightOn) return; setMap(false); hud.fadeTo(true); setTimeout(() => { if (g.wander.course) g.wander.quit(); g.wander.goTo(pl); hud.fadeTo(false); }, 600); };

hud.onPause = (a, el) => {
  if (a === 'resume') { setPaused(false); g.input.lockMouse(); }
  if (a === 'map') setMap(true);
  if (a === 'music') { g.audio.setMusic(!g.audio.musicOn); hud.showPause(true, pauseState()); }
  if (a === 'voice') { g.audio.setVoice(!g.audio.voice.on); hud.showPause(true, pauseState()); }
  if (a === 'sound') { g.audio.setOn(!g.audio.on); hud.showPause(true, pauseState()); }
  if (a === 'sens') {
    const steps = [0.5, 0.75, 1, 1.25, 1.5, 2];
    g.input.sens = steps[(steps.indexOf(g.input.sens) + 1) % steps.length] ?? 1;
    localStorage.setItem('sundara.sens', String(g.input.sens));
    hud.showPause(true, pauseState());
  }
  if (a === 'blood') { const on = !g.combat.blood.on; WOUNDS_ON.on = on; g.combat.blood.set(on); for (const n of [g.hero, ...g.cast.list]) n.char?.bleed?.(1); hud.showPause(true, pauseState()); }
  if (a === 'sweep') { g.sweep = !g.sweep; localStorage.setItem('sundara.sweep', g.sweep ? '1' : '0'); hud.showPause(true, pauseState()); }
  if (a === 'invert') {
    g.input.invertY = !g.input.invertY;
    localStorage.setItem('sundara.invertY', g.input.invertY ? '1' : '0');
    hud.showPause(true, pauseState());
  }
  if (a === 'quality') {
    const order = ['auto', 'high', 'medium', 'low'];
    localStorage.setItem('sundara.quality', order[(order.indexOf(qualitySetting) + 1) % order.length]);
    location.reload();
  }
  const go = (to) => { setPaused(false); g.input.lockMouse(); g.story.begin(to); };
  if (a === 'restart') go(g.story.index < 0 ? 'roam' : g.story.index);
  if (a === 'chapter') { const i = Number(el.dataset.i); if (mayPlay(i)) go(i); }
  if (a === 'prev' || a === 'next') { const i = (g.story.index < 0 ? OPEN : g.story.index) + (a === 'next' ? 1 : -1); if (mayPlay(i)) go(i); }
  if (a === 'roam' && mayRoam()) go('roam');
  if (a === 'sky') { const k = ['changing', 'clear', 'cloudy', 'drizzle', 'rain', 'storm', 'snow']; g.wander.sky(k[(k.indexOf(g.wander.wish) + 1) % k.length]); hud.showPause(true, pauseState()); }
  if (a === 'hour') { setPaused(false); g.input.lockMouse(); g.story.now.wait?.(g, el.dataset.h); }
  if (a === 'title') location.reload();
};
const pauseState = () => ({ sky: g.wander?.wish, index: g.story.index, chapters: CHAPTERS, mayPlay, mayRoam: mayRoam(), blood: g.combat.blood.on, sweep: g.sweep, sound: g.audio.on, music: g.audio.musicOn, voice: g.audio.voice.on, sens: g.input.sens, invertY: g.input.invertY, quality: qualitySetting === 'auto' ? `auto (${qualityName})` : qualitySetting });
function setPaused(v) {
  if (v === paused) return;
  paused = v;
  hud.showPause(v, pauseState());
  g.audio.voice.hold(v);
  if (v) document.exitPointerLock?.();
  g.input.clearAll();
}

// ------------------------------------------------------------------ light
function applyLight() {
  // In a chapter the story sets the hour; in the open world the clock runs.
  if (g.clock != null) { setClock(g.clock); g.hour = g.hourTarget = lighting.hour; } else setHour(g.hour);
  const { hemi, sun } = g.lights;
  hemi.color.copy(lighting.hemiSky);
  hemi.groundColor.copy(lighting.hemiGround);
  hemi.intensity = lighting.ambient * Math.PI * 0.55;
  sun.color.copy(lighting.keyColor);
  sun.intensity = Math.PI * 0.46;
}

// ------------------------------------------------------------------ loop
const STEP = 1 / 60;
let acc = 0, last = performance.now(), mapT = 0;
const prev = new THREE.Vector3();
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _a = new THREE.Vector3(), _t = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  U.uTime.value += dt;
  const I = g.input;
  I.poll(dt);
  if (choosing) I.consume();
  if (I.pressed.map && playing && !paused) { setMap(!mapOpen); I.consume(); }
  if (I.pressed.pause && playing) { if (mapOpen) setMap(false); else setPaused(!paused); I.consume(); }
  if (mapOpen) hud.drawBigMap(g.m.pos, g.m.heading, g.target, g.fire.count ? g.fire.burning : null, roaming() ? g.wander : null);
  if (playing && !paused && !mapOpen && !choosing) tick(dt);
  else I.consume();
  render(dt);
  if (ready && !document.hidden) adaptResolution(dt);
}

function tick(dt) {
  const I = g.input, m = g.m, cam = g.cam;
  // A heavy blow is felt: for a few frames everything all but stops.
  const real = dt;
  dt *= g.might.pace(real);
  if (g.combat.slow > 0) { g.combat.slow -= dt; dt *= 0.07; }
  g.dt = dt; g.real = real;
  g.fighting = !g.dialogue.active && (m.mode === 'ground' || m.mode === 'air') && g.combat.foes().some((n) => n.pos.distanceTo(m.pos) < 26 * m.size);
  I.fighting = g.fighting || g.bow.on; // the right button strikes
  cam.battle = g.fighting && !g.bow.on && g.combat.foes().length > 2;
  hud.setPrompt('');
  // Size, face, restart.
  if (I.pressed.size) {
    if (g.sizes.length > 1) {
      const i = g.sizes.findIndex((s) => Math.abs(s - m.sizeTarget) < 0.05);
      const next = g.sizes[(i + 1) % g.sizes.length];
      if (m.mode !== 'fly' && !m.roomFor(next)) hud.setStrip('There is no room here to grow.');
      else { m.sizeTarget = next; g.audio.play('whip', 0.5, next < 1 ? 1.6 : 0.6); }
    } else hud.setStrip('Not now: this is no moment to change size.');
  }
  if (I.pressed.face && g.target) cam.faceTo(g.target, m.pos);
  if (I.pressed.restart) { g.story.retry(); }

  // Someone to talk to: walk up to them and press F.
  if (!g.dialogue.active && (m.mode === 'ground' || m.mode === 'swim') && !m.locked) {
    let near = null, nd = 1e9;
    for (const n of [...g.cast.list, ...g.folk.talkers]) {
      if (!(n.talk || n.look) || n.behave === 'flung' || n.behave === 'down') continue;
      const d = n.pos.distanceTo(m.pos);
      if (d < 3.6 * Math.max(1, n.scale, m.size) && d < nd) { nd = d; near = n; }
    }
    if (near) {
      if (near.look) hud.setPrompt(`${coarse ? 'Mace button:' : '<kbd>F</kbd>'} ${near.looked ? 'Look again' : 'Look closer'}`);
      else hud.setPrompt(`${coarse ? 'Mace button:' : '<kbd>F</kbd>'} Talk to ${near.o?.stall ? 'the ' + { fruitstand: 'fruit seller', spices: 'spice seller', clothstand: 'cloth seller', potstand: 'potter', brassstand: 'brazier' }[near.o.stall] : near.o ? 'the ' + (near.o.kind === 'vanara' ? near.name : near.name.toLowerCase()) : near.name || 'them'}`);
      if (I.pressed.act) {
        const script = (near.look ?? near.talk)(g);
        if (script) { I.pressed.act = false; g.talk(script, near.look ? {} : { [near.name]: near }); }
      }
    } else if (m.mode === 'ground' && m.speed < 3) {
      const a = g.life.beside(m);
      if (a) {
        hud.setPrompt(`${coarse ? 'Mace button:' : '<kbd>F</kbd>'} ${a.kind === 'elephant' ? 'Greet the elephant' : a.young ? 'Stroke the calf' : a.kind === 'goat' ? 'Stroke the goat' : 'Stroke the cow'}`);
        if (I.pressed.act) { I.pressed.act = false; g.life.greet(a); }
      }
    }
  }

  const tapped = I.pressed.act;
  g.bow.update(dt, I);
  // Physics at a fixed 60 Hz.
  acc += dt;
  g.ev = {};
  g.setEv = null;
  g.ringPassed = false;
  g.pressed = { ...I.pressed };
  if (g.bow.on) g.pressed.act = tapped;
  const intent = { move: I.move, camYaw: cam.yaw, camPitch: cam.pitch, held: I.held, pressed: I.pressed, released: I.released };
  let first = true;
  if (I.pressed.act || I.pressed.heavy || !m.blow) g.combat.aim(I.move, cam.yaw);
  while (acc >= STEP) {
    acc -= STEP;
    prev.copy(m.pos);
    m.step(STEP, intent);
    for (const e of m.events) g.ev[e.name] = Math.max(g.ev[e.name] || 0, e.k);
    if (first) { I.consume(); first = false; }
    // Set pieces.
    g.mainaka.update(STEP, m, g.fx);
    const se = g.surasa.update(STEP, m, prev, U.uTime.value);
    const sh = g.simhika.update(STEP, m, g.fx);
    g.setEv = se || sh || g.setEv;
    if (g.rings.update(STEP, prev, m.pos, U.uTime.value)) {
      g.ringPassed = true;
      g.audio.chime(g.rings.next);
      g.fx.burst('spark', m.pos, 30, 14, 0.8, 0.3, 1);
    }
  }
  if (first) I.consume();

  g.dialogue.update(dt, { move: I.move, pressed: g.pressed });

  // Story first, so it can set the target and hour.
  g.target = null;
  g.targetLabel = '';
  g.story.update(dt);
  if (!g.target && g.goalTarget) { g.target = g.goalTarget; g.targetLabel = g.goalLabel; }

  // Hour.
  if (g.clock != null) g.clock = (g.clock + (dt * 24) / (g.dayLength ?? 1200)) % 24;
  else if (g.hourRate) g.hour = g.hour + clamp(g.hourTarget - g.hour, -g.hourRate * dt, g.hourRate * dt);
  else g.hour = g.hourTarget;
  g.weather.update(dt);
  applyLight();
  // The sky's own light is dear to work out. After a leap in time it is done at once;
  // while the sun is only moving, however fast, no oftener than about once a second.
  g.envT = (g.envT ?? 9) + dt;
  const lag = Math.max(Math.abs(g.hour - g.envHour) / 0.04, g.clock != null ? U.uSunDir.value.angleTo(g.envSun) / 0.10 : 0);
  const sky = Math.abs(gloom.k - (g.envOver ?? 0));
  if (lag > 12 || sky > 0.5) g.refreshEnv(true); else if ((lag > 1 || sky > 0.04) && g.envT > 0.9) g.refreshEnv();

  // Stealth.
  if (g.stealth && !g.dialogue.active) {
    let rate = 0;
    const night = g.hour > 0.7;
    for (const n of g.cast.list) if (n.kind === 'guard' && !n.peace) rate += n.notice(m.pos, m.size, night);
    g.seen = rate > 0 ? Math.min(1.2, g.seen + rate * dt * 0.9) : Math.max(0, g.seen - dt * 0.3);
    if (g.seen >= 1) { g.seen = 0; g.audio.play('roar', 0.6, 1.3); g.fail('A Rākṣasa guard saw you. Keep to the shadows, and stay small.'); }
  } else g.seen = Math.max(0, g.seen - dt);

  // Fell off the world.
  if (m.pos.y < -80) g.story.retry();

  // Audio for what happened.
  const A = g.audio, ev = g.ev;
  if (ev.catch) { A.play('whip', 0.35 + 0.4 * ev.catch, 0.9 + ev.catch * 0.3); I.rumble(0.3, 50); }
  if (ev.release) A.play('whip', 0.25, 1.4 + ev.release * 0.4);
  const dust = (n, v, r, k) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = r * (0.5 + Math.random() * 0.5); g.fx.spawn('dust', m.pos.x + Math.cos(a) * q, m.pos.y + 0.12 * m.size, m.pos.z + Math.sin(a) * q, Math.cos(a) * v + m.vel.x * k, 0.5 + Math.random() * 0.9, Math.sin(a) * v + m.vel.z * k, 0.7 + Math.random() * 0.7, (0.28 + Math.random() * 0.3) * m.size, 2.2); } };
  if (ev.crash) { A.play('thud', 0.6 + 0.4 * ev.crash, 0.75); A.play('grunt', 0.6, 1.05); cam.shake = 0.9 * ev.crash; I.rumble(ev.crash, 180); dust(24, 6, 0.4 * m.size, 0.1); g.hero.char?.reel.hit(_a.copy(m.vel).setY(0).normalize(), 1.2); }
  if (ev.land) { A.play('thud', 0.3 + ev.land * 0.7, 1.1 - ev.land * 0.3); if (ev.land > 0.5) { cam.shake = ev.land * 0.6; I.rumble(ev.land, 120); } }
  // Dust: off his heels as he digs in, from under him as he lands, and a
  // little at each footfall of a sprint. None from water or wet sand.
  const dry = m.mode === 'ground' && !(m.wade > 0.02) && m.pos.y > 1.4 && !g.indoors.has(m.pos);
  if (dry && ev.land > 0.15) dust(Math.round(6 + 30 * ev.land), 1.5 + 5 * ev.land, 0.35 * m.size, 0.1);
  if (ev.skid) { A.play('scrape', 0.35 + 0.4 * ev.skid, 0.9 + Math.random() * 0.2); if (dry) { dust(10, 1, 0.25 * m.size, 0.5); g.dig = 0.35; } }
  if (g.dig > 0) { g.dig -= dt; if (dry && m.speed > 3) dust(1, 0.6, 0.2 * m.size, 0.45); }
  if (dry && m.speed > 14 * Math.sqrt(m.size)) { g.kick = (g.kick ?? 0) - dt; if (g.kick <= 0) { g.kick = 0.16; dust(2, 0.5, 0.15 * m.size, 0.12); } }
  if (ev.splash) {
    A.play('splash', 0.35 + ev.splash * 0.65, 1.15 - ev.splash * 0.3);
    const y = Math.max(m.waterY, m.pos.y);
    for (let i = 0; i < 26 + 90 * ev.splash; i++) {
      const a = Math.random() * 6.28, r = (0.3 + Math.random() * 0.5) * m.size, v = (1 + 5 * ev.splash) * (0.4 + Math.random());
      g.fx.spawn('splash', m.pos.x + Math.cos(a) * r, y, m.pos.z + Math.sin(a) * r, Math.cos(a) * v * 0.5, v * 1.15 + 1, Math.sin(a) * v * 0.5, 0.5 + 0.5 * ev.splash + Math.random() * 0.3, (0.03 + 0.09 * Math.random() ** 2) * m.size * (1 + ev.splash), 0.5);
    }
  }
  wake(dt);
  g.bow.turn();
  g.combat.update(dt);
  if (m.made) { g.might.began(m.made); m.made = null; }
  g.might.update(dt, real);
  g.finisher.update(dt, real);
  if (ev.strike) A.play('whip', 0.5, ev.strike > 0.9 ? 0.55 : 0.75);
  if (ev.dodge) A.play('whip', 0.25, 1.5);
  if (ev.slam) { A.play('thud', 1, 0.55); cam.shake = 0.9; I.rumble(1, 160); }
  if (ev.burst) { A.play('thud', 0.9, 0.7); cam.shake = 0.5; dust(30, 5, 0.45 * m.size, 0.1); }
  if (ev.leap) { A.play('thud', 0.9, 0.6); cam.shake = 0.5 * ev.leap; }
  if (ev.flight) A.play('conch', 0.5, 1);
  if (ev.zip || ev.spring) A.play('whip', 0.3, 1.8);
  footfalls(A);
  around(dt);
  A.mix({ rain: gloom.rain * (1 - g.weather.snow), open: g.weather.open, gale: (g.weather.gale - 1) * g.weather.open, sea: air.sea, grass: air.grass, night: U.uNight.value, speed: m.speed, flow: m.flow, fire: U.uFire.value,
    // Stillness, then the run, the swing and the fight: the drums follow him.
    drive: clamp(Math.max(m.speed / 42, m.flow * 1.1, g.cast.list.some((n) => n.behave === 'chase' && !n.dead) ? 0.85 : 0, g.seen ?? 0), 0, 1) * (g.stealth ? 0.35 : 1),
    quiet: g.talkingTo || m.locked ? 1 : 0 });

  // The burning tail.
  const tail = g.hero.tail;
  tail.fire = damp(tail.fire, g.tailFire ? 1 : 0, 3, dt);
  g.hero.tailMat.emissive?.setRGB(0.55 * tail.fire, 0.10 * tail.fire, 0.012 * tail.fire);
  if (tail.fire > 0.3) {
    for (let i = Math.floor(tail.n * 0.3); i < tail.n; i++) {
      if (Math.random() < dt * 34) {
        const p = tail.p[i];
        g.fx.spawn('flame', p.x, p.y, p.z, (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.3, (0.22 + 0.3 * Math.random() * (i / tail.n)) * m.size, 0.3);
        if (Math.random() < 0.05) g.fx.spawn('smoke', p.x, p.y + 0.4, p.z, 0, 1.6, 0, 1.6, 0.35 * m.size, 2.2);
      }
    }
    g.fire.touch(tail.tip, 2.5 * m.size);
    g.fire.touch(m.pos, 1.5 * m.size);
  }
  if (g.fire.count > 0) g.fire.update(dt);

  g.deeds.update(dt);
  g.streaks.update(dt, g.camera.position);
  g.cast.update(dt, { player: m.pos, playerSize: m.size, talking: g.dialogue.active, lens: g.camera.position });
  g.household.update();
  drench(dt);
  for (const n of [...g.cast.list, ...g.folk.list]) if (n.char && n.behave !== 'idle' && g.prints.near(n.pos)) g.prints.walk(n.char, n.pos, n.root.scale.x || 1, n.yaw);
  g.prints.update(dt, U.uTime.value);
  g.loose.update(dt, g);
  g.folk.update(dt, { player: m.pos, playerSize: m.size, speed: m.speed, landed: ev.land || 0, talking: g.dialogue.active, time: U.uTime.value });
  g.life.update(dt, { player: m.pos, playerSize: m.size, speed: m.speed, landed: ev.land || 0, talking: g.dialogue.active });
  g.contact.update(dt);
  g.footing.update(g.camera.position, standing(), g.loose.all);

  g.waters.update(dt, { speed: m.speed });

  // Camera.
  g.film.update(dt);
  if (g.film.on) { // a film moves its cars after the people were placed: whoever rides goes with them in the same moment
    for (const n of g.cast.list) if (n.borne && !n.seat && !n.hung && n.root.visible) n.root.position.copy(n.pos), n.root.rotation.set(0, n.yaw, 0);
    for (const b of g.deeds.beasts) b.put();
  }
  g.opening.update(dt, I);
  cam.update(dt, I.takeLook(), I.zoom, m);
  I.zoom = 0;
  g.flash = Math.max(0, g.flash - real * 2.2); // a flash is over in a blink, however slow the moment
}

/** All whose feet are on the ground, to darken it under them. */
const stood = [];
function standing() {
  stood.length = 0;
  const m = g.m;
  if (g.hero.char.root.visible) stood.push({ bones: g.hero.char.bones, pos: m.pos, size: m.size });
  for (const L of [g.cast.list, g.folk.list]) for (const n of L) if (n.root.visible && n.char.bones) stood.push({ bones: n.char.bones, pos: n.pos, size: n.scale });
  return stood;
}

/** What he does to the water he is in: rings, wake, drops, and the sound. */
let kick = 0;
function wake(dt) {
  const m = g.m, hs = Math.hypot(m.vel.x, m.vel.z), rt = Math.sqrt(m.size);
  const inIt = m.wade > 0.03 && m.under < 0.8 * m.size;
  const w = U.uWake.value, d = U.uWakeDir.value;
  w.set(m.pos.x, m.pos.z, m.size, damp(w.w, inIt ? clamp(0.3 + hs / (4 * rt), 0, 1) : 0, 5, dt));
  const go = clamp(hs / (5 * rt), 0, 1);
  if (hs > 0.3) { d.x = m.vel.x / hs; d.y = m.vel.z / hs; }
  d.z = damp(d.z, go, 5, dt);
  kick += dt * (0.6 + go * 1.9);
  if (!inIt || go < 0.12) return;
  const y = m.waterY + 0.03;
  const swim = m.mode === 'swim';
  if (Math.random() < dt * 34 * go) {
    const s = Math.random() < 0.5 ? -1 : 1, b = swim ? (Math.random() < 0.6 ? -0.85 : 0.75) * m.size : 0.1 * m.size;
    g.fx.spawn('splash', m.pos.x + d.x * b - d.y * s * 0.3 * m.size, y, m.pos.z + d.y * b + d.x * s * 0.3 * m.size,
      m.vel.x * 0.5 + (Math.random() - 0.5) * 1.6, 1.2 + Math.random() * 1.8, m.vel.z * 0.5 + (Math.random() - 0.5) * 1.6, 0.45 + Math.random() * 0.2, (0.04 + 0.06 * Math.random()) * m.size, 0.4);
  }
  if (kick > 1) { kick = 0; g.audio.play('splash', 0.10 + 0.12 * go, 1.5 + Math.random() * 0.4); }
}

const UP = new THREE.Vector3(0, 1, 0), FORE = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0), _ql = new THREE.Quaternion();
const footing = (x, z, y) => Math.max(heightAt(x, z), g.world.collider.floorAt(x, z, y));
const _eye = new THREE.Vector3();
/** Standing on the air: he stops in his flight to speak, or to look. */
const hovers = () => g.m.mode === 'fly' && (g.dialogue.active || g.film.on) && g.m.vel.lengthSq() < 30;
/** Whom Hanumān looks at: the one he talks with, or someone close before him. */
function heroGaze() {
  const m = g.m;
  if (m.mode !== 'ground' || m.speed > 3) return null;
  let best = g.talkingTo ?? null, d = 6;
  if (!best) for (const n of g.cast.list) { const e = n.pos.distanceTo(m.pos); if (e < d && n.behave !== 'down') { d = e; best = n; } }
  const head = best?.char.bones.Head;
  return head ? head.getWorldPosition(_eye) : null;
}

/** Left standing a while, he looks about him. */
let still = 0;
function idling(dt, talk) {
  const m = g.m;
  still = talk || m.speed > 0.1 || m.charge || m.strike > 0 || !g.hero.char.actions.look ? 0 : still + dt;
  return still > 9 && still % 16 > 10.5;
}

/** Each foot as it comes down is heard: a slap on stone, a rustle on grass. */
function footfalls(A) {
  const m = g.m, c = g.hero.char, pace = hs0(m) / m.size;
  if (!c || m.mode !== 'ground' || c.ragdoll || pace < 0.5) return;
  g.prints.walk(c, m.pos, m.size, m.heading);
  for (const l of c.body.legs) {
    const up = (l.at.y - m.pos.y) / m.size;
    if (up > 0.17) l.high = true;
    else if (l.high && up < 0.135) {
      l.high = false;
      const k = (0.10 + 0.034 * Math.min(pace, 14)) * (0.7 + 0.3 * m.size), rate = (1.06 + Math.random() * 0.16) / Math.sqrt(Math.max(0.4, m.size)) ** 0.7;
      if (m.wade > 0.03) A.play('splash', k * 0.5, 1.5 + Math.random() * 0.4);
      else A.play(m.groundTag === 'earth' && landAt(m.pos.x, m.pos.z).paved < 1 ? 'stepSoft' : 'step', k, rate);
    }
  }
}

/** What there is to hear about him: how near the sea is, how green the land. */
const air = { t: 0, sea: 0, grass: 0 };
function around(dt) {
  if ((air.t -= dt) > 0) return;
  air.t = 0.6;
  const p = g.camera.position;
  let wet = 0, dry = 0;
  for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 12 + i * 11; if (heightAt(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) < 0.2) wet++; else dry++; }
  const low = Math.exp(-Math.max(0, p.y - 4) / 45), under = p.y < -0.3 ? 0.25 : 1;
  air.sea = (wet / 12) * low * under * (0.35 + 0.65 * Math.min(1, dry / 3));
  const here = heightAt(p.x, p.z), L = here > 1 ? landAt(p.x, p.z) : null;
  air.grass = L && !g.indoors.has(g.m.pos) ? (1 - L.rock) * (L.paved ? 0.35 : 1) * Math.exp(-Math.max(0, p.y - here - 6) / 25) : 0;
}

const _lup = new THREE.Vector3();
const hold = { at: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), n: new THREE.Vector3(), phase: 0, touch: null };
/** What his hands and feet find on steep ground. */
function rockHold(m, N) {
  const H = hold;
  H.at.copy(m.pos); H.n.copy(N).normalize();
  H.right.crossVectors(H.n, UP).normalize().negate(); H.up.crossVectors(H.n, H.right).negate();
  if (H.up.y < 0) H.up.negate();
  H.right.set(-Math.cos(m.heading), 0, Math.sin(m.heading));
  H.phase = m.reached * 3.1;
  H.touch = (p) => { const d = (p.y - heightAt(p.x, p.z)) * H.n.y; if (Math.abs(d) > 1.2 * m.size) return false; p.addScaledVector(H.n, -d); return true; };
  return H;
}
/** And on a wall: whatever stands out of it is what they take hold of. */
function wallHold(m) {
  const H = hold, W = m.wall;
  H.at.copy(m.pos); H.n.set(W.nx, 0, W.nz).normalize(); H.up.copy(UP);
  H.right.set(-Math.cos(m.heading), 0, Math.sin(m.heading));
  H.phase = m.reached * 3.1;
  H.touch = (p) => {
    const s = m.size, h = g.world.collider.raycast(p.x + H.n.x * 0.25 * s, p.y, p.z + H.n.z * 0.25 * s, -H.n.x, 0, -H.n.z, 1.15 * s);
    if (!h) return false;
    p.addScaledVector(H.n, 0.25 * s - h.t); return true;
  };
  return H;
}
/** Those near enough for what he carries to touch. */
const _by = [];
function beside() {
  const m = g.m, r = 2.6 * Math.max(1, m.size);
  _by.length = 0;
  for (const L of [g.cast.list, g.folk.list]) for (const n of L) if (!n.char.ragdoll && n.root.visible && n.pos.distanceToSquared(m.pos) < (r + n.scale) ** 2) _by.push({ char: n.char });
  return _by;
}
const hs0 = (m) => Math.hypot(m.vel.x, m.vel.z);
function poseHero(dt) {
  const m = g.m, hero = g.hero;
  const h = m.heading;
  _f.set(Math.sin(h), 0, Math.cos(h));
  _r.set(-Math.cos(h), 0, Math.sin(h));
  const c = hero.char;
  let root;
  if (c) {
    c.root.position.copy(m.pos);
    // In some blows he goes round on his heel.
    const round = m.blow && !m.slam ? spinOf(BLOWS[m.blow.kind], m.blow.t / m.blow.len) : 0;
    c.root.rotation.set(0, h + round, 0);
    if (round) { _f.set(Math.sin(h + round), 0, Math.cos(h + round)); _r.set(-Math.cos(h + round), 0, Math.sin(h + round)); }
    c.root.scale.setScalar(m.size);
    // On rock too steep to stand on, he lies along it: his feet where he is,
    // his head up the slope.
    const N = (hero.rock ??= new THREE.Vector3(0, 1, 0));
    N.lerp(m.groundNormal, 1 - Math.exp(-9 * dt));
    hero.flat = damp(hero.flat ?? 0, m.scaling ? 1 : 0, 9, dt);
    if (hero.flat > 0.01) {
      c.root.rotation.x = hero.flat * Math.asin(clamp(N.y, 0, 1)) * 0.94;
      c.root.position.addScaledVector(N, 0.36 * m.size * hero.flat);
    }
    const cling = hero.flat > 0.02 ? rockHold(m, N) : m.mode === 'climb' && !m.tree && m.wall ? wallHold(m) : null;
    // Lean into flight and swings.
    if (m.mode === 'fly') {
      // Stretched out along his path when the air bears him, upright when it
      // does not; rolled into the turn.
      const sp = m.vel.length() || 1, borne = hovers() ? 0 : m.lift ?? 1, laid = (hero.laid = damp(hero.laid ?? 0, borne, 5, dt));
      const tilt = (Math.asin(clamp(-m.vel.y / sp, -1, 1)) * 0.75 + 1.18) * laid + (m.braking ? -0.18 : 0.12) * (1 - laid);
      c.root.quaternion.setFromAxisAngle(UP, h).multiply(_ql.setFromAxisAngle(FORE, -m.bank * laid)).multiply(_ql.setFromAxisAngle(ACROSS, tilt));
    } else hero.laid = 0;
    const W = {};
    const hs = Math.hypot(m.vel.x, m.vel.z);
    const P = c.pose;
    const set = (k, v) => (P[k] = damp(P[k], v, 10, dt));
    set('swing', m.mode === 'swing' || m.mode === 'zip' ? 1 : 0);
    set('fly', m.mode === 'fly' && !hovers() ? m.lift ?? 1 : 0);
    set('climb', m.mode === 'climb' ? 1 : m.scaling ? 1 : 0);
    c.reached = m.reached;
    c.climbed = m.tree ? m.swayed * 7 : null;
    set('crouch', smoothstep(0.28, 1, m.charge)); // a mere tap needs no gathering
    set('roar', g.might.feat && (g.might.feat.kind === 'roar' || g.might.feat.step === 0) ? 1 : 0);
    set('fall', m.mode === 'air' && m.vel.y < -12 ? 1 : 0);
    P.strike = m.blow ? 1 : damp(P.strike, 0, 12, dt);
    c.blow = m.blow ? { B: BLOWS[m.blow.kind], u: m.slam ? Math.min(0.36, m.blow.t / 1.2) : m.blow.t / m.blow.len, stop: m.blow.stop, pitch: m.foe ? clamp(Math.atan2(m.foe.y - m.pos.y - 1.4 * m.size, Math.max(0.8, Math.hypot(m.foe.x - m.pos.x, m.foe.z - m.pos.z))), -0.8, 0.6) : 0 } : null;
    const hurtK = clamp((g.combat.max - g.combat.health) / 25, 0, 1);
    if (Math.abs(hurtK - (c.shown ?? 0)) > 0.03) { c.shown = hurtK; if (hurtK < 0.03) c.heal(); else c.bleed(hurtK); }
    // In talk the mace goes on his back, so that both hands can speak.
    const talk = g.dialogue.active && m.mode === 'ground';
    const fighting = !talk && m.mode === 'ground' && (g.combat.calm < 5 || (m.foe && g.combat.foes().some((n) => n.pos.distanceTo(m.pos) < 9 * m.size)));
    set('carry', c.mace && ((m.mode === 'ground' && !talk) || m.mode === 'air') && !fighting && !g.deeds.load && !g.deeds.riders.length ? 1 : 0);
    set('arms', fighting && hs0(m) < 5 * m.size ? 1 : 0);
    // What he is doing shows on his face.
    c.act.flash = g.deeds.strain > 0.05 ? 'effort' : m.fright ? 'fear' : m.joy ? 'joy' : g.might.feat && (g.might.feat.kind === 'roar' || g.might.feat.step === 0) ? 'roar' : c.pain.mood ? c.pain.mood : m.strike > 0 || fighting ? 'angry' : m.charge > 0.15 ? 'effort' : m.mode === 'fly' ? 'joy' : m.mode === 'swing' || (m.mode === 'air' && m.vel.y > 6) ? 'joy' : m.mode === 'air' && m.vel.y < -16 ? 'wonder' : m.mode === 'climb' || m.scaling || m.mode === 'wallrun' ? 'effort' : null;
    // Out of his depth: the crawl when he has somewhere to go, else he treads
    // water. Either way the mace is slung on his back and both arms work.
    const swim = m.mode === 'swim', prone = swim ? m.prone : 0;
    set('tread', hovers() ? 0.4 : swim ? 1 - prone : 0);
    // So is it when he stands so close to a wall that it would pass through.
    if (c.mace && !swim) {
      const head = c.maceHead(_t), r = 0.16 * m.size;
      g.maceClear = g.world.collider.resolveSphere(head, r).length ? 0 : (g.maceClear ?? 1) + dt;
    }
    P.hold = damp(P.hold, g.deeds.load ? smoothstep(0, 0.6, g.deeds.load.k) : 0, g.deeds.load && g.deeds.load.k < 1 ? 30 : 10, dt);
    P.kneel = g.deeds.kneel;
    c.stowed = swim || talk || (g.bound && g.story.id === 'fire') || g.might.feat?.kind === 'roar' || g.deeds.kneel > 0 || g.deeds.load || g.deeds.riders.length || m.mode === 'climb' || m.scaling || (g.maceClear < 0.5 && m.strike <= 0);
    hero.lift = damp(hero.lift ?? 0, 0, swim ? 0 : 9, dt);
    if (swim) {
      // Laid out, his back rides just under the surface: the clip moves the
      // hips, so the body is raised to where they should be.
      const hips = c.bones.Hips.getWorldPosition(_t).y - m.pos.y;
      const want = (m.under > 0.5 * m.size ? m.pos.y + 1.1 * m.size : m.waterY - 0.05 * m.size) - m.pos.y - hips;
      hero.lift = damp(hero.lift, prone * want, 9, dt);
      const tilt = clamp(Math.atan2(-m.vel.y, Math.max(hs0(m), 1.5)), -1.1, 1.2);
      hero.tilt = damp(hero.tilt ?? 0, prone * tilt, 5, dt);
      c.root.rotation.x = hero.tilt;
    } else hero.tilt = 0;
    c.root.position.y += hero.lift;
    switch (m.mode) {
      case 'ground':
        if (m.scaling) W[c.actions.hang ? 'hang' : 'air'] = 1;
        else if (hs < 0.4) W[talk && c.act.speaking && c.actions.talk ? 'talk' : fighting && c.actions.fight ? 'fight' : idling(dt, talk) ? 'look' : 'idle'] = 1;
        else if (hs < 2.8 * m.size) W.walk = 1;
        else W.run = 1;
        break;
      case 'air': W[m.vel.y > 2 && c.actions.jump ? 'jump' : c.actions.air ? 'air' : 'fall'] = 1; break;
      case 'swing': case 'zip': case 'climb': W[c.actions.hang ? 'hang' : 'air'] = 1; break;
      case 'wallrun': W.run = 1; break;
      case 'swim': W[c.actions.swim ? 'swim' : 'idle'] = m.prone; W.idle = (W.idle || 0) + 1 - m.prone; break;
      case 'fly': if (hovers()) W.idle = 1; else W[c.actions.air ? 'air' : 'idle'] = 0.6; break;
    }
    // Steps as long as the ground they cover, so that no foot skates.
    if (c.actions.run) c.actions.run.timeScale = m.mode === 'wallrun' ? 1.6 : clamp(hs / (c.gait.run * m.size), 0.7, 1.9);
    if (c.actions.swim) c.actions.swim.timeScale = clamp(0.75 + hs / (7 * Math.sqrt(m.size)), 0.75, 1.7);
    if (c.actions.walk) c.actions.walk.timeScale = clamp(hs / (c.gait.walk * m.size), 0.6, 1.9);
    if (g.ev.land) c.body.land(g.ev.land);
    if (c.ragdoll) {
      c.ragdoll.update(dt, footing, g.world.collider);
      const h = c.ragdoll.pt.hips.p;
      g.cam.fallen = (g.cam.fallen ?? new THREE.Vector3()).copy(h);
    } else g.cam.fallen = null;
    const planted = m.mode === 'ground' && !m.scaling ? 1 : 0;
    c.setWeights(W, dt, 10);
    const toAnchor = m.anchor ? _a.set(m.anchor.x - m.pos.x, m.anchor.y - m.pos.y - 1.4 * m.size, m.anchor.z - m.pos.z).normalize() : null;
    soak(c, dt);
    const lie = c.root.rotation.x * hero.flat, rolled = m.mode === 'fly' && Math.abs(m.bank) > 0.02;
    const up = hero.flat > 0.01 ? _lup.set(_f.x * Math.sin(lie), Math.cos(lie), _f.z * Math.sin(lie)) : rolled ? _lup.copy(UP) : null;
    if (rolled) { const b = m.bank * hero.laid, cb = Math.cos(b), sb = Math.sin(b); _lup.multiplyScalar(cb).addScaledVector(_r, -sb); _r.multiplyScalar(cb).addScaledVector(UP, sb); }
    else if (up) { _f.multiplyScalar(Math.cos(lie)); _f.y = -Math.sin(lie); }
    c.update(dt, { others: beside(), fwd: _f, right: _r, up, cling, toAnchor, time: U.uTime.value, planted, lean: planted, ground: footing, gaze: heroGaze(), solid: (m.mode === 'ground' || m.mode === 'air') && !m.scaling && !m.tree ? g.world.collider : null });
    if (c.mace) { const b = m.blow, G = gauge(c.mace, true), B = b && BLOWS[b.kind], u = b ? b.t / b.len : 0; g.trail.update(dt, b && !c.stowed && u > B.hit[0] - 0.03 && u < B.hit[1] + 0.12 ? (B.harm > 1.5 ? 1 : 0.6) : 0, c.mace, G.neck, G.tip); }
    const hips = c.bones.Hips;
    root = hips ? hips.getWorldPosition(_t) : _t.copy(m.pos).setY(m.pos.y + 0.95 * m.size);
    root.addScaledVector(_f, -0.12 * m.size).y -= 0.05 * m.size;
  } else {
    root = _t.copy(m.pos).addScaledVector(_f, -0.15 * m.size);
    root.y += 0.95 * m.size;
  }
  const zipTo = m.zip?.to && !m.zip.arrived;
  const anchor = m.anchor ? _a.set(m.anchor.x, m.anchor.y, m.anchor.z) : (m.zip?.to && !m.zip.arrived ? m.zip.to : null);
  const dirBack = _r.copy(_f).negate();
  g.hero.tail.update(dt, root, dirBack, m.size, anchor, m.anchor || zipTo ? 1 : 0);
}

/** Does the rain fall on what stands here? */
const rained = (y, p) => U.uRain.value.y > 0.05 && !(U.uIndoors.value > 0 && g.indoors.has(p)) && g.weather.sees(p.x, y, p.z);

/** Water leaves its mark: wet as high as it reached, and slow to dry. */
const soaked = { amount: 0, line: 0 };
function soak(c, dt) {
  const m = g.m, deep = m.waterY - m.pos.y;
  if (rained(m.pos.y + 1.8 * m.size, m.pos)) {
    soaked.line = Math.max(soaked.line, 4 * m.size); soaked.amount = Math.min(1, soaked.amount + dt * (0.04 + 0.12 * U.uRain.value.y));
  } else if (deep > 0.05 * m.size) {
    soaked.line = Math.max(soaked.amount > 0.03 ? soaked.line : 0, m.mode === 'swim' ? 4 * m.size : deep);
    soaked.amount = 1;
  } else soaked.amount = Math.max(0, soaked.amount - dt / (m.mode === 'fly' ? 12 : 30)); // the wind dries him sooner
  if (c.soft) { c.soft.water = m.waterY; c.soft.wet = soaked.line > 0.9 * m.size ? soaked.amount : 0; }
  for (const u of (soaked.mats ??= wearables(c))) { u.uWet.value = smoothstep(0, 0.7, soaked.amount); u.uWetTop.value = m.pos.y + soaked.line; }
}
const wearables = (c) => (c.onHurt ??= () => { soaked.mats = null; }, 1) && [...new Set(c.near.map((o) => o.material.userData.wet).filter(Boolean))];

/** The others get wet too, those near enough for it to be seen. */
let drenchT = 0;
function drench(dt) {
  if ((drenchT += dt) < 0.3) return;
  const d = drenchT; drenchT = 0;
  if (U.uRain.value.x < 0.01 && !drench.any) return;
  drench.any = false;
  for (const n of [...g.cast.list, ...g.folk.list]) {
    const c = n.char; if (!c?.near) continue;
    const was = n.soaked ?? 0;
    n.soaked = clamp(was + (n.pos.distanceTo(g.camera.position) < 70 && rained(n.pos.y + 2.2 * (n.root.scale.x || 1), n.pos) ? d * 0.12 * (0.3 + U.uRain.value.y) : -d / 40), 0, 1);
    if (n.soaked > 0) drench.any = true;
    if (n.soaked === was && was === 0) continue;
    for (const o of c.near) { const u = o.material.userData.wet; if (u) { u.uWet.value = smoothstep(0, 0.7, n.soaked); u.uWetTop.value = n.pos.y + 40; } }
  }
}

/** The eye's opening: narrow in the sun, wide after dark. */
const exposure = () => 0.60 + 0.17 * smoothstep(0.25, 0.6, g.hour) + 0.55 * U.uNight.value;

function render(dt) {
  if (!ready) return;
  const { scene, camera, post, m } = g;
  if (playing) {
    poseHero(dt);
    g.deeds.pose();
  }
  // Shadow frustum follows the player.
  const sun = g.lights.sun;
  const fpos = playing ? m.pos : g.P.mahendra;
  const s = Math.max(1, m.size);
  const sc = sun.shadow.camera;
  const ext = 55 * s;
  if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
  sun.target.position.copy(fpos);
  sun.position.copy(fpos).addScaledVector(lighting.keyDir, 400);
  g.far.update(g.renderer, fpos, Math.max(0, camera.position.y - Math.max(0, heightAt(camera.position.x, camera.position.z))));
  g.clouds.update(camera.position);
  U.uPlayer.value.copy(fpos);
  // Squeezed right up to him, the lens looks past him, not into him.
  if (g.hero?.char) { const near = playing && !g.cam.cinematic && g.cam.gap < 0.9 * g.m.size; g.hero.char.root.visible = !near && !g.absent; g.hero.tail.mesh.visible = !near && !g.hero.tailless && !g.absent; }
  U.uSeeThrough.value = playing && !g.cam.cinematic ? 1 : 0;
  // Ocean follows the camera on its own grid.
  for (const o of scene.children) {
    if (o.userData.follow) { const st = o.userData.follow; o.position.x = Math.round(camera.position.x / st) * st; o.position.z = Math.round(camera.position.z / st) * st; }
  }
  // Film: bars above and below, and a long lens on whoever speaks.
  const C = playing ? g.cam.cinematic : null, P_ = g.post.composite.uniforms;
  hud.layer.classList.toggle('film', !!C);
  P_.uBlur.value = C?.blur && (qualityName === 'high' || qualityName === 'medium' && !coarse) ? C.blur : 0;
  P_.uFocus.value = Math.max(0.6, g.cam.focus ?? 3);
  // Flecks and post moods.
  const u = g.flecks.material.uniforms;
  u.uVel.value.copy(m.vel);
  u.uCam.value.copy(camera.position);
  u.uAmt.value = playing ? smoothstep(28, 80, m.speed) : 0;
  const pc = post.composite.uniforms;
  pc.uSpeed.value = playing ? smoothstep(40, 110, m.speed) : 0;
  pc.uFlash.value = g.flash;
  // Looking into the sun, the eye narrows.
  const glare = Math.max(0, camera.getWorldDirection(_t).dot(U.uSunDir.value)) ** 6 * (1 - U.uNight.value) * smoothstep(-0.05, 0.05, U.uSunDir.value.y);
  g.squint = damp(g.squint ?? 0, glare, 2.2, dt || 1);
  g.indoors.update(dt || 1, camera.position, camera.getWorldDirection(_t));
  pc.uExposure.value = (exposure() + (1.15 - exposure()) * g.indoors.eye) * (1 - 0.34 * g.squint);
  // Under water: how far the lens is below the surface it is in.
  const wy = playing ? m.waterAt(camera.position.x, camera.position.z) : -1e9;
  pc.uUnder.value = wy > camera.position.y && wy > heightAt(camera.position.x, camera.position.z) ? 1 : 0;
  pc.uWaterY.value = wy;
  g.farSea.visible = !pc.uUnder.value;
  if (g.hero) AIR.uHero.value.set(m.pos.x, m.pos.y + 1.1 * m.size, m.pos.z);
  g.fx.update();
  if (!playing) {
    // The title view: a slow orbit of Mahendra's summit.
    const t = U.uTime.value * 0.05;
    const P = g.P.mahendra;
    camera.position.set(P.x + Math.cos(t) * 140, P.y + 45, P.z + Math.sin(t) * 140);
    camera.lookAt(P.x, P.y + 10, P.z - 200);
  }
  g.world.forest?.update(camera.position);
  g.cover?.update(camera.position); g.shrubs.update(camera.position);
  g.meadow?.update(camera.position);
  g.world.detail.update(camera.position, Qs.detail, qualityName !== 'low', camera.matrixWorld);
  if (g.hero.char) g.hero.char.lod(camera.position.distanceTo(m.pos) / Math.max(1, m.size));
  // The light tier redraws the shadows every other frame.
  const sm = g.renderer.shadowMap;
  sm.autoUpdate = qualityName !== 'low';
  if (!sm.autoUpdate) sm.needsUpdate = (shadowBeat ^= 1) === 1;
  post.shutter = playing && !g.cam.cinematic && qualityName !== 'low' && g.sweep;
  pc.uHero.value.set(m.pos.x, m.pos.y + m.size, m.pos.z, 1.9 * m.size);
  post.render(scene, camera, dt || 1 / 60);

  if (playing) {
    hud.update(dt, { charge: m.charge, flow: m.flow, seen: g.seen, health: g.combat.health / g.combat.max, fight: g.combat.foes().length > 0 && !g.dialogue.active, boss: g.combat.boss?.hp > 0 ? { name: g.combat.boss.name, k: g.combat.boss.hp / g.combat.boss.full } : null });
    hud.lives(dt, g.cast.list, camera, m.pos);
    hud.foes(g.dialogue.active || g.cam.cinematic ? [] : g.combat.foes(), camera, m.pos, g.fighting ? g.combat.mark : null, 26 * m.size);
    hud.fight(g.fighting, g.might, g.combat.foes().length > 0);
    hud.pointAt(g.target, camera, m.pos, g.targetLabel);
    mapT -= dt;
    if (mapT <= 0) {
      mapT = 1 / 12;
      hud.drawMap(m.pos, g.cam.yaw, [g.target], g.fire.count ? g.fire.burning : null, g.combat.foes());
    }
  }
}

// A test hook: step the game without waiting on frames (dev builds only).
if (import.meta.env.DEV) {
  window.sundara = {
    g,
    /** Light the scene for a still taken at `at`. */
    light(at, ext = 55) {
      applyLight();
      if (Math.abs(g.hour - g.envHour) > 0.01) g.refreshEnv();
      const { sun } = g.lights, sc = sun.shadow.camera;
      sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix();
      sun.target.position.copy(at); sun.position.copy(at).addScaledVector(lighting.keyDir, 400);
      sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    },
    THREE,
    heightAt,
    exposure,
    run(seconds, keys = {}) {
      const I = g.input;
      for (const [k, v] of Object.entries(keys)) { if (k === 'move') Object.assign(I.move, v); else I.held[k] = v; }
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) { U.uTime.value += STEP; I.poll(STEP); Object.assign(I.move, keys.move || {}); tick(STEP); poseHero(STEP); }
    },
    press(b) { g.input.press(b, 'test'); },
    release(b) { g.input.release(b, 'test'); },
  };
}

boot().catch((e) => {
  console.error(e);
  hud.progress(0, 'Something went wrong while building the world. Check the console.');
});
