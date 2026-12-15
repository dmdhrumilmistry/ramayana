# Sundara: Hanumān's Leap

A third-person leaping, swinging and flying game through the Sundara Kāṇḍa of
the Rāmāyaṇa, from Mount Mahendra across the sea to golden Lanka and back.
The story follows Krishna Dharma's retelling (*Rāmāyaṇa*, on vedabase.io).
Every line of narration in the game is quoted from it.

The movement is modelled on how [swing city](https://github.com/earthtojake/swing)
was built: a one-way rope with a predictive radial impulse, anchors scored
by where you will be rather than where you aim, graded release, a flow chain,
momentum-keeping air control, a mid-air dash to a perch, climbing, wall
runs, skids and rolls. Hanumān's tail is the swing line.

## Play

Play it in the browser: **https://dmdhrumilmistry.github.io/ramayana/**

Or run it locally:

```bash
npm install
npm run dev
```

Open the printed address. `npm run build` writes a static site to `dist/`.
Every push to the branch rebuilds and redeploys the site through GitHub
Pages (`.github/workflows/pages.yml`).

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | `W` `A` `S` `D` | left stick |
| Look | mouse (click to capture) | right stick |
| Jump; again in mid-air to dash to a roof | `Space` | A |
| Great leap | hold `Space` standing still, release | hold A |
| Tail swing | hold `E` or right mouse, let go on the upswing | RT |
| Dive | `Q` | B |
| Sprint; fly once unlocked (`Shift` + `Space` in the air) | `Shift` | LT |
| Mace, give, interact | `F` or left mouse | X |
| Change size | `X` | Y |
| Face the objective | `T` | right stick click |
| Restart chapter | `R` | Back |
| Pause | `Esc` | Start |

Touch screens get a floating stick and buttons.

## The chapters

1. **Mount Mahendra.** Swing down the slopes, climb to the summit, and leap.
2. **The Great Leap.** Fly the sea. Touch Maināka's golden peak without
   resting; shrink to the size of a thumb to pass through Surasa; dive into
   Simhika, who has seized your shadow.
3. **The Golden City.** Climb Trikuta to the northern gate, wait for the moon,
   and strike the presiding deity of Lanka once, without your full force.
4. **Search by Moonlight.** No bigger than a cat, slip past the lantern
   patrols: the palace, the Pushpaka, Rāvaṇa's apartments, the Aśoka grove,
   the simshapa tree.
5. **Sītā.** Hide while Rāvaṇa's torchlit procession comes and goes, then give
   her Rāma's ring.
6. **Havoc in the Grove.** Grown huge, hold the garden gate against the
   Kiṅkarās until Indrajit looses the brahmāstra.
7. **Lanka Ablaze.** Set thirty mansions alight with your burning tail before
   time runs out, stand on the northern rampart, then quench the tail in the
   sea. Rāvaṇa's palace and the grove do not burn.
8. **Return.** Leap from Arista and race the rings home to Mahendra. Your best
   splits are kept. Then the world is yours to roam.

## Characters

Like swing city, which dresses a rigged human in code, the cast is made
from real rigged human meshes with motion-captured animation. Each role is
designed from the [ara3d](https://ara3dgen.com) body and garment parameters
in `scripts/characters.mjs` (build, ancestry, skin, hair, and garments worn
as a dhoti, a sari or royal robes), exported as a GLB and compressed for
the web (WebP textures, meshopt geometry). `npm run characters` makes them
again. Bodies come from CC0 MakeHuman data, motion from the CMU Graphics Lab
Motion Capture Database.

- **Hanumān**: a heroic build in a saffron dhoti and red sash, bare-chested,
  with gold earrings, necklace, armlets and bangles. The game adds a
  jewelled crown, his mace, a vanara muzzle sculpted into the head in bind
  space (it follows every animation), and a long verlet tail that becomes
  the swing line and, in chapter 7, burns.
- **Sītā**: a yellow sari (blouse, ankle-length wrap and the end over her
  shoulder), long hair, pearl earrings, a gold pendant and bangles.
- **Rāvaṇa**: tall, slate-blue "like a dark cloud", in a crimson tunic with a
  gold wrap, drape and sash, gold chains and armlets, a moustache, and the
  game's crown and blue-shining sword.
- **Rākṣasa guards and Rākṣasīs**: olive and mauve skin, leather armour,
  straps and crimson wraps; dark tunics, beads and brass. The game adds
  horns, spears and lanterns.

The game keeps each part's own textures and gives the figures their own
shading (no world-space patterns or hatching, a lifted shadow side and a
rim light), so they stay crisp against the painted city. If a file is
missing the game still runs and says so; the missing cast is left out
rather than replaced with stand-ins.

## Performance

The game picks a quality level by device (phones and tablets start on
*low*) and then adjusts its render resolution on its own to hold the frame
rate. Pass `?q=high|medium|low` to choose a level, and `?fixed` to turn the
automatic resolution off. Trees near the camera are drawn in full with
shadows, farther ones as low-poly crowns; figures drop small facial parts
and shadows with distance, and share one skeleton per character.

## How it is built

Three.js and Vite. The world uses no textures: everything is drawn by shaders.

- `src/render`: the painterly look. Standard materials are patched with
  world-space patterns (stone, gold, plaster with lit windows, tile, leaf,
  cloth, fur), a watercolour wash, shadow hatching, soft light bands and a
  rim light. A post pass adds ink outlines from depth, bloom, a slight
  colour misregistration, grading and paper grain. One time-of-day value
  repaints sky, fog, light and water from afternoon to a moonlit night.
- `src/world`: Lanka on Trikuta (golden wall, gate towers, avenues of
  archways, mansions on a polar grid of lots, the palace terraces, the
  Pushpaka, the moats, the grove and its temple), Arista, Mahendra, and the
  collision boxes, grip anchors and perches gameplay needs.
- `src/player`: the motor (every movement mode), the chase camera, and the
  character dressing, pose layers and tail.
- `src/game`: the chapters, the cast, the fire, and the sea trials.
- `src/audio`: everything synthesised with WebAudio: a tanpura drone, tabla
  in teental, a bansuri in Bhūpālī, wind, bells and conch, mixed live from
  the state of play.

## Licence

Code: MIT. Narration: quoted from Krishna Dharma's *Rāmāyaṇa*. Characters:
bodies from CC0 MakeHuman data via ara3d (MIT), animation from the CMU
Graphics Lab Motion Capture Database.
