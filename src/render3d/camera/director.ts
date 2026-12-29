/**
 * THE DIRECTOR CAMERA (owner, 2026-12-15: "Director camera where the game can change between camera styles
 * dynamically to make it a fun viewing experience"; "i still think the more zoomed out broadcast is easier viewing").
 *
 * Home is the broadcast camera. The whole stream is known before the picture starts, so the night's shots are planned
 * once, like a truck that has seen the game: every cutaway has a reason, a place it starts and a place it ends, and
 * everything between two of them is home. The plan is data; rink3dRenderer only executes it.
 *
 * The rules the plan keeps (director.test.ts):
 *  - In live play a shot is taken only if its own camera, run over the stream first, holds the puck all the way
 *    through, and the net too when a shot comes inside it.
 *  - No cut from CUT_PRE_S before any shot until the puck has got there. ANY shot, scored or not: the cuts never
 *    tell you which ones go in.
 *  - A shot lasts at least MIN_S, and home is on screen for `rest` seconds between two live cutaways.
 *  - Nothing crosses the line (directorCams.keepsTheLine). Pushing in or out on the broadcast camera (`push`) is a
 *    zoom, not a cut.
 *  - The same trick is not used twice running.
 *  - At the calm and normal paces live play is cut for one thing only, the high view from the end the play is at
 *    (`endLooks`; Max, 2026-12-25: "the endzone camera is pretty cool but the director preset doesnt use it that much").
 *    Nothing else (docs/3D-EA-STUDY.md: the game camera stays on while the puck is moving); lively still does the rest.
 *    A push in keeps six men and the net (broadcast.ts, pushMen).
 * Deterministic: every pick comes from the game's own seed.
 */
import type { GameStream } from '@domain'
import { MatchTimeline, type PosSnapshot } from '@render2d/timeline'
import { stoppageReplays, type StoppageReplay } from '@render2d/broadcast/replayPackage'
import { mulberry32 } from '../rng'
import { normXtoWorld, normYtoWorld } from '../math'
import { HelmetCamera } from './helmet'
import { projectNdc } from './project'
import { LATER_S, type Mover } from './clearLine'
import { comingStand } from './comingHome'
import { RINK_HALF_W } from '../iceCanvas'
import { BENCH_CX } from '../benchPeople'
import { BENCH_RIDE, bowlX, clearSide, lowDotPose, pastLinesman, ridePose, sideDotPose, StandCamera, type StandKind } from './directorCams'
import { foulBeat, READ, readGame, type End, type GameRead, type ReadGoal, type ReadShot, type Side, type Stop } from './directorRead'

/** The full-screen shot of the crowd after a goal: off for good while the crowd stays dark (judged twice: 2 s of nearly black picture; the last time 2026-12-24 on the new crowd). */
const CROWD_SHOT: boolean = false

export type DirectorPace = 'calm' | 'normal' | 'lively'
export const DIRECTOR_PACES: readonly DirectorPace[] = ['calm', 'normal', 'lively']

/** Whose eyes, besides a player's id. */
export const REF_EYES = 'referee'
export const LINESMAN_EYES = 'linesman'

export type DirectorView =
  /** The broadcast camera, pushed in by `push` (0 = home, 1 = the Action camera). A zoom, never a cut. */
  | { cam: 'push'; push: number }
  | { cam: 'helmet'; who: string }
  | { cam: StandKind; end: End; x: number; z: number; who?: string; face?: boolean; along?: number }
  /** The people off the ice, drawn by the renderer's broadcast shots. */
  | { cam: 'bench' | 'coach' | 'crowd' | 'box'; side: Side; who?: string }

export interface DirectorShot {
  from: number
  to: number
  view: DirectorView
  /** Why it was taken (the cut log, the debug label). */
  why: string
  /** Some of it is live play. */
  live: boolean
}

/**
 * A home goal's look up into the stands (s after it): when the scorer has had 2.5 s alone and the first men are on him, until
 * the shot of him going home; the building's show is full till 5.7 s and the last fans are up at 2.5.
 */
export const BOWL_SHOT = { from: 3.6, to: 5.35 } as const
/** The shots let into the goal sequence once the celebration has been seen (s after the goal). */
/** (`first`: to the frame where the renderer's shot of the hug ends, rink3dRenderer GOAL_SEQ.bench; 5.4 let two or three pictures of the wide camera through between them) */
export const GOAL_SHOTS = { first: 5.35, second: 8.6, end: 10.7 } as const

/** The scorer is met at his bench unless he is not going there (comingStand's cost). */
const COMES_HOME = 3

export const CUT_PRE_S = 1.6
export const CUT_POST_S = 0.25
export const MIN_S = 2.4
/** The full-game cut shows this much after a whistle and this much before a drop (playbackDirector.ts). */
export const WHISTLE_SHOWN_S = 3
/** A penalty's stoppage plays this long before any cut (playbackDirector.ts PENALTY_STOPPAGE_SHOWN_S): the call, then him going to the box. */
export const PENALTY_SHOWN_S = 9
export const BEFORE_DROP_S = 5
/** How long a replay's wipe takes to cover the picture, and a frame or two over (BroadcastOverlays.tsx WIPE_COVER_MS). */
const WIPE_COVER_S = 0.4
/** At the calm and normal paces every draw is seen close: from just before the picture comes back (so it opens on it) to just before the drop. */
export const DRAW_SHOT = { from: BEFORE_DROP_S + 0.2, to: 0.5 } as const

interface PaceNumbers {
  /** May it cut away while the puck is in play? */
  liveCuts: boolean
  /** Home between two live cutaways (s). */
  rest: number
  /** Looks from the high end view: at least this many a period (one more now and then), home between two of them (s), and never more of live play than this share. */
  ends: { per: number; rest: number; most: number }
  /** A spell this long in one end pushes the camera in. */
  pressS: number
  /** How many draws and whistles get a shot of their own. */
  draws: number
  whistles: number
  /** Shots in the goal sequence besides the scorer. */
  goalShots: number
  /** A spell this long with this many shots is a siege. */
  siegeS: number
  siegeShots: number
  /** A clean carry up ice is worth a helmet. */
  carries: boolean
}
export const PACE: Record<DirectorPace, PaceNumbers> = {
  calm: { liveCuts: false, rest: 50, ends: { per: 2, rest: 110, most: 0.04 }, pressS: 18, siegeS: 14, siegeShots: 3, draws: 1, whistles: 0.35, goalShots: 1, carries: false },
  normal: { liveCuts: false, rest: 18, ends: { per: 5, rest: 45, most: 0.07 }, pressS: 12, siegeS: 12, siegeShots: 2, draws: 1, whistles: 0.65, goalShots: 2, carries: true },
  lively: { liveCuts: true, rest: 9, ends: { per: 8, rest: 20, most: 0.07 }, pressS: 8, siegeS: 9, siegeShots: 1, draws: 0.8, whistles: 0.95, goalShots: 2, carries: true },
}

/** A spell in one end: the broadcast camera starts in after this long, takes this long over it, and goes this far (of `press`). */
/** A man who skates further than this during it is no subject for a close shot of a face (ft). */
const FACE_MOVES_FT = 16
export const BUILD = { fromS: 5, overS: 11, most: 1, leastS: 8 } as const

/**
 * The high end view in live play: `leastS` on screen (a rush or a draw is over sooner: `shortS`), home again `leaveS` before
 * the puck is out of the zone or `lostS` after the other side has it; `homeS` of the side view after a draw before a cut to it. `pointFt`: a shot from the point is taken this far from centre ice.
 */
export const END_LOOK = { leastS: 6, shortS: 5, leaveS: 0.7, lostS: 1, homeS: 3, pointFt: [24, 54], cycleS: 10 } as const
type EndKind = 'rush' | 'power play' | 'point' | 'cycle' | 'draw'
/** How much each is wanted, before the dice, and how many of a kind a period may have. */
const END_WANT: Record<EndKind, { want: number; most: number }> = {
  rush: { want: 0.55, most: 2 },
  'power play': { want: 0.5, most: 2 },
  point: { want: 0.35, most: 2 },
  cycle: { want: 0.25, most: 2 },
  draw: { want: 0.2, most: 1 },
}
interface EndCand { kind: EndKind; end: End; side: Side; from: number; last: number; min: number; max: number; why: string }

/** The puck stays inside this share of the frame in a planned live shot (the drawn picture is a little off the plan's). */
const HOLD = 0.86
const OWN_STICK = 0.93
/** A goalie's eyes are worth having once the play is this near him (ft: the red line is 87 away). */
const GOALIE_SEES_FT = 82
/** The pictures the plan must hold in: 16:9 (the full screen) and the match screen's wide one. */
const ASPECTS = [16 / 9, 2.35] as const

const yawOf = (facing: number): number => Math.PI / 2 - facing

/** Where everybody is at `t`, for the plan's own run of a camera. */
interface At { puck: { x: number; y: number; z: number }; man(id: string): { x: number; z: number; yaw: number; attacks: number } | null; carrier: string | null }
function readAt(s: PosSnapshot): At {
  return {
    puck: { x: normXtoWorld(s.puck.x), y: s.puckZ ?? 0.1, z: normYtoWorld(s.puck.y) },
    carrier: s.carrier as string | null,
    man(id) {
      for (const side of ['home', 'away'] as const) {
        const own = side === 'home' ? s.homeGoalie : s.awayGoalie
        const attacks = own.x < 0 ? 89 : -89
        const gid = side === 'home' ? s.homeGoalieId : s.awayGoalieId
        if ((gid as string | undefined) === id) {
          const f = side === 'home' ? s.homeGoalieFacing : s.awayGoalieFacing
          return { x: normXtoWorld(own.x), z: normYtoWorld(own.y), yaw: yawOf(f ?? Math.atan2((s.puck.y - own.y) * 42.5, (s.puck.x - own.x) * 100)), attacks }
        }
        const ids = side === 'home' ? s.homeIds : s.awayIds
        const i = ids?.findIndex((q) => (q as string | undefined) === id) ?? -1
        const p = i >= 0 ? s[side][i] : undefined
        if (p) return { x: normXtoWorld(p.x), z: normYtoWorld(p.y), yaw: yawOf((side === 'home' ? s.homeFacing : s.awayFacing)?.[i] ?? 0), attacks }
      }
      return null
    },
  }
}

export class Director {
  readonly game: GameRead
  readonly shots: DirectorShot[]
  private readonly tl: MatchTimeline
  private readonly goalies: Set<string>
  /** The whistles' own replays: the viewer cuts them in over this plan. */
  private readonly replays: readonly StoppageReplay[]

  constructor(stream: GameStream, readonly pace: DirectorPace = 'normal') {
    this.game = readGame(stream)
    this.tl = new MatchTimeline(stream, () => true)
    this.goalies = new Set(stream.flatMap((e) => (e.type === 'frame' ? [e.homeGoalie.player as string, e.awayGoalie.player as string] : [])))
    this.replays = stoppageReplays(stream)
    this.shots = this.plan()
  }

  /** The shot on at `t`, or null: the broadcast camera. */
  at(t: number): DirectorShot | null {
    let lo = 0
    let hi = this.shots.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (this.shots[m]!.from <= t) lo = m + 1
      else hi = m
    }
    const s = this.shots[lo - 1]
    return s && t < s.to ? s : null
  }

  /** 0..1 how close the broadcast camera sits (BroadcastInput.press): the last minutes of a close game, overtime, and the longer a side is held in. */
  press(t: number): number {
    const k = this.game.tense.find((w) => t >= w.from && t < w.to)
    const tense = k ? (k.ot ? 0.7 : 0.5) : 0
    // the longer they are held in, the closer it sits: a slow push over ten seconds, so slow it is felt and not seen
    const B = BUILD
    let press = 0
    if (this.pace !== 'calm') for (const s of this.game.spells) {
      if (t < s.from + B.fromS || t >= s.to || s.to - s.from < B.leastS) continue
      const u = Math.min(1, (t - s.from - B.fromS) / B.overS)
      press = Math.max(press, B.most * u * u * (3 - 2 * u))
    }
    return Math.max(tense, press)
  }

  // ── the plan ──────────────────────────────────────────────────────────────

  /** A cut may land at `t`: no shot is about to be taken, or on its way. */
  clear(t: number): boolean {
    for (const s of this.game.shots) if (t > s.t - CUT_PRE_S && t < s.res + CUT_POST_S) return false
    return true
  }

  /**
   * The longest part of [from, to] this view can be trusted with: its camera, run over the stream, has the puck in
   * the picture throughout, the net too at any shot, and both its cuts are clear. Null: no such part as long as `min`.
   */
  fit(view: DirectorView, from: number, to: number, min = MIN_S): { from: number; to: number } | null {
    const step = 1 / 15
    const hz: Array<{ t: number; ok: boolean }> = []
    const helmet = view.cam === 'helmet' ? new HelmetCamera() : null
    // (a stand's lens is set by the width of the picture: it must hold in a 16:9 one and in the viewer's wide one)
    const runs = ASPECTS.map((aspect) => ({ aspect, stand: view.cam === 'endzone' || view.cam === 'chase' ? new StandCamera(view.cam, view) : null }))
    if (!helmet && !runs[0]!.stand) return null
    for (let t = Math.max(0, from); t <= to + 1e-6; t += step) {
      const s = this.tl.sampleAt(t)
      if (!s) return null
      const a = readAt(s)
      const m = view.cam === 'helmet' ? a.man(view.who) : null
      const ahead = helmet ? [] : [0.15, 0.3].map((o) => this.tl.sampleAt(t + o)).flatMap((q) => (q ? [{ x: normXtoWorld(q.puck.x), z: normYtoWorld(q.puck.y) }] : []))
      const sh = this.game.shots.find((q) => t >= q.t - 0.1 && t <= q.res + 0.1)
      // (he went off: not his eyes any more)
      // (as the men are drawn: bent forward over his skates, and the blade a foot further out than the sim's puck)
      if (m && view.cam === 'helmet' && a.carrier === view.who) {
        const d = Math.hypot(a.puck.x - m.x, a.puck.z - m.z) || 1
        const out = Math.max(d, 3.4) / d
        a.puck = { x: m.x + (a.puck.x - m.x) * out, y: a.puck.y, z: m.z + (a.puck.z - m.z) * out }
      }
      const eyes = helmet && view.cam === 'helmet' && m
        ? helmet.step(view.who, { dt: step, root: m, facing: m.yaw, head: { x: m.x + Math.sin(m.yaw) * 1.4, y: 4.5, z: m.z + Math.cos(m.yaw) * 1.4 }, puck: a.puck, hasPuck: a.carrier === view.who, netX: m.attacks })
        : null
      // (the puck on his own stick rides low in his picture)
      const low = view.cam === 'helmet' && a.carrier === view.who ? OWN_STICK : HOLD
      const ok = runs.every(({ aspect, stand }) => {
        const pose = stand ? stand.step({ dt: step, t, aspect, puck: a.puck, ahead }) : eyes
        if (!pose) return false
        const n = projectNdc(pose, aspect, a.puck.x, a.puck.y, a.puck.z)
        if (!n.front || Math.abs(n.x) >= HOLD || n.y >= HOLD || n.y <= -low) return false
        if (!sh) return true
        const g = projectNdc(pose, aspect, sh.end * 89, 2, 0)
        return g.front && Math.abs(g.x) < 0.95 && Math.abs(g.y) < 0.95
      })
      // a goalie's eyes while the play is at the far end are a picture of nothing
      const far = eyes && m && Math.abs(m.x) > 70 && view.cam === 'helmet' && this.goalies.has(view.who) && Math.hypot(a.puck.x - m.x, a.puck.z - m.z) > GOALIE_SEES_FT
      hz.push({ t, ok: ok && !far })
    }
    let best: { from: number; to: number } | null = null
    for (let i = 0; i < hz.length; ) {
      if (!hz[i]!.ok) { i++; continue }
      let j = i
      while (j + 1 < hz.length && hz[j + 1]!.ok) j++
      let a = i
      let b = j
      while (a < b && !this.clear(hz[a]!.t)) a++
      while (b > a && !this.clear(hz[b]!.t)) b--
      const len = hz[b]!.t - hz[a]!.t
      if (len >= min && (!best || len > best.to - best.from)) best = { from: hz[a]!.t, to: hz[b]!.t }
      i = j + 1
    }
    return best
  }

  private plan(): DirectorShot[] {
    const g = this.game
    const P = PACE[this.pace]
    const rnd = mulberry32(g.seed ^ 0x5bd1e995)
    const out: DirectorShot[] = []
    const free = (a: number, b: number, rest: number): boolean => !out.some((s) => s.view.cam !== 'push' && a < s.to + rest && b > s.from - rest)
    const trick = (v: DirectorView): string => (v.cam === 'helmet' ? `helmet:${v.who === REF_EYES || v.who === LINESMAN_EYES ? v.who : this.goalies.has(v.who) ? 'goalie' : 'skater'}` : v.cam)
    /** The live shots either side of `t` (a trick is not repeated next to itself). */
    const neighbours = (t: number, live: boolean): Set<string> => {
      const near = out.filter((s) => s.live === live && s.view.cam !== 'push').sort((a, b) => Math.abs(a.from - t) - Math.abs(b.from - t))
      const prev = near.find((s) => s.from < t)
      const next = near.find((s) => s.from >= t)
      return new Set([prev, next].flatMap((s) => (s && Math.abs(s.from - t) < 240 ? [trick(s.view)] : [])))
    }

    // ── live play, the biggest moments first ────────────────────────────────
    interface Want { from: number; to: number; min: number; max: number; why: string; views: Array<{ view: DirectorView; to?: number; from?: number; why?: string }>; rest: number; until?: ReadShot | null }
    const wants: Want[][] = [[], [], [], []]
    const helmet = (who: string): DirectorView => ({ cam: 'helmet', who })
    for (const r of g.rushes) {
      const shotAt = r.shot?.t ?? Infinity
      // (his eyes once he has it on his stick: before that the puck is coming from behind him)
      const had = g.carries.filter((c) => c.by === r.by && c.from < r.to && c.to > r.from).sort((a, b) => b.to - b.from - (a.to - a.from))[0]
      const carrier = { view: helmet(r.by), from: Math.max(r.from - 1.5, (had?.from ?? r.from) + 0.4), why: `${r.def === 0 ? 'breakaway' : 'odd-man rush'}: his eyes` }
      const chase = { view: { cam: 'chase', end: r.end, x: 0, z: 0 } as DirectorView, why: `${r.def === 0 ? 'breakaway' : `${r.att} on ${r.def}`}: behind the rush` }
      const keeper = g.goalieAt(r.end, r.from)
      const goalie = keeper ? [{ view: helmet(keeper), to: Math.min(r.to, shotAt - CUT_PRE_S - 0.05), why: `${r.def === 0 ? 'breakaway' : `${r.att} on ${r.def}`} coming at him: the goalie's eyes` }] : []
      const first = r.def === 0 ? [carrier, chase, ...goalie] : rnd() < 0.5 ? [chase, ...goalie, carrier] : [...goalie, chase, carrier]
      wants[r.def === 0 ? 0 : 1]!.push({ from: r.from - 1.5, to: r.to + (r.shot ? 1.2 : 0.4), min: r.def === 0 ? 2.2 : 2.4, max: 8, why: '', views: first, rest: P.rest * (r.def === 0 ? 0.35 : 0.6) })
    }
    for (const s of g.spells) {
      const len = s.to - s.from
      const keeper = g.goalieAt(s.end, s.from)
      // (from the end: `endLooks`, at every pace)
      if (!s.pp && len >= P.siegeS && s.shots.length >= P.siegeShots && rnd() < 0.55 && keeper) {
        wants[2]!.push({ from: s.from + 5, to: s.to, min: 3, max: 9, why: 'the goalie under siege: his eyes', views: [{ view: helmet(keeper) }], rest: P.rest })
      }
    }
    if (P.carries) {
      for (const c of g.carries) {
        if (c.to - c.from < 3.2 || c.x1 - c.x0 < 45 || c.x0 > 0) continue
        wants[3]!.push({ from: c.from + 0.4, to: c.to + 0.6, min: 2.6, max: 5.5, why: 'a man with room up ice: his eyes', views: [{ view: helmet(c.by) }], rest: P.rest * 1.6 })
      }
    }
    for (const tier of P.liveCuts ? wants : []) {
      for (const w of tier) {
        const used = neighbours(w.from, true)
        const order = [...w.views].sort((a, b) => Number(used.has(trick(a.view))) - Number(used.has(trick(b.view))))
        for (const v of order) {
          if (used.has(trick(v.view)) && tier !== wants[0]) continue
          const f = this.fit(v.view, v.from ?? w.from, Math.min(v.to ?? w.to, (v.from ?? w.from) + w.max + 3), w.min)
          if (!f) continue
          // too long: keep the end of it (the shot), never by cutting at a bad moment
          let { from, to } = f
          if (to - from > w.max) {
            const a = to - w.max
            for (let t = a; t < to - w.min; t += 0.1) if (this.clear(t)) { from = t; break }
          }
          // (the view was run from further back: its camera starts at the cut, so it must hold the puck from a standing start too)
          for (let n = 0, held = false; !held; n++) {
            const own = n < 4 ? this.fit(v.view, from, to, w.min) : null
            if (!own) { to = -1; break }
            held = own.from - from < 1e-6
            from = own.from
            to = own.to
          }
          if (to < 0) continue
          if (!free(from, to, w.rest) || g.fights.some((q) => from < q.to && to > q.from)) continue
          // never out of it and into a whistle: a stoppage inside the last second keeps it on until then
          const stop = g.stops.find((q) => q.from > from && q.from < to + 1)
          if (stop) to = stop.pens.length ? stop.from + foulBeat(stop) : Math.min(Math.max(to, stop.from + (stop.why === 'goal' ? 1.11 : 0.4)), stop.from + 1.11)
          out.push({ from, to, view: v.view, why: v.why ?? w.why, live: true })
          break
        }
      }
    }

    // ── stoppages: the place for variety ────────────────────────────────────
    const bag = <T,>(items: readonly T[]): (() => T) => {
      let left: T[] = []
      let last: T | null = null
      return () => {
        if (!left.length) {
          left = [...items].sort(() => rnd() - 0.5)
          if (left[left.length - 1] === last && left.length > 1) left.unshift(left.pop()!)
        }
        return (last = left.pop()!)
      }
    }
    const drawShot = bag(['linesman', 'low', 'linesman', 'side'] as const)
    // No bench or coach close-ups (the owner, 2026-12-21: "anything close up on bench looks bad"): the
    // seated and standing bench figures do not hold up at that range, so the director never cuts to them.
    // (never out of his own mask: he looks down at the puck under him, and the men who skate up to him cover the rest)
    const freezeShot = bag(['goalie'] as const)
    const goalFirst = bag(['scorer', 'goalie', 'scorer'] as const)
    const goalSecond = bag(CROWD_SHOT ? ['crowd', 'goalie'] as const : ['goalie', 'scorer'] as const)
    const put = (from: number, to: number, view: DirectorView, why: string, live = false): void => {
      if (to - from < 1.4 || out.some((s) => from < s.to && to > s.from)) return
      out.push({ from, to, view, why, live })
    }
    const drawLook = bag(['low', 'side'] as const)
    for (const st of g.stops) {
      // calm and normal: every draw close enough to see who is out for it (their names go up under it); it is taken
      // first, so nothing else in the stoppage runs into it
      if (!P.liveCuts) {
        const d = st.draw
        const at = { end: (d.x < 0 ? -1 : 1) as End, x: d.x, z: d.z }
        // (not while a fight is still being seen to, and not with too little of the set on the tape: a period's opening draw)
        // (after a penalty that plays through uncut, half a second later: the time is the man's going to the box)
        const whole = st.pens.length > 0 && !st.fight && st.to - st.from < PENALTY_SHOWN_S + BEFORE_DROP_S + 3
        const from = Math.max(st.from + 2, st.to - (whole ? DRAW_SHOT.to + 4.1 : DRAW_SHOT.from))
        const to = st.to - DRAW_SHOT.to
        const busy = g.fights.some((q) => from < q.to && to > q.from)
        if (to - from >= 2 && !busy) {
          // (from the end only when no winger's back is in the foreground of it)
          const side = clearSide(d.x, d.z, [0.3, 0.6, 0.97].flatMap((u) => this.menAt(from + (to - from) * u)), 1 / 3)
          const low = Math.abs(d.x) >= 40 && drawLook() === 'low' && side.cost < 0.7
          put(from, to, low ? { cam: 'lowDot', ...at, along: side.along } : { cam: 'sideDot', ...at, along: pastLinesman(d.x, d.z, this.menAt(st.to - 0.6)) }, low ? 'faceoff: low, from the end' : 'faceoff: down on the dot')
        }
      }
      if (st.fight || st.why === 'periodEnd') continue
      const goal = st.why === 'goal' ? g.goals.find((q) => Math.abs(q.t - st.from) < 0.5) : undefined
      const penalty = st.pens[0]
      const stopBy = st.to - (P.liveCuts ? 2 : DRAW_SHOT.from)
      if (goal) this.goalShots(st, goal, P, out, goalFirst(), goalSecond(), put)
      else if (penalty) {
        const until = P.liveCuts ? stopBy : Math.min(st.to - DRAW_SHOT.to - 4.1 - 1e-6, st.from + PENALTY_SHOWN_S)
        // (all of the referee's signal, before the man himself or a replay)
        const signed = penalty.signed
        // (a replay's wipe comes in over him: the next shot flashed up under it; the man still gets his 2.4 s)
        const wiped = this.replays.some((r) => Math.abs(r.whistleAt - st.from) < 0.5) ? Math.max(0, Math.min(WIPE_COVER_S, until - 2.4 - 1e-3 - signed)) : 0
        const b = Math.min(signed + wiped, stopBy)
        // (from outside: out of his own helmet the raised arm covered the lens, and the shot was cut away after 0.3 s)
        // (never on the whistle: first the foul itself, FOUL_SHOWN_S)
        put(penalty.cutAt, b, { cam: 'man', end: 1, x: 0, z: 0, who: REF_EYES }, 'penalty: the referee\'s arm and signal')
        // (a second or two of nothing before the draw's shot: he is held until it)
        const played = st.to - st.from < PENALTY_SHOWN_S + BEFORE_DROP_S + 3
        const last = played ? until : Math.min(until, stopBy)
        const drawAt = st.to - (played ? DRAW_SHOT.to + 4.1 : DRAW_SHOT.from) - 1e-6
        put(b, !P.liveCuts && drawAt > last && drawAt - last < 2.5 ? drawAt : last, { cam: 'boxDoor', end: 1, x: 0, z: 0, who: penalty.player, face: true }, 'penalty: him going to the box')
      } else if (!st.scrum && rnd() < P.whistles) {
        // (a beat on the whistle itself first)
        const a = st.from + 0.45
        const b = Math.min(st.from + WHISTLE_SHOWN_S, stopBy)
        const side: Side = st.side ?? (rnd() < 0.5 ? 'home' : 'away')
        const other: Side = side === 'home' ? 'away' : 'home'
        if (st.why === 'goalieFreeze') {
          const k = freezeShot()
          const end = Math.sign(this.puckX(st.from)) as End
          const keeper = g.goalieAt(end || 1, st.from)
          if (k === 'goalie' && keeper) put(a, b, { cam: 'man', end: end || 1, x: 0, z: 0, who: keeper }, 'frozen: the goalie')
          else if (keeper) put(a, b, { cam: 'man', end: end || 1, x: 0, z: 0, who: keeper }, 'frozen: the goalie')
          void other
        } else {
          // (other whistles stay on the game camera: the cut used to be the bench or the coach)
          const line = st.why === 'icing' || st.why.startsWith('offside')
          const him = this.faceFor(st.from, a, b)
          // (no face to show: the wide shot, not the linesman standing there)
          if (him) put(a, b, { cam: 'man', end: 1, x: 0, z: 0, who: him, face: true }, `${line ? (st.why === 'icing' ? 'icing' : 'offside') : 'whistle'}: the man who had it`)
          void side
        }
      }
      // the drop
      if (!P.liveCuts) continue
      const from = Math.max(st.from + WHISTLE_SHOWN_S, st.to - BEFORE_DROP_S)
      if (penalty && !goal) {
        const s: Side = st.side ?? 'home'
        put(from, st.to - 1.7, { cam: 'box', side: s, who: penalty.player }, 'penalty: the man in the box')
      } else if (rnd() < P.draws) {
        const d = st.draw
        // (out of it before anybody shoots off the draw)
        const k = drawShot()
        const spot = { end: (d.x < 0 ? -1 : 1) as End, x: d.x, z: d.z }
        // it stays on through the drop for as long as the loose puck is still in it
        const pose = k === 'low' ? lowDotPose(d.x, d.z) : k === 'side' ? sideDotPose(d.x, d.z) : null
        let to = st.to
        while (to < st.to + 0.9) {
          const q = this.tl.sampleAt(to + 0.15)
          if (!q) break
          const x = normXtoWorld(q.puck.x)
          const z = normYtoWorld(q.puck.y)
          const n = pose && projectNdc(pose, ASPECTS[0], x, 0.1, z)
          if (n ? !n.front || Math.abs(n.x) > HOLD || Math.abs(n.y) > HOLD : Math.hypot(x - d.x, z - d.z) > 9) break
          to += 0.1
        }
        if (!P.liveCuts || to < st.to + 0.35 || !this.clear(to)) to = st.to - 0.6
        const live = to > st.to
        if (k === 'linesman') put(from, to, helmet(LINESMAN_EYES), 'faceoff: the linesman\'s eyes', live)
        else put(from, to, { cam: k === 'low' ? 'lowDot' : 'sideDot', ...spot }, k === 'low' ? 'faceoff: low, from the end' : 'faceoff: down on the dot', live)
      }
    }

    this.endLooks(out, P)

    // ── pushes: the broadcast camera closer in, never a cut ─────────────────
    const push = (from: number, to: number, k: number, why: string): void => {
      // it fills what is left between the cuts
      let a = from
      for (const s of [...out].sort((p, q) => p.from - q.from)) {
        if (s.to <= a || s.from >= to) continue
        if (s.from - a >= MIN_S) out.push({ from: a, to: s.from, view: { cam: 'push', push: k }, why, live: true })
        a = s.to
      }
      if (to - a >= MIN_S) out.push({ from: a, to, view: { cam: 'push', push: k }, why, live: true })
    }
    // (a spell in one end is not a step in: `press` closes slowly as it builds)
    if (this.pace !== 'calm') for (const h of g.hits) push(h.t - 1.3, h.t + 2.2, 0.85, 'big hit: closer')
    return out.filter((s) => s.to > s.from).sort((a, b) => a.from - b.from)
  }

  // ── the high view from the end ────────────────────────────────────────────

  /** The skater with the puck on his stick at `t` and his side; a goalie holding it is nobody's play. */
  private onPuck(t: number): { who: string; side: Side; goalie: boolean } | null {
    const s = this.tl.sampleAt(t)
    const who = s?.carrier as string | null | undefined
    if (!s || !who) return null
    if (this.goalies.has(who)) return { who, side: who === (s.homeGoalieId as string | undefined) ? 'home' : 'away', goalie: true }
    return { who, side: s.homeIds?.some((q) => (q as string | undefined) === who) ? 'home' : 'away', goalie: false }
  }

  /** A quiet moment to cut on: one man of `side` has had the puck and keeps it, nobody is being hit, no shot is near. */
  private settled(t: number, side: Side): boolean {
    const a = this.onPuck(t)
    if (!a || a.goalie || a.side !== side || !this.clear(t)) return false
    if (this.onPuck(t - 0.2)?.who !== a.who || this.onPuck(t + 0.3)?.who !== a.who) return false
    return !this.game.hits.some((h) => Math.abs(h.t - t) < 0.6)
  }

  /**
   * How long the play at `end` stays there from `from` on, `most` s at the longest: till just before the puck comes out over the
   * blue line, till the other side has had it a second (the breakout belongs to the side view), or into the whistle.
   * `draw`: a draw is nobody's yet, so only the puck coming out ends it.
   */
  private staysAt(end: End, side: Side, from: number, most: number, draw = false): number {
    const stop = this.game.stops.find((q) => q.from > from)
    let last = from
    let inside = false
    for (let t = from; t <= from + most; t += 0.1) {
      if (stop && t >= stop.from) return stop.from + 1.2
      const x = this.puckX(t) * end
      if (x > READ.blue + 4) inside = true
      else if (inside && x < READ.blue + 1) return t - END_LOOK.leaveS
      const c = this.onPuck(t)
      if (draw || c?.side === side || c?.goalie) last = t
      else if (c ? t - last > END_LOOK.lostS : t - last > 3) return last + END_LOOK.lostS
    }
    return from + most
  }

  /**
   * Several times a period, from high over the end the play is at (always that end: the net at the bottom of the picture, the
   * attack coming down it, so it is plain at once who is shooting where): a clear rush met from behind the net it goes to, a
   * power play set up, a shot from the point with men in front, a long cycle, and now and then a draw in the zone. Cut in while
   * one man has the puck, out before it leaves the zone. Between two of them there is home and another kind of cut, never the
   * same reason twice running; which ones are taken is up to the dice, so that no one can tell when it comes.
   */
  private endLooks(out: DirectorShot[], P: PaceNumbers): void {
    const g = this.game
    const rnd = mulberry32(g.seed ^ 0x2f6b1d37)
    const L = END_LOOK
    const cands: EndCand[] = []
    for (const r of g.rushes) {
      if (r.def > 1 || (r.def === 1 && r.att < 2)) continue
      cands.push({ kind: 'rush', end: r.end, side: r.side, from: r.from - 1.5, last: r.from + 0.5, min: L.shortS, max: 11, why: r.def === 0 ? 'breakaway: from over the net he is going to' : '2 on 1: from over the net they are going to' })
    }
    for (const s of g.spells) {
      const len = s.to - s.from
      const at = { end: s.end, side: s.side, from: s.from + 2.5, last: s.to - L.leastS + 1.2, min: L.leastS }
      if (s.pp && len >= 7) cands.push({ ...at, kind: 'power play', max: 14, why: 'power play set up: from the end' })
      else if (!s.pp && len >= L.cycleS) cands.push({ ...at, kind: 'cycle', max: 11, why: 'a long spell in the zone: from the end' })
      if (s.pp) continue
      for (const sh of s.shots) {
        const now = this.tl.sampleAt(sh.t)
        const him = now ? readAt(now).man(sh.by) : null
        if (!him || sh.side !== s.side) continue
        const x = him.x * s.end
        const front = this.menAt(sh.t).filter((m) => m.x * s.end > 72 && Math.abs(m.z) < 12).length
        if (x < L.pointFt[0] || x > L.pointFt[1] || front < 3) continue
        cands.push({ kind: 'point', end: s.end, side: s.side, from: Math.max(s.from + 1.5, sh.t - 7), last: sh.t - CUT_PRE_S - 0.05, min: L.leastS, max: 11, why: 'the point has it, men in front: from the end' })
      }
    }
    for (const st of g.stops) {
      const d = st.draw
      if (Math.abs(d.x) < 40) continue
      // (it follows straight on from the draw's close shot: the drop itself is seen from the end)
      const from = st.to - DRAW_SHOT.to
      if (!out.some((s) => s.why.startsWith('faceoff') && Math.abs(s.to - from) < 1e-6)) continue
      const end = (d.x < 0 ? -1 : 1) as End
      const keeper = g.goalieAt(end, st.to)
      const own = keeper && (this.tl.sampleAt(st.to)?.homeGoalieId as string | undefined) === keeper ? 'home' : 'away'
      if (keeper) cands.push({ kind: 'draw', end, side: own === 'home' ? 'away' : 'home', from, last: from, min: L.shortS, max: 10, why: 'a draw in the zone: from the end' })
    }

    const periodOf = (t: number): number => g.stops.reduce((n, s) => n + (s.why === 'periodEnd' && s.to <= t + 1 ? 1 : 0), 0)
    const quota = new Map<number, number>()
    const live = g.duration - g.stops.reduce((n, s) => n + s.to - s.from, 0)
    const looks: Array<{ from: number; to: number; kind: EndKind; period: number }> = []
    // (lively cuts live play for a man's eyes as well: a look from the end takes the place of those near it, or there was no room for it)
    const cuts = out.filter((s) => s.view.cam !== 'push' && !(P.liveCuts && s.live))
    const order = cands.map((c) => ({ c, k: END_WANT[c.kind].want + rnd() })).sort((a, b) => b.k - a.k)
    // (the periods take turns: one left for last had nothing but the two reasons its neighbours' looks already had, and got none)
    const queues = new Map<number, typeof order>()
    for (const o of order) {
      const p = periodOf(o.c.from)
      queues.set(p, [...(queues.get(p) ?? []), o])
    }
    const turns = [...queues].sort((a, b) => a[0] - b[0]).map(([period, q]) => ({ period, q }))
    const found = new Map<EndCand, { from: number; to: number } | null>()
    let again: typeof order = []
    const take = (period: number, c: EndCand): boolean => {
      if (!quota.has(period)) quota.set(period, P.ends.per + (rnd() < 0.5 ? 1 : 0))
      const mine = looks.filter((q) => q.period === period)
      if (mine.length >= quota.get(period)! || mine.filter((q) => q.kind === c.kind).length >= END_WANT[c.kind].most + (P.liveCuts ? 2 : 0)) return false
      if (!found.has(c)) found.set(c, this.endLook(c, Math.max(c.min, c.max * (0.7 + 0.3 * rnd()))))
      const got = found.get(c)
      if (!got) return false
      const { from, to } = got
      if (looks.reduce((n, q) => n + q.to - q.from, to - from) > P.ends.most * live) return false
      if (cuts.some((s) => from < s.to - 1e-6 && to > s.from + 1e-6) || g.fights.some((q) => from < q.to && to > q.from)) return false
      if (cuts.some((s) => s.live && from < s.to + P.rest && to > s.from - P.rest)) return false
      const goes = P.liveCuts ? out.filter((s) => s.live && s.view.cam !== 'endzone' && s.view.cam !== 'push' && from < s.to + P.rest && to > s.from - P.rest) : []
      const others = out.filter((s) => s.view.cam !== 'push' && s.view.cam !== 'endzone' && !goes.includes(s))
      // (something else has been cut to between any two, and home has been on)
      const row = [...looks, { from, to, kind: c.kind, period }].sort((a, b) => a.from - b.from)
      if (row.some((b, i) => {
        const a = row[i - 1]
        return a && (a.kind === b.kind || b.from - a.to < P.ends.rest || !others.some((s) => s.from >= a.to - 1e-6 && s.to <= b.from + 1e-6))
      })) { again.push({ c, k: 0 }); return false }
      for (const s of goes) out.splice(out.indexOf(s), 1)
      looks.push({ from, to, kind: c.kind, period })
      out.push({ from, to, view: { cam: 'endzone', end: c.end, x: 0, z: 0 }, why: c.why, live: true })
      return true
    }
    // (one refused for its neighbours is asked again once another reason has come between them)
    for (let had = -1; had < looks.length; ) {
      had = looks.length
      while (turns.some((t) => t.q.length)) for (const t of turns) while (t.q.length && !take(t.period, t.q.shift()!.c)) { /* the next one in line */ }
      for (const t of turns) t.q = again.filter((o) => periodOf(o.c.from) === t.period)
      again = []
    }
  }

  /** Whether the puck, once in the zone at `end`, comes out over the blue line between `from` and `to`. */
  private comesOut(end: End, from: number, to: number): boolean {
    let inside = false
    for (let t = from; t < to; t += 0.1) {
      const x = this.puckX(t) * end
      if (x > READ.blue + 4) inside = true
      else if (inside && x < READ.blue + 0.5) return true
    }
    return false
  }

  /** The first settled moment this look can be cut to and held from, and how long it is held; null = none. */
  private endLook(c: EndCand, max: number): { from: number; to: number } | null {
    const g = this.game
    const draw = c.kind === 'draw'
    const view: DirectorView = { cam: 'endzone', end: c.end, x: 0, z: 0 }
    for (let a = c.from; a <= c.last + 1e-6; a += 0.1) {
      if (draw ? !this.clear(a) : !this.settled(a, c.side) || g.stops.some((q) => a > q.from - 1 && a < q.to + END_LOOK.homeS)) continue
      const x = this.puckX(a) * c.end
      if (c.kind === 'rush' ? x < -45 : x < READ.blue + 3) continue
      const stays = this.staysAt(c.end, c.side, a, max + 4, draw)
      if (stays - a < c.min) { if (draw) return null; a = Math.max(a, stays - 0.2); continue }
      // (its time is up as somebody winds up: it stays for the shot)
      let end = Math.min(stays, a + max)
      while (end < stays && !this.clear(end)) end = Math.min(stays, end + 0.1)
      const f = this.fit(view, a, end, c.min - 1)
      if (!f || f.from - a > 1e-6) { a += 0.3; continue }
      let to = f.to
      // (into the whistle, not out of it and then a whistle; what comes after a penalty or a fight has its own shot from the first moment)
      const stop = g.stops.find((q) => q.from > a && q.from < to + 1)
      // (the puck comes out just before the whistle: home is on a second before it, and the look does not wait for it)
      if (stop && this.comesOut(c.end, a, stop.from)) to = Math.min(to, stop.from - 1)
      else if (stop) to = stop.from + (stop.why === 'goal' ? 1.11 : stop.pens.length ? foulBeat(stop) : stop.fight || stop.why === 'periodEnd' ? 0 : Math.min(0.4, Math.max(0, stop.to - stop.from)))
      if (to - a >= c.min) return { from: a, to }
    }
    return null
  }

  /** When the tape has the scorer skating along his own bench, right at the boards, and which way; null = not long enough to show. */
  private benchRide(goal: { t: number; scorer: string; side: Side }): { from: number; to: number; dir: 1 | -1 } | null {
    const R = BENCH_RIDE
    const at = (t: number): { x: number; z: number } | null => {
      const s = this.tl.sampleAt(t)
      const i = s?.[goal.side === 'home' ? 'homeIds' : 'awayIds']?.findIndex((q) => (q as string | undefined) === goal.scorer) ?? -1
      const p = i >= 0 ? s![goal.side][i] : undefined
      return p ? { x: normXtoWorld(p.x), z: normYtoWorld(p.y) } : null
    }
    let from = -1
    let to = -1
    let dir: 1 | -1 = 1
    for (let t = goal.t + R.from; t <= goal.t + R.to; t += 0.1) {
      const a = at(t)
      const b = at(t + 0.1)
      const vx = a && b ? (b.x - a.x) * 10 : 0
      const on = a && b && a.z > RINK_HALF_W - R.boardsFt && Math.abs(a.x - R.behindFt * Math.sign(vx) - BENCH_CX[goal.side]) < R.alongFt && Math.abs(vx) > 4 && Math.abs(vx) > 2 * Math.abs(b.z - a.z) * 10
      if (!on || (a && b && this.rideBlocked(t, goal.scorer, a, vx > 0 ? 1 : -1))) {
        if (from >= 0) break
        continue
      }
      if (from < 0) { from = t; dir = vx > 0 ? 1 : -1 }
      to = t
    }
    return to - from >= R.minS ? { from, to, dir } : null
  }

  /** How good a place there is by his bench to see the scorer's face from as he skates home (comingStand's cost). */
  private homeward(goal: { t: number; scorer: string; side: Side }, from: number): number {
    const t0 = goal.t + from
    const now = this.tl.sampleAt(t0)
    const him = now?.[goal.side === 'home' ? 'homeIds' : 'awayIds']?.findIndex((q) => (q as string | undefined) === goal.scorer) ?? -1
    if (!now || him < 0) return Infinity
    const own = goal.side === 'home' ? him : now.home.length + him
    const later = LATER_S.map((s) => this.menAt(t0 + s))
    const men = this.menAt(t0).map((m, i): Mover => (later.every((l) => l[i]) ? { ...m, later: later.map((l) => l[i]!) } : m))
    return comingStand(men[own]!, men.filter((_, i) => i !== own)).cost
  }

  /** Somebody comes within a glove's reach of the scorer meanwhile (from..to seconds after the goal): no picture from his helmet. */
  private crowded(goal: { t: number; scorer: string; side: Side }, from: number, to: number): boolean {
    for (let t = goal.t + from; t <= goal.t + to; t += 0.2) {
      const s = this.tl.sampleAt(t)
      const i = s?.[goal.side === 'home' ? 'homeIds' : 'awayIds']?.findIndex((q) => (q as string | undefined) === goal.scorer) ?? -1
      const a = i >= 0 ? s![goal.side][i] : undefined
      if (!s || !a) return true
      for (const side of ['home', 'away'] as const) {
        if (s[side].some((p, k) => !(side === goal.side && k === i) && Math.hypot(normXtoWorld(p.x - a.x), normYtoWorld(p.y - a.y)) < 6)) return true
      }
    }
    return false
  }

  /** Somebody stands between the ride's camera and the scorer (or in the lens). */
  private rideBlocked(t: number, scorer: string, a: { x: number; z: number }, dir: 1 | -1): boolean {
    const s = this.tl.sampleAt(t)
    if (!s) return false
    const c = ridePose(a.x, a.z, dir)
    const dx = a.x - c.px
    const dz = a.z - c.pz
    const len2 = dx * dx + dz * dz
    return (['home', 'away'] as const).some((side) => s[side].some((p, i) => {
      if ((s[side === 'home' ? 'homeIds' : 'awayIds']?.[i] as string | undefined) === scorer) return false
      const x = normXtoWorld(p.x) - c.px
      const z = normYtoWorld(p.y) - c.pz
      const k = Math.max(-0.2, Math.min(0.8, (x * dx + z * dz) / len2))
      return Math.hypot(x - k * dx, z - k * dz) < 3
    }))
  }

  /** The skater who last had the puck before `t` (within four seconds). */
  /**
   * Whose face to show on a whistle at `t`: the man who last had the puck if he stays about where he is for the length of the
   * shot (from..to), or else the man of those near him who moves least. Nobody (null) when they are all on their way off.
   */
  private faceFor(t: number, from: number, to: number): string | null {
    const at = (who: string, q: number): { x: number; z: number } | null => {
      const s = this.tl.sampleAt(q)
      for (const side of ['home', 'away'] as const) {
        const i = s?.[side === 'home' ? 'homeIds' : 'awayIds']?.findIndex((k) => (k as string | undefined) === who) ?? -1
        const p = i >= 0 ? s![side][i] : undefined
        if (p) return { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }
      }
      return null
    }
    const moves = (who: string): number => {
      let sum = 0
      let was = at(who, from)
      for (let q = from + 0.2; q <= to + 0.4; q += 0.2) {
        const p = at(who, q)
        if (!p || !was || p.z > 38 || p.z < -30) return Infinity
        sum += Math.hypot(p.x - was.x, p.z - was.z)
        was = p
      }
      return sum
    }
    const him = this.lastOn(t)
    if (him && moves(him) <= FACE_MOVES_FT) return him
    const s = this.tl.sampleAt(t)
    const px = this.puckX(t)
    const near = (['home', 'away'] as const).flatMap((side) => (s?.[side] ?? []).flatMap((p, i) => {
      const who = s![side === 'home' ? 'homeIds' : 'awayIds']?.[i] as string | undefined
      return who && !this.goalies.has(who) && Math.abs(normXtoWorld(p.x) - px) < 45 ? [{ who, ft: moves(who) }] : []
    })).sort((p, q) => p.ft - q.ft)[0]
    return near && near.ft <= FACE_MOVES_FT ? near.who : null
  }

  private menAt(t: number): Array<{ x: number; z: number }> {
    const s = this.tl.sampleAt(t)
    return s ? [...s.home, ...s.away].map((p) => ({ x: normXtoWorld(p.x), z: normYtoWorld(p.y) })) : []
  }

  private lastOn(t: number): string | null {
    for (let q = t; q > t - 4 && q > 0; q -= 0.1) {
      const c = this.tl.sampleAt(q)?.carrier as string | null | undefined
      if (c && !this.goalies.has(c)) return c
    }
    return null
  }

  private puckX(t: number): number {
    const s = this.tl.sampleAt(t)
    return s ? normXtoWorld(s.puck.x) || 1 : 1
  }

  /** After the puck goes in: the renderer's own sequence (the scorer, the huddle, the bench) with a shot or two let into it. */
  private goalShots(st: Stop, goal: ReadGoal, P: PaceNumbers, out: DirectorShot[], a: 'scorer' | 'goalie' | 'bench', b: 'crowd' | 'goalie' | 'bench' | 'scorer', put: (from: number, to: number, view: DirectorView, why: string) => void): void {
    const room = st.to - goal.t
    if (room < 9) return
    const wasHis = out.some((s) => s.view.cam === 'helmet' && s.view.who === goal.scorer && s.to > goal.t)
    // (no bench shot: an away goal, or no goalie to show, falls back to the scorer's eyes)
    const view = (k: 'scorer' | 'goalie' | 'bench' | 'crowd', slot: readonly [number, number]): [DirectorView, string] =>
      k === 'goalie' && goal.goalie ? [{ cam: 'man', end: goal.end, x: 0, z: 0, who: goal.goalie }, 'goal: the beaten goalie']
        : k === 'crowd' ? [{ cam: 'crowd', side: 'home' }, goal.side === 'home' ? 'goal: the crowd' : 'goal: the crowd, beaten']
          // (from the hug to his bench: his face coming at us from the boards there; from the broadcast side it was all backs)
          : slot[0] === GOAL_SHOTS.first && this.homeward(goal, slot[0]) < COMES_HOME ? [{ cam: 'comingHome', end: goal.end, x: 0, z: 0, who: goal.scorer }, 'goal: the scorer, home to his bench']
          : this.crowded(goal, slot[0], slot[1]) ? [{ cam: 'man', end: goal.end, x: 0, z: 0, who: goal.scorer }, 'goal: the scorer']
            : [{ cam: 'helmet', who: goal.scorer }, 'goal: the scorer\'s eyes']
    const first = a === 'scorer' && wasHis ? 'goalie' : a
    const second = b !== first ? b : CROWD_SHOT ? 'crowd' : first === 'scorer' ? 'goalie' : 'scorer'
    // (the renderer's own shot of the scorer runs unbroken through his celebration and the hug, to 5.4 s)
    const [s1, s2, s3] = [GOAL_SHOTS.first, GOAL_SHOTS.second, GOAL_SHOTS.end]
    // (the ride along the bench has its place first; the shot before it runs right up to it: no blip of the wide camera between)
    const third = goal.third === true
    const hatsAt = goal.t + (goal.side === 'home' ? BOWL_SHOT.from : s1)
    const found = BENCH_RIDE.on ? this.benchRide(goal) : null
    const ride = found && third && found.from < hatsAt + MIN_S ? null : found // (the hats come before the ride)
    if (ride) put(ride.from, ride.to, { cam: 'ride', end: goal.end, x: ride.dir, z: 0, who: goal.scorer }, 'goal: along the bench with the scorer')
    if (third) {
      // his third: the hats. At home from the first wave on (the shot up into the crowd is so wide that nobody saw them fall), then him along
      // his bench. With no such ride the hats stay: his eyes on the way off are a picture of the boards.
      put(hatsAt, ride ? ride.from : goal.t + s3, { cam: 'hats', end: goal.end, x: 0, z: 0, ...(goal.side === 'away' ? { along: 1 } : {}) }, 'goal: a hat trick, the hats')
      return
    }
    if (goal.side === 'home') {
      const [from, to] = [goal.t + BOWL_SHOT.from, goal.t + BOWL_SHOT.to]
      put(from, to, { cam: 'bowl', end: goal.end, x: bowlX(goal.end, [0, 0.5, 1].map((u) => this.menAt(from + (to - from) * u))), z: 0, who: goal.scorer }, 'goal: up into the crowd') // (`who`: his name card stays up over it)
    }
    put(goal.t + s1, ride && ride.from < goal.t + s2 + MIN_S ? ride.from : goal.t + s2, ...view(first, [s1, s2]))
    if (P.goalShots > 1) put(goal.t + s2, goal.t + s3, ...view(second, [s2, s3]))
  }
}
