/**
 * W3 S7 — DIRECTOR CUTS, at stoppages only (W3-DESIGN item 7; SPEC §7.4).
 *
 * The live game stays on the broadcast camera. The director may cut away only
 * while the play is dead (a whistle until the drop, the goal sequence): to a
 * goal close-up, the penalised man on his way to the box, the faceoff
 * close-up, a fight close-up. A request that arrives in live play waits for
 * the next stoppage (up to `waitMs`), and every cut-away ends before the next
 * drop, so the cut back to the game is at the stoppage too. Never a cut
 * mid-play.
 *
 * THE CUT-REQUEST API (for any presenter, e.g. the fight module):
 *
 *   const r = renderer as Partial<CameraCutConsumer>
 *   r.requestCut?.({ kind: 'fight', players: [a, b], holdMs: 6000 })
 *
 * `requestCut` returns true when the cut is taken now or queued for the next
 * stoppage, false when it is declined (nobody to frame, a live request with
 * waitMs 0, or the stoppage it was queued for never came within waitMs).
 */

export type CutKind = 'goal' | 'penalty' | 'faceoff' | 'fight' | 'marked'

export interface CameraCutRequest {
  kind: CutKind
  /**
   * Who the shot is about (player ids): the scorer, the penalised man, the two
   * fighters (framed together). Ignored for 'faceoff'.
   */
  players?: readonly string[]
  /** A world point (ft) to frame instead (default for 'faceoff': the next faceoff dot). */
  at?: { x: number; z: number }
  /** How long the shot holds, wall ms (it still ends before the next drop). */
  holdMs: number
  /** How long a request made in live play may wait for a stoppage, wall ms (default 4000; 0 = now or never). */
  waitMs?: number
}

export interface CameraCutConsumer {
  requestCut(req: CameraCutRequest): boolean
}

/** A cut-away ends this long (game s) before the drop, so the cut back is at the stoppage. */
export const CUT_END_BEFORE_DROP_S = 0.6
export const CUT_WAIT_MS = 4000

/**
 * Where a close-up stands for a subject at (x, z) (world ft): from the
 * broadcast side (−z), a little toward centre ice, at eye level.
 */
export function closeUpPose(kind: CutKind, x: number, z: number): { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number } {
  const toward = x === 0 ? 0 : -Math.sign(x)
  const S = {
    faceoff: { side: 4, back: 21, y: 5.5, ly: 1.4, fov: 22 },
    fight: { side: 8, back: 24, y: 6.5, ly: 3.6, fov: 26 },
    marked: { side: 3, back: 9, y: 5.5, ly: 5.2, fov: 17 },
    penalty: { side: 6, back: 26, y: 7, ly: 3.4, fov: 28 },
    goal: { side: 14, back: 10, y: 5.5, ly: 3.4, fov: 30 },
  }[kind]
  // a subject on the near boards is shot from the ice side (the lens never stands in the crowd)
  const pz = z - S.back < -40 ? z + S.back * 0.9 : z - S.back
  const px = Math.max(-95, Math.min(95, x + toward * S.side))
  return { px, py: S.y, pz, lx: x, ly: S.ly, lz: z, fov: S.fov }
}

/** Inside the boards (rounded rectangle 200 × 85 ft, 28 ft corners) with `margin` ft to spare. */
function insideRink(x: number, z: number, margin: number): boolean {
  const r = 28
  const qx = Math.abs(x) - (100 - r)
  const qz = Math.abs(z) - (42.5 - r)
  const out = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r
  return out <= -margin
}

/** The fight close-up's lens: how far off the pair, its height and its lens. */
export const FIGHT_SHOT = { back: 22, minBack: 13, y: 6.2, ly: 4.4, fov: 26, margin: 2.5 } as const

/**
 * The fight close-up's clearance (owner reel 2026-11b #81: a skater's helmet
 * filled a corner of the frame - the lens stood among the men around the
 * fight): no body within `ft` of the lens, measured to the man's whole height
 * (ice to the top of his helmet, `topY`). A lens with a man too close slides
 * round its arc (`arcs`, deg off the side-on line, the nearest first), backs
 * off (`backs`, ft past FIGHT_SHOT.back) or rises (`lifts`, ft). The lens it
 * already stands at is kept down to `ft` − `hold` (it never hunts).
 */
export const FIGHT_CLEAR = { ft: 9, hold: 1, topY: 6.3, arcs: [0, 12, -12, 24, -24, 36, -36], backs: [0, 4, 8], lifts: [0, 2.5, 5] } as const

/** Half of a skating man with his arms out, and a little air beside him (ft). */
const FIGHT_MAN_FT = 3.2
/** The two are this near each other (ft) when the close picture holds them both whole, in the narrowest (16 : 9) match picture. */
export const FIGHT_FITS_FT = 2 * (FIGHT_SHOT.back * Math.tan((FIGHT_SHOT.fov * Math.PI) / 360) * (16 / 9) - FIGHT_MAN_FT)
const FIGHT_CLEAR_S = 0.6
/**
 * When the fight's close picture may come up (`tau` s after the drop, the men `gap` ft apart): not before both fit in it. Cut at a fixed
 * 0.6 s it opened on the empty ice between two men still on their way to each other. Nor with a third man in front of one of them
 * (`hidden`): for him it waits FIGHT_CLEAR_S past the square-up at the most (the first grab is never sooner than 0.9 s after it).
 */
export function fightCutNow(tau: number, gap: number, squareAt: number, separateAt: number, hidden: () => boolean = () => false): boolean {
  return tau >= 0.6 && tau < separateAt && (tau >= squareAt + FIGHT_CLEAR_S || ((gap <= FIGHT_FITS_FT || tau >= squareAt) && !hidden()))
}

/** Where the fight lens stands relative to the side-on line: round its arc (deg), backed off and raised (ft). */
export interface FightLens { arc: number; back: number; lift: number }

/** The lens's distance to the nearest body (ft; Infinity with none), to his whole height (ice to helmet). */
export function lensClearance(px: number, py: number, pz: number, bodies: ReadonlyArray<{ x: number; z: number }>): number {
  let best = Infinity
  const dy = Math.max(0, py - FIGHT_CLEAR.topY)
  for (const b of bodies) best = Math.min(best, Math.hypot(b.x - px, b.z - pz, dy))
  return best
}

/** Half of a man in his pads and gloves, seen from anywhere (ft). */
const FIGHT_HALF_FT = 1.7

/** Does one of `bodies` stand between this lens and one of the two (`half` = half his width, ft)? */
export function lensBlocked(px: number, pz: number, men: ReadonlyArray<{ x: number; z: number }>, bodies: ReadonlyArray<{ x: number; z: number }>, half: number = FIGHT_HALF_FT): boolean {
  return men.some((m) => {
    const dx = m.x - px
    const dz = m.z - pz
    const d = Math.hypot(dx, dz) || 1
    return bodies.some((q) => {
      const along = ((q.x - px) * dx + (q.z - pz) * dz) / d
      const off = Math.abs((q.x - px) * dz - (q.z - pz) * dx) / d
      // (his own half and the fighter's, which is narrower that near the lens)
      return along > 1 && along < d - 1 && off < half * (1 + along / d)
    })
  })
}

/** Would a third man stand in front of one of the two in the close picture, cut to now? `clearOf`: whom the lens keeps clear of when it is stood (the renderer adds where they are skating to). */
export function fightHidden(a: { x: number; z: number }, b: { x: number; z: number }, bodies: ReadonlyArray<{ x: number; z: number }>, clearOf = bodies): boolean {
  const { pose } = fightCloseUpPose(a.x, a.z, b.x, b.z, undefined, { bodies: clearOf })
  return lensBlocked(pose.px, pose.pz, [a, b], bodies)
}

/**
 * The close picture moves in on them once they have hold of each other, so that what the punches leave on a face can be read, and out
 * again when one goes down or the linesmen come (0 = the whole men, 1 = from the hips up). `tau` s after the drop.
 */
export const FIGHT_PUSH = { fov: 0.47, ly: 4.45, inS: 1.4, outS: 0.7 } as const
export function fightPush(tau: number, grabAt: number, outAt: number): number {
  const s = (a: number, b: number): number => { const u = Math.min(1, Math.max(0, (tau - a) / (b - a))); return u * u * (3 - 2 * u) }
  return s(grabAt, grabAt + FIGHT_PUSH.inS) * (1 - s(outAt, outAt + FIGHT_PUSH.outS))
}

/**
 * After it: the man with the most to show, close, as he is led off (`face` = the way he looks, `to` = the side of his face that was hit, +1 his left).
 * The lens stands ahead of him, off to that side, where nobody is between them.
 */
export const MARKED_SHOT = { back: 9, y: 5.5, fov: 17, arcs: [28, 12, 45, 0, 60, -15, -35, 75, -55] } as const
export function markedPose(x: number, y: number, z: number, face: number, to: 1 | -1, bodies: ReadonlyArray<{ x: number; z: number }>, keep?: number): { pose: FightPose; arc: number } | null {
  const S = MARKED_SHOT
  const at = (arc: number): FightPose | null => {
    const a = face + (arc * to * Math.PI) / 180
    const px = x + Math.sin(a) * S.back
    const pz = z + Math.cos(a) * S.back
    return insideRink(px, pz, 1.5) ? { px, py: S.y, pz, lx: x, ly: y - 0.25, lz: z, fov: S.fov } : null
  }
  for (const arc of keep === undefined ? S.arcs : [keep]) {
    const pose = at(arc)
    if (pose && (keep !== undefined || (!lensBlocked(pose.px, pose.pz, [{ x, z }], bodies, 1.1) && lensClearance(pose.px, pose.py, pose.pz, bodies) > 4))) return { pose, arc }
  }
  return null
}

/** Square to the pair's line (ux, uz), pointing to the broadcast side (-z): what `side` +1 means in fightCloseUpPose. */
export function fightNormal(ux: number, uz: number): { x: number; z: number } {
  return -ux > 0 || (ux === 0 && uz > 0) ? { x: -uz, z: ux } : { x: uz, z: -ux }
}

/**
 * The side that keeps the lens where it is when the pair turns. As they come round to stand one behind the other across the ice,
 * the normal above turns over from one picture to the next: the same `side` was then the far side of them, and the camera flew
 * through the fight to get there (seed 140, 187 s: an official's legs, empty ice, two bystanders, four seconds without the fight).
 */
export function fightSideKept(side: 1 | -1 | undefined, was: { x: number; z: number } | undefined, now: { x: number; z: number }): 1 | -1 | undefined {
  return side && was && was.x * now.x + was.z * now.z < 0 ? (-side as 1 | -1) : side
}

/**
 * The fight's lens goes round the pair no faster than this (deg/s): after them as they turn, and out of a man's way. Together with the
 * slow drift that is under the 30 deg/s the play cameras may turn their eyes at. Unlimited, it was sent 86 deg round them in two seconds
 * (seed 66, 683 s): the stand got there, the eyes came behind, and the two men were out of the picture for a second.
 */
export const FIGHT_TURN = { axis: 16, arc: 9 } as const

/** The pair's line eased a step from `was` towards `to` (both unit), `k` of the way, at most `max` deg. */
export function fightAxisStep(was: { x: number; z: number }, to: { x: number; z: number }, k: number, max: number): { x: number; z: number } {
  // (it has no head or tail: towards whichever end is nearer)
  const s = was.x * to.x + was.z * to.z < 0 ? -1 : 1
  const by = Math.atan2((was.x * to.z - was.z * to.x) * s, (was.x * to.x + was.z * to.z) * s) * k
  const lim = (max * Math.PI) / 180
  const a = Math.max(-lim, Math.min(lim, by))
  return { x: was.x * Math.cos(a) - was.z * Math.sin(a), z: was.x * Math.sin(a) + was.z * Math.cos(a) }
}

type FightPose = { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number }

/**
 * The fight close-up (owner reel 2026-11: the camera sat behind Domi and hid
 * Zadorov): side-on to the pair, the lens on the perpendicular through the
 * midpoint of the line between the two men, so both are in profile and neither
 * stands in front of the other. Of the two sides it takes the broadcast side
 * (−z), or `keep` (the side it was already on: it never swings round mid-fight),
 * unless that side is in the boards; a pair too near the boards on both sides
 * is shot from closer in.
 *
 * `opts.bodies` (everyone else on the ice: skaters, goalies, linesmen) keeps
 * the lens FIGHT_CLEAR.ft clear of them: it slides round its arc, backs off or
 * rises (`opts.prefer`, the lens it stood at last, is kept while it is still
 * clear, so it never hunts). `opts.at` stands the lens exactly there (an eased
 * lens on its way between two). Returns the pose, the side (+1 / −1) and the lens.
 */
export function fightCloseUpPose(
  ax: number, az: number, bx: number, bz: number, keep?: 1 | -1,
  opts: { bodies?: ReadonlyArray<{ x: number; z: number }>; prefer?: FightLens; at?: FightLens } = {},
): { pose: FightPose; side: 1 | -1; lens: FightLens } {
  const mx = (ax + bx) / 2
  const mz = (az + bz) / 2
  let ux = bx - ax
  let uz = bz - az
  const d = Math.hypot(ux, uz)
  if (d < 1e-3) { ux = 1; uz = 0 } else { ux /= d; uz /= d }
  // the perpendicular, signed so +1 looks from the broadcast side (−z)
  const { x: nx, z: nz } = fightNormal(ux, uz)
  const broadcast: 1 | -1 = 1
  const order: Array<1 | -1> = keep ? [keep, (-keep) as 1 | -1] : [broadcast, -broadcast as 1 | -1]
  const S = FIGHT_SHOT
  // the lens `back` ft off the pair, `arc` deg round from the side-on line, `lift` ft up (null: in the boards)
  const lensAt = (side: 1 | -1, back: number, arc: number, lift: number): FightPose | null => {
    const a = (arc * Math.PI) / 180
    const dx = (nx * Math.cos(a) - nz * Math.sin(a)) * side
    const dz = (nx * Math.sin(a) + nz * Math.cos(a)) * side
    const px = mx + dx * back
    const pz = mz + dz * back
    if (!insideRink(px, pz, S.margin)) return null
    // closer in, a little wider (further out, a little tighter): the pair keeps its size on screen
    const fov = S.fov * Math.min(1.35, S.back / back)
    return { px, py: S.y + lift, pz, lx: mx, ly: S.ly, lz: mz, fov }
  }
  // (a side-on lens in the boards comes in closer, as before)
  const nearer: number[] = []
  for (let back = S.back - 1.5; back >= S.minBack; back -= 1.5) nearer.push(back)
  if (opts.at) {
    const L = opts.at
    for (const side of order) {
      for (const back of [S.back + L.back, ...nearer.filter((b) => b < S.back + L.back)]) {
        const pose = lensAt(side, back, L.arc, L.lift)
        if (pose) return { pose, side, lens: { arc: L.arc, back: back - S.back, lift: L.lift } }
      }
    }
  } else {
    const bodies = opts.bodies ?? []
    const two = [{ x: ax, z: az }, { x: bx, z: bz }]
    let best: { pose: FightPose; side: 1 | -1; lens: FightLens; c: number } | null = null
    /** Stand the lens there; true when it is clear of everyone. */
    const tryLens = (side: 1 | -1, back: number, arc: number, lift: number, need: number = FIGHT_CLEAR.ft, half = FIGHT_HALF_FT): boolean => {
      const pose = lensAt(side, back, arc, lift)
      if (!pose) return false
      // (nor does anybody stand between it and one of the two: from the least bad stand, a man off to the side before one in front)
      const shut = lensBlocked(pose.px, pose.pz, two, bodies, half)
      const c = lensClearance(pose.px, pose.py, pose.pz, bodies) - (shut ? 100 : 0)
      const cand = { pose, side, lens: { arc, back: back - S.back, lift }, c }
      if (c >= need) {
        best = cand
        return true
      }
      if (!best || c > best.c) best = cand
      return false
    }
    const P = opts.prefer
    if (P && keep && tryLens(keep, S.back + P.back, P.arc, P.lift, FIGHT_CLEAR.ft - FIGHT_CLEAR.hold, FIGHT_HALF_FT - 0.3)) return best!
    best = null
    // the smallest move from where it stands that clears them: a step round, back or up (it went all the way round its arc before it rose a foot)
    const from = P ?? { arc: 0, back: 0, lift: 0 }
    const stands = [...FIGHT_CLEAR.backs.map((b) => S.back + b), ...nearer]
      .flatMap((back) => FIGHT_CLEAR.lifts.flatMap((lift) => FIGHT_CLEAR.arcs.map((arc) => ({
        back, lift, arc,
        move: Math.abs(arc - from.arc) / 12 + Math.abs(lift - from.lift) / 2.5 + (back < S.back ? 9 + (S.back - back) : Math.abs(back - S.back - from.back) / 4),
      }))))
      .sort((a, b) => a.move - b.move)
    for (const side of order) {
      for (const L of stands) if (tryLens(side, L.back, L.arc, L.lift)) return best!
      // the side it is on has no clear lens: the least crowded one there (it never swings round mid-fight)
      if (keep && best) break
    }
    if (best) return best
  }
  const side = order[0]!
  const px = mx + nx * side * S.minBack
  const pz = mz + nz * side * S.minBack
  return { pose: { px: Math.max(-95, Math.min(95, px)), py: S.y, pz: Math.max(-40, Math.min(40, pz)), lx: mx, ly: S.ly, lz: mz, fov: S.fov * 1.35 }, side, lens: { arc: 0, back: S.minBack - S.back, lift: 0 } }
}
