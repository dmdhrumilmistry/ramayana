// The final pass. The scene renders into a floating-point target with a depth
// texture; a bloom pyramid lifts the lamps, sun on gold, and fire; one shader
// tone maps and grades it (and, when the lens is under water, lets the water
// take the distance); and a last one smooths the edges that are left.

import * as THREE from 'three';
import { U } from './look.js';

/** The layer drawn second: water, and see-through things in front of it. */
export const WATER = 1;

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

function fsPass(frag, uniforms) {
  const m = new THREE.ShaderMaterial({
    vertexShader: FS_VERT,
    fragmentShader: frag,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  return m;
}

export class Post {
  constructor(renderer, opts = {}) {
    this.renderer = renderer;
    this.scale = opts.scale ?? 1;
    this.bloomLevels = 5;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    this.quad = quad;
    this.qScene = new THREE.Scene();
    this.qScene.add(quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.main = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: opts.samples ?? 4,
      depthBuffer: true,
    });
    U.uSoft.value = this.main.samples > 0 ? 1 : 0;
    this.main.depthTexture = new THREE.DepthTexture(1, 1);
    this.main.depthTexture.type = THREE.UnsignedIntType;

    // What stands behind and about the water: half the size, colour and distance.
    this.behind = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.keep = fsPass(/* glsl */ `
      uniform sampler2D tColor, tDepth; uniform float uNear, uFar; varying vec2 vUv;
      void main(){
        float z = texture2D(tDepth, vUv).x * 2. - 1.;
        gl_FragColor = vec4(min(texture2D(tColor, vUv).rgb, vec3(30.)), 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)));
      }`, { tColor: { value: null }, tDepth: { value: null }, uNear: { value: .1 }, uFar: { value: 1000 } });

    this.mips = [];
    for (let i = 0; i < this.bloomLevels; i++) {
      this.mips.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
    this.ups = [];
    for (let i = 0; i < this.bloomLevels - 1; i++) {
      this.ups.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    }

    this.prefilter = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold;
      varying vec2 vUv;
      void main(){
        vec3 c = vec3(0.);
        c += texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb;
        c += texture2D(tSrc, vUv + uTexel * vec2( 1., -1.)).rgb;
        c += texture2D(tSrc, vUv + uTexel * vec2(-1.,  1.)).rgb;
        c += texture2D(tSrc, vUv + uTexel * vec2( 1.,  1.)).rgb;
        c *= .25;
        float l = max(c.r, max(c.g, c.b));
        float k = max(l - uThreshold, 0.) / max(l, 1e-4);
        gl_FragColor = vec4(min(c * k, vec3(40.)), 1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.0 } });

    this.down = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 a = texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb;
        vec3 b = texture2D(tSrc, vUv + uTexel * vec2( 1., -1.)).rgb;
        vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.,  1.)).rgb;
        vec3 d = texture2D(tSrc, vUv + uTexel * vec2( 1.,  1.)).rgb;
        vec3 e = texture2D(tSrc, vUv).rgb;
        gl_FragColor = vec4((a + b + c + d) * .125 + e * .5, 1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });

    this.up = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform sampler2D tBase; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 s = vec3(0.);
        s += texture2D(tSrc, vUv + uTexel * vec2(-1., 0.)).rgb;
        s += texture2D(tSrc, vUv + uTexel * vec2( 1., 0.)).rgb;
        s += texture2D(tSrc, vUv + uTexel * vec2(0., -1.)).rgb;
        s += texture2D(tSrc, vUv + uTexel * vec2(0.,  1.)).rgb;
        s = s * .25;
        gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s * .8, 1.);
      }`, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() } });

    this.composite = fsPass(/* glsl */ `
      uniform sampler2D tColor, tDepth, tBloom;
      uniform vec2 uRes;
      uniform float uNear, uFar, uTime, uNight, uExposure, uBloom, uSpeed, uFlash, uUnder;
      uniform vec3 uShadowTint;
      varying vec2 vUv;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float lin(float d){ float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }

      // A film curve: straight through the middle, with a long shoulder, so
      // that sunlit marble and gold keep their modelling instead of burning out.
      vec3 film(vec3 x){
        const float a = 2.51, b = .03, c = 2.43, d = .59, e = .14;
        // Very bright colour drains toward white a little, as it does to the eye.
        float m = max(x.r, max(x.g, x.b));
        x = mix(x, vec3(m), smoothstep(1.2, 9., m) * .55);
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0., 1.);
      }

      void main(){
        vec2 fromC = vUv - .5;
        float edgeK = dot(fromC, fromC);
        // Speed: a faint radial pull at high velocity.
        vec2 uv = vUv - fromC * uSpeed * .012;
        if (uUnder > .5) uv += vec2(sin(uv.y * 22. + uTime * 1.7), cos(uv.x * 19. + uTime * 1.3)) * .0016;
        vec3 col = texture2D(tColor, uv).rgb;
        if (uUnder > .5) {
          // Water takes the red first, then everything, with distance.
          float d = min(lin(texture2D(tDepth, uv).x), 400.);
          vec3 left = exp(-d * vec3(.17, .055, .048));
          vec3 water = vec3(.020, .150, .150) * mix(1., .12, uNight) * (.55 + .75 * smoothstep(.1, 1., vUv.y));
          col = col * left * .85 + water * (1. - left);
        }
        col += texture2D(tBloom, vUv).rgb * uBloom;
        col = film(col * uExposure);

        // A light grade: cool in the deepest shade, warm in the lights.
        float l = dot(col, vec3(.2126, .7152, .0722));
        float dark = (1. - l) * (1. - l);
        col += uShadowTint * .035 * dark * smoothstep(.0, .12, l);
        col = mix(vec3(l), col, 1.10);
        col *= mix(vec3(1.), vec3(1.03, 1., .955), smoothstep(.45, 1., l));
        col *= 1. - edgeK * .42;
        col += vec3(1., .95, .8) * uFlash;
        col = pow(clamp(col, 0., 1.), vec3(1. / 2.2));
        // The least grain, to keep the sky from banding.
        col += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .012;
        gl_FragColor = vec4(col, dot(col, vec3(.299, .587, .114)));
      }`, {
      tColor: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      uRes: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1000 },
      uTime: U.uTime, uNight: U.uNight, uExposure: { value: 1 }, uBloom: { value: 0.32 },
      uSpeed: { value: 0 }, uFlash: { value: 0 }, uShadowTint: U.uShadowTint, uUnder: { value: 0 },
    });

    // Edges the multisampling missed (bright against dark, cut-out leaves):
    // blur along the edge where the brightness jumps. Alpha holds brightness.
    this.ldr = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.smooth = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec4 M = texture2D(tSrc, vUv);
        float nw = texture2D(tSrc, vUv + vec2(-.5, -.5) * uTexel).a, ne = texture2D(tSrc, vUv + vec2(.5, -.5) * uTexel).a;
        float sw = texture2D(tSrc, vUv + vec2(-.5, .5) * uTexel).a, se = texture2D(tSrc, vUv + vec2(.5, .5) * uTexel).a;
        float lo = min(M.a, min(min(nw, ne), min(sw, se))), hi = max(M.a, max(max(nw, ne), max(sw, se)));
        if (hi - lo < max(.045, hi * .11)) { gl_FragColor = vec4(M.rgb, 1.); return; }
        vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
        float k = 1. / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * .03125, .0078));
        dir = clamp(dir * k, -8., 8.) * uTexel;
        vec3 A = .5 * (texture2D(tSrc, vUv + dir * (1. / 3. - .5)).rgb + texture2D(tSrc, vUv + dir * (2. / 3. - .5)).rgb);
        vec4 b0 = texture2D(tSrc, vUv - dir * .5), b1 = texture2D(tSrc, vUv + dir * .5);
        vec3 B = A * .5 + .25 * (b0.rgb + b1.rgb);
        float lb = dot(B, vec3(.299, .587, .114));
        gl_FragColor = vec4(lb < lo || lb > hi ? A : B, 1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  }

  /** Change the scene target's MSAA sample count (re-allocated on next use). */
  setSamples(n) {
    if (this.main.samples === n) return;
    this.main.samples = n;
    U.uSoft.value = n > 0 ? 1 : 0;
    this.main.dispose();
  }

  setSize(w, h) {
    const pr = this.renderer.getPixelRatio() * this.scale;
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    this.main.setSize(W, H);
    this.ldr.setSize(W, H);
    this.behind.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
    this.smooth.uniforms.uTexel.value.set(1 / W, 1 / H);
    let mw = W >> 1, mh = H >> 1;
    for (let i = 0; i < this.bloomLevels; i++) {
      this.mips[i].setSize(Math.max(1, mw), Math.max(1, mh));
      if (i < this.bloomLevels - 1) this.ups[i].setSize(Math.max(1, mw), Math.max(1, mh));
      mw >>= 1; mh >>= 1;
    }
    this.composite.uniforms.uRes.value.set(W, H);
  }

  blit(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.qScene, this.qCam);
  }

  render(scene, camera) {
    const r = this.renderer;
    // First everything solid; then, seeing that, the water and what floats
    // in the air before it (sparks, spray, rings).
    camera.layers.set(0);
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    const k = this.keep.uniforms;
    k.tColor.value = this.main.texture;
    k.tDepth.value = this.main.depthTexture;
    k.uNear.value = camera.near;
    k.uFar.value = camera.far;
    this.blit(this.keep, this.behind);
    U.uBehind.value = this.behind.texture;
    U.uProj.value.copy(camera.projectionMatrix);
    camera.layers.set(WATER);
    const clear = r.autoClear, moved = scene.matrixWorldAutoUpdate, back = scene.background;
    r.autoClear = false;
    scene.matrixWorldAutoUpdate = false;
    scene.background = null; // a plain colour would wipe the first pass
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    r.autoClear = clear;
    scene.matrixWorldAutoUpdate = moved;
    scene.background = back;
    camera.layers.set(0);

    // Bloom pyramid.
    const p = this.prefilter.uniforms;
    p.tSrc.value = this.main.texture;
    p.uTexel.value.set(1 / this.main.width, 1 / this.main.height);
    this.blit(this.prefilter, this.mips[0]);
    for (let i = 1; i < this.bloomLevels; i++) {
      const u = this.down.uniforms;
      u.tSrc.value = this.mips[i - 1].texture;
      u.uTexel.value.set(1 / this.mips[i - 1].width, 1 / this.mips[i - 1].height);
      this.blit(this.down, this.mips[i]);
    }
    let src = this.mips[this.bloomLevels - 1];
    for (let i = this.bloomLevels - 2; i >= 0; i--) {
      const u = this.up.uniforms;
      u.tSrc.value = src.texture;
      u.tBase.value = this.mips[i].texture;
      u.uTexel.value.set(1 / src.width, 1 / src.height);
      this.blit(this.up, this.ups[i]);
      src = this.ups[i];
    }

    const c = this.composite.uniforms;
    c.tColor.value = this.main.texture;
    c.tDepth.value = this.main.depthTexture;
    c.tBloom.value = src.texture;
    c.uNear.value = camera.near;
    c.uFar.value = camera.far;
    this.blit(this.composite, this.ldr);
    this.smooth.uniforms.tSrc.value = this.ldr.texture;
    this.blit(this.smooth, null);
  }
}
