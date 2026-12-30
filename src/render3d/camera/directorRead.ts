/**
 * What the Director camera knows about the game before it plans a shot (director.ts): the rushes, the spells in one
 * end, the shots, the draws, the stoppages, read once off the finished stream. Everything here is how the PLAY went,
 * never how it ended: a rush is read the same way whether it scores or is cleared, so a cut can't give a goal away.
 * Pure; world feet, absolute playback seconds.
 */
import { nominalGoal } from '@domain'
import { thirdGoals } from '../../render2d/highlights'
import { playAbsT, type FrameEvent, type GameStream, type StoppageDetail } from '@domain'
import { normXtoWorld, normYtoWorld } from '../math'
import { FOUL_SHOWN_S, penaltyCalls } from '@render2d/broadcast/replayPackage'

export type Side = 'home' | 'away'
/** The net's end: the sign of its x. */
export type End = 1 | -1

export interface ReadShot {
  t: number
  /** When the puck got there (save, goal, block) or went by. */
  res: number
  by: string
  side: Side
  end: End
}
export interface Rush {
  from: number
  to: number
  side: Side
  end: End
  /** Who had the puck for most of it, and when he had it for good. */
  by: string
  /** Men goal-side of the puck, and the men attacking with it. */
  def: number
  att: number
  shot: ReadShot | null
}
/** The puck kept in one end by the side attacking it. */
export interface Spell { from: number; to: number; side: Side; end: End; shots: ReadShot[]; pp: boolean }
/** One man carrying the puck, unbroken. */
export interface Carry { from: number; to: number; by: string; side: Side; end: End; x0: number; x1: number }
export interface Draw { t: number; x: number; z: number; winner: string; loser: string | null; period: number }
export interface Stop {
  from: number
  to: number
  why: StoppageDetail | 'goal' | 'periodEnd'
  side: Side | null
  /** Penalties called at it, the fight in it, the shoving after it. */
  /** (cutAt: the picture stays on the foul until then; signed: the referee's sign is done) */
  pens: Array<{ t: number; player: string; cutAt: number; signed: number }>
  fight: boolean
  scrum: boolean
  draw: Draw
}
export interface ReadGoal { t: number; scorer: string; side: Side; end: End; goalie: string; /** His third of the night: hats. */ third?: true }
export interface GameRead {
  duration: number
  shots: ReadShot[]
  rushes: Rush[]
  spells: Spell[]
  carries: Carry[]
  stops: Stop[]
  goals: ReadGoal[]
  hits: Array<{ t: number; by: string; on: string }>
  fights: Array<{ from: number; to: number }>
  /** The goalie in the net at that end, at `t`. */
  goalieAt(end: End, t: number): string | null
  /** [from, to): the last minutes of a close game, and overtime. */
  tense: Array<{ from: number; to: number; ot: boolean }>
  /** A number that is this game's and no other's (every random pick comes from it). */
  seed: number
}

export const READ = {
  /** The zone starts here (ft from centre). */
  blue: 25,
  /** A rush is read between here (short of centre) and here (in the zone). */
  rushFrom: -32,
  rushTo: 70,
  /** The puck comes up ice at least this fast (ft/s). */
  rushSpeed: 13,
  /** A hit this hard is a big one. */
  hitForce: 0.8,
  /** Close game: this many seconds left, this many goals apart. */
  tenseS: 180,
  tenseGoals: 1,
} as const

function hash(a: number, b: number): number {
  return Math.imul(a ^ b, 0x01000193) >>> 0
}

/** How long the picture that was on when a penalty was called stays: on the foul, before anything else is shown. */
export function foulBeat(stop: { from: number; fight: boolean; pens: ReadonlyArray<{ cutAt: number }> }): number {
  return stop.fight || !stop.pens.length ? 0 : Math.max(0, Math.min(FOUL_SHOWN_S, stop.pens[0]!.cutAt - stop.from))
}

export function readGame(stream: GameStream): GameRead {
  const side = new Map<string, Side>()
  const frames: Array<{ t: number; f: FrameEvent }> = []
  for (const e of stream) {
    if (e.type !== 'frame' || e.shootout) continue
    frames.push({ t: playAbsT(e), f: e })
    for (const s of ['home', 'away'] as const) {
      for (const q of e[s]) if (!side.has(q.player as string)) side.set(q.player as string, s)
      const g = e[`${s}Goalie`].player as string
      if (!side.has(g)) side.set(g, s)
    }
  }
  const duration = frames.length ? frames[frames.length - 1]!.t : 0
  const frameAt = (t: number): FrameEvent | null => {
    let lo = 0
    let hi = frames.length - 1
    if (hi < 0) return null
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (frames[m]!.t <= t) lo = m
      else hi = m - 1
    }
    return frames[lo]!.f
  }
  /** The end a side defends in this frame. */
  const ownEnd = (f: FrameEvent, s: Side): End => {
    // (a pulled goalie is at his bench: the other net tells)
    const me = f[`${s}Goalie`].pos.x
    const ot = f[s === 'home' ? 'awayGoalie' : 'homeGoalie'].pos.x
    return Math.abs(me) >= Math.abs(ot) ? (me < 0 ? -1 : 1) : ot < 0 ? 1 : -1
  }

  // ── events ────────────────────────────────────────────────────────────────
  const shots: ReadShot[] = []
  const stops: Stop[] = []
  const goals: ReadGoal[] = []
  const thirds = thirdGoals(stream)
  const hits: GameRead['hits'] = []
  const fights: GameRead['fights'] = []
  const pens: Array<{ from: number; to: number; side: Side }> = []
  let open: Omit<Stop, 'to' | 'draw'> | null = null
  let seed = 0x811c9dc5
  let p3End = Infinity
  let otFrom = Infinity
  for (const e of stream) {
    if (e.type === 'frame' || nominalGoal(e)) continue
    const t = playAbsT(e)
    seed = hash(hash(seed, Math.round(t * 100)), e.type.charCodeAt(0) * 31 + e.type.length)
    if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') {
      const by = e.shooter as string
      const s = side.get(by) ?? 'home'
      const f = frameAt(t)
      const end: End = e.type === 'blockedShot' ? (f ? (-ownEnd(f, s) as End) : 1) : e.target.x < 0 ? -1 : 1
      const tip = 'tipAfterS' in e && e.tipAfterS ? e.tipAfterS : 0
      shots.push({ t, res: t + tip + 0.7, by, side: s, end })
    } else if (e.type === 'save' || e.type === 'goal') {
      const last = shots[shots.length - 1]
      if (last && t - last.t < 2.5) last.res = Math.max(t, last.t)
      if (e.type === 'goal') {
        const s = side.get(e.scorer as string) ?? 'home'
        const end: End = e.pos.x < 0 ? -1 : 1
        const f = frameAt(t - 0.5)
        goals.push({ t, scorer: e.scorer as string, side: s, end, goalie: f ? (f[s === 'home' ? 'awayGoalie' : 'homeGoalie'].player as string) : '', ...(thirds.has(e) ? { third: true as const } : {}) })
        // (a goal nothing shot: an own goal off a skate) counted as a chance like any other
        if (!last || t - last.t > 2.5) shots.push({ t, res: t, by: e.scorer as string, side: s, end })
        open ??= { from: t, why: 'goal', side: s, pens: [], fight: false, scrum: false }
      }
    } else if (e.type === 'hit') {
      if ((e.force ?? 0) >= READ.hitForce || (e.knockdown && e.kind === 'openIce')) hits.push({ t, by: e.by as string, on: e.on as string })
    } else if (e.type === 'fight') {
      fights.push({ from: t, to: t + e.separateAt + 4 })
      if (open) open.fight = true
    } else if (e.type === 'penalty') {
      const s = side.get(e.player as string) ?? 'home'
      if (e.minutes === 2) pens.push({ from: t, to: t + 150, side: s })
      const c = penaltyCalls(stream).get(e)!
      const pen = { t, player: e.player as string, cutAt: c.cutAt, signed: c.signAt + c.signS }
      if (open) open.pens.push(pen)
      else open = { from: t, why: 'penalty', side: s, pens: [pen], fight: false, scrum: false }
    } else if (e.type === 'whistle' || e.type === 'periodEnd') {
      open ??= { from: t, why: e.type === 'periodEnd' ? 'periodEnd' : (e.detail ?? (e.reason === 'goal' ? 'goal' : 'misc')), side: null, pens: [], fight: false, scrum: false }
      if (e.scrum) open.scrum = true
      if (e.type === 'periodEnd' && e.period === 3) p3End = t
    } else if (e.type === 'faceoff') {
      const draw: Draw = { t, x: normXtoWorld(e.pos.x), z: normYtoWorld(e.pos.y), winner: e.winner as string, loser: (e.loser as string | undefined) ?? null, period: e.period }
      if (e.period > 3) otFrom = Math.min(otFrom, t)
      if (open) {
        // who froze it: the goalie's side is the end it was frozen in
        const f = frameAt(open.from)
        if (open.why === 'goalieFreeze' && f) open.side = ownEnd(f, 'home') === Math.sign(f.puck.x || 1) ? 'home' : 'away'
        stops.push({ ...open, to: t, draw })
      }
      open = null
    }
  }

  // ── the play between them ─────────────────────────────────────────────────
  const dead = stops.map((s) => ({ from: s.from, to: s.to }))
  let di = 0
  const isDead = (t: number): boolean => {
    while (di < dead.length && dead[di]!.to <= t) di++
    return di < dead.length && dead[di]!.from <= t
  }
  const rushes: Rush[] = []
  const spells: Spell[] = []
  const carries: Carry[] = []
  let rush: (Rush & { last: number; x: number; carriers: Map<string, number> }) | null = null
  let spell: Spell | null = null
  let lost = 0
  let carry = null as Carry | null
  const shotIn = (s: Side, a: number, b: number): ReadShot | null => shots.find((q) => q.side === s && q.t >= a && q.t <= b) ?? null
  const endRush = (): void => {
    if (!rush) return
    const r = rush
    rush = null
    const shot = shotIn(r.side, r.from, r.last + 1.6)
    const by = [...r.carriers].sort((a, b) => b[1] - a[1])[0]?.[0] ?? r.by
    const to = shot ? shot.res : r.last
    if (to - r.from >= 1.2) rushes.push({ from: r.from, to, side: r.side, end: r.end, by: shot && r.def === 0 ? shot.by : by, def: r.def, att: r.att, shot })
  }
  const endSpell = (t: number): void => {
    if (spell) spells.push({ ...spell, to: t })
    spell = null
  }
  let poss: Side | null = null
  for (const { t, f } of frames) {
    if (isDead(t)) {
      endRush()
      endSpell(t)
      if (carry) { carries.push({ ...carry, to: t }); carry = null }
      poss = null
      continue
    }
    const c = f.puckCarrier as string | null
    const px = normXtoWorld(f.puck.x)
    if (c) poss = side.get(c) ?? poss
    // one man with it
    if (c !== (carry?.by ?? null)) {
      if (carry) carries.push({ ...carry, to: t, x1: px * carry.end })
      const s = c ? side.get(c) : undefined
      carry = c && s ? { from: t, to: t, by: c, side: s, end: -ownEnd(f, s) as End, x0: 0, x1: 0 } : null
      if (carry) carry.x0 = px * carry.end
    }
    // the puck kept in one end
    if (Math.abs(px) > READ.blue) {
      const end: End = px > 0 ? 1 : -1
      const att: Side = ownEnd(f, 'home') === end ? 'away' : 'home'
      if (spell && spell.end !== end) endSpell(t)
      if (poss === att) {
        lost = 0
        spell ??= { from: t, to: t, side: att, end, shots: [], pp: false }
      } else if (spell && (lost += 0.25) > 2.5) endSpell(t)
      if (spell && poss === att) spell.pp = f[att].length > f[att === 'home' ? 'away' : 'home'].length && pens.some((p) => p.side !== att && t >= p.from && t < p.to)
    } else endSpell(t)
    // a rush: more of them than there are men back
    if (c && poss) {
      const s = poss
      const end = -ownEnd(f, s) as End
      const x = px * end
      const opp = s === 'home' ? f.away : f.home
      const us = f[s]
      const def = opp.reduce((n, q) => n + (normXtoWorld(q.pos.x) * end > x + 1 ? 1 : 0), 0)
      const att = us.reduce((n, q) => n + (normXtoWorld(q.pos.x) * end > x - 22 ? 1 : 0), 0)
      const odd = def <= 2 && att > def && x > READ.rushFrom && x < READ.rushTo
      if (rush && rush.side !== s) endRush()
      if (rush) {
        if (odd && (x - rush.x) / Math.max(0.25, t - rush.last) > READ.rushSpeed * 0.4) {
          rush.last = t
          rush.x = x
          rush.def = Math.min(rush.def, def)
          rush.att = Math.max(rush.att, Math.min(att, def + 1))
          rush.carriers.set(c, (rush.carriers.get(c) ?? 0) + 1)
        } else if (t - rush.last > 0.8) endRush()
      } else if (odd && x < 45) {
        const was = frameAt(t - 0.5)
        if (was && (px - normXtoWorld(was.puck.x)) * end > READ.rushSpeed * 0.5) rush = { from: t, to: t, side: s, end, by: c, def, att: Math.min(att, def + 1), shot: null, last: t, x, carriers: new Map([[c, 1]]) }
      }
    } else if (rush && t - rush.last > 0.8) endRush()
  }
  endRush()
  endSpell(duration)
  for (const s of spells) s.shots = shots.filter((q) => q.end === s.end && q.t >= s.from && q.t <= s.to)

  // ── the last minutes of a close one, and overtime ─────────────────────────
  const tense: GameRead['tense'] = []
  if (Number.isFinite(p3End)) {
    const from = p3End - READ.tenseS
    const at = (t: number): number => goals.reduce((n, g) => n + (g.t <= t ? (g.side === 'home' ? 1 : -1) : 0), 0)
    const cuts = [from, ...goals.filter((g) => g.t > from && g.t < p3End).map((g) => g.t), p3End]
    for (let i = 0; i + 1 < cuts.length; i++) if (Math.abs(at(cuts[i]!)) <= READ.tenseGoals) tense.push({ from: cuts[i]!, to: cuts[i + 1]!, ot: false })
  }
  if (Number.isFinite(otFrom)) tense.push({ from: otFrom, to: duration, ot: true })

  const goalieAt = (end: End, t: number): string | null => {
    const f = frameAt(t)
    if (!f) return null
    const g = [f.homeGoalie, f.awayGoalie].find((q) => Math.sign(q.pos.x) === end && Math.abs(normXtoWorld(q.pos.x)) > 60)
    return g ? (g.player as string) : null
  }
  return { duration, shots, rushes, spells, carries, stops, goals, hits, fights, goalieAt, tense, seed }
}
