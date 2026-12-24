// The final pass. The scene renders into a floating-point target with a depth
// texture; a bloom pyramid lifts the lamps, sun on gold, and fire; one shader
// tone maps and grades it (and, when the lens is under water, lets the water
// take the distance); and a last one smooths the edges that are left.

import * as THREE from 'three';
import { U } from './look.js';

const _s = new THREE.Vector3(), _d = new THREE.Vector3();
const clamp01 = (x) => Math.min(1, Math.max(0, x));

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

    // Soft shade in corners, under eaves and about feet, where the sky does not
    // reach: measured from the distances, at half size, and laid over what is
    // drawn before the water comes. Places in full sun keep most of their light.
    this.shade = opts.shade ?? true;
    const half = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.aoA = half(); this.aoB = half();
    this.occlude = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uTexel, uTan; varying vec2 vUv;
      vec3 at(vec2 uv){ float z = textureLod(tSrc, uv, 0.).a; return vec3((uv * 2. - 1.) * uTan * z, -z); }
      void main(){
        vec3 P = at(vUv);
        float z = -P.z;
        if (z > 420.) { gl_FragColor = vec4(1., 0., 0., 1.); return; }
        // The surface's own lean, from the nearer neighbour each way.
        vec3 l = P - at(vUv - vec2(uTexel.x, 0.)), r = at(vUv + vec2(uTexel.x, 0.)) - P, d = P - at(vUv - vec2(0., uTexel.y)), u = at(vUv + vec2(0., uTexel.y)) - P;
        vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
        // It looks a metre and a half about it, more from far off, where only great corners tell.
        float R = clamp(z * .055, .55, 9.), px = min(R / (z * uTan.y) * .5, .16);
        float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), occ = 0.;
        float asp = uTan.y / uTan.x;
        for (float i = 0.; i < 14.; i++) {
          float k = (i + .5) / 14., a = turn + i * 2.39996;
          vec2 uv = vUv + vec2(cos(a) * asp, sin(a)) * px * k * (.35 + .65 * k);
          vec3 v = at(uv) - P;
          float dd = dot(v, v), n = dot(v, N) - .012 * z * .12 - .01;
          occ += max(n, 0.) / (sqrt(dd) + .02) * max(0., 1. - dd / (R * R));
        }
        float ao = 1. - clamp(occ / 14. * 3.8, 0., 1.);
        gl_FragColor = vec4(mix(ao, 1., smoothstep(200., 420., z)), 0., 0., 1.);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() } });
    // Smoothed along surfaces, never across an edge.
    this.settle = fsPass(/* glsl */ `
      uniform sampler2D tSrc, tDist; uniform vec2 uStep; varying vec2 vUv;
      void main(){
        float z = textureLod(tDist, vUv, 0.).a, s = 0., w = 0.;
        for (float i = -3.; i <= 3.; i++) {
          vec2 uv = vUv + uStep * i;
          float k = exp(-i * i * .16) * max(0., 1. - abs(textureLod(tDist, uv, 0.).a - z) / (.03 * z + .05));
          s += texture2D(tSrc, uv).r * k; w += k;
        }
        gl_FragColor = vec4(w > 0. ? s / w : 1., 0., 0., 1.);
      }`, { tSrc: { value: null }, tDist: { value: null }, uStep: { value: new THREE.Vector2() } });
    this.darken = fsPass(/* glsl */ `
      uniform sampler2D tSrc, tDist; uniform vec3 uTint; varying vec2 vUv;
      void main(){
        vec4 c = textureLod(tDist, vUv, 0.);
        float ao = texture2D(tSrc, vUv).r, l = dot(c.rgb, vec3(.3, .6, .1));
        ao = mix(ao, 1., smoothstep(.35, 1.5, l) * .72);
        // Light thrown back and forth in a corner keeps some of the colour.
        gl_FragColor = vec4(mix(vec3(ao), pow(vec3(ao), vec3(.86, 1., 1.04)), .8), 1.);
      }`, { tSrc: { value: null }, tDist: { value: null }, uTint: U.uShadowTint });
    Object.assign(this.darken, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });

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

    // Shafts of sunlight: how much bright sky lies between each point and the
    // sun. Whatever stands in the way (a tree, a tower, a hill) leaves its
    // shadow in the air. Drawn small, then drawn out again from the sun.
    this.shaftA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.shaftB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.open = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tSrc, vUv);
        vec2 d = (vUv - uSun) * vec2(uAspect, 1.);
        float r = length(d), l = max(c.r, max(c.g, c.b));
        float sky = smoothstep(2000., 4000., c.a);
        gl_FragColor = vec4(vec3(sky * min(l, 3.) * (exp(-r * r * 26.) * 1.1 + exp(-r * 3.4) * .30)), 1.);
      }`, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } });
    this.draw = fsPass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uSun; uniform float uReach; varying vec2 vUv;
      void main(){
        vec2 step_ = (uSun - vUv) * uReach / 12.;
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), s = 0., w = 0.;
        for (float i = 0.; i < 12.; i++) { float k = 1. - i / 16.; vec2 p = vUv + step_ * (i + j); s += texture2D(tSrc, p).r * k * step(0., p.x) * step(p.x, 1.) * step(0., p.y) * step(p.y, 1.); w += k; }
        gl_FragColor = vec4(vec3(s / w), 1.);
      }`, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uReach: { value: 1 } });

    this.composite = fsPass(/* glsl */ `
      uniform sampler2D tColor, tDepth, tBloom, tShaft, tSpark;
      uniform vec2 uRes;
      uniform vec4 uSunAt; // where the sun stands in the picture, how strong, and the picture's shape
      uniform vec3 uSunColor, uSkyGlow, uSunDir, uEye;
      uniform mat4 uInv; uniform float uWaterY;
      uniform float uNear, uFar, uTime, uNight, uExposure, uBloom, uSpeed, uFlash, uUnder, uBlur, uFocus;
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

      // The net of light that waves throw down, at a point p metres under them.
      float net(vec3 p){
        // (Light bends downward as it enters: never flatter than the window overhead.)
        vec2 q = p.xz + uSunDir.xz * .75 / sqrt(1. - .5625 * dot(uSunDir.xz, uSunDir.xz)) * (uWaterY - p.y);
        float a = texture2D(tSpark, q * .085 + uTime * vec2(.017, .023)).z, b = texture2D(tSpark, q.yx * .103 - uTime * vec2(.021, .015)).z;
        return pow(1. - min(abs(a - b) * 2.4, 1.), 7.);
      }

      void main(){
        vec2 fromC = vUv - .5;
        float edgeK = dot(fromC, fromC);
        // Speed: a faint radial pull at high velocity.
        vec2 uv = vUv - fromC * uSpeed * .012;
        if (uUnder > .5) uv += vec2(sin(uv.y * 22. + uTime * 1.7), cos(uv.x * 19. + uTime * 1.3)) * .0016;
        vec3 col = texture2D(tColor, uv).rgb;
        if (uBlur > .01) {
          // A long lens: what is well behind the speaker, or close before, goes soft.
          float z = lin(texture2D(tDepth, uv).x);
          float back = clamp((z / uFocus - 1.35) * .55, 0., 1.), front = clamp(1. - z / (uFocus * .62), 0., 1.);
          float c = max(back, front) * uBlur * .0095;
          if (c > .0004) {
            vec3 sum = col; float n = 1., a0 = hash(gl_FragCoord.xy) * 6.283;
            for (float i = 1.; i < 17.; i++) {
              float a = a0 + i * 2.39996, r = sqrt(i / 16.);
              vec2 q = uv + vec2(cos(a) * (uRes.y / uRes.x), sin(a)) * r * c;
              float zq = lin(texture2D(tDepth, q).x), w = back > front ? smoothstep(1.15, 1.5, zq / uFocus) : 1.;
              sum += min(texture2D(tColor, q).rgb, vec3(6.)) * w; n += w;
            }
            col = sum / n;
          }
        }
        if (uUnder > .5) {
          // Water takes the red first, then everything, with distance.
          float zb = texture2D(tDepth, uv).x;
          vec4 w4 = uInv * vec4(uv * 2. - 1., zb * 2. - 1., 1.);
          vec3 at = w4.xyz / w4.w, ray = at - uEye;
          float d = min(length(ray), 400.); ray /= max(length(ray), .001);
          float sunIn = (1. - uNight) * smoothstep(-.02, .35, uSunDir.y);
          // The net of light plays over the bed and whatever swims there.
          float under = uWaterY - at.y;
          col *= 1. + (net(at) * 1.9 - .3) * smoothstep(.1, 1.2, under) * exp(-under * .09) * sunIn * smoothstep(45., 18., d);
          vec3 left = exp(-d * vec3(.115, .034, .030));
          // Brighter towards the light, dimmer with the depth of the lens and of what is looked into.
          float gloom = exp(-max(uWaterY - uEye.y, 0.) * .035);
          vec3 water = mix(vec3(.008, .070, .100), vec3(.030, .200, .205), smoothstep(-.7, .9, ray.y)) * mix(1., .10, uNight) * gloom;
          col = col * left * .92 + water * (1. - left);
          // Shafts of sun, slanting down with the swell above.
          float beam = 0., j = hash(gl_FragCoord.xy);
          for (float i = 0.; i < 10.; i++) { float t = (i + j) * 1.7 + .8; if (t > d) break; vec3 p = uEye + ray * t; if (p.y < uWaterY) beam += net(p) * exp(-t * .10 - (uWaterY - p.y) * .05); }
          col += uSunColor * vec3(.40, .85, .80) * beam * .032 * sunIn * (.35 + .65 * pow(max(dot(ray, normalize(uSunDir + vec3(0., .8, 0.))), 0.), 2.));
        }
        col += texture2D(tBloom, vUv).rgb * uBloom;
        if (uSunAt.z > 0.) {
          vec3 warm = mix(uSunColor, uSkyGlow, .35);
          col += warm * texture2D(tShaft, vUv).r * uSunAt.z;
          // The lens answers when it looks into the sun: a veil of light, and
          // two faint ghosts across the picture.
          float seen = texture2D(tShaft, clamp(uSunAt.xy, .01, .99)).r;
          seen *= smoothstep(-.02, .06, uSunAt.x) * smoothstep(1.02, .94, uSunAt.x) * smoothstep(-.02, .06, uSunAt.y) * smoothstep(1.02, .94, uSunAt.y);
          vec2 asp = vec2(uSunAt.w, 1.), c0 = (.5 - uSunAt.xy);
          float g1 = length((vUv - uSunAt.xy - c0 * 1.45) * asp), g2 = length((vUv - uSunAt.xy - c0 * 2.3) * asp);
          col += warm * seen * uSunAt.z * (.05 * exp(-length((vUv - uSunAt.xy) * asp) * 1.8)
            + .035 * smoothstep(.055, .045, g1) * vec3(.5, .9, 1.) + .025 * smoothstep(.11, .06, g2) * smoothstep(.05, .11, g2) * vec3(1., .7, .45));
        }
        col = film(col * uExposure);

        // A light grade: cool in the deepest shade, warm in the lights.
        float l = dot(col, vec3(.2126, .7152, .0722));
        float dark = (1. - l) * (1. - l);
        col += uShadowTint * .035 * dark * smoothstep(.0, .12, l);
        col = mix(vec3(l), col, 1.10);
        col = mix(col, col * col * (3. - 2. * col), .28); // a little more depth between light and dark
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
      tShaft: { value: null }, tSpark: { value: null }, uSunAt: { value: new THREE.Vector4() }, uSunColor: U.uSunColor, uSkyGlow: U.uSkyGlow, uSunDir: U.uSunDir,
      uEye: { value: new THREE.Vector3() }, uInv: { value: new THREE.Matrix4() }, uWaterY: { value: 0 },
      uSpeed: { value: 0 }, uFlash: { value: 0 }, uShadowTint: U.uShadowTint, uUnder: { value: 0 }, uBlur: { value: 0 }, uFocus: { value: 3 },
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
    this.aoA.setSize(this.behind.width, this.behind.height); this.aoB.setSize(this.behind.width, this.behind.height);
    this.shaftA.setSize(Math.max(1, W >> 2), Math.max(1, H >> 2));
    this.shaftB.setSize(Math.max(1, W >> 2), Math.max(1, H >> 2));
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

  /** Where the sun is in the picture, and the light it throws across it. */
  shafts(camera) {
    const at = this.composite.uniforms.uSunAt.value, s = _s.copy(U.uSunDir.value);
    const front = s.dot(camera.getWorldDirection(_d));
    s.multiplyScalar(1000).add(camera.getWorldPosition(_d)).project(camera);
    const x = s.x * 0.5 + 0.5, y = s.y * 0.5 + 0.5, off = Math.max(Math.abs(s.x), Math.abs(s.y));
    const low = 1 - Math.min(1, Math.max(0, U.uSunDir.value.y) / 0.9);
    // Strongest when the sun is low; gone as it leaves the picture or sets.
    const k = front > 0.05 && !this.composite.uniforms.uUnder.value ? clamp01((1.9 - off) / 0.8) * (1 - U.uNight.value) * clamp01((U.uSunDir.value.y + 0.10) / 0.12) * (0.16 + 0.26 * low) : 0;
    at.set(x, y, k, camera.aspect);
    if (k <= 0) return;
    const o = this.open.uniforms, d = this.draw.uniforms;
    o.tSrc.value = this.behind.texture;
    o.uSun.value.set(x, y); d.uSun.value.set(x, y);
    o.uAspect.value = camera.aspect;
    this.blit(this.open, this.shaftA);
    d.tSrc.value = this.shaftA.texture; d.uReach.value = 0.92;
    this.blit(this.draw, this.shaftB);
    d.tSrc.value = this.shaftB.texture; d.uReach.value = 0.22;
    this.blit(this.draw, this.shaftA);
    this.composite.uniforms.tShaft.value = this.shaftA.texture;
  }

  /** Lay the soft shade of corners over the solid world. */
  corners(camera) {
    const src = this.behind.texture, o = this.occlude.uniforms, s = this.settle.uniforms, w = this.behind.width, h = this.behind.height, t = Math.tan((camera.fov * Math.PI) / 360);
    o.tSrc.value = src; o.uTexel.value.set(1 / w, 1 / h); o.uTan.value.set(t * camera.aspect, t);
    this.blit(this.occlude, this.aoA);
    s.tDist.value = src;
    s.tSrc.value = this.aoA.texture; s.uStep.value.set(1 / w, 0); this.blit(this.settle, this.aoB);
    s.tSrc.value = this.aoB.texture; s.uStep.value.set(0, 1 / h); this.blit(this.settle, this.aoA);
    const d = this.darken.uniforms, clear = this.renderer.autoClear;
    d.tSrc.value = this.aoA.texture; d.tDist.value = src;
    this.renderer.autoClear = false;
    this.blit(this.darken, this.main);
    this.renderer.autoClear = clear;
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
    if (this.shade) this.corners(camera);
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

    this.shafts(camera);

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
    camera.getWorldPosition(c.uEye.value);
    c.uInv.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    c.uNear.value = camera.near;
    c.uFar.value = camera.far;
    this.blit(this.composite, this.ldr);
    this.smooth.uniforms.tSrc.value = this.ldr.texture;
    this.blit(this.smooth, null);
  }
}
