/**
 * Lifts a man off a plain studio backdrop, so a portrait photo can stand in front of something else: a card's ice,
 * his number and the foil (docs/CARD-PACKS.md, "Portraits and backs"). The backdrop is read off the edges of the
 * picture as a smooth field of colour, cleared from the edges inward, and its grey is taken out of the soft hairline.
 * A picture that is already cut out, or that has anything but a plain backdrop, is left alone.
 */

/** Colour distance from the backdrop: below LOW it is backdrop, above HIGH it is the man. */
const LOW = 9
const HIGH = 34
/** How far the edges may stray from a smooth field and still count as a plain backdrop. */
const PLAIN = 9
/** A glow on the backdrop changes its light, not its hue: a warmer pixel is brown hair however close its grey is. */
const HUE = 1.4
/** How far the backdrop may wander off the field read at the edges: a glow makes it lighter, hardly ever darker (that is black hair). */
const DRIFT = 60
const DARKER = 14

export interface Cut {
  /** First row with the man in it, as a share of the height. */
  top: number
}

type Field = (x: number, y: number) => number
const terms = (x: number, y: number): number[] => [1, x, y, x * x, y * y, x * y]

/** Least squares for a small symmetric system (Gauss with pivoting). */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length
  for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r]![i]!) > Math.abs(a[p]![i]!)) p = r
    ;[a[i], a[p]] = [a[p]!, a[i]!]; [b[i], b[p]] = [b[p]!, b[i]!]
    const d = a[i]![i]! || 1e-9
    for (let r = i + 1; r < n; r++) {
      const k = a[r]![i]! / d
      for (let c = i; c < n; c++) a[r]![c]! -= k * a[i]![c]!
      b[r]! -= k * b[i]!
    }
  }
  const out = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) {
    let v = b[i]!
    for (let c = i + 1; c < n; c++) v -= a[i]![c]! * out[c]!
    out[i] = v / (a[i]![i]! || 1e-9)
  }
  return out
}

/** The backdrop's colour everywhere, from the top edge and the upper sides; null when those are not one plain field. */
function readBackdrop(d: Uint8ClampedArray, w: number, h: number): [Field, Field, Field] | null {
  const at: number[] = []
  const band = Math.max(2, Math.round(w * 0.035)), step = Math.max(1, Math.round(w / 160))
  for (let y = 0; y < h * 0.5; y += step) for (let x = 0; x < w; x += step) if (y < band || x < band || x >= w - band) at.push(y * w + x)
  let kept = at
  let fields: number[][] = []
  const miss = (i: number): number => {
    const t = terms((i % w) / w, Math.floor(i / w) / h)
    let worst = 0
    for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(d[i * 4 + c]! - t.reduce((s, v, k) => s + v * fields[c]![k]!, 0)))
    return worst
  }
  for (let pass = 0; pass < 3; pass++) {
    fields = [0, 1, 2].map((c) => {
      const a = Array.from({ length: 6 }, () => new Array<number>(6).fill(0)), b = new Array<number>(6).fill(0)
      for (const i of kept) {
        const t = terms((i % w) / w, Math.floor(i / w) / h), v = d[i * 4 + c]!
        for (let r = 0; r < 6; r++) { b[r]! += t[r]! * v; for (let k = 0; k < 6; k++) a[r]![k]! += t[r]! * t[k]! }
      }
      return solve(a, b)
    })
    // hair that reaches the edge is not backdrop: fit again without the worst of it
    const next = at.filter((i) => miss(i) < PLAIN * (2.4 - pass * 0.7))
    if (next.length < at.length * 0.7) return null
    kept = next
  }
  return fields.map((f): Field => (x, y) => f[0]! + f[1]! * x + f[2]! * y + f[3]! * x * x + f[4]! * y * y + f[5]! * x * y) as [Field, Field, Field]
}

/**
 * Clears the backdrop of an RGBA picture in place. `shirt` is the portrait's shirt mask at the same size (its red
 * channel), so a sweater in the backdrop's own grey is never taken for it. Null when the picture was left as it is.
 */
export function cutBackdrop(d: Uint8ClampedArray, w: number, h: number, shirt?: Uint8ClampedArray): Cut | null {
  for (const i of [0, w - 1, Math.floor(w / 2)]) if (d[i * 4 + 3]! < 250) return null
  const bg = readBackdrop(d, w, h)
  if (!bg) return null
  // The backdrop is followed from the edges inward. Each pixel hands on the backdrop colour it stood on, a little of its
  // own mixed in, so the soft glow a studio light leaves behind the shoulders goes too. What the backdrop does not
  // reach is the man, whatever his colour.
  const n = w * h
  const dist = new Uint8Array(n), seen = new Uint8Array(n)
  const under = new Float32Array(n * 3)
  const queue = new Int32Array(n)
  let head = 0, tail = 0
  const visit = (i: number, from: number): void => {
    if (seen[i] || (shirt && shirt[i * 4]! > 127)) return
    // the field was read off the upper half; lower down it only knows the colour it ended on
    const x = (i % w) / w, y = Math.min(0.5, Math.floor(i / w) / h)
    const own = [bg[0](x, y), bg[1](x, y), bg[2](x, y)]
    const light = Math.max(0.3, Math.min(2, (d[i * 4]! + d[i * 4 + 1]! + d[i * 4 + 2]!) / Math.max(1, own[0]! + own[1]! + own[2]!)))
    let far = Math.abs(d[i * 4]! - d[i * 4 + 2]! - (own[0]! - own[2]!) * light) * HUE
    for (let c = 0; c < 3; c++) {
      const base = own[c]!
      under[i * 3 + c] = from < 0 ? base : Math.min(base + DRIFT, Math.max(base - DARKER, under[from * 3 + c]!))
      far = Math.max(far, Math.abs(d[i * 4 + c]! - under[i * 3 + c]!))
    }
    if (far >= HIGH) return
    seen[i] = 1
    dist[i] = far
    // a soft pixel (hair, an edge) is as far as it goes
    if (far > (LOW + HIGH) / 2) return
    if (far < LOW) for (let c = 0; c < 3; c++) under[i * 3 + c]! += (d[i * 4 + c]! - under[i * 3 + c]!) * 0.25
    queue[tail++] = i
  }
  for (let x = 0; x < w; x++) visit(x, -1)
  for (let y = 0; y < h / 2; y++) { visit(y * w, -1); visit(y * w + w - 1, -1) }
  while (head < tail) {
    const i = queue[head++]!, x = i % w
    if (x > 0) visit(i - 1, i)
    if (x < w - 1) visit(i + 1, i)
    if (i >= w) visit(i - w, i)
    if (i < n - w) visit(i + w, i)
  }
  let top = h
  for (let y = 0, i = 0; y < h; y++) {
    let solid = 0
    for (let x = 0; x < w; x++, i++) {
      if (!seen[i]) { solid++; continue }
      const k = Math.min(1, Math.max(0, (dist[i]! - LOW) / (HIGH - LOW)))
      const a = k * k * (3 - 2 * k), o = i * 4
      if (a > 0.04) for (let c = 0; c < 3; c++) d[o + c] = (d[o + c]! - (1 - a) * under[i * 3 + c]!) / a
      d[o + 3] = Math.round(a * 255)
    }
    if (top === h && solid > w * 0.03) top = y
  }
  return { top: top / h }
}
