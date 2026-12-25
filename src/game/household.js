// Rāvaṇa's household by night: the king on his crystal bed, his queen beside
// him, the women who fell asleep over their music, the feasters where they
// dropped, and the watch that still walks the halls. Each can be looked at.

import * as THREE from 'three';

const H = (t, how) => ['Hanumān', t, how];

// What Hanumān sees in those who lie there, one after another.
const WOMEN = [
  [['', 'She had fallen asleep holding her vīṇā, as a lotus drifting on a river holds to a boat.'], H('Her face is at peace. Sītā’s would not be.', 'think shake')],
  [['', 'Her garland was crushed and her braid undone. She smiled at something in her dream.'], H('She sleeps like one who has lost nothing. This is not Sītā.', 'tender')],
  [['', 'She lay with her cheek on her arm, one earring caught in her hair and shining like a small moon.'], H('Lovely as she is, she wears the ornaments of this house. Sītā would have thrown them off.', 'think chin')],
  [['', 'A drum lay beside her. Her fingers still moved a little, keeping the time of a song long over.'], H('I am looking at other men’s wives while they sleep. Yet where else would one look for a woman but among women? My mind is not stirred.', 'resolve heart')],
  [['', 'She breathed so softly that the pearls at her throat scarcely stirred.'], H('Not one of them was brought here by force. Their hearts are his. Sītā’s is Rāma’s.', 'think')],
  [['', 'Lamplight lay on her like gold on gold.'], H('So many, like stars fallen when their merit was spent. And not her.', 'sad')],
];
const FEAST = [
  [['', 'He had fallen where he sat, a cup still tipped by his hand. The room smelt of mango wine and honey.'], H('Sleep on. You will need your strength when Rāma comes.', 'scorn')],
  [['', 'Plates of fruit stood half eaten. She had gone to sleep among the cushions while the music was still playing.'], H('They feast as if no wrong had been done under this roof.', 'stern')],
  [['', 'A warrior, broad as a door, snoring with his mouth open.'], H('Even his guards trust these walls too well.', 'scorn')],
];

export class Household {
  constructor(g) {
    this.g = g;
    this.here = null;
    this.seen = 0;
    this.on = false;
  }

  /** Whether they should be there now: the night of the search, or roaming after dark. */
  get due() { const g = this.g; return this.on && Math.hypot(g.m.pos.x, g.m.pos.z) < 175; }

  update() {
    if (this.due && !this.here) {
      // The people of the city are fetched the first time they are wanted.
      const g = this.g, got = ['lady', 'citizen'].map((k) => (g.cast.models[k] ??= g.folk.model(k)));
      g.fetch(['mandodari']);
      if (got.every(Boolean) && g.cast.models.mandodari !== undefined) this.fill();
    }
    else if (!this.due && this.here) this.empty();
  }

  fill() {
    const g = this.g, I = g.P.inside, L = (this.here = []);
    const C = g.world.collider;
    const lie = (kind, bed, o = {}) => {
      const n = g.cast.add(kind, { bed, ...o }), s = o.scale ?? 1;
      if (!n) return n;
      L.push(n);
      // One who lies there is as solid as the bed.
      (this.bodies ??= []).push(C.add(bed.at.x, bed.at.y + 0.13 * s, bed.at.z, 0.24 * s, 0.13 * s, 0.84 * s, bed.yaw, 'sleeper'));
      return n;
    };
    this.king = lie('ravana', I.king, { scale: 1.35, name: 'Rāvaṇa' });
    this.queen = lie('mandodari', I.queen, { scale: 1.08, name: 'Mandodarī' });
    let w = 0, f = 0;
    const hues = ['#7a2b52', '#2f5a86', '#b5532a', '#3b7a5a', '#8a3440', '#5b4a94', '#c08a2c'];
    I.sleepers.forEach((bed, i) => {
      const n = lie(bed.feast ? ['citizen', 'lady', 'citizen'][f % 3] : 'lady', bed, { scale: 1.02 + 0.05 * ((i * 7) % 3), dye: hues[i % hues.length] });
      if (!n) return;
      n.peace = true;
      const text = bed.feast ? FEAST[f++ % FEAST.length] : WOMEN[(bed.holds ? 0 : 1 + (w++ % (WOMEN.length - 1)))];
      n.look = () => { if (!n.looked) { n.looked = true; this.seen++; } return [{ show: n }, text[0], text[1]]; };
    });
    for (const n of [this.king, this.queen]) if (n) n.peace = true;
    if (this.watch !== false) for (const path of I.watch) L.push(g.cast.add('guard', { at: path[0], path: path.length > 2 ? path : [path[1], path[0]], behave: 'patrol', speed: 1.25 }));
  }

  empty() {
    this.bare();
    const l = this.g.cast.list;
    for (const n of this.here ?? []) if (n && l.includes(n)) this.g.cast.remove(n);
    this.here = null; this.king = this.queen = null;
  }

  bare() { for (const b of this.bodies ?? []) this.g.world.collider.remove(b); this.bodies = []; }

  reset(on = false) { this.bare(); this.here = null; this.seen = 0; this.on = on; this.king = this.queen = null; } // the cast has been cleared
}
