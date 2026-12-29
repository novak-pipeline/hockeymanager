/**
 * Hair with body, for a man without his helmet: thin layers over the scalp he already has, each let through where a hair stands.
 * Six kinds, picked by the hair on his portrait; the hairline over his brow is read off the portrait too (scripts/faces/hairline.py).
 * Made in memory from the loaded head; nothing of it is written anywhere. The Cup scenes' heads (cup/heads.ts) wear it.
 */
import * as THREE from 'three'
import type { FaceHair, ManFace } from './manFace'
import { HAIR_CUTS, type Beard, type HairColour, type ManLook } from '../domain/manLook'
import { FACE_CORNERS, FACE_ROW } from './manFace'

export const HAIR_KINDS = HAIR_CUTS
export type HairKind = (typeof HAIR_KINDS)[number]

/** How each kind stands and lies (ft): `top`/`side` off the skull, `lie` = how far its tips hang along it on the crown and at the sides, `curl` 0..1, `dense` = share of the skull covered at the roots. */
interface Cut { top: number; side: number; lie: [number, number]; curl: number; dense: number }
export const CUTS: Record<HairKind, Cut> = {
  shaved: { top: 0.003, side: 0.003, lie: [0, 0], curl: 0, dense: 0 },
  buzz: { top: 0.011, side: 0.005, lie: [0.004, 0.004], curl: 0, dense: 1.06 },
  short: { top: 0.05, side: 0.02, lie: [0.05, 0.02], curl: 0, dense: 1.06 },
  curly: { top: 0.07, side: 0.042, lie: [0.012, 0.02], curl: 1, dense: 1.06 },
  medium: { top: 0.028, side: 0.016, lie: [0.13, 0.15], curl: 0, dense: 1.06 },
  long: { top: 0.034, side: 0.022, lie: [0.16, 0.32], curl: 0.15, dense: 1.06 },
}

/** Where the hair ends on the back of his neck (ft, rest pose): a clipped neck is bare to the ears' lower edge. */
const NAPE_LINE: Record<HairKind, number> = { shaved: 5.62, buzz: 5.62, short: 5.6, curly: 5.58, medium: 5.55, long: 5.46 }

/** The hairline over his brow: its height (ft, rest pose) at these places across it, his right to his left. */
export const LINE_X = [-0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2] as const
export const PLAIN_LINE: readonly number[] = LINE_X.map((x) => 6.035 - 0.05 * THREE.MathUtils.smoothstep(Math.abs(x), 0.08, 0.2))

/** Above this the round of the skull hides from the front whatever grows behind the line: a man with thin hair on top would look bald. */
const HIGHEST = 6.075

/** What a head with layers on it is made from (cup/heads.ts skinOf). `from` = each point's place among the mesh's own corners. */
export interface HairSkin { pos: Float32Array; nor: Float32Array; bone: Uint16Array; weight: Float32Array; tris: Uint32Array; from: Uint32Array }
const LAYERS = 16, BEARD = 4

export function hairGeometry(s: HairSkin): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], bone: number[] = [], weight: number[] = [], shell: number[] = [], corners: number[] = [], index: number[] = []
  const P = (v: number): THREE.Vector3 => new THREE.Vector3().fromArray(s.pos, v * 3), N = (v: number): THREE.Vector3 => new THREE.Vector3().fromArray(s.nor, v * 3)
  const lay = (keep: (x: number, y: number, z: number) => boolean, layers: number, beard: 0 | 1): void => {
    // (his skull has few and large faces: each is cut in four, its new points lifted onto the round between their neighbours)
    const pts: Array<{ p: THREE.Vector3; n: THREE.Vector3; a: number; b: number }> = [], at = new Map<string, number>(), tris: number[] = []
    const point = (a: number, b: number): number => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`, had = at.get(key)
      if (had !== undefined) return had
      const pa = P(a), pb = P(b), na = N(a), nb = N(b), p = pa.clone().add(pb).multiplyScalar(0.5), n = na.clone().add(nb).normalize()
      if (a !== b) { const d = pb.clone().sub(pa); p.addScaledVector(na, -d.dot(na) / 8).addScaledVector(nb, d.dot(nb) / 8) }
      pts.push({ p, n, a, b }); at.set(key, pts.length - 1)
      return pts.length - 1
    }
    for (let i = 0; i < s.tris.length; i += 3) {
      const [a, b, c] = [s.tris[i]!, s.tris[i + 1]!, s.tris[i + 2]!]
      if (![a, b, c].some((v) => keep(s.pos[v * 3]!, s.pos[v * 3 + 1]!, s.pos[v * 3 + 2]!))) continue
      const A = point(a, a), B = point(b, b), C = point(c, c), ab = point(a, b), bc = point(b, c), ca = point(c, a)
      tris.push(A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca)
    }
    for (let l = 0; l < layers; l++) {
      const first = pos.length / 3
      for (const q of pts) {
        pos.push(q.p.x, q.p.y, q.p.z); nor.push(q.n.x, q.n.y, q.n.z)
        for (let j = 0; j < 4; j++) { bone.push(s.bone[q.a * 4 + j]!); weight.push(s.weight[q.a * 4 + j]!) }
        shell.push(l / (layers - 1), beard); corners.push(s.from[q.a]!, s.from[q.b]!)
      }
      for (const v of tris) index.push(first + v)
    }
  }
  lay((_x, y, z) => y > 5.86 || (z < 0.09 && y > 5.44), LAYERS, 0)
  lay((_x, y, z) => y < 5.82 && y > 5.34 && z > -0.1, BEARD, 1)
  const g = new THREE.BufferGeometry(), f = (k: string, a: number[], n: number): void => { g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)) }
  f('position', pos, 3); f('normal', nor, 3); f('skinWeight', weight, 4); f('shell', shell, 2); f('corners', corners, 2)
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(bone), 4))
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1))
  return g
}

/** The part of it that a helmet or a cap leaves to be seen (no hair above `top`, the material's uTop; all of the beard): the same points, far fewer faces to draw. */
export function hairBelow(g: THREE.BufferGeometry, top: number): THREE.BufferGeometry {
  const at = g.getAttribute('position'), shell = g.getAttribute('shell'), all = g.index!.array, index: number[] = []
  for (let i = 0; i < all.length; i += 3) if (shell.getY(all[i]!) > 0.5 || Math.min(at.getY(all[i]!), at.getY(all[i + 1]!), at.getY(all[i + 2]!)) <= top) index.push(all[i]!, all[i + 1]!, all[i + 2]!)
  const out = new THREE.BufferGeometry()
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a)
  out.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1))
  return out
}

export interface HairUniforms { uHair: { value: THREE.Color }; /** The hair over his ears, and how much of it (w): grey comes there first. */ uSide: { value: THREE.Vector4 }; uCut: { value: THREE.Vector4 }; uCurl: { value: THREE.Vector2 }; uLine: { value: number[] }; uBeard: { value: THREE.Vector4 }; uTop: { value: number }; uCrown: { value: number }; /** How bare the top of his head is; the ring round it stays. */ uBald: { value: number }; /** Where it ends on his neck. */ uNape: { value: number }; uBent: { value: number }; uBentFrom: { value: number }; tBend: { value: THREE.Texture | null }; /** 0..1: grey, from the temples and the chin up. */ uGrey: { value: number }; /** 0..1 of cup/heads.ts smiling(): his beard goes with his mouth. */ uSmile: { value: number } }

/** The words of a mod's looks.json as colours (sRGB). */
export const HAIR_HEX: Record<HairColour, number> = { black: 0x17110d, 'dark brown': 0x2a1a10, brown: 0x4a311c, 'light brown': 0x704d31, blond: 0xab8357, red: 0x70422a, grey: 0x86827b }
/** How much hair his jaw, chin and lip carry (0 to 1), and how long it is (1 = a beard of some weeks). */
export type BeardCut = readonly [jaw: number, chin: number, lip: number, long: number]
export const BEARD_CUTS: Record<Beard, BeardCut> = { none: [0, 0, 0, 1], stubble: [0.36, 0.4, 0.4, 0.35], moustache: [0, 0, 0.95, 1], goatee: [0, 0.92, 0.88, 1.1], short: [0.82, 0.88, 0.85, 0.9], full: [1, 1, 1, 1.9] }

/** How much beard grows at a place of his head at rest; `k` = a BeardCut. The hair in layers and the shade on his skin (wholeSkater.ts) both ask it. */
export const BEARD_GLSL = `// (a fair man's beard is darker and redder than the hair on his head: in one colour with it, it looks painted on)
vec3 beardColour(vec3 hair) { return hair * mix(vec3(1.0), vec3(0.74, 0.55, 0.62), smoothstep(0.05, 0.2, hair.g) * smoothstep(1.15, 1.6, hair.r / max(hair.b, 0.01))); }
float beardHere(vec3 p, vec4 k) {
  float a = abs(p.x), top = mix(5.53, 5.76, smoothstep(0.235, 0.03, p.z));
  // (no two cheeks grow to one line: the edge wanders and thins out over a finger's breadth)
  float stray = sin(p.x * 61.0 + p.z * 37.0) * sin(p.y * 83.0 + p.x * 29.0) + 0.6 * sin(p.x * 143.0 - p.z * 97.0) * sin(p.y * 171.0 + p.z * 53.0);
  float jaw = smoothstep(top + 0.045, top - 0.06, p.y + 0.011 * stray) * smoothstep(5.36, 5.42, p.y) * smoothstep(-0.05, 0.0, p.z) * mix(k.x, k.y, smoothstep(0.14, 0.1, a) * smoothstep(0.1, 0.16, p.z));
  // (from under the nose out and a little down past the corners of the mouth, thinner in the groove and running out to nothing)
  float up = 5.648 - 2.3 * a * a, low = 5.59 - 2.2 * a * a;
  float lip = smoothstep(low - 0.008, low + 0.012, p.y) * smoothstep(up + 0.01, up - 0.022, p.y) * smoothstep(0.158, 0.085, a) * mix(0.55, 1.0, smoothstep(0.0, 0.018, a)) * smoothstep(0.19, 0.25, p.z) * k.z;
  float side = smoothstep(0.085, 0.12, a) * smoothstep(0.185, 0.13, a) * smoothstep(5.62, 5.57, p.y) * smoothstep(0.18, 0.22, p.z) * min(k.y, k.z);
  return max(jaw, max(lip, side)) * smoothstep(0.85, 1.15, length(vec2(a / 0.112, (p.y - 5.566) / 0.032)));
}`

/** What a mod says of the man who wears this gear, on the skin under his helmet too: his beard, and the hair that comes out at his neck. Null = nothing said. */
export interface LookUniforms { uLookHair: { value: THREE.Color }; uLookBeard: { value: THREE.Vector4 }; uLookNape: { value: number } }
export const lookUniforms = (): LookUniforms => ({ uLookHair: { value: new THREE.Color(HAIR_HEX['dark brown']) }, uLookBeard: { value: new THREE.Vector4(0, 0, 0, 1) }, uLookNape: { value: 0 } })
/** How far down his neck each kind of hair reaches (0 = none to see). */
const NAPE: Record<HairKind, number> = { shaved: 0, buzz: 0.35, short: 0.6, curly: 0.8, medium: 1, long: 1.3 }
/** `colour` = his hair's when the mod does not say it. */
export function putLook(gear: THREE.Material | undefined, look: ManLook | null | undefined, colour?: number): void {
  const u = gear?.userData.lookOn as LookUniforms | undefined
  if (!gear || !u) return
  gear.userData.look = look ?? null
  u.uLookBeard.value.set(...BEARD_CUTS[look?.beard ?? 'none'])
  u.uLookNape.value = look?.cut ? NAPE[look.cut] : 0
  if (look?.hair) u.uLookHair.value.setHex(HAIR_HEX[look.hair])
  else if (colour !== undefined) u.uLookHair.value.setHex(colour)
}

/** Puts a kind of hair on; `scale` 1 = as the kind is cut. */
export function cutHair(u: HairUniforms, kind: HairKind, scale = 1): void {
  const c = CUTS[kind]
  u.uCut.value.set(c.top * scale, c.side * scale, c.lie[0] * scale, c.lie[1] * scale)
  u.uCurl.value.set(c.curl, c.dense)
  u.uSide.value.w = 0
  u.uBald.value = 0
  u.uNape.value = NAPE_LINE[kind]
}

/** The hair of a man with a face of his own: as his portrait has it. */
export function hairLike(u: HairUniforms, face: ManFace, from: number): void {
  const h: FaceHair | undefined = face.hair
  u.uBent.value = 1; u.uBentFrom.value = from; u.tBend.value = face.shape; u.uBeard.value.set(0, 0, 0, 1)
  if (!h) return
  u.uHair.value.setRGB(...h.colour)
  const kind = h.kind ?? (h.long < 0.1 ? 'shaved' : h.long < 0.3 ? 'buzz' : h.long < 1 ? 'short' : 'medium')
  // (a crew cut is a short cut with half of it gone)
  cutHair(u, kind, kind === 'short' && h.long < 0.5 ? 0.55 : 1)
  u.uBald.value = h.bald ?? 0
  if (h.side) u.uSide.value.set(...h.side, 1)
  u.uLine.value = h.line?.length === LINE_X.length ? h.line.map((y) => Math.min(y, HIGHEST)) : [...PLAIN_LINE]
}

export function hairCloth(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide, transparent: true, forceSinglePass: true })
  // (the layers are drawn from the skull out, so each may lie half clear over the one below: soft ends, soft edges)
  const u: HairUniforms = { uHair: { value: new THREE.Color() }, uSide: { value: new THREE.Vector4() }, uCut: { value: new THREE.Vector4() }, uCurl: { value: new THREE.Vector2(0, 1) }, uLine: { value: [...PLAIN_LINE] }, uBeard: { value: new THREE.Vector4(0.6, 0.6, 0.6, 1) }, uTop: { value: 9 }, uCrown: { value: 1 }, uBald: { value: 0 }, uNape: { value: 5.6 }, uBent: { value: 0 }, uBentFrom: { value: 0 }, tBend: { value: null }, uGrey: { value: 0 }, uSmile: { value: 0 } }
  cutHair(u, 'short')
  Object.assign(m.userData, u)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 shell; attribute vec2 corners; uniform vec4 uCut; uniform vec4 uBeard; uniform float uSmile; uniform float uBent; uniform float uBentFrom; uniform highp sampler2D tBend; varying vec3 vSkin; varying vec2 vShell;
vec3 bend(float corner) { int k = int(corner - uBentFrom + 0.5) * 2; return k < 0 || k >= ${FACE_CORNERS * 2} ? vec3(0.0) : texelFetch(tBend, ivec2(k % ${FACE_ROW}, k / ${FACE_ROW}), 0).xyz; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vSkin = position; vShell = shell;
    if (uBent > 0.5) transformed += 0.5 * (bend(corners.x) + bend(corners.y));
    vec3 n = normalize(normal);
    if (shell.y > 0.5 && uSmile > 0.0) {
      float a = abs(position.x), f = smoothstep(0.12, 0.24, position.z); vec2 c = vec2((a - 0.105) / 0.045, (position.y - 5.5685) / 0.042), h = vec2((a - 0.15) / 0.055, (position.y - 5.675) / 0.05);
      float corner = exp(-dot(c, c)) * f, cheek = exp(-dot(h, h)) * f;
      transformed += 0.8 * uSmile * vec3(sign(position.x) * (0.016 * corner + 0.008 * cheek), 0.026 * corner + 0.016 * cheek, 0.013 * cheek - 0.01 * corner);
    }
    if (shell.y > 0.5) transformed += n * (0.004 + 0.0144 * uBeard.w * shell.x);
    else {
      float up = smoothstep(5.86, 6.06, position.y), f = shell.x, a = abs(position.x);
      // it lies back on the crown and down at the sides; long hair hangs clear of the ear and of the neck
      vec3 way = normalize(mix(vec3(0.0, -1.0, mix(-0.55, -0.1, smoothstep(0.0, -0.25, position.z))), vec3(0.0, -0.22, -1.0), up));
      vec3 along = way - n * dot(way, n) * mix(0.88, 1.0, up);
      float lie = mix(uCut.w, uCut.z, up), clear_ = smoothstep(0.05, 0.14, uCut.w) * smoothstep(0.17, 0.24, a) * smoothstep(0.12, 0.0, position.z) * 0.018;
      transformed += n * (0.003 + mix(uCut.y, uCut.x, up) * f + clear_ * f) + along * lie * f * f;
    }
  }`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uHair; uniform vec4 uSide; uniform vec2 uCurl; uniform vec4 uCut; uniform float uLine[${LINE_X.length}]; uniform vec4 uBeard; uniform float uTop; uniform float uCrown; uniform float uBald; uniform float uNape; uniform float uGrey; varying vec3 vSkin; varying vec2 vShell; float gloss = 0.3;
float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float soft3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float browLine(float x) { float t = clamp((x + 0.2) / 0.05, 0.0, ${LINE_X.length - 1}.0); int i = min(int(t), ${LINE_X.length - 2}); return mix(uLine[i], uLine[i + 1], smoothstep(0.0, 1.0, t - float(i))); }
// how much hair grows here; room: how long it is allowed to be: next to the hairline it starts short
float hairHere(vec3 p, out float room) {
  float a = abs(p.x), z = p.z;
  // the hairline: over the brow as his is, back at the temples as far as it has gone, down before the ear, round it, down to the neck
  float gone = clamp((browLine(sign(p.x) * 0.18) - 5.995) / 0.1, 0.0, 1.0) * 0.1;
  float line = browLine(p.x);
  line = mix(line, 5.76, smoothstep(0.165 - gone, 0.03 - gone * 0.8, z)); line = mix(line, 5.86, smoothstep(0.0, -0.03, z)); line = mix(line, uNape, smoothstep(-0.11, -0.17, z));
  // (it thins out over a finger's breadth, half of it where his picture has the line: an edge is a wig)
  // (clipped short, his scalp shows through along the line)
  float clip_ = 1.0 - smoothstep(0.012, 0.03, uCut.x);
  float k = smoothstep(line - mix(0.06, 0.035, clip_), line + mix(0.04, 0.06, clip_), p.y + 0.014 * (soft3(p * 45.0) - 0.5) + 0.016 * (soft3(p * vec3(230.0, 90.0, 120.0)) - 0.5));
  float ear = length((vec3(a, p.y, z) - vec3(0.295, 5.735, -0.075)) * vec3(0.7, 1.0, 1.0));
  room = -0.12 + 1.12 * smoothstep(-0.035, 0.05, p.y - line + 0.03 * (soft3(p * 70.0) - 0.5)) * smoothstep(0.08, 0.15, ear);
  // (bald: a ring from ear to ear round the back, thinning out upwards)
  float ring = smoothstep(5.9, 5.99, p.y - 0.03 * smoothstep(-0.05, -0.3, z) + 0.03 * (soft3(p * 38.0) - 0.5));
  k *= 1.0 - uBald * ring; room = mix(room, min(room, 0.45), uBald * smoothstep(5.8, 5.92, p.y));
  return k * smoothstep(0.07, 0.115, ear);
}
${BEARD_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
  { bool beard = vShell.y > 0.5;
    if (vSkin.y > uTop && !beard) discard;
    float room = 1.0, here = beard ? beardHere(vSkin, uBeard) : hairHere(vSkin, room) * uCrown * uCurl.y;
    // (one cell, one hair: drawn out along the way it lies; clumps where it is wet)
    vec3 q = beard ? vSkin * vec3(330.0, 210.0, 330.0) : vSkin * mix(vec3(190.0, 80.0, 60.0), vec3(170.0), uCurl.x);
    float far_ = smoothstep(0.35, 1.3, max(length(dFdx(q)), length(dFdy(q)))), one = mix(hash3(floor(q)), 0.5, 0.7 * far_), clump = soft3(beard ? vSkin * 40.0 : mix(vSkin * vec3(60.0, 26.0, 16.0), vSkin * 34.0 + vShell.x * vec3(1.9, 2.6, 2.2), uCurl.x));
    // (on the back and the sides it hangs: hairs and locks run down there, or the back of his head is felt)
    float hang = beard ? 0.0 : (1.0 - uCurl.x) * (1.0 - smoothstep(5.94, 6.1, vSkin.y + 0.05 * (soft3(vSkin * 30.0) - 0.5)));
    vec3 down = vSkin * vec3(420.0, 46.0, 420.0); down.xz += 9.0 * (soft3(vSkin * vec3(16.0, 11.0, 16.0)) - 0.5);
    if (hang > 0.0) { one = mix(one, mix(hash3(floor(down)), 0.5, 0.7 * smoothstep(0.35, 1.3, max(length(dFdx(down.xz)), length(dFdy(down.xz))))), hang); clump = mix(clump, soft3(down * vec3(0.2, 0.24, 0.2)), hang); }
    // a curl is a lump with a turn in it: it stands as high as the lump does
    float turn = 0.5 + 0.5 * sin(clump * 26.0 + soft3(vSkin * 90.0) * 5.0), high = mix(0.35 * vShell.x * (1.0 - clump), vShell.x * smoothstep(0.75, 0.2, clump) * 1.1, uCurl.x);
    float want = 1.0 - here * (beard ? 0.96 - 0.55 * vShell.x : 1.06 - 0.8 * vShell.x * vShell.x * (1.0 - 0.6 * uCurl.x) - high);
    // (at the line itself no single hair stands out: a cell of it is a step)
    if (!beard) one = mix(0.5, one, smoothstep(0.35, 0.95, here));
    float edge_ = mix(0.4, 0.12, smoothstep(0.3, 0.95, here));
    // (a beard: shadow on the skin first, single hairs over it near by, and from afar as much as the hairs would cover: a hard step there is bald patches)
    float cover = beard ? (vShell.x < 0.03 ? here * 0.8 : mix(smoothstep(want - 0.1, want + 0.1, one), clamp(1.0 - want, 0.0, 1.0), far_)) : vShell.x < 0.03 ? here * here * (3.0 - 2.0 * here) * 0.96 : smoothstep(want - edge_, want + edge_, one) * smoothstep(0.1, 0.95, here) * smoothstep(room + 0.12, room - 0.04, vShell.x + 0.2 * (clump - 0.5));
    if (here < 0.03 || cover < 0.04) discard;
    diffuseColor.a = min(cover, 1.0);
    // (locks: some catch the light, some lie in the shade of the next)
    float lock_ = mix(mix(soft3(vSkin * vec3(110.0, 30.0, 14.0)), soft3(down * vec3(0.32, 0.2, 0.32) + 7.0), hang), turn, uCurl.x);
    // his colours as his picture has them: over his ears he may be greyer than on top
    vec3 now_ = mix(uHair, uSide.rgb, uSide.w * smoothstep(0.17, 0.25, abs(vSkin.x) + 0.6 * max(0.0, 5.95 - vSkin.y) + 0.05 * (clump - 0.5)));
    const vec3 LUM = vec3(0.2126, 0.7152, 0.0722); float light_ = dot(now_, LUM), was_ = dot(uHair, LUM);
    gloss = 0.04 + mix(0.7, 1.5, smoothstep(0.01, 0.15, now_.g)) * lock_ * lock_ * (0.4 + 0.6 * one);
    // and what the years since have added. What is grey in the picture is not greyed a second time
    float had = clamp((light_ - was_) / max(0.29 - was_, 0.02), 0.0, 1.0), gone = uGrey * (1.0 - had) * mix(mix(0.03 + 0.5 * smoothstep(0.02, 0.2, now_.g), 1.1, uGrey * uGrey * uGrey), 1.5, beard ? 1.0 - smoothstep(5.45, 5.62, vSkin.y) : 1.0 - smoothstep(5.74, 6.18, vSkin.y + 0.12 * (clump - 0.5)));
    vec3 hair_ = mix(now_, vec3(0.3, 0.29, 0.27) * max(1.0, light_ / 0.29), clamp((1.0 - smoothstep(0.25, 0.75, one - gone + 0.5)) * gone * 1.4, 0.0, 0.92));
    diffuseColor.rgb = max(hair_, vec3(0.011, 0.0095, 0.008)) * (0.42 + 0.75 * vShell.x) * (0.45 + 1.1 * mix(clump, lock_, 0.5)) * (0.85 + 0.3 * one) * mix(1.0, 0.65 + 0.6 * turn, uCurl.x);
    // (a beard is close to the skin: its roots do not go black, or it is a mask of dots)
    if (beard) diffuseColor.rgb = mix(beardColour(hair_), vec3(0.2, 0.12, 0.085), 0.16) * (0.8 + 0.3 * vShell.x) * (0.9 + 0.16 * clump);
  }`).replace('#include <lights_fragment_begin>', '// (hair in layers would shine like one sheet of plastic)\nmaterial.specularColor *= gloss; material.specularF90 = 0.2;\n#include <lights_fragment_begin>')
  }
  m.customProgramCacheKey = () => 'man-hair-v10'
  return m
}
