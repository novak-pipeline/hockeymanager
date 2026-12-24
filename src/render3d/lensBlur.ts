/**
 * Depth of field on the closer cameras (Max, 2026-12-22: "closer cameras could have lower aperature"). A real lens's own
 * sum: how far out of focus a point is depends on the opening and on how near the subject is, so the wide broadcast frame
 * stays sharp to the glass and a man filling the picture leaves the stands soft. Everything between the nearest and the
 * farthest thing that matters (the subject, and the puck in play) is in focus. Runs on the raw picture, in linear light.
 */
import * as THREE from 'three'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

export const LENS = {
  /** Room either side of what is in focus that stays sharp (ft): a man's reach and his stick. */
  roomFt: 3.5,
  /** The widest blur (radius, share of the picture's height). */
  maxRadius: 0.014,
  /** How fast focus is pulled from one subject to the next (halflife, s). */
  pullS: 0.16,
} as const

/** Blur radius (share of the picture's height) at depth `d` with focus held from `near` to `far` (ft along the lens). */
export function blurRadius(d: number, near: number, far: number, aperture: number, fovDeg: number): number {
  const f = d < near ? near : d > far ? far : d
  const focal = 0.5 / Math.tan((fovDeg * Math.PI) / 360)
  return Math.min(LENS.maxRadius, 0.5 * aperture * focal * Math.abs(1 / f - 1 / Math.max(0.1, d)))
}

const FRAG = `
uniform sampler2D tDiffuse;
uniform highp sampler2D tDepth;
uniform vec2 uClip;
uniform vec4 uFocus; // near, far, opening x focal / 2, widest
varying vec2 vUv;
float depthAt(vec2 uv) {
  float z = textureLod(tDepth, uv, 0.0).x * 2.0 - 1.0;
  return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
}
float radiusAt(float d) {
  return min(uFocus.w, uFocus.z * abs(1.0 / clamp(d, uFocus.x, uFocus.y) - 1.0 / d));
}
void main() {
  vec2 res = vec2(textureSize(tDiffuse, 0));
  vec4 c = textureLod(tDiffuse, vUv, 0.0);
  float d0 = depthAt(vUv);
  float r0 = radiusAt(d0);
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = min(c.rgb, vec3(4.0));
  float all = 1.0;
  float px = 1.0 / res.y;
  for (int i = 0; i < 40; i++) {
    float r = uFocus.w * sqrt((float(i) + 0.5) / 40.0);
    float a = float(i) * 2.3999632 + turn;
    vec2 at = vUv + vec2(cos(a) * res.y / res.x, sin(a)) * r;
    float d = depthAt(at);
    float rad = radiusAt(d);
    // what lies behind him cannot spread over a sharp man; what is in front of him can
    if (d > d0) rad = min(rad, r0);
    float w = smoothstep(r - px, r + px, rad);
    sum += min(textureLod(tDiffuse, at, 0.0).rgb, vec3(4.0)) * w;
    all += w;
  }
  gl_FragColor = vec4(r0 < 0.5 * px && all < 1.01 ? c.rgb : sum / all, c.a);
}`

export class LensBlurPass extends Pass {
  private readonly quad = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG,
    uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uClip: { value: new THREE.Vector2() }, uFocus: { value: new THREE.Vector4() } },
    depthTest: false,
    depthWrite: false,
  }))
  /** The opening now (ft): the look's own, or a shot's that asks for more. */
  opening = 0
  /** Focus now, as 1 / distance (what a focus ring turns evenly through): nearest and farthest. */
  private held: [number, number] | null = null

  /** Where the scene's depth is, when a pass has run between the scene and this one. */
  depthOf: (() => THREE.DepthTexture | null) | null = null

  constructor(private readonly camera: THREE.PerspectiveCamera, readonly aperture: number) {
    super()
    this.opening = aperture
  }

  /** What must be sharp this frame (ft along the lens). `cut` = a new shot: it opens in focus. */
  focus(near: number, far: number, dt: number, cut: boolean): void {
    const to: [number, number] = [1 / Math.max(2, near - LENS.roomFt), 1 / Math.max(4, far + LENS.roomFt)]
    const k = cut || !this.held ? 1 : 1 - Math.pow(0.5, dt / LENS.pullS)
    const h = this.held ?? to
    this.held = [h[0] + (to[0] - h[0]) * k, h[1] + (to[1] - h[1]) * k]
  }

  /** Off for a while: the next shot opens in focus. */
  forget(): void {
    this.held = null
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const u = (this.quad.material as THREE.ShaderMaterial).uniforms
    const [n, f] = this.held ?? [1 / 20, 1 / 400]
    u.tDiffuse!.value = readBuffer.texture
    u.tDepth!.value = this.depthOf?.() ?? readBuffer.depthTexture
    u.uClip!.value.set(this.camera.near, this.camera.far)
    u.uFocus!.value.set(1 / n, 1 / f, (0.25 * this.opening) / Math.tan((this.camera.fov * Math.PI) / 360), LENS.maxRadius)
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
  }

  override dispose(): void {
    ;(this.quad.material as THREE.Material).dispose()
    this.quad.dispose()
  }
}
