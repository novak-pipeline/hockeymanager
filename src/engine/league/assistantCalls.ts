/**
 * What the assistant would change on the board: up to three exact swaps, each one worth something over a season, best first.
 * Nothing worth a point in the standings = an empty list, and the bar on the Tactics screen is not there.
 *
 * A swap is weighed with what the lever audit measured (leverReceipts.ts) and what the units' chemistry is worth
 * (unitChemistry.ts), one after another: the second is looked for with the first already made. Pure: no dice, nothing changed.
 */
import type { Player, PlayerId, Team } from '@domain'
import { lineSynergy, pairSynergy, type ChemistryOpts } from './archetypes'
import { leverReceipts } from './leverReceipts'
import { POINTS_PER_WEIGHTED_RATING } from './deploymentValue'
import { chemistryModifier, type LockerRoomState } from './lockerRoom'
import { chemistryGoals, unitEffect } from './unitChemistry'

export type CallSection = 'forwards' | 'defense' | 'goalies' | 'pp' | 'pk'

export interface AssistantCall {
  /** Where the change is made, and who goes there. `out` takes his place, or sits when `scratch`. */
  section: CallSection
  line: number
  slot: number
  inId: string
  inName: string
  outId: string
  outName: string
  /** Where he comes from, when that is another line. */
  fromLine?: number
  scratch?: true
  /** i18n `assist.why.<key>`: the better man, a line that fits together better, or what the unit is for. */
  why: 'better' | 'fits' | 'pp' | 'pk' | 'goalie'
}

/** Goal difference to standings points: about three goals a point over a season. */
const GOALS_PER_POINT = 3
/** Less than this over a season is not worth his breath. */
const WORTH_SAYING = 1
const MOST = 3

interface Worth { all: number; lines: number; fit: number }

export function assistantCalls(team: Team, resolve: (id: PlayerId) => Player | undefined, room?: LockerRoomState, chem: ChemistryOpts = {}): AssistantCall[] {
  const get = (id: PlayerId | undefined): Player | undefined => (id ? resolve(id) : undefined)
  const goalsOf = new Map<string, number>()
  const unitGoals = (kind: 'F' | 'D', line: number, ids: PlayerId[]): number => {
    const key = `${kind}${line}|${ids.join('|')}`, have = goalsOf.get(key)
    if (have !== undefined) return have
    const men = ids.map(get).filter((p): p is Player => !!p)
    const g = men.length === (kind === 'F' ? 3 : 2)
      ? chemistryGoals(kind, line, unitEffect(kind === 'F' ? lineSynergy(men, chem) : pairSynergy(men), room ? chemistryModifier(room, ids as string[]) : 1)) : 0
    goalsOf.set(key, g)
    return g
  }
  const worth = (l: Team['lines']): Worth => {
    const r = leverReceipts({ ...team, lines: l }, resolve)
    const fit = (l.forwards.reduce((s, x, i) => s + unitGoals('F', i, x), 0) + l.defensePairs.reduce((s, x, i) => s + unitGoals('D', i, x), 0)) / GOALS_PER_POINT
    const lines = r.deployment.weighted * POINTS_PER_WEIGHTED_RATING
    return { all: lines + fit - r.powerPlay.pointsLost - r.penaltyKill.pointsLost - r.goalie.pointsLost, lines, fit }
  }
  const well = (p: Player | undefined): p is Player => !!p && p.injuryStatus === null
  const copy = (l: Team['lines']): Team['lines'] => ({
    ...l, forwards: l.forwards.map((x) => [...x]), defensePairs: l.defensePairs.map((x) => [...x]), goalies: [...l.goalies],
    powerPlayUnits: l.powerPlayUnits.map((x) => [...x]), penaltyKillUnits: l.penaltyKillUnits.map((x) => [...x]),
  }) as Team['lines']

  let now = team.lines
  const calls: AssistantCall[] = []
  const touched = new Set<string>()
  while (calls.length < MOST) {
    const base = worth(now)
    let best: { gain: number; lines: Team['lines']; call: AssistantCall } | undefined
    const consider = (lines: Team['lines'], call: Omit<AssistantCall, 'inName' | 'outName' | 'why'>, why?: AssistantCall['why']): void => {
      if (touched.has(call.inId) || touched.has(call.outId)) return
      const w = worth(lines), gain = w.all - base.all
      if (gain < WORTH_SAYING || (best && gain <= best.gain)) return
      best = { gain, lines, call: { ...call, inName: get(call.inId as PlayerId)!.name, outName: get(call.outId as PlayerId)!.name, why: why ?? (w.fit - base.fit > w.lines - base.lines ? 'fits' : 'better') } }
    }
    for (const [section, key] of [['forwards', 'forwards'], ['defense', 'defensePairs']] as const) {
      const rows = now[key] as PlayerId[][]
      const dressed = new Set(rows.flat().map(String))
      const spare = team.roster.filter((id) => { const p = get(id); return well(p) && p.position !== 'G' && (p.position === 'D') === (section === 'defense') && !dressed.has(id as string) })
      rows.forEach((row, line) => row.forEach((out, slot) => {
        const him = get(out)
        if (!him) return
        for (let l2 = line + 1; l2 < rows.length; l2++) rows[l2]!.forEach((id, s2) => {
          // a centre for a centre, a winger for a winger, a defenceman on his own side
          if (section === 'forwards' ? (slot === 1) !== (s2 === 1) : slot !== s2) return
          if (!well(get(id))) return
          const next = copy(now), n = next[key] as PlayerId[][]
          n[line]![slot] = id; n[l2]![s2] = out
          consider(next, { section, line, slot, inId: id as string, outId: out as string, fromLine: l2 })
        })
        for (const id of spare) {
          if (section === 'forwards' && (get(id)!.position === 'C') !== (him.position === 'C')) continue
          const next = copy(now), n = next[key] as PlayerId[][]
          n[line]![slot] = id
          // (his place on the special teams goes to nobody here: the board fills it)
          if (next.powerPlayUnits.flat().includes(out) || next.penaltyKillUnits.flat().includes(out)) continue
          consider(next, { section, line, slot, inId: id as string, outId: out as string, scratch: true })
        }
      }))
    }
    const skaters = [...now.forwards.flat(), ...now.defensePairs.flat()] as PlayerId[]
    for (const [section, key] of [['pp', 'powerPlayUnits'], ['pk', 'penaltyKillUnits']] as const) {
      const unit = now[key][0]
      unit?.forEach((out, slot) => {
        const him = get(out)
        if (!him) return
        for (const id of skaters) {
          const p = get(id)
          if (!well(p) || unit.includes(id) || (p.position === 'D') !== (him.position === 'D') || (him.position === 'C' && p.position !== 'C')) continue
          const next = copy(now), other = next[key][1], at = other ? other.indexOf(id) : -1
          next[key][0]![slot] = id
          if (other && at >= 0) other[at] = out
          consider(next, { section, line: 0, slot, inId: id as string, outId: out as string, ...(at >= 0 ? { fromLine: 1 } : {}) }, section)
        }
      })
    }
    const [g1, g2] = now.goalies as PlayerId[]
    // (a tired man in net rests: that is not a wrong choice)
    if (g1 && g2 && well(get(g2)) && get(g2)!.fatigue <= 20) {
      const next = copy(now)
      next.goalies = [g2, g1, ...now.goalies.slice(2)] as Team['lines']['goalies']
      consider(next, { section: 'goalies', line: 0, slot: 0, inId: g2 as string, outId: g1 as string, fromLine: 1 }, 'goalie')
    }
    if (!best) break
    calls.push(best.call)
    touched.add(best.call.inId).add(best.call.outId)
    now = best.lines
  }
  return calls
}
