/**
 * The captain's C and the alternates' A on the chest of the sweater: where it goes, in what colours, and which corner of a
 * man's atlas cell holds it. It sits on his own left (the sheet's right half; a right-handed man's pose is mirrored, never
 * his mesh, so it is the same place for him). The other cut-outs are packed as before and a cell without a letter is not
 * marked, so nobody else's sweater changes by a pixel.
 */
import type { ResolvedKit } from '@render2d/clubArt/kit'
import { lum, mostLegible } from '@render2d/clubArt/colour'
import type { Cuts } from './kitSheet'

export type Letter = 'C' | 'A'

/** Its height on the sheet: 7.5 cm (a hundredth of the sheet is 2.3 cm on his chest). */
export const LETTER_CAP = 0.0325
/** Half the square of cloth it takes, outline and stitching included, and the spare cloth round that in its cut-out. */
export const LETTER_HALF = 0.021
export const LETTER_PAD = 0.008
/**
 * Where its middle may go (sheet, v down), best first: on the breast above the crest's corner, close in to the collar (further out the fold
 * at the armpit takes half of it when he bends); higher, clear of a chest band or whole on a yoke; the same two further out; lower beside the crest, under a yoke's edge; on a chest band itself; out on a contrast shoulder.
 */
export const LETTER_SPOTS: ReadonlyArray<readonly [number, number]> = [[0.556, 0.569], [0.556, 0.554], [0.567, 0.565], [0.566, 0.553], [0.574, 0.578], [0.5745, 0.606], [0.5745, 0.642], [0.59, 0.556]]

/**
 * What a spot costs before the cloth is looked at, in places of LOOK x LOOK: over 70 real poses a man in front of him sees 93% of a
 * letter in the first two, 83 to 91% in the next three, 71% beside the crest, about half further down. A letter over a stripe's edge
 * reads; one behind his arm does not.
 */
const COST = [0, 0, 4, 4, 10, 40, 50, 40]

type Rgb = readonly [number, number, number]
const LOOK = 9, SAME = 48
const apart = (a: Rgb, b: Rgb): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]))

/** Which of the spots this sweater takes: the first on cloth of one colour, else the one with the least of another in it. `at` reads the painted cloth. */
export function letterSpot(at: (u: number, v: number) => Rgb): { spot: number; cloth: number } {
  let best = { spot: 0, cloth: 0xffffff }, least = Infinity
  for (let s = 0; s < LETTER_SPOTS.length && least > 0; s++) {
    const [cu, cv] = LETTER_SPOTS[s]!, seen: Rgb[] = []
    for (let y = 0; y < LOOK; y++) for (let x = 0; x < LOOK; x++) seen.push(at(cu + ((2 * x) / (LOOK - 1) - 1) * LETTER_HALF, cv + ((2 * y) / (LOOK - 1) - 1) * LETTER_HALF))
    // (the weave shades the cloth a little: near enough counts as the same)
    const off = (c: Rgb): number => seen.reduce((n, q) => n + (apart(c, q) > SAME ? 1 : 0), 0)
    const most = seen.reduce((a, b) => (off(b) < off(a) ? b : a)), n = off(most) + COST[s]!
    if (n < least) { least = n; best = { spot: s, cloth: (Math.round(most[0]) << 16) | (Math.round(most[1]) << 8) | Math.round(most[2]) } }
  }
  return best
}

/** His number's colours; on a yoke or band of the number's own colour, whatever reads there. */
export function letterInk(cloth: number, fill: number, outline: number, kit?: ResolvedKit): { fill: number; outline: number } {
  if (Math.abs(lum(fill) - lum(cloth)) >= 0.3) return { fill, outline }
  return { fill: mostLegible(cloth, [outline, ...(kit ? [kit.body] : []), 0xffffff, 0x111111]), outline: fill }
}

/** What an atlas cell is marked with: the quarter of the shared sheet it wears (0..3), and the letter's spot when it has one. */
export const markCell = (quarter: number, spot: number | null): number => quarter < 0 || spot === null ? quarter : quarter + 4 * (spot + 1)
export const quarterOf = (mark: number): number => (mark < 0 ? mark : mark % 4)

/** A free corner of the cell for the letter's cut-out, beside the packed ones, as sharp as they are if there is room. */
export function letterRoom(cuts: Cuts): Room | null {
  let room = rooms.get(cuts)
  if (room === undefined) rooms.set(cuts, (room = findRoom(cuts)))
  return room
}
interface Room { x: number; y: number; scale: number }
const rooms = new WeakMap<Cuts, Room | null>()
function findRoom(cuts: Cuts): Room | null {
  const GAP = 0.006, STEPS = 160, r = cuts.cuts.map((c) => [c.x, c.y, c.x + (c.u1 - c.u0) * cuts.scale, c.y + (c.v1 - c.v0) * cuts.scale] as const)
  for (let share = 1; share > 0.3; share -= 0.05) {
    const scale = cuts.scale * share, w = 2 * (LETTER_HALF + LETTER_PAD) * scale
    for (let i = 0; i < STEPS; i++) for (let j = 0; j < STEPS; j++) {
      const x = GAP + i / STEPS, y = GAP + j / STEPS
      if (x + w + GAP > 1 || y + w + GAP > 1) break
      if (r.every((q) => x + w + GAP <= q[0] || q[2] + GAP <= x || y + w + GAP <= q[1] || q[3] + GAP <= y)) return { x, y, scale }
    }
  }
  return null
}

/** A finished cell is kept under this: everything in it that is his own or his club's. */
export const manKey = (p: { quarter: number; size: number; num: number; name: string; fill: number; outline: number; numberScale: number; logo: number; letter: Letter | null }): string =>
  `${p.quarter}:${p.size}:${p.num}:${p.name}:${p.fill}:${p.outline}:${p.numberScale}:${p.logo}${p.letter ? `:${p.letter}` : ''}`
