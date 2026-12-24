# Sundara: Hanumān's Leap

A third-person leaping, swinging and flying game through the Sundara Kāṇḍa of
the Rāmāyaṇa, from Mount Mahendra across the sea to golden Lanka and back.
The story follows Krishna Dharma's retelling (*Rāmāyaṇa*, on vedabase.io).
The narration is quoted from it; the conversations are the game's own words,
kept close to the book's scenes.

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
Every push to `main` rebuilds and redeploys the site through GitHub
Pages (`.github/workflows/pages.yml`).

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | `W` `A` `S` `D` | left stick |
| Look | mouse (captured on Begin; or drag) | right stick |
| Jump; again in mid-air to dash to a roof | `Space` | A |
| Great leap | hold `Space` standing still, release | hold A |
| Tail swing | hold `E` or right mouse, let go on the upswing | RT |
| Dive | `Q` | B |
| Sprint; fly once unlocked (`Shift` + `Space` in the air) | `Shift` | LT |
| Mace; talk to someone nearby | `F` or left mouse | X |
| Conversation: next line, pick a choice | `Space`, `F`, `Enter` or click; `1`–`4`, or `W`/`S` then `Space` | A; stick |
| Change size | `X` | Y |
| Face the objective | `T` | right stick click |
| Map | `M` or `Tab` | Map button, or tap the minimap |
| Restart chapter | `R` | Back |
| Pause | `Esc` | Start |

Touch screens get a floating stick and buttons; tap a conversation to move on
and tap a choice to pick it. Objective hints name the touch buttons rather than
keys there, the minimap sits under the Map and pause buttons, and the action
buttons step aside while a conversation is on screen. Look speed and inverted
look are in the pause menu.

In flight the view steers: left alone, the view settles back to level and he
holds his height, pulling up over hills, rooftops and the sea. To come down,
dive (`Q`) or look steeply down, and he lands with a roll; `E` lets go of the
wind and drops him into a fall.

Where his feet reach the bottom he wades, slower the deeper it is; out of his
depth he swims. `Q` dives, `Space` brings him up, and near the shore he stands
up again by himself.

## Conversations

The story is told through conversations with choices. Hanumān's choices
change how a scene goes, and a few are remembered and come back later (the
vānaras on Mahendra hear what you told Sītā). They are kept between visits.

- **Mahendra.** Jāmbavān reminds Hanumān of his birth and his forgotten
  powers; Aṅgada answers questions about swinging, climbing and the leap.
- **The crossing.** Maināka offers rest; Surasā demands that he enter her
  mouth.
- **Laṅkā.** At the gate, choose how to enter; the city's guardian goddess
  bars the way, and after the blow tells of Brahmā's prophecy. In Rāvaṇa's
  apartments, is the sleeping queen Sītā?
- **The grove.** Overhear the Rākṣasīs threaten Sītā and Trijaṭā tell her
  dream; choose how to approach Sītā; prove who you are, give the ring, offer
  to carry her home; receive the jewel.
- **The court.** Answer Prahasta and warn Rāvaṇa; Vibhīṣaṇa saves the envoy's
  life, and the tail is set alight.
- **Home.** "I have seen Sītā!"

Townsfolk, sages and vānaras have a few words for him too: stand beside one
and press `F` (`src/game/smalltalk.js`).

## Movement

Besides the swing, dash, climb and wall run: a running jump goes higher the
longer `Space` is held; low walls and ledges are vaulted in one bound; a
landing on a slope stops the fall instead of skidding.

## The chapters

1. **Mount Mahendra.** Hear Jāmbavān, swing down the slopes, climb to the
   summit, and leap.
2. **The Great Leap.** Fly the sea. Touch Maināka's golden peak without
   resting; shrink to the size of a thumb to pass through Surasa; dive into
   Simhika, who has seized your shadow.
3. **The Golden City.** Climb Trikuta to the northern gate, wait for the moon,
   and strike the presiding deity of Lanka once, without your full force.
4. **Search by Moonlight.** No bigger than a cat, slip past the lantern
   patrols: the palace, the Pushpaka, Rāvaṇa's apartments, the Aśoka grove,
   the simshapa tree.
5. **Sītā.** Hide and listen while the Rākṣasīs threaten her and Rāvaṇa's
   torchlit procession comes and goes, then win her trust and give her Rāma's
   ring.
6. **Havoc in the Grove.** Grown huge, hold the garden gate against the
   Kiṅkarās until Indrajit looses the brahmāstra.
7. **Lanka Ablaze.** Stand bound before Rāvaṇa's court; then set thirty mansions alight with your burning tail before
   time runs out, stand on the northern rampart, then quench the tail in the
   sea. Rāvaṇa's palace and the grove do not burn.
8. **Return.** Leap from Arista and race the rings home to Mahendra. Your best
   splits are kept. Land among the vānaras and tell them the news. Then the
   world is yours to roam.

## Characters

Every figure is built in Blender, in code (`scripts/blender/figure`), on
MakeHuman's base body and a motion-captured skeleton:

1. [ara3d](https://ara3dgen.com) exports, for each role, MakeHuman's base
   mesh (CC0, an artist-made human figure) shaped to the role's build and
   face sliders, with its skin, skeleton, face shapes and motion-capture
   clips (CMU Graphics Lab Motion Capture Database).
2. Blender, driven from Python (`bpy`), finishes the figure:
   - `physique.py` sculpts the men: chest, abdomen, obliques, back,
     shoulders, arms and calves, as real relief on the body with the finer
     edges in the skin's normal map.
   - `grace.py` shapes the women's features and paints their kohl, brows and
     lips.
   - `skin.py` regrades the skin to the role's complexion and paints fur
     along the lie of the body, marks and blushes.
   - `cloth.py` drapes the dhotis, saris, shawls and armour over the body;
     `jewel.py` and `regalia.py` make the crowns, necklaces and armlets;
     `groom.py` grows hair, beards and braids as strands.
   - `soft.py` hangs chains of bones through whatever should move by itself:
     skirts, sashes, shawls, hair, braids, earrings and necklaces.
   - `cast.py` says what each of them looks like and wears.
3. glTF-Transform compresses the result.

`npm run characters` makes them again (`BLENDER_PYTHON` names a Python with
`bpy`, `numpy` and `scipy`; `--reuse-rigs` skips step 1, `--pack` only
compresses). `scripts/viewer.html` shows one figure on the dev server.

The figures blink, move their lips when they speak, and have lighter versions
for the distance. If a file is missing the game still runs and says so; the
missing cast is left out rather than replaced with stand-ins.

### How they move

- **Cloth, hair and jewellery** (`src/player/soft.js`): each chain is a row of
  particles with weight, drag and a breeze, held near its place on the body.
  Skirts lie over the legs, and nothing sinks into the figure. Fast air makes
  cloth and hair ripple; under water they float and drift, and come out dark,
  heavy and shining until they dry.
- **The body** (`src/player/body.js`): feet are planted on the ground they stand
  on and the hips drop to suit a slope; the body leans into speed and turns; the
  eyes and head follow whoever is near or speaking.
- **Blows** (`src/player/ragdoll.js`): a struck guard is thrown as a loose
  body, falls where the ground is, and gets up again unless he is beaten.

### Faces and hands

`src/player/acting.js` gives each line of the conversations a mood and a
gesture (`'sad heart'`, `'joy sweep'`): brows, eyes and mouth take the feeling,
the hands say it, and whoever listens answers with a nod or a look.

## People and animals

- **People** (`src/game/folk.js`): the townsfolk of Laṅkā stroll its avenues,
  talk in pairs in the squares, look round at Hanumān, and run from a giant or
  a fire; sages keep a hermitage on Mahendra, and the search party rests beside
  it. Their cloth is woven pale and dyed in the game, so that few models make a
  crowd. Five to fourteen are about at a time, by graphics tier.
- **Animals** (`src/game/life.js`, `src/world/creatures.js`): zebu cattle, spotted
  deer, goats, elephants, peacocks, swans and flocks of birds, modelled in
  Blender (`npm run world -- animals`). They graze, walk, lie down, call, and
  start away from whoever comes too fast; cows and elephants can be stroked.
  Each kind is drawn in one call and posed on the graphics card.

## Water

The solid world is drawn first and copied; the water, drawn over it
(`src/render/water.js`), bends that picture by its depth and mirrors it by
walking a ray across it. Deep water swallows red first, light gathers in threads
on a shallow bed, and foam forms where the swell meets the shore. The *low* tier
leaves the mirror out.

## Music

`src/audio/score.js` plays the score live with Web Audio; there are no recorded
files. Eight original pieces follow the chapters, each in a rāga (dawn in
Bhūpālī, the leap in Haṃsadhvani, the grove in Śivarañjanī, the fire in Bhairav,
and so on). The drums build with speed and pursuit, and the music drops back
while someone speaks. Pause has separate switches for music and sound.

## World models

The city, trees, rocks, lotuses and props, the flight rings, Maināka, Surasā
and Siṃhikā are modelled in Blender too (`scripts/blender/world`):
`npm run world` builds them and their texture sheet into `public/world`.
Rock, bark and ground wear photographed surfaces from
[Poly Haven](https://polyhaven.com) (CC0), which `npm run photos` fetches.
The land itself is laid out by hand and then worn down by running water:
`npm run land` cuts its valleys, spurs and screes and writes them to
`public/world/land.bin`. Grass, ferns, bushes and stones grow round the camera
as it moves (`src/world/cover.js`).
`src/world/assets.js` loads them, and the collision shapes follow the models
(a tree's trunk is solid, its crown gives way from below and holds from above).

## Performance

On *auto* (the default) the game picks a graphics tier from what the
device reports: the GPU's name, CPU cores, memory, screen size and whether
it is a phone or tablet. While it runs it lowers the render resolution when
frames run long and raises it again when there is headroom; a device still
slow at the lowest resolution drops a tier (shadow map, anti-aliasing,
pixel ratio), and one with plenty of room for a while climbs one. Cycle
*auto*, *high*, *medium* and *low* from the pause menu, or pass
`?q=high|medium|low` to force one; `?fixed` turns all adaptation off. Trees near the camera are drawn in full with
shadows, farther ones as low-poly crowns; figures drop small facial parts
and shadows with distance, and share one skeleton per character.

## How it is built

Three.js and Vite. Models and their textures come from Blender; sky, sea,
the blending of the ground and weathering are drawn by shaders.

- `src/render`: the painterly look. The models' materials are patched
  with weathering, lamplight, a watercolour wash, shadow hatching, soft light bands and a
  rim light. A post pass adds ink outlines from depth, bloom, a slight
  colour misregistration, grading and paper grain. One time-of-day value
  repaints sky, fog, light and water from afternoon to a moonlit night.
- `src/world`: Lanka on Trikuta (golden wall, gate towers, avenues of
  archways, mansions on a polar grid of lots, the palace terraces, the
  Pushpaka, the moats, the grove and its temple), Arista, Mahendra, and the
  collision boxes, grip anchors and perches gameplay needs.
- `src/player`: the motor (every movement mode), the chase camera, and the
  character dressing, pose layers and tail.
- `src/game`: the chapters, the conversations (`dialogue.js` runs them,
  `scripts.js` holds what is said), the cast, the people and animals, the fire,
  and the sea trials.
- `src/audio`: everything synthesised with WebAudio: a tanpura drone, tabla
  in teental, a bansuri in Bhūpālī, wind, bells and conch, mixed live from
  the state of play.

## Licence

Code: MIT. Narration: quoted from Krishna Dharma's *Rāmāyaṇa*. Characters:
bodies from MakeHuman's CC0 base mesh via ara3d (MIT), sculpted, dressed and
painted in this repository; animation from the CMU Graphics Lab Motion Capture Database.
Ground, rock and bark photographs: Poly Haven, CC0.
