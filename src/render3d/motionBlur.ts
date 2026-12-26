/**
 * Motion blur on the men, their sticks and the puck only (owner, 2026-12-15: "a tad too much motion blur but i think
 * some helps"). A film-style blur of the whole picture smeared the rink on every pan and hid the puck; here the ice,
 * boards and crowd stay sharp, and only what itself moves over the ice is streaked along its own path.
 *
 * Each frame the movers are drawn into a small velocity buffer (this frame's place against the last one's, both seen
 * from THIS camera, so a pan adds nothing), spread to the pixels around them, and the picture is averaged along it.
 * The men are skinned, so the last frame's bone matrices are kept per rig. Runs before bloom, in linear light.
 */
import * as THREE from 'three'
import { sleeveGlsl, type Sleeves } from './sleeves'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'

export const MOTION_BLUR = {
  /** How long the shutter stays open (s) at strength 1. A 24 fps film camera's is 1/48; this is a light touch. */
  shutterS: 1 / 120,
  /** The longest streak (share of the picture's height). */
  maxStreak: 0.045,
  /** Faster than this over the ice is not motion but a man handed another rig or a puck put on a dot (ft/s). */
  teleportFts: 230,
} as const

interface Item {
  src: THREE.Mesh
  clone: THREE.Mesh
  u: { uPrev: { value: THREE.Matrix4 }; uPrevBones: { value: THREE.DataTexture | null } }
  fresh: boolean
}

const VERT = `
#include <common>
#include <skinning_pars_vertex>
uniform mat4 uPrev;
uniform highp sampler2D uPrevBones;
uniform float uMaxMove;
varying vec4 vNow;
varying vec4 vWas;
#ifdef USE_SKINNING
mat4 prevBone(const in float i) {
  int size = textureSize(uPrevBones, 0).x;
  int j = int(i) * 4;
  int x = j % size;
  int y = j / size;
  return mat4(texelFetch(uPrevBones, ivec2(x, y), 0), texelFetch(uPrevBones, ivec2(x + 1, y), 0), texelFetch(uPrevBones, ivec2(x + 2, y), 0), texelFetch(uPrevBones, ivec2(x + 3, y), 0));
}
#endif
void main() {
  #ifdef USE_SKINNING
    // (attached skinning: a bone's matrix takes the bind pose straight to the world)
    vec3 hung = position, before = position;
    HANG
    vec4 p = bindMatrix * vec4(hung, 1.0);
    vec4 now = getBoneMatrix(skinIndex.x) * p * skinWeight.x + getBoneMatrix(skinIndex.y) * p * skinWeight.y + getBoneMatrix(skinIndex.z) * p * skinWeight.z + getBoneMatrix(skinIndex.w) * p * skinWeight.w;
    SWUNG_NOW
    p = bindMatrix * vec4(before, 1.0);
    vec4 was = prevBone(skinIndex.x) * p * skinWeight.x + prevBone(skinIndex.y) * p * skinWeight.y + prevBone(skinIndex.z) * p * skinWeight.z + prevBone(skinIndex.w) * p * skinWeight.w;
    SWUNG_WAS
  #else
    vec4 now = modelMatrix * vec4(position, 1.0);
    vec4 was = uPrev * vec4(position, 1.0);
  #endif
  if (distance(now.xyz, was.xyz) > uMaxMove) was = now;
  vNow = projectionMatrix * viewMatrix * vec4(now.xyz, 1.0);
  vWas = projectionMatrix * viewMatrix * vec4(was.xyz, 1.0);
  gl_Position = vNow;
}`

/** The new skater's sleeves hang by the pose (sleeves.ts): the streak is cut from the cloth as drawn. */
export function hungVert(h?: { sleeves: Sleeves; slot: number }): string {
  if (!h) return VERT.replace(/HANG|SWUNG_\w+/g, '')
  const at = h.slot.toFixed(1), to = (h.slot + 1).toFixed(1), main = `vec3 n = vec3(0.0, 1.0, 0.0), m; hangSleeve(getBoneMatrix(${at}), m, n); hangTrunk(getBoneMatrix(${to}), m, n); hung += m; hangSleeve(prevBone(${at}), m, n); hangTrunk(prevBone(${to}), m, n); before += m;`
  const swung = (v: string, bones: string): string => `if (uv2.x < 0.6665 || position.y < 1.9) { vec3 q = vec3(0.0, 1.0, 0.0); ${v}.xyz += mat3(modelMatrix) * swingCloth(${bones}, position, q); }`
  return VERT.replace('HANG', main).replace('SWUNG_NOW', swung('now', 'boneTexture')).replace('SWUNG_WAS', swung('was', 'uPrevBones')).replace('void main() {', `${sleeveGlsl(h.slot, h.sleeves).pars}\nattribute vec2 uv2;\nvoid main() {`)
}

const FRAG = `
uniform float uScale;
uniform vec2 uMaxUv;
varying vec4 vNow;
varying vec4 vWas;
void main() {
  vec2 v = vec2(0.0);
  if (vNow.w > 0.1 && vWas.w > 0.1) v = (vNow.xy / vNow.w - vWas.xy / vWas.w) * 0.5 * uScale;
  float k = length(v / uMaxUv);
  if (k > 1.0) v /= k;
  gl_FragColor = vec4(v, 1.0, 1.0);
}`

const QUAD = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** The longest velocity in each tile. */
const TILE = `
uniform sampler2D tVel;
uniform vec2 uPx;
varying vec2 vUv;
void main() {
  vec2 best = vec2(0.0);
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 v = texture2D(tVel, vUv + (vec2(float(x), float(y)) - 3.5) * uPx).xy;
    if (dot(v, v) > dot(best, best)) best = v;
  }
  gl_FragColor = vec4(best, 0.0, 1.0);
}`

/** ...and in the tiles around it, so a streak reaches past the man's outline. */
const NEAR = `
uniform sampler2D tVel;
uniform vec2 uPx;
varying vec2 vUv;
void main() {
  vec2 best = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 v = texture2D(tVel, vUv + vec2(float(x), float(y)) * uPx).xy;
    if (dot(v, v) > dot(best, best)) best = v;
  }
  gl_FragColor = vec4(best, 0.0, 1.0);
}`

const BLUR = `
uniform sampler2D tDiffuse;
uniform sampler2D tVel;
uniform sampler2D tNear;
uniform vec2 uRes;
varying vec2 vUv;
void main() {
  vec4 c = textureLod(tDiffuse, vUv, 0.0);
  vec2 v = textureLod(tNear, vUv, 0.0).xy;
  float len = length(v * uRes);
  if (len < 1.0) { gl_FragColor = c; return; }
  float me = textureLod(tVel, vUv, 0.0).z;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec3 men = vec3(0.0), still = vec3(0.0);
  float took = 0.0;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + 0.5 + j) / 12.0 - 0.5;
    vec2 at = vUv + v * t;
    vec3 m = textureLod(tVel, at, 0.0).xyz;
    vec3 col = textureLod(tDiffuse, at, 0.0).rgb;
    // a mover's colour reaches here only if his own streak is that long; the still background never smears
    float reach = m.z * step(abs(t) * len, 0.5 * length(m.xy * uRes) + 0.75);
    men += col * reach;
    took += reach;
    still += (1.0 - reach) * (m.z < 0.5 ? col : c.rgb);
  }
  float left = 12.0 - took;
  // Beside a man the background is what lies along the streak, not this pixel alone: the lens (lensBlur.ts) and the half-size
  // mask leave a rim of his own dark cloth just outside him, and kept as it was it stood there as a dashed outline.
  vec3 back = left > 0.5 ? mix(c.rgb, still / left, me > 0.5 ? 1.0 : smoothstep(0.0, 3.0, took)) : c.rgb;
  gl_FragColor = vec4((men + back * left) / 12.0, c.a);
}`

export class MotionBlurPass extends Pass {
  /** 1 = MOTION_BLUR.shutterS; 0 = none. */
  strength = 1
  private readonly items = new Map<THREE.Mesh, Item>()
  private readonly movers = new THREE.Scene()
  private readonly shared = { uScale: { value: 0 }, uMaxMove: { value: 1 }, uMaxUv: { value: new THREE.Vector2() } }
  private readonly vel: THREE.WebGLRenderTarget
  private readonly tile: THREE.WebGLRenderTarget
  private readonly near: THREE.WebGLRenderTarget
  private readonly qTile = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: TILE, uniforms: { tVel: { value: null }, uPx: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false }))
  private readonly qNear = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: NEAR, uniforms: { tVel: { value: null }, uPx: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false }))
  private readonly qBlur = new FullScreenQuad(
    new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: BLUR, uniforms: { tDiffuse: { value: null }, tVel: { value: null }, tNear: { value: null }, uRes: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false })
  )

  constructor(
    private readonly camera: THREE.Camera,
    /** The meshes that may streak, as drawn this frame (a rig's root stands for everything under it). */
    private readonly roots: () => THREE.Object3D[]
  ) {
    super()
    const o = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }
    this.vel = new THREE.WebGLRenderTarget(1, 1, o)
    this.tile = new THREE.WebGLRenderTarget(1, 1, { ...o, depthBuffer: false })
    this.near = new THREE.WebGLRenderTarget(1, 1, { ...o, depthBuffer: false })
    this.movers.matrixWorldAutoUpdate = false
  }

  override setSize(w: number, h: number): void {
    const vw = Math.max(1, Math.round(w / 2))
    const vh = Math.max(1, Math.round(h / 2))
    this.vel.setSize(vw, vh)
    this.tile.setSize(Math.max(1, Math.ceil(vw / 8)), Math.max(1, Math.ceil(vh / 8)))
    this.near.setSize(this.tile.width, this.tile.height)
    ;(this.qTile.material as THREE.ShaderMaterial).uniforms.uPx!.value.set(1 / vw, 1 / vh)
    ;(this.qNear.material as THREE.ShaderMaterial).uniforms.uPx!.value.set(1 / this.tile.width, 1 / this.tile.height)
    ;(this.qBlur.material as THREE.ShaderMaterial).uniforms.uRes!.value.set(w, h)
    this.shared.uMaxUv.value.set((MOTION_BLUR.maxStreak * h) / w, MOTION_BLUR.maxStreak)
  }

  /** Off for a while: the last poses kept are old, so the next picture starts clean. */
  forget(): void {
    for (const it of this.items.values()) it.fresh = true
  }

  private item(src: THREE.Mesh): Item {
    let it = this.items.get(src)
    if (it) return it
    const u: Item['u'] = { uPrev: { value: new THREE.Matrix4() }, uPrevBones: { value: null } }
    const hung = src.userData.hung as { sleeves: Sleeves; slot: number } | undefined
    const mat = new THREE.ShaderMaterial({ vertexShader: hungVert(hung), fragmentShader: FRAG, uniforms: { ...u, ...this.shared, ...(hung ? { tSleeves: { value: hung.sleeves.tex } } : {}) } })
    let clone: THREE.Mesh
    if (src instanceof THREE.SkinnedMesh) {
      const s = new THREE.SkinnedMesh(src.geometry, mat)
      s.bind(src.skeleton, src.bindMatrix)
      // (never culled, so its size is never needed: three works it out bone by bone, slow, and it throws on a mesh whose
      // weights name a bone the skeleton does not hold)
      s.boundingSphere = new THREE.Sphere()
      // (the new skater's lighter versions: his streak is cut from the one he is drawn with)
      s.onBeforeRender = src.onBeforeRender
      s.onAfterRender = src.onAfterRender
      clone = s
    } else clone = new THREE.Mesh(src.geometry, mat)
    clone.frustumCulled = false
    clone.matrixAutoUpdate = false
    clone.matrixWorldAutoUpdate = false
    this.movers.add(clone)
    it = { src, clone, u, fresh: true }
    this.items.set(src, it)
    return it
  }

  /** The men as this pass draws them, for a first draw ahead of the game, and where it draws them. */
  firstDraw(): { men: THREE.Scene; into: THREE.WebGLRenderTarget } {
    this.follow()
    this.forget()
    return { men: this.movers, into: this.vel }
  }

  private follow(): void {
    for (const it of this.items.values()) it.clone.visible = false
    for (const r of this.roots()) {
      if (!r.visible) continue
      r.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.name === 'art-outline') return
        const it = this.item(o)
        it.clone.matrixWorld.copy(o.matrixWorld)
        if (o instanceof THREE.SkinnedMesh) {
          const bt = o.skeleton.boneTexture
          if (!bt) return
          if (!it.u.uPrevBones.value || it.u.uPrevBones.value.image.width !== bt.image.width) {
            it.u.uPrevBones.value = new THREE.DataTexture(new Float32Array(bt.image.width * bt.image.height * 4), bt.image.width, bt.image.height, THREE.RGBAFormat, THREE.FloatType)
            it.fresh = true
          }
        }
        // (a man just shown has no last frame: nothing to streak from)
        if (it.fresh) this.keep(it)
        it.clone.visible = true
      })
    }
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number): void {
    this.follow()
    this.shared.uScale.value = dt > 1e-4 ? Math.min(1.5, (MOTION_BLUR.shutterS * this.strength) / dt) : 0
    this.shared.uMaxMove.value = MOTION_BLUR.teleportFts * Math.max(dt, 1 / 240)
    const clear = renderer.getClearColor(new THREE.Color())
    const alpha = renderer.getClearAlpha()
    const shadows = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(this.vel)
    renderer.clear()
    renderer.render(this.movers, this.camera)
    renderer.shadowMap.autoUpdate = shadows
    ;(this.qTile.material as THREE.ShaderMaterial).uniforms.tVel!.value = this.vel.texture
    renderer.setRenderTarget(this.tile)
    this.qTile.render(renderer)
    ;(this.qNear.material as THREE.ShaderMaterial).uniforms.tVel!.value = this.tile.texture
    renderer.setRenderTarget(this.near)
    this.qNear.render(renderer)
    renderer.setClearColor(clear, alpha)
    const b = (this.qBlur.material as THREE.ShaderMaterial).uniforms
    b.tDiffuse!.value = readBuffer.texture
    b.tVel!.value = this.vel.texture
    b.tNear!.value = this.near.texture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.qBlur.render(renderer)
    for (const it of this.items.values()) if (it.clone.visible) this.keep(it); else it.fresh = true
  }

  /** This frame's pose becomes the last one. */
  private keep(it: Item): void {
    it.u.uPrev.value.copy(it.src.matrixWorld)
    if (it.src instanceof THREE.SkinnedMesh && it.u.uPrevBones.value) {
      const t = it.u.uPrevBones.value
      const from = it.src.skeleton.boneMatrices as Float32Array
      ;(t.image.data as unknown as Float32Array).set(from.length > t.image.data!.length ? from.subarray(0, t.image.data!.length) : from)
      t.needsUpdate = true
    }
    it.fresh = false
  }

  override dispose(): void {
    for (const it of this.items.values()) {
      ;(it.clone.material as THREE.Material).dispose()
      it.u.uPrevBones.value?.dispose()
    }
    this.items.clear()
    for (const t of [this.vel, this.tile, this.near]) t.dispose()
    for (const q of [this.qTile, this.qNear, this.qBlur]) {
      ;(q.material as THREE.Material).dispose()
      q.dispose()
    }
  }
}
