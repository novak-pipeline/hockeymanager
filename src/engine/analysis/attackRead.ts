/**
 * WHAT THE ATTACK DECIDES, counted off the event stream the way Max called it on 2026-12-25 (docs/handoff/MAX-REEL-1225.md, part A):
 * open in the box he drew and no shot; the half wall sending it back to the point; passes that find nobody; the puck held with a man on
 * him; the point man who walks the line; the pass up his own middle to a covered man; carried offsides. From the picture, not from the
 * engine's own rules (brain.ts). Pure: a stream in, counts for both teams out. Empty nets are left out.
 */
import type { FrameEvent, GameStream, PassEvent } from '@domain'
import { playAbsT } from '@domain/streamTime'

/** Ft up ice from centre (`x`, the net attacked at 89) and off the middle (`y`). */
export const READ = {
  /** His box: between the dots, from the low slot out to above the circles (their tops are at 54). */
  boxX0: 46, boxX1: 85, boxY: 22,
  /** Nobody of theirs this near him is "open"; and this far either side of the line to the net is "in the way". */
  openFt: 6, laneFt: 2.5,
  /** The half wall. */
  wallX0: 48, wallX1: 78, wallY: 27, pointX: 50,
  /** A pass that finds nobody: loose this long, or this far past where it was aimed. */
  looseS: 1.5, pastFt: 25,
  /** A man on him, and for how long. */
  onHimFt: 6, holdS: 3, standV: 8,
}

export type BoxEnd = 'shot' | 'good pass' | 'other pass' | 'carried out' | 'lost'
export type WallTo = 'point' | 'slot' | 'back door' | 'low' | 'up the wall' | 'far side'
export interface BoxLook { id: string; end: BoxEnd; playT: number; holdS: number; high: boolean; clear: boolean; pp: boolean; back?: boolean }

export interface AttackRead {
  box: BoxLook[]
  /** `lane`: how near (ft) the nearest of theirs is to the line of the pass; `room`: to where it is aimed. */
  wall: Array<{ to: WallTo; ok: boolean; pp: boolean; playT: number; by: string; lane: number; room: number }>
  passes: number
  completed: number
  picked: number
  /** Passes nobody got, and those of them that ran on past their man. */
  nobody: Array<{ playT: number; by: string; zone: 'dz' | 'nz' | 'oz'; past: boolean }>
  /** Holds of `holdS` or more with a man on him all the while; `stood`: hardly moving. */
  holds: Array<{ playT: number; by: string; s: number; stood: boolean }>
  /** A man holds it at their line for `holdS` or more, and what came of it. */
  point: Array<{ playT: number; by: string; end: 'pass' | 'shot' | 'deep' | 'carried in' | 'lost' }>
  /** Sent deep off a man at their line, however long he had it. */
  sentDeep: number
  /** Aimed up the middle of his own end: at a covered man, and those that were lost. */
  dzMiddle: number
  dzMiddleLost: number
  offsideCarried: number
  offsideOther: number
  /** He skates the puck back out over their line with a mate still in there; `man`: ft to the nearest of theirs; `off`: an offside inside 6 s. */
  out: Array<{ playT: number; by: string; man: number; off: boolean }>
}

interface Man { id: string; x: number; y: number }
interface Now { c: Man | null; me: Man[]; opp: Man[]; a: number; pp: boolean; empty: boolean; puck: { x: number; y: number } }

const inBox = (p: { x: number; y: number }): boolean => p.x > READ.boxX0 && p.x < READ.boxX1 && Math.abs(p.y) < READ.boxY
const nearest = (p: { x: number; y: number }, men: readonly Man[]): number => men.reduce((m, o) => Math.min(m, Math.hypot(o.x - p.x, o.y - p.y)), Infinity)
const net = (p: { x: number; y: number }): number => Math.hypot(89 - p.x, p.y)
function clearLane(p: { x: number; y: number }, opp: readonly Man[]): boolean {
  const L = Math.max(1, net(p))
  return !opp.some((o) => {
    const u = ((o.x - p.x) * (89 - p.x) - (o.y - p.y) * p.y) / L
    return u > 1.5 && u < L - 4 && Math.abs((o.x - p.x) * p.y + (o.y - p.y) * (89 - p.x)) / L < READ.laneFt
  })
}
/** The nearest of `men` to the line from `p` to `q` (its first and last steps apart), ft. */
function laneGap(p: { x: number; y: number }, q: { x: number; y: number }, men: readonly Man[]): number {
  const dx = q.x - p.x, dy = q.y - p.y, L2 = Math.max(1, dx * dx + dy * dy)
  return men.reduce((m, o) => {
    const u = ((o.x - p.x) * dx + (o.y - p.y) * dy) / L2
    return u < 0.12 || u > 0.92 ? m : Math.min(m, Math.hypot(o.x - p.x - dx * u, o.y - p.y - dy * u))
  }, 99)
}
/** Where a pass off the half wall was aimed. */
export function wallTo(from: { x: number; y: number }, to: { x: number; y: number }): WallTo {
  if (to.x < READ.pointX) return 'point'
  if (to.x > 70 && Math.abs(to.y) < 16 && to.y * from.y < 0) return 'back door'
  if (Math.abs(to.y) < READ.boxY && to.x < READ.boxX1) return 'slot'
  if (to.x >= 72) return 'low'
  return to.y * from.y > 0 ? 'up the wall' : 'far side'
}

export function attackRead(stream: GameStream): AttackRead {
  const r: AttackRead = { box: [], wall: [], passes: 0, completed: 0, picked: 0, nobody: [], holds: [], point: [], sentDeep: 0, dzMiddle: 0, dzMiddleLost: 0, offsideCarried: 0, offsideOther: 0, out: [] }
  let live = false
  let now = null as Now | null
  let look = null as (BoxLook & { t0: number }) | null
  let flight = null as { e: PassEvent; at: number; a: number; from: { x: number; y: number }; to: { x: number; y: number } } | null
  let hold = null as { id: string; t0: number; ft: number; last: Man } | null
  let point = null as { id: string; t0: number } | null
  let inside = null as string | null
  let gone = null as { by: string; at: number; long: boolean } | null
  const endLook = (end: BoxEnd, at: number): void => {
    if (!look) return
    const { t0, ...l } = look
    r.box.push({ ...l, end, holdS: at - t0 })
    look = null
  }
  const endHold = (at: number): void => {
    if (hold && at - hold.t0 >= READ.holdS) r.holds.push({ playT: hold.t0, by: hold.id, s: at - hold.t0, stood: hold.ft / (at - hold.t0) < READ.standV })
    hold = null
  }
  const endPoint = (end: AttackRead['point'][number]['end'], at: number): void => {
    if (point && at - point.t0 >= READ.holdS) r.point.push({ playT: point.t0, by: point.id, end })
    point = null
  }
  const endFlight = (at: number, puck: { x: number; y: number } | null): void => {
    const f = flight
    flight = null
    if (!f || f.e.completed || f.e.interceptedBy || !puck) return
    const past = Math.hypot(puck.x * f.a - f.from.x, puck.y * f.a - f.from.y) > Math.hypot(f.to.x - f.from.x, f.to.y - f.from.y) + READ.pastFt
    if (past || at - f.at >= READ.looseS) r.nobody.push({ playT: f.at, by: f.e.from as string, zone: f.from.x < -25 ? 'dz' : f.from.x > 25 ? 'oz' : 'nz', past })
  }
  const frame = (f: FrameEvent, at: number): void => {
    const id = f.puckCarrier as string | null
    const puck = { x: f.puck.x * 100, y: f.puck.y * 42.5 }
    if (id !== null) endFlight(at, puck)
    const home = id === null ? null : f.home.some((s) => s.player === id)
    if (home === null || !live) {
      inside = null
      // (off his stick with no pass and no shot: sent deep, or lost)
      if (gone && (!live || at - gone.at > 2.5)) { point = gone.long ? { id: gone.by, t0: gone.at - READ.holdS } : null; if (point) endPoint(live && now && puck.x * now.a > 75 ? 'deep' : 'lost', gone.at); gone = null }
      if (!live) { look = null; hold = null; point = null; now = null; return }
      if (look) endLook('lost', at)
      endHold(at)
      if (point) { gone = { by: point.id, at, long: at - point.t0 >= READ.holdS }; point = null }
      if (gone && now && puck.x * now.a > 75 && at - gone.at <= 2.5) { r.sentDeep++; if (gone.long) r.point.push({ playT: gone.at, by: gone.by, end: 'deep' }); gone = null }
      return
    }
    if (gone) { if (gone.long) r.point.push({ playT: gone.at, by: gone.by, end: 'lost' }); gone = null }
    const own = home ? f.homeGoalie : f.awayGoalie, theirs = home ? f.awayGoalie : f.homeGoalie
    const empty = Math.abs(theirs.pos.x) < 0.5
    const a = empty ? -Math.sign(own.pos.x || 1) : Math.sign(theirs.pos.x)
    const man = (s: FrameEvent['home'][number]): Man => ({ id: s.player as string, x: s.pos.x * 100 * a, y: s.pos.y * 42.5 * a })
    const me = (home ? f.home : f.away).map(man), opp = (home ? f.away : f.home).map(man), c = me.find((m) => m.id === id)!
    now = { c, me, opp, a, pp: me.length > opp.length, empty, puck }
    const px = puck.x * a
    if (inside === id && px < 24 && me.some((m) => m.id !== id && m.x > 26)) r.out.push({ playT: at, by: id!, man: nearest(c, opp), off: false })
    if (px > 26) inside = id
    else if (px < 24 || inside !== id) inside = null
    if (look && look.id !== id) endLook('lost', at)
    if (look && !inBox(c)) endLook('carried out', at)
    if (!look && !empty && inBox(c) && nearest(c, opp) > READ.openFt) look = { id: id!, end: 'lost', playT: at, t0: at, holdS: 0, high: net(c) > 35, clear: clearLane(c, opp), pp: now.pp }
    if (hold && (hold.id !== id || nearest(c, opp) > READ.onHimFt)) endHold(at)
    if (hold) { hold.ft += Math.hypot(c.x - hold.last.x, c.y - hold.last.y); hold.last = c }
    else if (nearest(c, opp) <= READ.onHimFt) hold = { id: id!, t0: at, ft: 0, last: c }
    const atLine = c.x > 25 && c.x < 46
    if (point && (point.id !== id || !atLine)) endPoint(point.id !== id ? 'lost' : 'carried in', at)
    if (!point && atLine) point = { id: id!, t0: at }
  }
  for (const e of stream) {
    const at = playAbsT(e)
    if (e.type === 'frame') frame(e, at)
    else if (e.type === 'faceoff') { live = true; flight = null }
    else if (e.type === 'whistle' || e.type === 'periodEnd') {
      if (e.type === 'whistle' && e.reason === 'offside') { if (e.detail === 'offsideCarried') r.offsideCarried++; else r.offsideOther++; const o = r.out[r.out.length - 1]; if (o && at - o.playT < 6) o.off = true }
      if (look) endLook('lost', at)
      endHold(at)
      if (live) flight = null
      live = false
    } else if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') {
      const by = ('tippedFrom' in e && e.tippedFrom ? e.tippedFrom.by : e.shooter) as string
      const last = r.box[r.box.length - 1]
      if (look && look.id === by) endLook('shot', at)
      // (a block is written when it hits the man in the way, and a shot he had begun may leave a stride outside the box: both were shots)
      else if (last && (last.end === 'lost' || last.end === 'carried out') && last.id === by && at - (last.playT + last.holdS) < (last.end === 'lost' ? 1.5 : 0.8)) last.end = 'shot'
      if (point && point.id === by) endPoint('shot', at)
      else if (gone && gone.by === by) { if (gone.long) r.point.push({ playT: gone.at, by, end: 'shot' }); gone = null }
      endHold(at)
      flight = null
    } else if (e.type === 'pass') {
      endFlight(at, null)
      r.passes++
      if (e.completed) r.completed++
      if (e.interceptedBy) r.picked++
      if (!now || !now.me.some((m) => m.id === (e.from as string))) continue
      const a = now.a, from = { x: e.a.x * 100 * a, y: e.a.y * 42.5 * a }, to = { x: e.b.x * 100 * a, y: e.b.y * 42.5 * a }
      flight = { e, at, a, from, to }
      const his = now.me.find((m) => m.id === (e.from as string))!
      if (look && look.id === (e.from as string)) {
        // a clearly better chance: nearer the net or across it, open, with a way to the net
        const better = inBox(to) && nearest(to, now.opp) > READ.openFt && clearLane(to, now.opp) && net(to) < net(his) - 3
        const door = to.x > 72 && to.x < 88 && Math.abs(to.y) < 14 && nearest(to, now.opp) > 4 && net(to) < net(his) - 8
        // (`back`: away from the net, the pass Max calls out)
        look.back = !better && !door && to.x < his.x - 3
        endLook(better || door ? 'good pass' : 'other pass', at)
      }
      if (from.x > READ.wallX0 && from.x < READ.wallX1 && Math.abs(from.y) > READ.wallY && !now.empty) r.wall.push({ to: wallTo(from, to), ok: e.completed, pp: now.pp, playT: at, by: e.from as string, lane: laneGap(from, to, now.opp), room: nearest(to, now.opp) })
      if (from.x < -25 && to.x < -20 && to.x > -86 && Math.abs(to.y) < 20 && nearest(to, now.opp) < 8) { r.dzMiddle++; if (!e.completed) r.dzMiddleLost++ }
      if (point && point.id === (e.from as string)) endPoint('pass', at)
      endHold(at)
    }
  }
  return r
}
