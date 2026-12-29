/**
 * The pregame on the match clock: the show runs from -T to 0 and the game is simply next. This is the timeline the renderer
 * reads through the show, the pucks, what every man has on his blade, and which goalie plan belongs to which moment. The
 * renderer keeps drawing men the way it does in play; it only asks here first while the clock is below zero.
 */
import type { PlayerId } from '@domain'
import type { MatchTimeline, PosSnapshot } from '@render2d/timeline'
import { SHOW_SECS, numberTimes } from '@render2d/broadcast/pregameScript'
import { planNight, type Night } from '../goalie/night'
import type { ActionCue } from '../choreo'
import { DT } from './mover'
import type { LightState } from './lightShow'
import type { BannerNow } from './bannerNight'
import type { ShowShot3 } from './shots'
import type { BoardNow } from './boardShow'
import type { CamPose, Ndc } from '../camera/project'
import { sameTurnovers } from '../camera/ahead'
import { lensOf } from './scout'
import type { Act } from '../cup/part'
import type { Body, Spot } from '../cup/man'
import type { Legs } from './numberNight'
import type { AfterLook } from '../cup/onIce'
import { CARRY, puckAt, type HalfPlan, type ShowBody, type ShowPuck } from './warmup'

/** One unbroken stretch of the show; the picture cuts between stretches and nowhere inside one. */
export interface ShowPart { name: string; from: number; to: number; home: HalfPlan; away: HalfPlan; officials: boolean; /** After a game (cup/): what the men do with their bodies, the goalies out of their nets, the Cup. */ act?: Act }
export interface Show {
  secs: number
  parts: ShowPart[]
  /** The show's own camera at `s` seconds in (null = the game's camera). `cut` changes with the shot. */
  camera?: (s: number) => { pose: CamPose; cut: string } | null
  light?: (s: number) => LightState
  /** What the scoreboard shows (null = its own score picture). */
  board?: (s: number) => BoardNow | null
  /** Banner night: where the new banner is ('out' = not to be seen yet and its place in the rafters free, null = it hangs with the others). */
  banner?: (s: number) => BannerNow | 'out' | null
  /** The number on that banner; left out, it is the newest title. */
  raises?: number
  /** The man whose number it is (numberNight.ts): where he is and what he does, `s` seconds into the show; null = not to be seen. `B`: the legs and shoes he has. */
  guest?: { id: string; age?: number; smile: (s: number) => number; gate: { x: number; z: number }; at: (s: number, B: Legs) => { at: Spot; body: Body } | null }
  /** Is this man tapping his stick, and where in a pair of taps is he (goalFinish.ts stickTap)? */
  taps?: (id: string, s: number) => number | null
  /** The home club's colours, for the lamps. */
  colours?: { home: number; homeAccent: number }
  /** It runs after the game, not before it (cup/): the board keeps the final score and nothing follows it. Its last `hold` seconds are the picture that stays. */
  after?: { hold: number; look: AfterLook; /** How loud the building is (0..1). */ crowd: (s: number) => number }
  /** The camera's shots, for the tests and the test page. */
  shots?: ShowShot3[]
}

/** How loud the building is `s` seconds into the show (0..1, as the arena's excitement): up through the light show and the introductions, still for the anthem. */
export function crowdUp(show: Show, s: number): number {
  if (show.after) return show.after.crowd(s)
  const p = show.parts.find((q) => s >= q.from && s < q.to), t = p ? s - p.from : 0
  const ramp = (a: number, b: number): number => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
  if (p?.name === 'rookie') return 0.35 * ramp(0.5, 2)
  if (p?.name === 'lights') return 0.25 + 0.3 * ramp(0, 3)
  if (p?.name === 'banner') return 0.4 + 0.5 * ramp(0.6, 5)
  if (p?.name === 'number') { const T = numberTimes(p.to - p.from); return 0.25 + 0.5 * ramp(Math.max(0, T.stop - 2.5), T.stop + 1) - 0.25 * ramp(T.board, T.board + 1) + 0.35 * ramp(T.rise, T.rise + 2) }
  if (p?.name !== 'ceremony') return 0
  const [intros, anthem] = SHOW_SECS.full.ceremony!
  return 0.6 * (1 - ramp(intros - 0.8, intros + 0.8)) + 0.5 * ramp(intros + anthem - 0.6, intros + anthem + 1) * (1 - ramp(p.to - p.from - 2.5, p.to - p.from))
}

const SIDES = ['home', 'away'] as const
type Side = (typeof SIDES)[number]
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export interface PuckNow { x: number; y: number; z: number; by: string | null; /** In this goalie's glove. */ held?: string }

/** Close by the lens his size makes up for his place. */
const near = (c: CamPose, m: { x: number; z: number }): boolean => Math.hypot(c.px - m.x, c.pz - m.z) < 9

export class PregameStage {
  /** The game's timeline with the show in front of it. */
  readonly timeline: MatchTimeline
  /** Whose eyes the snapshot is for: the puck in it is his (null = nobody's, the puck out of the way at centre). */
  viewer: string | null = null
  private readonly nights = new Map<string, Night>()
  private at: { t: number; snap: PosSnapshot } | null = null

  constructor(readonly show: Show, private readonly real: MatchTimeline, readonly lefty: (id: string) => boolean) {
    const t = Object.create(real) as MatchTimeline
    t.sampleAt = (x: number) => (x < 0 ? this.sample(x) : real.sampleAt(x))
    if (show.after) {
      t.scoreAt = (x: number) => real.scoreAt(x < 0 ? real.duration : x)
      t.displayClockAt = (x: number) => (x < 0 ? { ...real.displayClockAt(real.duration), text: '0:00' } : real.displayClockAt(x))
    }
    this.timeline = t
    sameTurnovers(t, real)
  }

  /** Every tenth of a second of the show: is he in the picture, or will he be in a moment (his pose needs that long to settle)? */
  private readonly inShot = new Map<string, Uint8Array>()
  private look(): void {
    const N = Math.ceil(this.show.secs * 10) + 1, S = this.show.shots ?? [], raw = new Map<string, Uint8Array>()
    const p: Ndc = { x: 0, y: 0, front: false }
    for (let k = 0; k < N; k++) {
      const s = k / 10, part = this.partAt(s - this.show.secs), q = S.find((c) => s >= c.from && s < c.to), at = q && lensOf(q.cam(s - part.from, (s - q.from) / (q.to - q.from)))
      for (const side of SIDES) part[side].ids.forEach((id, i) => {
        let l = raw.get(id)
        if (!l) raw.set(id, (l = new Uint8Array(N)))
        const m = this.pos(part[side], i, s - part.from)
        // (his picture in the ice hangs under him, his shadow lies some feet off: a good margin on every side)
        const out = !!at && [-6, 0, 3, 6.5].every((y) => !at(m.x, y, m.z, p).front || Math.abs(p.x) > 1.3 || p.y > 1.2 || p.y < -1.2) && !near(q!.cam(s - part.from, (s - q!.from) / (q!.to - q!.from)), m)
        l[k] = out ? 0 : 1
      })
    }
    for (const [id, l] of raw) {
      const o = new Uint8Array(N)
      for (let k = 0; k < N; k++) for (let j = -2; j <= 12 && !o[k]; j++) if (l[Math.max(0, Math.min(N - 1, k + j))]) o[k] = 1
      this.inShot.set(id, o)
    }
  }
  /** False = nobody will see him now or in the next second: he need not be posed. */
  seen(id: string, t: number): boolean {
    if (!this.show.shots) return true
    if (!this.inShot.size) this.look()
    const l = this.inShot.get(id)
    return !l || l[Math.max(0, Math.min(l.length - 1, Math.floor((t + this.show.secs) * 10)))] === 1
  }

  partAt(t: number): ShowPart {
    const s = t + this.show.secs, P = this.show.parts
    for (let i = P.length - 1; i > 0; i--) if (s >= P[i]!.from) return P[i]!
    return P[0]!
  }

  /** The man this moment's picture is about. */
  about(t: number): string | undefined { const s = t + this.show.secs; return this.show.shots?.find((c) => s >= c.from && s < c.to)?.about }

  /** The part after this moment's, if there is one: its men can be dressed before the cut. */
  after(t: number): ShowPart | null { return this.show.parts[this.show.parts.indexOf(this.partAt(t)) + 1] ?? null }

  private pos(h: HalfPlan, i: number, s: number): { x: number; z: number; yaw: number } {
    const f = Math.max(0, Math.min(h.n - 1.001, s / DT)), k = Math.floor(f), u = f - k
    const X = h.x[i]!, Z = h.z[i]!, Y = h.yaw[i]!
    return { x: X[k]! + (X[k + 1]! - X[k]!) * u, z: Z[k]! + (Z[k + 1]! - Z[k]!) * u, yaw: Y[k]! + wrap(Y[k + 1]! - Y[k]!) * u }
  }
  /** Where a man of this moment is, drawn or not. */
  where(id: string, t: number): { x: number; z: number; yaw: number } | null {
    const p = this.partAt(t)
    for (const side of SIDES) { const i = p[side].ids.indexOf(id); if (i >= 0) return this.pos(p[side], i, t + this.show.secs - p.from) }
    return null
  }

  private men(t: number): PosSnapshot {
    if (this.at?.t === t) return this.at.snap
    const p = this.partAt(t), s = t + this.show.secs - p.from, first = this.real.sampleAt(0)!
    const list = (h: HalfPlan): { pos: Array<{ x: number; y: number }>; face: number[] } => {
      const pos: Array<{ x: number; y: number }> = [], face: number[] = []
      h.ids.forEach((_, i) => { const q = this.pos(h, i, s); pos.push({ x: q.x / 100, y: q.z / 42.5 }); face.push(Math.PI / 2 - q.yaw) })
      return { pos, face }
    }
    const h = list(p.home), a = list(p.away)
    const snap: PosSnapshot = {
      home: h.pos, away: a.pos, homeIds: p.home.ids as PlayerId[], awayIds: p.away.ids as PlayerId[], homeFacing: h.face, awayFacing: a.face,
      homeGoalie: first.homeGoalie, awayGoalie: first.awayGoalie, homeGoalieId: p.home.goalie as PlayerId, awayGoalieId: p.away.goalie as PlayerId,
      puck: { x: 0, y: 0 }, carrier: null,
    }
    this.at = { t, snap }
    return snap
  }

  private sample(t: number): PosSnapshot {
    const all = this.men(t)
    if (this.viewer === null) return all
    const q = this.puckOf(this.viewer, t)
    if (!q) return all
    return { ...all, puck: { x: q.x / 100, y: q.z / 42.5 }, carrier: q.by === this.viewer ? (this.viewer as PlayerId) : null, puckZ: q.y }
  }

  /** The puck that is his business at `t`: the one on his blade, or the one coming to him, or the one he just sent. */
  puckOf(id: string, t: number): PuckNow | null {
    const p = this.partAt(t), s = t + this.show.secs - p.from
    for (const side of SIDES) {
      const h = p[side]
      if (!h.ids.includes(id)) continue
      let sent: PuckNow | null = null
      for (const k of h.pucks) {
        const q = puckAt(k, s)
        if (!q) continue
        if (q.by === id) return this.carried(id, t)
        const now = k.legs.findIndex((l) => l.kind === 'fly' && l.t0 <= s && l.t1 > s), next = now >= 0 ? k.legs[now + 1] : undefined
        if (next?.kind === 'carry' && next.id === id) return q
        const last = now > 0 ? k.legs[now - 1] : undefined
        if (last?.kind === 'carry' && last.id === id) sent = q
      }
      return sent
    }
    return null
  }
  /** Where he has it: out in front on his forehand. */
  carried(id: string, t: number): PuckNow | null {
    const w = this.where(id, t)
    if (!w) return null
    const s = this.lefty(id) ? 1 : -1, c = Math.cos(w.yaw), q = Math.sin(w.yaw)
    return { x: w.x + q * CARRY.ahead + c * CARRY.side * s, y: 0, z: w.z + c * CARRY.ahead - q * CARRY.side * s, by: id }
  }
  /** The pass on its way to him: when and where it gets there. */
  incoming(id: string, t: number): { at: number; x: number; z: number } | null {
    const p = this.partAt(t), s = t + this.show.secs - p.from
    for (const side of SIDES) for (const q of p[side].passes) if (q.to === id && s >= q.t && s < q.t1 + 0.2) return { at: q.t1 + p.from - this.show.secs, x: q.tx, z: q.tz }
    return null
  }
  pucks(t: number): Array<{ key: ShowPuck; now: PuckNow }> {
    const p = this.partAt(t), s = t + this.show.secs - p.from, out: Array<{ key: ShowPuck; now: PuckNow }> = []
    for (const side of SIDES) for (const k of p[side].pucks) { const now = puckAt(k, s); if (now) out.push({ key: k, now: now.by ? { ...(this.carried(now.by, t) ?? now) } : now }) }
    return out
  }
  body(id: string, t: number): (ShowBody & { s: number }) | null {
    const p = this.partAt(t), s = t + this.show.secs - p.from
    for (const side of SIDES) for (const b of p[side].bodies) if (b.id === id && s >= b.t0 && s < b.t1) return { ...b, s }
    return null
  }

  /** The goalie's plan for this moment, and the clock it runs on. */
  night(side: Side, t: number): { night: Night; t: number } {
    const p = this.partAt(t), key = `${p.name}|${p.from}|${side}`, h = p[side]
    let n = this.nights.get(key)
    if (!n) this.nights.set(key, (n = planNight({ stream: h.stream, side, id: h.goalie, mine: () => true, dead: h.quiet })))
    return { night: n, t: t + this.show.secs - p.from }
  }

  /** What the choreographer and the shot and pass moves are told, on the match clock. */
  cues(): ActionCue[] {
    const out: ActionCue[] = []
    this.each((h, off) => {
      for (const s of h.shots) out.push({ kind: 'shot', absT: s.t + off, nx: s.x / 100, ny: s.z / 42.5, actorId: s.id, shotType: s.type, windupS: s.windupS, shotTarget: { x: s.tx / 100, y: s.tz / 42.5 } })
      for (const s of h.passes) out.push({ kind: 'pass', absT: s.t + off, nx: s.x / 100, ny: s.z / 42.5, actorId: s.id, targetId: s.to })
    })
    return out.filter((c) => c.absT > -this.show.secs).sort((a, b) => a.absT - b.absT)
  }
  each(run: (h: HalfPlan, off: number, part: ShowPart) => void): void {
    for (const p of this.show.parts) for (const side of SIDES) run(p[side], p.from - this.show.secs, p)
  }
}
