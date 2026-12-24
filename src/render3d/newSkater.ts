/**
 * The new skater (docs/SKATER-REWORK.md): the bought body on today's skeleton, worn by everybody. scripts/blender/skater/ builds
 * his mesh and maps into the git-ignored owner folder; without those files, or with the switch off, today's skater plays.
 * He borrows the joints, the clips and the settled grip, and his clothes are cut on the same sheet, so clubs, numbers,
 * the loose cloth and every animation work on him as they are.
 */
import * as THREE from 'three'
import type { AthleteTemplate, OwnerGroup, OwnerKitLayout } from './gltfAthlete'
import { BONE_NAMES, type BoneName } from './athlete'
import { applyKitDetail } from './kitDetail'
import { SKIN_TONES } from '../domain/skinTone'
import { wholeCoach } from './wholeCoach'
import { wholeGoalie } from './wholeGoalie'
import { readSleeves } from './sleeves'
import { WHOLE_FILES, wholeTemplate, type WholeTex } from './wholeSkater'

export const NEW_SKATER = {
  /** Worn wherever his files are (Max, 2026-12-24); `?skater=today` in the harness shows today's man. */
  on: true,
  /** Which teams wear him; the officials do when both do. */
  teams: ['home', 'away'] as Array<'home' | 'away'>,
  /** Longest side of his maps; 1024 for weak cards. */
  maps: 2048,
  /** 'whole': the model Max bought, untouched, on his own bones (wholeSkater.ts); 'bought': the same cut to our bones by bought.py; 'own': the one we built (gear.py, cloth.py). */
  /** The goalies too: his body and head in today's goalie gear (wholeGoalie.ts). */
  goalies: true,
  body: 'whole' as 'whole' | 'bought' | 'own',
  /** Today's helmet where it is there; false shows the one that came with the body. */
  todaysHelmet: true,
}

/** His skin as painted (linear): a man's own tone goes over it. */
export const PAINTED_SKIN = [0.871, 0.494, 0.328] as const

export interface NewSkaterFile {
  count: number
  bones: string[]
  groups: Array<{ start: number; count: number; group: OwnerGroup }>
  stickLen: number
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  weight: Float32Array
  bone: Uint16Array
  /** Other faces: for `count` points from `start`, per face the moves of the points and then of their normals (half floats, 4 each). */
  faces: { n: number; start: number; count: number; moves: Uint16Array }
}

/** cloth.py's file: a length, a JSON head, then positions, normals, uv, weights (floats) and bones (bytes). */
export function readNewSkater(buf: ArrayBuffer): NewSkaterFile {
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Pick<NewSkaterFile, 'count' | 'bones' | 'groups' | 'stickLen'> & { faces: { n: number; start: number; count: number } }
  let at = 4 + n
  const moved = head.faces.n * 2 * head.faces.count * 4
  if (buf.byteLength !== at + head.count * (12 + 12 + 8 + 16 + 4) + moved * 2) throw new Error('new skater: file cut short')
  const floats = (k: number): Float32Array => { const a = new Float32Array(buf, at, head.count * k); at += head.count * k * 4; return a }
  const position = floats(3), normal = floats(3), uv = floats(2), weight = floats(4)
  const map = head.bones.map((b) => BONE_NAMES.indexOf(b as BoneName))
  if (map.includes(-1)) throw new Error('new skater: unknown bone ' + head.bones[map.indexOf(-1)])
  const bone = Uint16Array.from(new Uint8Array(buf, at, head.count * 4), (b) => map[b]!)
  const moves = new Uint16Array(buf.slice(at + head.count * 4))
  return { ...head, position, normal, uv, weight, bone, faces: { ...head.faces, moves } }
}

/** Today's helmet on the gear sheet (Blender uv: u0, v0, u1, v1). */
const HELMET = { sheet: [0.22, 0.56, 0.47, 0.85], screws: 5.8, about: 5.9 } as const
/** How it is fitted to each head: grown about its middle, then moved (ft). */
const WORN = { own: { grow: 1.05, move: [0, -0.045, 0.05] }, bought: { grow: 1.08, move: [0, 0, 0] } } as const

/** The shell, and the visor's four screws as plain studs. The straps, the ear loops and their rivets stay behind: ours are
 *  cut to the new jaw, and his ears are elsewhere. */
function shellOf(corners: number[], P: AthleteTemplate['position']): number[] {
  const up = new Map<string, string>()
  const top = (k: string): string => { while (up.get(k) !== k) k = up.get(k)!; return k }
  const keys = corners.map((i) => `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`)
  for (const k of keys) up.set(k, k)
  for (let i = 0; i < keys.length; i += 3) for (const k of [keys[i + 1]!, keys[i + 2]!]) up.set(top(k), top(keys[i]!))
  const pieces = new Map<string, number[]>()
  corners.forEach((c, i) => { const t = top(keys[i]!), q = pieces.get(t); if (q) q.push(c); else pieces.set(t, [c]) })
  const all = [...pieces.values()], most = Math.max(...all.map((q) => q.length)), shell = all.find((q) => q.length === most)
  return all.flatMap((q) => (q === shell ? q : Math.min(...q.map((c) => P.getY(c))) > HELMET.screws ? stud(q, P) : []))
}

/** A small round piece standing off the side of the head, as eight sides and a lid made of its own corners (it had 900 triangles). */
function stud(q: number[], P: AthleteTemplate['position']): number[] {
  if (q.length < 200) return q
  const mean = (f: (i: number) => number): number => q.reduce((s, i) => s + f(i), 0) / q.length
  const side = Math.sign(mean((i) => P.getX(i))), y = mean((i) => P.getY(i)), z = mean((i) => P.getZ(i)), n = 8
  const out = q.map((i) => P.getX(i) * side), lo = Math.min(...out), hi = Math.max(...out)
  const ring = (at: number): number[] => Array.from({ length: n }, (_, k) => {
    const a = (k / n) * 2 * Math.PI, score = (i: number): number => (P.getY(i) - y) * Math.cos(a) + (P.getZ(i) - z) * Math.sin(a) - Math.abs(P.getX(i) * side - at) * 2
    return q.reduce((best, i) => (score(i) > score(best) ? i : best))
  })
  const foot = ring(lo), lid = ring(hi), t: number[] = []
  for (let k = 0; k < n; k++) { const m = (k + 1) % n; t.push(foot[k]!, foot[m]!, lid[m]!, foot[k]!, lid[m]!, lid[k]!) }
  for (let k = 1; k < n - 1; k++) t.push(lid[0]!, lid[k]!, lid[k + 1]!)
  // (y to z turns about +x: outward on his left, so his right is wound the other way)
  if (side < 0) for (let i = 0; i < t.length; i += 3) [t[i + 1], t[i + 2]] = [t[i + 2]!, t[i + 1]!]
  return t
}

/** Corners of today's helmet and visor (Max's pick over our own), read from the skater being played; empty without them. */
export function helmetOf(today: AthleteTemplate): { helmet: number[]; visor: number[] } {
  const found: number[] = [], visor: number[] = []
  const [u0, v0, u1, v1] = HELMET.sheet
  for (let i = 0; NEW_SKATER.todaysHelmet && i + 2 < today.roles.length; i += 3) {
    const tri = [i, i + 1, i + 2]
    if (today.roles[i] === 'own:visor') visor.push(...tri)
    else if (today.roles[i] === 'own:gear' && tri.every((k) => { const u = today.uvLocal[k * 2]!, v = today.uvLocal[k * 2 + 1]!; return u > u0 && u < u1 && v > v0 && v < v1 })) found.push(...tri)
  }
  const helmet = shellOf(found, today.position)
  return helmet.length && visor.length ? { helmet, visor } : { helmet: [], visor: [] }
}

/** His body on today's skeleton, clips and grip, under today's helmet; under our own when that is not there. */
export function newTemplate(f: NewSkaterFile, today: AthleteTemplate): AthleteTemplate {
  const worn = helmetOf(today), theirs = worn.helmet.length > 0
  const own = f.groups.filter((g) => !theirs || g.group === 'clothes' || g.group === 'gear')
  const n = own.reduce((s, g) => s + g.count, 0) + worn.helmet.length + worn.visor.length
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), I = new Uint16Array(n * 4), W = new Float32Array(n * 4)
  const roles: string[] = [], groups: NonNullable<AthleteTemplate['groups']> = []
  let at = 0
  for (const g of own) {
    const to = g.start + g.count
    P.set(f.position.subarray(g.start * 3, to * 3), at * 3); N.set(f.normal.subarray(g.start * 3, to * 3), at * 3); U.set(f.uv.subarray(g.start * 2, to * 2), at * 2)
    I.set(f.bone.subarray(g.start * 4, to * 4), at * 4); W.set(f.weight.subarray(g.start * 4, to * 4), at * 4)
    groups.push({ start: at, count: g.count, group: g.group })
    for (let i = 0; i < g.count; i++) roles.push(`own:${g.group}`)
    at += g.count
  }
  const head = BONE_NAMES.indexOf('head'), fit = WORN[NEW_SKATER.body === 'own' ? 'own' : 'bought']
  for (const group of ['helmet', 'visor'] as const) {
    if (!worn[group].length) continue
    groups.push({ start: at, count: worn[group].length, group })
    for (const k of worn[group]) {
      const p = [today.position.getX(k), today.position.getY(k), today.position.getZ(k)]
      for (let c = 0; c < 3; c++) P[at * 3 + c] = (p[c]! - (c === 1 ? HELMET.about : 0)) * fit.grow + (c === 1 ? HELMET.about : 0) + fit.move[c]!
      N.set([today.normal.getX(k), today.normal.getY(k), today.normal.getZ(k)], at * 3)
      U.set([today.uvLocal[k * 2]!, today.uvLocal[k * 2 + 1]!], at * 2)
      I[at * 4] = head
      W[at * 4] = 1
      roles.push(`own:${group}`)
      at++
    }
  }
  return {
    ...today,
    position: new THREE.BufferAttribute(P, 3),
    normal: new THREE.BufferAttribute(N, 3),
    skinIndex: new THREE.BufferAttribute(I, 4),
    skinWeight: new THREE.BufferAttribute(W, 4),
    uvLocal: U,
    roles,
    groups,
    triangles: n / 3,
  }
}

/** Where the numbers, name and crests go on the sweater (sheet, v down). His sleeve numbers sit on the upper arm, clear of the shoulder cap. */
export const newLayout = (today: OwnerKitLayout): OwnerKitLayout => NEW_SKATER.body === 'whole' ? {
  ...today,
  boxes: { ...today.boxes, name: [0.442, 0.3667, 0.558, 0.3899], crestFront: [0.44, 0.588, 0.56, 0.7], numberLeft: [0.687, 0.497, 0.721, 0.541], numberRight: [0.279, 0.497, 0.313, 0.541], crestLeft: [0.5605, 0.4873, 0.5905, 0.5173], crestRight: [0.4095, 0.4873, 0.4395, 0.5173] },
  armhole: 0.128,
  // (crest, name and number are laid by the length of the cloth, whole.py sewn(): round stays round; the shoulders' and sleeves' boxes are not square)
  stretch: { crestFront: [1, 1], numberBack: [1.18, 1.18], name: [1, 1], numberLeft: [1, 1.08], numberRight: [1, 1.08], crestLeft: [1.22, 1], crestRight: [1.2, 1] },
} : NEW_SKATER.body === 'bought' ? {
  ...today,
  // (bought.py prints the size of each place on him: ft a sheet, across against down)
  boxes: { ...today.boxes, numberLeft: [0.655, 0.494, 0.693, 0.544], numberRight: [0.307, 0.494, 0.345, 0.544], crestLeft: [0.5785, 0.4873, 0.6085, 0.5173], crestRight: [0.3915, 0.4873, 0.4215, 0.5173] },
  armhole: 0.128,
  stretch: { crestFront: [1, 1], numberBack: [1.27, 1], name: [1.32, 1], numberLeft: [1, 1.2], numberRight: [1, 1.2], crestLeft: [1, 1.04], crestRight: [1, 1.04] },
} : {
  ...today,
  boxes: { ...today.boxes, numberLeft: [0.707, 0.482, 0.741, 0.524], numberRight: [0.259, 0.482, 0.293, 0.524] },
  // (his sweater is cut fuller: measured on the hung mesh, cm per sheet across against down)
  stretch: { crestFront: [1.5, 1], numberBack: [1.09, 1], name: [1.3, 1], numberLeft: [1, 1.1], numberRight: [1, 1.1], crestLeft: [1.24, 1], crestRight: [1.24, 1] },
}

/** His visor: clear face on, and like any curved plastic it shows itself where it turns away. */
export function newVisorMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ forceSinglePass: true, color: 0xcfe2ee, transparent: true, opacity: 0.04, roughness: 0.05, metalness: 0.4, envMapIntensity: 2.4, depthWrite: false, side: THREE.DoubleSide })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `diffuseColor.a = min(0.6, diffuseColor.a + 0.55 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.5));
#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'new-visor-v1'
  return m
}

export interface NewSkaterTex { clothesN: THREE.Texture; clothesR: THREE.Texture; gearD: THREE.Texture; gearN: THREE.Texture; gearR: THREE.Texture; gearM: THREE.Texture; faceD: THREE.Texture; faceM: THREE.Texture; faces: Faces }
/** The faces as one table the vertex shader reads: a row block per face, points then normals. */
export interface Faces { tex: THREE.DataTexture; n: number; start: number; count: number }
const FACE_ROW = 1024
export function faceTable(f: NewSkaterFile['faces']): Faces {
  const texels = f.n * 2 * f.count, h = Math.max(1, Math.ceil(texels / FACE_ROW)), data = new Uint16Array(h * FACE_ROW * 4)
  data.set(f.moves)
  const tex = new THREE.DataTexture(data, FACE_ROW, h, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.needsUpdate = true
  return { tex, n: f.n, start: f.start, count: f.count }
}
export interface NewSkaterAssets {
  template: AthleteTemplate
  tex: NewSkaterTex | null
  /** He wears today's helmet: that group is drawn with today's gear and visor materials. */
  todaysHelmet: boolean
  /** He is the whole bought model: drawn with his own materials (wholeSkater.ts). */
  whole?: WholeTex
  /** The same man in today's goalie gear. */
  goalie?: AthleteTemplate
  /** His head on today's man in a suit (wholeCoach.ts). */
  coach?: AthleteTemplate
}

async function picture(url: string, srgb: boolean, sharp = 8): Promise<THREE.Texture> {
  const img = await new THREE.ImageLoader().loadAsync(url)
  let image: HTMLImageElement | HTMLCanvasElement = img
  // (all are built for 2048; the six faces share one that is half as wide again)
  const part = NEW_SKATER.maps / 2048
  if (part < 1) {
    image = document.createElement('canvas')
    image.width = Math.round(img.width * part)
    image.height = Math.round(img.height * part)
    const ctx = image.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, image.width, image.height)
  }
  const t = new THREE.Texture(image)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = sharp
  t.needsUpdate = true
  return t
}

/** Null when the switch is off or his files were never built here. */
export async function loadNewSkater(today: AthleteTemplate, url: (file: string) => Promise<string | null>, goalie: AthleteTemplate | null = null, suit: AthleteTemplate | null = null): Promise<NewSkaterAssets | null> {
  if (!NEW_SKATER.on) return null
  try {
    if (NEW_SKATER.body === 'whole') {
      const urls = await Promise.all(WHOLE_FILES.map(url))
      if (urls.slice(0, 7).some((u) => !u)) return null // (without his hung sleeves he wears the plain ones)
      const [bufs, [cloth, clothN, gearD, gearN, gearR, gearM]] = await Promise.all([Promise.all([urls[0]!, urls[7]].map((u) => (u ? fetch(u).then((r) => r.arrayBuffer()) : null))), Promise.all(urls.slice(1, 7).map((u, i) => picture(u!, i === 2, 16)))])
      for (const u of urls) if (u?.startsWith('blob:')) URL.revokeObjectURL(u)
      const template = wholeTemplate(bufs[0]!, today, bufs[1] ? readSleeves(bufs[1]) : undefined)
      return { template, ...(goalie && NEW_SKATER.goalies ? { goalie: wholeGoalie(template, goalie) } : {}), ...(suit ? { coach: wholeCoach(template, suit) } : {}), todaysHelmet: false, tex: null, whole: { cloth: cloth!, clothN: clothN!, gearD: gearD!, gearN: gearN!, gearR: gearR!, gearM: gearM! } }
    }
    const kit = NEW_SKATER.body === 'bought' ? 'cgt' : 'new'
    const urls = await Promise.all(['skater.bin', 'cloth_n.png', 'cloth_r.png', 'gear_d.png', 'gear_n.png', 'gear_r.png', 'gear_m.png', 'face_d.png', 'face_m.png'].map((f) => url(`${kit}_${f}`)))
    if (urls.some((u) => !u)) return null
    const [file, clothesN, clothesR, gearD, gearN, gearR, gearM, faceD, faceM] = await Promise.all([
      fetch(urls[0]!).then((r) => r.arrayBuffer()).then(readNewSkater),
      ...urls.slice(1).map((u, i) => picture(u!, i === 2 || i === 6)),
    ] as [Promise<NewSkaterFile>, ...Array<Promise<THREE.Texture>>])
    const template = newTemplate(file, today)
    return { template, todaysHelmet: helmetOf(today).helmet.length > 0, tex: { clothesN: clothesN!, clothesR: clothesR!, gearD: gearD!, gearN: gearN!, gearR: gearR!, gearM: gearM!, faceD: faceD!, faceM: faceM!, faces: faceTable(file.faces) } }
  } catch (e) {
    console.warn('[render3d] new skater not loaded, today\'s plays', e)
    return null
  }
}

/** Little light reaches the bottom of a fold or the inside of a glove (`open`: how open the place is). */
const SHADE = `
  reflectedLight.indirectDiffuse *= OPEN;
  reflectedLight.indirectSpecular *= OPEN * OPEN;
  reflectedLight.directSpecular *= mix(0.4, 1.0, OPEN);`

/** The collar's knit: straight ribs across the band, evenly spaced round the neck (bought.py lays the band in the sheet's
 *  collar ring by distance round the opening, so equal angles are equal lengths of band). */
const COLLAR = `
  {
    vec2 q = vec2(abs(vNormalMapUv.x - 0.5) / 0.036, (0.492 - vNormalMapUv.y) / 0.058);
    float ring = length(q);
    if (ring < 0.985 && ring > 0.7) {
      diffuseColor.rgb /= 1.0 + (kitTex.b * 2.0 - 1.0) * uKitDetail;
      float a = atan(q.x, q.y) * 68.0, w = fwidth(a), seen = uKitDetail * smoothstep(2.6, 0.9, w);
      kitTex = vec4(0.5); kitBump = 0.0; kitSlope = vec2(0.0); kitRough = 0.9;
      kitEdge = normalize(vec2(sign(vNormalMapUv.x - 0.5) * q.y / 0.036, q.x / 0.058) + 1e-6) * sin(a) * 0.55 * seen;
      diffuseColor.rgb *= 1.0 - 0.17 * (0.5 - 0.5 * cos(a)) * seen;
    }
  }`

/** His cloth: today's cloth shader, with the shade of his own folds (uv1 = the place on the sheet). */
export function shadeCloth(m: THREE.MeshStandardMaterial, r: THREE.Texture): THREE.MeshStandardMaterial {
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  m.normalScale.setScalar(1)
  m.onBeforeCompile = (shader, gl) => {
    prev(shader, gl)
    shader.uniforms.tShade = { value: r }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tShade;\nfloat kitOpen = 1.0;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  kitOpen = texture2D(tShade, vNormalMapUv).r;\n  diffuseColor.rgb *= mix(0.72, 1.0, kitOpen);' + COLLAR)
      .replace('#include <aomap_fragment>', SHADE.replaceAll('OPEN', 'kitOpen'))
  }
  m.customProgramCacheKey = () => key() + '|new2'
  return m
}

/** Natural hair, light to dark (linear), and how common each is among 16 men. */
const HAIR: ReadonlyArray<readonly [number, number, number, number]> = [[0.20, 0.115, 0.05, 2], [0.115, 0.045, 0.016, 1], [0.062, 0.034, 0.018, 4], [0.030, 0.019, 0.012, 6], [0.010, 0.008, 0.007, 3]]
/** Blue, grey, green, brown, dark brown (linear): the last two for darker skin and hair. */
const EYES: ReadonlyArray<readonly [number, number, number]> = [[0.10, 0.20, 0.32], [0.17, 0.22, 0.24], [0.12, 0.17, 0.08], [0.17, 0.080, 0.030], [0.085, 0.038, 0.017]]
/** The faces with African features, for the darkest tones. */
const DARK_FACES = [3, 4]

/** Which face (0 = the one in the mesh) and hair a player has: his own for good, from his id and skin tone. */
export function faceOf(id: string, tone: number, faces: number): { face: number; hair: readonly [number, number, number]; eye: readonly [number, number, number] } {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = (h ^ (h >>> 13)) >>> 0
  const all = Array.from({ length: faces + 1 }, (_, i) => i), dark = all.filter((i) => DARK_FACES.includes(i)), light = all.filter((i) => !DARK_FACES.includes(i))
  const set = tone >= 6 && dark.length ? dark : light, face = set[h % set.length]!
  let roll = (h >>> 8) % 16
  const pick = tone >= 5 ? HAIR[HAIR.length - 1]! : HAIR.find((q) => (roll -= q[3]) < 0)!
  return { face, hair: [pick[0], pick[1], pick[2]], eye: EYES[tone >= 4 || pick[0] < 0.02 ? 3 + ((h >>> 14) & 1) : (h >>> 14) % 4]! }
}

/** Give the man in this slot his own face; does nothing on today's gear. */
export function wearFace(rig: { mesh: { material: THREE.Material | THREE.Material[] } }, id: string, tone: number): void {
  const u = (Array.isArray(rig.mesh.material) ? rig.mesh.material[1] : undefined)?.userData as { uFace?: { value: number }; uHair?: { value: THREE.Vector3 }; uEye?: { value: THREE.Vector3 }; faces?: number } | undefined
  if (!u?.uFace || !u.uHair) return
  const f = faceOf(id, tone, u.faces ?? 0)
  u.uFace.value = f.face
  u.uHair.value.set(...f.hair)
  u.uEye?.value.set(...f.eye)
}

/** Helmet, face, gloves, skates: one sheet, told apart by its mask (R the shell, G what the club colours, B skin). */
export function newGearMaterial(t: NewSkaterTex, accent: number, helmet: number, glove: number): THREE.MeshStandardMaterial {
  t.gearN.channel = 1
  const m = new THREE.MeshStandardMaterial({ map: t.gearD, normalMap: t.gearN, roughness: 0.5, metalness: 0 })
  const uAccent = { value: new THREE.Color(accent) }, uHelmet = { value: new THREE.Color(helmet) }, uSkin = { value: new THREE.Color(SKIN_TONES[2]) }, uGlove = { value: new THREE.Color(glove) }
  const uFace = { value: 0 }, uHair = { value: new THREE.Vector3(0.030, 0.019, 0.012) }, uEye = { value: new THREE.Vector3(...EYES[0]!) }
  Object.assign(m.userData, { uFace, uHair, uEye, uGlove, faces: t.faces.n })
  // (the masks' colours are the goalie's: carried so a kit change can set every gear material alike)
  Object.assign(m.userData, { uAccent, uHelmet, uSkin, uMask: { value: new THREE.Color() }, uMaskLine: { value: new THREE.Color() } })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uAccent, uHelmet, uSkin, uGlove, tGearR: { value: t.gearR }, tGearM: { value: t.gearM }, tFaces: { value: t.faces.tex }, tFaceD: { value: t.faceD }, tFaceM: { value: t.faceM }, uFace, uHair, uEye })
    const at = (row: number): string => `texelFetch(tFaces, ivec2((faceAt + ${row * t.faces.count}) % ${FACE_ROW}, (faceAt + ${row * t.faces.count}) / ${FACE_ROW}), 0).xyz`
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform highp sampler2D tFaces;\nuniform float uFace;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  int faceV = gl_VertexID - ${t.faces.start};
  bool faceOn = uFace > 0.5 && faceV >= 0 && faceV < ${t.faces.count};
  int faceAt = faceV + (int(uFace + 0.5) - 1) * ${2 * t.faces.count};
  if (faceOn) objectNormal += ${at(1)};`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  if (faceOn) transformed += ${at(0)};`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uHelmet; uniform vec3 uSkin; uniform vec3 uGlove; uniform vec3 uHair; uniform vec3 uEye;\nuniform sampler2D tGearR; uniform sampler2D tGearM; uniform sampler2D tFaceD; uniform sampler2D tFaceM; uniform float uFace;\nvec3 gearR = vec3(1.0, 0.5, 0.0);\nvec3 gearM = vec3(0.0);')
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    gearR = texture2D(tGearR, vMapUv).rgb;
    gearM = texture2D(tGearM, vMapUv).rgb;
    vec3 c = diffuseColor.rgb;
    // the head's quarter of the sheet: his own skin, and how much of it is under hair (six men's, three across and two up)
    float head = step(vMapUv.x, 0.5) * step(0.5, vMapUv.y), hair = 0.0;
    vec2 cell = ${t.faces.n ? '(vMapUv * 2.0 - vec2(0.0, 1.0) + vec2(mod(uFace + 0.25, 3.0) - 0.25, floor((uFace + 0.25) / 3.0))) / vec2(3.0, 2.0)' : 'vMapUv * 2.0 - vec2(0.0, 1.0)'};
    vec3 own = texture2D(tFaceD, cell).rgb, mark = texture2D(tFaceM, cell).rgb;
    // the fingers and thumb of the glove, in the club's glove colour (cloth, not a painted shell)
    float finger = step(0.4, vMapUv.x) * step(vMapUv.y, 0.5) * step(vMapUv.x, 0.9) * gearM.r;
    gearM.r -= finger;
    c = mix(c, c * uGlove * 1.25 + 0.006, finger);
    if (head > 0.5) { c = own; hair = mark.r; gearR.g = mark.g; gearM = vec3(0.0, 0.0, 1.0); }
    // his eyes: the painted iris is blue
    float iris = step(0.9, vMapUv.x) * step(vMapUv.y, 0.1) * smoothstep(0.0, 0.015, c.b - c.r);
    c = mix(c, uEye * dot(c, vec3(1.6)), iris);
    vec3 tint = c / vec3(${PAINTED_SKIN.join(', ')});
    // (red lips and cheeks show less the darker he is)
    tint = mix(vec3(dot(tint, vec3(0.3, 0.5, 0.2))), tint, mix(0.35, 0.9, smoothstep(0.03, 0.35, uSkin.g)));
    vec3 skin = tint * uSkin * mix(vec3(0.92, 1.06, 1.08), vec3(1.10, 0.97, 0.86), smoothstep(0.03, 0.35, uSkin.g));
    diffuseColor.rgb = mix(mix(mix(c, c * uHelmet * 1.25, gearM.r), c * uAccent * 1.25, gearM.g), skin, gearM.b);
    // light off the ice reaches up under the visor
    totalEmissiveRadiance += skin * max(gearM.b, head) * (1.0 - mark.b * head) * gearR.r * vec3(1.0, 1.04, 1.10) * (0.02 + 0.10 * (1.0 - smoothstep(0.02, 0.38, uSkin.g)));
    if (head > 0.5) diffuseColor.rgb = mix(mix(skin, uHair, hair), vec3(0.008), mark.b);
    diffuseColor.rgb *= mix(0.7, 1.0, gearR.r);
  }`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gearR.b;')
      .replace('#include <aomap_fragment>', SHADE.replaceAll('OPEN', 'gearR.r'))
  }
  m.customProgramCacheKey = () => `new-gear-v8-${t.faces.n}`
  return applyKitDetail(m, 'newGear')
}
