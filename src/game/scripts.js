// What is said in the story. The scenes follow Krishna Dharma's retelling of
// the Sundara Kāṇḍa; the words are the game's own, kept close to the book.
// The format is described in dialogue.js. Choices are Hanumān's: most
// change only how a scene goes, a few are remembered (g.flags) and come
// back later.

import { giveRing, ringLens } from './scenes.js';

const N = (text) => ['', text];

// ------------------------------------------------------------ Mahendra
export const jambavanAwakens = [
  N('On the southern shore the vānaras sat in despair. The ocean before them stretched a hundred yojanas, and not one of them could cross it.'),
  ['Aṅgada', 'I could leap across, I think, but I do not know that I could leap back. And if we go home to Kiṣkindhā without news of Sītā, Sugrīva will have our lives.', 'sad open'],
  ['Jāmbavān', 'Hanumān, why do you sit apart and say nothing? You are equal to Garuḍa in strength and in speed.', 'warm open'],
  { choose: [
    { text: 'I am only Sugrīva’s minister, Jāmbavān. What can I do that the others cannot?', how: 'sad heart', then: [['Jāmbavān', 'You have forgotten. Then hear who you are.', 'tender nod']] },
    { text: 'What do you see in me that I do not?', how: 'think open', then: [['Jāmbavān', 'I see the son of the Wind. Listen.', 'proud point']] },
  ] },
  ['Jāmbavān', 'Your mother Añjanā was an apsarā born as a vānara. The Wind embraced her on a mountain-top, and you were born his son, as swift as he is.', 'warm open'],
  ['Jāmbavān', 'As a child you saw the rising sun and took it for a ripe fruit. You leapt up into the sky to seize it, and Indra struck you down with his thunderbolt.', 'wonder sweep'],
  ['Jāmbavān', 'Your jaw was broken by the blow; that is why you are called Hanumān. To soothe your father the gods gave you boons: no weapon would slay you, and you could take whatever form you wished.', 'tender chin'],
  ['Jāmbavān', 'But you were a restless child and teased the sages at their prayers, so they cursed you to forget your strength until someone reminded you. I am reminding you now.', 'warm heart'],
  { choose: [
    { text: 'Then I will cross the ocean for Rāma.', how: 'resolve fist', set: { resolve: 'rama' } },
    { text: 'I remember. I feel the wind rising in me.', how: 'wonder heart', set: { resolve: 'wind' } },
  ] },
  { do: (g) => { g.m.sizeTarget = 2.4; g.cam.shake = 0.7; g.audio.play('roar', 0.9, 0.9); } },
  N('Hanumān began to expand his body. His tail lashed the ground, and the vānaras leapt up shouting for joy.'),
  ['Hanumān', 'I will leap from the summit of Mahendra. Its rock is firm enough to take the push of my feet.', 'resolve point'],
  { do: (g) => { g.m.sizeTarget = 1; } },
  ['Aṅgada', 'Go well, son of the Wind. We will wait here, fasting, until you come back to us.', 'warm namaste'],
];

/** Aṅgada answers questions on the slope: the controls, in the story's voice. */
export const angadaHelp = () => [
  ['Aṅgada', 'Ask me anything, Hanumān. We have no hurry but yours.', 'warm open'],
  { choose: [
    { text: 'How do I travel fastest through these trees?', how: 'think open', then: [
      ['Aṅgada', 'As we always do: run, leap, and catch a branch with your tail. Hold E or the right mouse while a treetop is near, swing, and let go as you rise.', 'joy sweep'],
      ['Aṅgada', 'Let go on the upswing and you fly far; let go on the way down and you only fall.', 'think open'],
    ] },
    { text: 'The summit is steep. How do I climb it?', how: 'think point', then: [
      ['Aṅgada', 'Run straight at a wall or a tree trunk and you will climb it. Low walls you can simply vault.', 'joy point'],
      ['Aṅgada', 'And in mid-air press Space again: you will dash to the nearest perch, twice before you land.', 'joy sweep'],
    ] },
    { text: 'How will I leap the ocean?', how: 'think open', then: [
      ['Jāmbavān', 'Stand still on the summit and gather yourself: hold Space until the ring around you is full, then let go. Face south, toward Laṅkā.', 'resolve point'],
    ] },
    { text: 'Nothing. I am ready.', say: false, then: [['Aṅgada', 'Then victory to Rāma!', 'joy fist']] },
  ] },
];

// ------------------------------------------------------------ the crossing
export const mainaka = [
  ['Maināka', 'Best of vānaras, I am Maināka. The Ocean has asked me to rise and give you rest, for Rāma’s forefathers, the sons of Sagara, dug out his bed.'],
  ['Maināka', 'Stay a while on my peaks. There is fruit here, and cool water.'],
  { choose: [
    { text: 'Your kindness touches me, but I have vowed not to stop until I find Sītā.', how: 'tender namaste', set: { mainaka: 'vow' } },
    { text: 'A moment’s rest would be welcome...', set: { mainaka: 'tempted' }, then: [
      N('But as he slowed, Hanumān remembered his promise to Rāma, and the vānaras fasting on the shore.'),
      ['Hanumān', 'Forgive me. I cannot rest. Time is passing, and I have promised not to stop.', 'plead namaste'],
    ] },
  ] },
  ['Maināka', 'Then go, with my blessing, and with the blessing of the Ocean.'],
  N('Hanumān touched the mountain with his hand, out of respect, and flew on.'),
];

export const surasa = [
  N('Out of the sea rose Surasā, mother of the Nāgas, sent by the gods to test him. She stretched open her terrible mouth.'),
  ['Surasā', 'The gods have given you to me as food, monkey. Enter my mouth.'],
  { choose: [
    { text: 'I am on Rāma’s errand. Let me find Sītā first, and I will come back to you, I promise.', how: 'plead namaste', then: [
      ['Surasā', 'None may pass me. That is Brahmā’s boon to me.'],
      ['Hanumān', 'Then open your mouth wide enough to hold me!', 'resolve fist'],
    ] },
    { text: 'Then make your mouth wide enough to hold me!', how: 'resolve fist' },
  ] },
  N('Hanumān grew larger, and she opened her jaws larger still. However big he became, her mouth became bigger.'),
];

// ------------------------------------------------------------ Laṅkā
export const atTheGate = [
  N('Hanumān sat by the northern gate and looked at the city, guarded on every side by Rākṣasas with bows and spears.'),
  ['Hanumān', 'How should I enter? If I am seen and Rāvaṇa learns that Rāma knows where she is, he may kill her.', 'think chin'],
  { choose: [
    { text: 'Storm the gate now, by daylight.', how: 'angry fist', then: [
      ['Hanumān', 'No. Even if I won, Sītā would pay for it. A messenger who is rash ruins his master’s work.', 'think shake'],
    ] },
    { text: 'Wait for nightfall, and go in small.', how: 'think chin', then: [['Hanumān', 'Yes. At night, no bigger than a cat, I will not be noticed.', 'resolve nod']] },
  ] },
];

export const lankaBars = [
  ['Laṅkā', 'Who are you, forest creature, and why have you come here? I am Laṅkā, this city. No one enters without my leave.', 'angry point'],
  { choose: [
    { text: 'I only wish to see your city, its gardens and its mansions.', how: 'warm open', then: [['Laṅkā', 'You will see nothing. Not unless you get past me.', 'angry sweep']] },
    { text: 'Stand aside. I am the messenger of Rāma.', how: 'resolve point', then: [['Laṅkā', 'Rāma? Then you will not leave this place alive.', 'angry fist']] },
  ] },
  { do: (g) => { g.audio.play('thud', 1, 0.6); g.cam.shake = 0.8; } },
  N('With a horrible yell she struck him hard with the flat of her hand.'),
];

export const lankaAgain = [
  ['Laṅkā', 'You again? Then fall again.', 'angry sweep'],
];

export const lankaYields = [
  N('Laṅkā got up slowly, her pride gone, and joined her palms.'),
  ['Laṅkā', 'Spare me, best of monkeys. Long ago Brahmā told me: “When a monkey overpowers you, know that the end of the Rākṣasas has come.”', 'fear namaste'],
  ['Laṅkā', 'Go into the city. Find the daughter of Janaka. Whatever you want to do here will be done.', 'plead open'],
];

export const mandodari = [
  { show: (g) => g.household.king, near: 1.25 },
  N('On a bed of crystal under a white canopy lay the lord of the Rākṣasas, dark as a rain cloud, his breath like the hissing of a great serpent.'),
  ['Hanumān', 'So this is Rāvaṇa. What splendour, and what strength, thrown away on wickedness!', 'wonder'],
  { show: (g) => g.household.queen, near: 0.9 },
  N('Near the sleeping king lay a woman more beautiful than all the rest, shining with gold and jewels.'),
  { choose: [
    { text: 'Could this be Sītā?', how: 'wonder heart', set: { mandodari: 'mistook' }, then: [
      ['Hanumān', 'It is her! I have found her!', 'joy fist'],
      N('His joy lasted only a moment. Then he grew thoughtful.'),
      ['Hanumān', 'No. Parted from Rāma, Sītā would never sleep, or eat, or adorn herself, or lie near another man. This must be Mandodarī, Rāvaṇa’s queen.', 'sad shake'],
    ] },
    { text: 'This is not Sītā. She would never rest here.', how: 'think shake', then: [
      ['Hanumān', 'Parted from Rāma, Sītā would not sleep or adorn herself. This must be Mandodarī, Rāvaṇa’s queen.', 'think chin'],
    ] },
  ] },
  { show: null },
  ['Hanumān', 'I have searched the palace and found her nowhere. But the gardens... the Aśoka grove has not been searched.', 'think chin'],
];

// ------------------------------------------------------------ Sītā
// Overheard from the simshapa, before Rāvaṇa comes.
export const trijata = [
  ['Rākṣasī', 'Foolish woman! Give yourself to Rāvaṇa, the lord of the worlds, or we will tear you to pieces and eat you.', 'angry point'],
  ['Sītā', 'A human woman cannot be the wife of a Rākṣasa. Eat me if you like. I will never turn away from Rāma.', 'resolve shake'],
  ['Trijaṭā', 'Stop, all of you! Listen to the dream I had last night.', 'fear sweep'],
  ['Trijaṭā', 'I saw Rāma dressed in white, garlanded, on a chariot drawn by a thousand swans. And I saw Rāvaṇa, shaven and smeared with oil, riding south on a donkey, and Laṅkā sinking into the sea.', 'wonder sweep'],
  ['Trijaṭā', 'Beg Her forgiveness while you still can. She will protect us when Rāma comes.', 'plead namaste'],
  N('Hanumān, hidden among the leaves, heard every word.'),
];

export const ravanaThreatens = [
  ['Rāvaṇa', 'Why do You hide Yourself when I come? Every river has turned to me, and every king, and the gods sweep my floors. Look at me once.', 'proud open'],
  N('She drew a blade of grass from the ground, and laid it between them, and spoke to that.'),
  ['Sītā', 'Send me back to my husband, and ask his pardon. You stole me when he was away. A dog does not stand before two tigers, and you did not stand before those brothers.', 'resolve shake'],
  ['Rāvaṇa', 'You have two months. When they are over, if You have not come to me of Your own will, my cooks will cut You up for my breakfast.', 'angry point'],
  ['Sītā', 'I could burn you to ashes where you stand. I do not, because Rāma has not told me to.', 'stern'],
  N('For a moment he could not find an answer. Then he turned round, and all the torches went with him.'),
];

export const fromTheBranches = [
  N('Rāvaṇa was gone. Sītā sat alone, weeping, surrounded by the Rākṣasīs. Hanumān considered how to speak to her without frightening her.'),
  { choose: [
    { text: 'Softly recite Rāma’s story from up in the branches.', say: false, set: { trust: 1 }, then: [
      N('In a sweet, low voice Hanumān told of King Daśaratha, of Rāma’s exile, of the golden deer, and of the search for His lost wife. Sītā looked up into the tree, astonished.'),
    ] },
    { text: 'Leap down in front of her and say who I am.', say: false, set: { trust: 0 }, then: [
      N('Sītā shrank back in terror. “Is this Rāvaṇa again,” She thought, “in yet another disguise?”'),
    ] },
  ] },
];

export const sitaTalk = [
  { if: (g) => g.flags.trust === 0, then: [
    ['Sītā', 'If you are Rāvaṇa come to torment me in another form, it is unworthy even of you. But if you are truly Rāma’s messenger, tell me of Him.', 'fear heart'],
  ], else: [
    ['Sītā', 'Who are you, who speaks Rāma’s name in this place of demons?', 'wonder heart'],
  ] },
  ['Hanumān', 'I am Hanumān, minister of Sugrīva, king of the vānaras, and Rāma’s servant. He is searching the whole world for You.', 'warm namaste'],
  ['Sītā', 'How did a vānara come to know Rāma? Tell me: what does He look like?', 'think heart'],
  { choose: [
    { text: 'His eyes are like lotus petals, His skin dark as a monsoon cloud, His shoulders broad and His voice deep as a drum.', how: 'joy heart' },
    { text: 'He is tall and fair, with golden hair.', how: 'think open', then: [
      ['Sītā', 'That is not my Lord. Are you trying to deceive me?', 'stern shake'],
      ['Hanumān', 'Forgive me, I was testing whether You are truly Sītā. His eyes are like lotus petals and His skin is dark as a monsoon cloud.', 'plead namaste'],
    ] },
  ] },
  ['Sītā', 'Yes... that is my Rāma.', 'tender heart'],
  { do: (g) => { g.audio.play('bell', 0.7, 1.25); if (g.sita) g.sita.restClip = 'cry'; giveRing(g); } },
  { cam: (g) => ringLens(g) },
  ['Hanumān', 'And here is a sign He gave me for You: His own ring.', 'tender offer'],
  N('He handed it to Sītā and She knew it at once. She was now convinced by Hanumān.'),
  ['Sītā', 'Is He well? Does He still think of me? Why has He not come?', 'plead heart'],
  { choose: [
    { text: 'He hardly sleeps or eats. He thinks of no one but You.', how: 'sad heart' },
    { text: 'He was waiting only to learn where You are. Now He will come, with an army of vānaras.', how: 'resolve fist' },
  ] },
  ['Sītā', 'Rāvaṇa has given me two months. When they are over, he will kill me.', 'sad heart'],
  { choose: [
    { text: 'Climb onto my back. I will carry You across the ocean to Rāma now.', how: 'resolve offer', set: { carry: true }, then: [
      ['Sītā', 'You are no bigger than a monkey. How could you carry me so far?', 'wonder open'],
      { do: (g) => { g.m.sizeTarget = 2.6; g.cam.shake = 0.4; } },
      N('Hanumān swelled until he stood before Her like a mountain.'),
      ['Sītā', 'I see your power. But I will not go. I would fall into the sea from fear, the Rākṣasas would chase us, and I will not willingly touch another man.', 'tender shake'],
      ['Sītā', 'Rāma Himself must come, defeat Rāvaṇa and take me home. That is His glory, not yours.', 'resolve heart'],
      { do: (g) => { g.m.sizeTarget = 0.35; } },
    ] },
    { text: 'Then Rāma must come quickly. What shall I tell Him?', how: 'plead heart' },
  ] },
  ['Sītā', 'Remind Him of the crow at Citrakūṭa, when He loosed a blade of grass charged with Brahmā’s power for my sake. Why does He let my captor live now?', 'sad plead'],
  { do: (g) => { g.audio.play('bell', 0.6, 1.5); g.flags.jewel = true; g.saveFlags?.(); } },
  N('She untied a jewel from the end of Her cloth.'),
  ['Sītā', 'Give this gem to Rāma, and tell Him: “As Viṣṇu rescued the Goddess Earth from the depths of the ocean, You must come among the Rākṣasas and save me.”', 'tender offer'],
  ['Hanumān', 'I will place it in His hand. Do not lose heart. Within a month You will see Rāma here.', 'resolve namaste'],
];

// ------------------------------------------------------------ the grove and the court
export const beforeHavoc = [
  ['Hanumān', 'I have found Her. But a good messenger does more than he is asked. Before I go, I should learn the strength of these Rākṣasas, and see Rāvaṇa face to face.', 'resolve chin'],
  { choose: [
    { text: 'Let them see what one of Rāma’s servants can do.', how: 'resolve fist', set: { havoc: 'warn' } },
    { text: 'If I wreck his garden, Rāvaṇa will have to send for me.', how: 'proud chin', set: { havoc: 'draw' } },
  ] },
];

export const court = [
  N('Bound with ropes, Hanumān was dragged before Rāvaṇa, who sat on a crystal throne, blazing like the sun.'),
  ['Prahasta', 'Who sent you, monkey? Speak the truth and you may yet be freed.', 'stern point'],
  { choose: [
    { text: 'I come from Sugrīva, king of the vānaras, as Rāma’s envoy.', how: 'resolve namaste' },
    { text: 'I wished to see the king of Laṅkā. Breaking his garden seemed the quickest way to be brought here.', how: 'proud open', then: [N('A murmur of anger went round the court.')] },
  ] },
  ['Hanumān', 'Rāvaṇa, you know what is right. Give Sītā back to Rāma and save yourself, and your city. Not even the gods could shield you from His arrows.', 'resolve open'],
  { do: (g) => { g.audio.play('roar', 0.8, 0.8); g.cam.shake = 0.5; } },
  ['Rāvaṇa', 'Kill this monkey!', 'angry point'],
  ['Vibhīṣaṇa', 'Brother, an envoy may be punished, branded or shaved, but never killed. Kill him, and who will carry your answer to Rāma?', 'plead namaste'],
  ['Rāvaṇa', 'Then take what a monkey prizes most: his tail. Wrap it in oiled cloth, set it on fire, and parade him through the streets.', 'scorn sweep'],
];

// ------------------------------------------------------------ home
export const seenSita = [
  ['Hanumān', 'I have seen Sītā!', 'joy sweep'],
  N('The vānaras crowded round him, laughing and weeping, some embracing him, some offering roots and fruit.'),
  ['Aṅgada', 'Tell us everything, Hanumān. How is She?', 'joy open'],
  { choose: [
    { text: 'She lives in the Aśoka grove, guarded by Rākṣasīs, thin with grief but faithful to Rāma.', how: 'tender heart' },
    { text: 'I burned Laṅkā and fought Rāvaṇa’s army!', how: 'joy fist', then: [
      ['Jāmbavān', 'Slowly, son of the Wind. First tell us of Sītā.', 'warm nod'],
      ['Hanumān', 'She lives in the Aśoka grove, guarded by Rākṣasīs, thin with grief but faithful to Rāma.', 'tender heart'],
    ] },
  ] },
  { if: (g) => g.flags.carry, then: [
    ['Hanumān', 'I offered to carry Her home on my back. She refused: Rāma Himself must come for Her.', 'tender offer'],
    ['Jāmbavān', 'She was right. This victory must be Rāma’s own.', 'proud nod'],
  ] },
  { if: (g) => g.flags.jewel, then: [['Hanumān', 'And She sent this jewel for Him, from the end of Her cloth.', 'tender offer']] },
  ['Jāmbavān', 'Then there is not a moment to lose. Let us go to Rāma.', 'resolve point'],
];
