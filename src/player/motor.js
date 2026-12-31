// Hanumān's body. A capsule (two spheres) moving through the analytic world,
// with these modes:
//   ground  run, sprint, the charged leap of the son of Vāyu
//   air     ballistic flight that the stick can only bend
//   swing   the tail caught on a finial, tree or archway: a one-way rope
//   zip     Vāyu's dash to a perch, with a timed spring off it
//   climb   up palace walls and gate towers
//   wallrun along a wall met at a glance
//   swim    where the water is over his depth; in the shallows he wades
//   fly     the great leap across the ocean
// The rope, release, flow and air-control rules follow the techniques of
// swing city, retuned for a smaller, golden city and a much stronger hero.

import * as THREE from 'three';
import { clamp, smoothstep, lerp, damp } from '../core/math.js';
import { heightAt, normalAt } from '../world/terrain.js';
import { SEA } from '../world/layout.js';
import { BLOWS } from '../game/combat.js';

const G = 23.5;
// The chase camera's resting tilt: flight with the view here holds altitude.
export const FLY_LEVEL = 0.22;
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _n = new THREE.Vector3();
// How deep a swimmer hangs, in body sizes: feet this far under, the water
// at his collarbones. Shallower than this his feet reach the bottom.
export const FLOAT = 1.36;

/** Spatial hash for anchor points so the search stays local. */
export class AnchorIndex {
  constructor(list, cell = 40) {
    this.cell = cell;
    this.map = new Map();
    this.list = list;
    for (const a of list) {
      const k = this.key(Math.floor(a.x / cell), Math.floor(a.z / cell));
      if (!this.map.has(k)) this.map.set(k, []);
      this.map.get(k).push(a);
    }
  }
  key(i, j) { return i * 92821 + j; }
  near(x, z, r, out = []) {
    out.length = 0;
    const c = this.cell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) {
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const l = this.map.get(this.key(i, j));
        if (l) for (const a of l) out.push(a);
      }
    }
    return out;
  }
}

// One blow leads to the next: across, back, round, and down with both arms behind it.
// l is the quick blow, h the heavy one: a heavy blow ends a row in its own way.
const ROWS = { l: 'cut', ll: 'back', lll: 'turn', llll: 'smash', h: 'smash', lh: 'rise', llh: 'whirl', lllh: 'quake', hl: 'back', hll: 'turn', hh: 'quake', hlh: 'rise', hllh: 'whirl' };

export class Motor {
  constructor(world) {
    this.world = world;
    this.collider = world.collider;
    this.anchors = new AnchorIndex(world.anchors);
    this.perches = world.roofs;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0; // facing yaw
    this.scaling = false; // on all fours up rock too steep to stand on
    this.reached = 0;  // how far he has gone hand over hand
    this.mode = 'ground';
    this.age = 0; // time in mode
    this.size = 1; // 0.4 cat-sized, 1 normal, up to 4 colossal
    this.sizeTarget = 1;
    this.flow = 0;
    this.tension = 0;
    this.anchor = null;
    this.ropeLen = 0;
    this.hang = 0;
    this.releaseQuality = 0;
    this.zipCharges = 2;
    this.zip = null;
    this.charge = 0; // leap charge 0..1
    this.grounded = false;
    this.groundNormal = new THREE.Vector3(0, 1, 0);
    this.wall = null;
    this.impact = 0;
    this.event = null; // last one-shot event for audio/fx: catch, release, land, zip, spring, splash
    this.events = [];
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.recast = 0;
    this.skid = 0;
    this.canFly = false;
    this.flying = false;
    this.flightBoost = 0;
    this.shadowGrabbed = 0;
    this.pull = null; // { yaw, pitch, rad, t } scripted pulls (Simhika)
    this.contacts = [];
    this.lastAnchor = null;
    this.waterY = -Infinity;
    this.wade = 0; // how much of his height is in the water, 0..1
    this.prone = 0; // 1 stretched out in the crawl, 0 treading water
    this.under = 0; // metres his head is below the surface
    this.stroke = 0; // the crawl's beat
    this.sea = false; // in the sea, not a moat or pool
    this.airTime = 0;
    this.clearance = 0;
    this.speed = 0;
    this.locked = false;
    this.strike = 0; // above 0 while a blow is on its way
    this.blow = null; // { kind, t, len, hit }: see BLOWS in combat.js
    this.row = ''; this.chainT = 0; this.eager = 0; this.asked = [];
    this.feat = null; // a great move that has him now: see game/might.js
    this.foe = null; // whom the next blow is meant for
    this.stun = 0; this.dodgeCool = 0; this.slam = false;
  }

  get radius() { return 0.42 * this.size; }
  get height() { return 1.95 * this.size; }

  emit(name, k = 1) { this.events.push({ name, k }); }

  place(p, yaw = 0) {
    this.pos.copy(p);
    // Never start inside a block (a rock, a plinth): stand on it instead.
    const top = this.collider.floorAt(p.x, p.z, p.y + this.height);
    if (top > p.y) this.pos.y = top + 0.02;
    this.vel.set(0, 0, 0);
    this.heading = yaw;
    this.setMode('air');
    this.anchor = null;
    this.zip = null;
    this.flow = 0;
    this.flying = false;
    this.zipCharges = 0; // no dash while dropping in: landing restores them
    this.blow = null; this.slam = false; this.foe = null; this.stun = 0; this.row = '';
  }

  setMode(m) {
    if (m !== 'climb') this.tree = null;
    if (this.mode !== m) { this.mode = m; this.age = 0; if (m !== 'air') this.shortHop = false; }
  }

  groundAt(x, z, y) {
    return Math.max(heightAt(x, z), this.collider.floorAt(x, z, y));
  }

  waterAt(x, z) {
    let w = -Infinity;
    const r = Math.hypot(x, z);
    for (const m of this.world.moats) if (r > m.r0 && r < m.r1) w = Math.max(w, m.y);
    for (const p of this.world.pools) if (Math.hypot(x - p.x, z - p.z) < p.r) w = Math.max(w, p.y);
    if (w > SEA) return w;
    // The open sea, with the swell that is running there now.
    return SEA + (this.world.swell?.(x, z) ?? 0);
  }

  /**
   * Advance one fixed tick. `intent` = { move: {x,y} camera-relative,
   * camYaw, camPitch, held, pressed, released }.
   */
  step(dt, I) {
    this.age += dt;
    this.events.length = 0;
    this.recast = Math.max(0, this.recast - dt);
    this.size = damp(this.size, this.sizeTarget, 6, dt);
    if (this.locked) {
      // Held still for a scene, but never left hanging: if he was airborne,
      // let him drop straight down onto whatever is below.
      this.vel.x = this.vel.z = 0;
      if (this.mode !== 'air') { this.vel.y = 0; return; }
      this.vel.y = Math.max(this.vel.y - G * dt, -40);
      this.pos.y += this.vel.y * dt;
      const gy = Math.max(this.groundAt(this.pos.x, this.pos.z, this.pos.y + 1), this.waterAt(this.pos.x, this.pos.z) - FLOAT * this.size);
      if (this.pos.y <= gy) {
        this.pos.y = gy;
        this.vel.y = 0;
        this.setMode('ground');
      }
      return;
    }

    // Desired direction in world space from the camera-relative stick.
    // Camera forward is (-sin yaw, -cos yaw) in three.js convention.
    const fx = -Math.sin(I.camYaw), fz = -Math.cos(I.camYaw);
    const rx = Math.cos(I.camYaw), rz = -Math.sin(I.camYaw);
    const wx = fx * I.move.y + rx * I.move.x;
    const wz = fz * I.move.y + rz * I.move.x;
    const wishLen = Math.min(1, Math.hypot(wx, wz));
    I.wish = { x: wx, z: wz, len: wishLen };

    if (I.pressed.jump) this.jumpBuffer = 0.14;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // Strike with the mace (the "iron bar" of the book).
    this.fight(dt, I);

    // Water. Where his feet reach the bottom he wades; out of his depth he
    // swims. (Except while Siṃhikā holds his shadow: then he plunges in
    // still flying.)
    this.waterY = this.waterAt(this.pos.x, this.pos.z);
    this.sea = this.waterY < SEA + 6 && this.pos.y < SEA + 6;
    const deep = this.waterY - this.pos.y;
    const wet = deep > 0.12 * this.size;
    if (wet && !this.wet && this.vel.y < -3) this.emit('splash', clamp(-this.vel.y / 30, 0.12, 1));
    this.wet = wet;
    this.wade = clamp(deep / this.height, 0, 1);
    this.under = Math.max(0, deep - 1.7 * this.size);
    const seized = this.mode === 'fly' && this.shadowGrabbed > 0;
    if (deep > (FLOAT + 0.04) * this.size && this.mode !== 'swim' && !seized && !(this.mode === 'air' && this.vel.y > 0)) {
      this.dropLine();
      this.flying = false;
      this.charge = 0;
      this.setMode('swim');
      this.airTime = 0;
      this.zipCharges = 2;
    } else if (wet && this.mode === 'air' && this.vel.y < 0) {
      // Falling into the shallows: the water takes most of the fall.
      this.vel.y *= Math.exp(-5 * this.wade * dt);
    }

    switch (this.mode) {
      case 'ground': this.stepGround(dt, I); break;
      case 'air': this.stepAir(dt, I); break;
      case 'swing': this.stepSwing(dt, I); break;
      case 'zip': this.stepZip(dt, I); break;
      case 'climb': this.stepClimb(dt, I); break;
      case 'wallrun': this.stepWallRun(dt, I); break;
      case 'swim': this.stepSwim(dt, I); break;
      case 'fly': this.stepFly(dt, I); break;
    }

    // Scripted pulls (a demoness seizing your shadow).
    if (this.pull) {
      const pl = this.pull;
      _a.set(pl.x - this.pos.x, pl.y - this.pos.y, pl.z - this.pos.z);
      const d = _a.length();
      if (d > 0.1) this.vel.addScaledVector(_a.normalize(), pl.force * dt);
      this.vel.multiplyScalar(1 - pl.drag * dt);
    }

    this.integrate(dt, I);
    if (this.mode === 'fly' && this.touchingWall) this.crash();
    this.speed = this.vel.length();
    if (this.mode !== 'ground') this.scaling = false;
    if (this.scaling || this.mode === 'climb') this.reached += (Math.hypot(this.vel.x, this.vel.z) > 0.3 || Math.abs(this.vel.y) > 1.3 ? this.speed : 0) * dt / this.size;
    // Facing follows horizontal travel.
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.mode === 'climb' && this.wall) {
      this.heading = Math.atan2(-this.wall.nx, -this.wall.nz);
    } else if (this.scaling && this.mode === 'ground') {
      // His face is to the rock, whichever way he moves on it.
      const d = Math.atan2(-this.groundNormal.x, -this.groundNormal.z) - this.heading;
      this.heading += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 7);
    } else if (this.blow && this.foe && !this.slam) {
      const d = Math.atan2(this.foe.x - this.pos.x, this.foe.z - this.pos.z) - this.heading;
      if (this.blow.t < this.blow.len * 0.4) this.heading += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 18);
    } else if (hs > 0.6 && this.stun <= 0) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * (this.mode === 'ground' ? 14 : this.mode === 'swim' ? 4.5 : 6));
    } else if (wishLen > 0.1 && this.mode === 'ground') {
      this.heading = Math.atan2(wx, wz);
    }
  }

  // ---------------- blows ----------------
  fight(dt, I) {
    // Blows asked for wait their turn, two at most, and not for long.
    if (I.pressed.act || I.pressed.heavy) { const k = I.pressed.heavy ? 'h' : 'l'; if (this.asked.length < 2) this.asked.push(k); else this.asked[1] = k; this.eager = 0.5; } else if ((this.eager = Math.max(0, this.eager - dt)) === 0) this.asked.length = 0;
    if (this.feat) { this.eager = this.asked.length = 0; this.jumpBuffer = 0; this.stun = 0; }
    this.chainT = Math.max(0, this.chainT - dt);
    this.stun = Math.max(0, this.stun - dt);
    this.dodgeCool = Math.max(0, this.dodgeCool - dt);
    const b = this.blow;
    if (b) {
      b.t += dt;
      if (b.stop) b.stop.age += dt;
      // He steps in, or gives room, through the wind-up, so that the head of
      // the mace and not its haft, nor the empty air, meets them.
      const F = this.foe, left = b.len * 0.42 - b.t;
      if (F && !this.slam && !this.feat && this.mode === 'ground' && left > -0.05 && !b.hit.size) {
        const dx = F.x - this.pos.x, dz = F.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
        const v = clamp((d - 1.2 * this.size - 0.55 * F.r) / Math.max(left, 0.05), -3, (b.kind === 'lunge' ? 26 : 13) * Math.sqrt(this.size));
        this.vel.x = (dx / d) * v; this.vel.z = (dz / d) * v;
      }
      if (b.t >= b.len) { this.blow = null; this.chainT = 0.5; }
    }
    const free = this.mode === 'ground' || this.mode === 'air';
    // A blow asked for while the last is still following through comes next.
    if (this.asked.length && free && this.stun <= 0 && !this.slam && (!this.blow || this.blow.t > this.blow.len * 0.72)) {
      const key = this.asked.shift();
      this.eager = 0.5;
      if (this.mode === 'air' && this.clearance > 2.6 * this.size && this.vel.y < 14) {
        // From the air he drops on them with all his weight.
        this.slam = true;
        this.vel.x *= 0.45; this.vel.z *= 0.45; this.vel.y = Math.min(this.vel.y, -16);
        this.blow = { kind: 'smash', t: 0.12, len: 9, hit: new Set() };
        this.emit('strike', 1);
      } else {
        // At a run the first blow carries him into them.
        const hs = Math.hypot(this.vel.x, this.vel.z), on = this.blow || this.chainT > 0;
        this.row = (on ? this.row : '') + key;
        if (!ROWS[this.row]) this.row = key;
        const kind = !on && this.mode === 'ground' && hs > 10 * Math.sqrt(this.size) ? 'lunge' : ROWS[this.row];
        this.blow = { kind, t: 0, len: BLOWS[kind].len, hit: new Set() };
        this.emit('strike', BLOWS[kind].harm > 1.5 ? 1 : 0.6);
        this.made = kind;
      }
    }
    this.strike = this.blow ? 1 : 0;
    if (this.slam && this.mode !== 'air') {
      if (this.mode === 'ground') { this.emit('slam', clamp(this.impact / 26, 0.35, 1)); this.blow = { kind: 'smash', t: 0.36, len: 0.66, hit: new Set(), was: 1 }; }
      else this.blow = null;
      this.slam = false;
    }
    // A quick step out of the way of a blow.
    if (this.mode === 'ground' && I.pressed.dive && this.dodgeCool <= 0 && !this.feat) {
      const W = I.wish, s = Math.sqrt(this.size);
      const x = W.len > 0.1 ? W.x / W.len : -Math.sin(this.heading), z = W.len > 0.1 ? W.z / W.len : -Math.cos(this.heading);
      this.vel.x = x * 14 * s; this.vel.z = z * 14 * s;
      this.skid = 0.34;
      this.dodgeCool = 0.62; this.blow = null; this.stun = 0;
      this.emit('dodge');
    }
  }

  // ---------------- ground ----------------
  stepGround(dt, I) {
    const W = I.wish;
    const sprint = I.held.sprint;
    const walk = I.held.walk;
    const sz = Math.sqrt(this.size);
    let top = (walk ? 2.6 : sprint ? (this.mortal ? 9.5 : 19) : this.mortal ? 5.6 : 8.5) * sz * (this.steady ?? 1);
    // Steep ground is climbed, not sprinted: heading uphill on a slope near
    // the walkable limit slows him down.
    const gn = this.groundNormal, gh = Math.hypot(gn.x, gn.z);
    if (W.len > 0.05 && gh > 0.05) {
      const uphill = clamp(-(gn.x * W.x + gn.z * W.z) / (gh * W.len), 0, 1);
      top *= 1 - uphill * 0.7 * (1 - smoothstep(0.5, 0.85, gn.y));
    }
    // Past about fifty degrees no one stands: he goes down on the rock and
    // scales it, unless he is running or sliding down it.
    const down = (this.vel.x * gn.x + this.vel.z * gn.z) / Math.max(gh, 1e-3), hold = this.groundTag === 'earth' && this.grounded && this.wade <= 0;
    this.scaling = hold && gn.y < (this.scaling ? 0.77 : 0.70) && !(sprint && W.x * gn.x + W.z * gn.z > 0.3 * gh) && down < 5.2 * sz && !this.blow;
    if (this.scaling) top = Math.min((sprint ? 7.5 : walk ? 2 : 4.4) * sz, (walk ? 2.6 : 9) * sz);
    else if (hold && gn.y < 0.76 && down > 3 * sz) {
      // Too fast to catch hold: the slope takes him.
      const pull = G * 0.55 * (1 - gn.y) * smoothstep(0.76, 0.62, gn.y) * dt / gh;
      if (down < 24 * sz) { this.vel.x += gn.x * pull; this.vel.z += gn.z * pull; }
      top = Math.max(top, down);
    }
    // Water holds back the legs: knee-deep he slows, waist-deep he wades.
    top *= 1 - 0.68 * smoothstep(0.08, 0.6, this.wade);
    // His feet are set while the mace is moving, and a hard knock robs him of them.
    if (this.blow) top *= BLOWS[this.blow.kind].glide ?? 0.22;
    else if (this.feat) top = 0;
    if (this.stun > 0) top *= 0.1;
    const want = _a.set(W.x, 0, W.z).multiplyScalar(top * (W.len > 0.05 ? 1 : 0));
    const hv = _b.set(this.vel.x, 0, this.vel.z);
    if (this.skid > 0) {
      this.skid -= dt;
      const speed = hv.length();
      const ns = Math.max(0, speed - 34 * dt);
      if (speed > 0.01) hv.multiplyScalar(ns / speed);
      // A lean of the stick bends the slide.
      if (W.len > 0.1 && speed > 1) {
        const ang = Math.atan2(W.x, W.z) - Math.atan2(hv.x, hv.z);
        const turn = clamp(Math.atan2(Math.sin(ang), Math.cos(ang)), -1.7 * dt, 1.7 * dt);
        hv.applyAxisAngle(UP, turn);
      }
    } else {
      // A heavy body: it takes a few strides to reach a sprint, and a few to
      // lose one. Turning back on himself he digs in harder.
      const fast = hv.length(), back = W.len > 0.05 && hv.x * W.x + hv.z * W.z < 0;
      const accel = (sprint ? 48 : 34) * (back ? 1.35 : 1);
      if (fast > 15 * sz && (W.len < 0.05 || back) && !this.dug) { this.dug = true; this.emit('skid', clamp(fast / 34, 0, 1)); }
      if (fast < 8 * sz || (W.len > 0.05 && !back)) this.dug = false;
      _c.copy(want).sub(hv);
      const l = _c.length();
      const maxd = (W.len > 0.05 ? accel : Math.max(30, Math.min(70, 4.2 * fast))) * dt;
      if (l > maxd) _c.multiplyScalar(maxd / l);
      hv.add(_c);
    }
    this.vel.x = hv.x; this.vel.z = hv.z;
    // Travel along the ground: rise or fall as the slope asks, with a light
    // press to keep contact. (A plain downward press would be turned by the
    // slope into a slide, and he would drift downhill standing still.)
    const n = this.groundNormal;
    this.vel.y = (n.y > 0.3 ? -(n.x * hv.x + n.z * hv.z) / n.y : 0) - 1;

    // The leap of the son of the wind: hold jump while standing to charge.
    if (I.held.jump && hv.length() < 3 && this.age > 0.05 && !this.mortal) {
      this.charge = Math.min(1, this.charge + dt / 0.9);
    }
    if (this.mortal && this.jumpBuffer > 0) this.charge = 0.01;
    const jumpNow = (this.mortal && this.jumpBuffer > 0) || (I.released.jump && this.charge > 0.25) || (this.jumpBuffer > 0 && hv.length() >= 3) || (I.released.jump && this.charge <= 0.25 && this.charge > 0);
    if (jumpNow) {
      const c = this.charge;
      const run = hv.length() > 10;
      // A tap is a hop; held a moment longer, a full jump.
      let vy = (run ? 21 : lerp(12.5, 18.5, smoothstep(0.08, 0.25, c))) * sz;
      const fwd = _d.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      if (c > 0.25) {
        // A charged leap: up to a 40 m/s launch with a forward throw.
        vy = lerp(22, 44, smoothstep(0.25, 1, c)) * sz;
        const throwF = lerp(8, 30, smoothstep(0.25, 1, c));
        const d = W.len > 0.1 ? _c.set(W.x, 0, W.z).normalize() : fwd;
        this.vel.x += d.x * throwF; this.vel.z += d.z * throwF;
        this.emit('leap', c);
        if (c > 0.95 && this.canFly) {
          // The great leap goes where the player is looking.
          this.startFlight(W.len > 0.1 ? d : _c.set(-Math.sin(I.camYaw), 0, -Math.cos(I.camYaw)));
          this.charge = 0;
          this.jumpBuffer = 0;
          return;
        }
      } else {
        this.emit('jump');
      }
      if (this.mortal) vy = run ? 9.5 : 8.2;
      this.vel.y = vy * (1 - 0.4 * smoothstep(0.1, 0.7, this.wade));
      if (this.wade > 0.1) this.emit('splash', 0.2);
      // A running jump (made on the press) is cut short by letting go early;
      // a standing jump is made on the release, so it always goes full height.
      this.shortHop = c <= 0.25 && !I.released.jump;
      this.charge = 0;
      this.jumpBuffer = 0;
      this.setMode('air');
      this.grounded = false;
      return;
    }
    if (!I.held.jump) this.charge = 0;

    // Tail swing straight from the ground, if something high is near.
    if (I.held.swing && this.recast <= 0) this.tryCatch(I, true);

    // Walk off an edge: coyote time, then air.
    if (!this.grounded) {
      this.coyote += dt;
      if (this.coyote > 0.11) this.setMode('air');
    } else this.coyote = 0;
  }

  // ---------------- air ----------------
  stepAir(dt, I) {
    this.airTime += dt;
    const W = I.wish;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    // Gravity, with the floating crest after a good release.
    const hangK = this.hang > 0 ? this.releaseQuality * (1 - smoothstep(1.5, 7.5, Math.abs(this.vel.y))) : 0;
    this.hang = Math.max(0, this.hang - dt);
    let g = G * (1 - 0.5 * hangK);
    if (this.shortHop) {
      if (this.vel.y <= 0) this.shortHop = false;
      else if (!I.held.jump) g *= 2.6;
    }
    if (I.held.dive) { g *= 2.15; this.vel.y -= Math.min(190 * dt, Math.max(0, this.vel.y + 108) * dt * 2); }
    // Drag to terminal.
    const term = I.held.dive ? 108 : 95;
    const drag = clamp((this.vel.y * this.vel.y - 900) / (term * term - 900), 0, 1);
    if (this.vel.y < -30) g *= 1 - drag;
    this.vel.y -= g * dt;

    // Air control: steer a hop like a stride, but only bend a fast flight.
    const carry = smoothstep(9, 17, hs);
    if (W.len > 0.05) {
      const want = _a.set(W.x, 0, W.z).multiplyScalar(Math.max(8, hs));
      _b.set(this.vel.x, 0, this.vel.z);
      _c.copy(want).sub(_b);
      const lim = dt * W.len * (1 - carry) * 26;
      if (_c.length() > lim) _c.setLength(lim);
      this.vel.x += _c.x; this.vel.z += _c.z;
      if (carry > 0 && hs > 1) {
        const ang = Math.atan2(W.x, W.z) - Math.atan2(this.vel.x, this.vel.z);
        const turn = clamp(Math.atan2(Math.sin(ang), Math.cos(ang)), -1, 1) * Math.min(0.85, 14 / hs) * W.len * dt * carry * 3;
        _b.set(this.vel.x, 0, this.vel.z).applyAxisAngle(UP, turn);
        this.vel.x = _b.x; this.vel.z = _b.z;
      }
      // Lean forward on a long fall: trade drop for distance.
      if (this.vel.y < -15 && this.clearance > 50) {
        const drive = 9 * dt;
        const vy2 = this.vel.y * this.vel.y - drive * (2 * hs + drive);
        if (vy2 > 0) {
          this.vel.y = -Math.sqrt(vy2);
          const f = (hs + drive) / Math.max(hs, 0.01);
          this.vel.x *= f; this.vel.z *= f;
        }
      }
    }
    this.capPace(dt);
    this.flow = Math.max(0, this.flow - (this.airTime > 3.2 ? 0.22 : 0) * dt);

    // Catch a line.
    if (I.held.swing && this.recast <= 0) this.tryCatch(I, false);
    // Jump in mid-air: Vāyu's dash, or the great flight.
    if (this.jumpBuffer > 0 && this.mode === 'air' && this.airTime > 0.12) {
      if (this.canFly && I.held.sprint) {
        this.startFlight(_a.set(Math.sin(this.heading), 0, Math.cos(this.heading)));
      } else if (this.zipCharges > 0) {
        this.startZip(I);
      }
      this.jumpBuffer = 0;
    }
  }

  capPace(dt) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const limit = 36 + 26 * this.flow;
    if (hs > limit) {
      const ns = Math.max(limit, hs - 8 * dt);
      this.vel.x *= ns / hs; this.vel.z *= ns / hs;
    }
    if (this.vel.length() > 120) this.vel.setLength(120);
  }

  // ---------------- tail swing ----------------
  shoulder(out) {
    return out.set(this.pos.x, this.pos.y + 1.4 * this.size, this.pos.z);
  }

  /** Scored anchor search: no aim ray, a predicted ideal point instead. */
  findAnchor(I, fromGround) {
    const s = Math.min(50, Math.hypot(this.vel.x, this.vel.z));
    const sh = this.shoulder(_a);
    // Aim: the view direction, flattened, biased by stick.
    let ax = -Math.sin(I.camYaw), az = -Math.cos(I.camYaw);
    if (I.wish.len > 0.2) { ax = ax * 0.4 + I.wish.x * 0.6; az = az * 0.4 + I.wish.z * 0.6; }
    if (s > 8) {
      const vx = this.vel.x / s, vz = this.vel.z / s;
      ax = ax * 0.6 + vx * 0.4; az = az * 0.6 + vz * 0.4;
    }
    const al = Math.hypot(ax, az) || 1;
    ax /= al; az /= al;
    const pitch = clamp(I.camPitch, -0.9, 0.9);
    const run = 16 + 0.45 * s - 4 * pitch;
    const width = 6 + 0.04 * s;
    const lift = 16 + 0.18 * s + 8 * pitch + (fromGround ? -4 : 0);
    const reach = 72 + 0.36 * s;
    const list = this.anchors.near(sh.x + ax * run * 0.6, sh.z + az * run * 0.6, reach, this._near || (this._near = []));
    let best = null, bestCost = Infinity;
    const cands = [];
    for (const a of list) {
      const dx = a.x - sh.x, dy = a.y - sh.y, dz = a.z - sh.z;
      const ahead = dx * ax + dz * az;
      const across = -dx * az + dz * ax;
      const hd = Math.hypot(dx, dz);
      const d = Math.hypot(hd, dy);
      if (ahead < -6 || dy < 4 || d < 6 || d > reach) continue;
      if (this.vel.y < -12 && this.clearance > 30 && dy < Math.max(10, 0.5 * Math.abs(across))) continue;
      const sq = (x) => x * x;
      let cost = sq((ahead - run) / 14) + sq((Math.abs(across) - width) / 11) + sq((dy - lift) / 18)
        + sq(Math.max(0, 7 - ahead) / 6) + sq(Math.max(0, hd - 1.2 * dy) / 18);
      if (this.lastAnchor) {
        const ld = (a.x - this.lastAnchor.x) ** 2 + (a.y - this.lastAnchor.y) ** 2 + (a.z - this.lastAnchor.z) ** 2;
        cost += 3 * Math.max(0, 1 - ld / 144);
      }
      if (a.kind === 'tree') cost += 0.15;
      cands.push({ a, cost });
    }
    cands.sort((p, q) => p.cost - q.cost);
    for (let i = 0; i < Math.min(10, cands.length); i++) {
      const { a, cost } = cands[i];
      if (cost >= bestCost) break;
      // Line of sight to just short of the anchor.
      const dx = a.x - sh.x, dy = a.y - sh.y, dz = a.z - sh.z;
      const d = Math.hypot(dx, dy, dz);
      const hit = this.collider.raycast(sh.x, sh.y, sh.z, dx / d, dy / d, dz / d, d - 2.2);
      if (hit) continue;
      // A short forecast: penalise lines that swing you into a wall or the ground.
      const fc = this.forecast(a);
      const total = cost + fc;
      if (total < bestCost) { bestCost = total; best = a; }
    }
    return best;
  }

  forecast(a) {
    const p = _b.copy(this.pos);
    const v = _c.copy(this.vel);
    const L = Math.hypot(a.x - p.x, a.y - p.y - 1.4, a.z - p.z);
    let cost = 0;
    const dt = 0.19;
    for (let i = 0; i < 6; i++) {
      v.y -= G * dt;
      p.addScaledVector(v, dt);
      _d.set(a.x - p.x, a.y - p.y - 1.4, a.z - p.z);
      const d = _d.length();
      if (d > L) {
        _d.normalize();
        p.addScaledVector(_d, d - L);
        const r = v.dot(_d);
        if (r < 0) v.addScaledVector(_d, -r);
      }
      const gy = heightAt(p.x, p.z);
      if (p.y < gy + 0.5) { cost += 15 * (1 - 0.114 * i); break; }
      const hit = this.collider.raycast(p.x, p.y + 1, p.z, v.x / (v.length() + 1e-6), v.y / (v.length() + 1e-6), v.z / (v.length() + 1e-6), Math.min(4, v.length() * dt));
      if (hit) { cost += 12 * (1 - 0.114 * i); break; }
    }
    return cost;
  }

  tryCatch(I, fromGround) {
    const a = this.findAnchor(I, fromGround);
    if (!a) return false;
    this.anchor = a;
    const sh = this.shoulder(_a);
    this.ropeLen = sh.distanceTo(_b.set(a.x, a.y, a.z));
    this.setMode('swing');
    this.tension = 0;
    this.peak = 0;
    this.airTime = 0;
    this.zipCharges = 2;
    this.emit('catch', clamp(this.speed / 50, 0.2, 1));
    if (fromGround) this.vel.y = Math.max(this.vel.y, 9);
    return true;
  }

  dropLine() {
    if (this.anchor) this.lastAnchor = this.anchor;
    this.anchor = null;
  }

  stepSwing(dt, I) {
    const a = this.anchor;
    const sh = this.shoulder(_a);
    const axis = _b.set(a.x - sh.x, a.y - sh.y, a.z - sh.z);
    const dist = axis.length();
    axis.divideScalar(dist);
    // The line breaks if we pass above it or come too close.
    if (dist < 3.5 || a.y < sh.y - 0.5) { this.release(I, false); return; }
    if (!I.held.swing) { this.release(I, true); return; }

    const taut = smoothstep(0.03, 0.14, this.age);
    const v = this.vel;
    const hs = Math.hypot(v.x, v.z);
    const W = I.wish;
    // Gravity, heavier on the way down.
    const down = v.y < 0;
    v.y -= G * dt;
    if (down) v.y -= G * (0.5 + 0.25 * this.flow) * taut * dt;
    // Pump: a push along the swing plane on the first pass.
    const help = 1 - smoothstep(0.9, 2.5, this.age);
    const tx = W.len > 0.1 ? W.x : Math.sin(this.heading), tz = W.len > 0.1 ? W.z : Math.cos(this.heading);
    _c.set(tx, 0, tz).normalize();
    _c.addScaledVector(axis, -_c.dot(axis)).normalize();
    const power = (I.held.sprint ? 6 : 4) + 15 * (1 - smoothstep(13, I.held.sprint ? 40 : 35, hs));
    v.addScaledVector(_c, power * help * taut * dt);
    // Steer on the line: rotate horizontal velocity toward the stick.
    if (W.len > 0.1 && hs > 2) {
      const ang = Math.atan2(W.x, W.z) - Math.atan2(v.x, v.z);
      const d = Math.atan2(Math.sin(ang), Math.cos(ang));
      const cap = 1.05 + 0.75 * this.tension;
      const turn = clamp(d * 6, -cap, cap) * W.len * dt;
      _d.set(v.x, 0, v.z).applyAxisAngle(UP, turn);
      v.x = _d.x; v.z = _d.z;
    }
    // Reel in near the ground.
    const ground = this.groundAt(this.pos.x + v.x * 0.5, this.pos.z + v.z * 0.5, this.pos.y + 1);
    const margin = this.pos.y + v.y * 0.52 - ground;
    let reel = 0;
    if (margin < 4.6) reel = clamp((4.6 - margin) * 8, 0, 31);
    if (I.held.sprint) reel += 1.8;
    this.ropeLen = Math.max(3, Math.min(this.ropeLen, dist) - reel * dt);

    // The constraint: inward-only, predictive, capped.
    const radial = v.dot(axis);
    const side2 = Math.max(0, v.lengthSq() - radial * radial);
    const radius = Math.sqrt(Math.max(0.01, this.ropeLen * this.ropeLen - side2 * dt * dt));
    const fast = smoothstep(51, 80, this.speed);
    const base = Math.min(I.held.sprint ? 175 : 150, 84 + side2 / dist);
    const cap = base + fast * (260 + side2 / dist - base);
    // radial > 0 means moving toward the anchor. Predict next step's distance
    // and add just enough inward velocity to stay on the sphere.
    const pull = clamp((dist - radius) / dt - radial, 0, dt * cap) * taut;
    v.addScaledVector(axis, pull);
    // Feed some absorbed energy back along the tangent on fast catches.
    if (fast > 0 && pull > 0) {
      _d.copy(v).addScaledVector(axis, -v.dot(axis));
      const along = _d.length();
      if (along > 0.1) {
        const work = -pull * (2 * radial + pull);
        const gain = Math.min(dt * 340, Math.max(0, Math.sqrt(Math.max(0, along * along + 0.9 * fast * Math.max(0, work))) - along));
        v.addScaledVector(_d.normalize(), gain);
      }
    }
    const tns = clamp((pull / dt + reel) * 0.022, 0, 1);
    this.tension = damp(this.tension, tns, 14, dt);
    this.peak = Math.max(this.peak * Math.exp(-1.4 * dt), this.tension);
    this.capPace(dt);
  }

  /** Graded release: early throws you forward, late throws you up. */
  release(I, manual) {
    const v = this.vel;
    const hs = Math.hypot(v.x, v.z);
    const angle = Math.atan2(v.y, hs);
    const loaded = smoothstep(0.1, 0.28, this.age) * smoothstep(0.08, 0.54, Math.max(this.tension, this.peak || 0)) * smoothstep(13, 31, this.speed) * smoothstep(8, 19, hs);
    const timing = smoothstep(0.02, 0.2, angle) * (1 - 0.45 * smoothstep(0.8, 1.2, angle));
    let quality = loaded * timing * (manual ? 1 : 0.55);
    const late = smoothstep(0.16, 0.42, angle);
    const rush = smoothstep(57, 97, this.speed);
    const kick = quality * (2 + 0.1 * Math.min(this.speed, 60)) * (1 - 0.6 * late) * (1 - rush);
    if (this.speed > 0.1) v.multiplyScalar((this.speed + kick) / this.speed);
    // Tilt the flight upward a little.
    const tilt = (0.04 + 0.29 * late) * loaded * smoothstep(-0.22, 0.195, angle);
    if (tilt > 0 && hs > 1) {
      const sp = Math.hypot(hs, v.y);
      const na = Math.min(angle + tilt, 0.99 - 0.246 * rush);
      const nh = Math.cos(na) * sp, nv = Math.sin(na) * sp;
      v.x *= nh / hs; v.z *= nh / hs; v.y = nv;
    }
    this.flow = clamp(this.flow + (quality - 0.42) * 0.46, 0, manual ? 1 : 0.35);
    this.releaseQuality = quality;
    this.hang = 2.4;
    this.recast = manual ? clamp((Math.max(0, v.y) + 8) / G, 0.22, 0.9) * (I.held.swing ? 1 : 0.3) : 0.15;
    this.dropLine();
    this.setMode('air');
    this.airTime = 0;
    this.emit('release', quality);
  }

  // ---------------- Vāyu's dash: zip to a perch ----------------
  startZip(I) {
    this.zipCharges--;
    const hx = -Math.sin(I.camYaw), hz = -Math.cos(I.camYaw);
    let best = null, bestCost = Infinity;
    for (const r of this.perches) {
      const dx = r.x - this.pos.x, dz = r.z - this.pos.z;
      const ahead = dx * hx + dz * hz;
      if (ahead < 9 || ahead > 70) continue;
      const across = Math.abs(-dx * hz + dz * hx);
      if (across > 2 + 0.25 * ahead + Math.min(r.w, r.d) * 0.4) continue;
      const rise = r.y - this.pos.y;
      if (rise < -(6 + 0.9 * ahead) || rise > 4 + 0.55 * ahead) continue;
      const cost = 0.5 * across + 0.08 * ahead + 0.11 * Math.abs(rise + 4);
      if (cost < bestCost) { bestCost = cost; best = r; }
    }
    const pace = clamp(Math.max(this.speed, 40) + 8, 48, 78);
    const to = best && this.standOn(best);
    if (to) {
      this.zip = { to, pace, arrived: false, t: 0, press: -1, roof: best };
    } else {
      this.zip = { to: null, pace: clamp(Math.max(36, this.speed) + 6, 0, 66), dir: new THREE.Vector3(hx, 0.12, hz).normalize(), t: 0 };
    }
    this.setMode('zip');
    this.emit('zip');
  }

  /** Shut in somewhere with no way out: he breaks out through the top. */
  freeUp() {
    this.enclosed = this.held = this.jam = 0;
    const o = this.pos.clone();
    // First whatever floor lies close by; failing that, up through the roof.
    for (const [above, far, step] of [[1.2 * this.size, 7, 0.7], [5, 8, 1], [14, 12, 1.5], [60, 40, 1.5]]) for (let r = 0; r < far; r += step) for (let i = 0; i < (r ? 10 : 1); i++) {
      const a = i * 0.628 + r, x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
      _n.set(x, this.groundAt(x, z, o.y + above) + 0.06, z);
      if (above < 20 && _n.y < o.y - 22) continue;
      if (!this.fits(_n)) continue;
      this.pos.copy(_n);
      this.vel.set(0, 9 * Math.sqrt(this.size), 0);
      this.setMode('air');
      this.emit('burst');
      return;
    }
  }

  /** Room to be of that size, here or a step to the side? */
  roomFor(size) {
    if (size <= this.size) return true;
    for (const out of [0, 0.45, 1.1, 1.9]) for (let i = 0; i < (out ? 8 : 1); i++) {
      const a = i * 0.785, r = out * size, x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      const y = r ? this.groundAt(x, z, this.pos.y + 0.5 * size) : this.pos.y;
      if (Math.abs(y - this.pos.y) > 1.6 * size) continue;
      _n.set(x, y + 0.06, z);
      if (!this.fits(_n, size)) continue;
      // (From under an eave he steps out as he grows.)
      if (out > 0.5) this.pos.copy(_n);
      return true;
    }
    return false;
  }

  /** Is p shut in under a hollow dome or vault, with no way out on any side? */
  shut(p, size = this.size) {
    const C = this.collider, h = 1.95 * size;
    if (C.within(p.x, p.y + h / 2, p.z)) return true;
    // (A dome's foot may be a ring, open to such a look: see also higher up.
    // Under a pavilion's dome there is a way out between the pillars.)
    let over = null;
    for (const up of [1.3 * h, 2.2 * h, 2.6, 4, 6]) if ((over = C.within(p.x, p.y + up, p.z))) break;
    if (!over || Math.max(over.hx, over.hz) > 14) return false; // (a storey of a house is no trap: it has doors)
    const span = Math.hypot(over.hx, over.hz) + 0.5;
    for (let i = 0; i < 12; i++) if (!C.raycast(p.x, p.y + h / 2, p.z, Math.cos(i * 0.5236), 0, Math.sin(i * 0.5236), span)) return false;
    return true;
  }

  /** Is there room for him to stand at p? */
  fits(p, size = this.size) {
    const r = 0.42 * size, h = 1.95 * size;
    // (His feet may touch what he stands on.)
    for (const off of [r + 0.12 * size, h / 2, h - r]) {
      _d.set(p.x, p.y + off, p.z);
      this.collider.resolveSphere(_d, r * 0.92, this._fit ??= []);
      if (Math.hypot(_d.x - p.x, _d.y - p.y - off, _d.z - p.z) > 0.12 * size) return false;
    }
    return !this.shut(p, size);
  }

  /** Where on a roof he can come down: on its floor near this side of it, clear
   * of domes, vaults and rails, and open to him from where he is. */
  standOn(r) {
    const dx = this.pos.x - r.x, dz = this.pos.z - r.z, c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const k = Math.max(Math.abs(lx) / (r.w / 2), Math.abs(lz) / (r.d / 2), 1);
    lx /= k; lz /= k; // where the straight way to its middle crosses its edge
    let best = null, bc = 1e9;
    for (const inset of [0.94, 0.86, 0.74, 0.5, 0.2]) for (const turn of [0, 0.35, -0.35, 0.8, -0.8]) {
      const a = Math.cos(turn), b = Math.sin(turn);
      const px = clamp((lx * a - lz * b) * inset, -r.w / 2 + 0.7, r.w / 2 - 0.7), pz = clamp((lx * b + lz * a) * inset, -r.d / 2 + 0.7, r.d / 2 - 0.7);
      const x = r.x + px * c + pz * s, z = r.z - px * s + pz * c, y = this.groundAt(x, z, (r.peak ?? r.y + 12) + 4);
      const cost = Math.abs(y - r.y) * 0.8 + Math.abs(turn) * 4 + (0.94 - inset) * 6;
      if (cost > bc || y < r.y - 1.5) continue;
      _n.set(x, y + 0.06, z);
      if (!this.fits(_n)) continue;
      const ox = this.pos.x, oy = this.pos.y + this.height * 0.6, oz = this.pos.z, ex = x - ox, ey = y + this.height * 0.9 - oy, ez = z - oz, L = Math.hypot(ex, ey, ez);
      if (this.collider.raycast(ox, oy, oz, ex / L, ey / L, ez / L, L - 0.3)) continue;
      bc = cost; best = _n.clone();
    }
    return best;
  }

  stepZip(dt, I) {
    const z = this.zip;
    z.t += dt;
    if (!z.to) {
      // A burst of wind along the view.
      const surge = 1 + 0.32 * Math.sin((Math.PI * Math.min(z.t, 0.3)) / 0.3);
      _a.copy(z.dir).multiplyScalar(z.pace * surge);
      this.vel.lerp(_a, 1 - Math.exp(-26 * dt));
      this.vel.y = damp(this.vel.y, 2.5, 10, dt);
      if (z.t > 0.3) { this.releaseQuality = 0.45; this.hang = 1.2; this.setMode('air'); this.airTime = 0; }
      return;
    }
    if (!z.arrived) {
      _a.subVectors(z.to, this.pos);
      const d = _a.length();
      const lift = Math.min(d * 0.5, 1.3);
      _a.y += lift;
      _a.normalize().multiplyScalar(z.pace);
      this.vel.lerp(_a, 1 - Math.exp(-20 * dt));
      if (I.pressed.jump) z.press = z.t;
      // Something has come between: he falls from there.
      if (z.t > 2.2 || (z.t > 0.25 && this.touchingWall && d > 3)) { this.setMode('air'); this.airTime = 0; this.vel.multiplyScalar(0.3); return; }
      if (d < Math.max(2, z.pace * dt * 1.5)) {
        z.arrived = true;
        z.arriveT = z.t;
        this.pos.copy(z.to);
        this.entry = this.vel.length();
        this.vel.set(0, 0, 0);
      }
    } else {
      this.vel.set(0, 0, 0);
      const since = z.t - z.arriveT;
      if (I.pressed.jump) z.press = z.t;
      const pressedNear = z.press >= 0 && z.arriveT - z.press < 0.3;
      if (pressedNear || (z.press >= z.arriveT && since < 0.3)) {
        const q = pressedNear ? 1 - 0.5 * smoothstep(0.1, 0.3, z.arriveT - z.press) : 0.5 + 0.5 * (1 - since / 0.3);
        this.spring(q, I);
      } else if (since > 0.3) {
        this.setMode('ground');
        this.grounded = true;
        this.zipCharges = 2;
      }
    }
  }

  spring(q, I) {
    const pace = this.zip.pace;
    const carry = clamp(Math.max(pace * (0.35 + 0.3 * q) + 10 + 14 * q, (this.entry || pace) * (0.9 + 0.25 * q)), 26, 70);
    const hx = -Math.sin(I.camYaw), hz = -Math.cos(I.camYaw);
    this.vel.set(hx * carry, 13 + 11 * q, hz * carry);
    this.flow = clamp(this.flow + 0.25 * q, 0, 1);
    this.releaseQuality = q;
    this.hang = 2;
    this.zipCharges = 2;
    this.setMode('air');
    this.airTime = 0;
    this.emit('spring', q);
  }

  // ---------------- walls ----------------
  stepClimb(dt, I) {
    if (this.tree) { this.stepTree(dt, I); return; }
    const w = this.wall;
    if (!w) { this.setMode('air'); return; }
    if (this.lip) { this.stepLip(dt); return; }
    const rise = 7.8 + ((this.climbV0 ?? 7.8) - 7.8) * Math.exp(-1.18 * this.age);
    const W = I.wish;
    // Lateral input along the wall.
    const ax = -w.nz, az = w.nx; // along the wall
    const lat = (W.x * ax + W.z * az) * 6;
    const into = -(W.x * w.nx + W.z * w.nz);
    this.vel.set(ax * lat - w.nx * 2, into > -0.3 ? rise * Math.max(0.35, into + 0.3) * this.size ** 0.5 : -2, az * lat - w.nz * 2);
    // Under a ceiling (not a ledge he can get round) he stops short of it, with
    // room for the crown of his head and whatever beams hang from it.
    const capped = this.vel.y > 0 && this.roofed(w);
    if (capped) this.vel.y = 0;
    // Left alone he holds on where he is.
    if (W.len < 0.1 && this.age > 0.5) this.vel.y = 0;
    // Held under a swelling or a moulding that is no clean ledge: he feels his
    // way out over it, further each time, and up.
    if (!this.balk || Math.abs(this.pos.y - this.balk.y) > 1.2) this.balk = { t: 0, y: this.pos.y, out: 0, n: 0 };
    const B = this.balk;
    if (capped) { B.t = 0; B.out = 0; }
    else if (this.overhead && !this.touchingWall && B.out <= 0) { B.n++; B.out = 0.14 + 0.12 * Math.min(7, B.n); }
    if (B.out > 0) {
      B.out -= dt;
      this.vel.set(w.nx * 3.2, this.roofed(w) ? 0 : 6.5 * this.size ** 0.5, w.nz * 3.2);
      return;
    }
    if (into < 0.3 || this.pos.y > B.y + 0.12) { B.t = 0; B.y = this.pos.y; if (this.pos.y > (B.top ?? -1e9) + 1) { B.n = 0; B.top = this.pos.y; } }
    else if ((B.t += dt) > 0.22) { B.t = 0; B.n++; B.out = 0.14 + 0.12 * Math.min(6, B.n); }
    // Lost the wall?
    if (this.age > 0.12 && !this.touchingWall && !capped && !this.roofed(w)) {
      // Mantle over the top.
      this.vel.set(-w.nx * 6, 9, -w.nz * 6);
      this.setMode('air');
      this.airTime = 0;
      this.emit('mantle');
      return;
    }
    if (this.jumpBuffer > 0) {
      this.vel.set(w.nx * 10, 12.4, w.nz * 10);
      this.jumpBuffer = 0;
      this.setMode('air');
      this.emit('jump');
      return;
    }
    if (I.held.swing && this.recast <= 0) this.tryCatch(I, false);
    if (into < -0.5 || I.held.dive) { this.vel.set(w.nx * 4, 0, w.nz * 4); this.setMode('air'); }
  }

  /**
   * How far above his feet the thing he has run into ends. For a wall that is
   * its top. A stall has a shape: it is what stands just before
   * him that counts, not its highest point; nought if he could not stand there.
   */
  riseOf({ box: b, nx, nz }) {
    const all = b.cy + b.hy - this.pos.y;
    if (b.tag !== 'stall') return all;
    let top = 0;
    for (const d of [0.06, 0.2, 0.45]) {
      let y = Infinity;
      // Something narrow, a pole, has nothing to either side.
      for (const s of [-0.14, 0.14]) {
        const x = this.pos.x - nx * (this.radius + d) + nz * s, z = this.pos.z - nz * (this.radius + d) - nx * s;
        let f = this.collider.floorAt(x, z, this.pos.y + 1.3 * this.size) - this.pos.y;
        if (f < 0.4) {
          f = this.collider.floorAt(x, z, this.pos.y + all + 0.05) - this.pos.y;
          // An awning is no wall: there is nothing under it.
          const under = this.collider.raycast(x, this.pos.y + 0.4, z, 0, 1, 0, all);
          if (under && under.ny < 0 && under.t > 0.5) f = 0;
        }
        if (f > 0.4 && this.collider.raycast(x, this.pos.y + f + 0.06, z, 0, 1, 0, this.height * 0.95)) f = 0;
        y = Math.min(y, f);
      }
      top = Math.max(top, y);
    }
    return top;
  }

  /** A ledge at his very crown and a rail at his back: there is no climbing out of that, he stands. */
  nook({ nx, nz }) {
    const p = this.pos, over = this.collider.raycast(p.x, p.y + this.height * 0.8, p.z, 0, 1, 0, this.height * 0.2 + 0.5 * this.size);
    if (!over?.box || over.ny > -0.5) return false;
    const out = Math.min(3, Math.max(0.4, this.lipReach(over.box, nx, nz))) + this.radius;
    for (const h of [0.35, 0.85]) if (this.collider.raycast(p.x, p.y + h * this.size, p.z, nx, 0, nz, out)) return true;
    return false;
  }

  /** Is there a ceiling close over his head that he cannot get round? */
  roofed(w) {
    const reach = 3.2 + 1.5 * this.size;
    let o = 0, y = this.pos.y + this.height * 0.7, far = 0.3 * this.height + 0.75 * this.size;
    // Ledge over ledge, he goes out round each; what he cannot get round is a ceiling.
    for (let i = 0; i < 5; i++) {
      const over = this.collider.raycast(this.pos.x + w.nx * o, y, this.pos.z + w.nz * o, 0, 1, 0, far);
      if (!over?.box || over.ny > -0.7) return false;
      const b = over.box, out = this.lipReach(b, w.nx, w.nz);
      if ((b.hy > 2 && b.shape !== 3) || out >= reach) return true; // (a carved bay is tall, but its lintel is not)
      if (out <= o) return false;
      o = out; far = b.cy + b.hy + this.height * 1.05 - y;
    }
    return false;
  }

  /** Take hold of a trunk. */
  grabTree(tree) {
    this.tree = tree;
    this.lip = null;
    this.swayed = 0;
    this.setMode('climb');
    this.emit('grab');
  }

  /**
   * Up a tree, arms and legs round the stem: forward is up and back is down
   * whichever way he faces, left and right go round it, and with the stick at
   * rest he simply holds on. At the top he climbs out onto the crown.
   */
  stepTree(dt, I) {
    const T = this.tree, k = clamp((this.pos.y - T.y) / T.h, 0, 1), c = T.at(k, _d);
    const pace = Math.max(4.2, 6.8 * Math.sqrt(this.size)) * (I.held.sprint ? 1.6 : 1);
    const up = Math.abs(I.move.y) > 0.15 ? I.move.y : 0, round = Math.abs(I.move.x) > 0.25 ? I.move.x : 0;
    let a = Math.atan2(this.pos.x - c.x, this.pos.z - c.z);
    const R = T.girth[Math.min(15, Math.floor(k * 16))] * T.s + this.radius * 0.62;
    // Round the stem toward the side the stick points to on the screen.
    const facing = Math.sin(a) * Math.sin(I.camYaw) + Math.cos(a) * Math.cos(I.camYaw);
    a += (round * (facing > -0.2 ? 1 : -1) * 3.4 * dt) / Math.max(0.8, R);
    this.vel.set(clamp((c.x + Math.sin(a) * R - this.pos.x) / dt, -9, 9), up * pace, clamp((c.z + Math.cos(a) * R - this.pos.z) / dt, -9, 9));
    this.wall = { nx: Math.sin(a), nz: Math.cos(a), vn: 0, box: { cy: T.y + T.h / 2, hy: T.h / 2, tree: T } };
    this.swayed += (Math.abs(up) + Math.abs(round) * 0.7) * dt;
    const out = (vx, vy, vz) => { this.vel.set(vx, vy, vz); this.tree = null; this.recatch = 0.35; this.setMode('air'); this.airTime = 0; };
    if (this.pos.y > T.top - 0.5 * this.size) {
      this.pos.y = T.top + 0.05;
      out(-Math.sin(a) * 1.5, 0.5, -Math.cos(a) * 1.5);
      this.emit('mantle');
    } else if (this.jumpBuffer > 0) {
      // Off it: the way he is steering, else straight out behind him.
      const W = I.wish, l = W.len > 0.3 && W.x * Math.sin(a) + W.z * Math.cos(a) > -0.3 ? [W.x / W.len, W.z / W.len] : [Math.sin(a), Math.cos(a)];
      this.jumpBuffer = 0;
      out(l[0] * 9.5, 12, l[1] * 9.5);
      this.emit('jump');
    } else if (I.held.dive || (up < 0 && this.pos.y < T.y + 0.35 * this.size)) out(Math.sin(a) * 2, 0, Math.cos(a) * 2);
    else if (I.held.swing && this.recast <= 0 && this.tryCatch(I, false)) this.tree = null;
  }

  /**
   * A cornice or coping juts out over the climb: swing out from the wall,
   * up past its edge, and in over the top.
   */
  stepLip(dt) {
    const { box: b, nx, nz } = this.lip;
    const top = b.cy + b.hy, out = this.lipReach(b, nx, nz);
    this.lip.t += dt;
    if (this.pos.y > top + 0.04) {
      this.vel.set(-nx * 6, 4.5, -nz * 6);
      this.lip = null;
      this.setMode('air');
      this.airTime = 0;
      this.emit('mantle');
    } else if (this.lip.t > 1.4) {
      this.lip = null;
      this.vel.set(nx * 3, 0, nz * 3);
      this.setMode('air');
    } else {
      const o = clamp(out / dt, 0, 9);
      this.vel.set(nx * o, out > 0.04 ? 0 : 9, nz * o);
    }
  }

  /** Something overhead while climbing: a ledge he can reach round? */
  meetLip(box) {
    if (this.lip?.box === box || box.hy > 2 || this.roofed(this.lip ?? this.wall)) return;
    const { nx, nz } = this.lip ?? this.wall;
    const out = this.lipReach(box, nx, nz);
    if (out > 0.02 && out < 3.2 + 1.5 * this.size) this.lip = { box, nx, nz, t: 0 };
  }

  /** How much further out along (nx, nz) he must be to clear a shape. */
  lipReach(b, nx, nz) {
    const ext = Math.abs(nx * b.c - nz * b.s) * b.hx + Math.abs(nx * b.s + nz * b.c) * b.hz;
    return (b.cx - this.pos.x) * nx + (b.cz - this.pos.z) * nz + ext + this.radius + 0.03;
  }

  stepWallRun(dt, I) {
    const w = this.wall;
    if (!w || !this.touchingWall || this.age > 3) { this.setMode('air'); return; }
    const ax = this.runDir.x, az = this.runDir.z;
    this.runSpeed = Math.max(8, this.runSpeed - (1 + 0.05 * this.runSpeed) * dt);
    this.vel.set(ax * this.runSpeed - w.nx * 1.5, damp(this.vel.y, -1.5, 3, dt), az * this.runSpeed - w.nz * 1.5);
    if (this.jumpBuffer > 0) {
      this.vel.set(ax * this.runSpeed + w.nx * 10, 14, az * this.runSpeed + w.nz * 10);
      this.jumpBuffer = 0;
      this.setMode('air');
      this.airTime = 0;
      this.emit('spring', 0.6);
    }
    if (I.held.swing && this.recast <= 0) this.tryCatch(I, false);
  }

  // ---------------- water ----------------
  /**
   * A body in water: it weighs nearly nothing, floats up to hang at the
   * collarbones, and every movement is braked by the water it pushes aside.
   */
  stepSwim(dt, I) {
    const W = I.wish, sz = this.size, rt = Math.sqrt(sz);
    const v = this.vel;
    const line = this.waterY - FLOAT * sz;
    const bed = this.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.6 * sz);
    const over = this.pos.y - line; // above the floating line, or (-) below it
    const dive = I.held.dive, up = I.held.jump && over < -0.5 * sz;
    // Feet touch the bottom with his head out: he stands up and wades.
    if (line < bed - 0.08 * sz && this.pos.y < bed + 0.12 * sz) {
      this.setMode('ground');
      this.grounded = true;
      this.coyote = 0;
      this.jumpBuffer = 0;
      return;
    }
    // Lift against weight: a spring at the surface, a steady push from below.
    let a = clamp(-over * 11 / sz, -G, 9.5 * rt);
    if (dive) a = Math.min(a, 0) - 15 * rt;
    else if (up) a += 10 * rt;
    v.y += a * dt;
    v.y -= (v.y * 3.4 + v.y * Math.abs(v.y) * 0.16) * dt;
    if (dive && this.pos.y < bed + 0.3 * sz) v.y = Math.max(v.y, 0);
    // The crawl drives in beats, one to each arm.
    const hs = Math.hypot(v.x, v.z);
    this.prone = damp(this.prone, W.len > 0.1 || hs > 2.2 * rt || (dive && this.under > 0.4) ? 1 : 0, 4.5, dt);
    this.stroke += dt * (0.55 + 0.17 * hs / rt);
    const top = (I.held.sprint ? 8.2 : 4.6) * rt * (1 + 0.14 * Math.sin(this.stroke * Math.PI * 4));
    const k = W.len > 0.05 ? 2.6 : 1.5;
    v.x = damp(v.x, W.x * top, k, dt);
    v.z = damp(v.z, W.z * top, k, dt);
    // A great plunge is spent against the water within a few body lengths.
    const sp = v.length();
    if (sp > 9 * rt) v.multiplyScalar(1 - Math.min(0.5, 0.11 * (sp - 9 * rt) * dt));
    if (this.canFly && I.held.sprint && I.pressed.jump) {
      this.startFlight(_a.set(Math.sin(this.heading), 0, Math.cos(this.heading)));
      this.jumpBuffer = 0;
      this.emit('splash', 0.6);
      return;
    }
    // Out of the water: a kick at the surface throws him clear of it.
    if (this.jumpBuffer > 0 && over > -0.5 * sz) {
      v.y = 14.5 * rt;
      this.jumpBuffer = 0;
      this.setMode('air');
      this.airTime = 0;
      this.emit('jump');
      this.emit('splash', 0.3);
      return;
    }
    // At a bank too steep to wade up: he puts his hands on the edge and heaves
    // himself out.
    if (W.len > 0.5 && over > -0.4 * sz && v.x * W.x + v.z * W.z < 0.25 * top * W.len) this.bank = (this.bank ?? 0) + dt; else this.bank = 0;
    if (this.bank > 0.22) for (let reach = 0.5; reach < 1.5 + 1.4 * sz; reach += 0.25) {
      const x = this.pos.x + (W.x / W.len) * reach, z = this.pos.z + (W.z / W.len) * reach, edge = this.groundAt(x, z, this.waterY + 1.7 * sz);
      if (edge < this.waterY - 0.5 * sz || edge > this.waterY + 1.6 * sz) continue;
      const rise = Math.max(0.4, edge - this.pos.y + 0.35 * sz), t = Math.sqrt((2 * rise) / G) * 1.7;
      v.set(((W.x / W.len) * (reach + 0.5 * sz)) / t, Math.sqrt(2 * G * rise), ((W.z / W.len) * (reach + 0.5 * sz)) / t);
      this.bank = 0;
      this.setMode('air');
      this.airTime = 0;
      this.emit('mantle');
      this.emit('splash', 0.25);
      return;
    }
    if (I.held.swing && this.recast <= 0 && over > -0.5 * sz) this.tryCatch(I, true);
    if (over > 0.9 * sz) this.setMode('air');
  }

  // ---------------- the great leap ----------------
  startFlight(dir) {
    this.dropLine();
    this.setMode('fly');
    this.flying = true;
    // He springs off with what he has, and the wind does the rest.
    const sp = Math.max(this.speed, 32);
    this.vel.set(dir.x * sp, 24, dir.z * sp);
    this.bank = 0; this.rise = 0; this.lift = 1;
    this.emit('flight');
  }

  /**
   * Flight. His own strength drives him forward and the air holds him back;
   * going fast it bears him up, going slow it does not, and he sinks. He turns
   * by leaning into the turn, so that a turn begins and ends smoothly and is
   * wider the faster he goes. A climb costs speed and a dive earns it.
   * The view is the rudder; the stick leans, drives on and holds back.
   */
  stepFly(dt, I) {
    const v = this.vel, sp = Math.max(v.length(), 0.1), hs = Math.hypot(v.x, v.z);
    const S = clamp(I.move.x, -1, 1), F = clamp(I.move.y, -1, 1), dive = !!I.held.dive;
    const brake = !dive && F < -0.35 && !(this.shadowGrabbed > 0) ? -F : 0;
    this.braking = brake;
    let course = hs > 1 ? Math.atan2(v.x, v.z) : this.heading, climb = Math.asin(clamp(v.y / sp, -1, 1));
    // Level flight is the chase camera's resting tilt: a view left alone
    // flies level, and does not sink slowly.
    let want = -clamp(I.camPitch - FLY_LEVEL, -1, 1) * 0.95;
    if (I.held.jump && this.age > 0.6) want = Math.max(want, 0.62);
    if (dive) want = Math.min(want, -0.72);
    // He sees the ground before him, and rises over hills, sea and roofs
    // unless he means to come down.
    if (!dive && !brake && want > -0.45) {
      const look = clamp(sp * 0.9, 20, 90), kx = v.x / sp, kz = v.z / sp;
      const ax = this.pos.x + kx * look, az = this.pos.z + kz * look;
      const floor = Math.max(this.groundAt(ax, az, this.pos.y + 40), this.groundAt(this.pos.x + kx * look * 0.5, this.pos.z + kz * look * 0.5, this.pos.y + 20), this.groundAt(this.pos.x, this.pos.z, this.pos.y + 1), this.waterAt(ax, az), this.waterAt(this.pos.x, this.pos.z));
      const clear = this.pos.y + (v.y / sp) * look - floor, safe = 14 * Math.max(1, this.size);
      if (clear < safe) want = Math.max(want, lerp(0.05, 0.75, clamp((safe - clear) / safe, 0, 1)));
    }
    // Lean, and the lean brings him round.
    const err = Math.atan2(Math.sin(I.camYaw + Math.PI - S * 0.6 - course), Math.cos(I.camYaw + Math.PI - S * 0.6 - course));
    this.bank = damp(this.bank ?? 0, clamp(err * 1.9, -1.15, 1.15) * (1 - 0.6 * brake), 4.4, dt);
    course += (Math.tan(this.bank) * 31 / Math.max(sp, 24)) * dt;
    this.rise = damp(this.rise ?? 0, clamp((want - climb) * 2.4, -1.25, 1.25), 6, dt);
    climb = clamp(climb + this.rise * dt, -1.25, 1.2);
    // Drive against drag, and his weight along the path.
    this.flightBoost = damp(this.flightBoost, I.held.sprint && !brake ? 1 : 0, 3, dt);
    const off = 1 + 0.8 * (1 - smoothstep(0.6, 1.8, this.age)); // the push of the leap itself
    const drive = brake ? 0 : (21 + 1.5 * F + 31 * this.flightBoost) * off;
    const drag = 0.0055 * (dive ? 0.72 : 1) * (1 + 4.5 * brake) * (1 + 0.25 * Math.abs(this.bank)) * sp * sp + 9 * brake;
    const ns = Math.max(0, sp + (drive - drag - 13 * Math.sin(climb)) * dt);
    v.set(Math.sin(course) * Math.cos(climb), Math.sin(climb), Math.cos(course) * Math.cos(climb)).multiplyScalar(ns);
    // Too slow for the air to carry him, he comes down; holding back, he lets
    // himself down feet first.
    this.lift = smoothstep(9, 27, ns);
    if (this.lift < 1) {
      v.y -= G * 0.8 * (1 - this.lift) * dt;
      if (brake) v.y = Math.max(v.y, -9 * Math.sqrt(this.size));
    }
    if (this.shadowGrabbed > 0) v.multiplyScalar(1 - Math.min(0.9, this.shadowGrabbed) * dt * 3);
    this.bump = { x: v.x, y: v.y, z: v.z };
    // The swing button lets go of the wind.
    if (I.pressed.swing) { this.flying = false; this.setMode('air'); this.airTime = 0; }
  }

  /** Flown into something: he is thrown back off it and falls. */
  crash() {
    const b = this.bump, v = this.vel;
    this.bump = null;
    if (!b || this.shadowGrabbed > 0) return;
    const dx = b.x - v.x, dy = b.y - v.y, dz = b.z - v.z, lost = Math.hypot(dx, dy, dz);
    if (lost < 20 || this.age < 0.5) return;
    v.x -= dx * 0.22; v.y -= dy * 0.22; v.z -= dz * 0.22;
    v.multiplyScalar(0.55);
    this.flying = false;
    this.setMode('air');
    this.airTime = 0;
    this.stun = 0.45;
    this.emit('crash', clamp(lost / 60, 0.3, 1));
  }

  // ---------------- integration and collision ----------------
  integrate(dt, I) {
    const v = this.vel, fromX = this.pos.x, fromY = this.pos.y, fromZ = this.pos.z;
    const steps = Math.min(8, Math.ceil((v.length() * dt) / (this.radius * 0.9)) || 1);
    const h = dt / steps;
    const r = this.radius;
    const wasGrounded = this.grounded;
    this.recatch = Math.max(0, (this.recatch ?? 0) - dt);
    this.collider.skip = this.tree ?? null;
    let ground = false;
    let wallHit = null;
    let impactV = 0;
    let ceiling = false;
    for (let s = 0; s < steps; s++) {
      this.pos.addScaledVector(v, h);
      // Two spheres: feet and chest.
      for (const off of [r, this.height - r]) {
        _a.set(this.pos.x, this.pos.y + off, this.pos.z);
        const cs = this.collider.resolveSphere(_a, r, this.contacts);
        if (cs.length) {
          this.pos.set(_a.x, _a.y - off, _a.z);
          for (const c of cs) {
            const vn = v.x * c.nx + v.y * c.ny + v.z * c.nz;
            if (c.ny > 0.55) {
              ground = true;
              if (vn < 0) {
                impactV = Math.max(impactV, -vn);
                // A walkable surface only stops the fall: it never pushes
                // him sideways, on foot or landing (a landing on a slope
                // would otherwise turn the drop into a skid downhill).
                if (this.mode !== 'swing' && this.mode !== 'fly') v.y -= vn / c.ny;
                else { v.x -= c.nx * vn; v.y -= c.ny * vn; v.z -= c.nz * vn; }
              }
              this.groundNormal.set(c.nx, c.ny, c.nz);
              this.groundTag = c.box.tag;
              this.groundBox = c.box;
            } else if (c.ny < -0.55) {
              ceiling = true;
              if (this.mode === 'climb' && this.wall && !this.tree) this.meetLip(c.box);
              if (vn < 0) { v.y -= c.ny * vn; }
            } else {
              // Step up onto low ledges while on foot.
              const top = c.box.cy + c.box.hy;
              if ((wasGrounded || this.mode === 'ground') && top - this.pos.y < 0.65 * this.size && top > this.pos.y) {
                this.pos.y = top + 0.02;
                ground = true;
                continue;
              }
              // What touches his back while he climbs, a rail or a pillar, is not the wall he is on.
              if (this.mode === 'climb' && this.wall && !this.tree && c.nx * this.wall.nx + c.nz * this.wall.nz < -0.3) {
                if (vn < 0) { v.x -= c.nx * vn; v.z -= c.nz * vn; }
                continue;
              }
              if (vn < 0) {
                wallHit = { nx: c.nx, nz: c.nz, vn: -vn, box: c.box };
                v.x -= c.nx * vn; v.z -= c.nz * vn;
                if (this.mode === 'swing') { v.y -= c.ny * vn; }
              } else if (!wallHit) wallHit = { nx: c.nx, nz: c.nz, vn: 0, box: c.box };
            }
          }
        }
      }
      // And his middle, against thin things that pass between the two: only
      // ever pushed aside by them.
      if (this.mode !== 'climb') {
        const off = this.height / 2;
        _a.set(this.pos.x, this.pos.y + off, this.pos.z);
        const cs = this.collider.resolveSphere(_a, r * 0.9, this.contacts);
        for (const c of cs) {
          if (Math.abs(c.ny) > 0.9) continue;
          const l = Math.hypot(c.nx, c.nz), nx = c.nx / l, nz = c.nz / l, vn = v.x * nx + v.z * nz;
          this.pos.x += nx * c.depth; this.pos.z += nz * c.depth;
          if (vn < 0) { v.x -= nx * vn; v.z -= nz * vn; }
          wallHit ??= { nx, nz, vn: Math.max(0, -vn), box: c.box };
        }
      }
      // Terrain.
      const th = heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < th) {
        normalAt(this.pos.x, this.pos.z, _n);
        this.pos.y = th;
        const vn = v.dot(_n);
        if (vn < 0) {
          impactV = Math.max(impactV, -vn);
          // In flight the ground only takes away the speed into it: lifting
          // the whole drop straight up would fling him off a slope.
          if (this.mode !== 'swing' && this.mode !== 'fly' && _n.y > 0.55) v.y -= vn / _n.y;
          else v.addScaledVector(_n, -vn);
        }
        ground = true;
        this.groundNormal.copy(_n);
        this.groundTag = 'earth';
        this.groundBox = null;
      }
    }
    // Domes and vaults are shells: whatever would put him through one, he
    // stays on the side he was.
    const mid = this.height / 2;
    if (this.mode !== 'locked' && this.collider.within(this.pos.x, this.pos.y + mid, this.pos.z)) {
      if (!this.collider.within(fromX, fromY + mid, fromZ)) {
        const ox = fromX - this.pos.x, oy = fromY - this.pos.y, oz = fromZ - this.pos.z, L = Math.hypot(ox, oy, oz) || 1;
        this.pos.set(fromX, fromY, fromZ);
        const into = Math.min(0, (v.x * ox + v.y * oy + v.z * oz) / L);
        v.x -= (ox / L) * into; v.y -= (oy / L) * into; v.z -= (oz / L) * into;
        if (this.mode === 'zip') { this.setMode('air'); this.airTime = 0; }
        this.enclosed = 0;
        // (On his feet that is only a wall he is pushing at.)
        if ((this.held = (this.held ?? 0) + 1) > 40 && this.mode === 'air') this.freeUp();
      } else if ((this.enclosed = (this.enclosed ?? 0) + dt) > 0.35) this.freeUp();
    } else { this.enclosed = 0; this.held = Math.max(0, (this.held ?? 0) - 0.5); }
    // Shut in under a dome by whatever road, he must not have to stay.
    if ((this.look = (this.look ?? 0) - dt) < 0) { this.look = 0.7; if ((this.mode === 'ground' || this.mode === 'air') && this.shut(this.pos) && (this.shutFor = (this.shutFor ?? 0) + 1) > 1) { this.shutFor = 0; this.freeUp(); } }
    // Nobody hangs still in the air: he is caught between things.
    this.jam = this.mode === 'air' && !this.locked && Math.abs(this.pos.y - fromY) + Math.abs(this.pos.x - fromX) + Math.abs(this.pos.z - fromZ) < 0.004 * this.size ? (this.jam ?? 0) + dt : 0;
    if (this.jam > 0.5) this.freeUp();
    // Running downhill, or over a crease in the ground, the slope can fall
    // away faster than the light press holds him to it. On foot, follow the
    // ground down a small gap instead of hopping into the air; a real ledge
    // is deeper than this and still drops him off.
    if (!ground && this.mode === 'ground') {
      const hs = Math.hypot(v.x, v.z);
      const gy = this.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.05);
      const drop = this.pos.y - gy;
      if (drop > -0.01 && drop < 0.25 * this.size + (hs * 1.4 + Math.max(0, v.y)) * dt) {
        // Over a crest the slope's climb is spent: don't carry it into a hop.
        this.pos.y = gy;
        v.y = Math.min(v.y, 0);
        ground = true;
        if (heightAt(this.pos.x, this.pos.z) >= gy - 1e-3) {
          normalAt(this.pos.x, this.pos.z, this.groundNormal);
          this.groundTag = 'earth';
          this.groundBox = null;
        }
      }
    }
    // Wedged between a floor and something pressing down (two blocks that
    // leave less than his height): lift him out on top rather than leave him
    // stuck.
    this.pinned = ground && ceiling && (this.mode === 'ground' || this.mode === 'air') ? (this.pinned || 0) + dt : 0;
    if (this.pinned > 0.25) {
      // Under a bulge or an eave he has only to be put back out from beneath
      // it; between two blocks, the way is up.
      let to = null;
      for (let r = 0.3; r < 2.2 && !to; r += 0.3) for (let i = 0; i < 12; i++) {
        const a = i * 0.5236, x = this.pos.x + Math.cos(a) * r * Math.max(0.5, this.size), z = this.pos.z + Math.sin(a) * r * Math.max(0.5, this.size);
        const y = this.groundAt(x, z, this.pos.y + 0.6 * this.size);
        if (y < this.pos.y - 3) continue;
        _n.set(x, y + 0.06, z);
        if (this.fits(_n)) { to = _a.copy(_n); break; }
      }
      if (!to) { _n.set(this.pos.x, this.groundAt(this.pos.x, this.pos.z, this.pos.y + this.height + 8) + 0.05, this.pos.z); if (!this.shut(_n)) to = _a.copy(_n); }
      if (to) this.pos.copy(to); else this.freeUp();
      v.set(0, 0, 0);
      this.pinned = 0;
      this.setMode('air');
    }
    this.touchingWall = !!wallHit;
    this.overhead = ceiling;
    if (wallHit) this.wall = wallHit;
    this.clearance = this.pos.y - this.groundAt(this.pos.x + v.x * 0.3, this.pos.z + v.z * 0.3, this.pos.y);

    // Mode transitions on contact.
    if (ground && this.mode !== 'ground' && this.mode !== 'swim' && !(this.mode === 'zip' && this.zip && !this.zip.arrived && this.zip.to) && this.mode !== 'climb') {
      const hs = Math.hypot(v.x, v.z);
      // (Not in the first moments of a flight: the take-off is from the ground.)
      // (Nor under the sea in Siṃhikā's grip: he glides on toward her jaws.)
      const seized = this.shadowGrabbed > 0 && this.pos.y < this.waterY;
      const landing = this.mode === 'fly' && this.age > 0.5 && !seized && (I.held.dive || impactV > 0.3 * Math.max(1, v.length() + impactV));
      if (this.mode === 'fly' && (hs > 25 || this.age <= 0.5 || seized) && !landing) {
        // A glancing touch in flight: skim and climb away.
        v.y = Math.max(v.y, 3);
      } else if (this.mode !== 'swing' || this.age > 0.2) {
        if (this.mode === 'swing') this.dropLine();
        this.flying = false;
        this.impact = impactV;
        if (hs > 30) { v.x *= 30 / hs; v.z *= 30 / hs; }
        // He runs his speed out on his feet, or digs in if the way is not onward.
        const on = I.wish.len > 0.1 ? (I.wish.x * v.x + I.wish.z * v.z) / (I.wish.len * Math.max(hs, 0.01)) : 0;
        if (hs > 12.5 && on < 0.5) { this.skid = hs > 24 ? 0.55 : 0.38; this.emit('skid', clamp(hs / 30, 0, 1)); }
        this.emit('land', clamp(impactV / 30, 0, 1));
        this.setMode('ground');
        this.zipCharges = 2;
        this.airTime = 0;
        this.flow = Math.max(0, this.flow - 0.3);
      }
    }
    this.grounded = ground;
    if (this.mode === 'ground' && !ground) {
      // Ran off an edge (a jump has already left this mode): the slope he was
      // on must not throw him into the sky.
      v.y = Math.min(v.y, 2.5 * Math.sqrt(this.size));
    }

    this.collider.skip = null;

    // A trunk is taken hold of by simply going at it.
    if (wallHit?.box.tree && !this.tree && this.recatch <= 0 && !this.flying && (this.mode === 'ground' || this.mode === 'air' || this.mode === 'climb') && I.wish) {
      const into = -(I.wish.x * wallHit.nx + I.wish.z * wallHit.nz);
      if (into > (this.mode === 'ground' ? 0.55 : 0.25) * Math.max(0.3, I.wish.len) && this.pos.y < wallHit.box.tree.y + wallHit.box.tree.h) { this.grabTree(wallHit.box.tree); return; }
    }
    // Wall interactions from the air.
    if (wallHit && !wallHit.box.tree && (this.mode === 'air' || this.mode === 'ground') && !this.flying) {
      const into = I.wish ? -(I.wish.x * wallHit.nx + I.wish.z * wallHit.nz) : 0;
      const hv = Math.hypot(this.vel.x, this.vel.z) + wallHit.vn;
      let rise = this.riseOf(wallHit);
      // If the last hop at this spot fell short, there was more of it than met the eye.
      if (rise > 0.6 * this.size && this.hopped && Math.hypot(this.hopped.x - this.pos.x, this.hopped.z - this.pos.z) < 0.7) rise = wallHit.box.cy + wallHit.box.hy - this.pos.y;
      // Standing against it and still pushing is as good as running at it.
      this.lean = into > 0.6 && !this.locked && this.mode === 'ground' ? (this.lean ?? 0) + dt : 0;
      const keen = this.lean > 0.28;
      const tall = rise > 2.5 * Math.max(1, this.size);
      // No hopping up where there is something close overhead.
      const head = () => !ceiling && !this.collider.raycast(this.pos.x, this.pos.y + this.height * 0.8, this.pos.z, 0, 1, 0, rise + this.height * 0.3);
      if (into > 0.5 && !tall && rise > 0.6 * this.size && (this.mode === 'air' ? this.vel.y > -14 : hv > 1.5 || keen) && head()) {
        // Vault: a low wall or a ledge within reach is hopped onto in one
        // bound, rather than slid against or climbed.
        const fwd = Math.max(4.5, Math.min(9, hv * 0.7));
        this.hopped = { x: this.pos.x, z: this.pos.z };
        this.vel.set(-wallHit.nx * fwd, Math.sqrt(2 * G * (rise + 0.45)), -wallHit.nz * fwd);
        this.setMode('air');
        this.airTime = 0;
        this.shortHop = false;
        this.emit('mantle');
      } else if (into > 0.6 && tall && (this.mode === 'air' || hv > 2 || keen) && !this.nook(wallHit)) {
        this.climbV0 = clamp(0.9 * wallHit.vn + 0.55 * Math.max(0, this.vel.y), 7.8, 30);
        this.lip = null;
        this.setMode('climb');
        this.emit('grab');
      } else if (this.mode === 'air' && tall && into > -0.1 && into < 0.6) {
        // Glancing contact: run along it.
        const ax = -wallHit.nz, az = wallHit.nx;
        const along = this.vel.x * ax + this.vel.z * az;
        if (Math.abs(along) > 6 && Math.abs(along) < 34) {
          const sgn = Math.sign(along);
          this.runDir = { x: ax * sgn, z: az * sgn };
          this.runSpeed = clamp(Math.abs(along), 8, 30);
          this.setMode('wallrun');
          this.emit('grab');
        }
      }
    }
  }
}
