/**
 * Sweater patterns as shapes: a resolved kit's pattern and hem stripes turned into flat polygons on one half of the
 * sweater body (front or back), so the SVG swatch, the procedural 3D sweater, the owner athletes' sweater and the
 * portraits all paint the same design. Coordinates: x from -1 (the viewer's left side seam) to 1, y from 0 (hem) to
 * 1 (collar). Pure; `paintBody` is the canvas version.
 */
import type { HemShape } from '@domain/clubIdentity'
import type { ResolvedKit } from './kit'
import { sheetLook } from './customUniforms'

export type SweaterView = 'front' | 'back'

export interface SweaterShape {
  hex: number
  pts: Array<[number, number]>
}

/** Where the crest is centred on the chest. */
export const CREST_Y = 0.57

const tri = (t: number): number => 2 * Math.abs(2 * (t - Math.floor(t + 0.5))) - 1

/** Peaks along the ridge, left to right: [x, cm]. */
const RIDGE: ReadonlyArray<readonly [number, number]> = [[-1, 1], [-0.72, 6], [-0.5, 2.5], [-0.12, 9.5], [0.18, 3.5], [0.42, 7], [0.68, 2], [0.86, 4.5], [1, 1]]
const SKYLINE: readonly number[] = [0, 3, 1, 5, 2, 8, 3, 6, 1, 4, 0]

/** How far (cm) the hem stripes sit above their straight line at x. */
export function hemOffset(shape: HemShape | undefined, x: number, view: SweaterView = 'front'): number {
  switch (shape) {
    case 'wave': return 2.2 + 2.2 * Math.sin(x * Math.PI * 3)
    case 'zigzag': return 4 + 2.4 * tri(x * 3.5)
    case 'arch': return 11 * (1 - x * x)
    case 'vee': return 10 * Math.abs(x)
    // runs on round the body: the back starts where the front left off
    case 'slant': return 7 * (view === 'front' ? 1 + x : 1 - x)
    case 'scallops': return 3.6 * Math.abs(Math.sin(x * Math.PI * 3))
    case 'peaks': {
      for (let i = 1; i < RIDGE.length; i++) {
        const [x0, y0] = RIDGE[i - 1]!
        const [x1, y1] = RIDGE[i]!
        if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
      }
      return RIDGE[RIDGE.length - 1]![1]
    }
    case 'steps': return SKYLINE[Math.max(0, Math.min(SKYLINE.length - 1, Math.floor(((x + 1) / 2) * SKYLINE.length)))]!
    default: return 0
  }
}

/** The x samples a hem line needs: two for a straight one, corners kept for the stepped one. */
function hemSamples(shape: HemShape | undefined): number[] {
  if (!shape || shape === 'straight') return [-1, 1]
  if (shape === 'steps') {
    const n = SKYLINE.length
    return Array.from({ length: n }, (_, i) => [-1 + (2 * i) / n + 1e-4, -1 + (2 * (i + 1)) / n - 1e-4]).flat()
  }
  if (shape === 'peaks') return RIDGE.map(([x]) => x)
  const n = shape === 'slant' ? 1 : 84
  return Array.from({ length: n + 1 }, (_, i) => -1 + (2 * i) / n)
}

/** A thick line between two points as a polygon (width measured straight up). */
const beam = (hex: number, x0: number, y0: number, x1: number, y1: number, w: number): SweaterShape => ({ hex, pts: [[x0, y0 - w / 2], [x1, y1 - w / 2], [x1, y1 + w / 2], [x0, y0 + w / 2]] })
const box = (hex: number, x0: number, y0: number, x1: number, y1: number): SweaterShape => ({ hex, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] })

/** The plain panel a number and a name are sewn on, where the pattern runs over the back. */
const plate = (k: ResolvedKit, front: boolean): SweaterShape[] => (front ? [] : [box(k.body, -0.66, 0.25, 0.66, 0.92)])
const mix = (a: number, b: number, f: number): number => [16, 8, 0].reduce((o, s) => o | (Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f) << s), 0)
/** Splinters off the hem: foot from, foot to, tip x, tip height. */
const SHARDS: ReadonlyArray<readonly [number, number, number, number]> = [[-1.1, -0.55, -0.96, 0.62], [-0.85, -0.3, -0.62, 0.36], [-0.5, 0, -0.34, 0.22], [-0.15, 0.3, 0.1, 0.16], [0.15, 0.6, 0.38, 0.27], [0.4, 0.95, 0.7, 0.42], [0.65, 1.15, 0.97, 0.7]]
const STARS: ReadonlyArray<readonly [number, number, number]> = [[-0.82, 0.12, 0.15], [-0.42, 0.18, 0.11], [0, 0.1, 0.14], [0.4, 0.19, 0.1], [0.8, 0.11, 0.15], [-0.62, 0.32, 0.09], [0.62, 0.31, 0.1], [-0.86, 0.47, 0.08], [0.86, 0.46, 0.08], [0.2, 0.28, 0.07], [-0.2, 0.29, 0.07]]
/** Blots on a loose grid, the same ones every time. */
const CAMO = Array.from({ length: 70 }, (_, i) => {
  const r = (n: number): number => { const v = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
  const x = -0.95 + (i % 7) * 0.316 + (r(1) - 0.5) * 0.26, y = 0.04 + Math.floor(i / 7) * 0.105 + (r(2) - 0.5) * 0.08
  const pts = Array.from({ length: 9 }, (_, j): [number, number] => { const a = (j / 9) * Math.PI * 2, q = 0.5 + r(3 + j) * 0.9; return [x + Math.cos(a) * 0.19 * q, y + Math.sin(a) * 0.046 * q] })
  return { second: i % 2 === 1, pts }
})

function patternShapes(k: ResolvedKit, view: SweaterView, cmH: number): SweaterShape[] {
  const p = k.pattern
  if (!p) return []
  const c = p.hex
  const t = p.trim
  const front = view === 'front'
  switch (p.style) {
    case 'chestBand':
      return front ? [box(t, -1, 0.395, 1, 0.745), box(k.body, -1, 0.42, 1, 0.72), box(c, -1, 0.445, 1, 0.695)] : []
    case 'sash':
      return front ? [beam(t, -1, 1.12, 1, 0.02, 0.44), beam(c, -1, 1.12, 1, 0.02, 0.32)] : []
    case 'crossBelts':
      return front
        ? [beam(t, -1, 1.02, 1, 0.12, 0.24), beam(c, -1, 1.02, 1, 0.12, 0.17), beam(t, -1, 0.12, 1, 1.02, 0.24), beam(c, -1, 0.12, 1, 1.02, 0.17)]
        : []
    case 'chevron': {
      if (!front) return []
      const v = (hex: number, top: number, w: number): SweaterShape => ({ hex, pts: [[-1, top], [0, top - 0.5], [1, top], [1, top - w], [0, top - 0.5 - w], [-1, top - w]] })
      return [v(t, 0.86, 0.2), v(c, 0.83, 0.14)]
    }
    case 'sidePanels':
      return [-1, 1].flatMap((s) => [box(t, s * 0.74, 0, s, 1), box(c, s * 0.81, 0, s, 1)])
    case 'pinstripes':
      return Array.from({ length: 9 }, (_, i) => -0.89 + i * 0.2225).map((x) => box(c, x - 0.014, 0, x + 0.014, 1))
    case 'blanket': {
      const step = 9 / cmH
      const out: SweaterShape[] = []
      for (let y = step * 1.5; y < 1; y += step * 2) out.push(box(c, -1, y, 1, y + step))
      // the number is sewn on a plain panel
      if (!front) out.push(box(k.body, -0.62, 0.25, 0.62, 0.74))
      return out
    }
    case 'rays': {
      if (!front) return []
      const out: SweaterShape[] = []
      for (let i = 0; i < 9; i++) {
        const a = ((i - 4) / 4) * 1.32
        const [dx, dy] = [Math.sin(a), -Math.cos(a)]
        const L = 1.7
        const w = i % 2 === 0 ? 0.075 : 0.035
        out.push({ hex: i % 2 === 0 ? c : t, pts: [[0, CREST_Y], [dx * L - dy * w * 2, CREST_Y + dy * L * 0.62 - w], [dx * L + dy * w * 2, CREST_Y + dy * L * 0.62 + w]] })
      }
      return out
    }
    case 'raglan':
    case 'checkSleeves':
      // the sleeve colour runs up over the shoulder to the collar
      return p.style === 'raglan' ? [-1, 1].flatMap((s) => [
        { hex: t, pts: [[s * 0.2, 1.05], [s * 1, 0.6], [s * 1.05, 1.05]] as Array<[number, number]> },
        { hex: c, pts: [[s * 0.27, 1.05], [s * 1, 0.655], [s * 1.05, 1.05]] as Array<[number, number]> },
      ]) : []
    case 'twinBands':
      return front ? [0.28, 0.79].flatMap((y) => [box(t, -1, y, 1, y + 0.075), box(c, -1, y + 0.015, 1, y + 0.06)]) : []
    case 'jaggedBand': {
      if (!front) return []
      const xs = Array.from({ length: 17 }, (_, i) => -1 + i / 8)
      const saw = (hex: number, lo: number, hi: number): SweaterShape => {
        const at = (y: number): Array<[number, number]> => xs.map((x, i) => [x, y + (i % 2 ? 0.05 : -0.02)])
        return { hex, pts: [...at(lo), ...at(hi).reverse()] }
      }
      return [saw(t, 0.36, 0.75), saw(c, 0.395, 0.715)]
    }
    case 'centreStripe':
      return front ? [box(t, -0.42, 0, 0.42, 1), box(c, -0.35, 0, 0.35, 1)] : []
    // the man's own left stays his left: the back is the front turned round
    case 'halves':
      return [front ? box(c, 0, 0, 1, 1) : box(c, -1, 0, 0, 1), box(t, -0.025, 0, 0.025, 1), ...plate(k, front)]
    case 'quarters': {
      const s = front ? 1 : -1
      return [box(c, 0, 0.5, s, 1), box(c, -s, 0, 0, 0.5), ...plate(k, front)]
    }
    case 'diagonal':
      return front ? [{ hex: t, pts: [[-1, 0], [-1, 0.16], [1, 1.1], [1, 0]] }, { hex: c, pts: [[-1, 0], [-1, 0.1], [1, 1.04], [1, 0]] }] : [box(t, -1, 0, 1, 0.16), box(c, -1, 0, 1, 0.1)]
    case 'bars':
      return [...[-0.857, -0.286, 0.286, 0.857].map((x) => box(c, x - 0.143, 0, x + 0.143, 1)), ...plate(k, front)]
    case 'hoops': {
      const out: SweaterShape[] = [], step = 6 / cmH
      for (let y = step; y < 1; y += step) out.push(box(c, -1, y, 1, y + 1.3 / cmH))
      return [...out, ...plate(k, front)]
    }
    case 'fade': {
      const n = 24, top = front ? 0.62 : 0.3
      return Array.from({ length: n }, (_, i) => box(mix(c, k.body, (i + 0.5) / n), -1, (top * i) / n, 1, (top * (i + 1)) / n + 0.002))
    }
    case 'slashes':
      return front ? [0.1, 0.22, 0.34].map((y, i) => beam(i === 1 ? t : c, -1, y - 0.2, 1, y + 0.2, 0.075)) : []
    case 'shards': {
      const h = front ? 1 : 0.42
      return SHARDS.map(([a, b, x, y], i) => ({ hex: i % 3 === 1 ? t : c, pts: [[a, 0], [x, y * h], [b, 0]] }))
    }
    case 'claws': {
      const deep = front ? 0.3 : 0.7
      return [-1, 1].flatMap((s) => [0.24, 0.38, 0.52, 0.66].map((y, i): SweaterShape => ({ hex: i % 2 ? t : c, pts: [[s, y - 0.045], [s * (deep + (i % 2) * 0.12), y - 0.12], [s, y + 0.055]] })))
    }
    case 'bolt': {
      if (!front) return []
      const pts: Array<[number, number]> = [[-0.75, 1.05], [0.05, 1.05], [-0.2, 0.77], [0.62, 0.81], [0.2, 0.43], [0.68, 0.46], [-0.2, -0.03], [0, 0.31], [-0.55, 0.28], [-0.25, 0.62], [-0.95, 0.58]]
      const [mx, my] = [-0.1, 0.5]
      return [{ hex: t, pts: pts.map(([x, y]) => [mx + (x - mx) * 1.14, my + (y - my) * 1.05]) }, { hex: c, pts }]
    }
    case 'cross':
      return front ? [box(t, -0.62, 0, -0.18, 1), box(t, -1, 0.47, 1, 0.67), box(c, -0.53, 0, -0.27, 1), box(c, -1, 0.51, 1, 0.63)] : []
    case 'diamonds': {
      if (!front) return []
      const gem = (hex: number, x: number, w: number, h: number): SweaterShape => ({ hex, pts: [[x - w, CREST_Y], [x, CREST_Y + h], [x + w, CREST_Y], [x, CREST_Y - h]] })
      return [-0.8, -0.4, 0, 0.4, 0.8].flatMap((x) => [gem(t, x, 0.2, 0.17), gem(c, x, 0.15, 0.125)])
    }
    case 'checker': {
      const out: SweaterShape[] = [], n = 14, h = 0.07
      for (let r = 0; r < 3; r++) for (let i = r % 2; i < n; i += 2) out.push(box(c, -1 + (2 * i) / n, r * h, -1 + (2 * (i + 1)) / n, (r + 1) * h))
      return [...out, box(t, -1, 3 * h, 1, 3 * h + 0.018)]
    }
    case 'stars':
      return STARS.filter(([, y]) => front || y < 0.22).map(([x, y, r], i) => ({
        hex: i % 3 === 2 ? t : c,
        // (a half's width is about 29 cm, its height 75: the stars stay regular)
        pts: Array.from({ length: 10 }, (_, j): [number, number] => { const a = (j * Math.PI) / 5, q = j % 2 ? r * 0.42 : r; return [x + Math.sin(a) * q, y + (Math.cos(a) * q * 29) / cmH] }),
      }))
    case 'camo':
      return [...CAMO.map((b) => ({ hex: b.second ? t : c, pts: b.pts })), ...plate(k, front)]
  }
}

function hemShapes(k: ResolvedKit, view: SweaterView, cmH: number): SweaterShape[] {
  const xs = hemSamples(k.hemShape)
  const shaped = xs.length > 2 || k.hemShape === 'slant'
  let y = 0
  return k.hem.map((b, i) => {
    const y0 = y
    y += b.width
    const at = (x: number, h: number): [number, number] => [x, (h + hemOffset(k.hemShape, x, view)) / cmH]
    // the first band of a shaped hem fills down to the edge (a sea under the wave, rock under the ridge);
    // a zigzag is a woven sash and floats
    const low = i === 0 && shaped && k.hemShape !== 'zigzag' ? xs.map((x): [number, number] => [x, 0]) : xs.map((x) => at(x, y0))
    return { hex: b.hex, pts: [...low, ...xs.map((x) => at(x, y)).reverse()] }
  })
}

/** Everything painted on the body under the shoulders and collar, bottom layer first. `cmH`: hem to collar in cm. */
export function bodyShapes(k: ResolvedKit, view: SweaterView, cmH: number): SweaterShape[] {
  return [...patternShapes(k, view, cmH), ...hemShapes(k, view, cmH)]
}

/** The sleeve's own cloth: its colour, and the second colour of a checked one. */
export function sleeveCloth(k: ResolvedKit): { hex: number; check?: number } {
  if (k.sleeveHex !== undefined) return { hex: k.sleeveHex }
  if (k.pattern?.style === 'raglan') return { hex: k.pattern.hex }
  if (k.pattern?.style === 'checkSleeves') return { hex: k.pattern.hex, check: k.pattern.trim }
  return { hex: k.body }
}

/** Check size on a flannel sleeve, cm. */
export const CHECK_CM = 6

/** Fill body shapes on a canvas; `map` takes sweater coordinates to pixels. */
export function paintBody(ctx: CanvasRenderingContext2D, k: ResolvedKit, view: SweaterView, cmH: number, map: (x: number, y: number) => [number, number]): void {
  for (const s of bodyShapes(k, view, cmH)) {
    ctx.fillStyle = `#${s.hex.toString(16).padStart(6, '0')}`
    ctx.beginPath()
    s.pts.forEach(([x, y], i) => {
      const [px, py] = map(x, y)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    })
    ctx.closePath()
    ctx.fill()
  }
  // a painted sheet's front or back over it
  const look = sheetLook(k.sheet)
  if (!look) return
  const [x0, y0] = map(-1, 1), [x1, y1] = map(1, 0)
  ctx.drawImage(look[view], x0, y0, x1 - x0, y1 - y0)
}
