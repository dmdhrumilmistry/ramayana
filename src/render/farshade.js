// Shadows of the wide land: hills, houses and trees out to where they can no
// longer be told. The near shadows (main.js) are fine and drawn every frame,
// but reach only fifty metres; this map is coarse and wide, and drawn anew
// only when he has moved on or the sun has turned.

import * as THREE from 'three';
import { lighting } from './look.js';

/** The layer of what casts a wide shadow. The far lamp shines on it alone. */
export const FAR = 3;

const _d = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3();

export class FarShade {
  constructor(scene, size) {
    // It gives no light; the materials only borrow its shadow (paint.js).
    const l = (this.light = new THREE.DirectionalLight(0x000000, 0));
    l.castShadow = true;
    l.shadow.autoUpdate = false;
    l.shadow.mapSize.set(size, size);
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.7;
    l.layers.enable(FAR);
    scene.add(l, l.target);
    this.scene = scene;
    // Looks at nothing: only its shadow pass is wanted.
    this.eye = new THREE.PerspectiveCamera(10, 1, 0.001, 0.002);
    this.eye.position.set(0, -5000, 0);
    this.eye.layers.set(FAR);
    this.eye.updateMatrixWorld();
    this.into = new THREE.WebGLRenderTarget(1, 1);
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.dir = new THREE.Vector3();
    this.ext = 0;
  }

  setSize(size) {
    const s = this.light.shadow;
    if (s.mapSize.x === size) return;
    s.mapSize.set(size, size);
    s.map?.dispose(); s.map = null;
    this.ext = 0;
  }

  /** at: whom it follows; high: metres over the land. */
  update(renderer, at, high, force = false) {
    const wide = high > 260 ? 1500 : high > 90 ? 800 : 420;
    // Coming down again it holds the wide map a little, not to swap to and fro.
    const ext = wide < this.ext && high > (this.ext > 1000 ? 200 : 65) ? this.ext : wide;
    const turned = this.dir.dot(lighting.keyDir) < 0.99997;
    if (!force && ext === this.ext && !turned && at.distanceTo(this.at) < ext * 0.10) return false;
    this.ext = ext; this.at.copy(at); this.dir.copy(lighting.keyDir);
    const l = this.light, s = l.shadow, c = s.camera;
    c.left = c.bottom = -ext; c.right = c.top = ext; c.near = 1; c.far = 3200;
    c.updateProjectionMatrix();
    s.normalBias = 0.7 * (ext / 420) * (2048 / s.mapSize.x);
    // Whole steps of its own grain, or every edge would crawl as he walks.
    const t = (ext * 2) / s.mapSize.x;
    _d.copy(this.dir);
    _x.crossVectors(THREE.Object3D.DEFAULT_UP, _d).normalize(); _y.crossVectors(_d, _x);
    const u = Math.round(at.dot(_x) / t) * t, v = Math.round(at.dot(_y) / t) * t;
    l.target.position.set(0, 0, 0).addScaledVector(_x, u).addScaledVector(_y, v).addScaledVector(_d, at.dot(_d));
    l.position.copy(l.target.position).addScaledVector(_d, 1800);
    l.updateMatrixWorld(); l.target.updateMatrixWorld();
    s.needsUpdate = true;
    const sm = renderer.shadowMap, auto = sm.autoUpdate, back = this.scene.background, env = this.scene.environment;
    sm.autoUpdate = true;
    this.scene.background = null; this.scene.environment = null;
    renderer.setRenderTarget(this.into);
    renderer.render(this.scene, this.eye);
    renderer.setRenderTarget(null);
    sm.autoUpdate = auto;
    this.scene.background = back; this.scene.environment = env;
    return true;
  }
}

/** Let everything in `root` that stands still and is big cast into it. */
export function castsFar(root) {
  root.traverse((o) => { if (o.isMesh) o.layers.enable(FAR); });
}
