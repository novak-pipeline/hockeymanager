/**
 * WHAT THE LEADERS DO WITH AN EMPTY NET, counted off the event stream (Max, 2026-12-27: "whenever there's an empty net, they're like
 * cycling the puck"). Third period, the trailing side's goalie on the bench: every time the leaders win the puck, how long until they
 * try the net, and how long they stand on an open look at it in their zone. Pure: a stream in, a list out.
 */
import type { FrameEvent, GameStream } from '@domain'
import { playAbsT } from '@domain/streamTime'

export const EMPTY_READ = {
  /** Nobody of theirs this near the line to the net is "a clear lane", from no wider than this off the middle (deg). */
  laneFt: 4, wideDeg: 60,
  /** It is theirs again once they have held it this long: a touch is not a change of hands. */
  lostS: 0.4,
}

export interface EmptySpell {
  playT: number
  /** Where they won it, ft up ice from centre. */
  from: number
  lead: number
  /** A man of theirs is in the box: a live penalty, and no more of them than of ours (the count alone is also level while their extra man comes on). */
  pp: boolean
  end: 'goal' | 'attempt' | 'lost' | 'stopped'
  /** Seconds from winning it to that end. */
  s: number
  /** Seconds with it on a stick past their blue line, and those of them with a clear lane to the net. */
  zoneS: number
  openS: number
  /** Where the attempt came from, ft up ice. */
  shotFrom: number | null
}

const clock = (e: { period: number; t: number }): number => (e.period - 1) * 1200 + e.t

export function emptyNet(stream: GameStream): EmptySpell[] {
  const out: EmptySpell[] = []
  let cur = null as EmptySpell | null
  let home = new Set<string>()
  const side = new Map<string, 'h' | 'a'>()
  const boxed = { h: -1, a: -1 }
  let theirsAt = -1
  let prev = -1
  let open = null as 'h' | 'a' | null
  let a = 1
  const goals = { h: 0, a: 0 }
  const close = (end: EmptySpell['end'], at: number, shotFrom: number | null = null): void => {
    if (cur) out.push({ ...cur, end, s: at - cur.playT, shotFrom })
    cur = null
    theirsAt = -1
  }
  const frame = (f: FrameEvent, at: number): void => {
    home = new Set(f.home.map((s) => s.player as string))
    for (const s of f.home) side.set(s.player as string, 'h')
    for (const s of f.away) side.set(s.player as string, 'a')
    const lead = goals.h - goals.a
    // (the leaders' side while the others' net is empty: a goalie on the bench stands at centre, off to the side)
    open = f.period === 3 && lead > 0 && Math.abs(f.awayGoalie.pos.x) < 0.5 ? 'h' : f.period === 3 && lead < 0 && Math.abs(f.homeGoalie.pos.x) < 0.5 ? 'a' : null
    const dt = prev >= 0 ? Math.min(at - prev, 0.5) : 0
    prev = at
    if (!open) return close('stopped', at)
    const mine = open === 'h' ? f.home : f.away, theirs = open === 'h' ? f.away : f.home
    a = -Math.sign((open === 'h' ? f.homeGoalie : f.awayGoalie).pos.x || 1)
    const id = f.puckCarrier as string | null
    if (id === null) return
    const c = mine.find((s) => (s.player as string) === id)
    if (!c) {
      if (theirsAt < 0) theirsAt = at
      if (cur && at - theirsAt >= EMPTY_READ.lostS) close('lost', theirsAt)
      return
    }
    theirsAt = -1
    const x = f.puck.x * 100 * a, y = f.puck.y * 42.5 * a
    if (!cur) cur = { playT: at, from: x, lead: Math.abs(lead), pp: clock(f) < boxed[open === 'h' ? 'a' : 'h'] && mine.length >= theirs.length, end: 'lost', s: 0, zoneS: 0, openS: 0, shotFrom: null }
    if (x < 25) return
    cur.zoneS += dt
    const L = Math.max(1, Math.hypot(89 - x, y))
    const deg = (Math.atan2(Math.abs(y), 89 - x) * 180) / Math.PI
    const shut = theirs.some((o) => {
      const ox = o.pos.x * 100 * a, oy = o.pos.y * 42.5 * a
      const u = ((ox - x) * (89 - x) - (oy - y) * y) / L
      return u > 1.5 && u < L - 3 && Math.abs((ox - x) * y + (oy - y) * (89 - x)) / L < EMPTY_READ.laneFt
    })
    if (x < 88 && deg < EMPTY_READ.wideDeg && !shut) cur.openS += dt
  }
  for (const e of stream) {
    const at = playAbsT(e)
    if (e.type === 'frame') frame(e, at)
    else if (e.type === 'penalty') {
      const w = side.get(e.player as string)
      if (w && e.minutes < 10) boxed[w] = Math.max(boxed[w], clock(e) + e.minutes * 60)
    } else if (e.type === 'whistle' || e.type === 'periodEnd') close('stopped', at)
    else if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') {
      if (open && home.has(e.shooter as string) === (open === 'h')) {
        const last = out[out.length - 1]
        const x = ('from' in e ? e.from.x : e.pos.x) * 100 * a
        // (a block is written when it hits the man in the way)
        if (cur) close('attempt', at, x)
        else if (last && last.end === 'lost' && at - last.playT - last.s < 1.5) { last.end = 'attempt'; last.shotFrom = x }
      }
    } else if (e.type === 'goal') {
      const by = home.has(e.scorer as string)
      const last = out[out.length - 1]
      if (e.strength === 'en' && last && last.end === 'attempt') last.end = 'goal'
      if (by) goals.h++
      else goals.a++
      close('stopped', at)
    }
  }
  return out
}
