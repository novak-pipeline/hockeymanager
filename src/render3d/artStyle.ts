/**
 * Art-direction look test (owner decision pending): the same rigs, clips and
 * broadcast camera drawn three ways, chosen per renderer instance.
 *
 *   'current'        — the semi-realistic PBR look (the default; nothing here runs).
 *   'cleanBroadcast' — soft two-tone ramp shading over flattened kits, a thin
 *                      constant-pixel outline + fresnel rim so players pop off the
 *                      ice, soft even arena light, PBR-neutral tone map, gentle grade.
 *   'cartoony'       — reference only: hard toon bands, thick ink outlines,
 *                      saturated grade, puffier gear. Same proportions (same rigs).
 *
 * Everything is runtime: material shader patches, an inverted-hull outline that
 * shares each rig's geometry + skeleton, light / tone-map / post settings. No
 * asset on disk is touched (the owner's licensed rigs are restyled in memory only).
 */
import * as THREE from 'three'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import type { ContactSpec } from './contactShade'
import type { ManLight } from './manLight'
import type { FootShadeSpec } from './footShade'
import type { IceSurfaceSpec } from './iceLook'
import type { StandLook } from './standLight'

export type ArtStyle = 'current' | 'arenaLights' | 'tvBroadcast' | 'cleanBroadcast' | 'cartoony'
export const ART_STYLES: readonly ArtStyle[] = ['current', 'arenaLights', 'tvBroadcast', 'cleanBroadcast', 'cartoony']

/**
 * 'arenaLights' (owner, 2026-12-15: "dark and cold ... maybe it's just a lighting thing ... better shadows and light
 * in general"): the realistic look as it is, lit like a building on game night. Four banks over the sheet, each with
 * its own soft shadows, instead of one flat overhead key; the bowl and the crowd in the dark; a darker touch of
 * shadow under the skates; white ice with no light panels painted on it.
 */
export interface BankSpec {
  /** Bank spots: x / z out from centre ice, height, how far toward centre each one aims (ft). */
  x: number
  z: number
  y: number
  aimX: number
  aimZ: number
  angle: number
  penumbra: number
  /** The two banks across the rink from the camera: they light the men from behind and throw the shadows toward it. */
  intensity: number
  color: number
  /** The two banks on the camera's side: the fill on the men's near side. */
  fill: number
  fillColor: number
  shadowRadius: number
  mapSize: number
}

export interface ArtStyleSpec {
  /** false = lighting and grade only: player materials, kits and outlines stay as they are. */
  restyle?: boolean
  /** The light banks that replace the key's shadow (arenaLights). */
  banks?: BankSpec
  /** Crowd brightness (1 = as built), tint, light from above on the fans (0..1, uneven, heads first); fog colour; the contact shadow under each man (opacity). */
  crowd?: { bright: number; tint: number; rinkside?: number; overhead?: number; building?: StandLook }
  /** The boards' brightness under the lights, and the glass's haze (Arena.setBoardLook). */
  boards?: { glow: number; haze: number }
  fog?: number
  contact?: number
  /** Light panels and pools drawn in the ice shader (1 = as built). */
  icePanels?: number
  /** Gloss left on the sheet (1 = as built): a bank across the rink must not glare off it. */
  iceGloss?: number
  background?: number
  /** 0 = PBR lighting as is, 1 = pure ramp lighting. */
  toonMix: number
  /** Half-lambert threshold of the lit/shadow band and its softness. */
  toonEdge: number
  toonSoft: number
  /** Light multiplier in the shadow band / the lit band. */
  toonShadow: number
  toonLit: number
  /** Albedo saturation (1 = as authored). */
  albedoSat: number
  /** Texture mip bias: blurs fiddly texture detail (pores, stitching, fabric weave). */
  mapBias: number
  /** Normal-map strength kept (1 = as authored). */
  normalScale: number
  /** Fresnel rim (linear colour × strength) and falloff power. */
  rimColor: number
  rimStrength: number
  rimPower: number
  /** Inverted-hull outline: width in screen px, capped in world ft (close-ups), colour; 0 = none. */
  outlinePx: number
  outlineMaxFt: number
  outlineColor: number
  /** Gear inflation along the normal (ft) — chunkier pads / gloves / helmets (owner gear material). */
  gearPuffFt: number
  /** Kit painting: shading baked in the owner sweater texels flattened toward one tone (0..1); number size. */
  kitFlatten: number
  numberScale: number
  // ── lighting / post ──
  toneMapping: THREE.ToneMapping
  exposure: number
  hemi: { sky: number; ground: number; intensity: number }
  key: number
  keyShadowRadius: number
  rims: number
  envIntensity: number
  iceReflect: number
  /** The lamps' shine on the ice (arena.ts `uLamps`). */
  iceLamps?: number
  /** Glass posts: colour and thickness (1 = as built). */
  posts?: { color: number; thick: number }
  /** Skate cuts, snow and the boards' soft reflection (iceLook.ts). */
  iceSurface?: IceSurfaceSpec
  /** Repaint the sheet without skate scuffs. */
  cleanIce: boolean
  /** Cut this game's own skate marks into the sheet (iceWear.ts). */
  iceWear?: boolean
  bloom: number
  /** Display-space grade: saturation, contrast, vignette, warmth (+ = warm). */
  grade: { sat: number; contrast: number; vignette: number; warmth: number; lift: number }
  /** A TV camera's picture: softness (px at 1080 lines), the edge its processing puts back, how far the mid tones open up, sensor noise,
   *  and how much of the range above 0.6 the whites keep (a camera's knee: the sheet must not glare beside dark stands). */
  lens?: { soft: number; edge: number; mids: number; noise: number; knee: number }
  /** The closer cameras' opening (ft): how soft the picture goes off the subject (lensBlur.ts). */
  aperture?: number
  /** Soft dark where things meet (contactShade.ts). */
  contactShade?: ContactSpec
  /** The faint overlapping shadows a man stands in, and the dark line under each blade (footShade.ts). */
  footShade?: FootShadeSpec
  /** Light off the ice and from the far lamps on the men (manLight.ts). */
  manLight?: ManLight
  /** How deep the sweaters hang in folds, in cm (0 or none: as painted). */
  folds?: number
}

const CLEAN: ArtStyleSpec = {
  toonMix: 0.82,
  toonEdge: 0.42,
  toonSoft: 0.2,
  toonShadow: 0.62,
  toonLit: 1.08,
  albedoSat: 1.05,
  mapBias: 1.6,
  normalScale: 0.25,
  rimColor: 0xdfe9ff,
  rimStrength: 0.32,
  rimPower: 3.2,
  outlinePx: 1.75,
  outlineMaxFt: 0.05,
  outlineColor: 0x14171d,
  gearPuffFt: 0.025,
  kitFlatten: 0.8,
  numberScale: 1.18,
  toneMapping: THREE.NeutralToneMapping,
  exposure: 0.98,
  hemi: { sky: 0xf2f5ff, ground: 0x4a4d55, intensity: 1.05 },
  key: 1.05,
  keyShadowRadius: 7,
  rims: 0.35,
  envIntensity: 0.9,
  iceReflect: 0,
  iceSurface: { wear: 0.3, boards: 0 },
  cleanIce: true,
  bloom: 0.22,
  grade: { sat: 1.06, contrast: 1.04, vignette: 0.12, warmth: 0.012, lift: 0.01 },
}

const CARTOONY: ArtStyleSpec = {
  toonMix: 1,
  toonEdge: 0.5,
  toonSoft: 0.035,
  toonShadow: 0.58,
  toonLit: 1.12,
  albedoSat: 1.2,
  mapBias: 2.6,
  normalScale: 0,
  rimColor: 0xffffff,
  rimStrength: 0.45,
  rimPower: 4,
  outlinePx: 2.8,
  outlineMaxFt: 0.11,
  outlineColor: 0x07080b,
  gearPuffFt: 0.06,
  kitFlatten: 1,
  numberScale: 1.3,
  toneMapping: THREE.NeutralToneMapping,
  exposure: 1.04,
  hemi: { sky: 0xffffff, ground: 0x50545e, intensity: 1.15 },
  key: 1.15,
  keyShadowRadius: 2,
  rims: 0.25,
  envIntensity: 0.75,
  iceReflect: 0,
  cleanIce: true,
  bloom: 0.18,
  grade: { sat: 1.15, contrast: 1.1, vignette: 0.08, warmth: 0.02, lift: 0.0 },
}

const ARENA_LIGHTS: ArtStyleSpec = {
  ...CLEAN,
  restyle: false,
  // Solved for an even sheet (owner, 2026-12-15: "way too much glare in the middle ... too dark in the corners"):
  // the light on the ice is within 2% of its mean from corner to corner. High and far back, so the cones stay tight
  // enough for crisp shadows.
  banks: { x: 170, z: 95, y: 230, aimX: 11.2, aimZ: -15.4, angle: 0.563, penumbra: 0.277, intensity: 1.48, color: 0xfff6e8, fill: 0.62, fillColor: 0xe9effa, shadowRadius: 4, mapSize: 4096 },
  crowd: { bright: 0.045, tint: 0xa9c0e4, rinkside: 1.9 },
  boards: { glow: 0.2, haze: 0.3 },
  fog: 0x07101d,
  background: 0x020409,
  contact: 1.6,
  icePanels: 0,
  iceGloss: 0,
  // (Max, 2026-12-23: "the light also looks baked into the texture". Light came from every side at once and the old curve
  // crushed a dark kit to one black shape. Now the banks draw him, little fills in, and the curve is the one Blender uses.)
  toneMapping: THREE.AgXToneMapping,
  exposure: 1.4,
  // (the ground is the sheet: it throws the lamps back up under a visor and a chin; without it a face is all sockets and
  // shadow. The sky stays as dim as it was, so the ice and the stands do not change)
  hemi: { sky: 0x676e79, ground: 0xf4f8ff, intensity: 0.62 },
  key: 0.12,
  rims: 0.5,
  envIntensity: 0.15,
  // (boards 0: the owner turned reflections in the ice off, 2026-12-14; 0.8 is the soft tint at the wall if he wants it)
  iceSurface: { wear: 1, boards: 0, tone: 0.72 },
  cleanIce: false,
  kitFlatten: 0,
  numberScale: 1,
  bloom: 0, // no halo round a lamp's shine on a helmet (Max, 2026-12-23)
  grade: { sat: 1.22, contrast: 1.18, vignette: 0.1, warmth: -0.006, lift: 0 },
}

/**
 * The picture a TV camera hands over (Max, 2026-12-22: "photoreal footage ... from a graphics perspective"), against real
 * frames: white ice, gentler contrast on the men and nothing with a knife edge, in a building one can see.
 */
const TV_BROADCAST: ArtStyleSpec = {
  ...ARENA_LIGHTS,
  // (the stands read: people, club colours, seats and stairs. Max, 2026-12-24: "remove the heavy shadow on the crowd and give
  // them and the arena some love". The ice stays the brightest thing in the picture)
  crowd: { bright: 0.85, tint: 0xffffff, rinkside: 0.5, overhead: 0.25, building: { key: 0.27, bounce: 0.24, fill: 0.17 } },
  boards: { glow: 0.24, haze: 0.18 },
  exposure: 1.32,
  hemi: { sky: 0x858687, ground: 0xfbfbfa, intensity: 0.62 },
  rims: 0.3,
  bloom: 0,
  grade: { sat: 1.14, contrast: 1.26, vignette: 0.1, warmth: -0.004, lift: 0.002 },
  lens: { soft: 1.15, edge: 0.35, mids: 0.08, noise: 0.014, knee: 0.8 },
  // (soft reflections of the boards and the men, no hard shadows: Max, 2026-12-22)
  iceSurface: { wear: 1, boards: 0.8, tone: 0.6 },
  // (Max, 2026-12-24: the picture closer to the EA footage. Its ice mirrors the boards and the men, its lamps shine in
  // the sheet, and its posts are thin; mid grey, as black ones ruled the wide picture off where real glass hardly shows)
  iceReflect: 0.42,
  iceLamps: 0.6,
  // (the marks are this game's own, iceWear.ts: no painted ones under them)
  cleanIce: true,
  iceWear: true,
  posts: { color: 0x8b939c, thick: 0.6 },
  aperture: 0.3,
  contactShade: { reachFt: 1.8, strength: 1.7 },
  footShade: { pool: 0.78, contact: 0.9 },
  manLight: { bounce: 1.7, bounceFt: 3.5, edge: 4, edgeThin: 2.2 },
  folds: 2.2,
}

export function artStyleSpec(style: ArtStyle): ArtStyleSpec | null {
  return style === 'arenaLights' ? ARENA_LIGHTS : style === 'tvBroadcast' ? TV_BROADCAST : style === 'cleanBroadcast' ? CLEAN : style === 'cartoony' ? CARTOONY : null
}

/** Shared per-frame uniforms: every restyled material reads the same objects. */
export class ArtStyleRuntime {
  readonly keyDirV = { value: new THREE.Vector3(0, 1, 0) }
  readonly upV = { value: new THREE.Vector3(0, 1, 0) }
  readonly pxToFt = { value: 0.001 }
  private readonly keyWorld = new THREE.Vector3()
  /** Under this line of the picture (x·u + y·v + z < 0, in heights of it) are only the people in front of the wide camera: a little out of focus. */
  private readonly nearFans = { value: new THREE.Vector3(0, 0, 1) }
  private readonly ends = [new THREE.Vector3(), new THREE.Vector3()] as const
  private readonly m3 = new THREE.Matrix3()
  private readonly hidden = new THREE.MeshBasicMaterial({ visible: false })

  constructor(readonly spec: ArtStyleSpec, keyDirWorld: THREE.Vector3) {
    this.keyWorld.copy(keyDirWorld).normalize()
  }

  /** Per frame, after the camera moved: view-space light / up vectors and px→ft at distance 1. */
  frame(camera: THREE.PerspectiveCamera, heightPx: number): void {
    camera.updateMatrixWorld()
    this.m3.setFromMatrix4(camera.matrixWorldInverse)
    this.keyDirV.value.copy(this.keyWorld).applyMatrix3(this.m3).normalize()
    this.upV.value.set(0, 1, 0).applyMatrix3(this.m3).normalize()
    // the foot of the near boards, outside: straight across the picture; the corners bend up away from it
    const line = this.nearFans.value, [a, b] = this.ends, wide = camera.position.z < -60 && camera.position.y > 28
    if (wide) {
      camera.updateProjectionMatrix()
      a.set(camera.position.x - 12, 0, -43.6).project(camera)
      b.set(camera.position.x + 12, 0, -43.6).project(camera)
      const s = Math.sign(b.x - a.x) || 1, k = 1 / camera.aspect
      line.set(-(b.y - a.y) * s, (b.x - a.x) * s, -(a.y * (b.x - a.x) - a.x * (b.y - a.y)) * s).divideScalar(Math.max(1e-6, Math.hypot((b.y - a.y) * k, b.x - a.x)))
    } else line.set(0, 0, 1)
    this.pxToFt.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, heightPx)
  }

  /** Patch a lit athlete material (chains any existing onBeforeCompile). */
  stylize(m: THREE.MeshStandardMaterial, gear: boolean): void {
    const s = this.spec
    if (m.userData.artStyled) return
    m.userData.artStyled = true
    // (the drawn look keeps the cloth calm)
    if (m.userData.uKitDetail) (m.userData.uKitDetail as { value: number }).value = 0.35
    if (m.normalMap) m.normalScale.setScalar(s.normalScale)
    if (m.transparent) return // visor: leave the glass alone
    const prev = m.onBeforeCompile.bind(m)
    const prevKey = m.customProgramCacheKey.bind(m)
    const lin = (hex: number) => new THREE.Color(hex)
    const u = {
      uKeyDirV: this.keyDirV,
      uUpV: this.upV,
      uToon: { value: new THREE.Vector4(s.toonMix, s.toonEdge, s.toonSoft, s.toonShadow) },
      uToonLit: { value: s.toonLit },
      uAlbedoSat: { value: s.albedoSat },
      // gear (helmet, gloves, pads, face) loses its fiddly detail; kit atlases stay crisp (numbers)
      uMapBias: { value: gear ? s.mapBias : 0 },
      uRim: { value: new THREE.Vector4(...lin(s.rimColor).multiplyScalar(s.rimStrength).toArray(), s.rimPower) },
      uPuff: { value: gear ? s.gearPuffFt : 0 },
      uSkinCalm: { value: gear ? 1 : 0 },
    }
    m.onBeforeCompile = (shader, r) => {
      prev(shader, r)
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uPuff;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n\ttransformed += normalize(objectNormal) * uPuff;')
      const mapChunk = THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture( map, vMapUv, uMapBias )')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec3 uKeyDirV;\nuniform vec3 uUpV;\nuniform vec4 uToon;\nuniform float uToonLit;\nuniform float uAlbedoSat;\nuniform float uMapBias;\nuniform vec4 uRim;\nuniform float uSkinCalm;'
        )
        .replace('#include <map_fragment>', mapChunk)
        .replace(
          '#include <opaque_fragment>',
          `{
  vec3 base = diffuseColor.rgb;
  float lb = dot(base, vec3(0.2126, 0.7152, 0.0722));
  // skin texels (linear: red-led, green ~38-68% of red, blue ~20-55%): calmer, neutral faces
  float rr = max(base.r, 1e-4);
  float skin = uSkinCalm * smoothstep(0.3, 0.38, base.g / rr) * (1.0 - smoothstep(0.68, 0.76, base.g / rr)) * smoothstep(0.13, 0.2, base.b / rr) * (1.0 - smoothstep(0.55, 0.65, base.b / rr));
  base = max(mix(vec3(lb), base, mix(uAlbedoSat, 0.42, skin)), 0.0);
  float ndl = dot(normal, uKeyDirV) * 0.5 + 0.5;
  float band = smoothstep(uToon.y - uToon.z, uToon.y + uToon.z, ndl);
  float sky = dot(normal, uUpV) * 0.5 + 0.5;
  float lit = mix(uToon.w, uToonLit, band) * mix(0.86, 1.04, sky);
  outgoingLight = mix(outgoingLight * mix(1.0, uAlbedoSat, 0.5), base * lit, uToon.x);
  float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight += uRim.rgb * pow(1.0 - ndv, uRim.w) * (0.3 + 0.7 * sky);
}
#include <opaque_fragment>`
        )
    }
    m.customProgramCacheKey = () => `${prevKey()}|art:${s.toonMix}:${gear ? 1 : 0}`
    m.needsUpdate = true
  }

  /** Inverted-hull outline material (skinned, back faces pushed out a constant screen width). */
  outlineMaterial(): THREE.MeshBasicMaterial | null {
    const s = this.spec
    if (s.outlinePx <= 0) return null
    const m = new THREE.MeshBasicMaterial({ color: s.outlineColor, side: THREE.BackSide })
    const u = { uOutlinePx: { value: s.outlinePx }, uOutlineMax: { value: s.outlineMaxFt }, uPxToFt: this.pxToFt, uPuff: { value: s.gearPuffFt * 0.5 } }
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uOutlinePx;\nuniform float uOutlineMax;\nuniform float uPxToFt;\nuniform float uPuff;')
        .replace(
          '#include <project_vertex>',
          `transformed += normalize(objectNormal) * uPuff;
#include <project_vertex>
{
  vec3 nV = normalize(normalMatrix * objectNormal);
  float w = min(uOutlinePx * (-mvPosition.z) * uPxToFt, uOutlineMax);
  mvPosition.xyz += nV * w;
  gl_Position = projectionMatrix * mvPosition;
}`
        )
    }
    m.customProgramCacheKey = () => 'art-outline'
    return m
  }

  /** Add an outline hull to a rig's skinned mesh (shares geometry + skeleton; no shadow, no reflection). */
  addHull(mesh: THREE.SkinnedMesh, mat: THREE.Material): THREE.SkinnedMesh {
    // multi-material rigs: no hull behind see-through parts (a dark shell showed through the visor)
    const hullMat = Array.isArray(mesh.material) ? mesh.material.map((m) => (m.transparent ? this.hidden : mat)) : mat
    const hull = new THREE.SkinnedMesh(mesh.geometry, hullMat)
    hull.name = 'art-outline'
    hull.bind(mesh.skeleton, mesh.bindMatrix)
    hull.castShadow = false
    hull.receiveShadow = false
    hull.frustumCulled = false
    hull.boundingSphere = mesh.boundingSphere?.clone() ?? null
    hull.boundingBox = mesh.boundingBox?.clone() ?? null
    hull.layers.set(0)
    mesh.add(hull)
    return hull
  }

  /** Display-space grade (after OutputPass): saturation, contrast, warmth, lift, vignette. */
  gradePass(): ShaderPass {
    const g = this.spec.grade, k = this.spec.lens
    const pass = new ShaderPass({
      defines: k ? { LENS: 1 } : {},
      uniforms: {
        tDiffuse: { value: null },
        uGrade: { value: new THREE.Vector4(g.sat, g.contrast, g.vignette, g.warmth) },
        uLift: { value: g.lift },
        uLens: { value: new THREE.Vector4(k?.soft ?? 0, k?.edge ?? 0, k?.mids ?? 0, k?.noise ?? 0) },
        uTick: { value: 0 },
        uKnee: { value: k?.knee ?? 1 },
        uNearFans: { value: null },
      },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse;
uniform vec4 uGrade;
uniform float uLift;
uniform vec4 uLens;
uniform float uTick;
uniform float uKnee;
uniform vec3 uNearFans;
varying vec2 vUv;
#ifdef LENS
vec3 ring(float r) {
  vec2 px = r * float(textureSize(tDiffuse, 0).y) / 1080.0 / vec2(textureSize(tDiffuse, 0));
  vec3 s = texture2D(tDiffuse, vUv).rgb * 4.0;
  s += (texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb) * 2.0;
  s += texture2D(tDiffuse, vUv + px).rgb + texture2D(tDiffuse, vUv - px).rgb + texture2D(tDiffuse, vUv + vec2(px.x, -px.y)).rgb + texture2D(tDiffuse, vUv + vec2(-px.x, px.y)).rgb;
  return s / 16.0;
}
#endif
void main() {
  #ifdef LENS
    vec3 x = ring(uLens.x);
    vec3 wide = ring(uLens.x * 3.0);
    float near = smoothstep(0.0, 0.05, -dot(uNearFans, vec3(vUv * 2.0 - 1.0, 1.0)));
    x += (x - wide) * mix(uLens.y, -0.8, near);
    x += uLens.z * 4.0 * x * (1.0 - x) * (1.0 - x);
  #else
    vec3 x = texture2D(tDiffuse, vUv).rgb;
  #endif
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
  x = mix(vec3(l), x, uGrade.x);
  x = (x - 0.5) * uGrade.y + 0.5;
  x += vec3(uGrade.w, uGrade.w * 0.35, -uGrade.w);
  x = x + uLift * (1.0 - x);
  vec2 d = vUv - 0.5;
  x *= 1.0 - uGrade.z * dot(d, d) * 2.2;
  #ifdef LENS
    x = min(x, 0.6) + max(x - 0.6, 0.0) * uKnee;
    vec2 cell = floor(vUv * vec2(1920.0, 1080.0));
    x += (fract(sin(dot(cell, vec2(12.9898, 78.233)) + uTick) * 43758.5453) - 0.5) * uLens.w;
  #endif
  gl_FragColor = vec4(clamp(x, 0.0, 1.0), 1.0);
}`,
    })
    pass.uniforms.uNearFans = this.nearFans // (after the pass has copied its own)
    if (k) {
      const draw = pass.render.bind(pass)
      pass.render = (...a) => {
        pass.uniforms.uTick!.value = (pass.uniforms.uTick!.value + 0.731) % 61
        draw(...a)
      }
    }
    return pass
  }
}
