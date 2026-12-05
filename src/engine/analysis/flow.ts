/**
 * GAME FLOW, read off the event stream (owner, 2026-12-05: "I can't stand how
 * much lull states there are where a player is basically standing still holding
 * the puck in a corner with a defender slowly standing next to him").
 *
 * The lull has the definition of scripts/dev/render3d-harness/lull-meter.mjs,
 * so the headless number and the browser number are the same thing: the puck
 * carrier under `slowFtS` with an opponent within `nearFt`, for `minS` or
 * longer. Around it a small set of watchability measures: how long one man
 * holds the puck, how much of live play the puck is on the move, what a
 * possession and a zone entry turn into, how much is fought for on the wall.
 * Pure: frames and events in, numbers out.
 */
import type { GameStream } from '@domain'

export const FLOW = { slowFtS: 5, nearFt: 8, minS: 1.5, frameS: 0.25, blueFt: 25, rushS: 5, puckMovingFtS: 30, puckStillFtS: 5 }

export const SHARP = { adv: 84, y: 10 }

export type RinkArea = 'corner' | 'boards' | 'open'

export interface FlowLull {
  /** Playback seconds (the timeline the viewer scrubs), period and period clock. */
  at: number
  period: number
  t: number
  s: number
  area: RinkArea
  carrier: string
}

export interface FlowReport {
  games: number
  liveS: number
  carriedS: number
  /** Lulls of minS or longer. */
  lulls: FlowLull[]
  lullS: number
  /** Every slow-with-a-checker sample, whatever the length of its run, by rink area. */
  slowS: Record<RinkArea, number>
  /** One man's unbroken time on the puck: count, total, the long ones. */
  touches: number
  touchS: number
  touchOver3: number
  touchLens: number[]
  /** Carrier speed samples (ft/s) summed, for the mean. */
  carrySpeedSum: number
  carrySamples: number
  /** Live seconds the puck travelled faster than a pass (puckMovingFtS) and slower than puckStillFtS. */
  puckFastS: number
  puckStillS: number
  /** Team possessions (one side on the puck until the other has it or the whistle goes). */
  possessions: number
  possS: number
  possPasses: number
  possWithAttempt: number
  /** Zone entries by the side with the puck, those that produced an attempt, seconds to it, attempts inside rushS. */
  entries: number
  entriesWithAttempt: number
  entryToAttemptS: number[]
  rushAttempts: number
  attempts: number
  passes: number
  passesCompleted: number
  battles: number
  battleS: number
  tieUpsWon: number
  hits: number
  pokes: number
  whistles: number
  /** Passes that give up ground (see BackPassClass), by zone of the passer, and the worst of the bad ones. */
  back: Record<'oz' | 'nz', Record<BackPassClass, number>>
  backEx: { period: number; t: number; at: number; zone: string; what: string }[]
  /** Attempts from a hopeless angle: below the dots and outside the posts' sight (past `SHARP.adv` ft, wider than `SHARP.y`). */
  sharpAttempts: number
  /** Low-to-high passes followed by an attempt from their side inside BACK.shotS. */
  lowToHighShot: number
}

/**
 * A pass that gives up ground (the puck ends `BACK.backFt` nearer the passer's
 * own net), in their zone or the neutral zone, sorted by what it was:
 *   powerPlay  his side has the extra man: moving it round the set-up is the play
 *   lowToHigh  from below the circles to a man at the point (the cycle's reset; real hockey)
 *   dToD       point to point / defenceman to defenceman (changing sides; real hockey)
 *   drop       the drop pass (a set play)
 *   pressured  a checker in stick reach, or inside `nearFt` and closing: the bail-out
 *   noOption   nobody open ahead of or level with him and no ice to skate into: the regroup
 *   bad        none of those: he was not under pressure, and a mate ahead of or level with
 *              him was open with a clear lane, or he had open ice in front of him.
 */
export type BackPassClass = 'powerPlay' | 'lowToHigh' | 'dToD' | 'drop' | 'pressured' | 'noOption' | 'bad'
export const BACK = { backFt: 8, reachFt: 5, nearFt: 8, closingFtS: 1, lowAdv: 55, pointAdv: 50, openFt: 8, laneFt: 4, minFt: 7, maxFt: 70, iceFt: 15, shotS: 4 }
const emptyBack = (): Record<BackPassClass, number> => ({ powerPlay: 0, lowToHigh: 0, dToD: 0, drop: 0, pressured: 0, noOption: 0, bad: 0 })
function segD(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
  return Math.hypot(px - ax - dx * u, py - ay - dy * u)
}

export function emptyFlow(): FlowReport {
  return {
    games: 0, liveS: 0, carriedS: 0, lulls: [], lullS: 0, slowS: { corner: 0, boards: 0, open: 0 },
    touches: 0, touchS: 0, touchOver3: 0, touchLens: [], carrySpeedSum: 0, carrySamples: 0, puckFastS: 0, puckStillS: 0,
    possessions: 0, possS: 0, possPasses: 0, possWithAttempt: 0,
    entries: 0, entriesWithAttempt: 0, entryToAttemptS: [], rushAttempts: 0, attempts: 0, passes: 0, passesCompleted: 0,
    battles: 0, battleS: 0, tieUpsWon: 0, hits: 0, pokes: 0, whistles: 0,
    back: { oz: emptyBack(), nz: emptyBack() }, backEx: [], lowToHighShot: 0, sharpAttempts: 0
  }
}

export function areaOf(xFt: number, yFt: number): RinkArea {
  return Math.abs(xFt) > 70 && Math.abs(yFt) > 25 ? 'corner' : Math.abs(yFt) > 34 || Math.abs(xFt) > 88 ? 'boards' : 'open'
}

/** Adds one game's flow to `into` (additive across games). */
export function judgeFlow(stream: GameStream, into: FlowReport = emptyFlow()): FlowReport {
  const H = FLOW.frameS
  into.games++
  const teamOf = new Map<string, 'home' | 'away'>()
  let prev: { c: string; x: number; y: number } | null = null
  let prevPuck: { x: number; y: number; period: number; t: number; play: number } | null = null
  let run = 0
  let runAt = { at: 0, period: 0, t: 0, area: 'open' as RinkArea, carrier: '' }
  const closeRun = (): void => {
    if (run >= FLOW.minS - 1e-9) {
      into.lulls.push({ ...runAt, s: run })
      into.lullS += run
    }
    run = 0
  }
  let touch = 0
  const closeTouch = (): void => {
    if (touch > 0) {
      into.touches++
      into.touchS += touch
      into.touchLens.push(touch)
      if (touch > 3) into.touchOver3++
    }
    touch = 0
  }
  // possession: the side that last carried it
  let poss: { side: 'home' | 'away'; s: number; passes: number; attempt: boolean } | null = null
  const closePoss = (): void => {
    if (poss && poss.s > 0) {
      into.possessions++
      into.possS += poss.s
      into.possPasses += poss.passes
      if (poss.attempt) into.possWithAttempt++
    }
    poss = null
  }
  // entry: the side with the puck took it over their blue line
  let entry: { side: 'home' | 'away'; at: number; attempt: boolean } | null = null
  let homeA = 1
  let puckAdv: { side: 'home' | 'away'; adv: number } | null = null
  let playNow = 0
  type Snap = { home: { id: string; x: number; y: number }[]; away: { id: string; x: number; y: number }[] }
  let f1: Snap | null = null
  let f0: Snap | null = null
  let l2h: { side: 'home' | 'away'; at: number } | null = null
  const attempt = (shooter: string): void => {
    into.attempts++
    const sd = teamOf.get(shooter)
    if (l2h && sd === l2h.side && playNow - l2h.at <= BACK.shotS) into.lowToHighShot++
    l2h = null
    if (poss && sd === poss.side) poss.attempt = true
    if (entry && sd === entry.side) {
      const dt = playNow - entry.at
      if (!entry.attempt) {
        entry.attempt = true
        into.entriesWithAttempt++
        into.entryToAttemptS.push(dt)
      }
      if (dt <= FLOW.rushS) into.rushAttempts++
    }
  }
  for (const e of stream) {
    if (e.type === 'frame') {
      for (const s of e.home) teamOf.set(s.player as string, 'home')
      for (const s of e.away) teamOf.set(s.player as string, 'away')
      homeA = e.homeGoalie.pos.x < 0 ? 1 : -1
      playNow = e.playT ?? e.t
      f0 = f1
      f1 = { home: e.home.map((s) => ({ id: s.player as string, x: s.pos.x * 100, y: s.pos.y * 42.5 })), away: e.away.map((s) => ({ id: s.player as string, x: s.pos.x * 100, y: s.pos.y * 42.5 })) }
      const px = e.puck.x * 100
      const py = e.puck.y * 42.5
      const live = prevPuck !== null && prevPuck.period === e.period && e.t - prevPuck.t > 1e-6
      // (the stream carries extra keyframes at contacts and puck changes: the step is the real one, not always a quarter second)
      const dt = live ? Math.min(FLOW.frameS, Math.max(1e-3, playNow - prevPuck!.play)) : FLOW.frameS
      if (live) {
        into.liveS += dt
        const pv = Math.hypot(px - prevPuck!.x, py - prevPuck!.y) / dt
        if (pv > FLOW.puckMovingFtS) into.puckFastS += dt
        else if (pv < FLOW.puckStillFtS) into.puckStillS += dt
      }
      prevPuck = { x: px, y: py, period: e.period, t: e.t, play: playNow }
      const c = e.puckCarrier as string | null
      const side = c ? teamOf.get(c) : undefined
      if (!c || !side || !live) {
        closeRun()
        if (!c || !live) closeTouch()
        if (!live) {
          closePoss()
          entry = null
          puckAdv = null
        }
        prev = null
        continue
      }
      const mine = side === 'home' ? e.home : e.away
      const theirs = side === 'home' ? e.away : e.home
      const me = mine.find((s) => s.player === c)
      if (!me) {
        closeRun()
        prev = null
        continue
      }
      const x = me.pos.x * 100
      const y = me.pos.y * 42.5
      into.carriedS += dt
      if (!poss || poss.side !== side) {
        closePoss()
        poss = { side, s: 0, passes: 0, attempt: false }
      }
      poss.s += dt
      // entry
      const a = side === 'home' ? homeA : -homeA
      const adv = px * a
      if (entry && (entry.side !== side || adv < FLOW.blueFt - 1)) entry = null
      if (puckAdv && puckAdv.side === side && puckAdv.adv <= FLOW.blueFt && adv > FLOW.blueFt) {
        entry = { side, at: playNow, attempt: false }
        into.entries++
      }
      puckAdv = { side, adv }
      let d = Infinity
      for (const o of theirs) d = Math.min(d, Math.hypot(o.pos.x * 100 - x, o.pos.y * 42.5 - y))
      const same = prev !== null && prev.c === c
      const v = same ? Math.hypot(x - prev!.x, y - prev!.y) / dt : 99
      if (same) {
        touch += dt
        into.carrySpeedSum += v
        into.carrySamples++
      } else closeTouch()
      if (v < FLOW.slowFtS && d < FLOW.nearFt) {
        const area = areaOf(x, y)
        if (run === 0) runAt = { at: playNow, period: e.period, t: e.t, area, carrier: c }
        run += dt
        into.slowS[area] += dt
      } else closeRun()
      prev = { c, x, y }
      continue
    }
    if (e.type === 'pass') {
      into.passes++
      const sd = teamOf.get(e.from as string)
      if (sd && f1 && e.kind !== 'rim') {
        const a = sd === 'home' ? homeA : -homeA
        const ax = e.a.x * 100
        const ay = e.a.y * 42.5
        const bx = e.b.x * 100
        const adv = ax * a
        const zone = adv > FLOW.blueFt ? 'oz' : adv > -FLOW.blueFt ? 'nz' : null
        if (zone && (ax - bx) * a >= BACK.backFt) {
          const mine = sd === 'home' ? f1.home : f1.away
          const theirs = sd === 'home' ? f1.away : f1.home
          const theirs0 = f0 ? (sd === 'home' ? f0.away : f0.home) : []
          const me0 = f0 ? (sd === 'home' ? f0.home : f0.away).find((q) => q.id === (e.from as string)) : undefined
          const me = mine.find((q) => q.id === (e.from as string)) ?? { id: '', x: ax, y: ay }
          let pressed = false
          let nearest = Infinity
          for (const o of theirs) {
            const d = Math.hypot(o.x - me.x, o.y - me.y)
            nearest = Math.min(nearest, d)
            if (d < BACK.reachFt) pressed = true
            else if (d < BACK.nearFt && me0) {
              const o0 = theirs0.find((q) => q.id === o.id)
              if (o0 && (Math.hypot(o0.x - me0.x, o0.y - me0.y) - d) / H > BACK.closingFtS) pressed = true
            }
          }
          let cls: BackPassClass
          let what = ''
          if (mine.length > theirs.length) cls = 'powerPlay'
          else if (e.kind === 'drop') cls = 'drop'
          else if (pressed) cls = 'pressured'
          else if (e.kind === 'dToD') cls = 'dToD'
          else if (zone === 'oz' && adv > BACK.lowAdv && bx * a < BACK.pointAdv && bx * a > FLOW.blueFt - 2) cls = 'lowToHigh'
          else {
            // was there a man ahead of or level with him, open, with a lane (and onside)?
            let option = ''
            for (const m of mine) {
              if (m.id === me.id || m.id === (e.to as string)) continue
              const d = Math.hypot(m.x - me.x, m.y - me.y)
              if (d < BACK.minFt || d > BACK.maxFt || (m.x - me.x) * a < -3) continue
              if (zone === 'nz' && m.x * a > FLOW.blueFt) continue
              let open = Infinity
              let lane = Infinity
              for (const o of theirs) {
                open = Math.min(open, Math.hypot(o.x - m.x, o.y - m.y))
                lane = Math.min(lane, segD(o.x, o.y, me.x, me.y, m.x, m.y))
              }
              if (open > BACK.openFt && lane > BACK.laneFt) {
                option = `mate open ${d.toFixed(0)} ft ${(m.x - me.x) * a > 3 ? 'ahead' : 'level'} (his man ${open.toFixed(0)} ft off)`
                break
              }
            }
            // or open ice in front of him
            if (!option && nearest > BACK.iceFt) {
              let ahead = Infinity
              for (const o of theirs) if ((o.x - me.x) * a > 0 && Math.abs(o.y - me.y) < 12) ahead = Math.min(ahead, (o.x - me.x) * a)
              if (ahead > 25 && (zone === 'nz' || adv < 60)) option = `open ice ahead (nearest man ${nearest.toFixed(0)} ft)`
            }
            cls = option ? 'bad' : 'noOption'
            what = option
          }
          into.back[zone][cls]++
          if (cls === 'lowToHigh') l2h = { side: sd, at: playNow }
          if (cls === 'bad' && into.backEx.length < 400) into.backEx.push({ period: e.period, t: e.t, at: playNow, zone, what: `${zone} ${((ax - bx) * a).toFixed(0)} ft back from adv ${adv.toFixed(0)}, nearest checker ${nearest.toFixed(0)} ft: ${what}` })
        }
      }
      if (e.completed) {
        into.passesCompleted++
        if (poss && teamOf.get(e.from as string) === poss.side) poss.passes++
      }
    } else if (e.type === 'shot' || e.type === 'missedShot') {
      attempt(e.shooter as string)
      const sd = teamOf.get(e.shooter as string)
      const a = sd === 'home' ? homeA : -homeA
      if (e.from.x * 100 * a > SHARP.adv && Math.abs(e.from.y * 42.5) > SHARP.y) into.sharpAttempts++
    }
    else if (e.type === 'blockedShot') attempt(e.shooter as string)
    else if (e.type === 'battle') {
      into.battles++
      into.battleS += e.durationS
      if (e.holdS !== undefined) into.tieUpsWon++
    } else if (e.type === 'hit') into.hits++
    else if (e.type === 'pokeCheck') into.pokes++
    else if (e.type === 'whistle') {
      into.whistles++
      closeRun()
      closeTouch()
      closePoss()
      entry = null
      puckAdv = null
      prev = null
    }
  }
  closeRun()
  closeTouch()
  closePoss()
  return into
}

const pct = (xs: number[], q: number): number => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!
}

/** The report as flat per-game numbers (the before/after table's rows). */
export function flowRows(r: FlowReport): Record<string, number> {
  const g = Math.max(1, r.games)
  const f = (n: number, d = 1): number => +n.toFixed(d)
  const longest = r.lulls.reduce((m, l) => Math.max(m, l.s), 0)
  const by = (k: RinkArea): number => r.lulls.filter((l) => l.area === k).length / g
  return {
    'lulls/game': f(r.lulls.length / g),
    'lull s/game': f(r.lullS / g),
    'lull longest s': f(longest, 2),
    'lull share of carried %': f((100 * r.lullS) / Math.max(1, r.carriedS), 2),
    'lulls corner/game': f(by('corner')),
    'lulls boards/game': f(by('boards')),
    'lulls open/game': f(by('open')),
    'slow+checker s/game': f((r.slowS.corner + r.slowS.boards + r.slowS.open) / g),
    'slow corner s/game': f(r.slowS.corner / g),
    'slow boards s/game': f(r.slowS.boards / g),
    'slow open s/game': f(r.slowS.open / g),
    'touch mean s': f(r.touchS / Math.max(1, r.touches), 2),
    'touch p90 s': f(pct(r.touchLens, 0.9), 2),
    'touches >3s /game': f(r.touchOver3 / g),
    'carrier speed mean ft/s': f(r.carrySpeedSum / Math.max(1, r.carrySamples)),
    'puck fast (>30 ft/s) % live': f((100 * r.puckFastS) / Math.max(1, r.liveS)),
    'puck still (<5 ft/s) % live': f((100 * r.puckStillS) / Math.max(1, r.liveS)),
    'possession mean s': f(r.possS / Math.max(1, r.possessions), 2),
    'passes/possession': f(r.possPasses / Math.max(1, r.possessions), 2),
    'possessions with attempt %': f((100 * r.possWithAttempt) / Math.max(1, r.possessions)),
    'entries/game': f(r.entries / g),
    'entries with attempt %': f((100 * r.entriesWithAttempt) / Math.max(1, r.entries)),
    'entry->attempt median s': f(pct(r.entryToAttemptS, 0.5), 2),
    'rush attempts (<5s) /game': f(r.rushAttempts / g),
    'attempts/game': f(r.attempts / g),
    'passes/game': f(r.passes / g),
    'pass completion %': f((100 * r.passesCompleted) / Math.max(1, r.passes)),
    'battles/game': f(r.battles / g),
    'battle mean s': f(r.battleS / Math.max(1, r.battles), 2),
    'tie-ups lost/game': f(r.tieUpsWon / g),
    'poke checks/game': f(r.pokes / g),
    'whistles/game': f(r.whistles / g),
    'live min/game': f(r.liveS / 60 / g),
    'BAD back passes OZ/game': f(r.back.oz.bad / g),
    'BAD back passes NZ/game': f(r.back.nz.bad / g),
    'back OZ lowToHigh/game': f(r.back.oz.lowToHigh / g),
    'lowToHigh -> attempt in 4s %': f((100 * r.lowToHighShot) / Math.max(1, r.back.oz.lowToHigh)),
    'back OZ dToD/game': f(r.back.oz.dToD / g),
    'back OZ powerPlay/game': f(r.back.oz.powerPlay / g),
    'back OZ pressured/game': f(r.back.oz.pressured / g),
    'back OZ noOption/game': f(r.back.oz.noOption / g),
    'back NZ dToD/game': f(r.back.nz.dToD / g),
    'back NZ pressured/game': f(r.back.nz.pressured / g),
    'back NZ noOption/game': f(r.back.nz.noOption / g),
    'back NZ drop/game': f(r.back.nz.drop / g),
    'sharp-angle attempts/game': f(r.sharpAttempts / g)
  }
}
