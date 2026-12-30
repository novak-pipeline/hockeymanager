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
import { BENCH_ARMS, cheer, hang, KEPT, ON_STICK, POINTS, pump, raised, type BenchArms } from './benchArms'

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
 * The skater spots of one bench, in fill order (owner, 2026-11: "the benches
 * look a bit too packed"). A real bench is ~30 ft and seats the dressed men not
 * on the ice; here the seats are ~2.7 ft apart (a body's width and a gap), a man
 * stands either side of the door (4 ft toward centre ice from the bench's
 * middle, x -/+22) waiting to go, and a few lean on the boards in the gaps
 * between the seats. The far end is kept for the backup goalie. The order fills
 * the middle first and alternates seats and standers, so a short bench still
 * shows gaps.
 */
export function benchSpots(team: 'home' | 'away', shootout = false): BenchSpot[] {
  const cx = BENCH_CX[team]
  const s = towardCentre(team)
  const seat = (o: number): BenchSpot => ({ x: cx + o * s, z: BENCH_SEAT_Z, y: BENCH_FLOOR_Y, heading: FACE_ICE, pose: 'seated' })
  const stand = (o: number): BenchSpot => ({ x: cx + o * s, z: BENCH_STAND_Z, y: BENCH_FLOOR_Y, heading: FACE_ICE, pose: 'standing' })
  if (shootout) return Array.from({ length: 18 }, (_, i) => ({
    ...stand(-12 + (i % 9) * 3 + (i >= 9 ? 1 : 0)), z: BENCH_STAND_Z + (i >= 9 ? 2 : 0)
  }))
  return [
    seat(-0.6), stand(1.2), seat(7.4), seat(-3.3), stand(6.8), seat(10.1), seat(-6.0),
    stand(-4.65), seat(-8.7), seat(12.8), stand(11.45), seat(-11.4), stand(-10.05), seat(4.6), stand(-7.35),
  ]
}

/** The backup goalie: seated at the end of the bench away from the door. */
export function benchGoalieSpot(team: 'home' | 'away'): BenchSpot {
  return { x: BENCH_CX[team] - towardCentre(team) * 14.0, z: BENCH_SEAT_Z, y: BENCH_FLOOR_Y, heading: FACE_ICE, pose: 'seated' }
}

/** The head coach: behind the middle of the bench, on the step. */
export function benchCoachSpot(team: 'home' | 'away'): BenchSpot {
  return { x: BENCH_CX[team] + towardCentre(team) * 0.6, z: BENCH_COACH_Z, y: BENCH_COACH_Y, heading: FACE_ICE, pose: 'coach' }
}

/** An assistant coach: on the step too, toward the far end (k = 0, 1 ...). */
export function benchAssistantSpot(team: 'home' | 'away', k: number): BenchSpot {
  return { x: BENCH_CX[team] + towardCentre(team) * (-6.2 - 5.5 * k), z: BENCH_COACH_Z, y: BENCH_COACH_Y, heading: FACE_ICE, pose: 'coach' }
}

/** A penalised man's seat in his team's box (the second man in it sits beside him). */
export function boxSpot(team: 'home' | 'away', k: number): BenchSpot {
  return { x: BOX_CX[team] + k * 3.1 * towardCentre(team), z: BOX_SEAT_Z, y: BENCH_FLOOR_Y, heading: FACE_BOX_ICE, pose: 'seated' }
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

// ── How each man sits (owner, 2026-10-31: "16 identical clones") ────────────

/** A stable per-man number 0..1 (the same man always looks the same way). */
export function benchHash(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return ((h >>> 0) % 10007) / 10007
}

/** Seated variants: upright, leaning forward (elbows on knees), sitting back. */
export const SEAT_VARIANTS = 3

/**
 * One variant per seated man, picked from his hash, never the same as the man
 * sitting next to him (the seats in x order).
 */
export function seatVariants(seats: ReadonlyArray<{ x: number; id: string }>): Map<string, number> {
  const out = new Map<string, number>()
  let prev = -1
  for (const s of [...seats].sort((a, b) => a.x - b.x)) {
    let v = Math.floor(benchHash(s.id) * SEAT_VARIANTS) % SEAT_VARIANTS
    if (v === prev) v = (v + 1) % SEAT_VARIANTS
    out.set(s.id, v)
    prev = v
  }
  return out
}

export type BenchMood = 'calm' | 'celebrate' | 'slump'
/** A story beat acted on the bench: the benched man slams his stick, the captain talks to the bench. */
export type BenchAct = 'slam' | 'rally' | 'stand'


/**
 * How the bench celebrates (owner reel 2026-11: one arms-up clip at staggered
 * phases, and the clip's arms only reached the helmet, so neighbours read as
 * "hands on the helmet"): four distinct looks, each held near its own extreme.
 */
export type Celly = 'armsUp' | 'stickUp' | 'fistPump' | 'glass'
export const CELLYS: readonly Celly[] = ['armsUp', 'stickUp', 'fistPump', 'glass']
/** Dejected (a goal against): forward with the head down, sat back staring up, shaking the head. */
export type Dejected = 'headDown' | 'leanBack' | 'headShake'
export const DEJECTEDS: readonly Dejected[] = ['headDown', 'leanBack', 'headShake']

/**
 * One look per man from his hash, never the same as the man next to him
 * (the men in x order): the celebration and the dejected look alike.
 */
export function benchVariety<T>(men: ReadonlyArray<{ x: number; id: string }>, kinds: readonly T[], salt: string): Map<string, T> {
  const out = new Map<string, T>()
  let prev = -1
  for (const m of [...men].sort((a, b) => a.x - b.x)) {
    let v = Math.floor(benchHash(m.id + salt) * kinds.length) % kinds.length
    if (v === prev) v = (v + 1) % kinds.length
    out.set(m.id, kinds[v]!)
    prev = v
  }
  return out
}

/**
 * Which glove a man on the bench has his stick in: his right, with the left on it too while he sits, or only his left, the right one on his
 * thigh (free for a drink). His own for good: by how he sits, it changed gloves whenever a line change had him sit another way. He never lets go of it there: a stick parked in front of him had its blade in his face.
 */
export const stickHand = (id: string): 'L' | 'R' => (benchHash(id) <= 0.72 ? 'R' : 'L')

/** Which cheer each man on the bench gives, never his neighbour's. A fist on the boards is for the men who stand at them (`at`), and they have no stick to hold up: it lies behind the boards. */
export function benchCellys(men: ReadonlyArray<{ x: number; id: string; at: boolean }>): Map<string, Celly> {
  const like = benchVariety(men, CELLYS, '#celly'), out = new Map<string, Celly>()
  let prev: Celly | undefined
  for (const m of [...men].sort((a, b) => a.x - b.x)) {
    const can = (c: Celly): boolean => c !== prev && c !== (m.at ? 'stickUp' : 'glass')
    out.set(m.id, (prev = [like.get(m.id)!, ...(['fistPump', 'armsUp'] as const)].find(can)!))
  }
  return out
}

/** The same look with his stick in that glove: up in the air with it, stood on the floor, or carried. */
export function withStick(look: BenchLook, hand: 'L' | 'R'): BenchLook {
  const free = hand === 'L' ? 'R' : 'L', flip = (p: BenchArms): BenchArms => ({ ...p, L: p.R, R: p.L }), a = look.arms, up = { stick: 'held', hand } as const
  if (look.reach) return { ...look, ...up, arms: { [free]: hang(), [hand]: KEPT, up: hand } as unknown as BenchArms, reach: { ...look.reach, hand: free } }
  if (!a) return { ...look, ...up }
  // (up in both hands or in the one: with it; a fist pumped with the other: it stands on the floor meanwhile)
  if (a.up) return { ...look, ...up, arms: hand === 'R' ? a : { ...flip(a), up: 'L' } }
  if (a.fists) return { ...look, ...up, arms: { [free]: a.R, [hand]: ON_STICK, fists: true } as unknown as BenchArms }
  return { ...look, ...up, arms: { ...a, up: hand } }
}

/** The water bottles on top of the boards, along each bench from its middle toward centre ice (ft): at its ends, where no man leaning there gets to. Between them a glove lay in one. */
export const BENCH_BOTTLES = [-14.6, -14.05, -13.45, 14.75] as const

/** One held body look: a clip frame, then a few bone turns on top. */
export interface BenchLook {
  clip: string
  /** Clip time (s). */
  at: number
  /** Root height over the spot's floor. */
  dy: number
  /** Extra forward pitch of the spine (rad; − = sitting back). */
  lean: number
  /** Extra turn of the whole body off the spot's heading (rad, + = to his left). */
  yaw: number
  /** Head turn (rad, + = to his left) and nod (rad, + = down). */
  headYaw: number
  headPitch: number
  /** The stick: in his hands or not; `hand` = the glove that keeps it (stickHand). */
  stick: 'held' | 'none'
  hand?: 'L' | 'R'
  /** On his feet (where his head is, for the camera). */
  standing: boolean
  /** What his arms do (benchArms.ts); none: hanging, on his thighs or round his stick, by how he sits. */
  arms?: BenchArms
  /**
   * One glove reached out over the boards (the scoring line going past the bench): which hand, how far
   * along the boards from where he stands (ft, world x), how high (ft) and how far out over the ice (ft).
   * Solved as an arm (elbow down and out) by the rig, not turned bone by bone.
   */
  reach?: { hand: 'L' | 'R'; dx: number; y: number; over: number }
}

/** The standing frame the arm looks are built on (bench_standup's end: up, arms at his sides). */
const UP = { clip: 'bench_standup', at: 1.33, dy: 0 } as const

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/**
 * How a man looks this moment.
 *  - calm: his seat variant (or leaning on the dasher at the boards), the head on the play;
 *  - celebrate (his team just scored): on his feet, arms up / fist pump / stick up, moving;
 *  - slump (they just conceded): forward, head down;
 *  - an act (a story beat on him): the benched man stands and slams his stick, then sits and
 *    stews; the captain stands and talks it round the bench.
 * `lookYaw`: the turn from his facing to the play (rad, + = to his left); `t`: s into the mood / act.
 */
export function benchLook(
  pose: BenchPoseKind, variant: number, mood: BenchMood, id: string, lookYaw: number, t: number, act: BenchAct | null = null,
  opts: { celly?: Celly; dejected?: Dejected; bump?: boolean; bumpDx?: number } = {},
): BenchLook {
  const h = benchHash(id)
  const watch = clamp(lookYaw, -1.1, 1.1) * 0.75
  const sway = (h - 0.5) * 0.5
  // seated men turn a little to one side (talking, watching): a shoulder and its number face the camera
  const seatTurn = (h - 0.5) * 1.1
  if (act === 'slam') {
    if (t < 0.5) return { clip: 'bench_standup', at: 0.33 + t * 2, dy: 0, lean: 0, yaw: 0, headYaw: 0, headPitch: 0.2, stick: 'held', standing: true }
    if (t < 1.6) return { clip: 'shot_slap', at: clamp(t - 0.5, 0, 1.1), dy: 0, lean: 0.1, yaw: 0.3, headYaw: 0, headPitch: 0.3, stick: 'held', standing: true }
    return { clip: 'bench_standup', at: 0, dy: -0.05, lean: 0.55, yaw: 0, headYaw: 0.1, headPitch: 0.55, stick: 'held', standing: false }
  }
  if (act === 'rally') {
    return { ...UP, lean: 0.05, yaw: 0, headYaw: 0.7 * Math.sin(t * 1.7), headPitch: -0.05, stick: 'none', standing: true, arms: { L: pump(0.18 + 0.12 * Math.sin(t * 3.1)), R: raised(0.35 + 0.35 * Math.sin(t * 2.3)) } }
  }
  if (act === 'stand') return { clip: 'bench_standup', at: 1.33, dy: 0, lean: 0.1, yaw: 0, headYaw: watch, headPitch: 0, stick: 'none', standing: true }
  if (pose === 'coach') return coachLook(mood, h, watch, t)
  if (mood === 'celebrate') {
    // the scorer's line coming past the door: a fist out over the boards
    // (a glove reached out to him, on the side he is coming from: he faces the ice, so his RIGHT hand is toward +x)
    if (opts.bump) {
      const dx = clamp(opts.bumpDx ?? 0, -1.1, 1.1)
      // (leaning only a little: his head stays behind the boards, where the glove camera sits)
      return { ...UP, lean: 0.2, yaw: 0, headYaw: clamp(-dx * 0.5, -0.5, 0.5), headPitch: 0.15, stick: 'none', standing: true, reach: { hand: dx >= 0 ? 'R' : 'L', dx: dx * 0.8, y: 4.3 + 0.2 * (h - 0.5), over: 0.45 + 0.25 * h } }
    }
    return cellyLook(opts.celly ?? CELLYS[Math.floor(h * CELLYS.length) % CELLYS.length]!, h, t, sway, watch)
  }
  if (pose === 'standing') {
    if (mood === 'slump' && (opts.dejected ?? 'headDown') !== 'headDown') {
      // up off the boards, staring at the ice / up at the roof, shaking his head
      const shake = opts.dejected === 'headShake' ? 0.4 * Math.sin(t * 4.2 + h * 6) : 0
      return { ...UP, lean: 0.12, yaw: (h - 0.5) * 0.6, headYaw: shake, headPitch: opts.dejected === 'leanBack' ? -0.3 : 0.45, stick: 'none', standing: true }
    }
    // leaning on the dasher, turned to follow the play down the ice
    // side-on to the bench camera: his shoulder and back numbers show
    const turn = mood === 'slump' ? (h - 0.5) * 0.6 : Math.sign(lookYaw || h - 0.5) * clamp(Math.abs(lookYaw) * 0.7, 0.65, 1.3)
    return { clip: 'bench_standup', at: 1.33, dy: 0, lean: mood === 'slump' ? 0.6 : 0.38, yaw: turn, headYaw: watch * 0.6, headPitch: mood === 'slump' ? 0.55 : 0.05, stick: 'none', standing: true, arms: BENCH_ARMS.boards }
  }
  if (mood === 'slump') {
    const d = opts.dejected ?? 'headDown'
    if (d === 'leanBack') return { clip: 'bench_standup', at: 0, dy: 0, lean: -0.32, yaw: sway * 0.5, headYaw: sway * 0.4, headPitch: -0.38, stick: 'held', standing: false }
    if (d === 'headShake') return { clip: 'bench_standup', at: 0, dy: -0.05, lean: 0.3, yaw: sway * 0.5, headYaw: 0.42 * Math.sin(t * 4.2 + h * 6), headPitch: 0.4, stick: 'held', standing: false }
    return { clip: 'bench_standup', at: 0, dy: -0.05, lean: 0.5 + h * 0.15, yaw: sway * 0.5, headYaw: sway, headPitch: 0.6, stick: 'held', standing: false }
  }
  const v = variant % SEAT_VARIANTS
  if (v === 1) return { clip: 'bench_standup', at: 0, dy: -0.05, lean: 0.45, yaw: seatTurn * 0.6, headYaw: watch, headPitch: -0.3, stick: 'held', standing: false }
  if (v === 2) return { clip: 'bench_standup', at: 0, dy: 0, lean: -0.2, yaw: seatTurn, headYaw: watch, headPitch: -0.05, stick: 'held', standing: false }
  return { clip: 'bench_standup', at: 0, dy: 0, lean: 0, yaw: seatTurn * 0.8, headYaw: watch, headPitch: 0.05, stick: 'held', standing: false }
}

/**
 * One celebration, moving but held near its own extreme (never the mid-swing
 * frames that put the gloves on the helmet). The arms themselves: benchArms.ts.
 */
function cellyLook(c: Celly, h: number, t: number, sway: number, watch: number): BenchLook {
  const w = Math.sin(t * (5.2 + h * 2.2) + h * 6.28)
  const w2 = Math.sin(t * (4.1 + h * 1.7) + h * 3.1)
  const bounce = 0.07 * Math.abs(w)
  switch (c) {
    case 'armsUp':
      // both arms up and out, a V over the helmet, each to its own beat
      return { ...UP, dy: bounce, lean: -0.08, yaw: sway, headYaw: watch * 0.3, headPitch: -0.25, stick: 'none', standing: true, arms: cheer.armsUp(w, w2) }
    case 'stickUp':
      // the stick held high in his right hand, the left a fist at his belt
      return { ...UP, dy: bounce * 0.6, lean: 0, yaw: sway, headYaw: watch * 0.4, headPitch: -0.2, stick: 'held', standing: true, arms: cheer.stickUp(w) }
    case 'fistPump':
      return { ...UP, dy: bounce * 0.5, lean: 0.1, yaw: sway, headYaw: watch * 0.4, headPitch: -0.05, stick: 'none', standing: true, arms: cheer.fistPump(w) }
    case 'glass':
      // both fists on the boards in front of him, in turn
      return { ...UP, dy: 0, lean: 0.32, yaw: sway * 0.4, headYaw: watch * 0.5, headPitch: 0, stick: 'none', standing: true, arms: cheer.glass(w) }
  }
}

/**
 * The coach in his suit (behind the bench): on his feet watching the play, now
 * and then a point at it; a fist pump for a goal; a slump for one against.
 * `t`: s into the mood (calm: the game clock, so the point comes and goes).
 */
function coachLook(mood: BenchMood, h: number, watch: number, t: number): BenchLook {
  // (the suited body has no skate steel: he stands a blade's height lower)
  const dy = -0.22
  if (mood === 'celebrate') {
    const w = Math.sin(t * 4.6 + h * 5)
    return { ...UP, dy, lean: 0.05, yaw: 0, headYaw: watch * 0.5, headPitch: -0.1, stick: 'none', standing: true, arms: h < 0.5 ? cheer.fistPump(w) : { L: pump(0.5 - 0.5 * w), R: pump(0.5 + 0.5 * w), fists: true } }
  }
  if (mood === 'slump') return { ...UP, dy, lean: 0.12, yaw: 0, headYaw: watch * 0.3, headPitch: 0.4, stick: 'none', standing: true, arms: h < 0.5 ? BENCH_ARMS.hips : BENCH_ARMS.pockets }
  // how each of them stands: arms folded, hands in his pockets, a hand at his chin
  const own = h < 0.35 ? BENCH_ARMS.folded : h < 0.65 ? BENCH_ARMS.pockets : BENCH_ARMS.chin
  // a point at the play for ~1.5 s in every ~9 (each coach on his own beat): the arm goes out and comes back
  const cyc = (((t + h * 9) % 9) + 9) % 9
  const out = clamp(Math.min(cyc, 1.9 - cyc) / 0.4, 0, 1), w = out * out * (3 - 2 * out)
  return { ...UP, dy, lean: 0.03 + 0.09 * w, yaw: clamp(watch, -0.5, 0.5) * w, headYaw: watch * (1 - 0.4 * w), headPitch: 0.05, stick: 'none', standing: true, arms: w > 0 ? { ...own, to: { L: hang(), R: POINTS }, w } : own }
}

/** Walking between the door and his seat: no quicker than this (ft/s, on skates behind a bench), however far it is. The time was capped and not the speed, and the man at the far end slid 23 ft in a second. */
export const BENCH_WALK_FT_S = 8
/** Share of the way's time he takes to get going, and to stop. */
const WALK_RAMP = 0.2
/** How long that takes him (s): nobody pops on or off the bench. */
export function benchWalkS(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.max(0.35, Math.hypot(toX - fromX, toZ - fromZ) / (BENCH_WALK_FT_S * (1 - WALK_RAMP)))
}
/** How far along he is (0..1) when so much of his time is gone. */
export function benchWalkAt(u: number): number {
  const r = WALK_RAMP, top = 1 / (1 - r)
  return u <= 0 ? 0 : u >= 1 ? 1 : u < r ? (top * u * u) / (2 * r) : u > 1 - r ? 1 - (top * (1 - u) ** 2) / (2 * r) : top * (u - r / 2)
}
