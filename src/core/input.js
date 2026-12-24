// Keyboard + mouse, standard gamepad and touch, folded into one intent:
// a camera-relative move stick, a look delta and a few buttons. Button edges
// are latched so a tap between two physics ticks still counts once.

const BUTTONS = ['jump', 'swing', 'dive', 'sprint', 'act', 'size', 'face', 'pause', 'restart', 'walk', 'map', 'next', 'c1', 'c2', 'c3', 'c4', 'heavy', 'might'];

export class Input {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.zoom = 0;
    this.held = {};
    this.pressed = {};
    this.released = {};
    this.sources = {};
    for (const b of BUTTONS) { this.held[b] = false; this.pressed[b] = false; this.released[b] = false; this.sources[b] = new Set(); }
    this.keys = new Set();
    this.device = 'keys';
    this.locked = false;
    this.touch = { stick: null, look: null, buttons: new Map() };
    this.enabled = true;
    // Look settings, from the pause menu.
    this.sens = Number(localStorage.getItem('sundara.sens')) || 1;
    this.invertY = localStorage.getItem('sundara.invertY') === '1';
    this.listen(canvas, ui);
  }

  press(b, src) {
    const s = this.sources[b];
    if (s.size === 0) { this.held[b] = true; this.pressed[b] = true; }
    s.add(src);
  }

  release(b, src) {
    const s = this.sources[b];
    if (!s.has(src)) return;
    s.delete(src);
    if (s.size === 0) { this.held[b] = false; this.released[b] = true; }
  }

  /** Capture the mouse for camera look; call from a click handler. */
  lockMouse() {
    if (this.locked || matchMedia('(pointer: coarse)').matches) return;
    try {
      const r = this.canvas.requestPointerLock?.();
      r?.catch?.(() => {});
    } catch { /* not allowed here: dragging still steers */ }
  }

  clearAll() {
    for (const b of BUTTONS) {
      if (this.held[b]) this.released[b] = true;
      this.held[b] = false;
      this.sources[b].clear();
    }
    this.keys.clear();
  }

  listen(canvas) {
    const KEYMAP = {
      Space: 'jump', KeyE: 'swing', KeyQ: 'dive', ControlLeft: 'dive', ShiftLeft: 'sprint', ShiftRight: 'sprint',
      KeyF: 'act', KeyX: 'size', KeyT: 'face', Escape: 'pause', KeyP: 'pause', KeyR: 'restart', KeyC: 'walk', KeyG: 'heavy', KeyV: 'might', KeyM: 'map', Tab: 'map', Enter: 'next', NumpadEnter: 'next', Digit1: 'c1', Digit2: 'c2', Digit3: 'c3', Digit4: 'c4',
    };
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.target && e.target.tagName === 'INPUT') return;
      this.device = 'keys';
      this.keys.add(e.code);
      const b = KEYMAP[e.code];
      if (b) { this.press(b, 'k' + e.code); if (e.code !== 'Escape') e.preventDefault(); }
      if (e.code === 'Tab') e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      const b = KEYMAP[e.code];
      if (b) this.release(b, 'k' + e.code);
    });
    addEventListener('blur', () => this.clearAll());
    document.addEventListener('visibilitychange', () => document.hidden && this.clearAll());

    canvas.addEventListener('mousedown', (e) => {
      this.device = 'keys';
      if (!this.locked && e.button === 0 && this.enabled) {
        this.lockMouse();
        return;
      }
      if (e.button === 0) this.press('act', 'm0');
      if (e.button === 2) this.press(this.fighting ? 'heavy' : 'swing', 'm2');
      if (e.button === 1) { e.preventDefault(); this.press('might', 'm1'); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.release('act', 'm0');
      if (e.button === 2) { this.release('swing', 'm2'); this.release('heavy', 'm2'); }
      if (e.button === 1) this.release('might', 'm1');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      this.skipMove = 2;
      // Esc while locked is eaten by the browser to release the mouse.
      if (was && !this.locked) this.onUnlock?.();
    });
    addEventListener('mousemove', (e) => {
      // Without pointer lock (refused, or in a frame that forbids it) a drag
      // with either button still steers the camera.
      if (!this.locked && !(this.enabled && e.buttons & 3 && e.target === canvas)) return;
      if (this.skipMove > 0) { this.skipMove--; return; }
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      this.look.x += e.movementX * 0.0026 * this.sens;
      this.look.y += e.movementY * 0.00225 * this.sens * (this.invertY ? -1 : 1);
    });
    canvas.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });

    // Touch.
    const opts = { passive: false };
    canvas.addEventListener('touchstart', (e) => this.onTouch(e, 'start'), opts);
    canvas.addEventListener('touchmove', (e) => this.onTouch(e, 'move'), opts);
    canvas.addEventListener('touchend', (e) => this.onTouch(e, 'end'), opts);
    canvas.addEventListener('touchcancel', (e) => this.onTouch(e, 'end'), opts);
    addEventListener('gamepadconnected', () => { this.pad = true; });
  }

  /** Touch buttons are DOM elements made by the HUD; they call this. */
  bindTouchButton(el, button) {
    const down = (e) => { e.preventDefault(); this.device = 'touch'; this.press(button, 't' + button); el.classList.add('on'); navigator.vibrate?.(10); };
    const up = (e) => { e.preventDefault(); this.release(button, 't' + button); el.classList.remove('on'); };
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
    el.addEventListener('mousedown', down);
    el.addEventListener('mouseup', up);
  }

  onTouch(e, phase) {
    e.preventDefault();
    this.device = 'touch';
    const W = innerWidth, H = innerHeight;
    for (const t of e.changedTouches) {
      if (phase === 'start') {
        if (!this.touch.stick && t.clientX < W * 0.45 && t.clientY > H * 0.4) {
          this.touch.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
        } else if (!this.touch.look) {
          this.touch.look = { id: t.identifier, x: t.clientX, y: t.clientY };
        }
      } else if (phase === 'move') {
        const s = this.touch.stick;
        if (s && s.id === t.identifier) {
          s.x = t.clientX; s.y = t.clientY;
          const R = 52;
          let dx = s.x - s.ox, dy = s.y - s.oy;
          const d = Math.hypot(dx, dy);
          if (d > R) { s.ox += (dx / d) * (d - R); s.oy += (dy / d) * (d - R); dx = s.x - s.ox; dy = s.y - s.oy; }
        }
        const l = this.touch.look;
        if (l && l.id === t.identifier) {
          this.look.x += (t.clientX - l.x) * 0.008 * this.sens;
          this.look.y += (t.clientY - l.y) * 0.0056 * this.sens * (this.invertY ? -1 : 1);
          l.x = t.clientX; l.y = t.clientY;
        }
      } else {
        if (this.touch.stick && this.touch.stick.id === t.identifier) this.touch.stick = null;
        if (this.touch.look && this.touch.look.id === t.identifier) this.touch.look = null;
      }
    }
  }

  /** Called once per frame before simulation. */
  poll(dt) {
    let mx = 0, my = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) my += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
    if (k.has('KeyD')) mx += 1;
    if (k.has('KeyA')) mx -= 1;
    if (k.has('ArrowLeft')) this.look.x -= 2.35 * dt;
    if (k.has('ArrowRight')) this.look.x += 2.35 * dt;
    const s = this.touch.stick;
    if (s) {
      const dx = (s.x - s.ox) / 52, dy = (s.y - s.oy) / 52;
      if (Math.hypot(dx, dy) > 0.08) { mx = dx; my = -dy; }
      if (Math.hypot(dx, dy) > 0.92) this.press('sprint', 'tstick'); else this.release('sprint', 'tstick');
    }
    // Gamepad.
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || p.mapping !== 'standard') continue;
      const dz = (x, y, d) => { const m = Math.hypot(x, y); if (m < d) return [0, 0]; const sc = (m - d) / (1 - d) / m; return [x * sc, y * sc]; };
      const [lx, ly] = dz(p.axes[0], p.axes[1], 0.16);
      const [rx, ry] = dz(p.axes[2], p.axes[3], 0.14);
      if (lx || ly) { mx = lx; my = -ly; this.device = 'pad'; }
      this.look.x += rx * 2.8 * dt * this.sens;
      this.look.y += ry * 1.6 * dt * this.sens * (this.invertY ? -1 : 1);
      const map = { 0: 'jump', 7: 'swing', 1: 'dive', 6: 'sprint', 2: 'act', 3: this.fighting ? 'heavy' : 'size', 5: 'might', 11: 'face', 9: 'pause', 8: 'restart' };
      for (const [i, b] of Object.entries(map)) {
        const v = p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4);
        if (v) { this.press(b, 'g' + i); this.device = 'pad'; } else this.release(b, 'g' + i);
      }
      if (p.buttons[4]?.pressed) this.zoom -= dt * 6;
      if (p.buttons[5]?.pressed && !this.fighting) this.zoom += dt * 6;
      this.padRef = p;
    }
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    this.move.x = mx; this.move.y = my;
  }

  /** Clear edges after a physics tick consumed them. */
  consume() {
    for (const b of BUTTONS) { this.pressed[b] = false; this.released[b] = false; }
  }

  takeLook() {
    const l = { x: this.look.x, y: this.look.y };
    this.look.x = 0; this.look.y = 0;
    return l;
  }

  rumble(strength = 0.5, ms = 80) {
    const p = this.padRef;
    p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch?.(() => {});
    if (this.device === 'touch') navigator.vibrate?.(Math.min(30, ms / 4));
  }
}
