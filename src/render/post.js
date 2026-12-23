// The final pass. The scene renders into a floating-point target with a depth
// texture; then a bloom pyramid lifts the lamps, gold and fire; then one
// composite shader draws ink outlines from depth discontinuities, grades the
// colour like a painted plate, adds paper grain and a slight misregistration
// of the inks, and tone maps to the screen.

import * as THREE from 'three';
import { U } from './look.js';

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
    this.main.depthTexture = new THREE.DepthTexture(1, 1);
    this.main.depthTexture.type = THREE.UnsignedIntType;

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
      uniform float uNear, uFar, uTime, uNight, uExposure, uBloom, uInkAmt, uSpeed, uFlash, uFire;
      uniform vec3 uShadowTint, uSkyGlow;
      varying vec2 vUv;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float lin(float d){ float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
      float depthAt(vec2 uv){ return lin(texture2D(tDepth, uv).x); }

      vec3 aces(vec3 x){
        const float a = 2.51, b = .03, c = 2.43, d = .59, e = .14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0., 1.);
      }

      void main(){
        vec2 px = 1. / uRes;
        // Speed: a faint radial pull at high velocity.
        vec2 fromC = vUv - .5;
        vec2 uv = vUv - fromC * uSpeed * .012;

        // Misregistered inks: red and blue plates drift slightly at the edges.
        float edgeK = dot(fromC, fromC);
        vec2 shift = fromC * edgeK * .012 * (1. + uSpeed);
        vec3 col;
        col.r = texture2D(tColor, uv + shift).r;
        col.g = texture2D(tColor, uv).g;
        col.b = texture2D(tColor, uv - shift).b;

        // Ink outline from linear depth: compare the centre with a cross of
        // neighbours; a jump relative to distance is an edge. A second ring
        // at wider spacing catches creases (normal changes) more softly.
        float d0 = depthAt(uv);
        float w = mix(1.3, .8, clamp(d0 / 300., 0., 1.));
        float dl = depthAt(uv - vec2(px.x, 0.) * w), dr = depthAt(uv + vec2(px.x, 0.) * w);
        float dd = depthAt(uv - vec2(0., px.y) * w), du = depthAt(uv + vec2(0., px.y) * w);
        float jump = max(max(abs(dl - d0), abs(dr - d0)), max(abs(dd - d0), abs(du - d0)));
        float edge = smoothstep(.02, .06, jump / max(d0, .5));
        // Crease: second derivative of depth (curvature) across the cross.
        float crease = abs((dl + dr - 2. * d0)) + abs((dd + du - 2. * d0));
        edge = max(edge, smoothstep(.012, .04, crease / max(d0, .5)) * .6);
        // Wobble the line weight like a brush pen.
        edge *= .75 + .5 * hash(floor(gl_FragCoord.xy / 3.) + floor(uTime * 6.));
        // The pen belongs to the distance: near things stand as solid forms.
        edge *= smoothstep(14., 70., d0) * (1. - smoothstep(250., 1400., d0));
        bool sky = d0 > uFar * .98;
        if (sky) edge = 0.;
        vec3 ink = mix(vec3(.05, .03, .08), uShadowTint * .4, .5);
        col = mix(col, col * .25 + ink * .6, edge * uInkAmt);

        // Bloom glow.
        vec3 bloom = texture2D(tBloom, vUv).rgb;
        col += bloom * uBloom;

        // Exposure and tone map.
        col *= uExposure;
        col = aces(col);

        // Painted grade: lift shadows toward the shadow tint, warm highlights.
        float l = dot(col, vec3(.299, .587, .114));
        // (This runs in linear light, so a small lift is already a lot on
        // screen: keep it to the deep darks or the whole frame goes milky.)
        float dark = (1. - l) * (1. - l);
        col += uShadowTint * .06 * dark * smoothstep(.0, .12, l);
        col = mix(vec3(l), col, 1.2); // saturation
        col = mix(col, col * vec3(1.05, 1., .93), smoothstep(.5, 1., l) * .5);

        // Vignette, then paper: tooth and fibres.
        col *= 1. - edgeK * .65;
        float tooth = hash(gl_FragCoord.xy) * .5 + hash(floor(gl_FragCoord.xy * .5) + 3.) * .5;
        col *= .965 + .07 * tooth;
        col = mix(col, vec3(1., .96, .9), .02);

        col += vec3(1., .95, .8) * uFlash;
        // Linear to sRGB.
        col = pow(max(col, 0.), vec3(1. / 2.2));
        gl_FragColor = vec4(col, 1.);
      }`, {
      tColor: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      uRes: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1000 },
      uTime: U.uTime, uNight: U.uNight, uExposure: { value: 1 }, uBloom: { value: 0.55 }, uInkAmt: { value: 0.4 },
      uSpeed: { value: 0 }, uFlash: { value: 0 }, uFire: U.uFire, uShadowTint: U.uShadowTint, uSkyGlow: U.uSkyGlow,
    });
  }

  /** Change the scene target's MSAA sample count (re-allocated on next use). */
  setSamples(n) {
    if (this.main.samples === n) return;
    this.main.samples = n;
    this.main.dispose();
  }

  setSize(w, h) {
    const pr = this.renderer.getPixelRatio() * this.scale;
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    this.main.setSize(W, H);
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
    r.setRenderTarget(this.main);
    r.render(scene, camera);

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
    this.blit(this.composite, null);
  }
}
