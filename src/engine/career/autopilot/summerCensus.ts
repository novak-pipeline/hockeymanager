/**
 * SUMMER CENSUS — what each summer's market and farms actually look like, for
 * the autopilot report: the July 1 class (size, age, ability, where it came
 * from), every affiliate's depth on opening night, and how many young farm men
 * with an expiring deal were still with their organisation once it was over.
 *
 * Pure observation. Reads Career state after each step and writes nothing to it.
 */
import type { Player, PlayerId, Team } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { FARM_TARGETS } from '@engine/league/farmDepth'
import type { Career } from '../career'

/** An affiliate man this young or younger is the talent a club means to keep. */
const YOUNG_AGE = 24
/** ...and this good is worth a contract rather than a shrug. */
const YOUNG_FLOOR = 55

export interface SummerRow {
  year: number
  /** Everyone on the board the morning of July 1. */
  classSize?: number
  classUnder21?: number
  classOver33?: number
  class70Plus?: number
  class60Plus?: number
  class50Plus?: number
  /** World-club men who chose to look for an NHL job this summer. */
  classFromWorld?: number
  /** Everyone unsigned for a year or more, still on the board. */
  classHeldOver?: number
  /** League each man last played in, biggest first. */
  classOrigins?: Array<[string, number]>
  /** Young farm men with an expiring deal when the window opened. */
  youngFarmExpiring?: number
  youngFarmExpiringUser?: number
  /** Of those, still with the same organisation on July 1 / on opening night. */
  youngKeptJuly1?: number
  youngKeptOpening?: number
  youngInClass?: number
  /** Affiliate rosters on opening night. */
  farmMin?: number
  farmAvg?: number
  farmMax?: number
  farmsShort?: number
  /** Men a farm signed as bodies were short of its lineup: skaters and goalies apart. */
  farmsShortG?: number
  worldRosterMin?: number
  poolOpening?: number
  poolOpeningUnder45?: number
  poolOpeningUnder27?: number
}

interface Tracked { id: PlayerId; org: Team }

/* eslint-disable @typescript-eslint/no-explicit-any */
export class SummerCensus {
  readonly rows: SummerRow[] = []
  private row: SummerRow | null = null
  private tracked: Tracked[] = []
  private worldMen = new Set<string>()
  private heldOver = new Set<string>()
  private seenResign = -1
  private seenFa = -1
  private seenOpening = -1

  private rowFor(year: number): SummerRow {
    if (this.row?.year !== year) {
      this.row = { year }
      this.rows.push(this.row)
    }
    return this.row
  }

  private orgs(c: any): Array<{ nhl: Team; farm: Team }> {
    const out: Array<{ nhl: Team; farm: Team }> = []
    for (const id of c.data.league.teams) {
      const nhl = c.data.teams.get(id) as Team | undefined
      const farm = nhl?.affiliateId ? (c.data.teams.get(nhl.affiliateId) as Team | undefined) : undefined
      if (nhl && farm) out.push({ nhl, farm })
    }
    return out
  }

  private keptCount(c: any): number {
    let n = 0
    for (const t of this.tracked) {
      const farm = t.org.affiliateId ? c.data.teams.get(t.org.affiliateId) : undefined
      const p = c.data.players.get(t.id) as Player | undefined
      const inOrg = t.org.roster.includes(t.id) || !!farm?.roster.includes(t.id)
      if (p && inOrg && p.contract.yearsRemaining > 0) n++
    }
    return n
  }

  observe(career: Career): void {
    const c = career as any
    const os = c.offseason
    const year: number = c.year
    // The draft is the last look before the window: clubs start re-signing the moment it opens.
    if ((os?.stage === 'draft' || os?.stage === 'resign') && this.seenResign !== year) {
      this.seenResign = year
      const row = this.rowFor(year)
      this.worldMen = new Set()
      for (const t of c.data.teams.values()) if (t.tier === 'world') for (const id of t.roster) this.worldMen.add(id as string)
      this.heldOver = new Set(c.faPool.map((id: PlayerId) => id as string))
      this.tracked = []
      let user = 0
      for (const { nhl, farm } of this.orgs(c)) {
        for (const id of farm.roster) {
          const p = c.data.players.get(id) as Player | undefined
          if (!p || p.contract.yearsRemaining > 0 || p.age > YOUNG_AGE || ratedOverall(p) < YOUNG_FLOOR) continue
          this.tracked.push({ id, org: nhl })
          if (nhl.id === c.userTeamId) user++
        }
      }
      row.youngFarmExpiring = this.tracked.length
      row.youngFarmExpiringUser = user
    }
    if (os?.stage === 'freeAgency' && this.seenFa !== year) {
      this.seenFa = year
      const row = this.rowFor(year)
      const pool: Player[] = c.faPool.map((id: PlayerId) => c.data.players.get(id)).filter(Boolean)
      const origins = new Map<string, number>()
      for (const p of pool) {
        const line = p.stats[p.stats.length - 1]
        const key = line ? (line.league ?? 'nhl') : 'no record'
        origins.set(key, (origins.get(key) ?? 0) + 1)
      }
      const inPool = new Set(pool.map((p) => p.id as string))
      row.classSize = pool.length
      row.classFromWorld = pool.filter((p) => this.worldMen.has(p.id as string)).length
      row.classHeldOver = pool.filter((p) => this.heldOver.has(p.id as string)).length
      row.classUnder21 = pool.filter((p) => p.age < 21).length
      row.classOver33 = pool.filter((p) => p.age > 33).length
      row.class70Plus = pool.filter((p) => ratedOverall(p) >= 70).length
      row.class60Plus = pool.filter((p) => ratedOverall(p) >= 60).length
      row.class50Plus = pool.filter((p) => ratedOverall(p) >= 50).length
      row.classOrigins = [...origins.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
      row.youngKeptJuly1 = this.keptCount(c)
      row.youngInClass = this.tracked.filter((t) => inPool.has(t.id as string)).length
    }
    if (!os && c.phase === 'regularSeason' && this.seenOpening !== year && this.seenFa === year - 1) {
      this.seenOpening = year
      const row = this.rowFor(year - 1)
      const farms = this.orgs(c).map((o) => o.farm)
      const sizes = farms.map((f) => f.roster.length)
      const count = (f: Team, g: 'F' | 'D' | 'G'): number =>
        f.roster.filter((id) => {
          const p = c.data.players.get(id) as Player | undefined
          if (!p) return false
          return g === 'G' ? p.position === 'G' : g === 'D' ? p.position === 'D' : p.position !== 'G' && p.position !== 'D'
        }).length
      row.farmMin = Math.min(...sizes)
      row.farmMax = Math.max(...sizes)
      row.farmAvg = Math.round((sizes.reduce((a, b) => a + b, 0) / Math.max(1, sizes.length)) * 10) / 10
      row.farmsShort = farms.filter((f) => count(f, 'F') < FARM_TARGETS.F || count(f, 'D') < FARM_TARGETS.D || count(f, 'G') < FARM_TARGETS.G).length
      row.farmsShortG = farms.filter((f) => count(f, 'G') < FARM_TARGETS.G).length
      row.youngKeptOpening = this.keptCount(c)
      row.poolOpening = c.faPool.length
      const left: Player[] = c.faPool.map((id: PlayerId) => c.data.players.get(id)).filter(Boolean)
      row.poolOpeningUnder45 = left.filter((p) => ratedOverall(p) < 45).length
      row.poolOpeningUnder27 = left.filter((p) => p.age < 27).length
      const world = [...c.data.teams.values()].filter((t: any) => t.tier === 'world' && t.roster.length > 0) as Team[]
      row.worldRosterMin = world.length ? Math.min(...world.map((t) => t.roster.length)) : 0
    }
  }

  render(): string {
    return this.rows.map((r) =>
      `${r.year}: class ${r.classSize ?? '?'} (held over ${r.classHeldOver ?? '?'}, from world clubs ${r.classFromWorld ?? '?'}, U21 ${r.classUnder21 ?? '?'}, 34+ ${r.classOver33 ?? '?'}, 70+ ${r.class70Plus ?? '?'}, 60+ ${r.class60Plus ?? '?'}, 50+ ${r.class50Plus ?? '?'}) ` +
      `origins ${(r.classOrigins ?? []).map(([k, n]) => `${k} ${n}`).join(', ')} | ` +
      `young farm expiring ${r.youngFarmExpiring ?? '?'} (user ${r.youngFarmExpiringUser ?? '?'}): kept July 1 ${r.youngKeptJuly1 ?? '?'}, kept opening ${r.youngKeptOpening ?? '?'}, in class ${r.youngInClass ?? '?'} | ` +
      `farms min ${r.farmMin ?? '?'} avg ${r.farmAvg ?? '?'} max ${r.farmMax ?? '?'}, short ${r.farmsShort ?? '?'} (G ${r.farmsShortG ?? '?'}) | pool at opening ${r.poolOpening ?? '?'} (under 45 ${r.poolOpeningUnder45 ?? '?'}, under 27 ${r.poolOpeningUnder27 ?? '?'})`
    ).join('\n')
  }
}
