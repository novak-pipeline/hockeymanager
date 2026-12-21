/**
 * Procedural club crests from a club's identity spec (domain/clubIdentity CrestSpec): an outline
 * shape (shield, roundel, pennant...), a rim, the field, an original emblem (emblems.ts) and the
 * club's abbreviation in a clean type. Deterministic, pure data: `crestArt()` returns layers of
 * SVG path strings that the React <ClubCrest> draws as SVG and the 3D jersey painter draws on a
 * canvas (Path2D). Two levels of detail: 'small' (badges under ~40 px: bolder rim, bigger emblem,
 * no lettering) and 'full'. A default-league club whose identity matches the shipped art (crestImages.ts) also
 * carries `image`: the drawn crest with its name, which every painter prefers; the layers stay as the fallback.
 */
import type { CrestShape, CrestSpec, KitColour } from '@domain/clubIdentity'
import { circle, ellipse, place, poly } from './geom'
import { emblemFor, type Ink } from './emblems'
import { hexOfRole, lum, mostLegible, reads, type ClubPalette } from './colour'
import { crestImage, crestImageUrl } from './crestImages'

export type CrestLod = 'small' | 'full'

export interface CrestLayer {
  d: string
  fill?: string
  stroke?: string
  sw?: number
  evenodd?: boolean
}

export interface CrestText {
  str: string
  x: number
  y: number
  size: number
  /** Widest the text may run (viewBox units). */
  maxW: number
  fill: string
}

export interface CrestArt {
  /** viewBox is always 0 0 100 100. */
  layers: CrestLayer[]
  text?: CrestText
  /** Field / charge / accent / rim colours as #hex, for callers that tint around the crest. */
  inks: { field: string; charge: string; accent: string; rim: string }
  /** The shipped crest image (URL, square, transparent) for this level of detail, when the club has one. */
  image?: string
}

export interface CrestInput {
  abbr: string
  palette: ClubPalette
  crest?: CrestSpec
}

/** The type stack for crest lettering (UI and canvas). */
export const CREST_FONT = `"Segoe UI", Inter, "Helvetica Neue", Arial, sans-serif`

interface ShapeDef {
  d: string
  /** Point the insets scale about. */
  c: [number, number]
  full: { e: [number, number, number]; t?: [number, number, number] }
  small: { e: [number, number, number] }
}

const SHAPES: Record<CrestShape, ShapeDef> = {
  shield: { d: 'M13 7 L87 7 L87 46 C87 72 69 86 50 96 C31 86 13 72 13 46 Z', c: [50, 46], full: { e: [50, 36, 0.52], t: [50, 71, 14] }, small: { e: [50, 45, 0.74] } },
  roundel: { d: circle(50, 50, 47), c: [50, 50], full: { e: [50, 39, 0.54], t: [50, 74, 13] }, small: { e: [50, 50, 0.72] } },
  diamond: { d: poly(50, 3, 97, 50, 50, 97, 3, 50), c: [50, 50], full: { e: [50, 43, 0.5], t: [50, 70, 11] }, small: { e: [50, 50, 0.6] } },
  pennant: { d: 'M9 6 L91 6 L91 30 L50 97 L9 30 Z', c: [50, 34], full: { e: [50, 44, 0.48], t: [50, 18.5, 12] }, small: { e: [50, 36, 0.6] } },
  hexagon: { d: poly(50, 3, 91, 26.5, 91, 73.5, 50, 97, 9, 73.5, 9, 26.5), c: [50, 50], full: { e: [50, 39, 0.54], t: [50, 73, 13] }, small: { e: [50, 50, 0.68] } },
  oval: { d: ellipse(50, 50, 40, 47), c: [50, 50], full: { e: [50, 38, 0.54], t: [50, 74, 13] }, small: { e: [50, 50, 0.7] } },
  wordmark: { d: 'M4 30 Q4 22 12 22 L88 22 Q96 22 96 30 L96 70 Q96 78 88 78 L12 78 Q4 78 4 70 Z', c: [50, 50], full: { e: [26, 50, 0.4], t: [64, 51, 20] }, small: { e: [50, 50, 0.48] } },
  triangle: { d: 'M50 5 L95 90 Q96 93 92 93 L8 93 Q4 93 5 90 Z', c: [50, 62], full: { e: [50, 56, 0.44], t: [50, 82, 11] }, small: { e: [50, 62, 0.5] } },
  banner: { d: 'M12 5 L88 5 L88 95 L50 78 L12 95 Z', c: [50, 45], full: { e: [50, 33, 0.5], t: [50, 66, 13] }, small: { e: [50, 42, 0.66] } },
}

/** Emblem and ribbon height on a crest that carries its name. */
const NAMED: Record<CrestShape, { e: [number, number, number]; y: number }> = {
  shield: { e: [50, 35, 0.52], y: 72 },
  roundel: { e: [50, 36, 0.54], y: 73 },
  diamond: { e: [50, 38, 0.46], y: 67 },
  pennant: { e: [50, 32, 0.46], y: 65 },
  hexagon: { e: [50, 37, 0.54], y: 74 },
  oval: { e: [50, 36, 0.52], y: 73 },
  wordmark: { e: [50, 38, 0.42], y: 68 },
  triangle: { e: [50, 53, 0.4], y: 81 },
  banner: { e: [50, 36, 0.54], y: 72 },
}

const hex = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`

/** Resolve the crest's three inks, swapping any that would not show. */
export function crestInks(p: ClubPalette, spec?: CrestSpec): { field: number; charge: number; accent: number; rim: number; text: number } {
  const roles: KitColour[] = spec?.colours?.length ? spec.colours : ['primary', 'secondary', 'tertiary']
  const field = hexOfRole(roles[0] ?? 'primary', p)
  const pool = [p.secondary, p.tertiary ?? p.secondary, 0xffffff, 0x111111, p.primary]
  let charge = hexOfRole(roles[1] ?? 'secondary', p)
  if (!reads(charge, field)) charge = mostLegible(field, pool)
  let accent = hexOfRole(roles[2] ?? 'tertiary', p)
  if (!reads(accent, field, 0.18)) {
    // keep two inks when the palette allows: another colour that reads on the field and is not the charge
    const alt = [p.tertiary ?? p.secondary, p.secondary, 0xffffff, 0x111111].find((c) => reads(c, field, 0.18) && reads(c, charge, 0.12))
    accent = alt ?? charge
  }
  // the rim frames the field: the outline colour when it shows, else the charge
  const rim = reads(accent, field, 0.18) ? accent : charge
  // lettering must read even when the charge is a mid-tone
  const text = Math.abs(lum(charge) - lum(field)) >= 0.32 ? charge : mostLegible(field, [0xffffff, 0x111111, charge])
  return { field, charge, accent, rim, text }
}

/** The crest as drawable layers. */
export function crestArt(input: CrestInput, lod: CrestLod = 'full'): CrestArt {
  const spec = input.crest
  const shape = SHAPES[spec?.shape ?? 'shield'] ?? SHAPES.shield
  const ink = crestInks(input.palette, spec)
  const [cx, cy] = shape.c
  const layers: CrestLayer[] = []
  const inset = (k: number): string => place(shape.d, k, cx, cy, cx, cy)
  // a hairline dark edge so light rims read on light screens, then the rim, then the field
  layers.push({ d: shape.d, fill: hex(ink.rim), stroke: 'rgba(0,0,0,0.45)', sw: lod === 'small' ? 2.4 : 1.4 })
  layers.push({ d: inset(lod === 'small' ? 0.8 : 0.88), fill: hex(ink.field) })
  if (lod === 'full') layers.push({ d: inset(0.8), stroke: hex(ink.charge), sw: 1.3 })
  // a crest lettered with its name (the farm clubs): the emblem above, the name on a ribbon across the badge
  const named = lod === 'full' && spec?.name ? NAMED[spec.shape] : undefined
  const [ex, ey, es] = lod === 'small' ? shape.small.e : named?.e ?? shape.full.e
  const inkHex = (i: Ink): string => hex(i === 'c' ? ink.charge : i === 'a' ? ink.accent : ink.field)
  for (const part of emblemFor(spec?.motif ?? '', input.abbr)) {
    const layer: CrestLayer = { d: place(part.d, es, ex, ey) }
    if (part.fill) layer.fill = inkHex(part.fill)
    if (part.stroke) {
      layer.stroke = inkHex(part.stroke)
      layer.sw = (part.sw ?? 2) * es
    }
    if (part.evenodd) layer.evenodd = true
    layers.push(layer)
  }
  const art: CrestArt = { layers, inks: { field: hex(ink.field), charge: hex(ink.charge), accent: hex(ink.accent), rim: hex(ink.rim) } }
  const image = crestImageUrl(spec, lod)
  if (image) art.image = image
  if (named) {
    const y0 = named.y - 9.5
    const y1 = named.y + 9.5
    layers.push({ d: poly(1, y0 + 4, 14, y0 + 4, 14, y1 + 4, 1, y1 + 4, 6, named.y + 4), fill: hex(ink.rim), stroke: hex(ink.field), sw: 1.2 })
    layers.push({ d: poly(99, y0 + 4, 86, y0 + 4, 86, y1 + 4, 99, y1 + 4, 94, named.y + 4), fill: hex(ink.rim), stroke: hex(ink.field), sw: 1.2 })
    layers.push({ d: poly(7, y0, 93, y0, 93, y1, 7, y1), fill: hex(ink.charge), stroke: hex(ink.field), sw: 1.8 })
    art.text = { str: spec!.name!.toUpperCase(), x: 50, y: named.y + 0.4, size: 15, maxW: 78, fill: hex(mostLegible(ink.charge, [ink.field, 0x111111, 0xffffff])) }
    return art
  }
  const t = shape.full.t
  if (lod === 'full' && t && input.abbr) {
    const maxW = spec?.shape === 'wordmark' ? 56 : spec?.shape === 'pennant' ? 62 : spec?.shape === 'diamond' ? 34 : spec?.shape === 'triangle' ? 40 : 46
    art.text = { str: input.abbr.toUpperCase(), x: t[0], y: t[1], size: t[2], maxW, fill: hex(ink.text) }
  }
  return art
}

/** Draw a crest onto a canvas at (x, y) with side `size` (the 3D jersey painter, the kit sheet). */
export function drawCrest(ctx: CanvasRenderingContext2D, art: CrestArt, x: number, y: number, size: number): void {
  // the shipped crest art once it has loaded (preloadCrestImages at start-up); the vector crest until then
  const img = art.image ? crestImage(art.image) : null
  if (img) {
    ctx.drawImage(img, x, y, size, size)
    return
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 100, size / 100)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const l of art.layers) {
    const p = new Path2D(l.d)
    if (l.fill) {
      ctx.fillStyle = l.fill
      ctx.fill(p, l.evenodd ? 'evenodd' : 'nonzero')
    }
    if (l.stroke) {
      ctx.strokeStyle = l.stroke
      ctx.lineWidth = l.sw ?? 1
      ctx.stroke(p)
    }
  }
  if (art.text) {
    const t = art.text
    ctx.fillStyle = t.fill
    ctx.font = `800 ${t.size}px ${CREST_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(t.str, t.x, t.y, t.maxW)
  }
  ctx.restore()
}

const edged = new Map<string, HTMLCanvasElement>()

/** A crest sewn on a sweater: `drawCrest` with a stitched edge in `keyline` (kit.ts crestKeyline), so it lifts off dark cloth. */
export function drawSewnCrest(ctx: CanvasRenderingContext2D, art: CrestArt, x: number, y: number, size: number, keyline: number | null): void {
  if (keyline === null) {
    drawCrest(ctx, art, x, y, size)
    return
  }
  const n = Math.max(8, Math.round(size))
  const ready = !art.image || crestImage(art.image) !== null
  const key = `${art.image ?? JSON.stringify(art.layers)}:${keyline}:${n}`
  let c = ready ? edged.get(key) : undefined
  if (!c) {
    const w = Math.max(1, n * 0.025)
    const sil = document.createElement('canvas')
    sil.width = sil.height = n
    const sc = sil.getContext('2d')!
    drawCrest(sc, art, w, w, n - w * 2)
    sc.globalCompositeOperation = 'source-in'
    sc.fillStyle = hex(keyline)
    sc.fillRect(0, 0, n, n)
    c = document.createElement('canvas')
    c.width = c.height = n
    const cc = c.getContext('2d')!
    for (let i = 0; i < 12; i++) cc.drawImage(sil, Math.cos((i * Math.PI) / 6) * w, Math.sin((i * Math.PI) / 6) * w)
    drawCrest(cc, art, w, w, n - w * 2)
    if (ready) {
      if (edged.size > 32) edged.clear()
      edged.set(key, c)
    }
  }
  ctx.drawImage(c, x, y, size, size)
}
