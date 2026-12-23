/**
 * The new skater (docs/SKATER-REWORK.md): our own body on today's skeleton, off by default. scripts/blender/skater/ builds
 * his mesh and maps into the git-ignored owner folder; without those files, or with the switch off, today's skater plays.
 * He borrows the joints, the clips and the settled grip, and his clothes are cut on the same sheet, so clubs, numbers,
 * the loose cloth and every animation work on him as they are.
 */
import * as THREE from 'three'
import type { AthleteTemplate, OwnerGroup, OwnerKitLayout } from './gltfAthlete'
import { BONE_NAMES, type BoneName } from './athlete'
import { applyKitDetail } from './kitDetail'
import { SKIN_TONES } from '../domain/skinTone'

export const NEW_SKATER = {
  /** Max decides (docs/SKATER-REWORK.md). Home skaters only while it is being judged. */
  on: false,
  /** Which teams' skaters wear him while he is being judged. */
  teams: ['home'] as Array<'home' | 'away'>,
  /** Longest side of his maps; 1024 for weak cards. */
  maps: 2048,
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

/** His body on today's skeleton, clips and grip. */
export function newTemplate(f: NewSkaterFile, today: AthleteTemplate): AthleteTemplate {
  const roles = new Array<string>(f.count)
  for (const g of f.groups) roles.fill(`own:${g.group}`, g.start, g.start + g.count)
  return {
    ...today,
    position: new THREE.BufferAttribute(f.position, 3),
    normal: new THREE.BufferAttribute(f.normal, 3),
    skinIndex: new THREE.BufferAttribute(f.bone, 4),
    skinWeight: new THREE.BufferAttribute(f.weight, 4),
    uvLocal: f.uv,
    roles,
    groups: f.groups,
    triangles: f.count / 3,
    fineStick: true,
  }
}

/** Where the numbers, name and crests go on the sweater (sheet, v down). */
export const newLayout = (today: OwnerKitLayout): OwnerKitLayout => ({
  ...today,
  // (his sweater is cut fuller: measured on the hung mesh, cm per sheet across against down)
  stretch: { crestFront: [1.5, 1], numberBack: [1.09, 1], name: [1.3, 1], numberLeft: [1, 1.6], numberRight: [1, 1.6], crestLeft: [1.24, 1], crestRight: [1.24, 1] },
})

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

export interface NewSkaterTex { clothesN: THREE.Texture; clothesR: THREE.Texture; gearD: THREE.Texture; gearN: THREE.Texture; gearR: THREE.Texture; gearM: THREE.Texture; faces: Faces }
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
export interface NewSkaterAssets { template: AthleteTemplate; tex: NewSkaterTex }

async function picture(url: string, srgb: boolean): Promise<THREE.Texture> {
  const img = await new THREE.ImageLoader().loadAsync(url)
  let image: HTMLImageElement | HTMLCanvasElement = img
  if (img.width > NEW_SKATER.maps) {
    image = document.createElement('canvas')
    image.width = image.height = NEW_SKATER.maps
    const ctx = image.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, NEW_SKATER.maps, NEW_SKATER.maps)
  }
  const t = new THREE.Texture(image)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/** Null when the switch is off or his files were never built here. */
export async function loadNewSkater(today: AthleteTemplate, url: (file: string) => Promise<string | null>): Promise<NewSkaterAssets | null> {
  if (!NEW_SKATER.on) return null
  try {
    const urls = await Promise.all(['new_skater.bin', 'new_cloth_n.png', 'new_cloth_r.png', 'new_gear_d.png', 'new_gear_n.png', 'new_gear_r.png', 'new_gear_m.png'].map(url))
    if (urls.some((u) => !u)) return null
    const [file, clothesN, clothesR, gearD, gearN, gearR, gearM] = await Promise.all([
      fetch(urls[0]!).then((r) => r.arrayBuffer()).then(readNewSkater),
      ...urls.slice(1).map((u, i) => picture(u!, i === 2)),
    ] as [Promise<NewSkaterFile>, ...Array<Promise<THREE.Texture>>])
    return { template: newTemplate(file, today), tex: { clothesN: clothesN!, clothesR: clothesR!, gearD: gearD!, gearN: gearN!, gearR: gearR!, gearM: gearM!, faces: faceTable(file.faces) } }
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

/** His cloth: today's cloth shader, with the shade of his own folds (uv1 = the place on the sheet). */
export function shadeCloth(m: THREE.MeshStandardMaterial, r: THREE.Texture): THREE.MeshStandardMaterial {
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  m.normalScale.setScalar(1)
  m.onBeforeCompile = (shader, gl) => {
    prev(shader, gl)
    shader.uniforms.tShade = { value: r }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tShade;\nfloat kitOpen = 1.0;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  kitOpen = texture2D(tShade, vNormalMapUv).r;\n  diffuseColor.rgb *= mix(0.72, 1.0, kitOpen);')
      .replace('#include <aomap_fragment>', SHADE.replaceAll('OPEN', 'kitOpen'))
  }
  m.customProgramCacheKey = () => key() + '|new'
  return m
}

/** Natural hair, light to dark (linear), and how common each is among 16 men. */
const HAIR: ReadonlyArray<readonly [number, number, number, number]> = [[0.20, 0.115, 0.05, 2], [0.115, 0.045, 0.016, 1], [0.062, 0.034, 0.018, 4], [0.030, 0.019, 0.012, 6], [0.010, 0.008, 0.007, 3]]
/** Blue, grey, green, brown, dark brown (linear): the last two for darker skin and hair. */
const EYES: ReadonlyArray<readonly [number, number, number]> = [[0.10, 0.20, 0.32], [0.17, 0.22, 0.24], [0.12, 0.17, 0.08], [0.13, 0.060, 0.022], [0.055, 0.024, 0.011]]
/** The face with African features, for the darkest tones. */
const DARK_FACE = 3

/** Which face (0 = the one in the mesh) and hair a player has: his own for good, from his id and skin tone. */
export function faceOf(id: string, tone: number, faces: number): { face: number; hair: readonly [number, number, number]; eye: readonly [number, number, number] } {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = (h ^ (h >>> 13)) >>> 0
  const light = Array.from({ length: faces + 1 }, (_, i) => i).filter((i) => i !== DARK_FACE)
  const face = tone >= 6 && faces >= DARK_FACE ? DARK_FACE : light[h % light.length]!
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
export function newGearMaterial(t: NewSkaterTex, accent: number, helmet: number): THREE.MeshStandardMaterial {
  t.gearN.channel = 1
  const m = new THREE.MeshStandardMaterial({ map: t.gearD, normalMap: t.gearN, roughness: 0.5, metalness: 0 })
  const uAccent = { value: new THREE.Color(accent) }, uHelmet = { value: new THREE.Color(helmet) }, uSkin = { value: new THREE.Color(SKIN_TONES[2]) }
  const uFace = { value: 0 }, uHair = { value: new THREE.Vector3(0.030, 0.019, 0.012) }, uEye = { value: new THREE.Vector3(...EYES[0]!) }
  Object.assign(m.userData, { uFace, uHair, uEye, faces: t.faces.n })
  // (the masks' colours are the goalie's: carried so a kit change can set every gear material alike)
  Object.assign(m.userData, { uAccent, uHelmet, uSkin, uMask: { value: new THREE.Color() }, uMaskLine: { value: new THREE.Color() } })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uAccent, uHelmet, uSkin, tGearR: { value: t.gearR }, tGearM: { value: t.gearM }, tFaces: { value: t.faces.tex }, uFace, uHair, uEye })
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
      .replace('#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uHelmet; uniform vec3 uSkin; uniform vec3 uHair; uniform vec3 uEye;\nuniform sampler2D tGearR; uniform sampler2D tGearM;\nvec3 gearR = vec3(1.0, 0.5, 0.0);\nvec3 gearM = vec3(0.0);')
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    gearR = texture2D(tGearR, vMapUv).rgb;
    gearM = texture2D(tGearM, vMapUv).rgb;
    vec3 c = diffuseColor.rgb;
    // (on the head's quarter of the sheet, what is not skin is hair)
    float head = step(vMapUv.x, 0.5) * step(0.5, vMapUv.y), hair = head * (1.0 - gearM.b);
    // his eyes: the painted iris is blue
    float iris = step(0.9, vMapUv.x) * step(vMapUv.y, 0.1) * smoothstep(0.0, 0.05, c.b - c.r);
    c = mix(c, uEye * dot(c, vec3(1.6)), iris);
    vec3 tint = max(c - vec3(0.030, 0.019, 0.012) * hair, 0.0) / vec3(${PAINTED_SKIN.join(', ')});
    // (red lips and cheeks show less the darker he is)
    tint = mix(vec3(dot(tint, vec3(0.3, 0.5, 0.2))), tint, mix(0.35, 0.9, smoothstep(0.03, 0.35, uSkin.g)));
    vec3 skin = tint * uSkin * mix(vec3(0.92, 1.06, 1.08), vec3(1.05, 0.98, 0.92), smoothstep(0.03, 0.35, uSkin.g));
    diffuseColor.rgb = mix(mix(mix(c, c * uHelmet * 1.25, gearM.r), c * uAccent * 1.25, gearM.g), skin, gearM.b);
    // light off the ice reaches up under the visor
    totalEmissiveRadiance += skin * max(gearM.b, head) * gearR.r * vec3(0.9, 1.12, 1.25) * (0.02 + 0.10 * (1.0 - smoothstep(0.02, 0.38, uSkin.g)));
    if (head > 0.5) diffuseColor.rgb = skin + uHair * hair;
    diffuseColor.rgb *= mix(0.7, 1.0, gearR.r);
  }`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gearR.b;')
      .replace('#include <aomap_fragment>', SHADE.replaceAll('OPEN', 'gearR.r'))
  }
  m.customProgramCacheKey = () => 'new-gear-v3'
  return applyKitDetail(m, 'newGear')
}
