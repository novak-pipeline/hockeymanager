/**
 * DANGER AREAS AND HOCKEY SENSE, read off the event stream (owner, 2026-12-05:
 * "there needs to be an understanding of the danger areas like the slot: if
 * someone on offense is there they're not going to pass it away to someone out
 * of the zone even if there's a change. and on defense they're not going to try
 * to skate it into the slot or pass into the slot").
 *
 * The slot is the same shape in front of both nets (`inSlot`): from just off
 * the goal line out to the top of the circles, a stick's width outside the
 * posts widening to the dots. Counted per game:
 *   ownSlotCarry      a defender carries the puck from outside his own slot into it (below its top
 *                     edge, `deepD`: skating out across the top of the circles is the way out)
 *                     with a forechecker inside `forecheckFt` of him
 *   ownSlotPass       a pass from his own zone that lands in or crosses his own slot
 *                     (the D-to-D across the front of his net, the centring pass)
 *   slotPassOut       a pass from the offensive slot to a spot outside their zone
 *   slotPassBack      a pass from the offensive slot back to the point (above `pointFt`)
 *   slotFed / slotMissed  a mate was open in the offensive slot with a clear lane when
 *                     a pass was made in their zone: it went to him / it went elsewhere,
 *                     further from the net
 *   shots / shotFacingAway / shotBackhandAway / shotSideOn / shotPuckFar  wind-up shots (not one-timers
 *                     or tips): the shooter's body faced more than `awayDeg` off the line to the net at
 *                     the frame before the release (a backhand counted apart), between `sideDeg` and that,
 *                     or the puck was more than a stick (`stickFt`) from him
 *   toChanger         a pass to a man on his way to the bench (job "change")
 *   toFresh           a pass to a man less than `freshS` off the bench
 *   zoneGiven         the side with the puck in their zone takes or passes it back out
 *                     over their blue line with nobody on the carrier (`freeFt`)
 *   zoneGivenChange   ... while one of its own men is changing
 * Pure: frames and events in, numbers out. Counted at every strength.
 */
import type { GameStream } from '@domain'

export const DANGER = { awayDeg: 100, sideDeg: 60, stickFt: 6.5, deepD: 26, minD: 3, maxD: 30, innerY: 5, widen: 0.85, maxY: 20, forecheckFt: 25, pointFt: 52, openFt: 6, laneFt: 3.5, freshS: 2, freeFt: 10, blueFt: 25 }

/** In the slot in front of the net at `netSign`·89 ft? (x, y in rink feet) */
export function inSlot(x: number, y: number, netSign: number): boolean {
  const d = 89 - x * netSign
  if (d < DANGER.minD || d > DANGER.maxD) return false
  return Math.abs(y) <= Math.min(DANGER.maxY, DANGER.innerY + d * DANGER.widen)
}

export type DangerKey = 'shots' | 'shotFacingAway' | 'shotBackhandAway' | 'shotSideOn' | 'shotPuckFar' | 'ownSlotCarry' | 'ownSlotPass' | 'slotPassOut' | 'slotPassBack' | 'slotFed' | 'slotMissed' | 'toChanger' | 'toFresh' | 'zoneGiven' | 'zoneGivenChange'

/**
 * THE SWARM (owner: "3 defenders getting dragged to the puck carrier a lot leaving others wide
 * open"): `SWARM.men` or more defenders inside `SWARM.ft` of the carrier while an attacker stands
 * unmarked (no defender inside `SWARM.openFt`) in a scoring area - their slot, or the point with
 * a lane to the net. Seconds of it, spells of `SWARM.spellS` or longer, by the zone the carrier
 * is in (the defenders' own zone / the neutral zone / the attackers' end), and the jobs of the
 * men who converged (the frame's job names, the mark's id cut off).
 */
export const SWARM = { men: 3, ft: 12, openFt: 9, spellS: 1, laneFt: 3.5 }
export interface SwarmReport { why: Record<string, number>; slotS: number; looseCrowdS: number; looseS: number; crowdS: number; s: number; spells: number; byZone: Record<string, number>; jobs: Record<string, number>; ex: string[] }

export interface DangerReport {
  games: number
  swarm: SwarmReport
  n: Record<DangerKey, number>
  ex: Record<DangerKey, string[]>
}

export function emptyDanger(): DangerReport {
  const keys: DangerKey[] = ['shots', 'shotFacingAway', 'shotBackhandAway', 'shotSideOn', 'shotPuckFar', 'ownSlotCarry', 'ownSlotPass', 'slotPassOut', 'slotPassBack', 'slotFed', 'slotMissed', 'toChanger', 'toFresh', 'zoneGiven', 'zoneGivenChange']
  return { games: 0, swarm: { why: {}, slotS: 0, looseCrowdS: 0, looseS: 0, crowdS: 0, s: 0, spells: 0, byZone: {}, jobs: {}, ex: [] }, n: Object.fromEntries(keys.map((k) => [k, 0])) as Record<DangerKey, number>, ex: Object.fromEntries(keys.map((k) => [k, [] as string[]])) as Record<DangerKey, string[]> }
}

function segD(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
  return Math.hypot(px - ax - dx * u, py - ay - dy * u)
}

/** Adds one game to `into`; `tag` labels its examples (the seed). */
export function judgeDanger(stream: GameStream, into: DangerReport = emptyDanger(), tag = ''): DangerReport {
  into.games++
  const teamOf = new Map<string, 'home' | 'away'>()
  const firstSeen = new Map<string, number>()
  type Man = { id: string; x: number; y: number; job: string; facing: number | null }
  let fr: { puck: { x: number; y: number }; home: Man[]; away: Man[]; homeA: number; play: number; period: number; t: number } | null = null
  let prevCarry: { id: string; side: 'home' | 'away'; x: number; y: number; adv: number } | null = null
  let lastSide: 'home' | 'away' | null = null
  let swarmRun = 0
  let swarmCounted = false
  let lastPlay = 0
  let lastAdv = 0
  const note = (k: DangerKey, what: string): void => {
    into.n[k]++
    if (into.ex[k].length < 6 && fr) into.ex[k].push(`${tag} P${fr.period} t=${fr.t.toFixed(1)} (play ${fr.play.toFixed(0)}) ${what}`)
  }
  for (const e of stream) {
    if (e.type === 'frame') {
      const play = e.playT ?? e.t
      const live = fr !== null && fr.period === e.period && e.t - fr.t > 1e-6
      const snap = (s: (typeof e.home)[number]): Man => ({ id: s.player as string, x: s.pos.x * 100, y: s.pos.y * 42.5, job: s.job ?? '', facing: s.facing ?? null })
      const cur = { puck: { x: e.puck.x * 100, y: e.puck.y * 42.5 }, home: e.home.map(snap), away: e.away.map(snap), homeA: e.homeGoalie.pos.x < 0 ? 1 : -1, play, period: e.period, t: e.t }
      for (const m of cur.home) { teamOf.set(m.id, 'home'); if (!fr || !fr.home.some((q) => q.id === m.id)) firstSeen.set(m.id, live ? play : -99) }
      for (const m of cur.away) { teamOf.set(m.id, 'away'); if (!fr || !fr.away.some((q) => q.id === m.id)) firstSeen.set(m.id, live ? play : -99) }
      fr = cur
      const c = e.puckCarrier as string | null
      const side = c ? teamOf.get(c) : undefined
      const prevPlayT = lastPlay
      lastPlay = play
      // (a loose puck in a side's own end: the same question of the men who went to it)
      if (live && !c && Math.abs(cur.puck.x) > DANGER.blueFt) {
        const defSide: 'home' | 'away' = (cur.puck.x > 0) === (cur.homeA < 0) ? 'home' : 'away'
        const a2 = defSide === 'home' ? -cur.homeA : cur.homeA
        const defs = cur[defSide]
        const atk = cur[defSide === 'home' ? 'away' : 'home']
        const close = defs.filter((o) => Math.hypot(o.x - cur.puck.x, o.y - cur.puck.y) < SWARM.ft)
        if (close.length >= SWARM.men) {
          const dt = Math.min(0.25, Math.max(1e-3, play - prevPlayT))
          into.swarm.looseCrowdS += dt
          for (const m of atk) {
            if (m.job === 'change' || !inSlot(m.x, m.y, a2)) continue
            let open = Infinity
            for (const o of defs) open = Math.min(open, Math.hypot(o.x - m.x, o.y - m.y))
            if (open > SWARM.openFt) {
              into.swarm.looseS += dt
              for (const o of close) { const j = 'loose:' + (o.job.replace(/:.*/, '') || '?'); into.swarm.jobs[j] = (into.swarm.jobs[j] ?? 0) + dt }
              break
            }
          }
        }
      }
      if (!live || !c || !side) {
        swarmRun = 0
        swarmCounted = false
        if (!live) {
          prevCarry = null
          lastSide = null
        }
        if (!c) {
          prevCarry = null
          lastSide = null
        }
        continue
      }
      const a = side === 'home' ? cur.homeA : -cur.homeA
      const me = cur[side].find((m) => m.id === c)
      if (!me) continue
      const opp = cur[side === 'home' ? 'away' : 'home']
      let near = Infinity
      for (const o of opp) near = Math.min(near, Math.hypot(o.x - me.x, o.y - me.y))
      // the swarm
      {
        const dt = Math.min(0.25, Math.max(1e-3, play - prevPlayT))
        const close = opp.filter((o) => Math.hypot(o.x - me.x, o.y - me.y) < SWARM.ft)
        let swarmed = false
        if (close.length >= SWARM.men) {
          into.swarm.crowdS += dt
          for (const m of cur[side]) {
            if (m.id === c || m.job === 'change') continue
            const slot = inSlot(m.x, m.y, a)
            const point = !slot && m.x * a > DANGER.blueFt && m.x * a < DANGER.pointFt
            if (!slot && !point) continue
            let open = Infinity
            let lane = Infinity
            for (const o of opp) {
              open = Math.min(open, Math.hypot(o.x - m.x, o.y - m.y))
              if (point) lane = Math.min(lane, segD(o.x, o.y, m.x, m.y, 89 * a, 0))
            }
            if (open > SWARM.openFt && (slot || lane > SWARM.laneFt)) { swarmed = true; if (slot) {
              into.swarm.slotS += dt
              // who was supposed to have him?
              const mk = opp.find((o) => o.job === 'mark:' + m.id)
              const k = mk ? `marked by a man ${Math.hypot(mk.x - m.x, mk.y - m.y) < 15 ? '9-15' : '15+'} ft off` : `nobody's mark; the five: ${opp.map((o) => o.job.replace(/:.*/, '')).sort().join(',')}`
              into.swarm.why[k] = (into.swarm.why[k] ?? 0) + dt
              break
            } }
          }
        }
        if (swarmed) {
          const z = me.x * a > DANGER.blueFt ? 'defZone' : me.x * a > -DANGER.blueFt ? 'neutral' : 'atkEnd'
          into.swarm.s += dt
          into.swarm.byZone[z] = (into.swarm.byZone[z] ?? 0) + dt
          for (const o of close) { const j = o.job.replace(/:.*/, '') || '?'; into.swarm.jobs[j] = (into.swarm.jobs[j] ?? 0) + dt }
          swarmRun += dt
          if (swarmRun >= SWARM.spellS && !swarmCounted) {
            swarmCounted = true
            into.swarm.spells++
            if (into.swarm.ex.length < 8) into.swarm.ex.push(`${tag} P${cur.period} t=${cur.t.toFixed(1)} (play ${play.toFixed(0)}) ${z} carrier at (${(me.x * a).toFixed(0)}, ${me.y.toFixed(0)}): ${close.map((o) => `${o.id}/${o.job.replace(/:.*/, '')}`).join(' ')}`)
          }
        } else {
          swarmRun = 0
          swarmCounted = false
        }
      }
      // his own slot: the net he defends is at -a
      if (prevCarry && prevCarry.id === c && !inSlot(prevCarry.x, prevCarry.y, -a) && inSlot(me.x, me.y, -a) && 89 + me.x * a < DANGER.deepD && near < DANGER.forecheckFt) note('ownSlotCarry', `${c} skated it into his own slot at (${(me.x * a).toFixed(0)}, ${me.y.toFixed(0)}), forechecker ${near.toFixed(0)} ft off`)
      // the zone given back: over their blue line outward, carried, nobody on him
      const adv = e.puck.x * 100 * a
      if (lastSide === side && lastAdv > DANGER.blueFt + 1 && adv <= DANGER.blueFt - 1 && near > DANGER.freeFt) {
        note('zoneGiven', `${c} took it back out over their line with nobody within ${near.toFixed(0)} ft`)
        if (cur[side].some((m) => m.job === 'change')) note('zoneGivenChange', `${c} took it back out over their line while his side changed`)
      }
      lastSide = side
      lastAdv = adv
      prevCarry = { id: c, side, x: me.x, y: me.y, adv }
      continue
    }
    if (e.type === 'whistle') {
      prevCarry = null
      lastSide = null
      continue
    }
    // --- the shooter at the release: is he facing it, is the puck on his stick
    // (the frame before the event; one-timers and tips are catch-and-release: the puck is still arriving)
    if ((e.type === 'shot' || e.type === 'missedShot') && fr) {
      const sd = teamOf.get(e.shooter as string)
      const me = sd ? fr[sd].find((m) => m.id === (e.shooter as string)) : undefined
      if (sd && me && e.shotType !== 'oneTimer' && e.shotType !== 'tip') {
        const a = sd === 'home' ? fr.homeA : -fr.homeA
        into.n.shots++
        const fx = e.from.x * 100
        const fy = e.from.y * 42.5
        const toNet = Math.atan2(-fy, 89 * a - fx)
        if (me.facing !== null) {
          let dAng = Math.abs(me.facing - toNet)
          if (dAng > Math.PI) dAng = 2 * Math.PI - dAng
          const deg = (dAng * 180) / Math.PI
          if (deg > DANGER.awayDeg) note(e.shotType === 'backhand' ? 'shotBackhandAway' : 'shotFacingAway', `${e.shooter} shot (${e.shotType}) from (${(fx * a).toFixed(0)}, ${fy.toFixed(0)}) facing ${deg.toFixed(0)} deg off the net`)
          else if (deg > DANGER.sideDeg) into.n.shotSideOn++
        }
        const pd = Math.hypot(fr.puck.x - me.x, fr.puck.y - me.y)
        if (pd > DANGER.stickFt) note('shotPuckFar', `${e.shooter} shot (${e.shotType}) with the puck ${pd.toFixed(1)} ft from him the frame before`)
      }
      continue
    }
    if (e.type !== 'pass' || !fr) continue
    const side = teamOf.get(e.from as string)
    if (!side) continue
    const a = side === 'home' ? fr.homeA : -fr.homeA
    const ax = e.a.x * 100
    const ay = e.a.y * 42.5
    const bx = e.b.x * 100
    const by = e.b.y * 42.5
    const mine = fr[side]
    const opp = fr[side === 'home' ? 'away' : 'home']
    const to = mine.find((m) => m.id === (e.to as string))
    const from = mine.find((m) => m.id === (e.from as string))
    let near = Infinity
    for (const o of opp) near = Math.min(near, Math.hypot(o.x - ax, o.y - ay))
    // --- defending: into or across his own slot
    if (ax * a < -DANGER.blueFt) {
      let crosses = inSlot(bx, by, -a)
      for (let k = 1; k < 8 && !crosses; k++) crosses = inSlot(ax + ((bx - ax) * k) / 8, ay + ((by - ay) * k) / 8, -a)
      if (crosses && !inSlot(ax, ay, -a)) note('ownSlotPass', `${e.from} passed ${inSlot(bx, by, -a) ? 'into' : 'across'} his own slot from (${(ax * a).toFixed(0)}, ${ay.toFixed(0)}) to (${(bx * a).toFixed(0)}, ${by.toFixed(0)}), ${e.kind ?? ''}, forechecker ${near.toFixed(0)} ft off`)
    }
    // --- attacking: out of the slot
    if (inSlot(ax, ay, a)) {
      if (bx * a < DANGER.blueFt) note('slotPassOut', `${e.from} passed from the slot (${(ax * a).toFixed(0)}, ${ay.toFixed(0)}) out of the zone to (${(bx * a).toFixed(0)}, ${by.toFixed(0)}), checker ${near.toFixed(0)} ft off`)
      else if (bx * a < DANGER.pointFt && (ax - bx) * a > 15) note('slotPassBack', `${e.from} passed from the slot (${(ax * a).toFixed(0)}, ${ay.toFixed(0)}) back to the point (${(bx * a).toFixed(0)}, ${by.toFixed(0)}), checker ${near.toFixed(0)} ft off`)
    } else if (ax * a > DANGER.blueFt) {
      // a mate open in the slot with a lane: did the pass go to him?
      let slotMan: Man | null = null
      for (const m of mine) {
        if (m.id === (e.from as string) || !inSlot(m.x, m.y, a) || m.job === 'change') continue
        let open = Infinity
        let lane = Infinity
        for (const o of opp) {
          open = Math.min(open, Math.hypot(o.x - m.x, o.y - m.y))
          lane = Math.min(lane, segD(o.x, o.y, ax, ay, m.x, m.y))
        }
        if (open > DANGER.openFt && lane > DANGER.laneFt) { slotMan = m; break }
      }
      if (slotMan) {
        if (slotMan.id === (e.to as string) || inSlot(bx, by, a)) into.n.slotFed++
        else if (Math.hypot(89 * a - bx, by) > Math.hypot(89 * a - slotMan.x, slotMan.y) + 8) note('slotMissed', `${e.from} at (${(ax * a).toFixed(0)}, ${ay.toFixed(0)}) passed to (${(bx * a).toFixed(0)}, ${by.toFixed(0)}) with ${slotMan.id} open in the slot at (${(slotMan.x * a).toFixed(0)}, ${slotMan.y.toFixed(0)})`)
      }
    }
    // --- line changes
    if (to && to.job === 'change') note('toChanger', `${e.from} passed to ${e.to}, who is going off, at (${(to.x * a).toFixed(0)}, ${to.y.toFixed(0)})`)
    else if (to && fr.play - (firstSeen.get(to.id) ?? -99) < DANGER.freshS) note('toFresh', `${e.from} passed to ${e.to}, ${(fr.play - (firstSeen.get(to.id) ?? 0)).toFixed(1)} s off the bench`)
    // --- the zone given back by a pass with nobody on him
    if (ax * a > DANGER.blueFt + 1 && bx * a < DANGER.blueFt - 1 && near > DANGER.freeFt && !inSlot(ax, ay, a)) {
      note('zoneGiven', `${e.from} passed it back out over their line from (${(ax * a).toFixed(0)}, ${ay.toFixed(0)}) with nobody within ${near.toFixed(0)} ft`)
      if (mine.some((m) => m.job === 'change')) note('zoneGivenChange', `${e.from} passed it back out over their line while his side changed`)
    }
    void from
  }
  return into
}
