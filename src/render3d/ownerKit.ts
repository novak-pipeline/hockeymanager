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

import { SKIN_TONES } from '../domain/skinTone'
import * as THREE from 'three'
import { applyKitDetail } from './kitDetail'
import type { Kit } from './palette'
import type { OwnerKitLayout, OwnerTextures } from './gltfAthlete'
import { ATLAS_GRID } from './textures'
import { drawSewnCrest } from '@render2d/clubArt/crest'
import { crestKeyline, numberFontCss, shoulderNumber, type ResolvedBand, type ResolvedKit } from '@render2d/clubArt/kit'
import { CHECK_CM, CREST_Y, paintBody, sleeveCloth } from '@render2d/clubArt/pattern'

/** Pixels per player slot in the owner kit atlas (6×6 slots → 3072²). */
export const OWNER_SLOT_PX = 512

type Role = 'skater' | 'goalie'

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

function bandAt(bands: ResolvedBand[], dcm: number, start: number): number | null {
  let d = start
  for (const b of bands) {
    if (dcm >= d && dcm < d + b.width) return b.hex
    d += b.width
  }
  return null
}

const rgbArr = (h: number): number[] => [(h >> 16) & 255, (h >> 8) & 255, h & 255]

/** Sweater body maps: hem to collar on the owner unwrap, in cm, and the pixels they are drawn at. */
const BODY_CM = (0.5 - OWN.backHem) / OWN.torsoCm
const MAP_PX = 256

/** One club sweater ready to sample: its body design front and back (pattern.ts), and its sleeve cloth. */
interface SpecMaps { k: ResolvedKit; front: Uint8ClampedArray; back: Uint8ClampedArray; sleeve: number[]; check: number[] | null }

function specMaps(k: ResolvedKit): SpecMaps {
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
  return { k, front: map('front'), back: map('back'), sleeve: rgbArr(cloth.hex), check: cloth.check === undefined ? null : rgbArr(cloth.check) }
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
  if ((du / 0.05) ** 2 + (dv / 0.085) ** 2 < 1) return rgbArr(k.collar.hex)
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
    if (!m.check) return m.sleeve
    // buffalo check: dark warp and weft, darkest where they cross
    const dark = (Math.floor(dcm / CHECK_CM) & 1) + (Math.floor((v * 100) / 2.4) & 1)
    const a = dark === 0 ? 0 : dark === 1 ? 0.55 : 0.8
    return m.sleeve.map((c, i) => c + (m.check![i]! - c) * a)
  }
  // the body design: hem at the sheet's outer edges, collar at the neck hole; the back is unwrapped upside down,
  // so the viewer's left on the back is the sheet's right
  const front = v >= 0.5
  const up = front ? (OWN.frontHem - v) / (OWN.frontHem - 0.5) : (v - OWN.backHem) / (0.5 - OWN.backHem)
  const x = ((u - 0.5) / 0.16) * (front ? 1 : -1)
  // the design is on the body: it stops at the arm seams
  const seam = k.pattern?.style === 'blanket' || k.pattern?.style === 'chestBand' ? 0.8 : 1.1
  if (Math.abs(x) > seam && up > 0.45) return m.sleeve
  const px = Math.max(0, Math.min(MAP_PX - 1, Math.floor(((x + 1) / 2) * MAP_PX)))
  const py = Math.max(0, Math.min(MAP_PX - 1, Math.floor((1 - up) * MAP_PX)))
  const i = (py * MAP_PX + px) * 4
  const d = front ? m.front : m.back
  return [d[i]!, d[i + 1]!, d[i + 2]!]
}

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

  has(role: Role): boolean {
    return !!this.src[role]
  }

  /** The team's sweater (no number): kit colour per texel class × shade. Cached per kit. */
  team(role: Role, kit: Kit): HTMLCanvasElement {
    const kitSpec = kit.art ? kit.art.kit : null
    const key = `${role}:${kit.jersey}:${kit.trim}:${kit.trim2}:${kit.pants}:${kit.socks}:${this.flatten}${kitSpec ? ':' + JSON.stringify(kitSpec) : ''}`
    const hit = this.teams.get(key)
    if (hit) return hit
    const s = this.src[role] ?? this.src.skater!
    const spec = kitSpec ? specMaps(kitSpec) : null
    const c = document.createElement('canvas')
    c.width = c.height = s.size
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    const out = ctx.createImageData(s.size, s.size)
    const o = out.data
    const pal: number[][] = [[0, 0, 0], ...[kit.jersey, kit.trim, kit.trim2, kit.pants, kit.socks].map((h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255])]
    const { d, k } = s
    for (let i = 0; i < o.length; i += 4) {
      const px = (i / 4) % s.size
      const py = (i / 4 - px) / s.size
      const cls = spec ? garmentAt(px / s.size, py / s.size) : Math.round(k[i]! / 40)
      if (cls <= 0 || cls > 5) {
        o[i] = d[i]!
        o[i + 1] = d[i + 1]!
        o[i + 2] = d[i + 2]!
      } else {
        // (a club kit: plain cloth, or the sweater's weave, without the stitching of the owner's stripes)
        const weave = (BACK_MEND.cloth + (py % BACK_MEND.period)) * s.size + BACK_MEND.x0 + (px % BACK_MEND.period)
        const sh0 = !spec ? k[i + 1]! / 200 : cls === 1 && s.size === BACK_MEND.size ? k[weave * 4 + 1]! / 200 : 1
        const sh = sh0 + (Math.min(1, 0.55 + sh0 * 0.45) - sh0) * this.flatten
        const p = spec ? specTexel(spec, cls, px / s.size, py / s.size) : pal[cls]!
        o[i] = p[0]! * sh
        o[i + 1] = p[1]! * sh
        o[i + 2] = p[2]! * sh
      }
      o[i + 3] = 255
    }
    ctx.putImageData(out, 0, 0)
    if (this.teams.size > 8) this.teams.clear()
    this.teams.set(key, c)
    return c
  }

  /**
   * An official's sweater: the team() sweater in white / black, with vertical
   * black stripes over the sweater texels (U columns of the owner's unwrap run
   * up the body) — no number, name or crest.
   */
  paintOfficial(atlas: HTMLCanvasElement, slot: number, kit: Kit, stripes = 16): void {
    const src = this.src.skater!
    const base = this.team('skater', kit)
    const c = document.createElement('canvas')
    c.width = c.height = src.size
    const ctx0 = c.getContext('2d', { willReadFrequently: true })!
    ctx0.drawImage(base, 0, 0)
    const img = ctx0.getImageData(0, 0, src.size, src.size)
    const o = img.data
    for (let i = 0; i < o.length; i += 4) {
      if (Math.round(src.k[i]! / 40) !== 1) continue // sweater body only
      const u = ((i / 4) % src.size) / src.size
      if (Math.floor(u * stripes * 2) % 2 === 0) continue
      const sh = src.k[i + 1]! / 200
      o[i] = o[i + 1] = o[i + 2] = 18 * sh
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

  /** Paint one player's sweater into his slot of the kit atlas. */
  paint(atlas: HTMLCanvasElement, slot: number, role: Role, kit: Kit, num: number, name: string): void {
    const ctx = atlas.getContext('2d')!
    const S = atlas.width / ATLAS_GRID
    const ox = (slot % ATLAS_GRID) * S
    const oy = Math.floor(slot / ATLAS_GRID) * S
    const src = this.src[role] ?? this.src.skater!
    ctx.save()
    ctx.beginPath()
    ctx.rect(ox, oy, S, S)
    ctx.clip()
    ctx.drawImage(this.slotBase(this.team(role, kit), S), ox, oy)
    const L = src.layout
    const box = (k: keyof OwnerKitLayout['boxes']) => {
      const b = L.boxes[k]
      return b ? { x: ox + b[0] * S, y: oy + b[1] * S, w: (b[2] - b[0]) * S, h: (b[3] - b[1]) * S } : null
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
      ctx.rotate(rot)
      const big = k.startsWith('number') ? this.numberScale : 1
      const px = Math.max(6, Math.round(bh * 0.95 * big))
      // the club's number font when it wears an identity kit (the name bar keeps the block face)
      ctx.font = kit.art && k.startsWith('number') ? numberFontCss(kit.art.kit.numbers.font, px) : `${weight} ${px}px "Arial Black", Impact, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = Math.max(1.5, px * 0.1)
      ctx.strokeStyle = css(outline)
      ctx.strokeText(str, 0, px * 0.04, bw * big)
      ctx.fillStyle = css(fill)
      ctx.fillText(str, 0, px * 0.04, bw * big)
      // sewn-on lettering: its texels go to 80% alpha, which the cloth shader reads as raised twill (kitDetail.ts)
      ctx.globalCompositeOperation = 'destination-out'
      ctx.strokeStyle = ctx.fillStyle = 'rgba(0,0,0,0.2)'
      ctx.lineWidth = Math.max(1.5, px * 0.1)
      ctx.strokeText(str, 0, px * 0.04, bw * big)
      ctx.fillText(str, 0, px * 0.04, bw * big) // (the face over its backing: a second, higher layer)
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
    if (name) text('name', name.toUpperCase(), kit.number, kit.numberOutline, 800)
    // crests: the team roundel (front) and shoulder patches
    for (const k of ['crestFront', 'crestLeft', 'crestRight'] as const) {
      const b = box(k)
      if (!b) continue
      if (kit.art) {
        // the club's own crest, upright in its box
        // the skater's chest crest is a full-size one (28 cm) at crest height, not the small roundel the sheet was made for
        const chest = k === 'crestFront'
        const side = chest ? S * OWN.torsoCm * 28 : Math.min(b.w, b.h) * 0.98
        const cy = chest ? oy + S * (OWN.frontHem - CREST_Y * (OWN.frontHem - 0.5)) : b.y + b.h / 2
        const rot = ((L.rotation[k] ?? 0) * Math.PI) / 180
        ctx.save()
        ctx.translate(b.x + b.w / 2, cy)
        ctx.rotate(rot)
        drawSewnCrest(ctx, kit.art.crest, -side / 2, -side / 2, side, crestKeyline(kit.art.kit))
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
    ctx.restore()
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
export function gearMaterial(map: THREE.Texture, normal: THREE.Texture, accent: number, goalie = false, helmet = 0xf4f4f2, mask = { base: 0x101010, line: accent }): THREE.MeshStandardMaterial {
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
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uAccent = uAccent
    shader.uniforms.uHelmet = uHelmet
    shader.uniforms.uMask = uMask
    shader.uniforms.uMaskLine = uMaskLine
    shader.uniforms.uSkin = uSkin
    shader.uniforms.uGoalieAtlas = { value: goalie ? 1 : 0 }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uAccent; uniform vec3 uHelmet; uniform vec3 uMask; uniform vec3 uMaskLine; uniform vec3 uSkin; uniform float uGoalieAtlas;\nfloat inBox(vec2 p, vec4 b) { return step(b.x, p.x) * step(p.x, b.z) * step(b.y, p.y) * step(p.y, b.w); }')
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
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.76, 1.28, 1.55) * bounce;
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
    }
  }`
      )
  }
  m.customProgramCacheKey = () => 'owner-gear-v7'
  return applyKitDetail(m, goalie ? 'goalieGear' : 'gear')
}

export function clothesMaterial(atlas: THREE.Texture, normal: THREE.Texture): THREE.MeshStandardMaterial {
  const n = normal.clone()
  n.channel = 1
  const cloth = new THREE.MeshStandardMaterial({ map: atlas, normalMap: n, roughness: 0.68, metalness: 0 })
  cloth.normalScale.setScalar(1.65)
  cloth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
      float nap = pow(edge, 3.0);
      // Loose fibre catches the arena light whatever the dye: without it a black kit is a hole with no legs in it.
      // It follows the thread (kitTex, kitDetail.ts), so close up it is what shows the weave of a dark sweater.
      float fuzz = (0.35 + edge) * (0.4 + 1.2 * kitTex.b) * (1.0 - 0.75 * dot(diffuseColor.rgb, vec3(0.3333)));
      outgoingLight += nap * (diffuseColor.rgb + vec3(0.13, 0.15, 0.18)) * 0.5 + vec3(0.0155, 0.0165, 0.0185) * fuzz;
      #include <opaque_fragment>`)
  }
  cloth.customProgramCacheKey = () => 'owner-cloth-v2'
  return applyKitDetail(cloth, 'clothes')
}

export function visorMaterial(): THREE.MeshStandardMaterial {
  // clear polycarbonate (owner, 2026-11): a sharp glint and the face through it
  // in its own colour (thinner than it was, with the shine made up: a heavier tint greyed the skin)
  // One thin shell. Separate front and back draws invalidate the shared material twice per player.
  return new THREE.MeshStandardMaterial({ forceSinglePass: true, color: 0xcfe2ee, transparent: true, opacity: 0.075, roughness: 0.04, metalness: 0.55, envMapIntensity: 3.4, depthWrite: false, side: THREE.DoubleSide })
}
