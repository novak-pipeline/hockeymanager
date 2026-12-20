/**
 * WORLD CENSUS — the hockey world beyond the NHL, measured for the autopilot
 * report (docs/WORLD-AUDIT.md): which pipeline each NHL player came through
 * (CHL, NCAA, US junior, Europe), how old a man is when he first plays in the
 * NHL by pipeline, who crossed the ocean each summer in either direction,
 * how long college players stay and who signs out of college, and who plays
 * the spring World Championship and the Olympics.
 *
 * Pure observation. Reads Career state after each step and writes nothing to it.
 */
import type { Player, PlayerId, Team } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { canonicalLeagueKey } from '@engine/league/leagueStrength'
import type { Career } from '../career'

export type Pipeline = 'CHL' | 'NCAA' | 'USjr' | 'Europe' | 'other'

const CHL = new Set(['OHL', 'WHL', 'QMJHL'])
const US_JR = new Set(['USHL', 'NTDP', 'NAHL', 'BCHL'])
const NOT_DEV = new Set(['NHL', 'AHL', 'ECHL'])
const NA = new Set(['canada', 'united states', 'usa'])

/** The league a career-history label belongs to, as a canonical key. */
export function leagueKeyOfLabel(label: string): string {
  if (/national hockey league/i.test(label)) return 'NHL'
  if (/collegiate|\bNCAA\b/i.test(label)) return 'NCAA'
  return canonicalLeagueKey(label, label)
}

const EUROPE_RE = /swed|finn|russia|czech|swiss|deutsch|slovak|sloven|kontinental|liiga|allsvensk|mestis|vysshaya|molodyozh|austria|denmark|danish|norw|latvia|belarus|kazakh|french|ligue magnus|ICEHL|polish|hungar|italian|british elite/i

export function pipelineOfKey(k: string, label = k): Pipeline {
  if (CHL.has(k)) return 'CHL'
  if (k === 'NCAA') return 'NCAA'
  if (US_JR.has(k)) return 'USjr'
  if (NOT_DEV.has(k)) return 'other'
  if (['KHL', 'SHL', 'LIIGA', 'NL', 'DEL', 'EXTRALIGA', 'VHL', 'MHL', 'J20', 'U20SM', 'CZEJR', 'SVKJR', 'DNL', 'MESTIS', 'HA'].includes(k) || EUROPE_RE.test(label)) return 'Europe'
  return 'other'
}

/** Where a man developed: the most recent league before the NHL that was not
 *  the NHL or its farm leagues, US junior only when he went no further. */
export function pipelineOf(p: Player, beforeYear = 9999): Pipeline {
  const rows = [...(p.careerHistory ?? [])].filter((h) => h.year < beforeYear).sort((a, b) => b.year - a.year)
  let usJr = false
  for (const h of rows) {
    const k = leagueKeyOfLabel(h.league)
    const pl = pipelineOfKey(k, h.league)
    if (pl === 'other') continue
    if (pl === 'USjr') { usJr = true; continue }
    return pl
  }
  return usJr ? 'USjr' : 'other'
}

interface Loc { key: string; tier: 'nhl' | 'ahl' | 'world' | 'fa'; teamId?: string; amateur: boolean }

interface Move { id: string; name: string; age: number; ovr: number; nat: string; from: string; to: string; nhlGp: number }

export interface WorldYear {
  year: number
  /** NHL opening-night rosters by pipeline. */
  stock?: Record<Pipeline, number>
  stockEuroNat?: number
  /** Debuts in this season (first NHL game ever). */
  debuts?: Array<{ name: string; pipeline: Pipeline; age: number }>
  /** Summer moves into this season (prev opening -> this opening). */
  nhlToWorld?: Move[]
  worldToNhl?: Move[]
  ncaaOut?: Array<{ name: string; age: number; years: number; drafted: boolean; to: string }>
  ncaaAges?: Record<number, number>
  ncaaYearsOnRoster?: Record<number, number>
  playoffClubs?: string[]
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export class WorldCensus {
  readonly years: WorldYear[] = []
  private prev: Map<string, Loc> | null = null
  private prevYear = -1
  private seenOpening = -1
  private seenPlayoffs = -1

  private rowFor(year: number): WorldYear {
    let r = this.years.find((y) => y.year === year)
    if (!r) { r = { year }; this.years.push(r) }
    return r
  }

  private locate(c: any): Map<string, Loc> {
    const compOf = new Map<string, { key: string; amateur: boolean }>()
    for (const comp of c.data.league.competitions ?? []) {
      const key = canonicalLeagueKey(comp.abbrev, comp.name)
      const amateur = comp.upperAgeLimit !== undefined || CHL.has(key) || US_JR.has(key) || key === 'NCAA' || /u\d\d|j\d\d|junior|jr/i.test(comp.name) || ['MHL', 'J20', 'U20SM', 'CZEJR', 'SVKJR', 'DNL'].includes(key)
      for (const tid of comp.teamIds) compOf.set(tid as string, { key, amateur })
    }
    const out = new Map<string, Loc>()
    for (const t of c.data.teams.values() as Iterable<Team>) {
      const tier = t.tier === 'ahl' ? 'ahl' : t.tier === 'world' ? 'world' : 'nhl'
      const comp = compOf.get(t.id as string)
      const key = tier === 'nhl' ? 'NHL' : tier === 'ahl' ? 'AHL' : comp?.key ?? '?'
      for (const pid of t.roster) out.set(pid as string, { key, tier, teamId: t.id as string, amateur: tier === 'world' && !!comp?.amateur })
    }
    return out
  }

  private nhlGpIn(p: Player, season: number): number {
    return p.stats.filter((s) => s.season === season && (s.league ?? 'nhl') === 'nhl').reduce((a, s) => a + s.gamesPlayed, 0)
  }

  private firstNhlSeason(p: Player): number | null {
    let first: number | null = null
    for (const h of p.careerHistory ?? []) if (h.gamesPlayed > 0 && leagueKeyOfLabel(h.league) === 'NHL') first = first === null ? h.year : Math.min(first, h.year)
    for (const s of p.stats) if ((s.league ?? 'nhl') === 'nhl' && s.gamesPlayed > 0) first = first === null ? s.season : Math.min(first, s.season)
    return first
  }

  observe(career: Career): void {
    const c = career as any
    const year: number = c.year
    if (c.phase === 'playoffs' && this.seenPlayoffs !== year && c.playoffs) {
      this.seenPlayoffs = year
      const ids = new Set<string>()
      for (const s of c.playoffs.rounds?.[0]?.series ?? []) { ids.add(s.highSeedTeamId); ids.add(s.lowSeedTeamId) }
      this.rowFor(year).playoffClubs = [...ids].map((id) => c.data.teams.get(id)?.abbreviation ?? id)
    }
    if (!c.offseason && c.phase === 'regularSeason' && this.seenOpening !== year) {
      this.seenOpening = year
      this.openingNight(c, year)
    }
  }

  /** Call once after the run so the final season's debuts are counted. */
  finish(career: Career): void {
    const c = career as any
    this.countDebuts(c, c.year)
  }

  private countDebuts(c: any, season: number): void {
    const row = this.rowFor(season)
    if (row.debuts) return
    const debuts: WorldYear['debuts'] = []
    const ageShift = c.year - season
    for (const p of c.data.players.values() as Iterable<Player>) {
      if (this.firstNhlSeason(p) !== season) continue
      if (this.nhlGpIn(p, season) <= 0) continue
      debuts.push({ name: p.name, pipeline: pipelineOf(p, season), age: p.age - ageShift })
    }
    row.debuts = debuts
  }

  private openingNight(c: any, year: number): void {
    const row = this.rowFor(year)
    const loc = this.locate(c)
    const players: Map<PlayerId, Player> = c.data.players
    // Stock: NHL rosters by pipeline.
    const stock: Record<Pipeline, number> = { CHL: 0, NCAA: 0, USjr: 0, Europe: 0, other: 0 }
    let euroNat = 0
    for (const [id, l] of loc) {
      if (l.tier !== 'nhl') continue
      const p = players.get(id as PlayerId)
      if (!p) continue
      stock[pipelineOf(p, year)]++
      if (!NA.has((p.nationality ?? '').toLowerCase())) euroNat++
    }
    row.stock = stock
    row.stockEuroNat = euroNat
    // NCAA census.
    const ages: Record<number, number> = {}
    const yrs: Record<number, number> = {}
    for (const [id, l] of loc) {
      if (l.key !== 'NCAA') continue
      const p = players.get(id as PlayerId)
      if (!p) continue
      ages[p.age] = (ages[p.age] ?? 0) + 1
      const n = 1 + (p.careerHistory ?? []).filter((h) => h.year < year && leagueKeyOfLabel(h.league) === 'NCAA').length
      yrs[n] = (yrs[n] ?? 0) + 1
    }
    row.ncaaAges = ages
    row.ncaaYearsOnRoster = yrs
    if (this.prev && this.prevYear === year - 1) {
      this.countDebuts(c, year - 1)
      const nhlToWorld: Move[] = []
      const worldToNhl: Move[] = []
      const ncaaOut: NonNullable<WorldYear['ncaaOut']> = []
      for (const [id, before] of this.prev) {
        const p = players.get(id as PlayerId)
        if (!p || p.retiredYear !== undefined) continue
        const now = loc.get(id)
        if (!now) continue
        const move = (): Move => ({ id, name: p.name, age: p.age, ovr: Math.round(ratedOverall(p)), nat: p.nationality ?? '?', from: before.key, to: now.key, nhlGp: this.nhlGpIn(p, year - 1) })
        if ((before.tier === 'nhl' || before.tier === 'ahl') && now.tier === 'world' && !now.amateur && this.nhlGpIn(p, year - 1) > 0) nhlToWorld.push(move())
        if (before.tier === 'world' && !before.amateur && (now.tier === 'nhl' || now.tier === 'ahl')) worldToNhl.push(move())
        if (before.key === 'NCAA' && now.key !== 'NCAA') {
          const years = (p.careerHistory ?? []).filter((h) => h.year < year && leagueKeyOfLabel(h.league) === 'NCAA').length
          ncaaOut.push({ name: p.name, age: p.age, years, drafted: !!p.nhlDrafted, to: now.key })
        }
      }
      row.nhlToWorld = nhlToWorld
      row.worldToNhl = worldToNhl
      row.ncaaOut = ncaaOut
    }
    this.prev = loc
    this.prevYear = year
  }

  render(career: Career): string {
    const c = career as any
    const L: string[] = []
    const pct = (n: number, d: number): string => (d > 0 ? `${Math.round((n / d) * 1000) / 10}%` : '-')
    const med = (xs: number[]): number => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)]! : 0 }
    const avg = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-')
    for (const r of [...this.years].sort((a, b) => a.year - b.year)) {
      L.push(`== ${r.year}`)
      if (r.stock) {
        const tot = Object.values(r.stock).reduce((a, b) => a + b, 0)
        L.push(`  NHL opening rosters by pipeline (${tot}): ` + (Object.keys(r.stock) as Pipeline[]).map((k) => `${k} ${r.stock![k]} (${pct(r.stock![k], tot)})`).join(', ') + ` | non-North-American by birth ${r.stockEuroNat} (${pct(r.stockEuroNat ?? 0, tot)})`)
      }
      if (r.debuts) {
        const by = new Map<Pipeline, number[]>()
        for (const d of r.debuts) { const a = by.get(d.pipeline) ?? []; a.push(d.age); by.set(d.pipeline, a) }
        L.push(`  NHL debuts: ${r.debuts.length} — ` + [...by].map(([k, a]) => `${k} ${a.length} (${pct(a.length, r.debuts!.length)}, age avg ${avg(a)} med ${med(a)})`).join(', '))
      }
      if (r.nhlToWorld) {
        const eu = r.nhlToWorld.filter((m) => !NA.has(m.nat.toLowerCase()))
        const regulars = r.nhlToWorld.filter((m) => m.nhlGp >= 40)
        L.push(`  NHL men (any NHL GP last season) to a senior world club: ${r.nhlToWorld.length} (Europeans by birth ${eu.length}, 40+ GP regulars ${regulars.length}, age avg ${avg(r.nhlToWorld.map((m) => m.age))})`)
        const dest = new Map<string, number>()
        for (const m of r.nhlToWorld) dest.set(m.to, (dest.get(m.to) ?? 0) + 1)
        L.push(`    destinations: ${[...dest].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`)
        for (const m of r.nhlToWorld.filter((x) => x.nhlGp >= 20).slice(0, 12)) L.push(`    ${m.name} (${m.nat}, ${m.age}, ovr ${m.ovr}, ${m.nhlGp} GP) ${m.from} -> ${m.to}`)
      }
      if (r.worldToNhl) {
        const fromKey = new Map<string, number>()
        for (const m of r.worldToNhl) fromKey.set(m.from, (fromKey.get(m.from) ?? 0) + 1)
        L.push(`  Senior world club men to NHL/AHL rosters: ${r.worldToNhl.length} (to NHL roster ${r.worldToNhl.filter((m) => m.to === 'NHL').length}) from ${[...fromKey].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`)
        for (const m of r.worldToNhl.slice(0, 8)) L.push(`    ${m.name} (${m.nat}, ${m.age}, ovr ${m.ovr}) ${m.from} -> ${m.to}`)
      }
      if (r.ncaaAges) L.push(`  NCAA rosters by age: ${JSON.stringify(r.ncaaAges)} | by season in college: ${JSON.stringify(r.ncaaYearsOnRoster)}`)
      if (r.ncaaOut) {
        const pro = r.ncaaOut.filter((x) => x.to === 'NHL' || x.to === 'AHL')
        const byYears = new Map<number, number>()
        for (const x of pro) byYears.set(x.years, (byYears.get(x.years) ?? 0) + 1)
        L.push(`  Left NCAA: ${r.ncaaOut.length}; to NHL/AHL ${pro.length} (undrafted ${pro.filter((x) => !x.drafted).length}); seasons in college of those: ${[...byYears].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${k}y ${n}`).join(', ')}; other destinations ${JSON.stringify(Object.fromEntries([...new Set(r.ncaaOut.map((x) => x.to))].map((k) => [k, r.ncaaOut!.filter((x) => x.to === k).length])))}`)
      }
    }
    // International.
    const intl = (c.data.league.worldHistory?.international ?? []) as any[]
    const nhlAbbr = new Set<string>(c.data.league.teams.map((id: string) => c.data.teams.get(id)?.abbreviation))
    L.push('== International')
    for (const e of intl.sort((a, b) => a.year - b.year)) {
      const squads: Array<[string, Array<[string, string, string, number, string]>]> = e.squads ?? []
      const men = squads.flatMap(([, s]) => s)
      const nhlMen = men.filter((m) => nhlAbbr.has(m[4]))
      const po = new Set(this.years.find((y) => y.year === e.year)?.playoffClubs ?? [])
      const fromPo = nhlMen.filter((m) => po.has(m[4]))
      L.push(`  ${e.year} ${e.kind}: ${squads.length} nations, ${men.length} men, NHL ${nhlMen.length} (${pct(nhlMen.length, men.length)}), from playoff clubs ${fromPo.length}, declined ${(e.declined ?? []).length}, gold ${e.gold}`)
    }
    return L.join('\n')
  }
}
