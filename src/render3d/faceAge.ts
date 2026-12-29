/**
 * A made-up man between two of his pictures. The pack has him at 36 and at 55, so at 42 he would come out as he looked at 36: here his
 * own later lines and grey are laid over the younger colouring by as much as his real age asks. Nothing is invented: both are him.
 */
import * as THREE from 'three'
import { SKIN_DOWN, type ManFace } from './manFace'

const lum = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722
/** The name of his next picture after this one, if this is his 36: `dhm-0423@36` in the app, `<folder>/dhm-0423.a36` in the harness. */
export const laterHead = (head: string): string | null => (/^(.*(?:@|\.a))36$/.exec(head)?.[1] ?? null) && head.replace(/36$/, '55')
/** How far he is on the way from the one to the other (0..1): lines and grey come sooner than half way. */
export const between = (age: number): number => Math.pow(Math.min(1, Math.max(0, (age - 35) / 20)), 0.75)
/** How much of his hair is grey at this age when no picture says it (0..1). */
export const greyAt = (age: number, own: number): number => Math.min(0.9, Math.max(0, (age - 36) / 24) * (0.7 + 0.8 * own))

/** His skin as FACE_FRAG draws it, for his bare hands. */
export function shownSkin(skin: readonly [number, number, number]): number {
  const ease = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  const l = lum(skin), yellow = 1 - ease(0.5, 0.75, skin[2] / Math.max(skin[1], 0.001)), red = ease(0.06, 0.3, l) * (1 - yellow), k = 1 + ease(0.1, 0.5, l) * (0.14 - 0.28 * yellow)
  const warm = [1.1, 0.975, 0.98].map((w, i) => skin[i]! * (1 + (w - 1) * red)), back = l / Math.max(lum(warm), 0.001)
  return new THREE.Color(...(warm.map((v) => Math.max(0, l + (v * back - l) * k) / (1 + SKIN_DOWN * l)) as [number, number, number])).getHex()
}
const mix = (a: readonly number[], b: readonly number[], k: number): [number, number, number] => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as [number, number, number]

/** His face `k` of the way from `a` to `b`, on `a`'s shape (the beard he has now is part of it). The caller lets it go with `drop`. */
export function agedFace(gl: THREE.WebGLRenderer, a: ManFace, b: ManFace, k: number): { face: ManFace; drop: () => void } {
  const size = (a.picture.image as { width?: number } | null)?.width ?? 512
  const to = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  const m = new THREE.ShaderMaterial({
    uniforms: { a: { value: a.picture }, b: { value: b.picture }, k: { value: k }, skin: { value: new THREE.Vector3(...a.skin) } }, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', // (lines round his eyes and on his brow are the later picture's. From the lip down he keeps the beard he has now, with grey in it: at 55 he may have shaved, and half of each is neither)
    fragmentShader: `uniform sampler2D a; uniform sampler2D b; uniform float k; uniform vec3 skin; varying vec2 v; const vec3 L = vec3(0.2126, 0.7152, 0.0722);
void main() { vec4 p = texture2D(a, v), q = texture2D(b, v); float low = smoothstep(0.38, 0.47, v.y), hair = low * (1.0 - smoothstep(0.3, 0.62, dot(p.rgb, L) / dot(skin, L))) * (1.0 - smoothstep(0.02, 0.04, p.r - p.b * 2.2));
  vec3 c = mix(p.rgb, q.rgb, k * (1.0 - low)); gl_FragColor = vec4(mix(c, vec3(0.2, 0.19, 0.175), hair * k * 0.45), p.a); }`,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), was = gl.getRenderTarget(), shadows = gl.shadowMap.autoUpdate
  quad.frustumCulled = false
  gl.shadowMap.autoUpdate = false
  gl.setRenderTarget(to); gl.render(quad, new THREE.Camera()); gl.setRenderTarget(was)
  gl.shadowMap.autoUpdate = shadows
  quad.geometry.dispose(); m.dispose()
  to.texture.anisotropy = 8
  const h = a.hair && b.hair ? { ...a.hair, colour: mix(a.hair.colour, b.hair.colour, k * 0.2), ...(b.hair.bald ? { bald: (a.hair.bald ?? 0) + (b.hair.bald - (a.hair.bald ?? 0)) * k } : {}) } : a.hair
  // (a man whose later picture is no lighter keeps his colour longer)
  const goes = a.hair && b.hair ? Math.min(1, Math.max(0.25, 0.3 + (lum(b.hair.colour) - lum(a.hair.colour)) * 8)) : 0.6
  return { face: { ...a, skin: mix(a.skin, b.skin, k), iris: mix(a.iris, b.iris, k), ...(h ? { hair: h } : {}), picture: to.texture, grey: goes * k }, drop: () => to.dispose() }
}
