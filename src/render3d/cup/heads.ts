/**
 * Heads after the last horn: the helmet off or a champions' cap on, hair, the beard of a long spring, a smile. All of it is cut from
 * the head the bought skater already has under his helmet, in memory, when a scene asks for it; nothing of it is written anywhere,
 * and he has his own head back when the scenes are over. What a man looks like hangs on his id: he is the same man in every scene.
 */
import * as THREE from 'three'
import { BONE_NAMES, type AthleteRig } from '../athlete'
import type { DetailLevels } from '../detail'
import { SKIN_TONES } from '../../domain/skinTone'
import { ease, own } from './man'

export interface HeadLook { helmet: 'on' | 'off' | 'cap'; /** 0 as he plays, 1 a smile, 2 a wide one with teeth in it. */ smile: 0 | 1 | 2 }
export const AS_HE_PLAYS: HeadLook = { helmet: 'on', smile: 0 }

type Named = { follow?: { names: string[] } }
/** Groups of his mesh (athlete.ts ownerGeometry). */
const GEAR = 1, VISOR = 2
/** Where his lips meet, how wide his mouth is, and the lower edge of a cap (rest pose, ft). */
const LIPS_Y = 5.5685, MOUTH = 0.105, CAP_Y = 5.93
const SHELLS = 9, BEARD = 4

const gauss = (d: number, w: number): number => Math.exp(-(d * d) / (w * w))
/** Where a point of his face goes when he smiles: the corners up and out, the cheeks with them, and (wide) the jaw down. */
export function smiling(p: THREE.Vector3, much: 1 | 2): THREE.Vector3 {
  const a = Math.abs(p.x), s = p.x < 0 ? -1 : 1, front = ease(0.12, 0.24, p.z)
  if (front <= 0 || p.y < 5.3 || p.y > 5.86) return p
  const corner = gauss(a - MOUTH, 0.045) * gauss(p.y - LIPS_Y, 0.042) * front, cheek = gauss(a - 0.15, 0.055) * gauss(p.y - 5.675, 0.05) * front, k = much === 2 ? 1 : 0.8
  p.x += s * (0.016 * corner + 0.008 * cheek) * k
  p.y += (0.026 * corner + 0.016 * cheek) * k
  p.z += (0.013 * cheek - 0.01 * corner) * k
  if (much === 2) {
    const open = Math.max(0, 1 - (a / (MOUTH * 1.02)) ** 2)
    if (p.y < LIPS_Y) p.y -= 0.034 * open * front * ease(5.34, 5.5, p.y)
    else p.y += 0.011 * open * front * (1 - ease(5.575, 5.62, p.y))
  }
  return p
}

/** Which of his corners belong to the head's skin, and which to the helmet on it. */
function kinds(g: THREE.BufferGeometry, names: readonly string[]): { skin: (i: number) => boolean; helmet: (i: number) => boolean } {
  const uv = g.getAttribute('uv'), J = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), P = g.getAttribute('position'), head = BONE_NAMES.length + names.indexOf('Head')
  const onHead = (i: number): boolean => { let k = 0; for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j; return J.getComponent(i, k) === head }
  // (one sheet: his skin in one quarter of it, the shell and its straps in another; the eyes have a corner of the skin's)
  return { skin: (i) => uv.getX(i) < 0.4995 && uv.getY(i) > 0.5 && P.getY(i) > 4.8, helmet: (i) => uv.getX(i) >= 0.4995 && uv.getY(i) >= 0.4995 && onHead(i) }
}

type Drop = 'helmet' | 'skin' | 'both'
const cuts = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, Map<string, { index: THREE.BufferAttribute; groups: THREE.BufferGeometry['groups']; levels?: DetailLevels; full: number }>>()
/** His mesh without his helmet, or without the skin of his head (another head is drawn for it), at every level of detail. The same for all men of one body. */
function without(src: THREE.BufferGeometry, names: readonly string[], drop: Drop): THREE.BufferGeometry {
  const P = src.getAttribute('position'), key = `${drop}:${src.index?.count ?? 0}`
  let by = cuts.get(P)
  if (!by) cuts.set(P, (by = new Map()))
  let c = by.get(key)
  if (!c) {
    const is = kinds(src, names), at = (i: number): number => src.index?.getX(i) ?? i, out: number[] = [], levels = src.userData.levels as DetailLevels | undefined, kept: DetailLevels = [], groups: THREE.BufferGeometry['groups'] = []
    const runs = levels ? levels.flatMap((l, level) => l.flatMap((r, m) => (r ? [{ ...r, m, level }] : []))) : src.groups.map((g) => ({ start: g.start, count: g.count, m: g.materialIndex ?? 0, level: 0 }))
    for (const r of runs) {
      const start = out.length
      for (let i = r.start; i < r.start + r.count; i += 3) {
        const a = at(i), b = at(i + 1), d = at(i + 2)
        if (r.m === VISOR && drop !== 'skin') continue
        if (r.m === GEAR && ((drop !== 'skin' && is.helmet(a) && is.helmet(b) && is.helmet(d)) || (drop !== 'helmet' && is.skin(a) && is.skin(b) && is.skin(d)))) continue
        out.push(a, b, d)
      }
      if (!r.level) groups.push({ start, count: out.length - start, materialIndex: r.m })
      ;(kept[r.level] ??= [])[r.m] = { start, count: out.length - start }
    }
    c = { index: new THREE.BufferAttribute(new Uint32Array(out), 1), groups, ...(levels ? { levels: kept } : {}), full: groups.reduce((m, g) => Math.max(m, g.start + g.count), 0) }
    by.set(key, c)
  }
  const g = new THREE.BufferGeometry()
  for (const [k, v] of Object.entries(src.attributes)) g.setAttribute(k, v)
  g.setIndex(c.index)
  for (const q of c.groups) g.addGroup(q.start, q.count, q.materialIndex)
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox
  if (c.levels) { Object.assign(g.userData, { levels: c.levels, full: c.full }); g.setDrawRange(0, c.full) }
  return g
}

interface HeadShapes { smile: Partial<Record<1 | 2, THREE.BufferGeometry>>; hair: THREE.BufferGeometry; cap: THREE.BufferGeometry; teeth: [THREE.BufferGeometry, THREE.BufferGeometry]; skinOf: () => Skin }
interface Skin { pos: Float32Array; nor: Float32Array; uv: Float32Array; bone: Uint16Array; weight: Float32Array; tris: Uint32Array }
const shapes = new WeakMap<object, HeadShapes>()

/** The skin of his head by itself: only the points it needs. */
function skinOf(src: THREE.BufferGeometry, names: readonly string[]): Skin {
  const is = kinds(src, names), run = (src.userData.levels as DetailLevels | undefined)?.[0]?.[GEAR] ?? src.groups.find((g) => g.materialIndex === GEAR)!, map = new Map<number, number>(), from: number[] = [], tris: number[] = []
  const get = (i: number): number => { let k = map.get(i); if (k === undefined) { k = from.length; from.push(i); map.set(i, k) } return k }
  for (let i = run.start; i < run.start + run.count; i += 3) {
    const t = [0, 1, 2].map((k) => src.index?.getX(i + k) ?? i + k)
    if (t.every(is.skin)) tris.push(...t.map(get))
  }
  const n = from.length, A = (k: string): THREE.BufferAttribute => src.getAttribute(k) as THREE.BufferAttribute, s: Skin = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), bone: new Uint16Array(n * 4), weight: new Float32Array(n * 4), tris: new Uint32Array(tris) }
  from.forEach((i, k) => {
    for (let j = 0; j < 3; j++) { s.pos[k * 3 + j] = A('position').getComponent(i, j); s.nor[k * 3 + j] = A('normal').getComponent(i, j) }
    for (let j = 0; j < 2; j++) s.uv[k * 2 + j] = A('uv').getComponent(i, j)
    for (let j = 0; j < 4; j++) { s.bone[k * 4 + j] = A('skinIndex').getComponent(i, j); s.weight[k * 4 + j] = A('skinWeight').getComponent(i, j) }
  })
  return s
}

function made(parts: { pos: ArrayLike<number>; nor: ArrayLike<number>; bone: ArrayLike<number>; weight: ArrayLike<number>; index: ArrayLike<number>; uv?: ArrayLike<number>; col?: ArrayLike<number>; shell?: ArrayLike<number> }): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), f = (k: string, a: ArrayLike<number>, n: number): void => { g.setAttribute(k, new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n)) }
  f('position', parts.pos, 3); f('normal', parts.nor, 3)
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(parts.bone), 4)); f('skinWeight', parts.weight, 4)
  if (parts.uv) f('uv', parts.uv, 2)
  if (parts.col) f('color', parts.col, 3)
  if (parts.shell) f('shell', parts.shell, 2)
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(parts.index), 1))
  return g
}

function smileOf(s: Skin, much: 1 | 2): THREE.BufferGeometry {
  const pos = s.pos.slice(), p = new THREE.Vector3()
  for (let i = 0; i < pos.length; i += 3) smiling(p.fromArray(pos, i), much).toArray(pos, i)
  return made({ pos, nor: s.nor, uv: s.uv, bone: s.bone, weight: s.weight, index: s.tris })
}

/** Hair and beard as thin layers over the skin, each let through where a hair stands (`shell`: how far out 0..1, 1 = a layer of the beard). */
function hairOf(s: Skin): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], bone: number[] = [], weight: number[] = [], shell: number[] = [], index: number[] = []
  const lay = (keep: (x: number, y: number, z: number) => boolean, layers: number, beard: 0 | 1): void => {
    const tris: number[] = []
    for (let i = 0; i < s.tris.length; i += 3) if ([0, 1, 2].some((k) => { const v = s.tris[i + k]! * 3; return keep(s.pos[v]!, s.pos[v + 1]!, s.pos[v + 2]!) })) tris.push(s.tris[i]!, s.tris[i + 1]!, s.tris[i + 2]!)
    const used = [...new Set(tris)], to = new Map(used.map((v, i) => [v, i]))
    for (let l = 0; l < layers; l++) {
      const first = pos.length / 3
      for (const v of used) {
        for (let j = 0; j < 3; j++) { pos.push(s.pos[v * 3 + j]!); nor.push(s.nor[v * 3 + j]!) }
        for (let j = 0; j < 4; j++) { bone.push(s.bone[v * 4 + j]!); weight.push(s.weight[v * 4 + j]!) }
        shell.push(l / (layers - 1), beard)
      }
      for (const v of tris) index.push(first + to.get(v)!)
    }
  }
  lay((_x, y, z) => y > 5.86 || (z < 0.09 && y > 5.44), SHELLS, 0)
  lay((_x, y, z) => y < 5.82 && y > 5.34 && z > -0.1, BEARD, 1)
  return made({ pos, nor, bone, weight, shell, index })
}

/** Upper teeth on their arch and the dark behind them. `gap`: one of them stayed on some ice. */
function teethOf(head: number, gap: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], bone: number[] = [], weight: number[] = [], index: number[] = []
  const quad = (x0: number, x1: number, y0: number, y1: number, z: number, c: [number, number, number]): void => {
    const f = pos.length / 3, deep = (x: number): number => z - 5.2 * x * x
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) { pos.push(x, y, deep(x)); nor.push(x * 6, 0, 1); col.push(...c); bone.push(head, 0, 0, 0); weight.push(1, 0, 0, 0) }
    index.push(f, f + 1, f + 2, f, f + 2, f + 3)
  }
  const W = 0.0205
  for (let i = -5; i < 5; i++) quad(i * 0.018, (i + 1) * 0.018, 5.505, 5.6, 0.281, [0.05, 0.012, 0.012])
  for (let i = 0; i < 8; i++) {
    const x = (i - 4) * W * 0.93 + 0.001
    if (gap && i === 3) continue
    quad(x + 0.0007, x + W * 0.93 - 0.0007, 5.556 + 0.002 * Math.abs(i - 3.5) * 0.6, 5.6, 0.297, [0.72, 0.69, 0.6])
  }
  return made({ pos, nor, col, bone, weight, index })
}

/** The champions' cap: a dome, a button, a curved peak. Its front panel is painted by `capSheet`. */
function capOf(head: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], bone: number[] = [], weight: number[] = [], index: number[] = [], c: [number, number, number] = [0, CAP_Y - 0.02, -0.018], R: [number, number, number] = [0.298, 0.315, 0.365], A = 40, U = 12, n = new THREE.Vector3()
  const put = (x: number, y: number, z: number, u: number, v: number): void => { pos.push(x, y, z); uv.push(u, v); nor.push(n.x, n.y, n.z); bone.push(head, 0, 0, 0); weight.push(1, 0, 0, 0) }
  for (let j = 0; j <= U; j++) for (let i = 0; i <= A; i++) {
    const a = (i / A) * 2 * Math.PI - Math.PI, b = (j / U) * (Math.PI / 2), full = Math.cos(b) ** 0.82, front = 0.5 + 0.5 * Math.cos(a)
    // (the front panels stand a little straighter than the back)
    const x = Math.sin(a) * full * R[0], z = Math.cos(a) * full * R[2], y = Math.sin(b) * R[1] * (1 + 0.05 * front * Math.cos(b))
    n.set(x / R[0] ** 2, y / R[1] ** 2, z / R[2] ** 2).normalize()
    put(c[0] + x, c[1] + y, c[2] + z, i / A, 0.25 + 0.75 * (j / U))
  }
  for (let j = 0; j < U; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; index.push(a, a + 1, a + A + 2, a, a + A + 2, a + A + 1) }
  // the peak: out of the front edge, bent down at its sides, a finger thick
  for (const under of [0, 1]) {
    const f = pos.length / 3, M = 16, K = 4
    for (let k = 0; k <= K; k++) for (let i = 0; i <= M; i++) {
      const t = (i / M) * 2 - 1, a = t * 0.92, out = k / K, x0 = Math.sin(a) * R[0], z0 = Math.cos(a) * R[2], far = 0.235 * Math.sqrt(Math.max(0, 1 - t * t * 0.96))
      n.set(t * 0.5, under ? -1 : 1, 0.2).normalize()
      put(c[0] + x0 * (1 + 0.05 * out), c[1] + 0.012 - 0.055 * out - 0.05 * t * t - (under ? 0.012 : 0), c[2] + z0 + far * out, 0.5, under ? 0.02 : 0.12)
    }
    for (let k = 0; k < K; k++) for (let i = 0; i < M; i++) { const a = f + k * (M + 1) + i; if (under) index.push(a, a + M + 2, a + 1, a, a + M + 1, a + M + 2); else index.push(a, a + 1, a + M + 2, a, a + M + 2, a + M + 1) }
  }
  return made({ pos, nor, uv, bone, weight, index })
}
/** Its cloth: the club's colour, a pale front with the word on it, six seams, the eyelets. */
function capSheet(colours: readonly number[]): THREE.CanvasTexture {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, W = (c.width = 1024), H = (c.height = 256), hex = (v: number): string => `#${v.toString(16).padStart(6, '0')}`, top = (v: number): number => H * (1 - v)
  const club = colours[0] ?? 0x223344, lum = (v: number): number => (((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255, second = colours.find((v) => Math.abs(lum(v) - 0.88) > 0.3 && v !== club) ?? club
  x.fillStyle = hex(club); x.fillRect(0, 0, W, H)
  // (the front panel: u 0.5 is straight ahead, v 0.25 the lower edge)
  x.fillStyle = '#e6e2d6'; x.beginPath(); x.moveTo(W * 0.36, top(0.25)); x.lineTo(W * 0.64, top(0.25)); x.lineTo(W * 0.605, top(0.72)); x.quadraticCurveTo(W / 2, top(0.86), W * 0.395, top(0.72)); x.closePath(); x.fill()
  x.fillStyle = hex(lum(club) < 0.6 ? club : second); x.textAlign = 'center'; x.textBaseline = 'middle'
  x.font = '800 62px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; x.fillText('CHAMPIONS', W / 2, top(0.42), W * 0.23)
  x.fillStyle = '#c8942c'; for (const i of [-1, 0, 1]) star(x, W / 2 + i * 38, top(0.61) - (i ? 0 : 6), i ? 11 : 15)
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo((W * (i + 0.5)) / 6 + W / 12, 0); x.lineTo((W * (i + 0.5)) / 6 + W / 12, top(0.25)); x.stroke() }
  x.fillStyle = hex(second); x.fillRect(0, top(0.22), W, H)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4
  return t
}
const star = (x: CanvasRenderingContext2D, cx: number, cy: number, r: number): void => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.42 : r; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q) } x.closePath(); x.fill() }

const HAIR = [0x1b120c, 0x2a1a10, 0x3b2616, 0x4d331d, 0x6b4a28, 0x8a683c, 0xa5814d, 0x7a3c1c] as const
/** His hair: what colour, how long, how much of a beard the spring has left on him (0..1). Dark skin has dark hair. */
export function hairFor(id: string, skin: number): { colour: number; long: number; beard: number } {
  const tone = SKIN_TONES.indexOf(skin as (typeof SKIN_TONES)[number]), n = tone >= 5 ? 1 : tone === 4 ? 3 : HAIR.length
  return { colour: HAIR[Math.floor(own(id, 71) * n)]!, long: 0.022 + 0.045 * own(id, 72) ** 1.5, beard: own(id, 73) < 0.22 ? 0.12 : 0.45 + 0.55 * own(id, 74) }
}

function hairCloth(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide })
  const u = { uHair: { value: new THREE.Color() }, uLong: { value: 0.04 }, uBeard: { value: 0.6 }, uTop: { value: 9 }, uCrown: { value: 1 } }
  Object.assign(m.userData, u)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 shell; uniform float uLong; varying vec3 vSkin; varying vec2 vShell;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vSkin = position; vShell = shell;
    float up = smoothstep(5.84, 6.06, position.y), len = shell.y > 0.5 ? 0.02 : uLong * mix(0.34, 1.0, up);
    // (pressed flat by the helmet all night, and swept back)
    transformed += normalize(normal) * (0.004 + len * shell.x * 0.72) + vec3(0.0, -0.18, -0.55) * len * shell.x * shell.x * (1.0 - shell.y);
  }`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uHair; uniform float uBeard; uniform float uTop; uniform float uCrown; varying vec3 vSkin; varying vec2 vShell;
float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float soft3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float hairHere(vec3 p) {
  float a = abs(p.x), z = p.z;
  // the hairline: over the brow, back at the temples, down before the ear, round it, down to the neck
  float line = mix(6.035, 5.985, smoothstep(0.08, 0.2, a));
  line = mix(line, 5.76, smoothstep(0.11, 0.0, z)); line = mix(line, 5.86, smoothstep(0.0, -0.03, z)); line = mix(line, 5.49, smoothstep(-0.11, -0.17, z));
  float k = smoothstep(line - 0.02, line + 0.025, p.y + 0.02 * (soft3(p * 45.0) - 0.5));
  return k * smoothstep(0.075, 0.1, length((vec3(a, p.y, z) - vec3(0.295, 5.735, -0.075)) * vec3(0.7, 1.0, 1.0)));
}
float beardHere(vec3 p) {
  float a = abs(p.x), top = mix(5.53, 5.76, smoothstep(0.235, 0.03, p.z));
  float jaw = smoothstep(top + 0.02, top - 0.025, p.y) * smoothstep(5.36, 5.42, p.y) * smoothstep(-0.05, 0.0, p.z);
  float lip = smoothstep(5.585, 5.6, p.y) * smoothstep(5.65, 5.63, p.y) * smoothstep(0.125, 0.1, a) * smoothstep(0.23, 0.27, p.z);
  float side = smoothstep(0.095, 0.125, a) * smoothstep(0.17, 0.14, a) * smoothstep(5.62, 5.58, p.y) * smoothstep(0.18, 0.22, p.z);
  return max(jaw, max(lip, side)) * smoothstep(0.85, 1.15, length(vec2(a / 0.112, (p.y - 5.566) / 0.032)));
}`).replace('#include <color_fragment>', `#include <color_fragment>
  { bool beard = vShell.y > 0.5;
    if (vSkin.y > uTop && !beard) discard;
    float here = beard ? beardHere(vSkin) * uBeard : hairHere(vSkin) * uCrown;
    // (one cell, one hair: drawn out along the way it lies; clumps where it is wet)
    vec3 q = beard ? vSkin * vec3(330.0, 210.0, 330.0) : vSkin * vec3(190.0, 95.0, 60.0);
    float far_ = smoothstep(0.35, 1.3, max(length(dFdx(q)), length(dFdy(q)))), one = mix(hash3(floor(q)), 0.5, 0.7 * far_), clump = soft3(beard ? vSkin * 40.0 : vSkin * vec3(60.0, 26.0, 16.0));
    float want = 1.0 - here * (beard ? 0.96 - 0.55 * vShell.x : 1.06 - 0.8 * vShell.x * vShell.x - 0.35 * vShell.x * (1.0 - clump));
    if (here < 0.03 || one < want) discard;
    diffuseColor.rgb = uHair * (0.42 + 0.75 * vShell.x) * (0.7 + 0.6 * clump) * (0.85 + 0.3 * one);
    // (a beard is close to the skin: its roots do not go black, or it is a mask of dots)
    if (beard) diffuseColor.rgb = mix(uHair, vec3(0.2, 0.12, 0.085), 0.16) * (0.8 + 0.3 * vShell.x) * (0.8 + 0.35 * clump);
  }`)
  }
  m.customProgramCacheKey = () => 'cup-hair-v2'
  return m
}

interface Worn { key: string; was: THREE.BufferGeometry; parts: THREE.SkinnedMesh[] }
/** The heads of one show's men. */
export class Heads {
  private readonly worn = new Map<AthleteRig, Worn>()
  private readonly hair = new Map<AthleteRig, THREE.MeshStandardMaterial>()
  private cap: THREE.MeshStandardMaterial | null = null
  private teeth: THREE.MeshStandardMaterial | null = null
  constructor(private readonly colours: readonly number[]) {}

  wear(rig: AthleteRig, id: string, look: HeadLook): void {
    const names = (rig.mesh.skeleton as Named).follow?.names, mats = rig.mesh.material
    if (!names || names.indexOf('Head') < 0 || !Array.isArray(mats)) return // (another body: it has its helmet and that is that)
    const key = `${id}:${look.helmet}:${look.smile}`, had = this.worn.get(rig)
    if (had?.key === key) return
    this.off(rig)
    const src = rig.mesh.geometry, head = BONE_NAMES.length + names.indexOf('Head'), bare = look.helmet !== 'on'
    let s = shapes.get(names)
    if (!s) {
      let skin: Skin | null = null
      const get = (): Skin => (skin ??= skinOf(src, names))
      shapes.set(names, (s = { smile: {}, hair: hairOf(get()), cap: capOf(head), teeth: [teethOf(head, false), teethOf(head, true)], skinOf: get }))
    }
    const parts: THREE.SkinnedMesh[] = [], add = (g: THREE.BufferGeometry, m: THREE.Material, name: string, shadow = true): void => {
      const q = new THREE.SkinnedMesh(g, m)
      q.name = name; q.castShadow = shadow; q.receiveShadow = true; q.frustumCulled = false
      q.boundingSphere = rig.mesh.boundingSphere; q.boundingBox = rig.mesh.boundingBox
      q.bind(rig.mesh.skeleton, rig.mesh.bindMatrix)
      rig.mesh.add(q); parts.push(q)
    }
    if (look.smile) {
      add((s.smile[look.smile] ??= smileOf(s.skinOf(), look.smile)), mats[GEAR]!, 'cup-face')
      if (look.smile === 2) add(s.teeth[own(id, 75) < 0.25 ? 1 : 0]!, (this.teeth ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: THREE.DoubleSide })), 'cup-teeth', false)
    }
    const h = hairFor(id, rig.skin), m = this.hair.get(rig) ?? hairCloth()
    this.hair.set(rig, m)
    m.userData.uHair.value.setHex(h.colour); m.userData.uLong.value = h.long; m.userData.uBeard.value = h.beard; m.userData.uTop.value = look.helmet === 'cap' ? CAP_Y + 0.01 : 9; m.userData.uCrown.value = bare ? 1 : 0
    add(s.hair, m, 'cup-hair', false)
    if (look.helmet === 'cap') {
      add(s.cap, (this.cap ??= new THREE.MeshStandardMaterial({ map: capSheet(this.colours), roughness: 0.9, side: THREE.DoubleSide })), 'cup-cap')
    }
    if (bare || look.smile) rig.mesh.geometry = without(src, names, bare && look.smile ? 'both' : bare ? 'helmet' : 'skin')
    this.worn.set(rig, { key, was: src, parts })
  }

  private off(rig: AthleteRig): void {
    const w = this.worn.get(rig)
    if (!w) return
    for (const p of w.parts) p.removeFromParent()
    if (rig.mesh.geometry !== w.was) { const g = rig.mesh.geometry; rig.mesh.geometry = w.was; for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); g.index = null; g.dispose() } // (its points are the other men's too: only the shell of it goes)
    this.worn.delete(rig)
  }

  /** Every man has the head he plays with again (before his gloves go back on). */
  end(): void {
    for (const rig of [...this.worn.keys()]) this.off(rig)
    for (const m of this.hair.values()) m.dispose()
    this.hair.clear()
    this.cap?.map?.dispose(); this.cap?.dispose(); this.teeth?.dispose()
  }
}
