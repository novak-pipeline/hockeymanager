/**
 * Playback model for a watched game (build step #4, the renderer half).
 *
 * Pure + DOM-free so it can be unit-tested: it consumes a `GameStream` (the
 * keystone the engine emits) and turns it into something a renderer can scrub.
 * It indexes the dense `frame` events on an absolute game clock, interpolates
 * skater/puck positions between frames, and reconstructs the running score and
 * period clock at any instant. The renderer never computes hockey — it only
 * reads this.
 */
import type { FrameEvent, GameStream, PlayerId, SkaterSnapshot, XY } from '@domain'
import { isEvent, playAbsT, streamPeriodBases, streamPeriodLengths } from '@domain'

const REGULATION_PERIOD_SECONDS = 1200

/**
 * Sorted list of absolute times at which play stops (whistle or faceoff).
 * Used by sampleAt() to snap the puck rather than lerp it across a stoppage.
 */
type StoppageMark = { absT: number }

/**
 * Absolute elapsed seconds from opening faceoff (periods laid end to end).
 *
 * For regulation periods (1–3) each is exactly 1200 s. For overtime periods
 * (4+) the caller should use the MatchTimeline.periodAbsBase() helper so that
 * the correct per-period length is derived from the stream; this bare function
 * is only accurate for regulation.
 */
export function absTime(period: number, t: number): number {
  return (period - 1) * REGULATION_PERIOD_SECONDS + t
}

/**
 * Absolute clock offset at which each period starts, derived from the stream.
 * Regulation periods are 1200 s each; an overtime period's length comes from
 * the latest event seen inside it, so 3v3 OT (~300 s) and a 20-minute playoff
 * OT both lay end to end correctly without hard-coding either.
 *
 * Shared so every consumer of the stream places an event on the SAME clock the
 * timeline scrubs on — MatchViewer used to assume 1200 s per period, which
 * drifts by minutes once a playoff game reaches a second overtime.
 */
export function periodBases(stream: GameStream): Map<number, number> {
  if (stream.some((e) => e.playT !== undefined)) return streamPeriodBases(stream) // the agent engine: playback bases (W3 S3)
  // Frames first — they define the period the way MatchTimeline sees it. Streams
  // with no positional frames (the quick sim, synthetic test streams) fall back
  // to their other events so the helper still places them.
  const maxT = new Map<number, number>()
  for (const ev of stream) {
    if (ev.type !== 'frame') continue
    const prev = maxT.get(ev.period) ?? 0
    if (ev.t > prev) maxT.set(ev.period, ev.t)
  }
  for (const ev of stream) {
    if (ev.type === 'frame' || maxT.has(ev.period)) continue
    const prev = maxT.get(ev.period) ?? 0
    if (ev.t > prev) maxT.set(ev.period, ev.t)
  }
  const bases = new Map<number, number>()
  let base = 0
  for (const p of [...maxT.keys()].sort((a, b) => a - b)) {
    bases.set(p, base)
    base += p <= 3 ? REGULATION_PERIOD_SECONDS : (maxT.get(p) ?? REGULATION_PERIOD_SECONDS)
  }
  if (!bases.has(1)) bases.set(1, 0)
  return bases
}

export interface PosSnapshot {
  home: XY[]
  away: XY[]
  homeGoalie: XY
  awayGoalie: XY
  puck: XY
  carrier: PlayerId | null
  /** Player IDs at each skater index — parallel to home[]. Undefined in snapshots from older code paths. */
  homeIds?: (PlayerId | undefined)[]
  /** Player IDs at each skater index — parallel to away[]. */
  awayIds?: (PlayerId | undefined)[]
  /** Goalie player ID (home side). */
  homeGoalieId?: PlayerId
  /** Goalie player ID (away side). */
  awayGoalieId?: PlayerId
  /** Puck height above the ice, ft (agent engine; absent = on the ice). */
  puckZ?: number
  /** Body facing per skater index, radians in rink feet (agent engine; absent = infer from travel). */
  homeFacing?: (number | undefined)[]
  awayFacing?: (number | undefined)[]
  /** The goalies' chest facing, radians in rink feet (agent engine since 2026-12-07; absent = face the puck). */
  homeGoalieFacing?: number
  awayGoalieFacing?: number
  /** The agent engine's job per skater index (W3: "puck", "chase", "mark:<id>"…; absent = not emitted). */
  homeJobs?: (string | undefined)[]
  awayJobs?: (string | undefined)[]
  /** W3 S7: the sim's camera focus (where the play is about to be), normalized; live play only. */
  focus?: XY
}

export interface ClockLabel {
  period: number
  /** "MM:SS" counting down within the period. */
  text: string
}

interface Indexed {
  absT: number
  frame: FrameEvent
}

interface ScoreMark {
  absT: number
  home: boolean
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f
}

function lerpXY(a: XY, b: XY, f: number): XY {
  return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) }
}

/** Keep an interpolated point on the sheet (a spline may overshoot a corner). */
function clampRink(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v
}

/**
 * Catmull-Rom through p1 → p2, using p0 and p3 as tangent hints.
 *
 * WHY (playtest C2, "2× is laggy"): the engine emits one positional frame every
 * 0.25 s, and straight-line interpolation between consecutive frames means the
 * skaters change direction at every frame boundary. At 1× that's 4 kinks a
 * second across 15 rendered frames each and the eye never sees it; the 2× nudge
 * runs open play at 4× and whistle-to-faceoff dead time at 10×, which is 16–40
 * kinks a second over as little as 1.5 rendered frames per engine frame. The
 * profile (docs/perf/2d-match-cpu-profile.txt) shows the frame pipeline idle at
 * both speeds — the judder is the polyline, not the frame rate. A spline curves
 * through the same control points, so fast playback reads as motion instead of
 * a stutter, and it costs a few multiplies on a thread that is 84% idle.
 *
 * The curve passes exactly through p1 at f=0 and p2 at f=1, so every position
 * the engine actually stated is still rendered verbatim.
 */
function splineXY(p0: XY, p1: XY, p2: XY, p3: XY, f: number, gaps: Gaps): XY {
  // Catmull-Rom on the frames' REAL times. The engine adds a frame at a catch, a hit and a release, 0.05 s from the next one: taken as evenly
  // spaced, every man on the ice slowed to three fifths of his speed on one side of it and shot ahead at up to three times it on the other
  // (Max, 2026-12-25: the lurch; a man at a steady 20 ft/s drawn 10 to 21 in 0.13 s). His speed at a frame is what the steps on both sides
  // of it say, the shorter step more; with even gaps this is the uniform curve to the last digit that matters.
  const [g0, g, g1] = gaps
  const f2 = f * f, f3 = f2 * f
  const c = (a: number, b: number, cc: number, d: number): number => {
    const mid = (cc - b) / g
    const vb = g0 > 0 ? (((b - a) / g0) * g + mid * g0) / (g0 + g) : mid
    const vc = g1 > 0 ? (mid * g1 + ((d - cc) / g1) * g) / (g + g1) : mid
    return (2 * f3 - 3 * f2 + 1) * b + (f3 - 2 * f2 + f) * g * vb + (3 * f2 - 2 * f3) * cc + (f3 - f2) * g * vc
  }
  return {
    x: clampRink(c(p0.x, p1.x, p2.x, p3.x)),
    y: clampRink(c(p0.y, p1.y, p2.y, p3.y)),
  }
}
/** The times between the four frames of a curve (s): before, across and after the step he is in. */
type Gaps = readonly [number, number, number]

export class MatchTimeline {
  private readonly frames: Indexed[] = []
  private readonly goals: ScoreMark[] = []
  /**
   * Sorted absolute times of whistle + faceoff events.
   * sampleAt() uses this to snap the puck instead of lerping it across a
   * stoppage, which would cause the puck to slide across the ice to the
   * faceoff dot.
   */
  private readonly stoppages: StoppageMark[] = []
  /** Shot / pass releases (absT, who) — the carrier lets go AT the event, not at the next 4 Hz frame. */
  private readonly releases: Array<{ absT: number; by: PlayerId }> = []
  /**
   * Shots released BETWEEN two frames (a one-timer: the pass comes in and the
   * shot goes out inside one 0.25 s span), with the puck's own spot at the
   * release. The frames on either side never state that spot, so the straight
   * line between them cut the corner: the drawn puck turned for the net up to
   * 11.5 ft short of the shooter's stick and the shot left from empty ice
   * (owner, 2026-11: "the puck wasn't even near them when they go into the
   * shooting animation"). sampleAt() runs the puck through it.
   */
  private readonly shotKnots: Array<{ absT: number; x: number; y: number }> = []
  /**
   * Absolute clock offset at the start of each period (1-indexed).
   * Regulation periods are each 1200 s; OT periods (4+) derive their length
   * from the max `t` seen in that period's frames (so 3v3 OT is ~300 s and
   * playoff 20-min OT is ~1200 s, without any hard-coding).
   */
  private readonly periodBase: Map<number, number> = new Map()
  /**
   * Length in seconds of each period, derived from the max frame `t` seen.
   * Falls back to REGULATION_PERIOD_SECONDS for periods with no frames.
   */
  private readonly periodLength: Map<number, number> = new Map()
  /** The official (clock) length of each period: 1200 in regulation, the latest clock in OT. */
  private readonly clockLength: Map<number, number> = new Map()
  /**
   * Dead-puck windows [from, to): a whistle or a goal until the next faceoff
   * (clipped to the period's end). The engine keeps its clock running through
   * celebrations and faceoff staging; the DISPLAYED clock stops, like the
   * real one does at every whistle (F-22). Display-only — nothing here moves
   * an event or a position.
   */
  private readonly deadWindows: Array<{ from: number; to: number }> = []
  readonly duration: number
  readonly isHome: (id: string) => boolean
  readonly homeFinal: number
  readonly awayFinal: number

  /**
   * `before`: a cut of a game: the score its tape starts at (the goals before it are not on it), and how long the period on it is
   * (an overtime's length is otherwise read off its last frame).
   */
  constructor(readonly stream: GameStream, isHomePlayer: (id: PlayerId) => boolean, private readonly before: { home: number; away: number; periodS?: number } = { home: 0, away: 0 }) {
    this.isHome = (id) => isHomePlayer(id as PlayerId)
    // Period bases and lengths on the PLAYBACK timeline (@domain/streamTime):
    // regulation 1200 s and OT from the stream, or the agent engine's playT
    // (its clock stops at whistles, so a period runs longer on screen).
    const bases = streamPeriodBases(stream)
    const lens = streamPeriodLengths(stream, bases)
    for (const p of [...bases.keys()].sort((a, b) => a - b)) {
      if (!stream.some((e) => e.period === p && e.type === 'frame')) continue
      this.periodBase.set(p, bases.get(p)!)
      this.periodLength.set(p, lens.get(p) ?? REGULATION_PERIOD_SECONDS)
      // the period's OFFICIAL length (the clock): 1200 in regulation, the latest clock seen in OT
      let maxClock = 0
      for (const e of stream) if (e.period === p && e.type === 'frame' && e.t > maxClock) maxClock = e.t
      this.clockLength.set(p, p <= 3 ? REGULATION_PERIOD_SECONDS : before.periodS || maxClock || (lens.get(p) ?? REGULATION_PERIOD_SECONDS))
    }
    const at = (ev: GameStream[number]): number => playAbsT(ev, this.periodBase)

    // Second pass: index frames + goals + stoppages with their true absolute times.
    let lastShotEnd = -Infinity
    for (const ev of stream) {
      if (isEvent(ev, 'frame')) {
        this.frames.push({ absT: at(ev), frame: ev })
      } else if (isEvent(ev, 'goal')) {
        this.goals.push({ absT: at(ev), home: isHomePlayer(ev.scorer) })
      } else if (isEvent(ev, 'whistle') || isEvent(ev, 'faceoff')) {
        // Index stoppages so sampleAt() can snap the puck at stoppage boundaries
        // instead of lerping it across the ice to the new faceoff position.
        const st = at(ev)
        // …except the whistle that ENDS a shot (a frozen save, a goal): the puck
        // is still flying into the goalie / the net there, and snapping made
        // every such shot vanish off the blade and appear at the net (W2, VT3).
        if (isEvent(ev, 'faceoff') || st - lastShotEnd > 0.3) this.stoppages.push({ absT: st })
      }
      if (isEvent(ev, 'shot') || isEvent(ev, 'missedShot')) {
        this.releases.push({ absT: at(ev), by: ev.shooter })
        // (a tip is stamped at the point shot, with the tipper's spot: the puck is not there yet)
        if (ev.shotType !== 'tip') this.shotKnots.push({ absT: at(ev), ...(ev.drawnFrom ?? ev.from) })
      } else if (isEvent(ev, 'pass')) {
        this.releases.push({ absT: at(ev), by: ev.from })
      }
      if (isEvent(ev, 'save') || isEvent(ev, 'goal')) {
        lastShotEnd = at(ev)
      }
    }
    // stoppages are already in stream order (ascending absT)

    // Dead windows: every whistle / goal opens one; the next faceoff closes it.
    const marks: Array<{ absT: number; open: boolean; period: number }> = []
    for (const ev of stream) {
      const open = isEvent(ev, 'whistle') || isEvent(ev, 'goal')
      if (!open && !isEvent(ev, 'faceoff')) continue
      marks.push({ absT: at(ev), open, period: ev.period })
    }
    marks.sort((x, y) => x.absT - y.absT || (x.open === y.open ? 0 : x.open ? -1 : 1))
    let openAt: { absT: number; period: number } | null = null
    for (const m of marks) {
      if (m.open) {
        if (!openAt) openAt = m
        continue
      }
      if (openAt) {
        const pEnd = (this.periodBase.get(openAt.period) ?? 0) + (this.periodLength.get(openAt.period) ?? REGULATION_PERIOD_SECONDS)
        const to = Math.min(m.absT, pEnd)
        if (to > openAt.absT) this.deadWindows.push({ from: openAt.absT, to })
        openAt = null
      }
    }
    this.duration = this.frames.length ? this.frames[this.frames.length - 1].absT : 0
    // A goal in the last instant of the game (after the final 4 Hz frame) still
    // happens before the end: the timeline runs until it.
    for (const g of this.goals) if (g.absT > this.duration) this.duration = g.absT
    let h = before.home
    let a = before.away
    for (const g of this.goals) g.home ? h++ : a++
    this.homeFinal = h
    this.awayFinal = a
  }

  /** Index of the last frame at or before `absT` (binary search). */
  private frameIndexAt(absT: number): number {
    const f = this.frames
    if (f.length === 0) return -1
    let lo = 0
    let hi = f.length - 1
    if (absT <= f[0].absT) return 0
    if (absT >= f[hi].absT) return hi
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (f[mid].absT <= absT) lo = mid
      else hi = mid - 1
    }
    return lo
  }

  /** Interpolated positions at an absolute time. */
  /** Did `carrier` release the puck (shot / pass) in [fromT, absT]? (W2: the puck
   *  leaves the blade at the release, so a 4 Hz frame can't keep it stuck there
   *  for up to 0.25 s and then teleport it — "shots happen instantly".) */
  private releasedBy(carrier: PlayerId | null, fromT: number, absT: number): boolean {
    if (carrier === null) return false
    const r = this.releases
    let lo = 0
    let hi = r.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (r[mid]!.absT < fromT - 1e-6) lo = mid + 1
      else hi = mid
    }
    for (let k = lo; k < r.length && r[k]!.absT <= absT + 1e-6; k++) if (r[k]!.by === carrier) return true
    return false
  }

  /** The seconds after a period's horn, worked out by whoever shows them (render3d/hornLook.ts), in place of the next period's opening. */
  private after: { from: number; at: (u: number) => PosSnapshot } | null = null
  setAfter(after: { from: number; at: (u: number) => PosSnapshot } | null): void {
    this.after = after
  }

  sampleAt(absT: number): PosSnapshot | null {
    if (this.after && absT >= this.after.from) return this.after.at(absT - this.after.from)
    const i = this.frameIndexAt(absT)
    if (i < 0) return null
    const a = this.frames[i].frame
    const next = this.frames[i + 1]
    if (!next) return snapshotOf(a)
    const b = next.frame
    // A period's last frame holds until the horn (W3 S9b, the exit period's
    // VT8 / VT20 reds): blending it into the next period's opening frame slid
    // the line on the ice toward the opening draw, handed the rigs to the next
    // period's men mid-ice and drew the puck 94 ft in one frame - the two
    // frames are different pieces of hockey with an intermission between.
    if (b.period !== a.period || a.shootout?.side !== b.shootout?.side || a.shootout?.round !== b.shootout?.round) return snapshotOf(a)
    const frameAT = this.frames[i].absT
    const frameBT = next.absT
    const span = frameBT - frameAT
    const f = span > 0 ? (absT - frameAT) / span : 0

    // Puck snap: if a whistle or faceoff falls strictly between the two
    // bracketing frames, the puck has been reset to a new faceoff position.
    // Instead of lerping it across the ice (visible slide), we use frame A's
    // puck position for absT before the stoppage, and frame B's position after.
    // Skaters continue to ease normally — only the puck snaps.
    const stoppageT = this.firstStoppageBetween(frameAT, frameBT)

    // Tangent frames for the spline. A stoppage anywhere in the four-frame
    // window means the positions on the far side belong to a different piece of
    // play (the teams are skating to a faceoff dot), so we fall back to the
    // straight line there rather than curving between two unrelated states.
    const prev = this.frames[i - 1]?.frame
    const after = this.frames[i + 2]?.frame
    const smooth =
      prev !== undefined &&
      after !== undefined && !a.shootout && !after.shootout &&
      stoppageT === null &&
      this.firstStoppageBetween(this.frames[i - 1].absT, frameAT) === null &&
      this.firstStoppageBetween(frameBT, this.frames[i + 2].absT) === null

    const gaps: Gaps = smooth && span > 0 ? [frameAT - this.frames[i - 1].absT, span, this.frames[i + 2].absT - frameBT] : [1, 1, 1]

    // The puck is drawn on the straight line between frames, not the spline
    // (W3 S8, reel S7 VT20): it travels in straight lines between contacts,
    // and a spline through a release (slow on the blade, then fast) eased in
    // and caught up - the drawn puck sped up ~12 ft/s over the frames after a
    // pass or a rim, faster than the sim's ever went - and bulged round a
    // corner 1 ft outside the boards. A chord between two points on the sheet
    // stays on it (the rink is convex) and never outruns the sim's puck.
    // ...and through a shot released inside the span: into the release spot at
    // the pace it arrived, out of it at the shot's (the two legs the sim played).
    const knot = stoppageT === null ? this.shotKnotBetween(frameAT, frameBT, a.puck, b.puck) : null
    const puck = stoppageT !== null
      ? (absT < stoppageT ? { ...a.puck } : { ...b.puck })
      : knot !== null
        ? (absT < knot.absT
          ? lerpXY(a.puck, knot, (absT - frameAT) / (knot.absT - frameAT))
          : lerpXY(knot, b.puck, (absT - knot.absT) / (frameBT - knot.absT)))
        : lerpXY(a.puck, b.puck, f)

    // For player IDs use the dominant frame (same side-selection as carrier/blendOne).
    // Across a stoppage the side is chosen by the stoppage, not the half-way mark
    // (owner reel 2026-11, VT8: a stoppage change at the penalty whistle took four
    // men off the ice in the last live frames before the whistle, so the renderer
    // read them as gone in live play and dropped them mid-ice instead of walking
    // them to the bench in the dead time).
    const useB = stoppageT !== null ? absT >= stoppageT : f >= 0.5
    const dom = useB ? b : a
    return {
      home: blend(a.home, b.home, f, gaps, smooth ? prev!.home : undefined, smooth ? after!.home : undefined, useB),
      away: blend(a.away, b.away, f, gaps, smooth ? prev!.away : undefined, smooth ? after!.away : undefined, useB),
      homeGoalie: blendOne(a.homeGoalie, b.homeGoalie, f, gaps, smooth ? prev!.homeGoalie : undefined, smooth ? after!.homeGoalie : undefined),
      awayGoalie: blendOne(a.awayGoalie, b.awayGoalie, f, gaps, smooth ? prev!.awayGoalie : undefined, smooth ? after!.awayGoalie : undefined),
      puck,
      carrier: this.releasedBy(dom.puckCarrier, frameAT, absT) || leftHim(a, b) ? null : dom.puckCarrier,
      homeIds: dom.home.map((s) => s.player),
      awayIds: dom.away.map((s) => s.player),
      homeGoalieId: dom.homeGoalie.player,
      awayGoalieId: dom.awayGoalie.player,
      ...(a.puckZ !== undefined || b.puckZ !== undefined
        ? {
          puckZ: stoppageT !== null ? (absT < stoppageT ? a.puckZ ?? 0 : b.puckZ ?? 0)
            // (a shot released inside the span leaves the blade on the ice and climbs from there: WORK-QUEUE W)
            : knot !== null
              ? (absT < knot.absT ? (a.puckZ ?? 0) * (1 - (absT - frameAT) / (knot.absT - frameAT)) : ((b.puckZ ?? 0) * (absT - knot.absT)) / (frameBT - knot.absT))
              : (a.puckZ ?? 0) + ((b.puckZ ?? 0) - (a.puckZ ?? 0)) * f
        }
        : {}),
      ...(dom.home.some((s) => s.facing !== undefined) ? { homeFacing: blendFacing(a.home, b.home, f), awayFacing: blendFacing(a.away, b.away, f) } : {}),
      ...(dom.homeGoalie.facing !== undefined && dom.awayGoalie.facing !== undefined
        ? { homeGoalieFacing: blendFacing([a.homeGoalie], [b.homeGoalie], f)[0] ?? dom.homeGoalie.facing, awayGoalieFacing: blendFacing([a.awayGoalie], [b.awayGoalie], f)[0] ?? dom.awayGoalie.facing }
        : {}),
      ...jobsOf(dom),
      ...focusOf(a, b, f, stoppageT),
    }
  }

  /**
   * The shot released strictly inside (frameAT, frameBT), if the frames agree
   * the puck was at its release spot: both legs (frame A → the spot, the spot →
   * frame B) within what a puck can cover. A spot the puck could not have been
   * at (another engine's stream, an event stamped away from the puck) is left
   * out and the span stays a straight line.
   */
  private shotKnotBetween(frameAT: number, frameBT: number, pa: XY, pb: XY): { absT: number; x: number; y: number } | null {
    const s = this.shotKnots
    let lo = 0
    let hi = s.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (s[mid]!.absT < frameAT + KNOT_EDGE_S) lo = mid + 1
      else hi = mid
    }
    const k = s[lo]
    if (k === undefined || k.absT > frameBT - KNOT_EDGE_S) return null
    const ft = (p: XY, q: XY): number => Math.hypot((p.x - q.x) * 100, (p.y - q.y) * 42.5)
    if (ft(pa, k) > KNOT_MAX_FTS * (k.absT - frameAT) + KNOT_SLACK_FT) return null
    if (ft(k, pb) > KNOT_MAX_FTS * (frameBT - k.absT) + KNOT_SLACK_FT) return null
    return k
  }

  /**
   * Returns the absolute time of the first stoppage strictly between frameAT
   * (exclusive) and frameBT (inclusive), or null if none exists.
   */
  private firstStoppageBetween(frameAT: number, frameBT: number): number | null {
    // Binary search — stoppages are indexed in ascending order, and sampleAt
    // asks this three times per rendered frame.
    const s = this.stoppages
    let lo = 0
    let hi = s.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (s[mid].absT <= frameAT) lo = mid + 1
      else hi = mid
    }
    const first = s[lo]
    return first !== undefined && first.absT <= frameBT ? first.absT : null
  }

  scoreAt(absT: number): { home: number; away: number } {
    let { home, away } = this.before
    for (const g of this.goals) {
      if (g.absT > absT) break
      g.home ? home++ : away++
    }
    return { home, away }
  }

  /**
   * The clock a viewer should SEE at `absT`: the game clock, frozen from a
   * whistle (or goal) until the next faceoff. At the drop it resumes on the
   * engine's clock.
   */
  displayClockAt(absT: number): ClockLabel {
    const w = this.deadWindows
    let lo = 0
    let hi = w.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (w[mid]!.from <= absT) lo = mid + 1
      else hi = mid
    }
    const win = w[lo - 1]
    return win && absT < win.to ? this.clockAt(win.from) : this.clockAt(absT)
  }

  clockAt(absT: number): ClockLabel {
    // Walk periods in ascending order, find which one this absT falls in.
    const sortedPeriods = [...this.periodBase.keys()].sort((a, b) => a - b)
    let period = 1
    let periodStart = 0
    let periodLen = REGULATION_PERIOD_SECONDS
    for (const p of sortedPeriods) {
      const base = this.periodBase.get(p)!
      const len = this.periodLength.get(p) ?? REGULATION_PERIOD_SECONDS
      if (absT >= base && absT < base + len) {
        period = p
        periodStart = base
        periodLen = len
        break
      }
      // If absT is past all known periods (game end), use the last one.
      if (absT >= base) {
        period = p
        periodStart = base
        periodLen = len
      }
    }
    // Fall back for streams with no frames (pure regulation).
    if (sortedPeriods.length === 0) {
      period = Math.min(3, Math.floor(absT / REGULATION_PERIOD_SECONDS) + 1)
      periodStart = (period - 1) * REGULATION_PERIOD_SECONDS
      periodLen = REGULATION_PERIOD_SECONDS
    }
    // The official clock: the frames' t (the agent engine stops it at every
    // whistle, so playback time and clock time part ways), interpolated
    // between two frames of this period; no frames → the playback offset.
    let elapsed = absT - periodStart
    const clockLen = this.clockLength.get(period) ?? periodLen
    const i = this.frameIndexAt(absT)
    if (i >= 0 && this.frames[i].frame.period === period) {
      const a = this.frames[i]
      const b = this.frames[i + 1]
      elapsed = a.frame.t
      if (b && b.frame.period === period && b.absT > a.absT && b.frame.t > a.frame.t && absT > a.absT) {
        elapsed = a.frame.t + (b.frame.t - a.frame.t) * Math.min(1, (absT - a.absT) / (b.absT - a.absT))
      } else if (!b || b.frame.period !== period) elapsed = a.frame.t + Math.max(0, absT - a.absT) // past the period's last frame: the clock runs out
    }
    const remaining = Math.max(0, clockLen - elapsed)
    const r = Math.ceil(remaining)
    const mm = Math.floor(r / 60)
    const ss = r % 60
    return { period, text: `${mm}:${ss.toString().padStart(2, '0')}` }
  }
}

/**
 * The puck leaves its carrier over this span (W3 S9b, exit-period VT20): frame A
 * has a carrier, frame B none, and in B the puck is out of his reach. The puck is
 * drawn on the straight line from A's spot, so it is off his blade from A on, and
 * he stops carrying it then. Before, the dominant-frame rule kept him the carrier
 * to the span's midpoint when no release event named him - a blocked shot (its
 * event sits at the block) or the shot a team-mate tipped (the event names the
 * tipper) - and the detectors read a 150 ft/s "carried" puck.
 */
function leftHim(a: FrameEvent, b: FrameEvent): boolean {
  if (a.puckCarrier === null || b.puckCarrier !== null) return false
  const c = b.home.find((s) => s.player === a.puckCarrier) ?? b.away.find((s) => s.player === a.puckCarrier)
  if (!c) return false
  return Math.hypot((c.pos.x - b.puck.x) * 100, (c.pos.y - b.puck.y) * 42.5) > RELEASED_FT
}
/** Beyond stick reach of the man who had it (ft). */
const RELEASED_FT = 6
/** A shot this close to a frame (s) is on it: the frame states the puck's spot itself. */
const KNOT_EDGE_S = 0.01
/** No puck is faster than this (ft/s; the hardest shots are ~160), plus the position slack (ft). */
const KNOT_MAX_FTS = 175
const KNOT_SLACK_FT = 1

function snapshotOf(frame: FrameEvent): PosSnapshot {
  return {
    home: frame.home.map((s) => ({ ...s.pos })),
    away: frame.away.map((s) => ({ ...s.pos })),
    homeGoalie: { ...frame.homeGoalie.pos },
    awayGoalie: { ...frame.awayGoalie.pos },
    puck: { ...frame.puck },
    carrier: frame.puckCarrier,
    homeIds: frame.home.map((s) => s.player),
    awayIds: frame.away.map((s) => s.player),
    homeGoalieId: frame.homeGoalie.player,
    awayGoalieId: frame.awayGoalie.player,
    ...(frame.puckZ !== undefined ? { puckZ: frame.puckZ } : {}),
    ...(frame.home.some((s) => s.facing !== undefined) ? { homeFacing: frame.home.map((s) => s.facing), awayFacing: frame.away.map((s) => s.facing) } : {}),
    ...(frame.homeGoalie.facing !== undefined && frame.awayGoalie.facing !== undefined ? { homeGoalieFacing: frame.homeGoalie.facing, awayGoalieFacing: frame.awayGoalie.facing } : {}),
    ...jobsOf(frame),
    ...(frame.focus ? { focus: { ...frame.focus } } : {}),
  }
}

/** The sim's focus between two frames (W3 S7): lerped while both carry one, else the one that does. */
function focusOf(a: FrameEvent, b: FrameEvent, f: number, stoppageT: number | null): Pick<PosSnapshot, 'focus'> {
  if (a.focus && b.focus && stoppageT === null) return { focus: lerpXY(a.focus, b.focus, f) }
  const one = f < 0.5 ? a.focus ?? null : b.focus ?? null
  return one ? { focus: { ...one } } : {}
}

/** Jobs per skater index, when the engine emits them (additive W3 field). */
function jobsOf(frame: FrameEvent): Pick<PosSnapshot, 'homeJobs' | 'awayJobs'> {
  if (!frame.home.some((s) => s.job !== undefined) && !frame.away.some((s) => s.job !== undefined)) return {}
  return { homeJobs: frame.home.map((s) => s.job), awayJobs: frame.away.map((s) => s.job) }
}

/** Facing per slot: shortest-arc blend when the same player holds it, else the later frame's. */
function blendFacing(a: SkaterSnapshot[], b: SkaterSnapshot[], f: number): (number | undefined)[] {
  // dominant-frame order, matched by player id (as blend())
  const dom = f < 0.5 ? a : b
  return dom.map((ds) => {
    const as = a.find((x) => x.player === ds.player)
    const bs = b.find((x) => x.player === ds.player) ?? ds
    if (bs.facing === undefined) return as?.facing
    if (!as || as.facing === undefined) return bs.facing
    const d = Math.atan2(Math.sin(bs.facing - as.facing), Math.cos(bs.facing - as.facing))
    return as.facing + d * f
  })
}

type Slot = { player: PlayerId; pos: XY }

/**
 * Interpolate positions index-by-index, but snap to the later frame when the
 * skater at that index changed (a line change) so we don't blend two different
 * players. `p` and `n` are the neighbouring frames: when the SAME player holds
 * the slot across all four, the path is splined instead of straight-lined (see
 * splineXY), which is what keeps fast playback readable.
 */
/**
 * Skater positions in the DOMINANT frame's slot order (the ids the snapshot
 * reports), each blended by PLAYER ID across the bracketing frames. Matching by
 * slot index paired one player's id with another's position whenever a change
 * reshuffled the slots between two frames (W2, VT2: a man drawn mid-ice while
 * the sim had him at the bench door).
 */
function blend(a: Slot[], b: Slot[], f: number, gaps: Gaps, p?: Slot[], n?: Slot[], useB = f >= 0.5): XY[] {
  const dom = useB ? b : a
  const find = (xs: Slot[] | undefined, id: Slot['player']): Slot | undefined => xs?.find((x) => x.player === id)
  return dom.map((ds) => {
    const as = find(a, ds.player)
    const bs = find(b, ds.player)
    if (!as || !bs) return { ...ds.pos }
    const ps = find(p, ds.player)
    const ns = find(n, ds.player)
    if (ps && ns) return splineXY(ps.pos, as.pos, bs.pos, ns.pos, f, gaps)
    return lerpXY(as.pos, bs.pos, f)
  })
}

function blendOne(a: Slot, b: Slot, f: number, gaps: Gaps, p?: Slot, n?: Slot): XY {
  if (a.player !== b.player) return { ...b.pos }
  if (p && n && p.player === a.player && n.player === b.player) {
    return splineXY(p.pos, a.pos, b.pos, n.pos, f, gaps)
  }
  return lerpXY(a.pos, b.pos, f)
}
