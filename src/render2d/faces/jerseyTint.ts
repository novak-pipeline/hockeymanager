/**
 * Portraits in the club's jersey (docs/FACES-AND-CRESTS.md): every generated portrait wears one plain navy base
 * shirt, and a mask made at generation time (scripts/dev/faces/shirt-mask.py) marks it: R = shirt, G = collar band,
 * B = shoulder band. `tintShirt` repaints that shirt in a club's colours, keeping the fabric's own folds and light,
 * so a portrait wears whichever club the player is on today and a trade changes it at once. Pure pixel maths on
 * RGBA buffers (canvas ImageData); no model at runtime.
 */

export interface JerseyColours {
  /** Sweater body, 0xRRGGBB. */
  body: number
  /** Collar rib. */
  collar: number
  /** Shoulder yoke colour, or null for a plain-shouldered sweater. */
  shoulders: number | null
}

const lumOf = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** The base shirt's mean light, weighted by the shirt mask (what "no fold, no highlight" looks like). */
export function shirtKey(px: Uint8ClampedArray, mask: Uint8ClampedArray): number {
  let sum = 0
  let w = 0
  for (let i = 0; i < px.length; i += 4) {
    const m = mask[i]! / 255
    if (m < 0.5) continue
    sum += lumOf(px[i]!, px[i + 1]!, px[i + 2]!) * m
    w += m
  }
  return w > 0 ? sum / w : 1
}

/**
 * Repaint the masked shirt in place. `px` and `mask` are same-size RGBA buffers. Shading: each pixel's light relative
 * to the shirt's mean becomes a multiplier on the club colour, compressed so a white or gold sweater keeps soft
 * folds and a black one still shows its sheen. `design`, an RGBA buffer of the same size, is the sweater's front drawn
 * flat over the shirt (pattern and crest); it takes the place of the body colour where it is opaque.
 */
export function tintShirt(px: Uint8ClampedArray, mask: Uint8ClampedArray, c: JerseyColours, key = shirtKey(px, mask), design?: Uint8ClampedArray): void {
  const col = (x: number): [number, number, number] => [(x >> 16) & 255, (x >> 8) & 255, x & 255]
  const body = col(c.body)
  const collar = col(c.collar)
  const shoulders = c.shoulders === null ? null : col(c.shoulders)
  const k = Math.max(4, key)
  for (let i = 0; i < px.length; i += 4) {
    const m = mask[i]! / 255
    if (m <= 0.004) continue
    // the target colour: body, then the shoulder band, then the collar on top
    let t0 = body[0], t1 = body[1], t2 = body[2]
    const da = design ? design[i + 3]! / 255 : 0
    if (da > 0) {
      t0 += (design![i]! - t0) * da; t1 += (design![i + 1]! - t1) * da; t2 += (design![i + 2]! - t2) * da
    }
    const sb = shoulders ? mask[i + 2]! / 255 : 0
    if (sb > 0 && shoulders) {
      t0 += (shoulders[0] - t0) * sb; t1 += (shoulders[1] - t1) * sb; t2 += (shoulders[2] - t2) * sb
    }
    const cb = mask[i + 1]! / 255
    if (cb > 0) {
      t0 += (collar[0] - t0) * cb; t1 += (collar[1] - t1) * cb; t2 += (collar[2] - t2) * cb
    }
    // fabric light: 1 = the shirt's average; folds below, highlights above (compressed)
    const s = lumOf(px[i]!, px[i + 1]!, px[i + 2]!) / k
    const shade = s < 1 ? 0.25 + 0.75 * Math.pow(s, 0.8) : 1 + Math.min(1.2, (s - 1) * 0.45)
    // a near-black sweater lifts a little so its folds still read
    const lift = Math.max(0, 34 - Math.max(t0, t1, t2)) * 0.8
    const out = (t: number): number => {
      const v = (t + lift) * shade
      return v < 255 ? v : 255
    }
    const r = out(t0), g = out(t1), b = out(t2)
    px[i] = px[i]! + (r - px[i]!) * m
    px[i + 1] = px[i + 1]! + (g - px[i + 1]!) * m
    px[i + 2] = px[i + 2]! + (b - px[i + 2]!) * m
  }
}

export interface Neckline {
  /** Centre of the collar, 0..1 across the picture. */
  x: number
  /** Bottom of the collar rib, 0..1 down the picture. */
  y: number
}

/** Where the collar sits in a portrait, from its mask (n x n RGBA); null when the mask has no collar band. */
export function neckline(mask: Uint8ClampedArray, n: number): Neckline | null {
  let sum = 0
  let w = 0
  let bottom = -1
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const g = mask[(y * n + x) * 4 + 1]!
      if (g < 128) continue
      sum += x
      w++
      bottom = y
    }
  }
  return w > 0 ? { x: (sum / w + 0.5) / n, y: (bottom + 1) / n } : null
}
