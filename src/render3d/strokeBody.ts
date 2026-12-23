/**
 * The body behind a shot or a pass (Max 2026-12-22: "better animations for shooting"): the shot clips move the arms and
 * the trunk only, over legs that never answered. Here the hips load over the back skate, drive through onto the front one
 * at the release and ride out over it, the back skate coming up off the ice behind a hard one. Hips, knees and trunk only:
 * the hands and the stick keep their own clip (preStick, before the stick is placed), and the sim's path is untouched.
 */

export type StrokeKind = 'wrist' | 'snap' | 'oneTimer' | 'backhand' | 'tip' | 'pass'
export type Stroke = { t: number; kind: StrokeKind }

/** How much of the full motion each stroke gets, how long it loads (s before the release) and how high the back skate kicks (ft). */
export const STROKE: Record<StrokeKind, { amp: number; loadS: number; kickFt: number; side: 1 | -1 }> = {
  wrist: { amp: 1, loadS: 0.42, kickFt: 0.42, side: 1 },
  snap: { amp: 0.8, loadS: 0.26, kickFt: 0.3, side: 1 },
  oneTimer: { amp: 1.1, loadS: 0.38, kickFt: 0.36, side: 1 },
  backhand: { amp: 0.85, loadS: 0.36, kickFt: 0.24, side: -1 },
  tip: { amp: 0.3, loadS: 0.2, kickFt: 0, side: 1 },
  pass: { amp: 0.42, loadS: 0.28, kickFt: 0, side: 1 },
}
/** The body is back in its stride this long after the release (s). */
export const STROKE_OUT_S = 0.62

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }

export type StrokeBody = {
  w: number
  /** Hips over the skates (ft): ahead, and to his forehand side. */
  ahead: number; side: number
  drop: number; open: number; lean: number
  /** Trunk turn (rad, + to the forehand). */
  turn: number
  /** The back skate off the ice (ft). */
  kick: number
}

/** The body `u` seconds from the release (negative before it), or null outside the stroke. */
export function strokeBody(kind: StrokeKind, u: number): StrokeBody | null {
  const S = STROKE[kind]
  if (u <= -S.loadS || u >= STROKE_OUT_S) return null
  // over the back skate by mid-load, through the release, all of it on the front skate just after
  const w = s01((u + S.loadS) / (S.loadS * 0.6)) * s01((STROKE_OUT_S - u) / 0.36)
  const through = s01((u + S.loadS * 0.42) / (S.loadS * 0.42 + 0.14))
  const mix = (load: number, after: number): number => (load + (after - load) * through) * S.amp
  return {
    w,
    ahead: mix(-0.2, 0.36),
    side: mix(0.24, -0.2) * S.side,
    drop: mix(0.34, 0.14),
    open: mix(0.16, 0.08),
    lean: mix(0.05, 0.13),
    turn: mix(0.16, -0.16) * S.side,
    kick: S.kickFt * s01((u - 0.02) / 0.16) * s01((0.5 - u) / 0.28),
  }
}

/** Getting going from a standstill: low and leaned into the first strides, coming up as he reaches speed (ft, rad). */
export const START_BODY = { drop: 0.34, open: 0.06, lean: 0.24, ahead: 0.2, fullFts: 16, noneFts: 26, halflifeS: 0.1 } as const
/** How much of START_BODY: the start clip's weight, less the nearer he is to his skating speed. */
export const startWeight = (clip: number, speedFts: number): number => clip * (1 - s01((speedFts - START_BODY.fullFts) / (START_BODY.noneFts - START_BODY.fullFts)))

/** The stroke a man is in at `now`, the nearest release winning. */
export function strokeAt(list: readonly Stroke[] | undefined, now: number): { kind: StrokeKind; u: number } | null {
  let best: { kind: StrokeKind; u: number } | null = null
  for (const s of list ?? []) {
    const u = now - s.t
    if (u <= -STROKE[s.kind].loadS || u >= STROKE_OUT_S) continue
    if (!best || Math.abs(u) < Math.abs(best.u)) best = { kind: s.kind, u }
  }
  return best
}
