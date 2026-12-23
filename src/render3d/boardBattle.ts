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
import { nearestBoards } from './rinkShape'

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
