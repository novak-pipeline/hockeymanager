/**
 * THINGS A HOCKEY FAN WOULD LAUGH AT, read off the event stream (3D-NEXT-LEVEL job 7). Drawn from the picture, not from the engine's
 * own rules, so a rule cannot mark its own homework:
 *   - blind passes: the puck goes to a man more than `blindDeg` off the passer's chest. A true drop pass is apart: he is skating up ice
 *     and leaves it for a man who is coming on behind him;
 *   - skating to nowhere: a man without the puck who skates hard for `loopS` seconds and ends up about where he began, with the puck
 *     no nearer and the same side in possession throughout;
 *   - the open point man: set up in their zone, a man at the point with nobody near and a clear lane to him for `openS` seconds while
 *     the carrier is under pressure. Did he get it, or did the carrier lose it instead?
 * Pure: a stream in, lists out.
 */
import type { FrameEvent, GameStream, PassKind } from '@domain'
import { playAbsT } from '@domain/streamTime'

export const ODD = { blindDeg: 115, dropV: 6, dropFt: 20, loopS: 4, loopPath: 60, loopNet: 12, loopSide: 18, pointFrom: 27, pointTo: 48, pointOpen: 15, laneFt: 4, openS: 0.24, pressFt: 6 }

export interface BlindPass { kind: PassKind | 'none'; deg: number; ft: number; t: number; period: number; trueDrop: boolean; /** ft/s up ice at the release. */ up: number; adv: number }
export interface Loop { id: string; t: number; period: number; path: number; net: number; attacking: boolean; adv: number; puckFt: number }
export interface OpenPoint { id: string; by: string; t: number; period: number; s: number; end: 'passed to him' | 'passed elsewhere' | 'shot' | 'lost' | 'kept' }
export interface OddPlay { blind: BlindPass[]; loops: Loop[]; points: OpenPoint[] }

interface Man { id: string; x: number; y: number; h: number | null }
interface Fr { t: number; at: number; period: number; carrier: string | null; owner: 'home' | 'away' | null; px: number; py: number; home: Man[]; away: Man[]; live: boolean }

const man = (s: FrameEvent['home'][number]): Man => ({ id: s.player as string, x: s.pos.x * 100, y: s.pos.y * 42.5, h: s.facing ?? null })
const angle = (h: number, x: number, y: number): number => (Math.abs(Math.atan2(Math.sin(h - Math.atan2(y, x)), Math.cos(h - Math.atan2(y, x)))) * 180) / Math.PI
const near = (x: number, y: number, ms: readonly Man[]): number => ms.reduce((m, o) => Math.min(m, Math.hypot(o.x - x, o.y - y)), Infinity)
function laneClear(ax: number, ay: number, bx: number, by: number, ms: readonly Man[]): boolean {
  const L = Math.max(1, Math.hypot(bx - ax, by - ay))
  return !ms.some((o) => {
    const u = ((o.x - ax) * (bx - ax) + (o.y - ay) * (by - ay)) / L
    return u > 2 && u < L - 2 && Math.abs((o.x - ax) * (by - ay) - (o.y - ay) * (bx - ax)) / L < ODD.laneFt
  })
}

export function oddPlay(stream: GameStream, L: typeof ODD = ODD): OddPlay {
  const out: OddPlay = { blind: [], loops: [], points: [] }
  const win: Fr[] = []
  let live = false
  let owner: 'home' | 'away' | null = null
  /** The way each side attacks, from the goalies. */
  let homeA = 1
  const quiet = new Map<string, number>()
  let pt = null as { id: string; c: string; from: number; t: number; period: number; last: number } | null
  const endPoint = (end: OpenPoint['end']): void => {
    if (pt && pt.last - pt.from >= L.openS) out.points.push({ id: pt.id, by: pt.c, t: pt.t, period: pt.period, s: pt.last - pt.from, end })
    pt = null
  }
  /** A pass waits for the next frame: his facing as it left is between the two (he may be turning to it all the way). */
  let left = null as { b: BlindPass; from: string; at: number; was: number; h: number; bx: number; by: number } | null
  for (const e of stream) {
    const at = playAbsT(e)
    if (left && e.type === 'frame') {
      const m = [...e.home, ...e.away].find((s) => (s.player as string) === left!.from)
      const u = at - left.was > 0.01 ? Math.min(1, Math.max(0, (left.at - left.was) / (at - left.was))) : 0
      const h = m?.facing === undefined ? left.h : left.h + Math.atan2(Math.sin(m.facing - left.h), Math.cos(m.facing - left.h)) * u
      left.b.deg = angle(h, left.bx, left.by)
      if (left.b.deg > L.blindDeg) out.blind.push(left.b)
      left = null
    }
    if (e.type === 'faceoff') { live = true; owner = null; win.length = 0; pt = null; continue }
    if (e.type === 'whistle' || e.type === 'periodEnd') { live = false; win.length = 0; pt = null; continue }
    if (e.type === 'pass') {
      const f = win[win.length - 1]
      const c = f && [...f.home, ...f.away].find((m) => m.id === (e.from as string))
      if (pt && pt.c === (e.from as string)) endPoint((e.to as string) === pt.id ? 'passed to him' : 'passed elsewhere')
      if (!f || !c || c.h === null) continue
      const isHome = f.home.some((m) => m.id === c.id)
      const a = isHome ? homeA : -homeA
      const bx = e.b.x * 100
      const by = e.b.y * 42.5
      const deg = angle(c.h, bx - c.x, by - c.y)
      const was = win[win.length - 2]
      const wc = was && [...was.home, ...was.away].find((m) => m.id === c.id)
      const dt = was ? Math.max(0.05, f.at - was.at) : 1
      const up = wc ? ((c.x - wc.x) * a) / dt : 0
      const to = [...f.home, ...f.away].find((m) => m.id === (e.to as string))
      const wt = was && to && [...was.home, ...was.away].find((m) => m.id === to.id)
      const ft = Math.hypot(bx - c.x, by - c.y)
      // (coming on: his mate skates the same way he does)
      const coming = !!to && !!wt && !!wc && ((to.x - wt.x) * (c.x - wc.x) + (to.y - wt.y) * (c.y - wc.y)) > 0
      left = { from: c.id, at, was: f.at, h: c.h, bx: bx - c.x, by: by - c.y, b: { kind: e.kind ?? 'none', deg, ft, t: e.t, period: e.period, trueDrop: up > L.dropV && ft < L.dropFt && (bx - c.x) * a < 0 && coming, up, adv: c.x * a } }
      continue
    }
    if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') { if (pt && pt.c === (e.shooter as string)) endPoint('shot'); continue }
    if (e.type !== 'frame' || !live) continue
    if (Math.abs(e.homeGoalie.pos.x) > 0.5) homeA = -Math.sign(e.homeGoalie.pos.x)
    else if (Math.abs(e.awayGoalie.pos.x) > 0.5) homeA = Math.sign(e.awayGoalie.pos.x)
    const c = e.puckCarrier as string | null
    const f: Fr = { t: e.t, at, period: e.period, carrier: c, owner, px: e.puck.x * 100, py: e.puck.y * 42.5, home: e.home.map(man), away: e.away.map(man), live }
    if (c !== null) owner = f.home.some((m) => m.id === c) ? 'home' : 'away'
    f.owner = owner
    win.push(f)
    while (win.length && at - win[0]!.at > L.loopS + 0.01) win.shift()
    const first = win[0]!
    // skating to nowhere
    if (owner && at - first.at > L.loopS - 0.3 && win.every((q) => q.owner === owner)) {
      for (const m of [...f.home, ...f.away]) {
        if ((quiet.get(m.id) ?? -9) > at - L.loopS) continue
        const mine = f.home.some((q) => q.id === m.id) ? 'home' : 'away'
        const track = win.map((q) => (mine === 'home' ? q.home : q.away).find((k) => k.id === m.id))
        if (track.some((q) => !q) || win.some((q) => q.carrier === m.id)) continue
        let path = 0
        for (let i = 1; i < track.length; i++) path += Math.hypot(track[i]!.x - track[i - 1]!.x, track[i]!.y - track[i - 1]!.y)
        const net = Math.hypot(m.x - track[0]!.x, m.y - track[0]!.y)
        // (the puck came and went and he went with it: that is hockey)
        const swing = Math.max(...win.map((q) => Math.hypot(q.px - f.px, q.py - f.py)))
        if (path < L.loopPath || net > L.loopNet || swing > L.loopSide) continue
        quiet.set(m.id, at)
        out.loops.push({ id: m.id, t: e.t, period: e.period, path, net, attacking: mine === owner, adv: m.x * (mine === 'home' ? homeA : -homeA), puckFt: Math.hypot(m.x - f.px, m.y - f.py) })
      }
    }
    // the open point man
    const cm = c === null ? undefined : (owner === 'home' ? f.home : f.away).find((m) => m.id === c)
    if (!cm) { if (pt) endPoint('lost'); continue }
    const a = owner === 'home' ? homeA : -homeA
    const mates = owner === 'home' ? f.home : f.away
    const opps = owner === 'home' ? f.away : f.home
    if (pt && pt.c !== cm.id) endPoint(opps.some((m) => m.id === pt!.c) ? 'lost' : 'kept')
    const isOpen = (m: Man): boolean => m.id !== cm.id && m.x * a > L.pointFrom && m.x * a < L.pointTo && near(m.x, m.y, opps) > L.pointOpen && laneClear(cm.x, cm.y, m.x, m.y, opps)
    const under = cm.x * a > L.pointTo + 5 && near(cm.x, cm.y, opps) < L.pressFt
    if (pt) {
      const p = mates.find((m) => m.id === pt!.id)
      if (p && under && isOpen(p)) pt.last = at
      else if (at - pt.last > 0.6) endPoint('kept')
    } else if (under) {
      const p = mates.find(isOpen)
      if (p) pt = { id: p.id, c: cm.id, from: at, t: e.t, period: e.period, last: at }
    }
  }
  return out
}
