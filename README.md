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

Every figure is built in Blender, in code (`scripts/blender`), on MakeHuman's
base body and a motion-captured skeleton:

1. [ara3d](https://ara3dgen.com) exports, for each role, MakeHuman's base
   mesh (CC0, an artist-made human figure) shaped to the role's build and
   face sliders, with its skeleton, skinning weights and the motion-capture
   clips (CMU Graphics Lab Motion Capture Database). Only the bare skin is
   kept: its own clothes, hair, teeth and hair cards are dropped.
2. Blender, driven from Python (`bpy`), turns that skin into a distance
   field, and dresses the figure from it: clothes are the body's field
   pushed out and clipped (dhoti with its pleated front, sari skirt and
   pallu, blouses, tunics, armour), and hair, braids, beards, horns,
   crowns, armlets, bangles, necklaces and earrings are sculpted the same
   way. Hanumān's muzzle and the Rākṣasas' pointed ears are shaped into the
   mesh. The skin is painted with vertex colours: the role's skin tone
   carrying the detail of MakeHuman's skin texture, with lips, brows and
   lashes (read from MakeHuman's hair cards), eyeliner, blush, a bindi for
   Sītā and ambient occlusion read from the field. Skin under clothes is
   removed, each part is reduced (the face keeps its own budget), and the
   clothes take their weights from the skin.
3. glTF-Transform compresses the result (meshopt, one quantization grid for
   the shared skin).

`npm run characters` makes them again (`BLENDER_PYTHON` names a Python with
`bpy` and `scikit-image`; `--reuse-rigs` skips step 1).

- **Hanumān**: a heroic build, a short vanara muzzle and a face "red like
  the rising sun", a kirīṭa crown with a ruby, a saffron dhoti with a
  pleated front and gold hem, a red sash, armlets, bangles, necklace and
  hoops. The game adds his mace and the long verlet tail that becomes the
  swing line and, in chapter 7, burns.
- **Sītā**: a yellow sari (blouse, ankle-length skirt and the pallu over her
  shoulder), a long braid, pearl drops, a gold pendant and bangles.
- **Rāvaṇa**: tall, slate-blue "like a dark cloud", in a crimson tunic with a
  gold skirt, sash and drape, two necklaces, armlets, a curled moustache, a
  taller crown with a sapphire, and the game's blue-shining sword.
- **Rākṣasa guards and Rākṣasīs**: olive and mauve skin, horns, fangs and
  slanted eyes; the guards bearded, in leather armour, belt and a dark
  dhoti, with spears and lanterns from the game; the Rākṣasīs in dark
  blouses and skirts with beads, hoops and long hair.

The figures get their own shading in the game (no world-space patterns or
hatching, a lifted shadow side and a rim light), so they stay crisp against
the painted city. If a file is missing the game still runs and says so; the
missing cast is left out rather than replaced with stand-ins.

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
- `src/game`: the chapters, the conversations (`dialogue.js` runs them,
  `scripts.js` holds what is said), the cast, the fire, and the sea trials.
- `src/audio`: everything synthesised with WebAudio: a tanpura drone, tabla
  in teental, a bansuri in Bhūpālī, wind, bells and conch, mixed live from
  the state of play.

## Licence

Code: MIT. Narration: quoted from Krishna Dharma's *Rāmāyaṇa*. Characters:
bodies from MakeHuman's CC0 base mesh via ara3d (MIT), dressed and painted
in this repository; animation from the CMU Graphics Lab Motion Capture Database.
