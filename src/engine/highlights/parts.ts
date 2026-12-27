/**
 * A CLIP IN PARTS: a hat trick is shown as all of the man's goals, one after the other, and the hats after the third.
 *
 * Each goal keeps its own short tape (its own clock from 0), so nothing of one goal (a stopped clock, a celebration, the
 * score) runs into the next, and every camera and the scrubber work on each as on any clip. The hats are the third goal's
 * tape played on: no tape of their own. Used by the highlights desk (real tape and re-created goals) and by My Replays.
 * Pure.
 */
import { playAbsT, streamPeriodBases, type FrameEvent, type GameEvent, type GameStream, type SkaterSnapshot } from '@domain'

export interface ClipPart {
  kind: 'goal' | 'hats'
  /** Which goal of his night. */
  n: number
  /** Absent: the tape of the part before it, played on. */
  stream?: GameStream
  /** Seconds of the tape: the part shown, and the goal. */
  from: number
  to: number
  at: number
  /** The game sheet: period, seconds into it, and how long that period is. */
  period: number
  t: number
  periodS: number
  /** The score as the tape starts (this goal not in it), and the side that scores. */
  before: { home: number; away: number }
  homeSide: boolean
}

/** Seconds of a goal before and after it, and until when (after the third) the hats are watched. */
export const PART = { before: 7, after: 2.6, hatsUntil: 9.6, pad: { before: 2, after: 1 } } as const

const round = (x: number): number => Math.round(x * 1000) / 1000

export interface Cut { stream: GameStream; from: number; to: number; at: number }

/**
 * One goal's tape: the seconds round it on a clock from 0. `n` is written on the goal (a cut has lost his others); `sheet`
 * puts a re-created goal at its own place in its period, so that every clock in the picture is the game sheet's.
 */
export function cutGoal(stream: GameStream, at: number, n: number, opts: { hats?: boolean; sheet?: { period: number; t: number } } = {}): Cut {
  const bases = streamPeriodBases(stream)
  const from = Math.max(0, at - PART.before)
  const to = at + (opts.hats ? PART.hatsUntil : PART.after)
  const [a, b] = [Math.max(0, from - PART.pad.before), to + PART.pad.after]
  const tape: GameEvent[] = []
  let first: number | null = null
  let goal: GameEvent | null = null
  for (const e of stream) {
    const t = playAbsT(e, bases)
    if (t < a || t > b) continue
    if (e.type === 'frame' && first === null) first = t
    if (e.type === 'goal' && Math.abs(t - at) < 0.02) goal = e
    tape.push(e)
  }
  const shift = first ?? a
  const move = opts.sheet && goal ? opts.sheet.t - goal.t : 0
  const out = tape.map((e) => {
    const c = { ...e, playT: Math.max(0, round(playAbsT(e, bases) - shift)) } as GameEvent & { playT: number }
    if (e === goal && c.type === 'goal') c.tonight = n
    if (c.type === 'faceoff' && c.setPlayT !== undefined) c.setPlayT = Math.max(0, round(c.setPlayT - shift))
    if (opts.sheet) { c.t = Math.max(0, round(c.t + move)); c.period = opts.sheet.period }
    return c
  }).sort((p, q) => p.playT - q.playT)
  const cut = { stream: out as GameStream, from: round(Math.max(0, from - shift)), to: round(to - shift), at: round(at - shift) }
  return { ...cut, stream: playOn(cut.stream, cut.at, cut.to + PART.pad.after) }
}

/**
 * A goal that ended the game (overtime) ends its tape too: the seconds after it are added here. The scorer lets his skates
 * run, his own go to him, the beaten turn away and coast; nobody comes nearer another than a man's width.
 */
export function playOn(stream: GameStream, goalAt: number, until: number): GameStream {
  const frames = stream.filter((e): e is FrameEvent => e.type === 'frame')
  const last = frames[frames.length - 1]
  const goal = stream.find((e) => e.type === 'goal' && Math.abs((e.playT ?? 0) - goalAt) < 0.02)
  if (!last || !goal || goal.type !== 'goal') return stream
  const start = last.playT ?? 0
  // (a goal in the last seconds of a period has the next one's line-up after it, or a break: only a tape that stops is played on)
  if (start >= until - 0.5) return stream
  const was = frames[frames.length - 2]
  const wasBy = new Map((was ? [...was.home, ...was.away] : []).map((s) => [s.player as string, s.pos]))
  const gap = Math.max(0.05, start - (was?.playT ?? start - 0.25))
  interface Man { s: SkaterSnapshot; x: number; z: number; vx: number; vz: number; own: boolean; hero: boolean; slot: number }
  const homeWon = last.home.some((s) => s.player === goal.scorer)
  const men: Man[] = []
  for (const side of ['home', 'away'] as const) {
    let k = 0
    for (const s of last[side]) {
      const q = wasBy.get(s.player as string) ?? s.pos
      const [x, z] = [s.pos.x * 100, s.pos.y * 42.5]
      let [vx, vz] = [(x - q.x * 100) / gap, (z - q.y * 42.5) / gap]
      const v = Math.hypot(vx, vz)
      if (v > 26) { vx *= 26 / v; vz *= 26 / v }
      const hero = s.player === goal.scorer
      men.push({ s, x, z, vx, vz, own: (side === 'home') === homeWon, hero, slot: hero ? 0 : k++ })
    }
  }
  const hero = men.find((m) => m.hero)
  const out: GameStream = [...stream]
  const STEP = 0.05
  let since = 0
  for (let i = 1; start + i * STEP <= until + 1e-6; i++) {
    for (const m of men) {
      let [wx, wz] = [m.vx * 0.965, m.vz * 0.965]
      if (m.own && !m.hero && hero) {
        const ang = (m.slot / 4) * Math.PI * 1.5 + 0.6
        const [dx, dz] = [hero.x + Math.cos(ang) * 4 - m.x, hero.z + Math.sin(ang) * 4 - m.z]
        const d = Math.hypot(dx, dz), v = Math.min(20, d * 1.6)
        ;[wx, wz] = d > 0.3 ? [(dx / d) * v, (dz / d) * v] : [0, 0]
      }
      const [ax, az] = [wx - m.vx, wz - m.vz], a = Math.hypot(ax, az), most = 14 * STEP
      if (a > most) { wx = m.vx + (ax / a) * most; wz = m.vz + (az / a) * most }
      m.vx = wx; m.vz = wz
      m.x += wx * STEP; m.z += wz * STEP
    }
    for (const p of men) for (const q of men) {
      if (p === q) continue
      const [dx, dz] = [p.x - q.x, p.z - q.z], d = Math.hypot(dx, dz)
      if (d >= 3 || d < 1e-6) continue
      const push = (3 - d) / 2
      p.x += (dx / d) * push; p.z += (dz / d) * push; q.x -= (dx / d) * push; q.z -= (dz / d) * push
    }
    for (const m of men) inside(m)
    since += STEP
    if (since < 0.249) continue
    since = 0
    const snap = (m: Man): SkaterSnapshot => ({ player: m.s.player, pos: { x: round5(m.x / 100), y: round5(m.z / 42.5) }, ...(Math.hypot(m.vx, m.vz) > 1.5 ? { facing: round(Math.atan2(m.vz, m.vx)) } : m.s.facing !== undefined ? { facing: m.s.facing } : {}) })
    const n = last.home.length
    out.push({ type: 'frame', t: last.t, period: last.period, playT: round(start + i * STEP), home: men.slice(0, n).map(snap), away: men.slice(n).map(snap), homeGoalie: last.homeGoalie, awayGoalie: last.awayGoalie, puck: last.puck, puckCarrier: null })
  }
  return out
}
const round5 = (x: number): number => Math.round(x * 1e5) / 1e5
/** Kept on the ice, clear of the boards and the nets, and slowed by them. */
function inside(m: { x: number; z: number; vx: number; vz: number }): void {
  const [sx, sz] = [m.x < 0 ? -1 : 1, m.z < 0 ? -1 : 1]
  const cx = Math.abs(m.x) - 72, cz = Math.abs(m.z) - 14.5
  if (cx > 0 && cz > 0) {
    const d = Math.hypot(cx, cz)
    if (d > 25.5) { m.x = sx * (72 + (cx / d) * 25.5); m.z = sz * (14.5 + (cz / d) * 25.5); m.vx *= 0.8; m.vz *= 0.8 }
  } else {
    if (Math.abs(m.x) > 97.5) { m.x = sx * 97.5; m.vx = 0 }
    if (Math.abs(m.z) > 40) { m.z = sz * 40; m.vz = 0 }
  }
  const nx = Math.abs(m.x) - 90.5
  if (Math.abs(nx) < 5 && Math.abs(m.z) < 5.5) { m.z = sz * 5.5; m.vz = 0 }
}

/** A tape of his n-th goal and what the sheet says of it. */
export interface GoalTape { n: number; cut: Cut; period: number; t: number; periodS: number; homeSide: boolean; scoreAfter: { home: number; away: number } }

/** What a part's timeline starts from (MatchTimeline `before`). */
export const partBefore = (p: ClipPart): { home: number; away: number; periodS: number } => ({ ...p.before, periodS: p.periodS })

/** The parts of a clip, in the order of the night: every goal there is a tape of, the hats straight after the third. */
export function partsOf(goals: readonly GoalTape[]): ClipPart[] {
  const out: ClipPart[] = []
  for (const g of [...goals].sort((a, b) => a.n - b.n)) {
    const before = { home: g.scoreAfter.home - (g.homeSide ? 1 : 0), away: g.scoreAfter.away - (g.homeSide ? 0 : 1) }
    const sheet = { period: g.period, t: g.t, periodS: g.periodS, before, homeSide: g.homeSide }
    const { stream, from, to, at } = g.cut
    const cutTo = Math.min(to, round(at + PART.after))
    out.push({ kind: 'goal', n: g.n, stream, from, to: cutTo, at, ...sheet })
    if (g.n === 3 && to - cutTo > 1) out.push({ kind: 'hats', n: 3, from: cutTo, to, at, ...sheet })
  }
  return out
}

/** Whole length of a clip in parts (s). */
export function partsLength(parts: readonly ClipPart[]): number {
  return parts.reduce((s, p) => s + p.to - p.from, 0)
}
/** Which part is on `s` seconds into the clip, and the second of its tape. */
export function partAt(parts: readonly ClipPart[], s: number): { i: number; at: number } {
  let left = Math.max(0, s)
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!
    if (left < p.to - p.from || i === parts.length - 1) return { i, at: Math.min(p.to, p.from + left) }
    left -= p.to - p.from
  }
  return { i: 0, at: 0 }
}
/** Seconds into the clip at which a part starts. */
export function partStart(parts: readonly ClipPart[], i: number): number {
  return partsLength(parts.slice(0, i))
}
/** The tape a part plays (the hats: the goal's). */
export function partStream(parts: readonly ClipPart[], i: number): GameStream {
  for (let k = i; k >= 0; k--) if (parts[k]!.stream) return parts[k]!.stream!
  return []
}
/** The score and the clock at a second of a part's tape, as the broadcast would have them. */
export function partSheet(p: ClipPart, stream: GameStream, at: number): { home: number; away: number; period: number; clock: string; scored: boolean } {
  const scored = at >= p.at
  let t = p.t
  if (!scored) {
    // (the last frame's clock, run on to now; it stands still at a whistle)
    let a: FrameEvent | null = null, b: FrameEvent | null = null
    for (const e of stream) {
      if (e.type !== 'frame') continue
      if ((e.playT ?? 0) <= at) a = e
      else { b = e; break }
    }
    if (a) t = Math.min(p.t, a.t + (b && b.t > a.t ? ((b.t - a.t) * (at - (a.playT ?? 0))) / Math.max(0.01, (b.playT ?? 0) - (a.playT ?? 0)) : 0))
  }
  const left = Math.max(0, Math.ceil(p.periodS - t - 1e-6))
  return {
    home: p.before.home + (scored && p.homeSide ? 1 : 0), away: p.before.away + (scored && !p.homeSide ? 1 : 0),
    period: p.period, clock: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, scored,
  }
}

/** Seconds of the period a goal was scored in, for its clock (three-on-three overtime is 5 minutes). */
export const periodSeconds = (period: number, playoff: boolean): number => (period > 3 && !playoff ? 300 : 1200)
