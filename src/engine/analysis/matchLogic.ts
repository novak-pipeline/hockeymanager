/**
 * Match-logic judges (2026-12-07, the owner's four notes on the watched game),
 * read off the event stream; pure geometry, no sim.
 *
 *   judgeGoalie      - goals by how the goalie was beaten (GoalEvent.beat), how
 *                      far he was from his set spot when a shot left (by origin,
 *                      and for one-timers off a pass across the slot), the save
 *                      rate by how much net he had left open, and how long he
 *                      stands with his back to the ice while the puck is behind
 *                      his goal line.
 *   judgeNetFront    - bodies in front of the net: opponents standing in each
 *                      other, a man sliding sideways faster than a skate allows,
 *                      a pair skating through each other.
 *   judgeChangeRush  - breakaways and odd-man rushes against a side that is in
 *                      the middle of a line change, how many men change at once,
 *                      and shift lengths.
 */
import type { GameStream, PlayerRef } from '@domain'
import { playAbsT } from '@domain/streamTime'

const HX = 100
const HY = 42.5
const GOAL_X = 89

export const ML = {
  /** A pass that crosses this much of the rink's width (ft), received inside their zone: "across the slot". */
  crossFt: 14,
  crossWithinS: 1.3,
  /** Net-front box: out to this far from the goal line (ft) and this far either side of the middle. */
  boxOutFt: 18,
  boxHalfW: 13,
  /** Two opponents whose middles are closer than this (ft) are standing in each other. */
  overlapFt: 2.2,
  /** Sideways (across his facing) faster than this (ft/s) is a slide no skate makes. */
  slideFtS: 9,
  /** A pair inside `pairFt` passing each other faster than this (ft/s) skated through each other. */
  pairFt: 3,
  throughFtS: 14,
  /** A rush: the carrier between these depths (ft toward their net from centre), moving at it this fast (ft/s). */
  rushFrom: 0,
  rushTo: 66,
  rushV: 9,
  /** Attackers this far behind the carrier still count as in the rush (ft). */
  trailFt: 15,
  /** A man who came over the boards this recently (s) is still part of the change. */
  freshS: 2.5,
}

export interface GoalieReport {
  games: number
  goals: number
  by: Record<string, number>
  /** Sum of goalieOffFt per cause (mean = / by). */
  offBy: Record<string, number>
  shots: number
  /** Shots on goal and goals by the extra net left open: 0, (0, .1], (.1, .3], over .3. */
  gapShots: number[]
  gapGoals: number[]
  /** goalieOffFt samples at release: all shots, one-timers, one-timers off a pass across the slot. */
  offAll: number[]
  offOneT: number[]
  offCross: number[]
  crossGoals: number
  /** Live frames with the puck behind a goal line, and those where that goalie's chest is turned more than 90 degrees from up the ice (frames with a facing only). */
  behindFrames: number
  backTurned: number
}
export const emptyGoalie = (): GoalieReport => ({ games: 0, goals: 0, by: {}, offBy: {}, shots: 0, gapShots: [0, 0, 0, 0], gapGoals: [0, 0, 0, 0], offAll: [], offOneT: [], offCross: [], crossGoals: 0, behindFrames: 0, backTurned: 0 })

const gapBucket = (g: number): number => (g <= 0.005 ? 0 : g <= 0.1 ? 1 : g <= 0.3 ? 2 : 3)

export function judgeGoalie(stream: GameStream, r: GoalieReport = emptyGoalie()): GoalieReport {
  r.games++
  let lastPass: { t: number; ay: number; by: number; bx: number; to: PlayerRef } | null = null
  let lastShot: { shooter: PlayerRef; gap: number; cross: boolean } | null = null
  let over = false
  for (const e of stream) {
    if (e.type === 'pass') {
      if (e.completed) lastPass = { t: playAbsT(e), ay: e.a.y * HY, by: e.b.y * HY, bx: e.b.x * HX, to: e.to }
    } else if (e.type === 'shot') {
      if (e.goalieOffFt === undefined) {
        lastShot = null
        continue
      }
      r.shots++
      const gap = e.goalieGap ?? 0
      r.gapShots[gapBucket(gap)]!++
      r.offAll.push(e.goalieOffFt)
      const t = playAbsT(e)
      const cross = e.shotType === 'oneTimer' && lastPass !== null && lastPass.to === e.shooter && t - lastPass.t < ML.crossWithinS && Math.abs(lastPass.by - lastPass.ay) >= ML.crossFt && Math.abs(lastPass.bx) > 55
      if (e.shotType === 'oneTimer') r.offOneT.push(e.goalieOffFt)
      if (cross) r.offCross.push(e.goalieOffFt)
      lastShot = { shooter: e.shooter, gap, cross }
    } else if (e.type === 'periodEnd') over = true
    else if (e.type === 'faceoff') over = false
    else if (e.type === 'goal') {
      // (a shootout's nominal goal comes after the last period's end, at centre ice: nobody was beaten)
      if (over) continue
      r.goals++
      const how = e.beat?.how ?? 'unlabelled'
      r.by[how] = (r.by[how] ?? 0) + 1
      r.offBy[how] = (r.offBy[how] ?? 0) + (e.beat?.goalieOffFt ?? 0)
      if (lastShot && lastShot.shooter === e.scorer) {
        r.gapGoals[gapBucket(lastShot.gap)]!++
        if (lastShot.cross) r.crossGoals++
      }
      lastShot = null
    } else if (e.type === 'frame') {
      const px = e.puck.x * HX
      if (Math.abs(px) <= GOAL_X || e.puckCarrier === null) continue
      const g = Math.abs(e.homeGoalie.pos.x * HX - px) < Math.abs(e.awayGoalie.pos.x * HX - px) ? e.homeGoalie : e.awayGoalie
      if (g.facing === undefined || Math.abs(g.pos.x * HX) < 60) continue
      r.behindFrames++
      // up the ice from his net is toward centre: -sign(x)
      if (Math.cos(g.facing) * -Math.sign(g.pos.x) < 0) r.backTurned++
    }
  }
  return r
}

export interface NetFrontReport {
  games: number
  /** Live seconds with at least one attacker and one defender in a net-front box. */
  busyS: number
  /** Pair-seconds two opponents stand in each other there. */
  overlapS: number
  /** Skater-seconds sliding sideways there. */
  slideS: number
  /** Times a pair skated through each other there. */
  through: number
  /** Skater-seconds in the box (the base for the rates). */
  manS: number
  ex: string[]
}
export const emptyNetFront = (): NetFrontReport => ({ games: 0, busyS: 0, overlapS: 0, slideS: 0, through: 0, manS: 0, ex: [] })

export function judgeNetFront(stream: GameStream, r: NetFrontReport = emptyNetFront(), tag = ''): NetFrontReport {
  r.games++
  let prev: { t: number; pos: Map<PlayerRef, { x: number; y: number }> } | null = null
  const inBox = (x: number, y: number): boolean => Math.abs(x) <= GOAL_X + 1 && Math.abs(x) >= GOAL_X - ML.boxOutFt && Math.abs(y) <= ML.boxHalfW
  for (const e of stream) {
    if (e.type !== 'frame') continue
    const t = playAbsT(e)
    const pos = new Map<PlayerRef, { x: number; y: number }>()
    for (const s of [...e.home, ...e.away]) pos.set(s.player, { x: s.pos.x * HX, y: s.pos.y * HY })
    const dt = prev ? t - prev.t : 0
    if (prev && dt > 0.01 && dt < 0.3) {
      const box = (arr: typeof e.home) => arr.filter((s) => inBox(s.pos.x * HX, s.pos.y * HY) && s.job !== 'change')
      const hb = box(e.home)
      const ab = box(e.away)
      if (hb.length > 0 && ab.length > 0) r.busyS += dt
      for (const s of [...hb, ...ab]) {
        r.manS += dt
        const p0 = prev.pos.get(s.player)
        if (!p0 || s.facing === undefined || s.act === 'down' || s.act === 'stagger') continue
        const p1 = pos.get(s.player)!
        const vx = (p1.x - p0.x) / dt
        const vy = (p1.y - p0.y) / dt
        const lat = Math.abs(-vx * Math.sin(s.facing) + vy * Math.cos(s.facing))
        if (lat > ML.slideFtS) {
          r.slideS += dt
          if (r.ex.length < 12 && lat > 14) r.ex.push(`${tag} t=${t.toFixed(2)} ${s.player} slid sideways ${lat.toFixed(0)} ft/s (${s.job ?? ''}/${s.act ?? '-'})`)
        }
      }
      for (const h of hb) {
        const h1 = pos.get(h.player)!
        const h0 = prev.pos.get(h.player)
        for (const a of ab) {
          const a1 = pos.get(a.player)!
          const d = Math.hypot(h1.x - a1.x, h1.y - a1.y)
          if (d < ML.overlapFt) r.overlapS += dt
          const a0 = prev.pos.get(a.player)
          if (!h0 || !a0) continue
          // skated through each other: the line between them turned right round inside pairFt, at speed
          const d0 = Math.hypot(h0.x - a0.x, h0.y - a0.y)
          if (d0 < ML.pairFt && d < ML.pairFt && (h0.x - a0.x) * (h1.x - a1.x) + (h0.y - a0.y) * (h1.y - a1.y) < 0) {
            const rel = Math.hypot(h1.x - a1.x - (h0.x - a0.x), h1.y - a1.y - (h0.y - a0.y)) / dt
            if (rel > ML.throughFtS) {
              r.through++
              if (r.ex.length < 12) r.ex.push(`${tag} t=${t.toFixed(2)} ${h.player} and ${a.player} through each other at ${rel.toFixed(0)} ft/s`)
            }
          }
        }
      }
    }
    prev = { t, pos }
  }
  return r
}

export interface ChangeRushReport {
  games: number
  /** Rushes (one per carrier spell) by the fewest defenders goal-side: 0 = breakaway; odd = more attackers than defenders. */
  breakaways: number
  oddMan: number
  /** ...of which with the defending side in a change (men going off or just come on). */
  breakawaysVsChange: number
  oddManVsChange: number
  /** ...and with three or more of them changing. */
  breakawaysVsBig: number
  oddManVsBig: number
  /** Goals within 8 s of a rush against a change. */
  goalsVsChange: number
  /** Breakaways / odd-man rushes with a man of theirs actually on his way OFF (not only one just come on). */
  breakawaysVsGoing: number
  oddManVsGoing: number
  /** Change spells (a side with men going off) by the most men going at once: index = men (1..6). */
  wave: number[]
  /** Spells where both defencemen on the ice were going off at once (needs `isD`). */
  bothD: number
  spells: number
  /** What the changing side was doing when a change spell began: has = they had the puck, deep = puck in the other end, else exposed. */
  startState: Record<string, number>
  /** Shift lengths (s) by position (needs `isD`). */
  shiftF: number[]
  shiftD: number[]
  ex: string[]
}
export const emptyChangeRush = (): ChangeRushReport => ({ games: 0, breakaways: 0, oddMan: 0, breakawaysVsChange: 0, oddManVsChange: 0, breakawaysVsBig: 0, oddManVsBig: 0, goalsVsChange: 0, breakawaysVsGoing: 0, oddManVsGoing: 0, wave: [0, 0, 0, 0, 0, 0, 0], bothD: 0, spells: 0, startState: {}, shiftF: [], shiftD: [], ex: [] })

export function judgeChangeRush(stream: GameStream, r: ChangeRushReport = emptyChangeRush(), isD?: (id: PlayerRef) => boolean, tag = ''): ChangeRushReport {
  r.games++
  const firstSeen = new Map<PlayerRef, number>()
  const firstSeenG = new Map<PlayerRef, number>()
  const lastSeenG = new Map<PlayerRef, number>()
  const closeShift = (id: PlayerRef, from: number, to: number): void => {
    if (!isD || to - from < 3) return
    ;(isD(id) ? r.shiftD : r.shiftF).push(to - from)
  }
  let prev: { t: number; pos: Map<PlayerRef, { x: number; y: number }>; carrier: PlayerRef | null } | null = null
  let rush: { id: PlayerRef; minDef: number; odd: boolean; changers: number; going: number; t: number; side: 'home' | 'away'; lastBack: number } | null = null
  let lastVs: { t: number; side: 'home' | 'away' } | null = null
  const spell: Record<'home' | 'away', { max: number; bothD: boolean } | null> = { home: null, away: null }
  const endRush = (): void => {
    if (!rush) return
    const vs = rush.changers > 0
    if (rush.minDef === 0) {
      r.breakaways++
      if (vs) r.breakawaysVsChange++
      if (rush.changers >= 3) r.breakawaysVsBig++
      if (rush.going > 0) r.breakawaysVsGoing++
    } else if (rush.odd) {
      if (rush.going > 0) r.oddManVsGoing++
      r.oddMan++
      if (vs) r.oddManVsChange++
      if (rush.changers >= 3) r.oddManVsBig++
    }
    if (vs && (rush.minDef === 0 || rush.odd)) {
      lastVs = { t: rush.t, side: rush.side }
      if (r.ex.length < 14) r.ex.push(`${tag} t=${rush.t.toFixed(1)} ${rush.minDef === 0 ? 'BREAKAWAY' : `odd-man (${rush.minDef} back)`} against ${rush.changers} changing`)
    }
    rush = null
  }
  // (a man hurt and helped off is going to the bench, but he is not part of a change on the fly)
  const hurtOff = new Set<PlayerRef>()
  for (const e of stream) {
    if (e.type === 'injury') {
      hurtOff.add(e.player)
      continue
    }
    if (e.type === 'goal') {
      const lv = lastVs as { t: number; side: 'home' | 'away' } | null
      if (lv && playAbsT(e) - lv.t < 8) r.goalsVsChange++
      lastVs = null
      continue
    }
    if (e.type !== 'frame') continue
    const t = playAbsT(e)
    const pos = new Map<PlayerRef, { x: number; y: number }>()
    for (const s of [...e.home, ...e.away]) pos.set(s.player, { x: s.pos.x * HX, y: s.pos.y * HY })
    const live = prev !== null && t - prev.t > 0.01 && t - prev.t < 0.3
    // shifts
    // (shift lengths on the game clock: a whistle does not lengthen a shift)
    const gt = (e.period - 1) * 1200 + e.t
    for (const s of [...e.home, ...e.away]) {
      const ls = lastSeenG.get(s.player)
      if (ls === undefined || gt - ls > 1.5 || gt < ls) {
        if (ls !== undefined) closeShift(s.player, firstSeenG.get(s.player)!, ls)
        firstSeenG.set(s.player, gt)
        firstSeen.set(s.player, t)
      }
      lastSeenG.set(s.player, gt)
    }
    // home attacks toward the away goalie
    const homeA = Math.sign(e.awayGoalie.pos.x || 1)
    for (const side of ['home', 'away'] as const) {
      const mine = e[side]
      const going = mine.filter((s) => s.job === 'change' && !hurtOff.has(s.player))
      if (going.length > 0 && live) {
        let sp = spell[side]
        if (!sp) {
          sp = spell[side] = { max: 0, bothD: false }
          r.spells++
          const a = side === 'home' ? homeA : -homeA
          const carrierMine = e.puckCarrier !== null && mine.some((s) => s.player === e.puckCarrier)
          const adv = e.puck.x * HX * a
          const k = carrierMine ? (adv > -10 ? 'has it, past their own top of the circles' : 'has it, deep in their own end') : adv > 26 ? 'puck in the other end' : e.puckCarrier === null ? 'loose puck outside the other end' : 'THEY have it outside the other end'
          r.startState[k] = (r.startState[k] ?? 0) + 1
        }
        sp.max = Math.max(sp.max, going.length)
        if (isD) {
          const ds = mine.filter((s) => isD(s.player) && !hurtOff.has(s.player))
          if (ds.length >= 2 && ds.every((s) => s.job === 'change')) sp.bothD = true
        }
      } else if (spell[side]) {
        const sp = spell[side]!
        r.wave[Math.min(6, sp.max)]!++
        if (sp.bothD) r.bothD++
        spell[side] = null
      }
    }
    // rushes
    const cId = e.puckCarrier
    const cSide = cId === null ? null : e.home.some((s) => s.player === cId) ? 'home' : e.away.some((s) => s.player === cId) ? 'away' : null
    if (!live || cId === null || cSide === null || e.home.length < 4 || e.away.length < 4) {
      endRush()
    } else {
      const a = cSide === 'home' ? homeA : -homeA
      const cp = pos.get(cId)!
      const p0 = prev!.pos.get(cId)
      const adv = cp.x * a
      const vIn = p0 ? ((cp.x - p0.x) * a) / (t - prev!.t) : 0
      if (rush && rush.id !== cId) endRush()
      if (adv >= ML.rushFrom && adv <= ML.rushTo && vIn >= ML.rushV) {
        const defs = cSide === 'home' ? e.away : e.home
        const atks = e[cSide]
        let back = 0
        let changers = 0
        let going = 0
        for (const d of defs) {
          const fresh = t - (firstSeen.get(d.player) ?? -99) < ML.freshS
          if (d.job === 'change' || fresh) {
            changers++
            if (d.job === 'change') {
              going++
              continue
            }
          }
          if (d.pos.x * HX * a > adv + 2) back++
        }
        let up = 0
        for (const s of atks) if (s.job !== 'change' && s.pos.x * HX * a >= adv - ML.trailFt) up++
        // (a state counts once it has held two frames running)
        const held = Math.max(back, rush?.lastBack ?? back)
        if (!rush) rush = { id: cId, minDef: 9, odd: false, changers: 0, going: 0, t, side: cSide, lastBack: back }
        else {
          if (held < rush.minDef || (held === rush.minDef && up > held && !rush.odd)) {
            rush.minDef = held
            rush.odd = up > held
            rush.changers = Math.max(rush.changers, changers)
            rush.going = Math.max(rush.going, going)
          }
          rush.lastBack = back
        }
      } else if (rush && (adv > ML.rushTo || vIn < 2)) endRush()
    }
    prev = { t, pos, carrier: cId }
  }
  endRush()
  for (const [id, ls] of lastSeenG) closeShift(id, firstSeenG.get(id)!, ls)
  return r
}

/**
 * Slow approach and other oddities (2026-12-13; owner: "a player slowly skating close to the net then a
 * goal"). A shot from inside `nearFt` of the net whose shooter averaged under `slowFtS` over the last
 * `windowS` before the release, with no opponent skater coming within `checkFt` of him in that window: he
 * glided in untouched at a walk. Real carriers that close are at speed (drive, cut, pounce) or checked.
 * Plus, per game, episodes of: a skater standing (under `standFtS`) within `puckFt` of a loose puck for
 * `standS`; a skater idle (under `standFtS`) for `idleS` in live play; a carrier in their zone skating back
 * toward his own blue line at over `backFtS` for `backS` with nobody within `backFreeFt` of him.
 */
export const ODD = { carryS: 1, nearFt: 20, slowFtS: 8, windowS: 1.5, checkFt: 6, standFtS: 2, puckFt: 8, standS: 1, idleS: 5, backFtS: 10, backS: 1, backFreeFt: 12 }

export interface OddReport {
  games: number
  shotsNear: number
  slowShots: number
  slowUncheckedShots: number
  slowUncheckedGoals: number
  goalsNear: number
  standByPuck: number
  idle: number
  turnBack: number
  /** Slow close shots by the nearest opponent over the window (ft): under 3.5 (on him) / 3.5-6 / over 6; and their goals. */
  slowByCheck: number[]
  slowGoalsByCheck: number[]
  slowGoals: number
  /** Slow close shots where he CARRIED it in (had it on his stick at least `carryS` of the window), by checker bin; and their goals. */
  carryByCheck: number[]
  carryGoalsByCheck: number[]
  /** Slow carried close shots by shot origin. */
  carryOrigin: Record<string, number>
  /** Goals read 2.5 s later: the beaten goalie still down / in a save act, or more than 6 ft from his crease. */
  goalieChecked: number
  goalieDown: number
  goalieAway: number
  /** Idle-5-s episodes by his job when it started and how far the puck was (near: within 60 ft of him). */
  idleBy: Record<string, number>
  /** Fully unchecked slow close shots released within 0.15 s of the puck reaching him (one-timers, quick releases), and their goals. */
  slowUncheckedQuick: number
  slowUncheckedQuickGoals: number
  ex: string[]
}
export const emptyOdd = (): OddReport => ({ games: 0, shotsNear: 0, slowShots: 0, slowUncheckedShots: 0, slowUncheckedGoals: 0, goalsNear: 0, standByPuck: 0, idle: 0, turnBack: 0, slowByCheck: [0, 0, 0], slowGoalsByCheck: [0, 0, 0], slowGoals: 0, carryByCheck: [0, 0, 0], carryGoalsByCheck: [0, 0, 0], carryOrigin: {}, goalieChecked: 0, goalieDown: 0, goalieAway: 0, idleBy: {}, slowUncheckedQuick: 0, slowUncheckedQuickGoals: 0, ex: [] })

const span0 = (w: { t: number }[]): number => w[w.length - 1]!.t - w[0]!.t

export function judgeOdd(stream: GameStream, r: OddReport = emptyOdd(), tag = ''): OddReport {
  r.games++
  type F = { t: number; pos: Map<PlayerRef, { x: number; y: number; home: boolean; tag?: string }>; puck: { x: number; y: number }; carrier: PlayerRef | null; homeA: number }
  const buf: F[] = []
  let prev: F | null = null
  const stand = new Map<PlayerRef, number>()
  const idle = new Map<PlayerRef, number>()
  let back: { id: PlayerRef; since: number; counted: boolean } | null = null
  let pendingShot: { shooter: PlayerRef; t: number; slowUn: boolean; bin: number; carried: boolean; who: string; quick?: boolean } | null = null
  let inPlay = false
  let afterGoal: { t: number; sign: number } | null = null
  for (const e of stream) {
    if (e.type === 'frame' && afterGoal && playAbsT(e) >= afterGoal.t + 2.5) {
      const ag = afterGoal as { t: number; sign: number }
      const g = [e.homeGoalie, e.awayGoalie].find((q) => q && Math.sign(q.pos.x) === ag.sign)
      if (g) {
        r.goalieChecked++
        if (g.act === 'down' || g.act === 'save' || g.act === 'stagger') r.goalieDown++
        if (Math.hypot(g.pos.x * HX - ag.sign * (GOAL_X - 3), g.pos.y * HY) > 6) r.goalieAway++
      }
      afterGoal = null
    }
    if (e.type === 'faceoff') inPlay = true
    if (e.type === 'whistle' || e.type === 'periodEnd' || e.type === 'gameEnd') inPlay = false
    if (e.type === 'shot') {
      const t = playAbsT(e)
      const fx = e.from.x * HX
      const fy = e.from.y * HY
      const dNet = Math.min(Math.hypot(fx - GOAL_X, fy), Math.hypot(fx + GOAL_X, fy))
      pendingShot = null
      if (dNet > ODD.nearFt || e.tippedFrom) continue
      const win = buf.filter((f) => f.t >= t - ODD.windowS - 1e-6 && f.t <= t + 1e-6)
      if (win.length < 3) continue
      r.shotsNear++
      let path = 0
      let minD = Infinity
      let held = 0
      for (let i = 0; i < win.length; i++) {
        if (i > 0 && win[i]!.carrier === e.shooter) held += win[i]!.t - win[i - 1]!.t
        const me = win[i]!.pos.get(e.shooter)
        if (!me) continue
        if (i > 0) {
          const pm = win[i - 1]!.pos.get(e.shooter)
          if (pm) path += Math.hypot(me.x - pm.x, me.y - pm.y)
        }
        for (const [id, q] of win[i]!.pos) if (id !== e.shooter && q.home !== me.home) minD = Math.min(minD, Math.hypot(q.x - me.x, q.y - me.y))
      }
      const span = win[win.length - 1]!.t - win[0]!.t
      const v = path / Math.max(span, 0.25)
      const bin = minD < 3.5 ? 0 : minD <= ODD.checkFt ? 1 : 2
      let who = ''
      {
        const last = win[win.length - 1]!
        const me = last.pos.get(e.shooter)
        if (me) who = [...last.pos.entries()].filter(([, q]) => q.home !== me.home).map(([, q]) => ({ d: Math.hypot(q.x - me.x, q.y - me.y), tag: q.tag })).sort((p, q) => p.d - q.d).slice(0, 3).map((q) => `${q.tag} ${q.d.toFixed(0)}ft`).join(', ')
        who = `v ${(path / Math.max(span0(win), 0.25)).toFixed(1)} held ${held.toFixed(1)}s from ${dNet.toFixed(0)}ft; nearest: ${who}`
      }
      if (v < ODD.slowFtS) {
        r.slowShots++
        r.slowByCheck[bin]!++
        if (minD > ODD.checkFt) r.slowUncheckedShots++
        if (minD > ODD.checkFt && held < 0.15) r.slowUncheckedQuick++
        const carried = held >= ODD.carryS
        if (carried) {
          r.carryByCheck[bin]!++
          const o = e.origin ?? '?'
          r.carryOrigin[o] = (r.carryOrigin[o] ?? 0) + 1
        }
        pendingShot = { shooter: e.shooter, t, slowUn: minD > ODD.checkFt, bin, carried, who, quick: held < 0.15 }
      }
      if (!pendingShot) pendingShot = { shooter: e.shooter, t, slowUn: false, bin: -1, carried: false, who: '' }
      continue
    }
    if (e.type === 'goal') {
      inPlay = false
      if (e.strength !== 'en') afterGoal = { t: playAbsT(e), sign: Math.sign(e.pos.x) || 1 }
      const ps = pendingShot as { shooter: PlayerRef; t: number; slowUn: boolean; bin: number; carried: boolean; who: string; quick?: boolean } | null
      if (ps && ps.shooter === e.scorer && playAbsT(e) - ps.t < 3) {
        r.goalsNear++
        if (ps.bin >= 0) {
          r.slowGoals++
          r.slowGoalsByCheck[ps.bin]!++
          if (ps.carried) r.carryGoalsByCheck[ps.bin]!++
          if (ps.bin >= 1 && r.ex.length < 12) r.ex.push(`${tag} t=${ps.t.toFixed(1)} goal by ${String(e.scorer)}: slow, nearest checker ${ps.bin === 1 ? '3.5-6' : 'over 6'} ft (${ps.who})`)
        }
        if (ps.slowUn) {
          r.slowUncheckedGoals++
          if (ps.quick) r.slowUncheckedQuickGoals++
        }
      }
      pendingShot = null
      continue
    }
    if (e.type !== 'frame') continue
    const t = playAbsT(e)
    const pos = new Map<PlayerRef, { x: number; y: number; home: boolean; tag?: string }>()
    for (const s of e.home) pos.set(s.player, { x: s.pos.x * HX, y: s.pos.y * HY, home: true, tag: `${s.role ?? '?'}/${s.job ?? '?'}` })
    for (const s of e.away) pos.set(s.player, { x: s.pos.x * HX, y: s.pos.y * HY, home: false, tag: `${s.role ?? '?'}/${s.job ?? '?'}` })
    const f: F = { t, pos, puck: { x: e.puck.x * HX, y: e.puck.y * HY }, carrier: e.puckCarrier, homeA: Math.sign(e.awayGoalie.pos.x || 1) }
    const live = inPlay && prev !== null && t - prev.t > 0.01 && t - prev.t < 0.3
    if (!live) {
      buf.length = 0
      stand.clear()
      idle.clear()
      back = null
    } else {
      const dt = t - prev!.t
      for (const [id, q] of pos) {
        const p0 = prev!.pos.get(id)
        if (!p0) continue
        const v = Math.hypot(q.x - p0.x, q.y - p0.y) / dt
        const still = v < ODD.standFtS
        // idle anywhere
        if (still) {
          const s0 = idle.get(id) ?? t
          if (!idle.has(id)) idle.set(id, t)
          else if (t - s0 >= ODD.idleS && t - dt - s0 < ODD.idleS) {
            r.idle++
            const [role, jobFull] = (q.tag ?? '?/?').split('/') as [string, string]
            const job = jobFull.split(':')[0]!
            // (support and spot by role family: a point man holding the line is not a forward standing about)
            const fam = job === 'support' || job === 'spot' ? (/POINT|^D_|^DZ_[SW]D|^NZ_[SW]D|_LOW_[SW]$|^PKU_D|^PP_(QB|TOP)|TRAIL/.test(role) ? '(point/D)' : '(F)') : ''
            const k = `${job}${fam} ${Math.hypot(q.x - f.puck.x, q.y - f.puck.y) < 60 ? 'near' : 'far'}`
            r.idleBy[k] = (r.idleBy[k] ?? 0) + 1
          }
        } else idle.delete(id)
        // standing by a loose puck
        const byPuck = still && f.carrier === null && Math.hypot(q.x - f.puck.x, q.y - f.puck.y) < ODD.puckFt
        if (byPuck) {
          const s0 = stand.get(id) ?? t
          if (!stand.has(id)) stand.set(id, t)
          else if (t - s0 >= ODD.standS && t - dt - s0 < ODD.standS) {
            r.standByPuck++
          }
        } else stand.delete(id)
      }
      // carrier turning back in their zone, free
      const c = f.carrier
      const cq = c !== null ? pos.get(c) : undefined
      const cp = c !== null ? prev!.pos.get(c) : undefined
      let turning = false
      if (c !== null && cq && cp) {
        const a = cq.home ? f.homeA : -f.homeA
        const vBack = (-(cq.x - cp.x) * a) / dt
        let free = true
        for (const [id, q] of pos) if (id !== c && q.home !== cq.home && Math.hypot(q.x - cq.x, q.y - cq.y) < ODD.backFreeFt) free = false
        turning = cq.x * a > 30 && vBack > ODD.backFtS && free
      }
      if (turning) {
        if (!back || back.id !== c) back = { id: c!, since: t, counted: false }
        else if (!back.counted && t - back.since >= ODD.backS) {
          back.counted = true
          r.turnBack++
        }
      } else back = null
    }
    buf.push(f)
    while (buf.length > 0 && buf[0]!.t < t - ODD.windowS - 0.5) buf.shift()
    prev = f
  }
  return r
}
