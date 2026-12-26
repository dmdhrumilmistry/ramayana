# Scenes that are filmed

The game stays in the player's hands. A scene is filmed only where something
happens that the player would miss, or that cannot be played: somebody climbs,
somebody falls, an arrow flies. Each lasts a few seconds, and Space, F or Enter
passes over it.

The scene player is `src/game/scenes.js`: a scene is a list of shots, and each
shot says how long it lasts, where the lens stands, and what happens in it.
Whatever a scene would have done is still done if it is passed over.

| Chapter | Moment | What is shown | State |
| --- | --- | --- | --- |
| The Child and the Sun | Indra's bolt | the flash, and the fall out of the sky | done |
| Two Strangers | the disguise | Hanumān becomes a mendicant, and himself again | done |
| Two Strangers, the bridge | onto his shoulders | he grows, kneels, holds out his palms, lifts the brothers, stands | done |
| Two Strangers, the bridge | down again | he kneels, lowers them, and grows small | done |
| Kiṣkindhā | Vālī is shot | Rāma's eyes, along the shaft, behind the arrow, the blow slowed | done |
| Kiṣkindhā | the rains | the storm over the city, the brothers waiting at the mouth of their cave, the rainbow over the washed land | done |
| Mahendra | the leap | the hill breaks under him | done |
| The leap | Maināka | the mountain comes up out of the sea | done |
| The leap | Surasā | the mother of nāgas rises, speaks, opens her mouth, and blesses him | done |
| The leap | Siṁhikā | something takes hold of his shadow | done |
| The leap | the far shore | he lands, and sees Laṅkā on its hill | done |
| Laṅkā's gate | the goddess bars the way | she drops out of the dark | done |
| Laṅkā's gate | "Spare me" | she falls, and gets to her knees | done |
| The grove | Rāvaṇa comes | the torches, his threat, and her answer | done |
| The grove | the ring | Sītā takes it and looks at it | done |
| The fire | the tail is lit | wrapped, oiled, lit, and he smiles | done |
| The bridge | the crags | he heaves each one up out of the sand | done |
| The northern gate | arrows from an empty sky | the brothers fall | done |
| The Five Banyans | Śūrpaṇakhā | the smile, and then what was under it, growing out of the smoke | done |
| Indrajit | the serpents | the arrows that turn to snakes, and Garuḍa coming down over the sea | done |
| The herbs | the mountain | it comes up by its roots | done |
| The last day | Brahmā's arrow | it burns on the string, flies, and Rāvaṇa falls | done |
| The road home | the crowning | the hall, the lamps, the pearls | done |
| Any fight | the last foe falls | slowed, from the side | done |
| Any fight, with the mace | a captain, or the last of them, is spent | he sways, the rest draw back, and the player picks how it ends: thrown to the sky, the falling mountain, or the whirlwind | done |
| Any fight, with the bow | the last arrow | his eyes, over the shoulder, behind the arrow, the blow from three sides, the fall | done |
| The war | Kumbhakarṇa, Indrajit and Rāvaṇa fall | the blow is held and shown from three sides before the fall | done |
| Any fight | the roar, the storm | his face, then the whole ring of them | done |

## How a fight ends

`src/game/finisher.js` holds it. A foe is taken for it when he is a named
captain, or when he is the last one standing (at most once in a while, so that
it stays an event). The player has a few seconds to choose; if nothing is
chosen he falls down by himself. Where there is a roof overhead only what fits
under it is offered. Foes whose death a chapter films itself carry `spare`.
