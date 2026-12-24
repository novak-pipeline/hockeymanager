/**
 * Contact shading: the soft dark where things meet and light cannot reach (an arm against the ribs, under the hem of a
 * sweater, a skate on the ice, the foot of the boards). Without it every man looks pasted on the sheet. Worked out from
 * the depth the scene was just drawn with, at half size, then laid over the picture in linear light with an edge-aware
 * blur, before the lens and the grade.
 */
import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

export interface ContactSpec {
  /** How far away something still shades (ft). */
  reachFt: number
  /** How dark it gets (0 = off, 1 = as counted). */
  strength: number
}

export const CONTACT = {
  /** Beyond this many feet it fades out: a man far off is a few pixels, and the stands are dark already. */
  farFt: [170, 260],
  /** The most of the picture's height the reach may cover: a close-up must not search half the screen. */
  maxReach: 0.11,
} as const

const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const DEPTH = `
uniform highp sampler2D tDepth;
uniform vec4 uView; // near, far, tan(half width), tan(half height)
varying vec2 vUv;
float depthAt(vec2 uv) {
  float z = textureLod(tDepth, uv, 0.0).x * 2.0 - 1.0;
  return 2.0 * uView.x * uView.y / (uView.y + uView.x - z * (uView.y - uView.x));
}`
const COUNT = `${DEPTH}
uniform vec4 uReach; // ft, strength, most of the height, height of this picture in px
uniform vec2 uFar;
vec3 at(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uView.zw * d, -d); }
void main() {
  float d = depthAt(vUv);
  gl_FragColor = vec4(1.0, d, 0.0, 1.0);
  if (d > uFar.y) return;
  vec2 px = vec2(uReach.w * uView.z / uView.w, uReach.w);
  vec2 e = 1.0 / px;
  vec3 p = at(vUv, d);
  // the flatter neighbour on each side gives the surface: no dark rim along a man's outline
  float dl = depthAt(vUv - vec2(e.x, 0.0)), dr = depthAt(vUv + vec2(e.x, 0.0));
  float db = depthAt(vUv - vec2(0.0, e.y)), dt = depthAt(vUv + vec2(0.0, e.y));
  vec3 ex = abs(dl - d) < abs(dr - d) ? p - at(vUv - vec2(e.x, 0.0), dl) : at(vUv + vec2(e.x, 0.0), dr) - p;
  vec3 ey = abs(db - d) < abs(dt - d) ? p - at(vUv - vec2(0.0, e.y), db) : at(vUv + vec2(0.0, e.y), dt) - p;
  vec3 n = normalize(cross(ex, ey));
  float span = min(uReach.z, uReach.x / (2.0 * uView.w * d));
  if (span * uReach.w < 1.0) return;
  float reach = span * 2.0 * uView.w * d;
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float shut = 0.0;
  for (int i = 0; i < 16; i++) {
    float r = span * (float(i) + 0.5) / 16.0;
    float a = float(i) * 2.3999632 + turn;
    vec2 uv = vUv + vec2(cos(a) * uView.w / uView.z, sin(a)) * r;
    vec3 v = at(uv, depthAt(uv)) - p;
    float l2 = dot(v, v);
    shut += max(0.0, dot(v, n) - 0.012 * d * 0.12 - 0.02) / sqrt(l2 + 1e-4) * max(0.0, 1.0 - l2 / (reach * reach));
  }
  float open = clamp(1.0 - uReach.y * 2.2 * shut / 16.0, 0.0, 1.0);
  gl_FragColor = vec4(mix(open, 1.0, smoothstep(uFar.x, uFar.y, d)), d, 0.0, 1.0);
}`
const LAY = `${DEPTH}
uniform sampler2D tDiffuse;
uniform sampler2D tShade;
void main() {
  vec4 c = textureLod(tDiffuse, vUv, 0.0);
  float d = depthAt(vUv);
  vec2 e = 1.0 / vec2(textureSize(tShade, 0));
  float sum = 0.0, all = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 s = textureLod(tShade, vUv + vec2(float(x), float(y)) * e, 0.0).xy;
    float w = max(1e-4, 1.0 - abs(s.y - d) / (0.12 + 0.012 * d));
    sum += s.x * w;
    all += w;
  }
  float k = sum / all;
  // (light keeps bouncing in a coloured crease: it goes deeper in colour before it goes black)
  vec3 lum = clamp(c.rgb, 0.0, 1.0);
  vec3 bounce = k * (1.0 + 0.35 * lum * (1.0 - k));
  gl_FragColor = vec4(c.rgb * bounce, c.a);
}`

export class ContactShadePass extends Pass {
  private readonly shade = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  private readonly count = new FullScreenQuad(this.mat(COUNT, { uReach: { value: new THREE.Vector4() }, uFar: { value: new THREE.Vector2(...CONTACT.farFt) } }))
  private readonly lay = new FullScreenQuad(this.mat(LAY, { tDiffuse: { value: null }, tShade: { value: this.shade.texture } }))
  /** The depth it was worked out from: a pass after this one is handed the other buffer, whose depth is old. */
  depth: THREE.DepthTexture | null = null

  constructor(private readonly camera: THREE.PerspectiveCamera, readonly spec: ContactSpec) {
    super()
  }

  private mat(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, uniforms: { tDepth: { value: null }, uView: { value: new THREE.Vector4() }, ...uniforms } })
  }

  override setSize(w: number, h: number): void {
    this.shade.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)))
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.depth = readBuffer.depthTexture
    const c = this.camera, th = Math.tan((c.fov * Math.PI) / 360) / c.zoom
    for (const q of [this.count, this.lay]) {
      const u = (q.material as THREE.ShaderMaterial).uniforms
      u.tDepth!.value = this.depth
      u.uView!.value.set(c.near, c.far, th * c.aspect, th)
    }
    ;(this.count.material as THREE.ShaderMaterial).uniforms.uReach!.value.set(this.spec.reachFt, this.spec.strength, CONTACT.maxReach, this.shade.height)
    renderer.setRenderTarget(this.shade)
    this.count.render(renderer)
    ;(this.lay.material as THREE.ShaderMaterial).uniforms.tDiffuse!.value = readBuffer.texture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.lay.render(renderer)
  }

  override dispose(): void {
    this.shade.dispose()
    for (const q of [this.count, this.lay]) {
      ;(q.material as THREE.Material).dispose()
      q.dispose()
    }
  }
}
