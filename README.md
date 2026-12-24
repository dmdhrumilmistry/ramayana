# Sundara: Hanumān's Leap

A third-person leaping, swinging and flying game through Hanumān's part of the
Rāmāyaṇa: from the child who took the sun for a fruit, over the sea to golden
Lanka and back, to Rāma's crowning in Ayodhyā. Between chapters the whole land
is open to roam.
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
| Strike (tap again for a combination); talk, lift, take | `F` or left mouse | X |
| Dodge a blow | `Q` on the ground | B |
| Climb a tree or a wall | walk into it; `W`/`S` up and down, `A`/`D` round the trunk | left stick |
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

In flight the view steers, and he banks into his turns. Climbing costs speed and
a dive earns it; `Shift` drives him faster, pulling the stick back brakes, and too
slow he begins to sink. Left alone the view settles back to level and he pulls up
over hills, rooftops and the sea. To come down, dive (`Q`) or look steeply down, and
he lands with a roll; `E` lets go of the wind and drops him into a fall. Flying
hard into a wall throws him back.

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

A tap of `Space` is a hop and a held one a leap. He needs a few strides to
reach his full pace and a few to stop, and his heels raise dust when he does.

## Fighting

A blow lands where it is aimed, with weight: the struck man staggers, bleeds,
cries out or is thrown down, and takes several blows to beat. His fellows circle
and come in turns, and their captains hit harder. Watch the raised arm, and dodge with
`Q`; the third blow in a row is a smash, and a leap ends in one from above.
Hanumān has a life bar: hurt, he flinches and limps, and it fills again when he
is left in peace. When it is empty he falls, and rises at the last checkpoint.
Blood can be switched off in the pause menu.

## The chapters

Any chapter that has been reached can be played again, from the title screen or
from the pause menu, and finishing one opens the next. A new player may start
with any of the first four.

1. **The Child Who Leapt at the Sun.** Up the hill, a great leap, and a flight at
   the bright red fruit.
2. **Two Strangers at Pampā.** Meet Rāma and Lakṣmaṇa in a beggar's dress, and
   carry them up to Sugrīva on your shoulders.
3. **The Crown of Kiṣkindhā.** Two brothers fight, and nobody can tell which is
   which: gather creepers from the crags for a garland. Then take Rāma's ring.
4. **Mount Mahendra.** Hear Jāmbavān, swing down the slopes, climb to the
   summit, and leap.
5. **The Great Leap.** Fly the sea. Touch Maināka's golden peak without
   resting; shrink to the size of a thumb to pass through Surasa; dive into
   Simhika, who has seized your shadow.
6. **The Golden City.** Climb Trikuta to the northern gate, wait for the moon,
   and strike the presiding deity of Lanka once, without your full force.
7. **Search by Moonlight.** No bigger than a cat, slip past the lantern
   patrols: the palace and its halls, the Pushpaka, Rāvaṇa's apartments, the
   Aśoka grove, the simshapa tree.
8. **Sītā.** Hide and listen while the Rākṣasīs threaten her and Rāvaṇa's
   torchlit procession comes and goes, then win her trust and give her Rāma's
   ring.
9. **Havoc in the Grove.** Hold the garden gate against the Kiṅkarās, the
   ministers' sons and Prince Akṣa until Indrajit looses the brahmāstra.
10. **Lanka Ablaze.** Stand bound before Rāvaṇa's court; then set thirty
    mansions alight with your burning tail before time runs out, stand on the
    northern rampart, and quench the tail in the sea. Rāvaṇa's palace and the
    grove do not burn.
11. **Return.** Leap from Arista and race the rings home to Mahendra. Your best
    splits are kept. Land among the vānaras and tell them the news.
12. **A Bridge of Stones.** Set crags at the end of the bridge until it reaches
    Laṅkā, then carry Rāma and Lakṣmaṇa across.
13. **The Battle at the Gate.** Hold the northern gate against Dhūmrākṣa and Akampana,
    until arrows fall from an empty sky.
14. **The Mountain of Herbs.** Fly north to the shining hill, and when the herbs
    hide themselves bring the whole peak, before the sun is up.
15. **The Road Home.** The last fight, the news to Sītā, and the flight to Ayodhyā,
    where Bharata waits.

## The open world

Once a chapter is finished, **Open world** (title screen, pause menu, or *Stay and
explore* at a chapter's end) gives the whole land with all his powers: 24 places
to find, courses of rings to fly against the clock, Sītā's twelve fallen jewels
and eight pearls on the reefs, and four Rākṣasa bands to break up. Day and night
turn, the people of the story are where it left them, and the map (`M`) carries
him to any place already found. It is all kept between visits (`src/game/roam.js`).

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

### Meeting

`src/game/contact.js` gives everybody weight: people, cattle, fighters and the
fallen jostle, stagger or are knocked over by how heavy each is and how fast they
meet. The mace and the spears have a shape too (`src/player/shape.js`): they stop at
a body instead of passing through it, their bearer's own included.

## Film

`src/game/film.js` is the camera of a film: over the shoulder, close, low or from the
side in conversations, by who speaks and what he feels, with the ground behind out
of focus; a high view that comes down to him as a chapter opens; and the great leap
seen from the air ahead of him.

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

Fish shoal over the reefs and in the lakes, with turtles, dolphins, rays and
sharks, coral and weed; the lotuses open by day and close at night
(`src/world/waterlife.js`).

## Music and sound

Every line of the story is spoken (`public/voice`, about forty minutes). The
recordings are made by [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), a speech
model that runs offline, with a voice mixed for each part (`scripts/voices`); the
Sanskrit names are spelled for it by sound. The speaker's mouth follows the
loudness, the text keeps time with the voice, and the music falls back beneath it.
After changing what somebody says, make the missing recordings with
`node scripts/voices/lines.mjs > lines.json` and `scripts/voices/speak.py`.

Eight original pieces follow the chapters, each in a rāga (dawn in Bhūpālī, the
leap in Haṃsadhvani, the grove in Śivarañjanī, the fire in Bhairav, and so on).
They are written and played by `scripts/music/compose.py`: a sampled orchestra
(FluidR3), and tabla, tanpura and the hall worked out from their physics. Each is two
recordings that run in step, a calm one and one that drives, and the second comes up
with speed, pursuit and battle (`src/audio/score.js`). Footsteps on stone, grass and
water, the surf, blows, birds by day and crickets by night are made in the browser
(`src/audio/synth.js`). Pause has separate switches for music, voices and sound.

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
- `src/game`: the chapters (`before.js`, `story.js`, `after.js`), the open world
  (`roam.js`), the fighting (`combat.js`), the conversations (`dialogue.js` runs them,
  `scripts.js` holds what is said), the cast, the people and animals, the fire,
  and the sea trials.
- `src/audio`: the score, the voices and the sounds of the world, mixed live from
  the state of play.

## Licence

Code: MIT. Narration: quoted from Krishna Dharma's *Rāmāyaṇa*. Characters:
bodies from MakeHuman's CC0 base mesh via ara3d (MIT), sculpted, dressed and
painted in this repository; animation from the CMU Graphics Lab Motion Capture Database.
Ground, rock and bark photographs: Poly Haven, CC0. Voices: made with Kokoro-82M
(Apache 2.0). Orchestral samples: FluidR3 GM (MIT).
