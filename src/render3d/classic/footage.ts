/**
 * The match as an old broadcast: one pass over the finished picture, there only while a classic look is on (off = no pass, so
 * today's picture is untouched to the bit). Three periods, each with the faults of its own machine: a film taken off a
 * black-and-white screen, an early colour camera, an analogue tape. The ice keeps its brightness in all three; the picture
 * itself never shakes (the film's gate weave is under a tenth of a percent of its width).
 */
import * as THREE from 'three'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { CLASSIC_ERAS, type ClassicEra } from '../../domain/classicEra'

/** Ice as the match shows it (display value): every tone curve below leaves this point where it is. */
export const ICE_TONE = 0.82

/* `L` = one line of a 480-line picture, the size every fault is measured in. The picture comes in display values, as a set's
 * signal did. k = strength, 0 to 1. */
const HEAD = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime; uniform float k;
varying vec2 vUv;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
const vec3 LUM = vec3(0.299, 0.587, 0.114);
vec3 pic(vec2 uv) { return texture2D(tDiffuse, uv).rgb; }
// mid tones deeper, black and the ice where they were
float tone(float x, float much) { return x + much * x * (1.0 - x) * (x - ${ICE_TONE.toFixed(2)}); }
float lines(vec2 uv, float much) { return 1.0 + much * k * cos(uv.y * 480.0 * 6.28318) * smoothstep(700.0, 1000.0, uRes.y); }
float corner(vec2 uv, float much) { vec2 d = (uv - 0.5) * 2.0; float r = dot(d, d) * 0.5; return 1.0 - much * k * r * r; }
`
const BODY: Record<ClassicEra, string> = {
  // 1950s-60s: a kinescope. A television picture filmed off its screen, then projected: soft, silvery, ringing at its edges.
  film: /* glsl */ `
void main() {
  vec2 L = vec2(uRes.y / uRes.x, 1.0) / 480.0;
  float frame = floor(uTime * 24.0);
  vec2 weave = vec2(sin(uTime * 1.7) + 0.6 * sin(uTime * 4.1 + 1.0) + 0.5 * (hash(vec2(frame, 3.0)) - 0.5), sin(uTime * 1.3 + 2.0) + 0.5 * (hash(vec2(frame, 7.0)) - 0.5));
  vec2 uv = vUv + weave * 0.00035 * k;
  vec2 r = L * 1.05 * k;
  vec3 c = pic(uv) * 0.25;
  c += (pic(uv + vec2(r.x, 0.0)) + pic(uv - vec2(r.x, 0.0)) + pic(uv + vec2(0.0, r.y)) + pic(uv - vec2(0.0, r.y))) * 0.125;
  c += (pic(uv + r) + pic(uv - r) + pic(uv + vec2(r.x, -r.y)) + pic(uv + vec2(-r.x, r.y))) * 0.0625;
  vec3 far = (pic(uv + vec2(L.x * 4.0, 0.0)) + pic(uv - vec2(L.x * 4.0, 0.0)) + pic(uv + vec2(0.0, L.y * 4.0)) + pic(uv - vec2(0.0, L.y * 4.0))) * 0.25;
  // (the camera tube saw blue and green better than red)
  const vec3 SEES = vec3(0.2, 0.58, 0.22);
  float y = dot(c, SEES), wide = dot(far, SEES);
  y += clamp(y - wide, -0.25, 0.25) * 0.38;
  y = tone(clamp(y, 0.0, 1.0), 1.15);
  // the film lifts its blacks a little and its white rolls off
  y = 0.028 + y * 0.966;
  // grain: clumps of silver, most in the greys
  vec2 g = uv / L * vec2(1.0, 1.0);
  float grain = (soft(g * 0.9 + hash(vec2(frame, 1.0)) * 517.0) + 0.6 * soft(g * 1.9 + hash(vec2(frame, 2.0)) * 311.0)) / 1.6 - 0.5;
  y += grain * 0.17 * (0.35 + 1.6 * y * (1.0 - y));
  y *= lines(uv, 0.03) * corner(uv, 0.2) * (1.0 + 0.008 * (hash(vec2(frame, 5.0)) - 0.5));
  // now and then a hair of dust sits on one frame
  if (hash(vec2(frame, 11.0)) > 0.93) {
    vec2 at = vec2(hash(vec2(frame, 12.0)), hash(vec2(frame, 13.0))), d = (uv - at) / L;
    d = mat2(0.8, -0.6, 0.6, 0.8) * d; d.y += 0.12 * d.x * d.x / 3.0;
    y = mix(y, hash(vec2(frame, 14.0)) > 0.5 ? 0.08 : 0.95, 0.6 * smoothstep(1.4, 0.5, length(d * vec2(0.16, 1.0))));
  }
  gl_FragColor = vec4(mix(pic(vUv), vec3(y) * vec3(1.006, 1.0, 0.975), min(1.0, k * 2.5)), 1.0);
}`,
  // 1970s: an early colour camera. The colour is painted wide of the drawing, warm and strong; bright things glow.
  earlyColour: /* glsl */ `
void main() {
  vec2 L = vec2(uRes.y / uRes.x, 1.0) / 480.0, uv = vUv;
  float frame = floor(uTime * 30.0);
  vec3 c = pic(uv) * 0.4 + (pic(uv + vec2(L.x * 1.25 * k, 0.0)) + pic(uv - vec2(L.x * 1.25 * k, 0.0))) * 0.2 + (pic(uv + vec2(0.0, L.y * 1.0 * k)) + pic(uv - vec2(0.0, L.y * 1.0 * k))) * 0.1;
  float y = dot(c, LUM);
  // the colour: a band a third as wide as the drawing's, and a hair late
  vec3 far = vec3(0.0);
  for (int i = 0; i < 5; i++) far += pic(uv + vec2((float(i) - 2.4) * L.x * 2.0 * k, (i == 1 || i == 3 ? 1.0 : 0.0) * L.y * k)) * 0.2;
  float fy = dot(far, LUM);
  vec3 tint = far - fy;
  // the tubes glow round what is brighter than its neighbours
  vec3 ring = (pic(uv + L * vec2(7.0, 4.0)) + pic(uv + L * vec2(-7.0, 4.0)) + pic(uv + L * vec2(7.0, -4.0)) + pic(uv + L * vec2(-7.0, -4.0))) * 0.25;
  float glow = max(0.0, dot(ring, LUM) - y) * smoothstep(0.55, 0.95, dot(ring, LUM));
  y += glow * 0.3 * k;
  y = mix(y, tone(y, 0.35), k);
  y = mix(y, 0.05 + y * 0.945, k);
  // reds go to orange, greens to olive, shadows hold a green-brown
  tint = mix(tint, vec3(tint.r * 1.3 + tint.g * 0.1, tint.g * 1.08 + tint.r * 0.08, tint.b * 0.94), k);
  tint += k * mix(vec3(0.034, 0.018, -0.046), vec3(0.02, 0.01, -0.044), smoothstep(0.2, 0.8, y));
  vec2 g = floor(uv / L * vec2(1.4, 1.0));
  float n = hash(g + frame * 17.13) - 0.5;
  vec3 cn = vec3(soft(uv / L * vec2(0.22, 0.5) + frame * 7.7), soft(uv / L * vec2(0.22, 0.5) + frame * 9.1 + 40.0), soft(uv / L * vec2(0.22, 0.5) + frame * 5.3 + 90.0)) - 0.5;
  y += n * 0.05 * k * (1.15 - y);
  vec3 o = y + tint + (cn - dot(cn, LUM)) * 0.055 * k;
  gl_FragColor = vec4(o * lines(uv, 0.026) * corner(uv, 0.1), 1.0);
}`,
  // 1980s-90s: analogue tape. A sharp-looking drawing with a bright rim beside every edge, thin colour that runs, streaky noise.
  videotape: /* glsl */ `
void main() {
  vec2 L = vec2(uRes.y / uRes.x, 1.0) / 480.0, uv = vUv;
  float frame = floor(uTime * 30.0), row = floor(uv.y * 480.0);
  // each line starts a hair early or late
  uv.x += (hash(vec2(row, frame)) - 0.5) * L.x * 0.4 * k;
  float a = dot(pic(uv), LUM), l1 = dot(pic(uv - vec2(L.x * 1.35 * k, 0.0)), LUM), r1 = dot(pic(uv + vec2(L.x * 1.35 * k, 0.0)), LUM), l2 = dot(pic(uv - vec2(L.x * 2.6, 0.0)), LUM), r2 = dot(pic(uv + vec2(L.x * 2.6, 0.0)), LUM);
  float y = a * 0.36 + (l1 + r1) * 0.32;
  // the recorder's edge boost: a rim, stronger on the trailing side
  y += clamp((y - l2) * 0.34 + (y - r2) * 0.14, -0.12, 0.09) * k;
  vec3 far = vec3(0.0);
  for (int i = 0; i < 6; i++) far += pic(uv + vec2((float(i) - 3.3) * L.x * 3.2 * k, (i == 2 || i == 4 ? -0.8 : 0.4) * L.y * k)) / 6.0;
  vec3 tint = far - dot(far, LUM);
  tint = mix(tint, tint * vec3(1.1, 0.98, 1.14) + vec3(0.002, -0.003, 0.004), k);
  y = mix(y, tone(y, 0.6), k);
  y = mix(y, 0.035 + y * 0.96, k);
  float streak = soft(vec2(uv.x / L.x * 0.16 + hash(vec2(row, frame * 1.3)) * 97.0, row * 3.1 + frame));
  float hue = soft(vec2(uv.x / L.x * 0.05 + hash(vec2(floor(row * 0.5), frame)) * 61.0, floor(row * 0.5) * 5.0 + frame)) - 0.5;
  y += ((hash(floor(uv / L) + frame * 3.7) - 0.5) * 0.036 + (streak - 0.5) * 0.05) * k * (1.2 - y);
  vec3 o = y + tint + vec3(0.5, -0.2, -0.6) * hue * 0.07 * k;
  // a flake off the tape, one line high, every few seconds
  float drop = hash(vec2(floor(uTime * 15.0), 21.0));
  if (drop > 0.975 && row == floor(hash(vec2(floor(uTime * 15.0), 22.0)) * 480.0)) {
    float x0 = hash(vec2(floor(uTime * 15.0), 23.0)), x = uv.x - x0;
    o = mix(o, vec3(0.9), 0.5 * k * step(0.0, x) * smoothstep(0.07, 0.0, x));
  }
  gl_FragColor = vec4(o * lines(uv, 0.032), 1.0);
}`,
}

export interface ClassicLook { era: ClassicEra; /** how strong the picture's faults are, 0 to 1 */ strength: number; /** the men and the building of those years too */ gear: boolean }

export class FootagePass extends ShaderPass {
  constructor(readonly era: ClassicEra, strength: number, w: number, h: number) {
    super({
      name: `Classic ${era}`,
      uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(w, h) }, uTime: { value: 0 }, k: { value: strength } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: HEAD + BODY[era],
    })
    if (!CLASSIC_ERAS.includes(era)) throw new Error(`no such era: ${String(era)}`)
  }
  set strength(k: number) { this.uniforms['k']!.value = Math.min(1, Math.max(0, k)) }
  /** Seconds; wrapped, or a long night's numbers grow too big for the noise. */
  set time(t: number) { this.uniforms['uTime']!.value = t % 512 }
  override setSize(w: number, h: number): void { (this.uniforms['uRes']!.value as THREE.Vector2).set(w, h) }
}
