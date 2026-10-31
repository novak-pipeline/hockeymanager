/**
 * The people off the ice (owner, 2026-10-31: "cutting to the bench shows
 * nobody"; docs/3D-JANK-RUBRIC.md line 6).
 *
 * Each bench holds that team's dressed skaters who are not on the ice (seated,
 * or standing at the boards), the backup goalie at the end and the head coach
 * standing behind; a penalised man sits in his team's penalty box. They are
 * real athlete rigs in the team's kit and numbers, posed ONCE in a held clip
 * frame (no per-frame animation) and re-posed only when the man in the spot
 * changes. None of them is an on-ice rig: the probe's on-ice counts never see
 * them.
 *
 * Pure (no THREE): the spots and the stable seat assignment, tested headless.
 */

/** arena.ts buildBenches: 30 ft benches centred at x ∓26 behind the far boards (z = rink half-width + 0.75). */
export const BENCH_CX = { home: -26, away: 26 } as const
/** The front of the bench floor (behind the dasher) and its top (ft). */
export const BENCH_FLOOR_Y = 0.6
/** Standing at the boards: a stride behind the dasher, facing the ice. */
export const BENCH_STAND_Z = 44.6
/** Seated: the root on the seat's front edge (the seat top is at y 2.2). */
export const BENCH_SEAT_Z = 47.5
/** The coach stands on the step behind the seats (raised, so he reads over the players). */
export const BENCH_COACH_Z = 48.6
export const BENCH_COACH_Y = 1.7
/** arena.ts buildPenaltyBoxes: near side, x ∓9; the seat's front edge. */
export const BOX_CX = { home: -9, away: 9 } as const
export const BOX_SEAT_Z = -46.9

export type BenchPoseKind = 'seated' | 'standing' | 'coach'

export interface BenchSpot {
  x: number
  z: number
  /** Root height (the floor the figure stands or sits on). */
  y: number
  /** Facing (renderer yaw: 0 = +z). The bench faces the ice (−z); the box faces +z. */
  heading: number
  pose: BenchPoseKind
}

/** Toward centre ice along the boards (home bench is on −x, so +1). */
const towardCentre = (team: 'home' | 'away'): 1 | -1 => (team === 'home' ? 1 : -1)
const FACE_ICE = Math.PI
const FACE_BOX_ICE = 0

/**
 * The skater spots of one bench, in fill order: the first men off sit in the
 * middle of the bench, a few stand at the boards; the door (4 ft toward centre
 * ice from the bench's middle, x ∓22) is kept clear for the hop.
 */
export function benchSpots(team: 'home' | 'away'): BenchSpot[] {
  const cx = BENCH_CX[team]
  const s = towardCentre(team)
  const seat = (o: number): BenchSpot => ({ x: cx + o * s, z: BENCH_SEAT_Z, y: BENCH_FLOOR_Y, heading: FACE_ICE, pose: 'seated' })
  const stand = (o: number): BenchSpot => ({ x: cx + o * s, z: BENCH_STAND_Z, y: BENCH_FLOOR_Y, heading: FACE_ICE, pose: 'standing' })
  return [
    seat(-1.1), seat(1.2), stand(-3.2), seat(-3.4), seat(3.5), stand(-6.6),
    seat(-5.7), seat(5.8), stand(-10), seat(-8), seat(8.1), stand(10.8),
    seat(-10.3), seat(10.4), stand(13.2), seat(12.6),
  ]
}

/** The backup goalie: seated at the end of the bench away from the door. */
export function benchGoalieSpot(team: 'home' | 'away'): BenchSpot {
  return { x: BENCH_CX[team] - towardCentre(team) * 12.9, z: BENCH_SEAT_Z, y: BENCH_FLOOR_Y, heading: FACE_ICE, pose: 'seated' }
}

/** The head coach: behind the middle of the bench, on the step. */
export function benchCoachSpot(team: 'home' | 'away'): BenchSpot {
  return { x: BENCH_CX[team] + towardCentre(team) * 0.6, z: BENCH_COACH_Z, y: BENCH_COACH_Y, heading: FACE_ICE, pose: 'coach' }
}

/** A penalised man's seat in his team's box (the second man in it sits beside him). */
export function boxSpot(team: 'home' | 'away', k: number): BenchSpot {
  return { x: BOX_CX[team] + k * 2.4 * towardCentre(team), z: BOX_SEAT_Z, y: BENCH_FLOOR_Y, heading: FACE_BOX_ICE, pose: 'seated' }
}

/**
 * Keep every man on the same rig while he stays off the ice (no reshuffle, no
 * repaint), free the rigs of the men who left, and seat the newcomers on the
 * free rigs in order. `current[i]` is the id on rig i (null = empty); returns
 * the new assignment (same length). Men beyond the rigs available are left off.
 */
export function assignBench(current: ReadonlyArray<string | null>, wanted: readonly string[]): Array<string | null> {
  const want = new Set(wanted)
  const next = current.map((id) => (id !== null && want.has(id) ? id : null))
  const seated = new Set(next.filter((x): x is string => x !== null))
  let free = 0
  for (const id of wanted) {
    if (seated.has(id)) continue
    while (free < next.length && next[free] !== null) free++
    if (free >= next.length) break
    next[free] = id
    seated.add(id)
  }
  return next
}

/**
 * Who sits in the box at `t`: a man called for a penalty sits from the call
 * until his minutes are up, or until the other team scores on a minor (he is
 * released), or until he is back on the ice. `onIce` = ids drawn on the ice now.
 */
export function boxedAt(
  penalties: ReadonlyArray<{ t: number; id: string; minutes: number; side: 'home' | 'away' }>,
  goals: ReadonlyArray<{ t: number; side: 'home' | 'away' }>,
  t: number,
  onIce: ReadonlySet<string>,
): Array<{ id: string; side: 'home' | 'away' }> {
  const out: Array<{ id: string; side: 'home' | 'away' }> = []
  for (const p of penalties) {
    if (t < p.t || t > p.t + p.minutes * 60 || onIce.has(p.id)) continue
    if (p.minutes <= 2 && goals.some((g) => g.t > p.t && g.t <= t && g.side !== p.side)) continue
    if (!out.some((o) => o.id === p.id)) out.push({ id: p.id, side: p.side })
  }
  return out
}
