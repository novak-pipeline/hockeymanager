/**
 * Board battles drawn as a tie-up (owner, 2026-12-22: "even if its just a board battle tie up between two players").
 *
 * The agent engine names every contested puck on the wall (`battle`, kind 'boards': who was in it and how long, about
 * 64 a game), and for most of each one two opponents stand within 3 ft of each other against the boards. This picks those
 * two out: the man nearer the wall is pinned on it ('f'), the other leans on him ('d'). They are drawn with the
 * net-front tie-up's braced bodies, hand in the back and tied-up sticks (netFront.ts). Nothing here moves a man the sim
 * placed or decides who comes out with the puck. Pure: unit-tested.
 */
import type { GameStream } from '@domain'
import { playAbsT } from '@domain'
import type { NetTie } from './netFront'
import { hash01 } from './animCatalog'
import { boardsRoom, nearestBoards } from './rinkShape'

export const WALL_TIE = {
  /** The pair is locked up this close to each other, with the nearer man this close to the boards and the other this close (ft). */
  gapFt: 3.6,
  wallFt: 3.2,
  otherFt: 6,
  /** ... and lets go past these. */
  gapOffFt: 4.4,
  wallOffFt: 4.2,
  /** Neither man may be skating away faster than this (ft/s). */
  speedFt: 11,
  /** Shorter than this is a bump in passing, not a battle (s). A lapse this short does not break one up. */
  minS: 0.6,
  lapseS: 0.25,
  stepS: 0.1,
} as const

/** The men on the ice at a moment, world ft. */
export interface WallMan { id: string; home: boolean; x: number; z: number }

/** A tie-up on the boards: the same shape as the net-front one, with the wall in it. */
export interface WallTie extends NetTie { wall: true }

/** The two opponents locked up on the wall among `men`, the pinned one second; `held` = the pair already at it, who let go later. */
export function wallPair(men: readonly WallMan[], held: { d: string; f: string } | null = null): { d: WallMan; f: WallMan; gap: number } | null {
  let best: { d: WallMan; f: WallMan; gap: number } | null = null
  for (const h of men) {
    if (!h.home) continue
    for (const a of men) {
      if (a.home) continue
      const same = held !== null && ((held.d === h.id && held.f === a.id) || (held.d === a.id && held.f === h.id))
      const gap = Math.hypot(h.x - a.x, h.z - a.z)
      if (gap > (same ? WALL_TIE.gapOffFt : WALL_TIE.gapFt)) continue
      const wh = nearestBoards(h.x, h.z).dist
      const wa = nearestBoards(a.x, a.z).dist
      if (Math.min(wh, wa) > (same ? WALL_TIE.wallOffFt : WALL_TIE.wallFt) || Math.max(wh, wa) > WALL_TIE.otherFt) continue
      // (who has the wall does not swap in mid-battle)
      const hPinned = same ? held!.f === h.id : wh < wa
      if (same) return { d: hPinned ? a : h, f: hPinned ? h : a, gap }
      if (!best || gap < best.gap) best = { d: hPinned ? a : h, f: hPinned ? h : a, gap }
    }
  }
  return best
}

/** Every drawn board tie-up in a stream, in time order. `menAt` = the men on the ice at a playback second. */
export function extractWallTies(stream: GameStream, menAt: (t: number) => readonly WallMan[]): WallTie[] {
  const out: WallTie[] = []
  const close = (d: string, f: string, t0: number, t1: number): void => {
    if (t1 - t0 >= WALL_TIE.minS) out.push({ d, f, t0, t1, wall: true })
  }
  for (const ev of stream) {
    if (ev.type !== 'battle' || ev.kind !== 'boards') continue
    // (the engine tells of it when it is over)
    const end = playAbsT(ev)
    const from = end - (ev.durationS ?? 0)
    const inIt = new Set(ev.players as readonly string[])
    let on: { d: string; f: string; t0: number; last: number } | null = null
    let was = new Map<string, WallMan>()
    for (let t = from; t <= end + 1e-6; t += WALL_TIE.stepS) {
      const men = menAt(t).filter((m) => inIt.has(m.id))
      const slow = (m: WallMan): boolean => {
        const p = was.get(m.id)
        return !p || Math.hypot(m.x - p.x, m.z - p.z) / WALL_TIE.stepS < WALL_TIE.speedFt
      }
      const p = wallPair(men, on)
      const good = p !== null && slow(p.d) && slow(p.f)
      if (on && good && p!.d.id === on.d && p!.f.id === on.f) on.last = t
      else if (on && t - on.last > WALL_TIE.lapseS) {
        close(on.d, on.f, on.t0, on.last)
        on = null
      }
      if (!on && good) on = { d: p!.d.id, f: p!.f.id, t0: t, last: t }
      was = new Map(men.map((m) => [m.id, m]))
    }
    if (on) close(on.d, on.f, on.t0, on.last)
  }
  return out.sort((a, b) => a.t0 - b.t0)
}

/** How a board tie-up is drawn (ft, rad, Hz). */
export const WALL_POSE = {
  /** The pinned man stands this far round from square to the boards: hip and shoulder on them, his stick down along them
      (square on, 0.55, his hands and most of a stick were through the wall: he is 1.3 ft off it). */
  offWall: { lean: 1.05, hip: 1.45, dig: 1.0 },
  /** Side by side, how much of the way from along the wall to square at him the outer man is turned. */
  hipIn: 0.4,
  /** The jab of a skate (ft up). */
  kickFt: 0.42,
  /** Two upper bodies up against each other: at most this much (ft) between them, this share at the hips, the rest straightening up about a point this far below the chest. */
  giveMaxFt: 2.4,
  giveHips: 0.35,
  giveArmFt: 1.1,
  /** He turns round to the other side only when the puck is this far past him (ft). */
  sideFt: 1.5,
  /** Hips down, skates out, trunk pitched: the man leaning on him, the man on the wall, by the kind of battle. */
  d: { lean: { drop: 0.15, widen: 0.3, lean: 0.4 }, hip: { drop: 0.5, widen: 0.4, lean: 0.12 }, dig: { drop: 0.5, widen: 0.4, lean: 0.3 } },
  f: { lean: { drop: 0.62, widen: 0.45, lean: 0.25 }, hip: { drop: 0.5, widen: 0.42, lean: 0.12 }, dig: { drop: 0.25, widen: 0.3, lean: 0.12 } },
  /** Pinned, he turns his back on a man who is this far (ft) to one side of him along the wall. */
  backFt: 0.7,
  /** Apart, they close at most this much (ft) until they touch. */
  closeMaxFt: 0.9,
  /** The chests work this close; the man behind brings his weight over his skates to get there, at most this far. */
  chestFt: 1.75,
  overFt: 0.6,
  /** Shoves: about this often, this far, and how much of each one the pinned man gives. */
  shoveHz: 0.85,
  shoveFt: 0.22,
  give: 0.55,
  /** His chest and head stay this far off the boards: they are solid. */
  chestOffFt: 0.72,
  headOffFt: 0.5,
  /** Blades work along the wall, this far off it and no nearer his own skates than this. */
  bladeOffFt: 0.35,
  bladeMinFt: 3,
} as const

/**
 * What kind of battle it is, the same on every replay. `lean`: he has the other pinned and leans on his back. `hip`: the two side by
 * side along the wall, hip and shoulder into each other. `dig`: the man on the wall kicks at the puck with a skate while the
 * other reaches round him.
 */
export type WallStyle = 'lean' | 'hip' | 'dig'
export const WALL_STYLES: readonly WallStyle[] = ['lean', 'hip', 'dig']
export function wallStyle(tie: { d: string; f: string; t0: number }): WallStyle {
  return WALL_STYLES[Math.floor(hash01(`${tie.d}-${tie.f}@${tie.t0.toFixed(1)}#wall`) * WALL_STYLES.length)]!
}

type P3 = { x: number; y: number; z: number }
/** A man's upper body as balls (ft), hips first. */
export type Bulk = ReadonlyArray<{ at: P3; r: number }>
/**
 * How far (ft) two men have to come apart (less than 0: may close), along the ice from his hips to mine, for their upper bodies to be up against each other and
 * not through each other. Along the hips' line and not the nearest way out: two men leaning at each other cross at the neck, and the
 * nearest way out of that is on through.
 */
export function bulkApart(me: Bulk, him: Bulk): { ux: number; uz: number; need: number } {
  const hx = me[0]!.at.x - him[0]!.at.x
  const hz = me[0]!.at.z - him[0]!.at.z
  const l = Math.hypot(hx, hz)
  const ux = l > 1e-3 ? hx / l : 1
  const uz = l > 1e-3 ? hz / l : 0
  let need = -Infinity
  for (const a of me) for (const b of him) {
    const dx = a.at.x - b.at.x, dy = a.at.y - b.at.y, dz = a.at.z - b.at.z
    const along = dx * ux + dz * uz
    const off = (a.r + b.r) ** 2 - (dx * dx + dy * dy + dz * dz - along * along)
    if (off > 0) need = Math.max(need, Math.sqrt(off) - along)
  }
  return { ux, uz, need }
}

/** The pinned man's skate at the puck (0..1): quick jabs, two or three and a rest. */
export function wallKick(t: number): number {
  const beat = t * 1.7
  return Math.floor(beat) % 4 === 3 ? 0 : Math.max(0, Math.sin(2 * Math.PI * beat)) ** 2
}

/** The shove going on at `t` (0..1): uneven bursts, a man resting between them, the same on every replay. */
export function wallShove(t: number): number {
  const w = 2 * Math.PI * WALL_POSE.shoveHz * t
  return Math.max(0, Math.sin(w + 0.9 * Math.sin(0.37 * w))) ** 1.5 * (0.7 + 0.3 * Math.sin(0.61 * w + 1))
}

/** The side of `me` along the boards the puck is on (1 or -1). Once picked it holds until the puck is well past him. */
export function wallSide(me: { x: number; z: number }, puck: { x: number; z: number }, was = 0, back?: { x: number; z: number } | null): number {
  const b = nearestBoards(me.x, me.z)
  if (back) {
    // (pinned from behind: away from the man on him, wherever the puck is)
    const at = (back.x - me.x) * -b.nz + (back.z - me.z) * b.nx
    if (Math.abs(at) > WALL_POSE.backFt) return at > 0 ? -1 : 1
    if (was !== 0) return was
  }
  const along = (puck.x - me.x) * -b.nz + (puck.z - me.z) * b.nx
  if (was !== 0 && along * was > -WALL_POSE.sideFt) return was
  return along >= 0 ? 1 : -1
}

/** Which way a man on the wall faces: the pinned one along the boards to the puck's `side`, the other at him. */
export function wallFacing(role: 'd' | 'f', me: { x: number; z: number }, him: { x: number; z: number }, side: number, style: WallStyle = 'lean'): number {
  if (role === 'd') {
    const at = Math.atan2(him.x - me.x, him.z - me.z)
    if (style !== 'hip') return at
    // (shoulder to shoulder: along the wall the way the puck is, a little in at him)
    const w = nearestBoards(me.x, me.z)
    const along = Math.atan2(-w.nz * side, w.nx * side)
    return along + Math.atan2(Math.sin(at - along), Math.cos(at - along)) * WALL_POSE.hipIn
  }
  const b = nearestBoards(me.x, me.z)
  const s = Math.sin(WALL_POSE.offWall[style]) * side
  const c = Math.cos(WALL_POSE.offWall[style])
  return Math.atan2(b.nx * c - b.nz * s, b.nz * c + b.nx * s)
}

/** A blade's spot in a battle: on the way to `to`, inside the boards, far enough from his skates for a stick to reach down to it. */
export function wallBlade(me: { x: number; z: number }, to: { x: number; z: number }, side = 0): { x: number; z: number } {
  const b = nearestBoards(me.x, me.z)
  const tx = -b.nz
  const tz = b.nx
  const along = (to.x - me.x) * tx + (to.z - me.z) * tz
  const out = Math.min(b.dist - WALL_POSE.bladeOffFt, (to.x - me.x) * b.nx + (to.z - me.z) * b.nz)
  const need = Math.sqrt(Math.max(0, WALL_POSE.bladeMinFt ** 2 - out * out))
  // (a man facing one way along the wall works his stick there, not behind his back)
  const a = side && along * side < 0 ? side * need : (along >= 0 ? 1 : -1) * Math.max(Math.abs(along), need)
  const x = me.x + tx * a + b.nx * out
  const z = me.z + tz * a + b.nz * out
  // (round a corner the wall comes in to meet him)
  const c = nearestBoards(x, z)
  const room = boardsRoom(x, z)
  return room >= WALL_POSE.bladeOffFt ? { x, z } : { x: x - c.nx * (WALL_POSE.bladeOffFt - room), z: z - c.nz * (WALL_POSE.bladeOffFt - room) }
}
