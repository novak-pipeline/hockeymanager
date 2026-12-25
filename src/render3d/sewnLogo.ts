/**
 * A club's own logo picture sewn on its sweaters (chest and shoulders). The pictures come from the player's mod folder
 * (setTeamLogos); the game ships none. Each is cut to its own shape once, given a thin sewn edge, and kept on the club's Kit,
 * where every sweater painter looks for it before the drawn crest.
 */
import { crestKeyline } from '@render2d/clubArt/kit'
import { luminance, type Kit } from './palette'
import type { LogoImage } from './textures'

/** A square canvas with the cut-out picture in its middle; `id` tells two apart in the painters' caches; `small` whether it still reads as a shoulder patch. */
export interface SewnLogo { canvas: HTMLCanvasElement; id: number; small: boolean }

/** Pixels across the kept patch, the sewn edge (share of that), and how like the corners a pixel must be to count as the ground (0..255). */
const PX = 512, EDGE = 0.014, LIKE = 40

/** Clears the flat ground round a picture that has no see-through parts (a logo saved on a white box), in place. True if there was one. */
export function cutGround(d: Uint8ClampedArray, w: number, h: number): boolean {
  const c = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => i * 4), g = [d[0]!, d[1]!, d[2]!]
  const like = (i: number): boolean => d[i + 3]! > 250 && Math.max(Math.abs(d[i]! - g[0]!), Math.abs(d[i + 1]! - g[1]!), Math.abs(d[i + 2]! - g[2]!)) < LIKE
  if (!c.every(like)) return false
  const todo: number[] = []
  const see = (p: number): void => { if (like(p * 4)) { d[p * 4 + 3] = 0; todo.push(p) } }
  for (let x = 0; x < w; x++) { see(x); see((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { see(y * w); see(y * w + w - 1) }
  while (todo.length) {
    const p = todo.pop()!, x = p % w
    if (x > 0) see(p - 1)
    if (x < w - 1) see(p + 1)
    if (p >= w) see(p - w)
    if (p < (h - 1) * w) see(p + w)
  }
  return true
}

/** The box that holds everything one can see (x0, y0, x1, y1, ends not in it), or null for an empty picture. */
export function seenBox(d: Uint8ClampedArray, w: number, h: number): [number, number, number, number] | null {
  let x0 = w, y0 = h, x1 = 0, y1 = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]! > 24) {
    if (x < x0) x0 = x
    if (x >= x1) x1 = x + 1
    if (y < y0) y0 = y
    y1 = y + 1
  }
  return x1 > x0 ? [x0, y0, x1, y1] : null
}

/** A wide word or wing shrunk to a shoulder patch is a scribble: only a picture about as wide as it is high goes there. */
export const readsSmall = (w: number, h: number): boolean => Math.max(w / h, h / w) < 1.5

/** The colour of the sewn edge on this sweater; null = none (light cloth, as on the drawn crests). */
export function edgeOf(kit: Pick<Kit, 'jersey' | 'number' | 'art'>): number | null {
  if (kit.art) return crestKeyline(kit.art.kit)
  if (luminance(kit.jersey) > 0.6) return null
  return luminance(kit.number) > 0.55 ? kit.number : 0xffffff
}

let made = 0
/** Cuts a loaded picture out and sews it, for one club's cloth. Null when there is nothing to see in it. */
export function sewLogo(img: LogoImage, edge: number | null): SewnLogo | null {
  const make = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const x = c.getContext('2d', { willReadFrequently: true })!
    x.imageSmoothingQuality = 'high'
    return [c, x]
  }
  if (!(img.width > 0 && img.height > 0)) return null
  const k = Math.min(1, (PX * 1.5) / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k))
  const [cut, cx] = make(w, h)
  cx.drawImage(img, 0, 0, w, h)
  const data = cx.getImageData(0, 0, w, h)
  if (cutGround(data.data, w, h)) cx.putImageData(data, 0, 0)
  const box = seenBox(data.data, w, h)
  if (!box) return null
  const bw = box[2] - box[0], bh = box[3] - box[1], rim = edge === null ? 0 : PX * EDGE, s = (PX - 2 * rim - 2) / Math.max(bw, bh)
  const lay = (x: CanvasRenderingContext2D): void => x.drawImage(cut, box[0], box[1], bw, bh, (PX - bw * s) / 2, (PX - bh * s) / 2, bw * s, bh * s)
  const [canvas, x] = make(PX, PX)
  if (edge !== null) {
    const [shape, sx] = make(PX, PX)
    lay(sx)
    sx.globalCompositeOperation = 'source-in'
    sx.fillStyle = `#${edge.toString(16).padStart(6, '0')}`
    sx.fillRect(0, 0, PX, PX)
    for (let i = 0; i < 16; i++) x.drawImage(shape, Math.cos((i * Math.PI) / 8) * rim, Math.sin((i * Math.PI) / 8) * rim)
  }
  lay(x)
  return { canvas, id: ++made, small: readsSmall(bw, bh) }
}
