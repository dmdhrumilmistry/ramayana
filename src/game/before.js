// Three chapters from before the leap: the child who took the sun for a fruit,
// the meeting with Rāma and Lakṣmaṇa beside Pampā, and how Sugrīva won back
// his throne. The events are those of Krishna Dharma's retelling (and of the
// tale Jāmbavān tells on Mahendra); every word spoken here is the game's own.

import * as THREE from 'three';
import { RISHYAMUKA, PAMPA, KISHKINDHA } from '../world/layout.js';
import { U } from '../render/look.js';
import { onGround } from './deeds.js';
import { mount, dismount, bowshot, disguise } from './scenes.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const N = (t) => ['', t];
const say = (who) => (t, how) => [who, t, how];
const H = say('Hanumān'), R = say('Rāma'), L = say('Lakṣmaṇa'), S = say('Sugrīva'), A = say('Añjanā');

// ------------------------------------------------------------ the sun
const morning = [
  N('Many years before the leap, on a wooded hill below the snows, a child of the Wind woke hungry.'),
  A('You have eaten everything in the house, little one, and it is not yet light. Sit still a while. I will go down and find you fruit.', 'tender open'),
  { choose: [
    { text: 'What does the best fruit look like, Mother?', how: 'wonder open', then: [A('Round, and red, and so ripe that it shines. When you see one like that, eat it before somebody else does.', 'joy sweep')] },
    { text: 'I can climb for it myself!', how: 'joy fist', then: [A('I know that you can. That is what frightens me. If you must climb, go no higher than the hilltop.', 'tender point')] },
  ] },
  N('She had hardly gone when, over the edge of the world, something round and red began to shine.'),
  H('There it is! And nobody has picked it.', 'wonder point'),
];

const boons = [
  N('He fell for a long time. His jaw was broken on the rocks, and he lay without moving.'),
  N('Then the Wind took his son in his arms, went into a cave, and would not blow. Nothing breathed. No leaf stirred, no bird could fly, and the gods themselves came down gasping to ask his pardon.'),
  say('Brahmā')('Vāyu, look: your child is alive. Let the world have its breath, and let each of us give him something for his hurt.'),
  say('Indra')('My thunderbolt broke his jaw, so let him be called Hanumān. From today it shall never harm him again.'),
  say('The Sun')('He came to eat me, and he meant no harm by it. I will give him a hundredth part of my light; and when he is ready to learn, I will teach him.'),
  { choose: [
    { text: 'Were you really not a mango?', how: 'think open', then: [say('The Sun')('I have been called many things, child. Never that.'), N('And the gods laughed, which they had not done all that day.')] },
    { text: 'I am sorry. I was only hungry.', how: 'sad namaste', then: [say('The Sun')('Then I am honoured. Nobody ever leapt so far for his breakfast.')] },
  ] },
  say('Brahmā')('No weapon shall kill him. He shall take what shape he likes and go where he pleases, and he shall be a terror to the wicked and a shelter to his friends.'),
  N('So the wind blew again. But a child with such gifts is a trial to hermits at their prayers, and in time they laid a small curse on him: that he should forget his strength until someone reminded him.'),
];

const summit = () => onGround({ world: G.world }, RISHYAMUKA.x + 6, RISHYAMUKA.z - 5);
let G = null;

const sunChapter = {
  id: 'sun', music: 'dawn', needs: ['lady', 'child'], alone: true,
  title: 'The Child Who Leapt at the Sun',
  line: 'He saw it rising, round and red, and took it for a ripe fruit.',
  close: 'He forgot his strength, as the sages had said he would. The world would wait for him to need it.',
  clock: [6.4, 9000], // the sun just risen
  start(g) {
    G = g;
    g.hero.wear('child');
    g.sizes = [0.42];
    g.m.sizeTarget = g.m.size = 0.42;
    g.m.canFly = false;
    const p = onGround(g, RISHYAMUKA.x + 46, RISHYAMUKA.z + 66);
    g.m.place(p, -2.6);
    g.mother = g.cast.add('lady', { at: onGround(g, p.x - 1.2, p.z - 2.1), yaw: 0.5, name: 'Añjanā', dye: '#d98c3a' });
    g.rings.clear();
  },
  update(g, s) {
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Listen to your mother', '');
        if (s.talked || g.m.mode !== 'ground') break;
        s.talked = true;
        g.talk(morning, { 'Añjanā': g.mother }, () => {
          if (g.mother) g.mother.walkTo(onGround(g, g.m.pos.x + 60, g.m.pos.z + 50), 1.6);
          s.go(1);
        });
        break;
      case 1:
        if (s.enter()) g.goal('Run up to the top of the hill', 'Hold <kbd>Shift</kbd> to run. <kbd>Space</kbd> jumps.', summit(), 'Hilltop');
        if (g.m.pos.distanceTo(summit()) < 14 && g.m.mode === 'ground') s.go(2);
        break;
      case 2: {
        const d = U.uSunDir.value;
        if (s.enter()) {
          g.m.canFly = true;
          g.checkpoint = 2;
          g.cam.faceTo(g.m.pos.clone().addScaledVector(d, 1000), g.m.pos);
          g.goal('Leap at the bright red fruit', 'Stand still, hold <kbd>Space</kbd> until the ring is full, then let go.', g.m.pos.clone().addScaledVector(d, 3000), 'Fruit');
        }
        if (g.ev.flight) {
          g.audio.play('conch', 0.5, 1.4);
          const o = g.m.pos.clone(), f = V(d.x, 0, d.z).normalize(), side = V(-f.z, 0, f.x), pts = [];
          for (let i = 1; i <= 9; i++) pts.push({ p: o.clone().addScaledVector(f, 130 + i * 175).addScaledVector(side, Math.sin(i * 0.9) * 55).setY(o.y + 25 + i * 26 + i * i * 2.2), r: 17 });
          g.rings.set(pts);
          s.go(3);
        }
        break;
      }
      case 3:
        if (s.enter()) g.goal('Fly up to the sun', 'Steer with the view. <kbd>Shift</kbd> to go faster.');
        g.target = g.rings.target;
        g.targetLabel = `${g.rings.remaining} rings`;
        if (g.m.mode === 'ground' && s.t > 2) g.hud.setPrompt('Jump, then <kbd>Shift</kbd> + <kbd>Space</kbd> to fly again.');
        if (g.rings.remaining < 5 && !s.hot) { s.hot = true; g.hud.setStrip('It did not grow any nearer, but it grew a good deal hotter.'); }
        if (g.rings.remaining < 2 && !s.seen) { s.seen = true; g.say('Then Indra, king of the gods, saw a small monkey about to eat the day, and reached for his thunderbolt.', '', 5); g.audio.play('trumpet', 0.5, 0.7); }
        if (g.rings.remaining === 0) s.go(4);
        break;
      case 4: {
        const m = g.m;
        if (s.enter()) {
          // The bolt.
          g.flash = 1.4;
          g.audio.play('strike', 1, 0.5); g.audio.play('thud', 1, 0.5);
          g.cam.shake = 1.6;
          g.fx.burst('spark', m.pos, 160, 26, 1.2, 0.4, 1);
          m.canFly = false; m.flying = false; m.locked = true;
          m.setMode('air');
          m.vel.set(m.vel.x * 0.15, 8, m.vel.z * 0.15);
          g.goal('', '');
          s.eye = m.pos.clone().add(V(9, 3, 9));
        }
        m.locked = true;
        g.cam.cinematic = { pos: s.eye, look: m.pos.clone(), rate: 6, fov: 50 };
        s.eye.y = Math.min(s.eye.y, m.pos.y + 14);
        if (s.t > 1.9 && !s.dark) { s.dark = true; g.hud.fadeTo(true); }
        if (s.t > 2.9) s.go(5);
        break;
      }
      case 5:
        if (s.enter()) {
          g.cam.cinematic = null;
          g.m.locked = false;
          const p = summit();
          g.m.place(p, -2.2);
          g.cam.yaw = 0.6; g.cam.cut = true;
          s.wait = 0.8;
        }
        if (s.wait > 0) {
          s.wait -= g.dt;
          if (s.wait <= 0) { g.hud.fadeTo(false); g.talk(boons, {}, () => s.go(6)); }
        }
        break;
      case 6:
        if (s.enter()) g.next();
        break;
    }
  },
  checkpoint(g) { g.m.place(summit(), 0); return 2; },
  end(g) { g.hero.wear(null); g.rings.clear(); g.cam.cinematic = null; g.m.locked = false; g.hud.fadeTo(false); },
};

// ------------------------------------------------------------ Pampā
const watchers = [
  N('The child grew up and forgot. He served Sugrīva, a vānara prince whose brother Vālī had driven him out and taken his throne and his wife, and who now hid on the one hill where Vālī could not come.'),
  S('Hanumān! There, beside the lake. Two men, dressed like hermits and armed like kings.', 'fear point'),
  S('Vālī has sent them. Nobody else in the world would look for me here. We must run.', 'fear open'),
  { choose: [
    { text: 'Vālī is cursed to die if he sets foot on this hill. You are safe here, my lord.', how: 'warm open', then: [S('Vālī is. His friends are not. And I have seen how the elder one carries that bow.', 'think shake')] },
    { text: 'They do not walk like men who are hunting. They walk like men who are searching.', how: 'think open', then: [S('For whom? That is what I should like to know before they find him.', 'fear open')] },
  ] },
  S('Go down to them as somebody else. Speak gently, watch their faces, and find out what is in their hearts. If they are friends, let me see it from here.', 'plead heart'),
  H('Trust me with it.', 'warm namaste'),
];

const strangers = [
  N('He went to them as a wandering mendicant, and joined his palms.'),
  H('Who are you, sirs, with matted hair and bark for clothing, and arms that were made for ornaments? The deer are frightened of your bows, and yet the forest looks the lovelier for having you in it.', 'warm namaste'),
  N('They looked at one another, and did not answer.'),
  { choose: [
    { text: 'You are silent. Have I asked amiss? Then I will tell you first who sent me.', how: 'tender open', set: { met: 'open' }, then: [H('A good prince named Sugrīva lives on that hill, wronged by his brother and wandering in sorrow. He wishes for your friendship. I am his minister, Hanumān, and the Wind is my father.', 'proud heart')] },
    { text: 'Are you gods? The sun and moon, perhaps, come down to see the lotuses?', how: 'wonder open', set: { met: 'gods' }, then: [L('No gods. Two brothers, a long way from home.', 'sad shake'), H('Then you will understand my master. He too is a long way from home, though he can see it from his hill. I am Hanumān, minister to Sugrīva.', 'warm open')] },
  ] },
  R('Lakṣmaṇa, listen to how he speaks. Not a word misplaced, not a word too many, and nothing in his face that contradicts his tongue. Only one who has studied the Vedas talks like this.', 'wonder open'),
  R('A king with such a messenger will not fail in what he undertakes. Answer him, brother, and answer him kindly.', 'warm nod'),
  L('This is Rāma, eldest son of King Daśaratha of Ayodhyā. He gave up the throne to keep his father’s word, and came to the forest. I am Lakṣmaṇa, his brother; and, for his qualities, his servant.', 'proud open'),
  L('While we were away from our hut a Rākṣasa stole his wife, Sītā. We do not know who he is or where he lives. We were told that Sugrīva might. He who sheltered the whole world has come to ask for shelter.', 'sad open'),
  N('Hanumān looked at Rāma. He felt that he had been waiting for a long time, and had only now learned for whom.'),
  { do: (g) => g.deeds.unmask() },
  H('Forgive the disguise. This is who I am.', 'tender namaste'),
  { choose: [
    { text: 'My master will find Her. And if he does not, I will.', how: 'resolve fist', set: { vow: 'find' } },
    { text: 'You need not walk another step today. I will carry you both.', how: 'joy open', set: { vow: 'carry' } },
  ] },
  R('I do not know why, Hanumān, but looking at you I feel that I have already found half of what I lost.', 'tender heart'),
];

const friends = [
  H('This is Rāma, my lord, and this is Lakṣmaṇa. He whose anger the gods would run from has come to you as a friend.', 'proud sweep'),
  S('Then here is my hand. If you will take it, let it be for good fortune and bad.', 'joy open'),
  N('Rāma took his hand, and then embraced him. Hanumān rubbed two sticks together and lit a fire, and the two walked round it side by side.'),
  R('We are friends. Your sorrow is mine from now on, and mine yours.', 'warm heart'),
  S('Then I may have something of yours already. Some days ago a Rākṣasa flew over this hill with a woman in his arms. She was crying out two names. When She saw us sitting here She threw down Her ornaments, tied in a piece of yellow silk.', 'sad open'),
  N('He brought the bundle from a cave. Rāma could not see it for tears.'),
  R('Lakṣmaṇa. You look. Tell me if they are Hers.', 'sad open'),
  L('I do not know these bracelets, and I do not know these earrings. But I know the anklets. I saw those every morning, when I bowed at Her feet.', 'sad namaste'),
  { choose: [
    { text: 'She dropped them so that somebody would follow. We will follow.', how: 'resolve point', then: [R('Yes. She would think of that.', 'tender nod')] },
    { text: '(Say nothing, and put more wood on the fire.)', say: false, then: [N('Hanumān fed the fire. For a while nobody spoke.')] },
  ] },
  S('I will search heaven and earth for Her. But I am a king without a kingdom, and my brother is stronger than I am.', 'sad fist'),
  R('Then we shall begin with your brother.', 'resolve nod'),
];

const pampaChapter = {
  id: 'pampa', music: 'sita', needs: ['rama', 'lakshmana', 'sugriva', 'sage'],
  title: 'Two Strangers at Pampā',
  line: 'Two men in bark cloth, with bows like rainbows, stood beside the lotus lake.',
  close: 'Before the fire they swore friendship: Rāma would win back a kingdom for Sugrīva, and Sugrīva would find Sītā.',
  clock: [8.6, 4800],
  start(g) {
    g.sizes = [1];
    g.m.canFly = false;
    const c = g.P.rishyamuka;
    g.m.place(onGround(g, c.x + 3.4, c.z + 3.6), 2.4);
    g.friend = g.cast.add('sugriva', { at: onGround(g, c.x + 5.6, c.z + 5.2), yaw: -2.2, name: 'Sugrīva' });
    // By the water, below the huts.
    const a = Math.PI * 0.93, r = PAMPA.r + 15, x = PAMPA.x + Math.cos(a) * r, z = PAMPA.z + Math.sin(a) * r;
    g.princes = [['rama', 0, 0, 'Rāma'], ['lakshmana', 1.9, -1.2, 'Lakṣmaṇa']].map(([k, dx, dz, name]) => g.cast.add(k, { at: onGround(g, x + dx, z + dz), yaw: -1.9, name }));
    g.shore = onGround(g, x, z);
  },
  update(g, s) {
    const m = g.m, [rama, lak] = g.princes;
    switch (s.i) {
      case 0:
        if (s.enter()) g.goal('Hear what troubles Sugrīva', '');
        if (s.talked || m.mode !== 'ground') break;
        s.talked = true;
        g.talk(watchers, { 'Sugrīva': g.friend }, () => { g.checkpoint = 1; s.go(1); });
        break;
      case 1:
        if (s.enter()) g.goal('Go down to the two strangers by the lake', 'Swing from tree to tree with <kbd>E</kbd>, or run down through the woods.', g.shore, 'Strangers');
        if (m.pos.distanceTo(g.shore) < 34 && m.mode === 'ground' && !s.stop) {
          s.stop = true;
          disguise(g, 'sage');
          g.goal('Speak with them', 'Walk up to them. They see a mendicant.', g.shore, 'Strangers');
        }
        if (s.stop && !s.done && m.pos.distanceTo(g.shore) < 5 && m.mode === 'ground' && !g.film.on) {
          s.done = true;
          g.talk(strangers, { 'Rāma': rama, 'Lakṣmaṇa': lak }, () => { g.checkpoint = 2; s.go(2); });
        }
        break;
      case 2:
        if (s.enter()) {
          g.deeds.unmask();
          g.goal('Take them on your shoulders', '');
          mount(g, rama, lak, () => { s.ready = true; });
        }
        if (s.ready && !s.up) {
          s.up = true;
          g.goal('Carry Rāma and Lakṣmaṇa up to Sugrīva', 'At this size you leap far. Hold <kbd>Space</kbd> standing still for a great leap.', g.P.rishyamuka, 'Sugrīva');
        }
        if (s.up && m.mode === 'ground' && m.pos.distanceTo(g.P.rishyamuka) < 16) s.go(3);
        break;
      case 3: {
        const c = g.P.rishyamuka;
        if (s.enter()) {
          g.goal('', '');
          dismount(g, () => { s.down = s.t; m.locked = true; }, { at: [onGround(g, c.x + 0.6, c.z + 2.8), onGround(g, c.x - 1.5, c.z + 2.4)] });
        }
        if (s.down === undefined) break;
        if (!s.lit) {
          s.lit = true;
          m.locked = true;
          if (g.friend) g.friend.walkTo(onGround(g, c.x + 2.2, c.z + 0.9), 2.4);
          g.fireside = g.deeds.burn(c.clone().add(V(0, 0.32, 0)), 1);
          g.goal('', '');
        }
        // They gather about the fire.
        if (s.t > s.down + 0.4 && !s.stood) { s.stood = true; m.place(onGround(g, c.x - 0.6, c.z - 2.6), 0); for (const p of g.princes) if (p) p.yaw = Math.atan2(c.x - p.pos.x, c.z - p.pos.z); }
        if (s.t > s.down + 2.4 && !s.talked) {
          s.talked = true; m.locked = false;
          g.talk(friends, { 'Sugrīva': g.friend, 'Rāma': rama, 'Lakṣmaṇa': lak }, () => s.go(4));
        }
        break;
      }
      case 4:
        if (s.enter()) g.next();
        break;
    }
  },
  checkpoint(g, n) {
    g.deeds.clear();
    g.m.locked = false;
    if (n === 1) { g.m.place(onGround(g, g.P.rishyamuka.x + 3, g.P.rishyamuka.z + 14), 0.6); return 1; }
    g.m.place(onGround(g, g.shore.x - 3, g.shore.z + 3), 0);
    return 2;
  },
  end(g) { g.m.locked = false; },
};

// ------------------------------------------------------------ Kiṣkindhā
const garland = [
  S('He nearly killed me! And you stood behind your tree with your bow and did nothing. If you did not mean to help me, why did you not say so this morning?', 'angry open'),
  R('I had the arrow on the string. But when the dust rose I could not tell which of you was which. You have the same face, the same arms, the same voice. If I had struck you, I should never have forgiven myself.', 'sad open'),
  L('Then let him wear something. There are flowering creepers on the crags round this valley. White ones: you could see them a mile off.', 'think point'),
  { choose: [
    { text: 'I will fetch them. Rest a little, my lord.', how: 'warm open' },
    { text: 'White flowers, against Vālī’s gold. Even I could tell that apart.', how: 'joy open' },
  ] },
];
const lastWords = [
  say('Vālī')('Who shot me? I was fighting my brother. I had no quarrel with any man... You, Rāma? I had heard that you were just.', 'pain'),
  R('You drove out your younger brother, who should have been as a son to you, and took his wife while he lived. A king is judged by what he does to those who cannot stop him.', 'stern open'),
  say('Vālī')('Yes. That is so. I have known it for some time.', 'sad'),
  say('Vālī')('Sugrīva, take this gold garland; Indra gave it me. And be good to Aṅgada. He is only a boy, and he thinks the world of me.', 'sad'),
  S('I wished for this. I sat on that hill every day and wished for it. How could I have wished for this?', 'sad'),
  N('They burned him as a king is burned. Then the rains came, and nothing moved on the roads for four months.'),
];
const ringTalk = [
  N('When the skies cleared, Sugrīva remembered his promise. Vānaras came from every mountain in the world, tawny and black and gold, until the ground could not be seen for them.'),
  S('Go east, west and north, and look behind every leaf. The southern party I give to Aṅgada, with Jāmbavān and Hanumān. You have one month.', 'proud point'),
  S('Hanumān, there is no one on earth or in the air who moves as you do. If She is found, I think it will be you who finds Her.', 'warm open'),
  R('I think so too. Take this ring. It has my name on it. When She sees it She will know who sent you, and She will not be afraid.', 'tender open'),
  { choose: [
    { text: 'I will put it into Her own hand.', how: 'resolve namaste', set: { ring: 'hand' } },
    { text: 'What shall I tell Her?', how: 'tender open', set: { ring: 'message' }, then: [R('That I am coming. She will know the rest.', 'sad heart')] },
  ] },
  N('He touched the ring to his head, and turned to the south.'),
];

/** Four months of rain, seen from the mouth of a cave. */
function monsoon(g, rama, lak, done) {
  const c = g.P.caveMouth, K = g.P.kishkindha, F = V(Math.sin(KISHKINDHA.gate), 0, Math.cos(KISHKINDHA.gate)), side = V(F.z, 0, -F.x);
  const k0 = g.court(46, -16), k1 = g.court(-24, 6), sill = V(c.x - 0.5, c.y + 0.1, c.z - 6.2), sill2 = V(c.x + 1.6, c.y + 0.1, c.z - 5.6);
  // A small fire of whatever was dry, for the light more than the warmth.
  const at = V(c.x + 0.45, c.y + 0.06, c.z - 5.5), hall = g.indoors.halls.find((h) => h.dark), glow = { x: at.x, y: at.y + 0.8, z: at.z - 0.7, power: 4.5, ph: 1, d: 0 };
  const stones = g.deeds.put('hearth', at, { s: 0.6 }), fire = g.deeds.burn(at.clone().add(V(0, 0.2, 0)), 0.5);
  hall?.glows.push(glow);
  const out = () => { g.deeds.quench(fire); stones.visible = false; if (hall?.glows.includes(glow)) hall.glows.splice(hall.glows.indexOf(glow), 1); };
  g.absent = true;
  rama?.place(sill, 1.75); lak?.place(sill2, -2.2);
  g.film.play([
    { t: 6, say: ['', 'For four months it rained. The rivers went over their banks, and then the roads were rivers too.'], start: () => { g.weather.set('storm', true); g.clock = 13; g.weather.nextBolt = 99; },
      each: (_, k) => { if (k > 0.35 && !g.struck) { g.struck = true; g.weather.strike(620, Math.atan2(k1.x - k0.x, k1.z - k0.z) + 0.25); } },
      cam: (k) => ({ pos: V(k0.x + side.x * 5 * k, k0.y + 9 + 3 * k, k0.z + side.z * 5 * k), look: V(k1.x, k1.y + 9.5, k1.z), fov: 56, solid: false }) },
    { t: 6.4, say: ['Rāma', 'Somewhere it is raining on Her too. And I do not even know in which country.'], start: () => { g.weather.set('rain', true); g.clock = 16.6; },
      // From inside, where it is dry, past the two of them and out at the rain.
      cam: (k) => ({ pos: V(sill.x + 1.5 - 0.35 * k, sill.y + 1.55, sill.z - 3.9 + 0.8 * k), look: V(sill.x + 0.42, sill.y + 1.42, sill.z), fov: 44, blur: 0.2 }) },
    { t: 5.6, say: ['', 'Then one evening the clouds went away over the sea, and there was the whole washed world.'], start: () => { g.weather.set('rain', true); g.weather.set('clear'); g.weather.over = 0.34; g.weather.rain = 0.06; g.weather.bow = 1; g.clock = 16.9; },
      cam: (k) => ({ pos: V(K.x + 118, K.y + 46 + 10 * k, K.z + 60), look: V(K.x + 420, K.y + 88 + 16 * k, K.z + 60 + 24 * k), fov: 58 }) },
  ], () => { out(); g.struck = false; g.absent = false; done(); }, { who: [rama, lak].filter(Boolean) });
}

const crownChapter = {
  id: 'crown', music: 'havoc', needs: ['rama', 'lakshmana', 'sugriva', 'vanara'],
  title: 'The Crown of Kiṣkindhā',
  line: 'Two brothers so alike that their own friends could not tell them apart.',
  close: 'With Rāma’s ring tied in his cloth, Hanumān went south with Aṅgada and Jāmbavān, to the edge of the land.',
  clock: [9.6, 4800],
  clearing: (g) => ({ x: g.P.kishkindha.x, z: g.P.kishkindha.z, r: 48 }),
  start(g) {
    g.sizes = [1];
    g.m.canFly = false;
    const K = g.P.kishkindha, f = V(Math.sin(KISHKINDHA.gate), 0, Math.cos(KISHKINDHA.gate)), r = V(f.z, 0, -f.x);
    g.court = (d, side) => onGround(g, K.x + f.x * d + r.x * side, K.z + f.z * d + r.z * side);
    g.m.place(g.court(24, 5), KISHKINDHA.gate + Math.PI);
    g.cam.yaw = KISHKINDHA.gate;
    const back = KISHKINDHA.gate + Math.PI;
    g.friend = g.cast.add('sugriva', { at: g.court(3, 0), yaw: back, name: 'Sugrīva' });
    g.vali = g.cast.add('sugriva', { at: g.court(-14, 0), yaw: KISHKINDHA.gate, name: 'Vālī', scale: 1.03 });
    g.princes = [['rama', 25, -3, 'Rāma'], ['lakshmana', 26, -1, 'Lakṣmaṇa']].map(([k, d, e, name]) => g.cast.add(k, { at: g.court(d, e), yaw: back, name }));
    // The white creepers, high on the crags.
    g.blooms = [];
  },
  update(g, s) {
    const m = g.m, [rama, lak] = g.princes, a = g.friend, b = g.vali;
    const fight = () => { for (const [n, o] of [[a, b], [b, a]]) if (n) { n.foe = o; n.behave = 'spar'; } };
    const part = () => { for (const n of [a, b]) if (n) { n.foe = null; n.behave = 'idle'; if (n.mind) n.mind.blow = null; } };
    const mid = () => (a && b ? a.pos.clone().add(b.pos).multiplyScalar(0.5) : g.court(0, 0));
    switch (s.i) {
      case 0:
        if (s.enter()) {
          g.goal('Watch the challenge', '');
          g.talk([
            N('Sugrīva stood in his brother’s own court and shouted for him to come out.'),
            S('Vālī! I have come back. Come and drive me out again, if you can!', 'angry fist'),
            say('Vālī')('You again? Did I not hit you hard enough last time?', 'angry open'),
            { do: () => { g.audio.play('roar', 1, 0.9); fight(); } },
          ], { 'Sugrīva': a, 'Vālī': b }, () => { s.on = true; s.go(1); });
        }
        break;
      case 1:
        if (s.enter()) { g.goal('Two brothers fight', 'Which is which? Rāma cannot tell either.', null); if (rama) rama.drawn = 1; }
        g.target = mid(); g.targetLabel = '';
        if (s.t > 9) {
          part();
          if (rama) rama.drawn = 0;
          if (a) { a.push.set(0, 0, 0); a.walkTo(g.court(22, -4.6), 5); }
          if (b) b.walkTo(g.court(-24, 0), 2);
          s.go(2);
        }
        break;
      case 2:
        if (s.t > 3.4 && !s.talked) { s.talked = true; g.talk(garland, { 'Sugrīva': a, 'Rāma': rama, 'Lakṣmaṇa': lak }, () => s.go(3)); }
        break;
      case 3: {
        if (s.enter()) {
          g.checkpoint = 3;
          // On ledges of the crags to either side of the gate, and on the wall.
          const K = g.P.kishkindha;
          g.blooms = [1.0, 2.2, -1.3].map((o, i) => {
            const q = KISHKINDHA.gate + o, d = [142, 150, 138][i], p = onGround(g, K.x + Math.sin(q) * d, K.z + Math.cos(q) * d);
            const v = { p, props: [], got: false };
            for (let k = 0; k < 7; k++) { const e = onGround(g, p.x + Math.cos(k * 0.9) * (0.4 + 0.25 * k), p.z + Math.sin(k * 0.9) * (0.4 + 0.25 * k)); v.props.push(g.deeds.put('fern', e, { from: 'nature', yaw: k, s: 1.1, mat: g.mats.nature })); }
            return v;
          });
          s.shown = -1;
        }
        const left = g.blooms.filter((v) => !v.got);
        if (s.shown !== left.length) { s.shown = left.length; g.goal(`Gather white creepers from the crags (${3 - left.length} of 3)`, 'Run at the rock to climb it. Look for the petals drifting on the wind.', null); }
        for (const v of left) {
          if (v.p.distanceTo(g.camera.position) < 330 && Math.random() < g.dt * 26) g.fx.spawn('petal', v.p.x + (Math.random() - 0.5) * 3, v.p.y + 0.4 + Math.random() * 2.6, v.p.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1.2, 0.7, (Math.random() - 0.5) * 1.2, 3.2, 0.26);
          if (m.pos.distanceTo(v.p) < 4.5) { v.got = true; g.audio.chime(3 - left.length); g.fx.burst('petal', v.p.clone().add(V(0, 1, 0)), 60, 5, 2.4, 0.22, 1); }
        }
        left.sort((x, y) => x.p.distanceTo(m.pos) - y.p.distanceTo(m.pos));
        if (left[0]) { g.target = left[0].p; g.targetLabel = 'Creeper'; } else s.go(4);
        break;
      }
      case 4:
        if (s.enter()) g.goal('Bring the garland to Sugrīva', '', g.court(22, -4.6), 'Sugrīva');
        if (m.mode === 'ground' && m.pos.distanceTo(g.court(22, -4.6)) < 6 && !s.talked) {
          s.talked = true;
          g.checkpoint = 4;
          if (a) g.garland = wreath(g, a);
          g.talk([
            H('Stand still. There. Now a blind man could find you.', 'joy open'),
            S('I look like a bridegroom.', 'think'),
            R('You look like a king. Call him out once more.', 'resolve nod'),
          ], { 'Sugrīva': a, 'Rāma': rama, 'Lakṣmaṇa': lak }, () => s.go(5));
        }
        break;
      case 5:
        if (s.enter()) {
          g.goal('The second challenge', '', null);
          g.audio.play('roar', 1, 0.9);
          if (b) b.walkTo(g.court(-2, 0), 5);
          if (a) a.walkTo(g.court(2, 0), 5);
        }
        g.target = mid(); g.targetLabel = '';
        if (s.t > 4 && !s.on) { s.on = true; fight(); if (rama) { rama.drawn = 1; rama.yaw = KISHKINDHA.gate + Math.PI; } }
        if (s.t > 11 && !s.shot && b) {
          s.shot = true;
          const from = (rama?.pos ?? g.court(25, -3)).clone().add(V(0, 1.55, 0)), to = b.pos.clone().add(V(0, 1.25, 0));
          const struck = (dir) => {
            part();
            g.audio.play('hit', 1, 0.7); g.audio.play('cry', 0.8, 0.8);
            g.combat.blood.spray(to, dir, 0.8, 1);
            b.char.wound(to, dir, 0.12);
            b.lies = 1e9; b.hp = 0;
            b.fling(dir.clone().multiplyScalar(4).setY(1.8), to);
            s.hit = s.t;
          };
          if (rama) bowshot(g, rama, to, struck, () => {}); else g.deeds.shoot(from, to, { speed: 46, big: 1.5, then: struck });
        }
        if (s.hit && s.t > s.hit + 1.2 && rama) rama.drawn = 0;
        if (s.hit && s.t > s.hit + 3 && !s.talked && !g.film.on) {
          s.talked = true;
          g.cam.cinematic = null;
          m.place(g.court(4, 4), KISHKINDHA.gate + 2.4);
          if (a) a.place(b.pos.clone().add(V(1.5, 1, 0.8)), 0);
          if (rama) rama.place(g.court(5, -1.6), KISHKINDHA.gate + Math.PI);
          if (lak) lak.place(g.court(6.5, -3.4), KISHKINDHA.gate + Math.PI);
          g.talk(lastWords, { 'Sugrīva': a, 'Rāma': rama, 'Vālī': b }, () => s.go(6));
        }
        break;
      case 6: {
        // Four months go by.
        if (s.enter()) { g.hud.fadeTo(true); m.locked = true; s.rains = 0; if (rama) rama.drawn = 0; }
        if (s.t > 1.2 && !s.rains) {
          s.rains = 1;
          g.garland?.removeFromParent();
          for (const n of [a, b]) if (n) g.cast.remove(n);
          g.hud.fadeTo(false);
          monsoon(g, rama, lak, () => { s.rains = 2; s.t = 1.3; g.hud.fadeTo(true); m.locked = true; });
        }
        if (s.rains === 2 && s.t > 2.2 && !s.turned) {
          s.turned = true; s.t = 1.2;
          g.weather.set('clear', true);
          g.clock = 15.6;
          const seat = g.P.kishkindhaSeat, k = KISHKINDHA.gate, F = V(Math.sin(k), 0, Math.cos(k)), Q = V(F.z, 0, -F.x);
          const hall = (d, e) => { const p = seat.at.clone().addScaledVector(F, d).addScaledVector(Q, e); p.y = seat.floor + 0.05; return p; };
          g.king = g.cast.add('sugriva', { at: hall(0, 0), yaw: k, name: 'Sugrīva', seat });
          rama?.place(hall(3.2, -2.2), k + 1.5); lak?.place(hall(2.4, -3.6), k + 1.3);
          for (let i = 0; i < 6; i++) g.cast.add('vanara', { at: hall(7 + (i >> 1) * 2, i % 2 ? 3.4 : -3.6), yaw: k + Math.PI, dye: null });
          m.place(hall(4.6, 0.4), k + Math.PI);
          g.cam.yaw = k; g.cam.cut = true;
        }
        if (s.turned && s.t > 2.4 && !s.talked) { s.talked = true; g.hud.fadeTo(false); m.locked = false; g.audio.music('home'); g.talk(ringTalk, { 'Sugrīva': g.king, 'Rāma': rama }, () => s.go(7)); }
        break;
      }
      case 7:
        if (s.enter()) g.next();
        break;
    }
  },
  checkpoint(g, n) {
    const a = g.friend, b = g.vali;
    for (const x of [a, b]) if (!x || !g.cast.list.includes(x) || x.hp <= 0) return false;
    for (const x of [a, b]) { x.foe = null; x.behave = 'idle'; if (x.mind) x.mind.blow = null; }
    a.place(g.court(22, -4.6), KISHKINDHA.gate); b.place(g.court(-24, 0), KISHKINDHA.gate);
    if (g.princes[0]) g.princes[0].drawn = 0;
    g.m.place(g.court(18, 0), KISHKINDHA.gate);
    return n;
  },
  end(g) { g.garland?.removeFromParent(); g.garland = null; g.m.locked = false; g.cam.cinematic = null; g.hud.fadeTo(false); },
};

/** A garland of white flowers about the neck, lying on the chest. */
export function wreath(g, n) {
  const o = new THREE.Group(), geo = new THREE.IcosahedronGeometry(0.034, 0), mat = new THREE.MeshStandardMaterial({ color: '#fff8ee', roughness: 0.8 });
  const im = new THREE.InstancedMesh(geo, mat, 46), M = new THREE.Matrix4();
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2, front = Math.cos(a) * 0.5 + 0.5;
    im.setMatrixAt(i, M.makeTranslation(Math.sin(a) * (0.13 + 0.05 * Math.sin(front * 3.1)), 0.33 - front ** 1.6 * 0.38, -0.09 + Math.sin(Math.min(1, front * 1.35) * 1.571) * 0.315 + 0.012 * Math.sin(i * 2.4)));
  }
  im.castShadow = true;
  o.add(im);
  n.char.attach('Spine2', o, [0, 0.06, 0], [0, 0, 0], 1);
  return o;
}

export const BEFORE = [sunChapter, pampaChapter, crownChapter];
