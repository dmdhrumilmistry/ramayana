// What is said in the story. The scenes follow Krishna Dharma's retelling of
// the Sundara Kāṇḍa; the words are the game's own, kept close to the book.
// The format is described in dialogue.js. Choices are Hanumān's: most
// change only how a scene goes, a few are remembered (g.flags) and come
// back later.

const N = (text) => ['', text];

// ------------------------------------------------------------ Mahendra
export const jambavanAwakens = [
  N('On the southern shore the vānaras sat in despair. The ocean before them stretched a hundred yojanas, and not one of them could cross it.'),
  ['Aṅgada', 'I could leap across, I think, but I do not know that I could leap back. And if we go home to Kiṣkindhā without news of Sītā, Sugrīva will have our lives.'],
  ['Jāmbavān', 'Hanumān, why do you sit apart and say nothing? You are equal to Garuḍa in strength and in speed.'],
  { choose: [
    { text: 'I am only Sugrīva’s minister, Jāmbavān. What can I do that the others cannot?', then: [['Jāmbavān', 'You have forgotten. Then hear who you are.']] },
    { text: 'What do you see in me that I do not?', then: [['Jāmbavān', 'I see the son of the Wind. Listen.']] },
  ] },
  ['Jāmbavān', 'Your mother Añjanā was an apsarā born as a vānara. The Wind embraced her on a mountain-top, and you were born his son, as swift as he is.'],
  ['Jāmbavān', 'As a child you saw the rising sun and took it for a ripe fruit. You leapt up into the sky to seize it, and Indra struck you down with his thunderbolt.'],
  ['Jāmbavān', 'Your jaw was broken by the blow; that is why you are called Hanumān. To soothe your father the gods gave you boons: no weapon would slay you, and you could take whatever form you wished.'],
  ['Jāmbavān', 'But you were a restless child and teased the sages at their prayers, so they cursed you to forget your strength until someone reminded you. I am reminding you now.'],
  { choose: [
    { text: 'Then I will cross the ocean for Rāma.', set: { resolve: 'rama' } },
    { text: 'I remember. I feel the wind rising in me.', set: { resolve: 'wind' } },
  ] },
  { do: (g) => { g.m.sizeTarget = 2.4; g.cam.shake = 0.7; g.audio.play('roar', 0.9, 0.9); } },
  N('Hanumān began to expand his body. His tail lashed the ground, and the vānaras leapt up shouting for joy.'),
  ['Hanumān', 'I will leap from the summit of Mahendra. Its rock is firm enough to take the push of my feet.'],
  { do: (g) => { g.m.sizeTarget = 1; } },
  ['Aṅgada', 'Go well, son of the Wind. We will wait here, fasting, until you come back to us.'],
];

/** Aṅgada answers questions on the slope: the controls, in the story's voice. */
export const angadaHelp = () => [
  ['Aṅgada', 'Ask me anything, Hanumān. We have no hurry but yours.'],
  { choose: [
    { text: 'How do I travel fastest through these trees?', then: [
      ['Aṅgada', 'As we always do: run, leap, and catch a branch with your tail. Hold E or the right mouse while a treetop is near, swing, and let go as you rise.'],
      ['Aṅgada', 'Let go on the upswing and you fly far; let go on the way down and you only fall.'],
    ] },
    { text: 'The summit is steep. How do I climb it?', then: [
      ['Aṅgada', 'Run straight at a wall or a tree trunk and you will climb it. Low walls you can simply vault.'],
      ['Aṅgada', 'And in mid-air press Space again: you will dash to the nearest perch, twice before you land.'],
    ] },
    { text: 'How will I leap the ocean?', then: [
      ['Jāmbavān', 'Stand still on the summit and gather yourself: hold Space until the ring around you is full, then let go. Face south, toward Laṅkā.'],
    ] },
    { text: 'Nothing. I am ready.', say: false, then: [['Aṅgada', 'Then victory to Rāma!']] },
  ] },
];

// ------------------------------------------------------------ the crossing
export const mainaka = [
  ['Maināka', 'Best of vānaras, I am Maināka. The Ocean has asked me to rise and give you rest, for Rāma’s forefathers, the sons of Sagara, dug out his bed.'],
  ['Maināka', 'Stay a while on my peaks. There is fruit here, and cool water.'],
  { choose: [
    { text: 'Your kindness touches me, but I have vowed not to stop until I find Sītā.', set: { mainaka: 'vow' } },
    { text: 'A moment’s rest would be welcome...', set: { mainaka: 'tempted' }, then: [
      N('But as he slowed, Hanumān remembered his promise to Rāma, and the vānaras fasting on the shore.'),
      ['Hanumān', 'Forgive me. I cannot rest. Time is passing, and I have promised not to stop.'],
    ] },
  ] },
  ['Maināka', 'Then go, with my blessing, and with the blessing of the Ocean.'],
  N('Hanumān touched the mountain with his hand, out of respect, and flew on.'),
];

export const surasa = [
  N('Out of the sea rose Surasā, mother of the Nāgas, sent by the gods to test him. She stretched open her terrible mouth.'),
  ['Surasā', 'The gods have given you to me as food, monkey. Enter my mouth.'],
  { choose: [
    { text: 'I am on Rāma’s errand. Let me find Sītā first, and I will come back to you, I promise.', then: [
      ['Surasā', 'None may pass me. That is Brahmā’s boon to me.'],
      ['Hanumān', 'Then open your mouth wide enough to hold me!'],
    ] },
    { text: 'Then make your mouth wide enough to hold me!' },
  ] },
  N('Hanumān grew larger, and she opened her jaws larger still. However big he became, her mouth became bigger.'),
];

// ------------------------------------------------------------ Laṅkā
export const atTheGate = [
  N('Hanumān sat by the northern gate and looked at the city, guarded on every side by Rākṣasas with bows and spears.'),
  ['Hanumān', 'How should I enter? If I am seen and Rāvaṇa learns that Rāma knows where she is, he may kill her.'],
  { choose: [
    { text: 'Storm the gate now, by daylight.', then: [
      ['Hanumān', 'No. Even if I won, Sītā would pay for it. A messenger who is rash ruins his master’s work.'],
    ] },
    { text: 'Wait for nightfall, and go in small.', then: [['Hanumān', 'Yes. At night, no bigger than a cat, I will not be noticed.']] },
  ] },
];

export const lankaBars = [
  ['Laṅkā', 'Who are you, forest creature, and why have you come here? I am Laṅkā, this city. No one enters without my leave.'],
  { choose: [
    { text: 'I only wish to see your city, its gardens and its mansions.', then: [['Laṅkā', 'You will see nothing. Not unless you get past me.']] },
    { text: 'Stand aside. I am the messenger of Rāma.', then: [['Laṅkā', 'Rāma? Then you will not leave this place alive.']] },
  ] },
  { do: (g) => { g.audio.play('thud', 1, 0.6); g.cam.shake = 0.8; } },
  N('With a horrible yell she struck him hard with the flat of her hand.'),
];

export const lankaYields = [
  N('Laṅkā got up slowly, her pride gone, and joined her palms.'),
  ['Laṅkā', 'Spare me, best of monkeys. Long ago Brahmā told me: “When a monkey overpowers you, know that the end of the Rākṣasas has come.”'],
  ['Laṅkā', 'Go into the city. Find the daughter of Janaka. Whatever you want to do here will be done.'],
];

export const mandodari = [
  N('Near the sleeping king lay a woman more beautiful than all the rest, shining with gold and jewels.'),
  { choose: [
    { text: 'Could this be Sītā?', set: { mandodari: 'mistook' }, then: [
      ['Hanumān', 'It is her! I have found her!'],
      N('His joy lasted only a moment. Then he grew thoughtful.'),
      ['Hanumān', 'No. Parted from Rāma, Sītā would never sleep, or eat, or adorn herself, or lie near another man. This must be Mandodarī, Rāvaṇa’s queen.'],
    ] },
    { text: 'This is not Sītā. She would never rest here.', then: [
      ['Hanumān', 'Parted from Rāma, Sītā would not sleep or adorn herself. This must be Mandodarī, Rāvaṇa’s queen.'],
    ] },
  ] },
  ['Hanumān', 'I have searched the palace and found her nowhere. But the gardens... the Aśoka grove has not been searched.'],
];

// ------------------------------------------------------------ Sītā
// Overheard from the simshapa, before Rāvaṇa comes.
export const trijata = [
  ['Rākṣasī', 'Foolish woman! Give yourself to Rāvaṇa, the lord of the worlds, or we will tear you to pieces and eat you.'],
  ['Sītā', 'A human woman cannot be the wife of a Rākṣasa. Eat me if you like. I will never turn away from Rāma.'],
  ['Trijaṭā', 'Stop, all of you! Listen to the dream I had last night.'],
  ['Trijaṭā', 'I saw Rāma dressed in white, garlanded, on a chariot drawn by a thousand swans. And I saw Rāvaṇa, shaven and smeared with oil, riding south on a donkey, and Laṅkā sinking into the sea.'],
  ['Trijaṭā', 'Beg Her forgiveness while you still can. She will protect us when Rāma comes.'],
  N('Hanumān, hidden among the leaves, heard every word.'),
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
    ['Sītā', 'If you are Rāvaṇa come to torment me in another form, it is unworthy even of you. But if you are truly Rāma’s messenger, tell me of Him.'],
  ], else: [
    ['Sītā', 'Who are you, who speaks Rāma’s name in this place of demons?'],
  ] },
  ['Hanumān', 'I am Hanumān, minister of Sugrīva, king of the vānaras, and Rāma’s servant. He is searching the whole world for You.'],
  ['Sītā', 'How did a vānara come to know Rāma? Tell me: what does He look like?'],
  { choose: [
    { text: 'His eyes are like lotus petals, His skin dark as a monsoon cloud, His shoulders broad and His voice deep as a drum.' },
    { text: 'He is tall and fair, with golden hair.', then: [
      ['Sītā', 'That is not my Lord. Are you trying to deceive me?'],
      ['Hanumān', 'Forgive me, I was testing whether You are truly Sītā. His eyes are like lotus petals and His skin is dark as a monsoon cloud.'],
    ] },
  ] },
  ['Sītā', 'Yes... that is my Rāma.'],
  ['Hanumān', 'And here is a sign He gave me for You: His own ring.'],
  { do: (g) => { g.audio.play('bell', 0.7, 1.25); if (g.sita) g.sita.restClip = 'cry'; } },
  N('He handed it to Sītā and She knew it at once. She was now convinced by Hanumān.'),
  ['Sītā', 'Is He well? Does He still think of me? Why has He not come?'],
  { choose: [
    { text: 'He hardly sleeps or eats. He thinks of no one but You.' },
    { text: 'He was waiting only to learn where You are. Now He will come, with an army of vānaras.' },
  ] },
  ['Sītā', 'Rāvaṇa has given me two months. When they are over, he will kill me.'],
  { choose: [
    { text: 'Climb onto my back. I will carry You across the ocean to Rāma now.', set: { carry: true }, then: [
      ['Sītā', 'You are no bigger than a monkey. How could you carry me so far?'],
      { do: (g) => { g.m.sizeTarget = 2.6; g.cam.shake = 0.4; } },
      N('Hanumān swelled until he stood before Her like a mountain.'),
      ['Sītā', 'I see your power. But I will not go. I would fall into the sea from fear, the Rākṣasas would chase us, and I will not willingly touch another man.'],
      ['Sītā', 'Rāma Himself must come, defeat Rāvaṇa and take me home. That is His glory, not yours.'],
      { do: (g) => { g.m.sizeTarget = 0.35; } },
    ] },
    { text: 'Then Rāma must come quickly. What shall I tell Him?' },
  ] },
  ['Sītā', 'Remind Him of the crow at Citrakūṭa, when He loosed a blade of grass charged with Brahmā’s power for my sake. Why does He let my captor live now?'],
  { do: (g) => { g.audio.play('bell', 0.6, 1.5); g.flags.jewel = true; g.saveFlags?.(); } },
  N('She untied a jewel from the end of Her cloth.'),
  ['Sītā', 'Give this gem to Rāma, and tell Him: “As Viṣṇu rescued the Goddess Earth from the depths of the ocean, You must come among the Rākṣasas and save me.”'],
  ['Hanumān', 'I will place it in His hand. Do not lose heart. Within a month You will see Rāma here.'],
];

// ------------------------------------------------------------ the grove and the court
export const beforeHavoc = [
  ['Hanumān', 'I have found Her. But a good messenger does more than he is asked. Before I go, I should learn the strength of these Rākṣasas, and see Rāvaṇa face to face.'],
  { choose: [
    { text: 'Let them see what one of Rāma’s servants can do.', set: { havoc: 'warn' } },
    { text: 'If I wreck his garden, Rāvaṇa will have to send for me.', set: { havoc: 'draw' } },
  ] },
];

export const court = [
  N('Bound with ropes, Hanumān was dragged before Rāvaṇa, who sat on a crystal throne, blazing like the sun.'),
  ['Prahasta', 'Who sent you, monkey? Speak the truth and you may yet be freed.'],
  { choose: [
    { text: 'I come from Sugrīva, king of the vānaras, as Rāma’s envoy.' },
    { text: 'I wished to see the king of Laṅkā. Breaking his garden seemed the quickest way to be brought here.', then: [N('A murmur of anger went round the court.')] },
  ] },
  ['Hanumān', 'Rāvaṇa, you know what is right. Give Sītā back to Rāma and save yourself, and your city. Not even the gods could shield you from His arrows.'],
  { do: (g) => { g.audio.play('roar', 0.8, 0.8); g.cam.shake = 0.5; } },
  ['Rāvaṇa', 'Kill this monkey!'],
  ['Vibhīṣaṇa', 'Brother, an envoy may be punished, branded or shaved, but never killed. Kill him, and who will carry your answer to Rāma?'],
  ['Rāvaṇa', 'Then take what a monkey prizes most: his tail. Wrap it in oiled cloth, set it on fire, and parade him through the streets.'],
];

// ------------------------------------------------------------ home
export const seenSita = [
  ['Hanumān', 'I have seen Sītā!'],
  N('The vānaras crowded round him, laughing and weeping, some embracing him, some offering roots and fruit.'),
  ['Aṅgada', 'Tell us everything, Hanumān. How is She?'],
  { choose: [
    { text: 'She lives in the Aśoka grove, guarded by Rākṣasīs, thin with grief but faithful to Rāma.' },
    { text: 'I burned Laṅkā and fought Rāvaṇa’s army!', then: [
      ['Jāmbavān', 'Slowly, son of the Wind. First tell us of Sītā.'],
      ['Hanumān', 'She lives in the Aśoka grove, guarded by Rākṣasīs, thin with grief but faithful to Rāma.'],
    ] },
  ] },
  { if: (g) => g.flags.carry, then: [
    ['Hanumān', 'I offered to carry Her home on my back. She refused: Rāma Himself must come for Her.'],
    ['Jāmbavān', 'She was right. This victory must be Rāma’s own.'],
  ] },
  { if: (g) => g.flags.jewel, then: [['Hanumān', 'And She sent this jewel for Him, from the end of Her cloth.']] },
  ['Jāmbavān', 'Then there is not a moment to lose. Let us go to Rāma.'],
];
