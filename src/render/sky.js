// A painted sky dome: graded bands, a sun that bleeds into the horizon,
// brushy cloud streaks, stars and a haloed moon. Drawn first, behind all.

import * as THREE from 'three';
import { U } from './look.js';

export const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.-2.*f);
  float a = mix(mix(hash13(i), hash13(i+vec3(1,0,0)), u.x), mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), u.x), mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z); }
float fbm2(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
float fbm3(vec3 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*vnoise3(p); p = p*2.01 + 11.7; a *= .5; } return s; }
`;

/** Rings where drops strike standing water: the slope of them. */
export const DROPS_GLSL = /* glsl */ `
vec2 dropRings(vec2 p, float t, float hard){
  vec2 s = vec2(0.);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 3.1 : 4.7) + float(k) * 7.3, i = floor(q);
    float h = hash12(i + float(k) * 31.), a = t * (1.1 + h * .5) + h * 9., n = floor(a); a -= n;
    if (hash12(i + n * 1.31) > hard) continue;
    vec2 d = q - i - .5 - (vec2(hash12(i + n * 1.7), hash12(i.yx + n * 3.1 + 9.)) - .5) * .36;
    float r = length(d), o = r - a * .32;
    s += d / max(r, .01) * sin(o * 60.) * smoothstep(.09, .0, abs(o)) * (1. - a);
  }
  return s;
}
`;

/**
 * The world below the sky, as polished gold sees it: sunlit ground underfoot
 * and an uneven skyline of roofs and trees. Only for the reflection map; a
 * mirror that sees nothing but sky looks like flat paint.
 */
export function makeSurround() {
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uKeyDir, uSkyHorizon, uSkyTop, uSunColor;
      uniform float uNight, uFire;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float a = atan(d.z, d.x);
        float step_ = floor(a * 7.);
        float top = .035 + .15 * hash12(vec2(step_, 3.)) * step(.35, hash12(vec2(step_, 8.))) + .05 * vnoise(vec2(a * 5., 1.));
        if (d.y > top) discard;
        vec3 sky = mix(uSkyHorizon, uSkyTop, .5);
        vec3 toward = normalize(vec3(-d.x, .001, -d.z));
        float face = max(dot(toward, uKeyDir), 0.);
        vec3 wall = mix(vec3(.50, .36, .25), vec3(.62, .55, .45), hash12(vec2(step_, 5.)));
        vec3 col = wall * (uSunColor * face * .55 + sky * .32);
        vec3 ground = vec3(.34, .28, .21) * (uSunColor * uKeyDir.y * .75 + sky * .55);
        // Shadows of the houses lie across the ground, and it darkens underfoot.
        ground *= mix(.35, 1., smoothstep(.35, .6, vnoise(d.xz / max(-d.y, .05) * 1.3))) * mix(1., .45, smoothstep(-.6, -1., d.y));
        col = mix(ground, col, smoothstep(-.03, .0, d.y));
        col += vec3(1.2, .35, .08) * uFire * .25;
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(50, 96, 48), mat);
}

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir, uMoonDir, uSkyTop, uSkyHorizon, uSkyGlow, uSunColor;
      uniform float uNight, uStars, uTime, uFire, uBow;
      uniform sampler2D uCloudSky, uCloudSheet;
      uniform vec4 uCloudWind, uRain;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        float up = clamp(h, 0., 1.);
        // Painted gradient: horizon wash fading into the zenith in soft bands.
        float band = pow(up, .45);
        band += (fbm2(vec2(atan(d.z, d.x) * 3., h * 14.)) - .5) * .06;
        vec3 col = mix(uSkyHorizon, uSkyTop, clamp(band, 0., 1.));
        // Below the horizon the sea haze holds the horizon colour.
        col = mix(col, uSkyHorizon * .7, smoothstep(0., -.15, h));

        // Sun glow bleeding into the horizon.
        float sd = max(dot(d, uSunDir), 0.);
        float horizonBand = exp(-abs(h - uSunDir.y * .5) * 6.);
        col += uSkyGlow * (pow(sd, 6.) * .9 + pow(sd, 2.) * .25 * horizonBand);
        // The disc, dimmer at its limb, and the blaze of it on the air: narrow
        // and white when high, a broad red glow when low.
        float day = 1. - uNight, high = smoothstep(.0, .5, uSunDir.y);
        float disc_ = smoothstep(.99930, .99950, sd);
        col += uSunColor * disc_ * mix(9., 26., high) * (.6 + .4 * smoothstep(.9993, .9999, sd)) * day * smoothstep(-.02, .01, h);
        col += mix(uSunColor, vec3(1.5), .35 * high) * (pow(sd, 1600.) * 1.3 + pow(sd, 220.) * .22 + pow(sd, 40.) * .05) * day;

        // High ice, drawn out by the wind.
        vec2 cp = d.xz / (h + .18) * 1.4;
        cp.x += uTime * .004;
        float c = fbm2(cp * vec2(1., 3.2) + vec2(3.1, 0.));
        c = smoothstep(.50, .95, c) * smoothstep(.05, .35, h) * smoothstep(.95, .4, h) * .55;
        // Lit from the sun's side; the thin rims of those before it burn silver.
        vec3 cloudLit = mix(uSkyHorizon * 1.15, uSkyGlow * 1.3, pow(sd, 3.)) + uSunColor * pow(sd, 60.) * .9 * (1. - uNight);
        vec3 cloudDark = mix(uSkyTop, uSkyHorizon, .35) * .85;
        float edge = fbm2(cp * 2.3 + 5.);
        vec3 cloud = mix(cloudDark, cloudLit, clamp(edge * 1.4 - .2 + pow(sd, 4.), 0., 1.));
        col = mix(col, cloud, c * .85);

        // Stars, twinkling, thinned near the horizon.
        vec3 sp = d * 220.;
        vec3 cell = floor(sp);
        float star = hash13(cell);
        float tw = .6 + .4 * sin(uTime * 2. + star * 60.);
        float sz = smoothstep(.85, .0, length(fract(sp) - .5) * 2.4);
        col += vec3(.9, .9, 1.) * step(.992, star) * sz * tw * uStars * smoothstep(.05, .35, h) * (1. - c);

        // The moon with a broad halo.
        float md = max(dot(d, uMoonDir), 0.);
        float disc = smoothstep(.99935, .9996, md);
        float mare = fbm2((d.xy - uMoonDir.xy) * 900.) * .35;
        col += vec3(1.25, 1.2, 1.05) * disc * (1. - mare) * 2.2 * uNight;
        col += vec3(.35, .38, .55) * pow(md, 90.) * .7 * uNight;
        col += vec3(.18, .2, .3) * pow(md, 12.) * .3 * uNight;

        // The heaped clouds, over stars and moon (render/clouds.js).
        if (h > .0) {
          float rr = acos(clamp(h, 0., 1.)) / 1.5708;
          vec2 cq = length(d.xz) > 1e-5 ? normalize(d.xz) * rr : vec2(0.);
          vec4 k = texture2D(uCloudSky, cq * .5 + .5);
          // The picture is coarse: the small billows are put to its edges here.
          if (k.a < .995) {
            float far = 1. / (d.y + .035);
            vec2 at = (d.xz * far * 1250.) / 1250. + uCloudWind.xy * 4.;
            float lod = max(0., log2(far * .25));
            vec2 a1 = mat2(.80, .60, -.60, .80) * at, a2 = mat2(.43, -.90, .90, .43) * at;
            float fine = textureLod(uCloudSheet, a1 * .34, lod).b * .50 + textureLod(uCloudSheet, a2 * .83 + .37, lod + .6).b * .30 + textureLod(uCloudSheet, a1 * .9 + .11, lod + .6).a * .30 - .55;
            float rim = 4. * k.a * (1. - k.a), near = smoothstep(9., 1.5, far) * (1. - .85 * smoothstep(.2, .5, uRain.w)); // a grey lid is soft
            float a = clamp(k.a - fine * rim * 1.25 * near, 0., 1.);
            float grow = (1. - a) / max(.02, 1. - k.a);
            k.rg *= clamp(grow, 0., 1.8) * (1. + fine * .35 * near); k.a = a;
          }
          // When it closes over altogether there are no more heaps to see but one
          // low ceiling, lighter where it is thin, with rags of darker cloud under it.
          float shut = smoothstep(.55, 1., uRain.w);
          if (shut > 0.) {
            vec2 at = d.xz / (d.y + .10) + uCloudWind.xy * 22.;
            float lod = max(0., log2(1.6 / (d.y + .10)) * .6);
            float big = textureLod(uCloudSheet, at * .035, lod).r * .62 + textureLod(uCloudSheet, at.yx * .083 + .3, lod).g * .38;
            float rag = textureLod(uCloudSheet, at * vec2(.13, .19) + uCloudWind.xy * 30., lod + 1.5).r * .7 + textureLod(uCloudSheet, at * .41 + .6, lod + 2.).b * .3;
            float lum = mix(.74, 1.12, smoothstep(.25, .75, big)) * (1. - .24 * smoothstep(.48, .78, rag) * smoothstep(.02, .2, h));
            vec3 lid = mix(uSkyHorizon, uSkyTop, .25 + .5 * smoothstep(.0, .7, h)) * mix(1., lum, smoothstep(.0, .16, h));
            // Where the sun stands behind it, it is a little paler.
            lid *= 1. + .35 * pow(sd, 6.) * (1. - uNight);
            col = mix(col, lid, shut); k = mix(k, vec4(0., 0., 0., 1.), shut);
          }
          float kd = mix(sd, md, uNight);
          // Light comes on through a cloud: most when the sun stands behind it.
          float ph = .72 + .30 * kd * kd + .9 * pow(kd, 9.) + 1.8 * pow(kd, 60.) * (1. - uNight);
          vec3 key = mix(uSunColor * mix(vec3(1.), vec3(1.06, 1.02, .98), 1. - uNight), vec3(.20, .23, .34), uNight);
          vec3 amb = mix(uSkyHorizon, uSkyTop, .42) * mix(.80, .9, uNight) + .05 * (1. - uNight);
          col = col * k.a + key * k.r * ph * .74 + amb * k.g * .74;
        }

        // The bow: forty-two degrees round the point opposite the sun, and a
        // fainter one outside it with its colours turned about.
        if (uBow > .01) {
          float a = degrees(acos(clamp(dot(d, -uSunDir), -1., 1.)));
          vec3 one = exp(-pow((a - vec3(42.4, 41.5, 40.5)) / vec3(.62, .60, .62), vec3(2.))), two = exp(-pow((a - vec3(50.4, 51.8, 53.2)) / vec3(1.0), vec3(2.)));
          col += (one * .34 + two * .07 + .035 * smoothstep(42.5, 38., a)) * uBow * smoothstep(-.02, .06, h) * (1. - .35 * h) * vec3(1., .92, 1.05);
        }

        // A burning city reddens the low sky.
        col += vec3(1.2, .35, .08) * uFire * exp(-max(h, 0.) * 7.) * .9;
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.scale.setScalar(9000);
  mesh.onBeforeRender = (r, s, cam) => mesh.position.copy(cam.position);
  return mesh;
}
