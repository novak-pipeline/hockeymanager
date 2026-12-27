/**
 * Team kits for OWNER-supplied athletes (gltfAthlete OwnerAssets).
 *
 * owner_textures.py bakes each sweater texture into a KIT MAP: per texel a
 * class (0 keep the owner's pixel, 1 jersey, 2 trim, 3 trim2, 4 breezers,
 * 5 socks) and a shade (fabric, folds, stitching). A team's sweater is the
 * kit colour of the texel's class × its shade — computed once per team — and
 * each player's atlas slot gets that sweater plus HIS number (back + both
 * shoulders), name bar and a crest, painted into the decal boxes the PSD
 * gave us. One atlas → one clothes material for every player.
 *
 * Gear (helmet, gloves, skates, pads, face) keeps the owner's texture; its
 * accent colour (the yellow / gold in the source art) is swapped for the team
 * colour in the shader (gearMaterial).
 */

import { GOALIE_PAINT, goalieUniforms, paintGoalie, type GoalieGear } from './goalieGear'
import { SKIN_TONES } from '../domain/skinTone'
import * as THREE from 'three'
import { applyKitDetail } from './kitDetail'
import { luminance, type Kit } from './palette'
import type { OwnerKitLayout, OwnerTextures } from './gltfAthlete'
import { ATLAS_GRID } from './textures'
import { CUT_MAX, SHEET_PX, packCuts, plainSlots, sheetUniforms, type Cuts } from './kitSheet'
import { LETTER_CAP, LETTER_HALF, LETTER_PAD, LETTER_SPOTS, letterInk, letterRoom, letterSpot, manKey, markCell, quarterOf, type Letter } from './captainLetter'
import { drawSewnCrest } from '@render2d/clubArt/crest'
import { crestKeyline, numberFontCss, shoulderNumber, type ResolvedBand, type ResolvedKit } from '@render2d/clubArt/kit'
import { madePicture } from '@render2d/clubArt/customUniforms'
import { CHECK_CM, CREST_Y, paintBody, sleeveCloth } from '@render2d/clubArt/pattern'

/** Pixels per player slot in the owner kit atlas (6×6 slots → 3072²). */
export const OWNER_SLOT_PX = 512

/** 'new' = the new skater (newSkater.ts): the same sheet, none of the bought pictures. */
export type KitRole = 'skater' | 'goalie' | 'new'
type Role = KitRole

interface Source {
  d: Uint8ClampedArray
  k: Uint8ClampedArray
  size: number
  layout: OwnerKitLayout
}

async function imageData(url: string): Promise<{ data: Uint8ClampedArray; size: number }> {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0)
  return { data: ctx.getImageData(0, 0, c.width, c.height).data, size: c.width }
}

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`

/* ── club kit specs on the owner sweater ─────────────────────────────────────
 * The owner skater's sweater unwrap (owner_textures.py kit map), measured: the torso is the centre
 * column (back hem edge at v 0.162, front hem edge at v 0.845, ~0.0038 UV per cm), the sleeves run
 * out sideways with their cuffs at u 0.125 / 0.875 (~0.004 UV per cm), the neck hole sits at
 * (0.5, 0.49) inside a yoke ellipse, and the socks hang from v 0.025 (~0.0045 UV per cm). With a
 * club identity kit every sweater / sock texel takes its colour from the spec by where it sits, so
 * the owner's baked stripe layout is replaced by the club's own; the fabric shading stays. */
const OWN = { backHem: 0.162, frontHem: 0.845, torsoCm: 0.0038, cuff: 0.375, sleeveCm: 0.004, sockTop: 0.025, sockCm: 0.0045 }

/** How far up the sheet the hem's edge has curved at `du` off the middle (UV; measured on the unwrap, front and back alike). */
const HEM_DIP: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.027, 0.003], [0.044, 0.0065], [0.058, 0.0108], [0.08, 0.0195], [0.106, 0.0265], [0.136, 0.0245], [0.163, 0.015]]
export function hemDip(du: number): number {
  for (let i = 1; i < HEM_DIP.length; i++) {
    const [a, x] = HEM_DIP[i - 1]!, [b, y] = HEM_DIP[i]!
    if (du <= b) return x + ((y - x) * (du - a)) / (b - a)
  }
  return HEM_DIP[HEM_DIP.length - 1]![1]
}

function bandAt(bands: ResolvedBand[], dcm: number, start: number): number | null {
  let d = start
  for (const b of bands) {
    if (dcm >= d && dcm < d + b.width) return b.hex
    d += b.width
  }
  return null
}

/** A made uniform's cuff (cm up from the sleeve's edge: the first stripe starts at 12). */
const CUFF_CM = 9

/** The painted sheet of a made uniform at `size`, or null. Kept for the two men (skater, goalie) painted after each other. */
let lastSheet: { key: string; px: Uint8ClampedArray } | null = null
function sheetPixels(id: string | undefined, size: number): Uint8ClampedArray | null {
  const img = madePicture(id)
  if (!img) return null
  const key = `${id}:${size}:${img.src.length}`
  if (lastSheet?.key === key) return lastSheet.px
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, size, size)
  lastSheet = { key, px: ctx.getImageData(0, 0, size, size).data }
  return lastSheet.px
}

const rgbArr = (h: number): number[] => [(h >> 16) & 255, (h >> 8) & 255, h & 255]

/** Sweater body maps: hem to collar on the owner unwrap, in cm, and the pixels they are drawn at. */
const BODY_CM = (0.5 - OWN.backHem) / OWN.torsoCm
const MAP_PX = 1024

/** One club sweater ready to sample: its body design front and back (pattern.ts), and its sleeve cloth. */
interface SpecMaps { k: ResolvedKit; front: Uint8ClampedArray; back: Uint8ClampedArray; sleeve: number[]; check: number[] | null; armhole?: number | undefined }

function specMaps(k: ResolvedKit, armhole?: number): SpecMaps {
  const c = document.createElement('canvas')
  c.width = c.height = MAP_PX
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  const map = (view: 'front' | 'back'): Uint8ClampedArray => {
    ctx.fillStyle = css(k.body)
    ctx.fillRect(0, 0, MAP_PX, MAP_PX)
    paintBody(ctx, k, view, BODY_CM, (x, y) => [((x + 1) / 2) * MAP_PX, (1 - y) * MAP_PX])
    return ctx.getImageData(0, 0, MAP_PX, MAP_PX).data
  }
  const cloth = sleeveCloth(k)
  return { k, front: map('front'), back: map('back'), sleeve: rgbArr(cloth.hex), check: cloth.check === undefined ? null : rgbArr(cloth.check), armhole }
}

/** The spec colour of one owner-unwrap texel (u, v in 0..1, v down) of kit-map class `cls`. */
function specTexel(m: SpecMaps, cls: number, u: number, v: number): number[] {
  const k = m.k
  if (cls === 4) return rgbArr(k.pants)
  if (cls === 5) {
    const dcm = (v - OWN.sockTop) / OWN.sockCm
    return rgbArr(bandAt(k.socks.stripes, dcm, 18) ?? k.socks.base)
  }
  const du = Math.abs(u - 0.5)
  const dv = v - 0.49
  // collar ring round the neck hole
  if ((du / 0.036) ** 2 + ((v - 0.508) / 0.058) ** 2 < 1) return rgbArr(k.collar.hex)
  const sh = k.shoulders
  if (sh.style !== 'none') {
    const ry = sh.style === 'capeYoke' ? 0.135 : 0.11
    const inYoke = (du / 0.15) ** 2 + (dv / ry) ** 2 < 1
    if (inYoke && (sh.style !== 'contrastShoulders' || du > 0.07)) return rgbArr(sh.hex)
  }
  // (check cloth runs up over the shoulder, so the arm number sits wholly on it)
  if (du > (m.check ? 0.115 : 0.16) && v > 0.3 && v < 0.7) {
    // sleeve: distance up from the cuff
    const dcm = (OWN.cuff - du) / OWN.sleeveCm
    const band = bandAt(k.sleeve, dcm, 12)
    if (band !== null) return rgbArr(band)
    if (k.cuffs !== undefined && dcm < CUFF_CM) return rgbArr(k.cuffs)
    if (!m.check) return m.sleeve
    // buffalo check: dark warp and weft, darkest where they cross
    const dark = (Math.floor(dcm / CHECK_CM) & 1) + (Math.floor((v * 100) / 2.4) & 1)
    const a = dark === 0 ? 0 : dark === 1 ? 0.55 : 0.8
    return m.sleeve.map((c, i) => c + (m.check![i]! - c) * a)
  }
  // the body design: hem at the sheet's outer edges, collar at the neck hole; the back is unwrapped upside down,
  // so the viewer's left on the back is the sheet's right
  const front = v >= 0.5
  // (the hem's edge curves up the sheet toward the sides: its stripes follow the edge, and lie straight again higher up)
  const dip = hemDip(du)
  const edge = (front ? OWN.frontHem - v : v - OWN.backHem) - dip
  const ease = Math.max(0, Math.min(1, edge / 0.13))
  const up = (edge + dip * ease * ease * (3 - 2 * ease)) / (front ? OWN.frontHem - 0.5 : 0.5 - OWN.backHem)
  const x = ((u - 0.5) / 0.16) * (front ? 1 : -1)
  // the design is on the body: it stops at the arm seams
  // (a band is cut along the curve of the armhole: narrow at the chest, the full side under the arm)
  // (and clear of the fold before the armpit, which would tear its edge to rags when he reaches forward)
  const pit = Math.max(0, Math.min(1, (up - 0.42) / 0.16))
  if (m.armhole && du > m.armhole - 0.034 * pit * pit * (3 - 2 * pit) && up > 0.4) return m.sleeve
  const banded = !m.armhole && (k.pattern?.style === 'blanket' || k.pattern?.style === 'chestBand')
  const t = Math.max(0, Math.min(1, (up - 0.36) / 0.26))
  const seam = banded ? 1.1 - 0.3 * t * t * (3 - 2 * t) : 1.1
  if (Math.abs(x) > seam && up > (banded ? 0.36 : 0.45)) return m.sleeve
  const px = Math.max(0, Math.min(MAP_PX - 1, Math.floor(((x + 1) / 2) * MAP_PX)))
  const py = Math.max(0, Math.min(MAP_PX - 1, Math.floor((1 - up) * MAP_PX)))
  const i = (py * MAP_PX + px) * 4
  const d = front ? m.front : m.back, other = front ? m.back : m.front
  // (lower down a band that is only on the front, or only on the back, ends on that same line; one that goes round goes on)
  if (m.armhole && du > m.armhole) {
    const o = (py * MAP_PX + MAP_PX - 1 - px) * 4
    if (Math.abs(d[i]! - other[o]!) + Math.abs(d[i + 1]! - other[o + 1]!) + Math.abs(d[i + 2]! - other[o + 2]!) > 24) return front ? [other[o]!, other[o + 1]!, other[o + 2]!] : [d[i]!, d[i + 1]!, d[i + 2]!]
  }
  return [d[i]!, d[i + 1]!, d[i + 2]!]
}

/** The club design over the whole outfit, its edges smoothed: looked up every second pixel, and nine times a pixel only
 *  where the colours round it differ. */
export function smoothSpec(m: SpecMaps, size: number): Uint8ClampedArray {
  const n = size >> 1
  const at = (x: number, y: number): number[] => { const u = x / size, v = y / size; return specTexel(m, garmentAt(u, v) || 1, u, v) }
  const coarse = new Uint32Array(n * n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const p = at(x * 2 + 1, y * 2 + 1); coarse[y * n + x] = (p[0]! << 16) | (p[1]! << 8) | p[2]! }
  const c = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const h = coarse[y * n + x]!
    let same = true
    for (let q = Math.max(0, y - 1); same && q <= Math.min(n - 1, y + 1); q++) for (let r = Math.max(0, x - 1); r <= Math.min(n - 1, x + 1); r++) if (coarse[q * n + r] !== h) { same = false; break }
    for (let q = 0; q < 2; q++) for (let r = 0; r < 2; r++) {
      const i = ((y * 2 + q) * size + x * 2 + r) * 4
      if (same) { c[i] = h >> 16; c[i + 1] = (h >> 8) & 255; c[i + 2] = h & 255; continue }
      let a = 0, b = 0, d = 0
      for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) { const p = at(x * 2 + r + (sx + 0.5) / 3, y * 2 + q + (sy + 0.5) / 3); a += p[0]!; b += p[1]!; d += p[2]! }
      c[i] = a / 9; c[i + 1] = b / 9; c[i + 2] = d / 9
    }
  }
  return c
}

/** Where the skater's chest crest sits on the unwrap. */
const CREST_V = OWN.frontHem - CREST_Y * (OWN.frontHem - 0.5)

/** The upper back of the skater's 1024 kit map, where the owner's own number and name bar were painted out, and the
 *  clean cloth under it (the weave repeats every 16 rows). */
const BACK_MEND = { size: 1024, x0: 455, x1: 570, y0: 286, y1: 414, cloth: 250, period: 32 }

/** The painted-out boxes were flat and a hair too small: the old number's edge showed through as a faint patch behind
 *  every new one. Lays the sweater's own weave over them, in step with the cloth around. */
export function mendBack(k: Uint8ClampedArray, size: number): void {
  const m = BACK_MEND
  if (size !== m.size) return
  for (let y = m.y0; y < m.y1; y++) {
    const from = m.cloth + ((y - m.cloth) % m.period)
    for (let x = m.x0; x < m.x1; x++) {
      const i = (y * size + x) * 4
      if (Math.round(k[i]! / 40) === 1) k[i + 1] = k[(from * size + x) * 4 + 1]!
    }
  }
}

/** Where the owner's own number, name bar, arm numbers, crest, shoulder patches and leg marks are embossed in the
 *  sweater's normal map (u0, v0, u1, v1, v down; one set covers the skater's sheet and the goalie's). */
const EMBOSSED: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.443, 0.275, 0.558, 0.396],
  [0.300, 0.474, 0.352, 0.538], [0.648, 0.474, 0.700, 0.538],
  [0.379, 0.476, 0.432, 0.528], [0.568, 0.476, 0.621, 0.528],
  [0.452, 0.626, 0.546, 0.721],
  [0.834, 0.893, 0.895, 0.955], [0.110, 0.905, 0.160, 0.945],
]

/**
 * Takes the embossed lettering out of a clothes normal map (owner, 2026-12-21: "an imprint of a number on the back
 * ... sculpted into the model"). Each box is refilled from the cloth round it: the folds carry across from its four
 * edges, and the knit's own grain is laid back on top.
 */
export function mendNormals(n: Uint8ClampedArray, size: number): void {
  const at = (x: number, y: number, c: number): number => n[(y * size + x) * 4 + c]!
  // the grain: a clean patch of the lower back, less its own average
  const G = 24
  const gx = Math.round(0.47 * size)
  const gy = Math.round(0.248 * size)
  const mean = [0, 0, 0]
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) for (let c = 0; c < 3; c++) mean[c]! += at(gx + x, gy + y, c) / (G * G)
  const grain = new Float32Array(G * G * 3)
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) for (let c = 0; c < 3; c++) grain[(y * G + x) * 3 + c] = at(gx + x, gy + y, c) - mean[c]!
  for (const [u0, v0, u1, v1] of EMBOSSED) {
    const x0 = Math.round(u0 * size), x1 = Math.round(u1 * size), y0 = Math.round(v0 * size), y1 = Math.round(v1 * size)
    const w = x1 - x0, h = y1 - y0
    // one edge of the box, averaged along itself so the knit does not streak across
    const edge = (len: number, px: (i: number) => [number, number]): Float32Array => {
      const out = new Float32Array(len * 3)
      for (let i = 0; i < len; i++) for (let c = 0; c < 3; c++) {
        let s = 0, k = 0
        for (let j = Math.max(0, i - 6); j <= Math.min(len - 1, i + 6); j++) { const [x, y] = px(j); s += at(x, y, c); k++ }
        out[i * 3 + c] = s / k
      }
      return out
    }
    const top = edge(w, (i) => [x0 + i, y0 - 1]), bottom = edge(w, (i) => [x0 + i, y1])
    const left = edge(h, (i) => [x0 - 1, y0 + i]), right = edge(h, (i) => [x1, y0 + i])
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = 1 / (y + 1), b = 1 / (h - y), l = 1 / (x + 1), r = 1 / (w - x)
      const sum = a + b + l + r
      for (let c = 0; c < 3; c++) {
        const fold = (top[x * 3 + c]! * a + bottom[x * 3 + c]! * b + left[y * 3 + c]! * l + right[y * 3 + c]! * r) / sum
        n[((y0 + y) * size + x0 + x) * 4 + c] = fold + grain[((y % G) * G + (x % G)) * 3 + c]!
      }
    }
  }
}

/** The clothes normal map with the owner's embossed lettering taken out. */
export async function loadClothesNormal(url: string): Promise<THREE.Texture> {
  const { data, size } = await imageData(url)
  mendNormals(data, size)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const out = ctx.createImageData(size, size)
  out.data.set(data)
  ctx.putImageData(out, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

/** Kit-map class of a texel by where it sits: sock 5, breezers 4, sweater 1, 0 = inside the neck hole. The owner's own
 *  stripes, stitching and maker's marks cut across his classes, so a club kit goes by place. */
export function garmentAt(u: number, v: number): 0 | 1 | 4 | 5 {
  const du = Math.abs(u - 0.5)
  if (v < 0.3 && du > 0.18) return 5
  if (v > 0.85 || (v > 0.72 && du > 0.13)) return 4
  if ((du / 0.024) ** 2 + ((v - 0.52) / 0.034) ** 2 < 1) return 0
  return 1
}

/** Black (and white) stripes across the whole unwrap of an official's sweater: about 6 cm each. */
export const OFFICIAL_STRIPES = 22
const OFFICIAL_BLACK = 20, OFFICIAL_WHITE = 236

/** Grey level of an official's outfit at a place on the unwrap: upright stripes from hem to shoulder that carry on round
 *  the sleeves, black collar and cuffs, plain black pants and socks. `size` = pixels across, to soften the edges. */
export function officialTexel(u: number, v: number, stripes: number, size: number, collar = 1): number {
  if (garmentAt(u, v) !== 1) return OFFICIAL_BLACK
  const du = Math.abs(u - 0.5)
  if ((du / 0.034) ** 2 + ((v - 0.508) / 0.056) ** 2 < collar * collar) return OFFICIAL_BLACK
  if (v > 0.3 && v < 0.7 && OWN.cuff - du < 4 * OWN.sleeveCm) return OFFICIAL_BLACK
  // (a black stripe down the middle; both sides mirror)
  const at = du * stripes * 2 + 0.5, into = at - Math.floor(at), soft = (stripes * 2) / size
  const black = Math.floor(at) % 2 === 0
  const edge = Math.min(into, 1 - into) / soft
  const mix = Math.min(1, 0.5 + edge / 2)
  return OFFICIAL_WHITE + (OFFICIAL_BLACK - OFFICIAL_WHITE) * (black ? mix : 1 - mix)
}

/** The new skater's breezers: a stripe down each side in the first trim that reads, when they are so dark their shape is lost. Null: plain. */
export function pantsStripe(kit: Kit): number | null {
  if (luminance(kit.pants) > 0.22) return null
  return [kit.trim, kit.trim2, kit.number].find((c) => luminance(c) - luminance(kit.pants) > 0.25) ?? null
}
/** The stripe's place on the sheet (from the middle), half its width, and the shade of its cloth. */
const STRIPE = { at: 0.3095, half: 0.0072, tone: 0.92 }

/** A captain's or an alternate's letter as this club's sweater wears it. */
interface Sewn { letter: Letter; spot: number; fill: number; outline: number }

export class OwnerKitPainter {
  private readonly teams = new Map<string, HTMLCanvasElement>()
  /** Art style (artStyle.ts): baked fold shading pulled toward one tone (0 = as authored), number size. */
  flatten = 0
  numberScale = 1

  private constructor(private readonly src: Partial<Record<Role, Source>>) {}

  static async load(tex: { skater: OwnerTextures; goalie: OwnerTextures | null }, layout: { skater: OwnerKitLayout; goalie: OwnerKitLayout | null }): Promise<OwnerKitPainter> {
    const one = async (t: OwnerTextures, l: OwnerKitLayout): Promise<Source> => {
      const [d, k] = await Promise.all([imageData(t.clothesD), imageData(t.clothesK)])
      return { d: d.data, k: k.data, size: d.size, layout: l }
    }
    const src: Partial<Record<Role, Source>> = { skater: await one(tex.skater, layout.skater) }
    mendBack(src.skater!.k, src.skater!.size)
    if (tex.goalie && layout.goalie) src.goalie = await one(tex.goalie, layout.goalie)
    return new OwnerKitPainter(src)
  }

  /** The shared sheet (kitSheet.ts), its quarters by outfit, and which quarter each atlas cell wears. */
  private sheet: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; outfits: string[] } | null = null
  private readonly slots = new WeakMap<HTMLCanvasElement, Float32Array>()
  private readonly cuts = new Map<Role, Cuts>()
  /** Club designs while the sheet is being painted: a club's skaters and goalies share one. */
  private readonly designs = new Map<string, Uint8ClampedArray>()

  /** Start a game: these outfits go on the shared sheet. Without it every man's cell holds his whole outfit, as before. */
  shareSheet(outfits: ReadonlyArray<readonly [Role, Kit]>, maxTexture: number): void {
    for (const _ of this.sheetSteps(outfits, maxTexture)) { /* all at once */ }
  }

  /** The same, an outfit at a time (half a second each): yields how many are painted. */
  *sheetSteps(outfits: ReadonlyArray<readonly [Role, Kit]>, maxTexture: number): Generator<number> {
    const px = SHEET_PX * 2 <= maxTexture ? SHEET_PX : SHEET_PX / 2
    if (!this.sheet) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = px * 2
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      this.sheet = { canvas, tex, outfits: [] }
    }
    const keys = outfits.map(([role, kit]) => this.outfitKey(role, kit))
    if (keys.join('|') === this.sheet.outfits.join('|')) return
    const ctx = this.sheet.canvas.getContext('2d', { willReadFrequently: true })!
    for (const [q, [role, kit]] of outfits.entries()) {
      if (this.sheet.outfits[q] === keys[q]) continue
      ctx.putImageData(this.outfit(role, kit, px), (q % 2) * px, (q >> 1) * px)
      yield q + 1
    }
    this.designs.clear()
    lastSheet = null
    this.clubCells.clear()
    this.manCells.clear()
    this.sheet.outfits = keys
    this.sheet.tex.needsUpdate = true
  }

  /** What a clothes material on this atlas needs to read the shared sheet. */
  sheetFor(atlas: HTMLCanvasElement, role: Role): ReturnType<typeof sheetUniforms> {
    return sheetUniforms(this.sheet?.tex ?? null, this.slotsOf(atlas), this.cutsOf(role))
  }

  disposeSheet(): void {
    this.sheet?.tex.dispose()
    this.sheet = null
  }

  private slotsOf(atlas: HTMLCanvasElement): Float32Array {
    let s = this.slots.get(atlas)
    if (!s) this.slots.set(atlas, (s = plainSlots()))
    return s
  }

  private cutsOf(role: Role): Cuts {
    let c = this.cuts.get(role)
    if (!c) {
      const L = (this.src[role] ?? this.src.skater!).layout
      const b = { ...L.boxes }
      for (const [k, [sx, sy]] of Object.entries(L.stretch ?? {}) as Array<[keyof typeof b, [number, number]]>) {
        const q = b[k]
        if (q) b[k] = [(q[0] + q[2] - (q[2] - q[0]) * sx) / 2, (q[1] + q[3] - (q[3] - q[1]) * sy) / 2, (q[0] + q[2] + (q[2] - q[0]) * sx) / 2, (q[1] + q[3] + (q[3] - q[1]) * sy) / 2]
      }
      type K = keyof typeof b
      const areas: Array<{ keys: K[]; box: readonly [number, number, number, number] }> = []
      const n = b.numberBack, m = b.name
      if (n && m) areas.push({ keys: ['numberBack', 'name'], box: [Math.min(n[0], m[0]), Math.min(n[1], m[1]), Math.max(n[2], m[2]), Math.max(n[3], m[3])] })
      if (b.crestFront) {
        const cu = (b.crestFront[0] + b.crestFront[2]) / 2, cv = CREST_V, r = OWN.torsoCm * 14, rx = r * (L.stretch?.crestFront?.[0] ?? 1)
        areas.push({ keys: ['crestFront'], box: [cu - rx, Math.min(cv - r, b.crestFront[1]), cu + rx, Math.max(cv + r, b.crestFront[3])] })
      }
      for (const k of ['numberLeft', 'numberRight', 'crestLeft', 'crestRight'] as const) if (b[k]) areas.push({ keys: [k], box: b[k]! })
      this.cuts.set(role, (c = packCuts(areas.slice(0, CUT_MAX))))
    }
    return c
  }

  /** Lets the painter dress the new skater: plain cloth by place, with simple bands for a club that has no design. */
  addNew(layout: OwnerKitLayout): void {
    const size = 1024
    const k = new Uint8ClampedArray(size * size * 4)
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size, du = Math.abs(u - 0.5)
      let cls: number = garmentAt(u, v) || 1
      const band = cls === 5 ? Math.abs(v - 0.16) : cls === 1 ? (du > 0.17 ? Math.abs(du - 0.33) : Math.min(Math.abs(v - 0.2), Math.abs(v - 0.795))) : 1
      if (band < 0.022) cls = band < 0.012 ? 2 : 3
      k[i] = cls * 40
      k[i + 1] = 200
    }
    // (d is read only inside the neck hole: dark)
    this.src.new = { d: new Uint8ClampedArray(k.length).fill(12), k, size, layout }
  }

  has(role: Role): boolean {
    return !!this.src[role]
  }

  /** The team's sweater (no number): kit colour per texel class × shade. Cached per kit. */
  team(role: Role, kit: Kit): HTMLCanvasElement {
    const key = this.outfitKey(role, kit)
    const hit = this.teams.get(key)
    if (hit) return hit
    const size = (this.src[role] ?? this.src.skater!).size
    const c = document.createElement('canvas')
    c.width = c.height = size
    c.getContext('2d', { willReadFrequently: true })!.putImageData(this.outfit(role, kit, size), 0, 0)
    if (this.teams.size > 8) this.teams.clear()
    this.teams.set(key, c)
    return c
  }

  /** Painted outfits are painted again (a made sheet has been unpacked since). */
  forget(): void { this.teams.clear(); this.clubCells.clear(); this.manCells.clear(); this.spots.clear() }

  private outfitKey(role: Role, kit: Kit): string {
    return `${role}:${kit.jersey}:${kit.trim}:${kit.trim2}:${kit.pants}:${kit.socks}:${this.flatten}${kit.art ? ':' + JSON.stringify(kit.art.kit) : ''}`
  }

  /** One outfit without number, name or crest, at any size (the owner's sheets are 1024). */
  private outfit(role: Role, kit: Kit, size: number): ImageData {
    const s = this.src[role] ?? this.src.skater!
    const armhole = s.layout?.armhole, spec = kit.art ? specMaps(kit.art.kit, armhole) : null, design = kit.art ? `${armhole ?? ''}${JSON.stringify(kit.art.kit)}` : ''
    const out = new ImageData(size, size)
    const o = out.data
    const pal: number[][] = [[0, 0, 0], ...[kit.jersey, kit.trim, kit.trim2, kit.pants, kit.socks].map((h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255])]
    const { d, k } = s
    // (a club kit's edges are worked out, not painted: where neighbours differ, nine samples smooth the step)
    const flat = spec && size > s.size ? this.designs.get(design) ?? smoothSpec(spec, size) : null
    if (flat) this.designs.set(design, flat)
    const made = sheetPixels(kit.art?.kit.sheet, size)
    const line = role === 'new' && !made ? pantsStripe(kit) : null
    const piped = (i: number, px: number, sh: number): void => {
      if (line === null) return
      const a = Math.min(1, Math.max(0, (STRIPE.half - Math.abs(Math.abs((px + 0.5) / size - 0.5) - STRIPE.at)) * size + 0.5))
      for (let c = 0; a > 0 && c < 3; c++) o[i + c] = o[i + c]! * (1 - a) + ((line >> (16 - 8 * c)) & 255) * STRIPE.tone * sh * a
    }
    for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
      const i = (py * size + px) * 4
      const j = (Math.floor((py * s.size) / size) * s.size + Math.floor((px * s.size) / size)) * 4
      const cls = spec ? garmentAt(px / size, py / size) : Math.round(k[j]! / 40)
      if (cls <= 0 || cls > 5) {
        o[i] = d[j]!
        o[i + 1] = d[j + 1]!
        o[i + 2] = d[j + 2]!
      } else {
        // (a club kit: plain cloth, or the sweater's weave, without the stitching of the owner's stripes)
        const weave = (BACK_MEND.cloth + (py % BACK_MEND.period)) * s.size + BACK_MEND.x0 + (px % BACK_MEND.period) // (at 2048 the knit comes out twice as fine)
        const sh0 = !spec ? k[j + 1]! / 200 : cls === 1 && s.size === BACK_MEND.size ? k[weave * 4 + 1]! / 200 : 1
        const sh = sh0 + (Math.min(1, 0.55 + sh0 * 0.45) - sh0) * this.flatten
        if (flat) {
          const a = made ? made[i + 3]! / 255 : 0
          for (let c = 0; c < 3; c++) o[i + c] = (a ? flat[i + c]! * (1 - a) + made![i + c]! * a : flat[i + c]!) * sh
          o[i + 3] = 255
          if (cls === 4) piped(i, px, sh)
          continue
        }
        let p = spec ? specTexel(spec, cls, px / size, py / size) : pal[cls]!
        if (made && made[i + 3]) { const a = made[i + 3]! / 255; p = p.map((q, c) => q * (1 - a) + made[i + c]! * a) }
        o[i] = p[0]! * sh
        o[i + 1] = p[1]! * sh
        o[i + 2] = p[2]! * sh
        if (cls === 4) piped(i, px, sh)
      }
      o[i + 3] = 255
    }
    return out
  }

  /**
   * An official's outfit, painted by place (officialTexel), so none of the owner's own stripes, yoke or marks show.
   * `stripes` 0 = a plain sweater in the kit's colours (a bench coach).
   */
  paintOfficial(atlas: HTMLCanvasElement, slot: number, kit: Kit, stripes = OFFICIAL_STRIPES, collar = 1): void {
    this.slotsOf(atlas)[slot] = -1
    const src = this.src.skater!
    const base = this.team('skater', kit)
    const c = document.createElement('canvas')
    c.width = c.height = src.size
    const ctx0 = c.getContext('2d', { willReadFrequently: true })!
    ctx0.drawImage(base, 0, 0)
    const img = ctx0.getImageData(0, 0, src.size, src.size)
    const o = img.data
    for (let y = 0, i = 0; stripes > 0 && y < src.size; y++) for (let x = 0; x < src.size; x++, i += 4) {
      const u = (x + 0.5) / src.size, v = (y + 0.5) / src.size
      const weave = ((BACK_MEND.cloth + (y % BACK_MEND.period)) * src.size + BACK_MEND.x0 + (x % BACK_MEND.period)) * 4 + 1
      const sh = garmentAt(u, v) === 1 && src.size === BACK_MEND.size ? src.k[weave]! / 200 : 1
      o[i] = o[i + 1] = o[i + 2] = officialTexel(u, v, stripes, src.size, collar) * sh
    }
    ctx0.putImageData(img, 0, 0)
    const ctx = atlas.getContext('2d')!
    const S = atlas.width / ATLAS_GRID
    ctx.drawImage(c, (slot % ATLAS_GRID) * S, Math.floor(slot / ATLAS_GRID) * S, S, S)
  }

  /**
   * A coach's suit on the civilian body (gltfAthlete OwnerAssets.civilian): the sweater texels in
   * the jacket colour, the breezers and socks as trousers, and a shirt front with a tie down the
   * chest from the collar (the crest box marks the chest; the unwrap runs up the body).
   */
  paintSuit(atlas: HTMLCanvasElement, slot: number, jacket: number, trousers: number, tie: number, shirt = 0xe9e6df): void {
    this.slotsOf(atlas)[slot] = -1
    const kit: Kit = { jersey: jacket, trim: jacket, trim2: jacket, number: jacket, numberOutline: jacket, pants: trousers, helmet: jacket, gloves: jacket, socks: trousers }
    const ctx = atlas.getContext('2d')!
    const S = atlas.width / ATLAS_GRID
    const ox = (slot % ATLAS_GRID) * S
    const oy = Math.floor(slot / ATLAS_GRID) * S
    ctx.save()
    ctx.beginPath()
    ctx.rect(ox, oy, S, S)
    ctx.clip()
    ctx.drawImage(this.team('skater', kit), ox, oy, S, S)
    const b = this.src.skater!.layout.boxes.crestFront
    if (b) {
      // (the front panel hangs below the neck hole in the unwrap: the collar is ~0.155 of the
      // sheet above the crest's centre, and the crest box itself is small)
      const cx = ox + ((b[0] + b[2]) / 2) * S
      const cy = oy + ((b[1] + b[3]) / 2) * S
      const w = S * 0.125
      const h = S * 0.145
      const top = cy - S * 0.155
      const bot = top + h
      // the shirt: a V from the collar to the jacket's button
      ctx.fillStyle = css(shirt)
      ctx.beginPath()
      ctx.moveTo(cx - w * 0.36, top)
      ctx.lineTo(cx + w * 0.36, top)
      ctx.lineTo(cx, bot)
      ctx.closePath()
      ctx.fill()
      // lapels: the jacket's edge, a shade down
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'
      ctx.lineWidth = Math.max(1, w * 0.035)
      ctx.stroke()
      // the tie
      ctx.fillStyle = css(tie)
      ctx.beginPath()
      ctx.moveTo(cx - w * 0.055, top)
      ctx.lineTo(cx + w * 0.055, top)
      ctx.lineTo(cx + w * 0.085, bot - h * 0.42)
      ctx.lineTo(cx, bot - h * 0.24)
      ctx.lineTo(cx - w * 0.085, bot - h * 0.42)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  // Canvas defers the downsampling until the next upload. Scale once per
  // kit so an entire line change only blits slot-sized images.
  private readonly scaled = new WeakMap<HTMLCanvasElement, Map<number, HTMLCanvasElement>>()

  private slotBase(base: HTMLCanvasElement, size: number): HTMLCanvasElement {
    if (base.width === size) return base
    let sizes = this.scaled.get(base)
    if (!sizes) {
      sizes = new Map()
      this.scaled.set(base, sizes)
    }
    let slot = sizes.get(size)
    if (!slot) {
      slot = document.createElement('canvas')
      slot.width = slot.height = size
      slot.getContext('2d', { willReadFrequently: true })!.drawImage(base, 0, 0, size, size)
      sizes.set(size, slot)
    }
    return slot
  }

  /** Where each outfit has room for a letter, and the cloth's colour there. */
  private readonly spots = new Map<string, { spot: number; cloth: number }>()
  private sewn(role: Role, kit: Kit, q: number, letter: Letter | undefined): Sewn | null {
    if (!letter || role === 'goalie') return null
    const key = this.outfitKey(role, kit)
    let at = this.spots.get(key)
    if (!at) {
      // (read off the painted cloth: whatever the design puts there, band, yoke or stripe, is seen)
      const cloth = q < 0 ? this.team(role, kit) : this.sheet!.canvas, P = q < 0 ? cloth.width : cloth.width / 2, from = 0.5, n = Math.ceil(0.2 * P)
      const img = cloth.getContext('2d', { willReadFrequently: true })!.getImageData(Math.round(((q < 0 ? 0 : q % 2) + from) * P), Math.round(((q < 0 ? 0 : q >> 1) + from) * P), n, n).data
      const px = (t: number): number => Math.min(n - 1, Math.floor((t - from) * P))
      at = letterSpot((u, v) => { const i = (px(v) * n + px(u)) * 4; return [img[i]!, img[i + 1]!, img[i + 2]!] })
      if (this.spots.size > 16) this.spots.clear()
      this.spots.set(key, at)
    }
    return { letter, spot: at.spot, ...letterInk(at.cloth, kit.number, kit.numberOutline, kit.art?.kit) }
  }

  /** What each cell was last painted with, for a new crest on it. */
  private readonly wears = new WeakMap<HTMLCanvasElement, Map<number, { num: number; name: string; letter: Letter | undefined }>>()

  /** Paint one player's sweater into his slot of the kit atlas; `letter`: he is the captain or an alternate (never a goalie). */
  paint(atlas: HTMLCanvasElement, slot: number, role: Role, kit: Kit, num: number, name: string, letter?: Letter): void {
    const ctx = atlas.getContext('2d')!
    const S = atlas.width / ATLAS_GRID
    const ox = (slot % ATLAS_GRID) * S
    const oy = Math.floor(slot / ATLAS_GRID) * S
    const src = this.src[role] ?? this.src.skater!
    ctx.save()
    ctx.beginPath()
    ctx.rect(ox, oy, S, S)
    ctx.clip()
    const q = this.sheet ? this.sheet.outfits.indexOf(this.outfitKey(role, kit)) : -1
    const sewn = this.sewn(role, kit, q, letter)
    this.slotsOf(atlas)[slot] = markCell(q, sewn && sewn.spot)
    if (!this.wears.has(atlas)) this.wears.set(atlas, new Map())
    this.wears.get(atlas)!.set(slot, { num, name, letter })
    if (q < 0) {
      ctx.drawImage(this.slotBase(this.team(role, kit), S), ox, oy)
      this.lettering(ctx, ox, oy, S, src, kit, num, name, undefined, sewn)
    } else {
      // his cut-outs: the club's own (cloth and crests, painted once) with his lettering on top
      ctx.clearRect(ox, oy, S, S)
      ctx.drawImage(this.manCuts(q, role, kit, num, name, S, src, sewn), ox, oy)
    }
    ctx.restore()
  }

  /** His crests again, after his club's logo picture has come: the rest of his cell stays. False = the old way, paint him whole. */
  repaintCrests(atlas: HTMLCanvasElement, slot: number, role: Role, kit: Kit): boolean {
    const mark = this.slotsOf(atlas)[slot]!, q = quarterOf(mark)
    if (q < 0) return false
    const S = atlas.width / ATLAS_GRID, ox = (slot % ATLAS_GRID) * S, oy = Math.floor(slot / ATLAS_GRID) * S
    // (a letter's cut-out has the crest's corner in it)
    const man = this.wears.get(atlas)?.get(slot)
    if (mark !== q && man) { this.paint(atlas, slot, role, kit, man.num, man.name, man.letter); return true }
    const { cuts, scale } = this.cutsOf(role), club = this.clubCuts(q, role, kit, S), ctx = atlas.getContext('2d')!
    for (const c of cuts) if (c.keys.every((k) => k.startsWith('crest'))) {
      const x = Math.floor(c.x * S), y = Math.floor(c.y * S), w = Math.ceil((c.u1 - c.u0) * S * scale) + 1, h = Math.ceil((c.v1 - c.v0) * S * scale) + 1
      ctx.clearRect(ox + x, oy + y, w, h)
      ctx.drawImage(club, x, y, w, h, ox + x, oy + y, w, h)
    }
    return true
  }

  private readonly clubCells = new Map<string, HTMLCanvasElement>()
  /** Finished cells of the men seen lately: the same ones come back every shift. */
  private readonly manCells = new Map<string, HTMLCanvasElement>()

  private manCuts(q: number, role: Role, kit: Kit, num: number, name: string, S: number, src: Source, sewn: Sewn | null): HTMLCanvasElement {
    const key = manKey({ quarter: q, size: S, num, name, fill: kit.number, outline: kit.numberOutline, numberScale: this.numberScale, logo: kit.logo?.id ?? 0, letter: sewn && sewn.letter })
    const hit = this.manCells.get(key)
    if (hit) return hit
    const cell = document.createElement('canvas')
    cell.width = cell.height = S
    const ctx = cell.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(this.clubCuts(q, role, kit, S), 0, 0)
    const { cuts, scale } = this.cutsOf(role)
    const Z = S * scale
    for (const c of cuts) {
      const keys = c.keys.filter((k) => !k.startsWith('crest'))
      if (keys.length) this.lettering(ctx, c.x * S - c.u0 * Z, c.y * S - c.v0 * Z, Z, src, kit, num, name, keys)
    }
    const room = sewn && letterRoom(this.cutsOf(role))
    if (sewn && room) {
      const [cu, cv] = LETTER_SPOTS[sewn.spot]!, half = LETTER_HALF + LETTER_PAD, u0 = cu - half, v0 = cv - half, z = S * room.scale, w = 2 * half * z, sheet = this.sheet!.canvas, P = sheet.width / 2
      ctx.save()
      ctx.beginPath()
      ctx.rect(room.x * S, room.y * S, w, w)
      ctx.clip()
      ctx.drawImage(sheet, ((q % 2) + u0) * P, ((q >> 1) + v0) * P, 2 * half * P, 2 * half * P, room.x * S, room.y * S, w, w)
      this.lettering(ctx, room.x * S - u0 * z, room.y * S - v0 * z, z, src, kit, 0, '', ['crestFront'], sewn)
      ctx.restore()
    }
    if (this.manCells.size >= 60) this.manCells.delete(this.manCells.keys().next().value!)
    this.manCells.set(key, cell)
    return cell
  }

  /** One cell of a club's cut-outs with its crests on, before any man's number. */
  private clubCuts(q: number, role: Role, kit: Kit, S: number): HTMLCanvasElement {
    const key = `${q}:${S}:${kit.logo?.id ?? 0}`
    const hit = this.clubCells.get(key)
    if (hit) return hit
    const cell = document.createElement('canvas')
    cell.width = cell.height = S
    const ctx = cell.getContext('2d', { willReadFrequently: true })!
    const { cuts, scale } = this.cutsOf(role)
    const sheet = this.sheet!.canvas
    const P = sheet.width / 2
    const Z = S * scale
    const src = this.src[role] ?? this.src.skater!
    for (const c of cuts) {
      const x = c.x * S, y = c.y * S, w = (c.u1 - c.u0) * Z, h = (c.v1 - c.v0) * Z
      ctx.drawImage(sheet, ((q % 2) + c.u0) * P, ((q >> 1) + c.v0) * P, (c.u1 - c.u0) * P, (c.v1 - c.v0) * P, x, y, w, h)
      const crests = c.keys.filter((k) => k.startsWith('crest'))
      if (crests.length) this.lettering(ctx, x - c.u0 * Z, y - c.v0 * Z, Z, src, kit, 0, '', crests)
    }
    this.clubCells.set(key, cell)
    return cell
  }

  /** Number, name and crests on an outfit whose top left corner is (ox, oy) and which is S across; `only` some of them. */
  private lettering(ctx: CanvasRenderingContext2D, ox: number, oy: number, S: number, src: Source, kit: Kit, num: number, name: string, only?: ReadonlyArray<keyof OwnerKitLayout['boxes']>, sewn?: Sewn | null): void {
    const L = src.layout
    const box = (k: keyof OwnerKitLayout['boxes']) => {
      const b = only && !only.includes(k) ? undefined : L.boxes[k]
      return b ? { x: ox + b[0] * S, y: oy + b[1] * S, w: (b[2] - b[0]) * S, h: (b[3] - b[1]) * S } : null
    }
    /** Cloth letters where the canvas stands, in its font: outline, face, and the mark that they are sewn on. */
    const sew = (str: string, px: number, room: number, fill: number, outline: number): void => {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = Math.max(1.5, px * 0.1)
      ctx.strokeStyle = css(outline)
      ctx.strokeText(str, 0, px * 0.04, room)
      ctx.fillStyle = css(fill)
      ctx.fillText(str, 0, px * 0.04, room)
      // sewn-on lettering: its texels go to 80% alpha, which the cloth shader reads as raised twill (kitDetail.ts)
      ctx.globalCompositeOperation = 'destination-out'
      ctx.strokeStyle = ctx.fillStyle = 'rgba(0,0,0,0.2)'
      ctx.lineWidth = Math.max(1.5, px * 0.1)
      ctx.strokeText(str, 0, px * 0.04, room)
      ctx.fillText(str, 0, px * 0.04, room) // (the face over its backing: a second, higher layer)
    }
    const text = (k: keyof OwnerKitLayout['boxes'], str: string, fill: number, outline: number, weight = 900) => {
      const b = box(k)
      if (!b) return
      const rot = ((L.rotation[k] ?? 0) * Math.PI) / 180
      const vertical = Math.abs(Math.sin(rot)) > 0.5
      const bw = vertical ? b.h : b.w
      const bh = vertical ? b.w : b.h
      ctx.save()
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2)
      if (L.stretch?.[k]) ctx.scale(...L.stretch[k]!)
      ctx.rotate(rot)
      const big = k.startsWith('number') ? this.numberScale : 1
      const px = Math.max(6, Math.round(bh * 0.95 * big))
      // the club's number font when it wears an identity kit (the name bar keeps the block face)
      const own = k === 'name' ? kit.art?.kit.name?.font : kit.art?.kit.numbers.font
      ctx.font = own ? numberFontCss(own, px) : `${weight} ${px}px "Arial Black", Impact, sans-serif`
      sew(str, px, bw * big, fill, outline)
      ctx.restore()
    }
    const numStr = String(num)
    text('numberBack', numStr, kit.number, kit.numberOutline)
    // on this unwrap the arm numbers sit on the sleeve, below any yoke
    const arm = kit.art ? shoulderNumber(kit.art.kit, false) : null
    const armFill = arm?.fill ?? kit.number
    const armLine = arm ? arm.outline ?? arm.fill : kit.numberOutline
    text('numberLeft', numStr, armFill, armLine)
    text('numberRight', numStr, armFill, armLine)
    const bar = kit.art?.kit.name
    if (name) text('name', name.toUpperCase(), bar?.fill ?? kit.number, bar ? bar.outline ?? bar.fill : kit.numberOutline, 800)
    // crests: the team roundel (front) and shoulder patches
    for (const k of ['crestFront', 'crestLeft', 'crestRight'] as const) {
      const b = box(k)
      if (!b) continue
      if (kit.art || kit.logo) {
        // the club's own logo picture or crest, upright in its box
        // the skater's chest crest is a full-size one (28 cm) at crest height, not the small roundel the sheet was made for
        const chest = k === 'crestFront'
        const sewnOn = chest ? undefined : kit.art?.kit.patch, own = sewnOn?.startsWith('image:') ? madePicture(sewnOn.slice(6)) : null
        if (sewnOn === 'none' || (kit.logo && !chest && !own && !kit.logo.small)) continue
        const side = chest ? S * OWN.torsoCm * 28 : Math.min(b.w, b.h) * 0.98
        const cy = chest ? oy + S * CREST_V : b.y + b.h / 2
        const rot = ((L.rotation[k] ?? 0) * Math.PI) / 180
        ctx.save()
        ctx.translate(b.x + b.w / 2, cy)
        if (L.stretch?.[k]) ctx.scale(...L.stretch[k]!)
        ctx.rotate(rot)
        if (own) { const f = side / Math.max(own.naturalWidth, own.naturalHeight); ctx.drawImage(own, (-own.naturalWidth * f) / 2, (-own.naturalHeight * f) / 2, own.naturalWidth * f, own.naturalHeight * f) }
        else if (kit.logo) ctx.drawImage(kit.logo.canvas, -side / 2, -side / 2, side, side)
        else drawSewnCrest(ctx, kit.art!.crest, -side / 2, -side / 2, side, crestKeyline(kit.art!.kit))
        ctx.restore()
        continue
      }
      const r = Math.min(b.w, b.h) * 0.48
      const cx = b.x + b.w / 2
      const cy = b.y + b.h / 2
      ctx.fillStyle = css(kit.trim)
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = css(kit.jersey)
      ctx.beginPath()
      ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = css(kit.trim2)
      ctx.beginPath()
      ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2)
      ctx.fill()
    }
    // the captain's C, an alternate's A
    if (sewn) {
      const [u, v] = LETTER_SPOTS[sewn.spot]!, px = (LETTER_CAP * S) / 0.71 // (a capital is about 0.71 of its font's size)
      ctx.save()
      ctx.translate(ox + u * S, oy + v * S)
      ctx.font = kit.art ? numberFontCss(kit.art.kit.numbers.font, px) : `900 ${Math.round(px)}px "Arial Black", Impact, sans-serif`
      sew(sewn.letter, px, 2 * LETTER_HALF * S * 0.88, sewn.fill, sewn.outline)
      ctx.restore()
    }
  }
}

/** The owner kit atlas: 6×6 player slots (same slot numbering as the procedural atlas). */
export function buildOwnerAtlasCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = OWNER_SLOT_PX * ATLAS_GRID
  // CPU-backed (see textures.ts buildAtlasCanvas): uploads never read back from the GPU
  c.getContext('2d', { willReadFrequently: true })
  return c
}

const loader = new THREE.TextureLoader()

export async function loadTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
  const t = await loader.loadAsync(url)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

/**
 * The gear material (helmet, gloves, skates, pads, face): the owner's texture,
 * with its accent colour (yellow / gold texels) swapped for `accent` and the
 * skater's white helmet shell (decals and all) painted in `helmet`.
 */
export function gearMaterial(map: THREE.Texture, normal: THREE.Texture, accent: number, goalie = false, helmet = 0xf4f4f2, mask = { base: 0x101010, line: accent }, set: GoalieGear = { design: 0, base: 0xf2f2f0, main: accent, second: 0x202020 }): THREE.MeshStandardMaterial {
  normal.channel = 1
  const m = new THREE.MeshStandardMaterial({ map, normalMap: normal, roughness: 0.32, metalness: 0 })
  const uAccent = { value: new THREE.Color(accent) }
  const uSkin = { value: new THREE.Color(SKIN_TONES[2]) }
  m.userData.uSkin = uSkin
  m.userData.uAccent = uAccent
  const uHelmet = { value: new THREE.Color(helmet) }
  m.userData.uHelmet = uHelmet
  const uMask = { value: new THREE.Color(mask.base) }
  const uMaskLine = { value: new THREE.Color(mask.line) }
  m.userData.uMask = uMask
  m.userData.uMaskLine = uMaskLine
  const gear = paintGoalie(goalieUniforms(), set)
  m.userData.goalieSet = gear
  // (how far his blocker fist is open round a bottle: 0 = closed on the stick, bottle.ts fistOpens)
  const uFist = { value: 0 }
  if (goalie) m.userData.uFist = uFist
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uAccent = uAccent
    shader.uniforms.uHelmet = uHelmet
    shader.uniforms.uMask = uMask
    shader.uniforms.uMaskLine = uMaskLine
    Object.assign(shader.uniforms, gear)
    shader.uniforms.uSkin = uSkin
    shader.uniforms.uGoalieAtlas = { value: goalie ? 1 : 0 }
    // (one program for all: a body without the attribute reads nothing there, and its uFist stays 0)
    shader.uniforms.uFist = uFist
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 fist;\nuniform float uFist;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += fist * uFist;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uHelmet; uniform vec3 uMask; uniform vec3 uMaskLine; uniform vec3 uSkin; uniform float uGoalieAtlas;\nfloat inBox(vec2 p, vec4 b) { return step(b.x, p.x) * step(p.x, b.z) * step(b.y, p.y) * step(p.y, b.w); }' + GOALIE_PAINT)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    vec3 c = diffuseColor.rgb;
    // Translate the goalie face island to skater coordinates. Eyes have
    // their own quadrant. Leave the mouth interior and all gear alone.
    vec2 uv = vMapUv + uGoalieAtlas * vec2(0.5);
    bool face = uv.x >= 0.5 && uv.x <= 1.0 && uv.y >= 0.5 && uv.y < 0.83;
    // Scale linear albedo relative to the painted cheek, retaining local
    // colour ratios, freckles, lip colour and the normal map's highlights.
    if (face) {
      diffuseColor.rgb = c * uSkin / vec3(0.745, 0.355, 0.215);
      // Soft ice bounce under the visor. Scale by the painted detail so
      // brows and stubble stay darker even in deep helmet shadow.
      float bounce = 0.033 + 0.17 * (1.0 - smoothstep(0.02, 0.38, uSkin.g))
        + 0.13 * (1.0 - smoothstep(0.02, 0.1, uSkin.g));
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.9, 1.05, 1.15) * bounce * 0.35;
    } else {
      // p runs down the sheet, like the picture. His kit fills the top left quarter of the skater's sheet and the
      // top half of the goalie's; the mouth and eyes are elsewhere.
      vec2 p = vec2(vMapUv.x, 1.0 - vMapUv.y);
      float kitArea = step(p.y, 0.5) * step(p.x, uGoalieAtlas > 0.5 ? 1.0 : 0.5);
      // How much of the texel is the artist's gold: red with no blue. Taken out and put back in the team's
      // colour, so soft edges against white or black leave no gold line.
      vec3 gold = uGoalieAtlas > 0.5 ? vec3(0.539, 0.342, 0.0) : vec3(0.973, 0.462, 0.008);
      float k = clamp((c.r - c.b) / (gold.r - gold.b), 0.0, 1.0) * kitArea;
      // (what is left under gold is white, black or grey: the picture's own colour noise would show as speckle)
      diffuseColor.rgb = mix(c, vec3(max(c.b - gold.b * k, 0.0)), smoothstep(0.02, 0.12, k)) + uAccent * k;
      // The goalie's mask: black shell to the club's colour, gold lines to its trim, the cage steel; no maker's name on his stick.
      float shellG = max(max(inBox(p, vec4(0.500, 0.442, 0.620, 0.500)), inBox(p, vec4(0.893, 0.198, 0.967, 0.256))), inBox(p, vec4(0.937, 0.136, 0.993, 0.192))) * uGoalieAtlas;
      vec3 painted = uMask * clamp(1.0 - k - c.b, 0.0, 1.0) + uMaskLine * k + vec3(c.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, painted, shellG);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.70), inBox(p, vec4(0.755, 0.445, 0.840, 0.500)) * uGoalieAtlas);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93), max(inBox(p, vec4(0.024, 0.333, 0.066, 0.414)), inBox(p, vec4(0.432, 0.333, 0.474, 0.416))) * uGoalieAtlas);
      // The skater's stick and puck carry the maker's name in black and grey letters: every neutral texel there becomes the shaft's grey,
      // the club-coloured bands (k) and the blue-grey tape left as they are.
      float makerS = max(inBox(p, vec4(0.466, 0.0, 0.499, 0.425)), inBox(p, vec4(0.428, 0.112, 0.467, 0.188))) * (1.0 - uGoalieAtlas);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.0052), makerS * (1.0 - smoothstep(0.05, 0.2, k)) * (1.0 - smoothstep(0.004, 0.01, c.b - c.r)));
      // The skater's helmet: its own patch of the unwrap.
      // White texels take the club's colour; the maker's decals on the shell go under the paint.
      float shell = max(inBox(p, vec4(0.262, 0.19, 0.47, 0.328)), inBox(p, vec4(0.222, 0.235, 0.263, 0.256)))
        * smoothstep(0.25, 0.7, min(c.r, min(c.g, c.b)));
      float decal = max(max(inBox(p, vec4(0.293, 0.262, 0.334, 0.281)), inBox(p, vec4(0.391, 0.262, 0.432, 0.281))),
        max(max(inBox(p, vec4(0.301, 0.282, 0.318, 0.300)), inBox(p, vec4(0.407, 0.282, 0.424, 0.300))), inBox(p, vec4(0.354, 0.276, 0.371, 0.286))));
      diffuseColor.rgb = mix(diffuseColor.rgb, uHelmet, max(shell, decal) * (1.0 - uGoalieAtlas));
      if (uGoalieAtlas > 0.5) diffuseColor.rgb = goaliePaint(p, diffuseColor.rgb);
    }
  }`
      )
      // (his pads and blocker: the old set's swirls are in its relief too; ours are the seams of what is painted)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (gearFlat > 0.0) { normal = normalize(mix(normal, nonPerturbedNormal, gearFlat)); vec3 gx_ = dFdx(vViewPosition), gy_ = dFdy(vViewPosition), r1_ = cross(gy_, normal), r2_ = cross(normal, gx_); float det_ = dot(gx_, r1_); normal = normalize(abs(det_) * normal + 0.004 * sign(det_) * (dFdx(gearHeight) * r1_ + dFdy(gearHeight) * r2_)); }`)
  }
  m.customProgramCacheKey = () => 'owner-gear-v9'
  return applyKitDetail(m, goalie ? 'goalieGear' : 'gear')
}

export function clothesMaterial(atlas: THREE.Texture, normal: THREE.Texture, sheet?: ReturnType<typeof sheetUniforms>): THREE.MeshStandardMaterial {
  const n = normal.clone()
  n.channel = 1
  const cloth = new THREE.MeshStandardMaterial({ map: atlas, normalMap: n, roughness: 0.68, metalness: 0 })
  cloth.normalScale.setScalar(1.65)
  // Lit by the arena only. (A glow used to be added along every edge and fold so a black kit would not go flat; it lit
  // up whether light reached it or not and made the uniform look wet. Max picked the deep black without it, 2026-12-23.)
  if (sheet) cloth.userData.kitSheet = sheet
  cloth.customProgramCacheKey = () => 'owner-cloth-v4'
  return applyKitDetail(cloth, 'clothes')
}

export function visorMaterial(): THREE.MeshStandardMaterial {
  // clear polycarbonate (owner, 2026-11): a sharp glint and the face through it
  // in its own colour (thinner than it was, with the shine made up: a heavier tint greyed the skin)
  // One thin shell. Separate front and back draws invalidate the shared material twice per player.
  return new THREE.MeshStandardMaterial({ forceSinglePass: true, color: 0xcfe2ee, transparent: true, opacity: 0.075, roughness: 0.04, metalness: 0.55, envMapIntensity: 3.4, depthWrite: false, side: THREE.DoubleSide })
}
