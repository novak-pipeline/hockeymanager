/**
 * Close-up surface detail on the men's kit: jersey mesh, sock ribbing, pants nylon, glove / boot / pad leather, helmet
 * plastic with light scuffs, skin, and the tackle twill of the numbers, each with its own shine.
 *
 * One small greyscale strip (assets/kit-detail.webp, 8 square tiles; made by scripts/dev/build-kit-detail.py from
 * locally generated flat material pictures, see docs/3D-ANIM-HANDOFF.md) becomes ONE texture array every player shares:
 * RG the bumps, B a multiplier whose average is exactly 1 (a club's colours and the men's skin tones do not shift), A how
 * the shine varies. It tiles over the existing unwrap, in the materials already there: no extra draw calls, no CPU per
 * frame, one more texture read per player pixel. Mipmaps average every tile to "no detail", so it fades out by itself at
 * the wide camera and cannot shimmer.
 */
import * as THREE from 'three'
import { SHEET_PARS, SHEET_SAMPLE, plainSlots, sheetUniforms, type SheetUniforms } from './kitSheet'
// Inlined: the shipped app runs from file://, where a separate picture's pixels may not be read back.
import stripUrl from './assets/kit-detail.webp?inline'

/** The strip's tiles, left to right. */
export const KIT_LAYERS = ['knit', 'rib', 'nylon', 'leather', 'plastic', 'skin', 'twill', 'tape'] as const
export type KitLayer = (typeof KIT_LAYERS)[number]
const L = Object.fromEntries(KIT_LAYERS.map((k, i) => [k, `${i}.0`])) as Record<KitLayer, string>

/** Height (0-255, one tile, row-major) → the array's RGBA texels. */
export function detailTexels(h: Uint8ClampedArray | Uint8Array, size: number, bump = 1): Uint8Array {
  const out = new Uint8Array(size * size * 4)
  let mean = 0
  for (let i = 0; i < size * size; i++) mean += h[i]!
  mean /= size * size
  const at = (x: number, y: number): number => h[((y + size) % size) * size + ((x + size) % size)]!
  const b8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4
    const v = at(x, y)
    // (the picture's rows run down, a texture's v runs up: rows are stored bottom first, so +y here is +v)
    out[i] = b8(127.5 - (at(x + 1, y) - at(x - 1, y)) * 0.75 * bump)
    out[i + 1] = b8(127.5 - (at(x, y + 1) - at(x, y - 1)) * 0.75 * bump)
    out[i + 2] = b8(127.5 + (v - mean) * 0.5)
    // hollows are duller than the raised thread or grain
    out[i + 3] = b8(127.5 - (v - mean) * 0.5)
  }
  return out
}

let shared: THREE.DataArrayTexture | null = null

/** The shared detail array: neutral until the strip is decoded (or for good, if it cannot be). */
export function kitDetailTexture(): THREE.DataArrayTexture {
  if (shared) return shared
  const N = KIT_LAYERS.length
  const make = (size: number, data: Uint8Array): void => {
    t.image = { data, width: size, height: size, depth: N }
  }
  const t = new THREE.DataArrayTexture(new Uint8Array(4 * 4 * 4 * N).fill(128), 4, 4, N)
  t.format = THREE.RGBAFormat
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.userData.shared = true
  t.needsUpdate = true
  shared = t
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    void kitDetailReady().catch((e) => console.warn('[render3d] kit detail not loaded', e))
  }
  return t

  async function kitDetailReady(): Promise<void> {
    const img = new Image()
    img.src = stripUrl
    await img.decode()
    const size = img.naturalHeight
    const c = document.createElement('canvas')
    c.width = size
    c.height = size
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    const all = new Uint8Array(size * size * 4 * N)
    const h = new Uint8Array(size * size)
    for (let k = 0; k < N; k++) {
      ctx.drawImage(img, -k * size, 0)
      const d = ctx.getImageData(0, 0, size, size).data
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[(size - 1 - y) * size + x] = d[(y * size + x) * 4]!
      all.set(detailTexels(h, size), k * size * size * 4)
    }
    t.dispose() // (the array's size changes: its GPU storage is made again)
    make(size, all)
    t.needsUpdate = true
  }
}

const PARS = `
uniform highp sampler2DArray tKitDetail;
uniform float uKitDetail;
uniform float uKitGoalie;
// this pixel's cloth: bumps, colour multiplier, shine
vec4 kitTex = vec4(0.5);
float kitRough = 0.6;
float kitBump = 0.5;
vec2 kitEdge = vec2(0.0);
void kitPart(vec2 uv, float tiles, float layer, float rough, float bump) {
  kitTex = texture(tKitDetail, vec3(uv * tiles, layer));
  kitRough = rough;
  kitBump = bump;
}
`
/** The hang of the cloth, bigger than the weave: loose folds that run up the body and across the sleeve, deepest at the
 *  hem and the elbow, slight on the breezers and the socks. Worked out in centimetres on the owner unwrap (~0.0038 UV
 *  each), so the slope is a real one; each man's differ. uKitFolds is their depth in cm: 0 (every look but TV) skips it. */
const FOLDS = `
uniform float uKitFolds;
vec2 kitSlope = vec2(0.0);
float foldHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float foldNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(foldHash(i), foldHash(i + vec2(1.0, 0.0)), f.x), mix(foldHash(i + vec2(0.0, 1.0)), foldHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// 0 in a hollow, 1 on a crest; cm across and along
float foldHeight(vec2 cm, float lean) {
  float a = 1.0 - abs(2.0 * foldNoise(vec2(cm.x / 8.5 + lean, cm.y / 26.0)) - 1.0);
  float b = 1.0 - abs(2.0 * foldNoise(vec2(cm.x / 4.6 - lean * 1.4 + 31.0, cm.y / 13.0 + 7.0)) - 1.0);
  return a * a * 0.68 + b * b * 0.32;
}
// (man: his cell of the kit atlas) the slope goes to kitSlope; returns the light left in the fold
float kitFolds(vec2 uv, vec2 man, float depth) {
  vec2 cm = uv / 0.0038 + man * 97.0;
  float lean = foldNoise(cm / 30.0 + 11.0) * 2.6 + cm.y / 60.0;
  float h = foldHeight(cm, lean);
  float d = uKitFolds * depth;
  kitSlope = -d * vec2(foldHeight(cm + vec2(0.7, 0.0), lean) - h, foldHeight(cm + vec2(0.0, 0.7), lean) - h) / 0.7;
  // light from above does not reach into a fold (0.463: the average height, so a club's colour does not shift)
  return 1.0 + d * (h - 0.463) * 0.62;
}
`
/** Colour, then shine, then bumps, at the places the standard material works each of them out. */
const COLOUR = 'diffuseColor.rgb *= 1.0 + (kitTex.b * 2.0 - 1.0) * uKitDetail;'
const SHINE = '#include <roughnessmap_fragment>\n\troughnessFactor = clamp(kitRough + (kitTex.a - 0.5) * 0.5 * uKitDetail, 0.08, 1.0);'
const BUMPS = `#include <normal_fragment_maps>
#ifdef USE_NORMALMAP_TANGENTSPACE
	normal = normalize(normal + tbn * vec3((kitTex.rg - 0.5) * 2.0 * kitBump * uKitDetail + kitEdge + KIT_SLOPE, 0.0));
#endif`

/** Sweater, breezers and socks on the owner unwrap (ownerKit.ts garmentAt); numbers are painted at 80% alpha. */
const CLOTHES = `#include <map_fragment>
{
  vec2 p = vec2(vNormalMapUv.x, 1.0 - vNormalMapUv.y);
  float du = abs(p.x - 0.5);
  ${SHEET_SAMPLE}
  if (p.y < 0.3 && du > 0.18) kitPart(vNormalMapUv, 11.0, ${L.rib}, 0.88, 1.0);
  else if (p.y > 0.85 || (p.y > 0.72 && du > 0.13)) kitPart(vNormalMapUv, 11.0, ${L.nylon}, 0.62, 0.7);
  else {
    // the numbers and the name are tackle twill, sewn on top: a smoother cloth with a raised edge
    float sewn = smoothstep(0.96, 0.84, sampledDiffuseColor.a);
    if (sewn > 0.5) kitPart(vNormalMapUv, 14.0, ${L.twill}, 0.55, 0.5);
    else kitPart(vNormalMapUv, 10.0, ${L.knit}, 0.8, 1.0);
    vec2 px = 1.0 / vec2(textureSize(map, 0));
    kitEdge = vec2(textureGrad(map, kitOwn.xy + vec2(px.x, 0.0), kitDx * kitOwnPx, kitDy * kitOwnPx).a - textureGrad(map, kitOwn.xy - vec2(px.x, 0.0), kitDx * kitOwnPx, kitDy * kitOwnPx).a,
      textureGrad(map, kitOwn.xy + vec2(0.0, px.y), kitDx * kitOwnPx, kitDy * kitOwnPx).a - textureGrad(map, kitOwn.xy - vec2(0.0, px.y), kitDx * kitOwnPx, kitDy * kitOwnPx).a) * 3.2 * uKitDetail * kitOwn.z;
  }
  ${COLOUR}
  if (uKitFolds > 0.0) {
    float sock = step(p.y, 0.3) * step(0.18, du);
    float pants = max(step(0.85, p.y), step(0.72, p.y) * step(0.13, du));
    // the sleeve from the elbow down, the body from the ribs down
    float sleeve = smoothstep(0.17, 0.27, du);
    float body = smoothstep(0.12, 0.3, abs(p.y - 0.49));
    diffuseColor.rgb *= kitFolds(vNormalMapUv, floor(vMapUv * 6.0), sock > 0.5 ? 0.25 : pants > 0.5 ? 0.45 : 0.45 + 0.55 * max(sleeve, body));
  }
}`

/** Gear on the owner sheets, by patch (p.y runs down the sheet). One program for both sheets: uKitGoalie picks. */
const GEAR = `
{
  vec2 p = vec2(vMapUv.x, 1.0 - vMapUv.y);
  if (uKitGoalie > 0.5) {
  if (p.x < 0.5 && p.y > 0.5) kitPart(vMapUv, 34.0, ${L.skin}, 0.56, 0.3);
  else if (p.y > 0.5) { kitRough = 0.12; }
  else if (p.x > 0.5 && p.y < 0.335) kitPart(vMapUv, 26.0, ${L.leather}, 0.52, 0.55); // leg pads
  else if (p.x > 0.8 || (p.x > 0.5 && p.y > 0.44 && p.x < 0.63)) kitPart(vMapUv, 20.0, ${L.plastic}, 0.3, 0.3); // the mask
  else if (p.x > 0.5) kitPart(vMapUv, 26.0, ${L.leather}, 0.5, 0.55); // blocker, trapper
  else if (p.y < 0.25 && p.x < 0.31) kitPart(vMapUv, 28.0, ${L.leather}, 0.46, 0.45); // boots
  else kitPart(vMapUv, 24.0, ${L.plastic}, 0.5, 0.2);
  } else {
  if (p.x >= 0.5 && p.y > 0.17 && p.y <= 0.5) kitPart(vMapUv, 34.0, ${L.skin}, 0.56, 0.3);
  else if (p.x >= 0.5 || p.y > 0.5) { kitRough = 0.12; } // mouth, eyes
  else if (p.x > 0.222 && p.y > 0.19 && p.y < 0.33) kitPart(vMapUv, 20.0, ${L.plastic}, 0.34, 0.3); // helmet shell
  else if (p.x > 0.428 && p.y < 0.425) kitPart(vMapUv, 30.0, ${L.tape}, 0.6, 0.3); // stick
  else if (p.y > 0.33) kitPart(vMapUv, 30.0, ${L.leather}, 0.58, 0.65); // gloves
  else if (p.y > 0.24) kitPart(vMapUv, 26.0, ${L.nylon}, 0.72, 0.5); // pads
  else if (p.x < 0.31) kitPart(vMapUv, 28.0, ${L.leather}, 0.46, 0.45); // boots
  else kitPart(vMapUv, 24.0, ${L.plastic}, 0.42, 0.15);
  }
  ${COLOUR}
}`

/** The new skater's gear (newSkater.ts): his own masks say what a place is made of, his own map how it shines. */
const NEW_GEAR = `
{
  if (gearM.b > 0.5) kitPart(vMapUv, 34.0, ${L.skin}, gearR.g, 0.25);
  else if (gearM.r > 0.5 || gearR.b > 0.5 || gearR.g < 0.33) kitPart(vMapUv, 20.0, ${L.plastic}, gearR.g, 0.15);
  else kitPart(vMapUv, 30.0, ${L.leather}, gearR.g, 0.45);
  ${COLOUR}
}`

/** The committed Blender skater has no unwrap to speak of: planar on his bind pose, cloth where he is matte, grain where he shines. */
const BODY = `#include <map_fragment>
{
  vec3 n = abs(vKitNormal);
  vec2 uv = n.x > n.y && n.x > n.z ? vKitPos.zy : n.y > n.z ? vKitPos.xz : vKitPos.xy;
  float tiles = 2.2;
  if (vRough > 0.6) kitPart(uv, tiles, vKitPos.y < 1.75 ? ${L.rib} : ${L.knit}, 1.0, 0.0);
  else kitPart(uv, tiles, ${L.leather}, 1.0, 0.0); // (his own shine follows: vRough)
  ${COLOUR}
}`

/** Blade tape (stickMesh.ts lays the wraps out in feet along the blade): cloth weave, puck marks mid-blade, a grubby running edge. */
const TAPE = `#include <map_fragment>
{
  kitPart(vMapUv, 0.55, ${L.tape}, 0.9, 0.0);
  float blot = texture(tKitDetail, vec3(vMapUv * vec2(0.021, 0.16), ${L.leather})).b + texture(tKitDetail, vec3(vMapUv * vec2(0.05, 0.3), ${L.plastic})).b;
  float mark = smoothstep(0.99, 1.07, blot) * smoothstep(0.5, 3.0, vMapUv.x) * smoothstep(12.5, 8.0, vMapUv.x);
  float edge = smoothstep(0.22, 0.02, vMapUv.y);
  diffuseColor.rgb *= 1.0 - uKitDetail * min(0.6, 0.42 * mark + 0.3 * edge);
  ${COLOUR}
}`

export type KitPart = 'clothes' | 'gear' | 'goalieGear' | 'newGear' | 'body' | 'tape'

/** Give a player's material its close-up detail (chains whatever already patches its shader). */
export function applyKitDetail<T extends THREE.MeshStandardMaterial>(m: T, part: KitPart, strength = 1): T {
  const u = { value: strength }
  m.userData.uKitDetail = u
  const folds = { value: 0 }
  if (part === 'clothes') m.userData.uKitFolds = folds
  const prev = m.onBeforeCompile.bind(m)
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (shader, r) => {
    prev(shader, r)
    shader.uniforms.tKitDetail = { value: kitDetailTexture() }
    shader.uniforms.uKitDetail = u
    shader.uniforms.uKitFolds = folds
    shader.uniforms.uKitGoalie = { value: part === 'goalieGear' ? 1 : 0 }
    if (part === 'clothes') {
      const s = (m.userData.kitSheet ??= sheetUniforms(null, plainSlots(), null)) as SheetUniforms
      Object.assign(shader.uniforms, { tKitSheet: s.sheet, uKitSlots: s.slots, uKitFrom: s.from, uKitTo: s.to, uKitLetter: s.letter })
    }
    let f = shader.fragmentShader
    if (part === 'body') {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vKitPos;\nvarying vec3 vKitNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvKitPos = position;\n\tvKitNormal = normal;')
      f = f.replace('#include <common>', '#include <common>\nvarying vec3 vKitPos;\nvarying vec3 vKitNormal;')
        .replace('#include <map_fragment>', BODY)
    } else if (part === 'clothes' || part === 'tape') {
      f = f.replace('#include <map_fragment>', part === 'tape' ? TAPE : CLOTHES)
    } else {
      // (after the gear's own recolouring, which follows the map)
      f = f.replace('#include <color_fragment>', `${part === 'newGear' ? NEW_GEAR : GEAR}\n#include <color_fragment>`)
    }
    shader.fragmentShader = f
      .replace('#include <common>', '#include <common>\n' + PARS + (part === 'clothes' ? FOLDS + SHEET_PARS : ''))
      .replace('#include <roughnessmap_fragment>', SHINE)
      .replace('#include <normal_fragment_maps>', BUMPS.replace('KIT_SLOPE', part === 'clothes' ? 'kitSlope' : '0.0'))
  }
  m.customProgramCacheKey = () => `${key.length > 60 ? '' : key}|kit-${part === 'goalieGear' ? 'gear' : part}`
  return m
}
