// What the people of the land say when Hanumān stops beside them. The format
// is that of scripts.js. In Laṅkā they see only a monkey, and he lets them.

const H = 'Hanumān';

/** Shapes for lips across the street, where no words are heard. */
export const murmur = ['And so I told him it would never hold through the rains.', 'She says the pearls came over from the southern shore.', 'You should have seen the crowd at the festival of lamps.', 'No, no, the other brother, the one who keeps bees.', 'They will play until the moon is down, as they always do.', 'My mother makes it with cardamom and a little salt.'];

export const vanara = [
  (n) => [
    [n, 'We have searched every cave and forest from Kiṣkindhā to this shore. My feet have forgotten what rest is.', 'sad open'],
    [H, 'Rest them now. What is left of the road is mine.', 'warm heart'],
    [n, 'Then go, son of the Wind! I will tell my children I saw you leap.', 'joy fist'],
  ],
  (n) => [
    [n, 'The vulture Sampāti saw her, you know. From this very mountain he looked across a hundred yojanas of sea.', 'wonder point'],
    [H, 'And what he saw with his eyes I will see with mine.', 'resolve nod'],
  ],
  (n) => [
    [n, 'Did you know elephants come down to drink here at dusk? And the sages say even the serpents on Mahendra keep the peace.', 'warm sweep'],
    [H, 'When I press down to leap they may have to forgive me.', 'joy open'],
  ],
];

export const vanaraHome = [
  (n) => [
    [n, 'You came back! We heard you roar before we saw you, and we knew.', 'joy sweep'],
    [H, 'She lives. Everything else can wait until Rāma hears it.', 'tender heart'],
  ],
  (n) => [
    [n, 'Tell me again about the fire. All of Laṅkā, with only your tail?', 'wonder open'],
    [H, 'Rāvaṇa lit it himself. I only carried it about for him.', 'joy open'],
  ],
];

export const sage = [
  (n) => [
    [n, 'Peace to you, child of the Wind. We have watched the sea from this mountain for longer than those trees have stood.', 'tender namaste'],
    [H, 'Bless me, holy one. I go to look for Rāma’s queen.', 'plead namaste'],
    [n, 'Think of him as you fly, and the ocean will be no wider than the hoofprint of a calf.', 'warm open'],
  ],
  (n) => [
    [n, 'These cows give milk for our sacred fire. Go to them slowly, and they will let you stroke them.', 'warm open'],
    [H, 'I was never good at slowly. I will try.', 'joy nod'],
  ],
  (n) => [
    [n, 'It was sages like us who cursed you as a child, for scattering our ladles and tearing our bark cloth.', 'think point'],
    [H, 'I remember none of it, and I am sorry for all of it.', 'sad namaste'],
    [n, 'It was a gentle curse. A strength that must be remembered is seldom misused.', 'tender open'],
  ],
];

export const citizen = [
  (n) => [
    [n, 'A monkey, walking about Laṅkā as if he had business here! Whose are you, little one?', 'wonder open'],
    [H, '(Let him think me a stray. A spy needs no better cloak.)', 'think'],
  ],
  (n) => [
    [n, 'You see that wall? All gold. Viśvakarmā built this city, and no enemy has ever set foot in it.', 'proud sweep'],
    [H, '(No enemy he has noticed.)', 'joy'],
  ],
  (n) => [
    [n, 'The king has been out of temper since he came home from the forest. Nobody at court will say why.', 'think open'],
    [H, '(I could tell him why.)', 'resolve'],
  ],
  (n) => [
    [n, 'Mind the king’s elephants at the gate. They are gentle enough, if you come to them on foot.', 'warm point'],
    [H, '(Even the beasts here are kinder than their master.)', 'think'],
  ],
];

export const lady = [
  (n) => [
    [n, 'Oh, look at him! Such a serious little face. Are you hungry?', 'joy open'],
    [H, '(She has a kind voice. Not everyone in Laṅkā is like its king.)', 'warm'],
  ],
  (n) => [
    [n, 'My sister serves in the Aśoka garden. She says there is a lady there who will neither eat nor sleep, and only says one name.', 'sad heart'],
    [H, '(Sītā. It can be no one else.)', 'wonder'],
  ],
  (n) => [
    [n, 'There are swans on the palace moat this year. My grandmother says swans leave a city before a sorrow comes to it.', 'think open'],
    [H, '(Then watch the swans, good lady.)', 'sad'],
  ],
];

export const night = [
  (n) => [
    [n, 'You should be asleep in a tree, little one. The watch is out with lanterns tonight.', 'warm open'],
    [H, '(Then I will keep to the dark, and keep small.)', 'think nod'],
  ],
  (n) => [
    [n, 'Do you hear it? Drums and vīṇās from the palace, every night until dawn.', 'tender sweep'],
    [H, '(And under all that music, one who weeps.)', 'sad'],
  ],
];

export const kishkindha = [
  (n) => [
    [n, 'Four months of rain we sat in these caves and feasted, and Lakṣmaṇa had to come and twang his bow at the gate before anyone thought of the promise.', 'joy open'],
    [H, 'We thought of it after that.', 'joy nod'],
  ],
  (n) => [
    [n, 'You see the crag above the gate? Vālī used to throw boulders from it before breakfast, for the exercise.', 'wonder point'],
    [H, 'I remember them landing.', 'think'],
  ],
  (n) => [
    [n, 'The honey this year is the best since Dadhimukha’s grandfather kept the orchard. Do not tell Dadhimukha I know that.', 'joy open'],
    [H, 'I know nothing. I have not even smelled it.', 'warm nod'],
  ],
];

export const pampa = [
  (n) => [
    [n, 'Śabarī kept this hermitage. She tasted every fruit before she gave it to Rāma, to be sure that it was sweet, and he ate them all.', 'tender open'],
    [H, 'Then no king has ever been better fed.', 'tender heart'],
  ],
  (n) => [
    [n, 'The swans come back to Pampā each year when the lotuses open. We set our calendar by them.', 'warm sweep'],
    [H, 'And they set theirs by the lotuses. It is well arranged.', 'joy nod'],
  ],
];

export const ayodhya = [
  (n) => [
    [n, 'For fourteen years his sandals sat on that throne, and Bharata would not so much as lean on it.', 'proud open'],
    [H, 'I have met him. He would have walked into fire sooner.', 'tender nod'],
  ],
  (n) => [
    [n, 'They say this city was laid out by Manu himself, and that its streets are sprinkled every morning so that no dust rises.', 'warm sweep'],
    [H, 'I have seen a city of gold. I like this one better.', 'warm heart'],
  ],
  (n) => [
    [n, 'My grandmother lights a lamp for the exile every night. She says a road home should never be dark.', 'tender open'],
    [H, 'Tell her that he saw them.', 'tender namaste'],
  ],
];
