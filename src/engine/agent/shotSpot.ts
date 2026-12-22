/**
 * Shot height (WORK-QUEUE W, 2026-12-22): where on the net a shot on goal goes (top shelf glove or blocker side,
 * mid, low, five-hole, flat along the ice), how high the puck is when it gets there, the arc it flies, and what
 * the goalie stops it with. Pure functions; the agent engine (shoot / resolveShot) calls them.
 *
 * The goal-or-save call is still made at the release by the calibrated finish model (agentSim shoot). The spot
 * is drawn CONSISTENT with that call: each spot has a prior share for this shot (shooter's hands, shot type,
 * range, screens, the goalie down or set) and a relative scoring weight (`beat`), and a goal draws its spot in
 * proportion to share x beat, a save to share x (1 - p x beat / mean beat). Over many shots that gives each spot
 * its own save % while the league's goals, shots and save % stay exactly what the finish model makes. The draw
 * uses stable hashes (stableDraw), never the match RNG, so the rest of the game plays out the same.
 * Numbers and sources: docs/SHOT-HEIGHT.md.
 */
import type { SaveWith, ShotSpot, ShotType } from '@domain'

export const SHOT_SPOTS: readonly ShotSpot[] = ['topGlove', 'topBlocker', 'midGlove', 'midBlocker', 'lowGlove', 'fiveHole', 'lowPad', 'ice']

type Row = Record<ShotSpot, number>

/**
 * `base`: share of shots on goal by spot for a plain wrister from the high slot with average hands.
 * `beat`: how much likelier a shot there is to go in than this shot on average (sets save % by spot).
 * `z`: height band (ft) at the goalie / the goal line (the bar is 4 ft, a goalie's pads ~1.2 ft).
 * `freeze`: how much likelier he holds on to a save made with this (a glove catches, a pad kicks out);
 *   divided by `freezeNorm`, the mean over the league's save mix, so the freeze rate stays where it was.
 */
export const SHOT_SPOT = {
  on: true,
  base: { topGlove: 0.11, topBlocker: 0.09, midGlove: 0.15, midBlocker: 0.18, lowGlove: 0.12, fiveHole: 0.07, lowPad: 0.21, ice: 0.1 } as Row,
  beat: { topGlove: 1.7, topBlocker: 1.15, midGlove: 1.3, midBlocker: 1.1, lowGlove: 1.1, fiveHole: 2.0, lowPad: 0.55, ice: 0.34 } as Row,
  z: {
    topGlove: [3.0, 3.75],
    topBlocker: [3.0, 3.75],
    midGlove: [1.6, 2.9],
    midBlocker: [1.6, 2.9],
    lowGlove: [0.35, 1.2],
    fiveHole: [0.15, 0.8],
    lowPad: [0.35, 1.2],
    ice: [0, 0],
  } as Record<ShotSpot, [number, number]>,
  freeze: { glove: 2.0, chest: 1.6, blocker: 0.45, pad: 0.75, stick: 0.6 } as Record<SaveWith, number>,
  freezeNorm: 0.95,
  /** within this many feet of his middle a puck is through him / at his chest, not by his glove or blocker */
  centreFt: 0.9,
  /** a flight never bows more than this (ft) above the straight line from the blade to the spot */
  maxSagFt: 2,
  /** on a glove- or blocker-side puck, the five-hole's weight (it squeezes through as he moves) */
  fiveHoleSide: 0.35,
}

export interface SpotContext {
  /** shooter's release accuracy 0..1 */
  acc: number
  /** feet from the net */
  dist: number
  shotType: ShotType
  /** bodies on the goalie's sightline */
  screen: number
  /** the goalie still down from the first save, on a rebound */
  goalieDown: boolean
  /** a defenceman from the point */
  point: boolean
  /** he beat the goalie with a move first */
  deke: boolean
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const HIGH: ShotSpot[] = ['topGlove', 'topBlocker']
const MID: ShotSpot[] = ['midGlove', 'midBlocker']
const LOW: ShotSpot[] = ['lowGlove', 'lowPad']
const mul = (w: Row, ks: ShotSpot[], k: number): void => {
  for (const s of ks) w[s] *= k
}

/** The prior share of each spot for this shot (unnormalised). */
export function spotWeights(c: SpotContext): Row {
  const w: Row = { ...SHOT_SPOT.base }
  // hands: a sniper picks the corners, a grinder hits the logo
  mul(w, HIGH, 0.55 + 0.9 * clamp(c.acc, 0, 1))
  // range: in tight he lifts it (or goes five-hole); from distance it stays down
  const near = clamp((30 - c.dist) / 20, 0, 1)
  const far = clamp((c.dist - 35) / 25, 0, 1)
  mul(w, HIGH, 1 + 0.6 * near - 0.5 * far)
  w.fiveHole *= 1 + 0.5 * near
  w.ice *= 1 + 1.2 * far
  w.lowPad *= 1 + 0.3 * far
  switch (c.shotType) {
    case 'snap':
    case 'wrist':
      if (c.dist < 30) mul(w, HIGH, 1.25) // the slot snapshot goes upstairs
      break
    case 'slap':
      mul(w, HIGH, 0.7)
      mul(w, MID, 1.1)
      w.ice *= 1.4
      break
    case 'oneTimer':
      mul(w, HIGH, 1.15)
      mul(w, MID, 1.1)
      break
    case 'backhand':
      if (c.dist < 15) mul(w, HIGH, 1.3) // roofed from the doorstep
      else {
        mul(w, HIGH, 0.7)
        mul(w, LOW, 1.2)
      }
      break
    case 'tip':
      mul(w, HIGH, 0.6)
      mul(w, LOW, 1.3)
      w.fiveHole *= 1.6
      w.ice *= 1.2
      break
  }
  // from the point it is kept low, for a tip or a rebound
  if (c.point) {
    mul(w, HIGH, 0.6)
    w.ice *= 1.5
  }
  // through traffic it stays down
  if (c.screen > 0) {
    mul(w, HIGH, 0.85)
    mul(w, LOW, 1.25)
    w.ice *= 1.3
  }
  // the goalie down on the rebound: over him
  if (c.goalieDown) {
    mul(w, HIGH, 2.2)
    mul(w, LOW, 0.6)
    w.fiveHole *= 0.6
    w.ice *= 0.5
  }
  // after a move: tucked round the pad or through the legs as he opens
  if (c.deke) {
    w.fiveHole *= 1.8
    mul(w, LOW, 1.3)
    mul(w, HIGH, 1.1)
    w.ice *= 0.5
  }
  return w
}

/** Which side of the goalie the puck is on: 'glove', 'blocker' or 'centre' (through him). */
export type SpotSide = 'glove' | 'blocker' | 'centre'

/**
 * The side, from the puck's lateral offset from his middle along the goal line (ft) and the attacking direction
 * `a` (+1 shooting at the +x net). The catching glove is the goalie's left, as the 3D rig wears it
 * (choreo.saveClip: the goalie's left is the glove): a goalie in the +x net faces -x and his left is +y.
 */
export function spotSide(offsetFt: number, a: number): SpotSide {
  if (Math.abs(offsetFt) < SHOT_SPOT.centreFt) return 'centre'
  return offsetFt * a > 0 ? 'glove' : 'blocker'
}

const GLOVE_SIDE: ShotSpot[] = ['topGlove', 'midGlove', 'lowGlove']
const BLOCKER_SIDE: ShotSpot[] = ['topBlocker', 'midBlocker', 'lowPad']

/** Keep the spots that agree with the side the puck is on. */
function sideFilter(w: Row, side: SpotSide): void {
  if (side === 'glove') {
    mul(w, BLOCKER_SIDE, 0)
    w.fiveHole *= SHOT_SPOT.fiveHoleSide
  } else if (side === 'blocker') {
    mul(w, GLOVE_SIDE, 0)
    w.fiveHole *= SHOT_SPOT.fiveHoleSide
  } else {
    // through his middle: the five-hole, along the ice, or into his chest / under an arm
    w.fiveHole *= 3
    mul(w, HIGH, 0.3)
    mul(w, MID, 0.6)
    mul(w, LOW, 0.5)
  }
}

/**
 * The spot of a shot on goal, given the call already made at the release: `goal` and the finish model's
 * chance `p`. `u` is a uniform 0..1 draw (stable, not the match RNG).
 */
export function pickSpot(c: SpotContext, goal: boolean, p: number, side: SpotSide, u: number): ShotSpot {
  const prior = spotWeights(c)
  let tot = 0
  let mean = 0
  for (const s of SHOT_SPOTS) {
    tot += prior[s]
    mean += prior[s] * SHOT_SPOT.beat[s]
  }
  mean /= Math.max(tot, 1e-9)
  const w: Row = { ...prior }
  for (const s of SHOT_SPOTS) {
    const q = clamp((p * SHOT_SPOT.beat[s]) / Math.max(mean, 1e-9), 0, 0.98)
    w[s] = goal ? prior[s] * SHOT_SPOT.beat[s] : prior[s] * (1 - q)
  }
  sideFilter(w, side)
  let sum = 0
  for (const s of SHOT_SPOTS) sum += w[s]
  if (sum <= 0) return side === 'centre' ? 'fiveHole' : side === 'glove' ? 'midGlove' : 'midBlocker'
  let r = u * sum
  for (const s of SHOT_SPOTS) {
    r -= w[s]
    if (r <= 0 && w[s] > 0) return s
  }
  return SHOT_SPOTS.filter((s) => w[s] > 0).pop()!
}

/** Height (ft) at the goalie / the goal line for a spot; `u` a 0..1 draw. */
export function spotHeight(spot: ShotSpot, u: number): number {
  const [lo, hi] = SHOT_SPOT.z[spot]
  return Math.round((lo + (hi - lo) * clamp(u, 0, 1)) * 100) / 100
}

/** What the goalie stops it with at that spot ('centre': it hit him square). */
export function saveWithFor(spot: ShotSpot, side: SpotSide): SaveWith {
  switch (spot) {
    case 'topGlove':
    case 'midGlove':
      return 'glove'
    case 'topBlocker':
      return 'blocker'
    case 'midBlocker':
      return side === 'centre' ? 'chest' : 'blocker'
    case 'ice':
      return side === 'centre' ? 'stick' : 'pad'
    default:
      return 'pad'
  }
}

/** The PUCK_SURFACE row a save's rebound comes off (a glove save he does not hold drops in front, like the chest). */
export function reboundSurface(w: SaveWith): 'chest' | 'blocker' | 'pad' {
  return w === 'glove' || w === 'chest' ? 'chest' : w === 'blocker' ? 'blocker' : 'pad'
}

/** How much likelier than average he holds on to a save made with `w`. */
export function freezeK(w: SaveWith): number {
  return SHOT_SPOT.freeze[w] / SHOT_SPOT.freezeNorm
}

/**
 * The puck's height `t` s into a flight that leaves at `z0` ft and must be at `z1` ft after `T` s, under
 * gravity (32 ft/s²): a real arc, rising to the spot (a top-shelf wrister climbs most of the way at once).
 */
export function arcZ(z0: number, z1: number, T: number, t: number): number {
  if (T <= 1e-6) return z1
  // along the ice it slides: it never leaves the surface
  if (z0 <= 0.01 && z1 <= 0.01) return 0
  const tt = clamp(t, 0, T)
  // (a long, slow flight - an empty-net shot from his own end - is not lobbed 9 ft up: past `maxSagFt` above the
  // straight line it is a low shot that skims, so the arc's bow is held there)
  const h = Math.min(16, (2 * SHOT_SPOT.maxSagFt) / (T * T))
  const vz0 = (z1 - z0 + h * T * T) / T
  return Math.max(0, z0 + vz0 * tt - h * tt * tt)
}
