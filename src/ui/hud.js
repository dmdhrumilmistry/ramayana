// DOM heads-up display: title, chapter cards, narration from the book,
// objective, off-screen pointer, a rotating minimap, meters, pause menu and
// the touch controls.

import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/yatra-one/400.css';
import * as THREE from 'three';
import { LANKA, GROVE, WORLD } from '../world/layout.js';
import { heightAt } from '../world/terrain.js';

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
    this.fade = h('div', 'fade');
    this.notice = h('div', 'notice');
    L.append(this.obj, this.timer, this.marker, this.arrow, this.narr, this.card, this.prompt, this.strip, this.meters, this.map, this.fade, this.notice);
    this.buildPause();
    this.buildTouch();
    this.narrQueue = [];
    this.narrT = 0;
    this.mapBase = null;
  }

  // ---------------- title ----------------
  title({ onPlay, chapters, unlocked }) {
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
    <div class="credit">Text quoted from <i>Rāmāyaṇa</i>, retold by Krishna Dharma (vedabase.io). Everything you see and hear is made in code. Characters are modelled from scratch in Blender, on skeletons from CC0 MakeHuman data, with CMU motion capture.</div>`;
    this.root.appendChild(t);
    this.titleEl = t;
    const play = t.querySelector('.play');
    play.addEventListener('click', () => onPlay(0));
    const ch = t.querySelector('.chapters');
    chapters.forEach((c, i) => {
      const b = h('button', '', `${i + 1}. ${c.title}`);
      b.disabled = i > unlocked;
      b.addEventListener('click', () => onPlay(i));
      ch.appendChild(b);
    });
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
    clearTimeout(this.cardT);
    this.cardT = setTimeout(() => this.card.classList.remove('show'), 5200);
  }

  /** Queue a narration line: { text, who, time } */
  say(text, who = '', time) {
    this.narrQueue.push({ text, who, time: time ?? Math.max(3.2, text.length * 0.055) });
  }

  clearSay() { this.narrQueue.length = 0; this.narrT = 0; this.narr.classList.remove('show'); }

  objective(chap, text, sub = '') {
    this.obj.querySelector('.chap').textContent = chap;
    this.obj.querySelector('.text').textContent = text;
    this.obj.querySelector('.sub').innerHTML = sub;
  }

  setPrompt(html) {
    if (this._prompt === html) return;
    this._prompt = html;
    this.prompt.innerHTML = html || '';
    this.prompt.classList.toggle('show', !!html);
  }

  setStrip(html) { this.strip.innerHTML = html; this.strip.classList.remove('dim'); clearTimeout(this.stripT); this.stripT = setTimeout(() => this.strip.classList.add('dim'), 16000); }

  setTimer(html) { this.timer.innerHTML = html || ''; }

  showNotice(html) { this.notice.innerHTML = html; this.notice.classList.toggle('show', !!html); }

  fadeTo(on) { this.fade.classList.toggle('on', on); }

  // ---------------- pause ----------------
  buildPause() {
    const p = (this.pause = h('div', 'pause'));
    p.innerHTML = `<div class="box"><h3>Paused</h3>
      <table>
        <tr><td>Move</td><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · sprint <kbd>Shift</kbd></td></tr>
        <tr><td>Look</td><td>Click to capture the mouse, then move it</td></tr>
        <tr><td>Jump · Vāyu's dash</td><td><kbd>Space</kbd> (again in mid-air to dash to a roof)</td></tr>
        <tr><td>Great leap</td><td>Hold <kbd>Space</kbd> standing still, release</td></tr>
        <tr><td>Tail swing</td><td>Hold <kbd>E</kbd> or right mouse; let go on the upswing</td></tr>
        <tr><td>Dive</td><td><kbd>Q</kbd></td></tr>
        <tr><td>Fly (once unlocked)</td><td><kbd>Shift</kbd> + <kbd>Space</kbd> in the air; steer with the view</td></tr>
        <tr><td>Mace · interact</td><td><kbd>F</kbd> or left mouse</td></tr>
        <tr><td>Change size</td><td><kbd>X</kbd></td></tr>
        <tr><td>Face the objective</td><td><kbd>T</kbd></td></tr>
        <tr><td>Restart chapter</td><td><kbd>R</kbd></td></tr>
      </table>
      <div class="row">
        <button data-a="resume">Resume</button>
        <button data-a="sound">Sound: on</button>
        <button data-a="quality">Quality: high</button>
        <button data-a="restart">Restart chapter</button>
        <button data-a="title">Chapters</button>
      </div></div>`;
    this.layer.appendChild(p);
    p.addEventListener('click', (e) => {
      const a = e.target?.dataset?.a;
      if (a && this.onPause) this.onPause(a, e.target);
    });
  }

  showPause(v, state) {
    this.pause.classList.toggle('show', v);
    if (state) {
      this.pause.querySelector('[data-a=sound]').textContent = `Sound: ${state.sound ? 'on' : 'off'}`;
      this.pause.querySelector('[data-a=quality]').textContent = `Quality: ${state.quality}`;
    }
  }

  // ---------------- touch ----------------
  buildTouch() {
    const t = (this.touch = h('div', 'touch'));
    this.tbtn = {};
    for (const [k, label] of [['swing', 'Swing'], ['jump', 'Jump'], ['dive', 'Dive'], ['act', 'Mace'], ['size', 'Size'], ['pause', '❚❚']]) {
      const b = h('div', `tbtn ${k}`, label);
      t.appendChild(b);
      this.tbtn[k] = b;
    }
    this.layer.appendChild(t);
  }

  enableTouch(input) {
    this.touch.classList.add('on');
    for (const [k, el] of Object.entries(this.tbtn)) input.bindTouchButton(el, k);
  }

  // ---------------- per frame ----------------
  update(dt, s) {
    // Narration queue.
    if (this.narrQueue.length) {
      if (this.narrT <= 0) {
        const n = this.narrQueue[0];
        this.narr.innerHTML = (n.who ? `<span class="who">${n.who}</span>` : '') + n.text;
        this.narr.classList.add('show');
        this.narrT = n.time;
      }
      this.narrT -= dt;
      if (this.narrT <= 0) {
        this.narrQueue.shift();
        this.narr.classList.remove('show');
        this.narrT = 0;
      }
    }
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
    this.mapBase = true;
  }

  drawMap(playerPos, yaw, targets, burning) {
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
    // The player, pointing up.
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(C / 2, C / 2 - 14); g.lineTo(C / 2 + 9, C / 2 + 10); g.lineTo(C / 2, C / 2 + 5); g.lineTo(C / 2 - 9, C / 2 + 10);
    g.closePath(); g.fill();
  }
}
