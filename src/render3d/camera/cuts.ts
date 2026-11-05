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

export type CutKind = 'goal' | 'penalty' | 'faceoff' | 'fight'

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
 * The fight close-up (owner reel 2026-11: the camera sat behind Domi and hid
 * Zadorov): side-on to the pair, the lens on the perpendicular through the
 * midpoint of the line between the two men, so both are in profile and neither
 * stands in front of the other. Of the two sides it takes the broadcast side
 * (−z), or `keep` (the side it was already on: it never swings round mid-fight),
 * unless that side is in the boards; a pair too near the boards on both sides
 * is shot from closer in. Returns the pose and the side taken (+1 / −1).
 */
export function fightCloseUpPose(
  ax: number, az: number, bx: number, bz: number, keep?: 1 | -1,
): { pose: { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number }; side: 1 | -1 } {
  const mx = (ax + bx) / 2
  const mz = (az + bz) / 2
  let ux = bx - ax
  let uz = bz - az
  const d = Math.hypot(ux, uz)
  if (d < 1e-3) { ux = 1; uz = 0 } else { ux /= d; uz /= d }
  // the perpendicular, signed so +1 looks from the broadcast side (−z)
  let nx = uz
  let nz = -ux
  if (nz > 0 || (nz === 0 && nx > 0)) { nx = -nx; nz = -nz }
  const broadcast: 1 | -1 = 1
  const order: Array<1 | -1> = keep ? [keep, (-keep) as 1 | -1] : [broadcast, -broadcast as 1 | -1]
  const S = FIGHT_SHOT
  for (let back = S.back; back >= S.minBack; back -= 1.5) {
    for (const side of order) {
      const px = mx + nx * side * back
      const pz = mz + nz * side * back
      if (insideRink(px, pz, S.margin)) {
        // closer in, a little wider: the pair keeps its size on screen
        const fov = S.fov * Math.min(1.35, S.back / back)
        return { pose: { px, py: S.y, pz, lx: mx, ly: S.ly, lz: mz, fov }, side }
      }
    }
  }
  const side = order[0]!
  const px = mx + nx * side * S.minBack
  const pz = mz + nz * side * S.minBack
  return { pose: { px: Math.max(-95, Math.min(95, px)), py: S.y, pz: Math.max(-40, Math.min(40, pz)), lx: mx, ly: S.ly, lz: mz, fov: S.fov * 1.35 }, side }
}
