// DOM heads-up display: title, chapter cards, narration from the book,
// objective, off-screen pointer, a rotating minimap, meters, pause menu and
// the touch controls.

import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/yatra-one/400.css';
import * as THREE from 'three';
import { LANKA, GROVE, WORLD, MAHENDRA, MAINAKA, SURASA, SIMHIKA, ARISTA, TEMPLE_HILL, RISHYAMUKA, PAMPA, KISHKINDHA, AYODHYA, OSHADHI, SETU, SIDDHASHRAMA, MITHILA, CHITRAKUTA, PANCHAVATI, VALMIKI, CAVE } from '../world/layout.js';
import { heightAt } from '../world/terrain.js';

// Keyboard keys named in hints, and the touch button that does the same.
const TOUCH_NAMES = { Space: 'Jump', E: 'Swing', Q: 'Dive', F: 'Mace', G: 'Heavy', V: 'Power', X: 'Size', Esc: '❚❚' };

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

export class Hud {
  constructor(root) {
    this.root = root;
    const L = (this.layer = h('div', 'layer'));
    root.appendChild(L);
    this.obj = h('div', 'obj', '<div class="chap"></div><div class="text"></div><div class="sub"></div>');
    this.timer = h('div', 'timer');
    this.arrow = h('div', 'arrow', '<svg viewBox="0 0 40 40"><path d="M20 3 L34 30 L20 23 L6 30 Z" fill="#ffcf6a" stroke="#3a1a10" stroke-width="2"/></svg><div class="dist"></div>');
    this.marker = h('div', 'marker', '<div class="dot"></div><div class="lbl"></div>');
    this.narr = h('div', 'narr');
    this.card = h('div', 'card', '<div class="num"></div><div class="name"></div><div class="line"></div>');
    this.prompt = h('div', 'prompt');
    this.strip = h('div', 'strip');
    this.meters = h('div', 'meters');
    this.ring = h('div', 'ring', '<svg viewBox="0 0 54 54"><circle cx="27" cy="27" r="22" fill="none" stroke="#ffffff22" stroke-width="5"/><circle class="arc" cx="27" cy="27" r="22" fill="none" stroke="#ffcf6a" stroke-width="5" stroke-linecap="round" stroke-dasharray="138.2" stroke-dashoffset="138.2" transform="rotate(-90 27 27)"/></svg>');
    this.flow = h('div', 'flow', '<i></i>');
    this.eye = h('div', 'eye', 'Seen <b><i></i></b>');
    this.meters.append(this.eye, this.ring, this.flow);
    this.map = h('div', 'map');
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = this.mapCanvas.height = 340;
    this.map.appendChild(this.mapCanvas);
    this.map.title = 'Map (M)';
    this.map.addEventListener('click', () => this.onMap?.());
    this.big = h('div', 'bigmap', `<div class="box">
      <div class="head"><h3>Map</h3>
        <div class="tabs"><button data-v="lanka">Laṅkā</button><button data-v="crossing">The whole land</button></div>
        <button class="close" data-v="close">Close · <kbd>M</kbd></button></div>
      <canvas width="900" height="900"></canvas>
      <div class="legend"><span><i class="me"></i>You</span><span><i class="goal"></i>Objective</span><span><i class="fire"></i>Burning</span><span class="go"><i class="goal"></i>A place you have found: click to go there</span></div>
    </div>`);
    this.bigCanvas = this.big.querySelector('canvas');
    // Conversation: a name plate, the line, and Hanumān's choices.
    this.dlg = h('div', 'dlg', '<div class="who"></div><div class="say"></div><ol class="opts"></ol><div class="more">Space ▸</div>');
    this.dlg.addEventListener('click', (e) => {
      const li = e.target.closest?.('li');
      if (li) this.onDialogue?.(Number(li.dataset.i));
      else this.onDialogue?.('next');
    });
    const onCanvas = (e) => { const r = this.bigCanvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 900, ((e.clientY - r.top) / r.height) * 900]; };
    this.bigCanvas.addEventListener('pointermove', (e) => { this.over = onCanvas(e); });
    this.bigCanvas.addEventListener('click', (e) => { const [x, y] = onCanvas(e), s = this.spots?.filter((q) => Math.hypot(q.x - x, q.y - y) < 26).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]; if (s) this.onTravel?.(s.pl); });
    this.big.addEventListener('click', (e) => {
      const v = e.target?.dataset?.v;
      if (v === 'close' || e.target === this.big) this.onMap?.();
      else if (v) { this.bigView = v; this.bigDirty = true; }
    });
    this.vital = h('div', 'vital', '<span>Life</span><b><i></i><u></u></b><em></em>');
    this.vital.appendChild(h('div', 'might', '<b><i></i></b><kbd>V</kbd>'));
    this.foeBar = h('div', 'foebar', '<span></span><b><i></i></b>');
    this.combo = h('div', 'combo', '<div class="n"></div><div class="w"></div><b><i></i></b>');
    this.moved = h('div', 'moved');
    this.red = h('div', 'red');
    this.fade = h('div', 'fade');
    this.notice = h('div', 'notice');
    L.append(this.obj, this.timer, this.marker, this.arrow, this.narr, this.card, this.prompt, this.strip, this.meters, this.map, this.red, this.vital, this.foeBar, this.combo, this.moved, this.fade, this.notice, this.big, this.dlg);
    this.buildPause();
    this.buildTouch();
    this.narrQueue = [];
    this.narrT = 0;
    this.mapBase = null;
  }

  // ---------------- title ----------------
  title({ onPlay, chapters, mayPlay, mayRoam }) {
    const t = h('div', 'title');
    t.innerHTML = `<div class="inner">
      <h1>Sundara</h1>
      <div class="deva">सुन्दर · Hanumān's Leap</div>
      <h2>A journey through the Rāmāyaṇa, after Krishna Dharma's retelling</h2>
      <p class="quote">"With a great cry of “Victory to Rāma!” Hanumān sprang upwards with tremendous force, pressing the mountain deep into the earth."</p>
      <div class="bar"><i></i></div><div class="status">Building Laṅkā…</div>
      <button class="play">Begin</button>
      <div class="chapters"></div>
    </div>
    <div class="credit">Text quoted from <i>Rāmāyaṇa</i>, retold by Krishna Dharma (vedabase.io). Everything you see and hear is made in code. Characters are built in Blender on MakeHuman's CC0 base body, with CMU motion capture.</div>`;
    this.root.appendChild(t);
    this.titleEl = t;
    const play = t.querySelector('.play');
    play.addEventListener('click', () => onPlay('go'));
    const ch = t.querySelector('.chapters');
    chapters.forEach((c, i) => {
      const b = h('button', '', `${i + 1}. ${c.title}`);
      b.disabled = !mayPlay(i);
      if (b.disabled) b.title = 'Finish the chapter before it to open this one';
      b.addEventListener('click', () => onPlay(i));
      ch.appendChild(b);
    });
    const roam = h('button', 'roam', 'Open world');
    roam.disabled = !mayRoam;
    roam.title = mayRoam ? 'Wander the whole land as you like' : 'Opens when you finish your first chapter';
    roam.addEventListener('click', () => onPlay('roam'));
    ch.appendChild(roam);
    return t;
  }

  progress(f, status) {
    if (!this.titleEl) return;
    this.titleEl.querySelector('.bar i').style.width = `${Math.round(f * 100)}%`;
    if (status) this.titleEl.querySelector('.status').textContent = status;
  }

  ready(label = 'Begin') {
    const p = this.titleEl.querySelector('.play');
    p.textContent = label;
    p.classList.add('ready');
    this.titleEl.querySelector('.status').textContent = '';
  }

  hideTitle() {
    this.titleEl?.classList.add('gone');
    setTimeout(() => this.titleEl?.remove(), 1000);
  }

  // ---------------- story text ----------------
  showCard(num, name, line) {
    this.card.querySelector('.num').textContent = num;
    this.card.querySelector('.name').textContent = name;
    this.card.querySelector('.line').textContent = line || '';
    this.card.classList.add('show');
    this.told?.(line);
    clearTimeout(this.cardT);
    this.cardT = setTimeout(() => this.card.classList.remove('show'), 5200);
  }

  /** Queue a narration line: { text, who, time } */
  say(text, who = '', time) {
    this.narrQueue.push({ text, who, time: time ?? Math.max(3.2, text.length * 0.055) });
  }

  clearSay() { this.hushed?.(); this.narrQueue.length = 0; this.narrT = 0; this.narr.classList.remove('show'); }

  objective(chap, text, sub = '') {
    this.obj.querySelector('.chap').textContent = chap;
    this.obj.querySelector('.text').textContent = text;
    this.obj.querySelector('.sub').innerHTML = this.keys(sub);
  }

  /** On a touch screen, name the on-screen buttons instead of keys. */
  keys(html) {
    if (!this.touchOn || !html) return html;
    return html
      .replace(/<kbd>Shift<\/kbd> \+ <kbd>Space<\/kbd>/g, 'the stick pushed all the way + <kbd>Jump</kbd>')
      .replace(/<kbd>Shift<\/kbd>/g, 'the stick pushed all the way')
      .replace(/ or (left|right) mouse/g, '')
      .replace(/<kbd>(Space|E|Q|F|G|V|X|Esc)<\/kbd>/g, (_, k) => `<kbd>${TOUCH_NAMES[k]}</kbd>`);
  }

  setPrompt(html) {
    if (this._prompt === html) return;
    this._prompt = html;
    this.prompt.innerHTML = this.keys(html) || '';
    this.prompt.classList.toggle('show', !!html);
  }

  setStrip(html) { this.strip.innerHTML = html; this.strip.classList.remove('dim'); clearTimeout(this.stripT); this.stripT = setTimeout(() => this.strip.classList.add('dim'), 16000); }

  setTimer(html) { this.timer.innerHTML = html || ''; }

  showNotice(html) { this.notice.innerHTML = html; this.notice.classList.toggle('show', !!html); }

  /** Where the arrow will go: a ring that closes as the string comes back. */
  archer(on) { this.aimRing ??= this.layer.appendChild(h('div', 'reticle', '<i></i><b></b>')); this.aimRing.classList.toggle("on", on); this.layer.classList.toggle('archer', on); if (this.tbtn?.act) { this.tbtn.act.textContent = on ? 'Bow' : 'Mace'; this.tbtn.heavy.textContent = on ? 'Three' : 'Heavy'; } }
  reticle(on, pull, hot, cool) { const r = this.aimRing; if (!r) return; r.style.opacity = on ? 0.45 + 0.55 * Math.max(pull, hot) : 0; r.firstChild.style.transform = `scale(${(1.7 - 0.95 * pull).toFixed(3)})`; r.classList.toggle('hot', !!hot); r.classList.toggle('full', pull > 0.92); }

  /** A strength to be held just so: k along the bar, lo..hi the gold part of it; null: none. */
  gauge(o) {
    const e = (this.bar ??= this.layer.appendChild(h('div', 'gauge', '<p></p><div><b></b><i></i></div>')));
    e.classList.toggle('on', !!o);
    if (!o) return;
    if (this.barText !== o.text) { this.barText = o.text; e.firstChild.innerHTML = o.text; }
    const [b, i] = e.lastChild.children;
    b.style.left = `${o.lo * 100}%`; b.style.width = `${(o.hi - o.lo) * 100}%`; i.style.left = `${Math.min(1, Math.max(0, o.k)) * 100}%`;
    e.classList.toggle('good', o.k >= o.lo && o.k <= o.hi);
  }

  /** A filmed moment can be passed over. */
  skipping(on) { this.skip ??= this.layer.appendChild(h('div', 'skip')); this.skip.innerHTML = this.touchOn ? 'Mace ▸ skip' : 'Space ▸ skip'; this.skip.classList.toggle('on', on); }

  /**
   * The end of a fight. o: { title, ways: [[key, name]], left: 0..1 of the time to choose, small }, or null.
   */
  finale(o) {
    if (!o && !this.fin) return;
    const F = (this.fin ??= this.layer.appendChild(h('div', 'finale', '<b></b><div class="ways"></div><i><em></em></i>')));
    clearTimeout(this.finT);
    if (!o) { F.classList.remove('on'); this._fin = null; return; }
    const is = o.title + (o.ways ? o.ways.join() : '');
    if (is !== this._fin) {
      this._fin = is;
      F.querySelector('b').textContent = o.title;
      F.querySelector('.ways').innerHTML = (o.ways ?? []).map(([k, name], i) => `<span data-w="${i}">${this.keys(`<kbd>${k}</kbd>`)} ${name}</span>`).join('');
      F.classList.toggle('choose', !!o.ways);
      F.classList.remove('on'); void F.offsetWidth;
    }
    F.classList.add('on');
    F.querySelector('em').style.width = `${100 * Math.max(0, o.left ?? 0)}%`;
    if (!o.ways) this.finT = setTimeout(() => this.finale(null), 2600);
  }

  /** Red at the edge of sight when he is hit. */
  hurt(k) { this.pain = Math.min(1, (this.pain ?? 0) + k); }

  fallen(on) {
    this.fell ??= this.layer.appendChild(h('div', 'fell', '<div>Your life is spent</div><small>Back to the last checkpoint</small>'));
    this.fell.classList.toggle('on', on);
  }

  /** A line of life over each one who has lately been struck. */
  lives(dt, list, camera, from) {
    const L = (this.lifeBars ??= Array.from({ length: 8 }, () => { const e = h('div', 'life', '<i></i>'); this.layer.insertBefore(e, this.vital); return e; }));
    let k = 0;
    for (const n of list) {
      if (k >= L.length) break;
      if (!(n.struck > 0) || !n.full || (n.name && this._boss) || from.distanceTo(n.pos) > 60) continue;
      const v = (this._lv ??= new THREE.Vector3()).copy(n.pos);
      v.y += (n.behave === 'flung' || n.behave === 'down' ? 0.8 : 2.12) * n.scale;
      v.project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      const e = L[k++];
      e.style.display = 'block';
      e.style.opacity = Math.min(1, n.struck);
      e.style.transform = `translate(${((v.x + 1) / 2) * innerWidth - 27}px, ${((1 - v.y) / 2) * innerHeight}px)`;
      e.firstChild.style.width = `${Math.max(0, (n.hp / n.full) * 100)}%`;
    }
    for (; k < L.length; k++) if (L[k].style.display !== 'none') L[k].style.display = 'none';
  }

  /** Where every enemy is: a mark over the head of those in sight, an arrow at
   * the edge toward the nearest of the others. */
  foes(list, camera, from, mark, near) {
    const M = (this.foeMarks ??= Array.from({ length: 12 }, () => { const e = h('div', 'foe', '<svg viewBox="0 0 24 24"><path d="M12 21 3 6l9 4 9-4z"/></svg><span></span>'); this.layer.insertBefore(e, this.vital); return e; }));
    const W = innerWidth, H = innerHeight, v = (this._fv ??= new THREE.Vector3());
    let k = 0, edge = 0;
    const L = list.length > 1 ? [...list].sort((a, b) => a.pos.distanceToSquared(from) - b.pos.distanceToSquared(from)) : list;
    for (const n of L) {
      if (k >= M.length) break;
      const d = n.pos.distanceTo(from);
      v.copy(n.pos); v.y += 2.45 * n.scale;
      v.project(camera);
      const behind = v.z > 1, seen = !behind && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.95;
      if (!seen && edge >= 4) continue;
      const e = M[k++], b = n.mind?.blow;
      let x, y, turn = 0;
      if (seen) { x = ((v.x + 1) / 2) * W; y = ((1 - v.y) / 2) * H; }
      else {
        edge++;
        const vx = behind ? -v.x : v.x, vy = behind ? -Math.abs(v.y) - 0.5 : v.y, a = Math.atan2(vy, vx * (W / H));
        x = W / 2 + Math.cos(a) * 0.44 * W; y = H / 2 - Math.sin(a) * 0.36 * H; turn = -a - Math.PI / 2;
      }
      const cls = `foe on${seen ? '' : ' edge'}${n === mark ? ' mark' : ''}${b && !b.done ? ' strikes' : ''}`;
      if (e.className !== cls) e.className = cls;
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      e.firstChild.style.transform = turn ? `rotate(${turn}rad)` : '';
      const t = !seen || d > near * 0.6 ? `${Math.round(d)} m` : '';
      if (e._t !== t) { e._t = t; e.lastChild.textContent = t; }
    }
    for (; k < M.length; k++) if (M[k].className !== 'foe') M[k].className = 'foe';
  }

  /** Blows in a row, the move just made, and the strength they have given him. */
  fight(on, w, any) {
    if (on !== this._fight) { this._fight = on; this.layer.classList.toggle('fight', on); }
    const n = w.count, C = this.combo;
    C.classList.toggle('on', n > 1);
    if (n > 1) {
      if (n !== this._n) { C.children[0].textContent = n; C.children[1].textContent = w.praise || 'blows'; C.classList.remove('hit'); void C.offsetWidth; C.classList.add('hit'); }
      C.querySelector('i').style.width = `${Math.round(Math.min(1, w.left / 2.6) * 100)}%`;
    }
    this._n = n;
    const name = w.nameT > 0 ? w.name : '';
    if (name !== this._move) { this._move = name; if (name) this.moved.textContent = name; this.moved.classList.toggle('on', !!name); }
    const M = this.vital.querySelector('.might'), f = Math.round(w.full * 100);
    if (f !== this._might) {
      this._might = f;
      M.querySelector('i').style.width = `${f}%`;
      const s = f >= 100 ? 'full' : f >= 50 ? 'half' : '';
      M.className = `might ${s}`;
      const b = this.tbtn.might; if (b) { b.classList.toggle('ready', f >= 50); b.classList.toggle('full', f >= 100); }
    }
  }

  fadeTo(on) { this.fade.classList.toggle('on', on); }

  // ---------------- pause ----------------
  buildPause() {
    const p = (this.pause = h('div', 'pause'));
    p.innerHTML = `<div class="box"><h3>Paused</h3>
      <div class="row">
        <button data-a="resume">Resume</button>
        <button data-a="map">Map</button>
        <button data-a="sound">Sound: on</button>
        <button data-a="music">Music: on</button>
        <button data-a="voice">Voices: on</button>
        <button data-a="quality">Quality: high</button>
        <button data-a="sens">Look speed: 1×</button>
        <button data-a="invert">Look: normal</button>
        <button data-a="blood">Blood: on</button>
        <button data-a="sweep">Motion blur: on</button>
        <button data-a="restart">Restart chapter</button>
        <button data-a="title">Title screen</button>
      </div>
      <div class="go"><button data-a="prev">◂ Previous chapter</button><button data-a="roam">Open world</button><button data-a="next">Next chapter ▸</button></div>
      <div class="hours">Wait until <button data-a="hour" data-h="dawn">dawn</button><button data-a="hour" data-h="noon">noon</button><button data-a="hour" data-h="dusk">dusk</button><button data-a="hour" data-h="night">night</button> <button data-a="sky">Weather: changing</button></div>
      <ol class="list"></ol>
      <h4>Controls</h4>
      <table>
        <tr><td>Move</td><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · sprint <kbd>Shift</kbd></td></tr>
        <tr><td>Look</td><td>Move the mouse (click the scene if it is free), or drag</td></tr>
        <tr><td>Jump · Vāyu's dash</td><td><kbd>Space</kbd> (again in mid-air to dash to a roof)</td></tr>
        <tr><td>Great leap</td><td>Hold <kbd>Space</kbd> standing still, release</td></tr>
        <tr><td>Tail swing</td><td>Hold <kbd>E</kbd> or right mouse; let go on the upswing</td></tr>
        <tr><td>Fight</td><td><kbd>F</kbd> or left mouse: quick blow · <kbd>G</kbd> or right mouse: heavy blow · <kbd>Q</kbd> step aside</td></tr>
        <tr><td>Rows of blows</td><td><kbd>F</kbd><kbd>F</kbd><kbd>F</kbd><kbd>F</kbd> smash · <kbd>F</kbd><kbd>G</kbd> throw them up, strike again in the air · <kbd>F</kbd><kbd>F</kbd><kbd>G</kbd> whirl · <kbd>F</kbd><kbd>F</kbd><kbd>F</kbd><kbd>G</kbd> shake the earth · run and <kbd>F</kbd> charge · jump and <kbd>F</kbd> fall on them</td></tr>
        <tr><td>Vāyu’s strength</td><td><kbd>V</kbd> with the bar half full: the roar · full: the storm. A step aside at the last instant slows the world.</td></tr>
        <tr><td>Dive</td><td><kbd>Q</kbd></td></tr>
        <tr><td>Fly (once unlocked)</td><td><kbd>Shift</kbd> + <kbd>Space</kbd> in the air; steer with the view</td></tr>
        <tr><td>Talk · lift · take</td><td><kbd>F</kbd></td></tr>
        <tr><td>The bow</td><td>Look at the mark; hold <kbd>F</kbd> or left mouse to draw, let go to shoot. A full draw flies flat and strikes hard.</td></tr>
        <tr><td>Dodge</td><td><kbd>Q</kbd> on the ground, with a direction</td></tr>
        <tr><td>Change size</td><td><kbd>X</kbd></td></tr>
        <tr><td>Face the objective</td><td><kbd>T</kbd></td></tr>
        <tr><td>Map</td><td><kbd>M</kbd> or <kbd>Tab</kbd></td></tr>
        <tr><td>Restart chapter</td><td><kbd>R</kbd></td></tr>
      </table>
      </div>`;
    this.layer.appendChild(p);
    p.addEventListener('click', (e) => {
      const a = e.target?.dataset?.a;
      if (a && this.onPause) this.onPause(a, e.target);
    });
  }

  /** What now? shown when a chapter ends. o: { title, end, next }, or null to close. */
  showDone(o, pick) {
    this.donePanel ??= (() => {
      const d = this.layer.appendChild(h('div', 'done'));
      d.addEventListener('click', (e) => { const a = e.target?.dataset?.a; if (a) this.onDone?.(a); });
      addEventListener('keydown', (e) => { if (this.onDone && (e.code === 'Enter' || e.code === 'Space') && !e.repeat && performance.now() - this.doneAt > 600) { e.preventDefault(); e.stopPropagation(); this.onDone(this.doneFirst); } }, true);
      return d;
    })();
    this.onDone = o ? pick : null;
    this.donePanel.classList.toggle('show', !!o);
    if (!o) return;
    this.doneAt = performance.now();
    this.doneFirst = o.next ? 'next' : 'roam';
    this.donePanel.innerHTML = `<div class="box"><small>Chapter complete</small><h3>${o.title}</h3>${o.end ? `<p>${o.end}</p>` : ''}
      <button class="main" data-a="${this.doneFirst}">${o.next ? `Go on · ${o.next}` : 'Wander the open world'}</button>
      <div class="row">${o.next ? '<button data-a="roam">Stay and explore the open world</button>' : ''}<button data-a="again">Play this chapter again</button></div></div>`;
  }

  /** The chapters, to go to any that is open. */
  listChapters({ index, chapters, mayPlay, mayRoam }) {
    const P = this.pause, q = (a) => P.querySelector(`[data-a=${a}]`), at = index < 0 ? chapters.findIndex((c) => c.id === 'mahendra') : index;
    q('prev').disabled = !mayPlay(at - 1); q('next').disabled = !mayPlay(at + 1); q('roam').disabled = !mayRoam || index < 0;
    q('roam').title = mayRoam ? '' : 'Opens when you finish your first chapter';
    q('restart').textContent = index < 0 ? 'Back to a known place' : 'Restart chapter';
    P.querySelector('.hours').style.display = index < 0 ? '' : 'none';
    P.querySelector('.list').innerHTML = chapters.map((c, i) => `<li><button data-a="chapter" data-i="${i}" ${mayPlay(i) ? '' : 'disabled title="Finish the chapter before it to open this one"'} class="${i === index ? 'on' : ''}"><i>${i + 1}</i>${c.title}</button></li>`).join('');
  }

  showPause(v, state) {
    this.pause.classList.toggle('show', v);
    if (state?.chapters) this.listChapters(state);
    if (state) {
      this.pause.querySelector('[data-a=sound]').textContent = `Sound: ${state.sound ? 'on' : 'off'}`;
      this.pause.querySelector('[data-a=voice]').textContent = `Voices: ${state.voice ? 'on' : 'off'}`;
      this.pause.querySelector('[data-a=music]').textContent = `Music: ${state.music ? 'on' : 'off'}`;
      this.pause.querySelector('[data-a=blood]').textContent = `Blood: ${state.blood ? 'on' : 'off'}`;
      this.pause.querySelector('[data-a=sweep]').textContent = `Motion blur: ${state.sweep ? 'on' : 'off'}`;
      if (state.sky) this.pause.querySelector('[data-a=sky]').textContent = `Weather: ${state.sky}`;
      this.pause.querySelector('[data-a=quality]').textContent = `Quality: ${state.quality}`;
      if (state.sens != null) this.pause.querySelector('[data-a=sens]').textContent = `Look speed: ${state.sens}×`;
      if (state.invertY != null) this.pause.querySelector('[data-a=invert]').textContent = `Look: ${state.invertY ? 'inverted' : 'normal'}`;
    }
  }

  // ---------------- touch ----------------
  buildTouch() {
    const t = (this.touch = h('div', 'touch'));
    this.tbtn = {};
    for (const [k, label] of [['swing', 'Swing'], ['jump', 'Jump'], ['dive', 'Dive'], ['act', 'Mace'], ['heavy', 'Heavy'], ['might', 'Power'], ['size', 'Size'], ['map', 'Map'], ['pause', '❚❚']]) {
      const b = h('div', `tbtn ${k === 'map' ? 'tmap' : k === 'pause' ? 'tpause' : k}`, label);
      t.appendChild(b);
      this.tbtn[k] = b;
    }
    this.layer.appendChild(t);
  }

  enableTouch(input) {
    this.touchOn = true;
    this.touch.classList.add('on');
    this.layer.classList.add('touchui');
    for (const [k, el] of Object.entries(this.tbtn)) input.bindTouchButton(el, k);
  }

  // ---------------- per frame ----------------
  update(dt, s) {
    // Narration queue.
    if (this.narrQueue.length) {
      // One voice at a time: the teller waits for whoever is speaking.
      if (this.narrT <= 0 && this.busy?.()) return this.rest_(dt, s);
      if (this.narrT <= 0) {
        const n = this.narrQueue[0];
        n.voice = this.tell?.(n);
        if (n.voice) n.time = Math.max(n.time * 0.6, n.voice.len + 0.8);
        this.narr.innerHTML = (n.who ? `<span class="who">${n.who}</span>` : '') + n.text;
        this.narr.classList.add('show');
        this.narrT = n.time;
      }
      const h = this.narrQueue[0].voice;
      if (!h || h.began !== null || h.over) this.narrT -= dt; // (a recording may still be on its way)
      if (this.narrT <= 0) {
        this.narrQueue.shift();
        this.narr.classList.remove('show');
        this.narrT = 0;
      }
    }
    this.rest_(dt, s);
  }

  rest_(dt, s) {
    // His strength, while it is less than whole or there is a fight; and that
    // of whoever stands against him by name.
    this.vital.classList.toggle('on', s.fight || s.health < 0.995);
    const life = Math.round(s.health * 100);
    if (life !== this._life) { this._life = life; const i = this.vital.querySelector('i'); i.style.width = this.vital.querySelector('u').style.width = `${life}%`; i.classList.toggle('low', life < 30); this.vital.querySelector('em').textContent = life; }
    this._boss = !!s.boss;
    this.foeBar.classList.toggle('on', !!s.boss);
    if (s.boss) { this.foeBar.querySelector('span').textContent = s.boss.name; this.foeBar.querySelector('i').style.width = `${Math.max(0, s.boss.k * 100)}%`; }
    this.pain = Math.max(0, (this.pain ?? 0) - dt * 1.7);
    const red = Math.max(this.pain, s.health < 0.3 ? 0.35 : 0);
    if (red !== this._red) { this._red = red; this.red.style.opacity = red; }
    // Leap charge ring.
    const arc = this.ring.querySelector('.arc');
    this.ring.classList.toggle('on', s.charge > 0.02);
    arc.setAttribute('stroke-dashoffset', String(138.2 * (1 - s.charge)));
    arc.setAttribute('stroke', s.charge > 0.95 ? '#ffffff' : '#ffcf6a');
    this.flow.querySelector('i').style.width = `${Math.round(s.flow * 100)}%`;
    this.eye.classList.toggle('on', s.seen > 0.01);
    this.eye.querySelector('i').style.width = `${Math.round(s.seen * 100)}%`;
  }

  /** Point at a world target: on-screen marker or edge arrow. */
  pointAt(target, camera, playerPos, label = '') {
    if (!target) { this.arrow.style.display = 'none'; this.marker.style.display = 'none'; return; }
    const W = innerWidth, H = innerHeight;
    const v = target.clone().project(camera);
    const behind = v.z > 1;
    const d = playerPos.distanceTo(target);
    const dist = d > 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
    if (!behind && Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.9) {
      this.arrow.style.display = 'none';
      this.marker.style.display = 'block';
      this.marker.style.left = `${((v.x + 1) / 2) * W}px`;
      this.marker.style.top = `${((1 - v.y) / 2) * H}px`;
      this.marker.querySelector('.lbl').textContent = `${label ? label + ' · ' : ''}${dist}`;
      return;
    }
    this.marker.style.display = 'none';
    let x = v.x, y = v.y;
    if (behind) { x = -x; y = -Math.abs(y) - 0.5; }
    const ang = Math.atan2(y, x * (W / H));
    const rx = 0.42 * W, ry = 0.4 * H;
    const px = W / 2 + Math.cos(ang) * rx, py = H / 2 - Math.sin(ang) * ry;
    this.arrow.style.display = 'block';
    this.arrow.style.left = `${px}px`;
    this.arrow.style.top = `${py}px`;
    this.arrow.querySelector('svg').style.transform = `rotate(${Math.PI / 2 - ang}rad)`;
    this.arrow.querySelector('.dist').textContent = dist;
  }

  // ---------------- minimap ----------------
  buildMap(world) {
    // Two painted layers: the whole sea crossing, coarse, and Lanka in detail.
    const paint = (S, cx, cz, span, detail) => {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const img = g.createImageData(S, S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const x = cx + (i / S - 0.5) * span, z = cz + (j / S - 0.5) * span;
        const hh = heightAt(x, z);
        const k = (j * S + i) * 4;
        if (hh < 0) { const d = Math.max(-40, hh); img.data[k] = 14 - d * 0.1; img.data[k + 1] = 44 + d * 0.5; img.data[k + 2] = 72 + d * 0.4; }
        else if (hh < 3) { img.data[k] = 170; img.data[k + 1] = 150; img.data[k + 2] = 110; }
        else { const v = Math.min(1, hh / 330); img.data[k] = 60 + v * 90; img.data[k + 1] = 92 + v * 40; img.data[k + 2] = 48 + v * 40; }
        img.data[k + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      return { canvas: c, S, span, cx, cz, g };
    };
    const world2 = paint(320, WORLD.cx, WORLD.cz, WORLD.size, false);
    const lanka = paint(512, LANKA.x, LANKA.z, 2400, true);
    const g = lanka.g, S = lanka.S, span = lanka.span;
    const toPx = (x, z) => [((x - lanka.cx) / span + 0.5) * S, ((z - lanka.cz) / span + 0.5) * S];
    g.strokeStyle = '#ffcf6a';
    g.lineWidth = 2;
    g.beginPath();
    const [cx, cz] = toPx(0, 0);
    g.arc(cx, cz, (LANKA.wallR / span) * S, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#e8dcc4';
    for (const r of world.roofs) {
      const [x, z] = toPx(r.x, r.z);
      g.save(); g.translate(x, z); g.rotate(-r.yaw);
      g.fillRect((-r.w / 2 / span) * S, (-r.d / 2 / span) * S, (r.w / span) * S, (r.d / span) * S);
      g.restore();
    }
    g.fillStyle = '#3a8a3a';
    const [gx, gz] = toPx(GROVE.x, GROVE.z);
    g.beginPath(); g.arc(gx, gz, (GROVE.r / span) * S, 0, Math.PI * 2); g.fill();
    this.mapLayers = [world2, lanka];
    // The full map's wide view: from the snows and Ayodhyā to Laṅkā.
    this.crossing = paint(560, 0, -1950, 8800, false);
    this.setu = world.setu;
    this.mapBase = true;
  }

  drawMap(playerPos, yaw, targets, burning, foes = []) {
    if (!this.mapBase) return;
    const g = this.mapCanvas.getContext('2d');
    const C = this.mapCanvas.width;
    const metres = 700; // across the minimap
    const scale = C / metres;
    g.save();
    g.fillStyle = '#0b1622';
    g.fillRect(0, 0, C, C);
    g.translate(C / 2, C / 2);
    g.rotate(yaw);
    for (const L of this.mapLayers) {
      const pxPerM = L.S / L.span;
      // Skip the detailed layer when it is out of view.
      if (L.span < 3000 && Math.hypot(playerPos.x - L.cx, playerPos.z - L.cz) > L.span / 2 + metres) continue;
      g.save();
      g.scale(scale / pxPerM, scale / pxPerM);
      const px = ((playerPos.x - L.cx) / L.span + 0.5) * L.S, pz = ((playerPos.z - L.cz) / L.span + 0.5) * L.S;
      g.imageSmoothingEnabled = true;
      g.drawImage(L.canvas, -px, -pz);
      g.restore();
    }
    if (burning) {
      g.fillStyle = '#ff6a20';
      for (const r of burning) {
        const x = (r.x - playerPos.x) * scale, z = (r.z - playerPos.z) * scale;
        g.beginPath(); g.arc(x, z, 4, 0, Math.PI * 2); g.fill();
      }
    }
    g.restore();
    // Targets, clamped to the rim.
    for (const t of targets) {
      if (!t) continue;
      let dx = (t.x - playerPos.x) * scale, dz = (t.z - playerPos.z) * scale;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      let x = dx * c - dz * s, y = dx * s + dz * c;
      const r = Math.hypot(x, y), R = C / 2 - 14;
      if (r > R) { x *= R / r; y *= R / r; }
      g.fillStyle = '#ffcf6a';
      g.beginPath(); g.arc(C / 2 + x, C / 2 + y, 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#3a1a10'; g.lineWidth = 3; g.stroke();
    }
    for (const n of foes) {
      const dx = (n.pos.x - playerPos.x) * scale, dz = (n.pos.z - playerPos.z) * scale, c = Math.cos(yaw), s = Math.sin(yaw);
      let x = dx * c - dz * s, y = dx * s + dz * c;
      const r = Math.hypot(x, y), R = C / 2 - 12;
      if (r > R) { x *= R / r; y *= R / r; }
      g.fillStyle = '#ff4a30'; g.beginPath(); g.arc(C / 2 + x, C / 2 + y, 7, 0, Math.PI * 2); g.fill();
    }
    // The player, pointing up.
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(C / 2, C / 2 - 14); g.lineTo(C / 2 + 9, C / 2 + 10); g.lineTo(C / 2, C / 2 + 5); g.lineTo(C / 2 - 9, C / 2 + 10);
    g.closePath(); g.fill();
  }

  // ---------------- conversation ----------------
  dialogue(v) {
    this.dlg.classList.toggle('show', v);
    this.layer.classList.toggle('talking', v);
    if (!v) { this.dlg.querySelector('.opts').innerHTML = ''; this.dlg.querySelector('.say').textContent = ''; }
  }

  dialogueLine(who, text, done) {
    const w = this.dlg.querySelector('.who');
    w.textContent = who;
    w.style.display = who ? '' : 'none';
    this.dlg.classList.toggle('narration', !who);
    this.dlg.querySelector('.say').textContent = text;
    this.dlg.querySelector('.opts').innerHTML = '';
    const more = this.dlg.querySelector('.more');
    more.textContent = this.touch.classList.contains('on') ? 'Tap ▸' : 'Space ▸';
    more.style.visibility = done ? 'visible' : 'hidden';
  }

  dialogueChoices(list, pick, who) {
    this.dlg.querySelector('.who').textContent = who ?? 'Hanumān';
    this.dlg.querySelector('.who').style.display = '';
    this.dlg.classList.remove('narration');
    this.dlg.querySelector('.say').textContent = '';
    this.dlg.querySelector('.more').style.visibility = 'hidden';
    this.dlg.querySelector('.opts').innerHTML = list.map((t, i) => `<li data-i="${i}" class="${i === pick ? 'on' : ''}"><kbd>${i + 1}</kbd>${t}</li>`).join('');
  }

  // ---------------- full map ----------------
  showBigMap(v, playerPos) {
    this.big.classList.toggle('show', v);
    if (v) {
      const inLanka = Math.hypot(playerPos.x - LANKA.x, playerPos.z - LANKA.z) < 1150;
      this.bigView = inLanka ? 'lanka' : 'crossing';
      this.bigDirty = true;
    }
  }

  /** North-up full map: the island or the whole crossing, labelled. */
  drawBigMap(playerPos, heading, target, burning, wander = null) {
    if (!this.mapBase || !this.big.classList.contains('show')) return;
    for (const b of this.big.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.v === this.bigView);
    const L = this.bigView === 'lanka' ? this.mapLayers[1] : this.crossing;
    const g = this.bigCanvas.getContext('2d');
    const C = this.bigCanvas.width;
    const k = C / L.span;
    const P = (x, z) => [(x - L.cx) * k + C / 2, (z - L.cz) * k + C / 2];
    g.imageSmoothingEnabled = true;
    g.drawImage(L.canvas, 0, 0, C, C);
    const label = (x, z, text, big = false) => {
      const [px, py] = P(x, z);
      if (px < 0 || py < 0 || px > C || py > C) return;
      g.font = `${big ? 600 : 400} ${big ? 30 : 22}px "Cormorant Garamond", serif`;
      g.textAlign = 'center';
      g.lineWidth = 5; g.strokeStyle = '#120a14cc'; g.strokeText(text, px, py);
      g.fillStyle = big ? '#ffcf6a' : '#fff2dc'; g.fillText(text, px, py);
    };
    if (this.bigView === 'lanka') {
      for (const gt of LANKA.gates) {
        const x = Math.cos(gt.a) * (LANKA.wallR + 40), z = Math.sin(gt.a) * (LANKA.wallR + 40);
        label(x, z + 8, gt.name.replace(' gate', ''));
      }
      label(LANKA.x, LANKA.z + 8, 'Rāvaṇa’s palace', true);
      label(GROVE.x, GROVE.z + GROVE.r + 30, 'Aśoka grove');
      label(TEMPLE_HILL.x, TEMPLE_HILL.z + TEMPLE_HILL.r + 24, 'Caitya hill');
      label(ARISTA.x, ARISTA.z + 8, 'Ariṣṭa');
    } else {
      label(MAHENDRA.x, MAHENDRA.z + 8, 'Mount Mahendra', true);
      label(PAMPA.x + 40, PAMPA.z + 240, 'Pampā');
      label(RISHYAMUKA.x - 330, RISHYAMUKA.z + 60, 'Ṛṣyamūka');
      label(KISHKINDHA.x, KISHKINDHA.z + 8, 'Kiṣkindhā', true);
      label(AYODHYA.x, AYODHYA.z + 8, 'Ayodhyā', true);
      for (const [p, t] of [[SIDDHASHRAMA, 'Siddhāśrama'], [MITHILA, 'Mithilā'], [CHITRAKUTA, 'Citrakūṭa'], [PANCHAVATI, 'Pañcavaṭī'], [VALMIKI, 'Vālmīki’s hermitage'], [CAVE, 'Svayaṃprabhā’s cave']]) label(p.x, p.z + 8, t);
      label(OSHADHI.x, OSHADHI.z + 60, 'The snows');
      if (this.setu?.laid) { const [ax, ay] = P(SETU.x0, SETU.z0), [bx, by] = P(SETU.x1, SETU.z1); g.strokeStyle = '#e8d2a0'; g.lineWidth = 5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
      label(MAINAKA.x + 260, MAINAKA.z + 8, 'Maināka');
      label(SURASA.x - 260, SURASA.z + 8, 'Surasā');
      label(SIMHIKA.x + 260, SIMHIKA.z + 8, 'Siṁhikā');
      label(LANKA.x, LANKA.z + 8, 'Laṅkā', true);
      label(ARISTA.x - 300, ARISTA.z + 8, 'Ariṣṭa');
    }
    // The open world: places found, and those not found yet; click one to go there.
    this.spots = [];
    this.big.querySelector('.legend .go').style.display = wander ? '' : 'none';
    if (wander) for (const pl of wander.places) {
      const [x, y] = P(pl.at.x, pl.at.z), had = wander.journal.found.includes(pl.id);
      if (x < 0 || y < 0 || x > C || y > C) continue;
      g.beginPath(); g.arc(x, y, had ? 10 : 7, 0, Math.PI * 2);
      g.fillStyle = had ? '#ffcf6a' : '#ffffff30'; g.strokeStyle = had ? '#3a1a10' : '#ffffff70'; g.lineWidth = 2.5; g.fill(); g.stroke();
      if (had) this.spots.push({ x, y, pl });
    }
    const over = this.over && this.spots.find((q) => Math.hypot(q.x - this.over[0], q.y - this.over[1]) < 24);
    this.bigCanvas.style.cursor = over ? 'pointer' : '';
    if (over) { const [x, z] = [over.pl.at.x, over.pl.at.z]; label(x, z - 22 / k, over.pl.name, true); }
    if (burning) {
      g.fillStyle = '#ff6a20';
      for (const r of burning) { const [x, y] = P(r.x, r.z); g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
    }
    if (target) {
      const [x, y] = P(target.x, target.z);
      g.fillStyle = '#ffcf6a'; g.strokeStyle = '#3a1a10'; g.lineWidth = 3;
      g.beginPath(); g.arc(Math.min(C - 12, Math.max(12, x)), Math.min(C - 12, Math.max(12, y)), 11, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // The player, pointing where he faces (heading 0 faces +z, down the map).
    const [x, y] = P(playerPos.x, playerPos.z);
    g.save();
    g.translate(Math.min(C - 16, Math.max(16, x)), Math.min(C - 16, Math.max(16, y)));
    g.rotate(Math.PI - heading);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#120a14'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -18); g.lineTo(12, 13); g.lineTo(0, 6); g.lineTo(-12, 13); g.closePath();
    g.stroke(); g.fill();
    g.restore();
  }
}
