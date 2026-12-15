/**
 * The career as the card printer sees it (docs/CARD-PACKS.md): who is in the league, how good each man
 * is this season, his printed facts, and his standing in the hobby. Read only: every field is derived
 * from state other systems own, and nothing here draws a random number.
 *
 * Level (tier) = rank by rating among the league's men at the same position, so it holds on any
 * database. Standing (the moving half of book value) = that rank, this season's production, awards,
 * round career numbers and the Hall. Potential is never read: a prospect's card moves when he does
 * something, not when the engine knows he will.
 */
import type { LeagueData } from '@data/generate'
import { asPlayerId, asTeamId, type Player, type PlayerId, type TeamId } from '@domain'
import type { GamePlayerStat } from '@engine/shared/outcome'
import type { AwardRecord, LegendRecord } from '@engine/story/records'
import type { HallMember } from '@engine/story/hall'
import { ratedOverall } from '@engine/ratings/composites'
import type { ClubLegend } from './views'
import type { CardCandidate, CardFacts, CardLine, CardTier, CardWorld, LegendCandidate } from './cardPacks'

type Totals = ReadonlyMap<PlayerId, GamePlayerStat>
type Counts = ReadonlyMap<PlayerId, number>

export interface CardSource {
  data: LeagueData
  seed: number
  year: number
  date: string
  userTeamId: TeamId
  totals: Totals
  gp: Counts
  goalieWins: Counts
  shutouts: Counts
  ahlTotals: Totals
  ahlGp: Counts
  worldTotals: ReadonlyMap<PlayerId, { goals: number; assists: number; saves: number; shotsAgainst: number }>
  worldGp: Counts
  /** the label the database uses for this league in career histories, if any */
  homeLeague: string | null
  career(pid: PlayerId): { goals: number; assists: number; gamesPlayed: number; shutouts: number }
  isRookie(p: Player): boolean
  awards: readonly AwardRecord[]
  hall: readonly HallMember[]
  legends: readonly ClubLegend[]
  /** the record book's retired men: their numbers go on a legend's back */
  retired: readonly LegendRecord[]
}

type Group = 'F' | 'D' | 'G'
const groupOf = (pos: string): Group => (pos === 'D' ? 'D' : pos === 'G' ? 'G' : 'F')

/** Last rank of Diamond / Gold / Silver in a 32-club league, by position. */
const TIER_CUTS: Record<Group, readonly [number, number, number]> = { F: [14, 75, 270], D: [6, 36, 140], G: [3, 12, 38] }
/** One rank at a thinner position is worth more: put D and G on the forwards' scale. */
const RANK_SCALE: Record<Group, number> = { F: 1, D: 2.2, G: 4.6 }
/** Games before a season line is worth printing as this season's. */
const LINE_MIN_GP = 10

export function tierOfRank(rank: number, group: Group, clubs: number): CardTier {
  const r = (rank * 32) / Math.max(1, clubs)
  const [d, g, s] = TIER_CUTS[group]
  return r < d ? 3 : r < g ? 2 : r < s ? 1 : 0
}

/** The level half of a man's standing, from his 0-based rank at his position. */
export function levelStature(rank: number, group: Group, clubs: number): number {
  const r = ((rank * 32) / Math.max(1, clubs)) * RANK_SCALE[group]
  return 1.5 + 70 * Math.exp(-r / 18) + 22 * Math.exp(-r / 110)
}

const AWARD_WORTH: Record<string, number> = { 'Most Valuable Player': 60, 'Stanley Cup': 5 }
const AWARD_DEFAULT = 32

/** Awards, round numbers and the Hall: what a career has banked for good. */
export function bankedStature(a: { awards: readonly string[]; goals: number; points: number; gp: number; shutouts: number; hall: boolean }): number {
  let v = 0
  // each further win of the same award adds less, so a dynasty does not print money
  const seen = new Map<string, number>()
  for (const name of a.awards) {
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    v += (AWARD_WORTH[name] ?? AWARD_DEFAULT) / n
  }
  if (a.goals >= 500) v += 45
  else if (a.goals >= 300) v += 12
  if (a.points >= 1000) v += 45
  if (a.gp >= 1000) v += 12
  if (a.shutouts >= 50) v += 35
  if (a.hall) v += 90
  return v
}

/**
 * A man's rate of production: this season once he has twenty games (or 400 shots faced), last season
 * until then, so no card loses value in October for a season that has not been played.
 */
function productionOf(p: Player, gp: number, t: GamePlayerStat | undefined, year: number): number {
  const rate = (games: number, points: number, saves: number, against: number): number =>
    p.position === 'G' ? (against >= 400 ? saves / against : -1) : games >= 20 ? points / games : -1
  const now = t ? rate(gp, t.goals + t.assists, t.saves, t.shotsAgainst) : -1
  if (now > 0) return now
  const last = p.stats.find((s) => s.season === year - 1 && s.league !== 'ahl')
  if (last) return rate(last.gamesPlayed, last.ev.goals + last.pp.goals + last.pk.goals + last.ev.assists + last.pp.assists + last.pk.assists, last.saves, last.shotsAgainst)
  return -1
}

const slug = (name: string): string => `lg:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

export function buildCardWorld(src: CardSource): CardWorld {
  const { data } = src
  const uid = src.userTeamId
  const clubs = data.league.teams.length
  const clubIds = new Set<TeamId>(data.league.teams)

  /* who is where, once */
  const clubOf = new Map<string, TeamId>()
  for (const t of data.teams.values()) {
    if (clubIds.has(t.id)) for (const id of t.roster) clubOf.set(id as string, t.id)
    else for (const id of t.roster) if (!clubOf.has(id as string)) clubOf.set(id as string, t.id)
  }
  const rank = new Map<string, number>()
  const prodRank = new Map<string, number>()
  const clubPts = new Map<string, number>()
  let ready = false
  const prepare = (): void => {
    if (ready) return
    ready = true
    const by: Record<Group, Array<{ id: string; r: number; p: number }>> = { F: [], D: [], G: [] }
    const perClub = new Map<string, Array<{ id: string; pts: number }>>()
    for (const tid of data.league.teams) {
      for (const id of data.teams.get(tid)?.roster ?? []) {
        const p = data.players.get(id)
        if (!p) continue
        const t = src.totals.get(id)
        const gp = src.gp.get(id) ?? 0
        const pts = t ? t.goals + t.assists : 0
        const g = groupOf(p.position)
        const prod = productionOf(p, gp, t, src.year)
        by[g].push({ id: id as string, r: ratedOverall(p), p: prod })
        if (gp >= 20 && g !== 'G') {
          const l = perClub.get(tid as string) ?? []
          l.push({ id: id as string, pts })
          perClub.set(tid as string, l)
        }
      }
    }
    for (const g of ['F', 'D', 'G'] as const) {
      const tie = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      ;[...by[g]].sort((a, b) => b.r - a.r || tie(a, b)).forEach((x, i) => rank.set(x.id, i))
      ;[...by[g]].filter((x) => x.p > 0).sort((a, b) => b.p - a.p || tie(a, b)).forEach((x, i) => prodRank.set(x.id, i))
    }
    for (const l of perClub.values()) l.sort((a, b) => b.pts - a.pts || (a.id < b.id ? -1 : 1)).forEach((x, i) => { if (x.pts > 0) clubPts.set(x.id, i + 1) })
  }

  const candidateOf = (p: Player): CardCandidate | null => {
    prepare()
    if (p.retiredYear !== undefined) return null
    const pid = p.id as string
    const tid = clubOf.get(pid)
    const team = tid ? data.teams.get(tid) : undefined
    if (tid && clubIds.has(tid)) {
      return { pid, tier: tierOfRank(rank.get(pid) ?? 9999, groupOf(p.position), clubs), where: 'club', org: tid === uid }
    }
    if (team?.tier === 'ahl') return { pid, tier: 0, where: 'farm', org: team.parentTeamId === uid || p.rightsTeamId === uid }
    if (p.rightsTeamId && clubIds.has(p.rightsTeamId)) return { pid, tier: 0, where: 'prospect', org: p.rightsTeamId === uid }
    return null
  }

  let pool: CardCandidate[] | null = null
  const poolOf = (): CardCandidate[] => {
    if (pool) return pool
    pool = []
    for (const p of data.players.values()) {
      const c = candidateOf(p)
      if (c) pool.push(c)
    }
    // a fixed order, whatever order the save's player map is in
    pool.sort((a, b) => (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0))
    return pool
  }

  const statLine = (g: boolean, t: { goals: number; assists: number; saves: number; shotsAgainst: number }, gp: number, w?: number, so?: number): CardLine =>
    g ? { gp, w: w ?? 0, so: so ?? 0, sv: t.shotsAgainst > 0 ? Math.round((t.saves / t.shotsAgainst) * 1000) : 0 } : { gp, g: t.goals, a: t.assists }

  /** This season's line where he has one, else the last season on his record. */
  const lineOf = (p: Player): CardLine | undefined => {
    const g = p.position === 'G'
    const here = src.totals.get(p.id), hereGp = src.gp.get(p.id) ?? 0
    const farm = src.ahlTotals.get(p.id), farmGp = src.ahlGp.get(p.id) ?? 0
    const away = src.worldTotals.get(p.id), awayGp = src.worldGp.get(p.id) ?? 0
    const now: Array<{ gp: number; line: () => CardLine }> = []
    if (here && hereGp > 0) now.push({ gp: hereGp * 1.5, line: () => ({ y: src.year, ...statLine(g, here, hereGp, src.goalieWins.get(p.id), src.shutouts.get(p.id)) }) })
    if (farm && farmGp > 0) now.push({ gp: farmGp, line: () => ({ y: src.year, lg: 'Farm', ...farmLine(statLine(g, farm, farmGp)) }) })
    if (away && awayGp > 0) now.push({ gp: awayGp, line: () => ({ y: src.year, lg: leagueNameOf(p), ...farmLine(statLine(g, away, awayGp)) }) })
    now.sort((a, b) => b.gp - a.gp)
    if (now[0] && now[0].gp >= LINE_MIN_GP) return now[0].line()
    let best: CardLine | undefined
    for (const s of p.stats) {
      if (s.gamesPlayed <= 0 || (best?.y ?? -1) > s.season || (best?.y === s.season && best.gp >= s.gamesPlayed)) continue
      const t = { goals: s.ev.goals + s.pp.goals + s.pk.goals, assists: s.ev.assists + s.pp.assists + s.pk.assists, saves: s.saves, shotsAgainst: s.shotsAgainst }
      const l = statLine(g, t, s.gamesPlayed, s.wins, s.shutouts)
      best = { y: s.season, ...(s.league === 'ahl' ? { lg: 'Farm', ...farmLine(l) } : l) }
    }
    for (const h of p.careerHistory ?? []) {
      if (h.gamesPlayed <= 0 || (best?.y ?? -1) > h.year || (best?.y === h.year && best.gp >= h.gamesPlayed)) continue
      const l = statLine(g, { goals: h.goals, assists: h.assists, saves: h.saves, shotsAgainst: h.saves + h.goalsAgainst }, h.gamesPlayed, h.wins, h.shutouts)
      best = { y: h.year, ...(h.league === src.homeLeague ? {} : { lg: h.league }), ...l }
    }
    return best ?? now[0]?.line()
  }
  /** Goalie decisions are not kept below the top league: print games and save percentage only. */
  const farmLine = (l: CardLine): CardLine => {
    const { w: _w, so: _so, ...rest } = l
    void _w; void _so
    return rest
  }
  const leagueNameOf = (p: Player): string => {
    const tid = clubOf.get(p.id as string)
    return (data.league.competitions ?? []).find((c) => tid && c.teamIds.includes(tid))?.name ?? 'Other leagues'
  }

  const factsOf = (pid: string): CardFacts | null => {
    const p = data.players.get(asPlayerId(pid))
    if (!p) return null
    prepare()
    const cand = candidateOf(p)
    // a prospect playing elsewhere wears the sweater of the club that holds him
    const tid = cand?.where === 'prospect' ? p.rightsTeamId : clubOf.get(pid)
    const team = tid ? data.teams.get(tid) : undefined
    const c = src.career(p.id)
    const g = p.position === 'G'
    const line = lineOf(p)
    return {
      name: p.name, pos: p.position, age: p.age,
      ...(p.jerseyNumber ? { num: p.jerseyNumber } : {}),
      ...(team ? { tid: team.id as string, team: team.name } : {}),
      ...(p.faceId ? { faceId: p.faceId } : {}),
      ...(p.handedness ? { hand: p.handedness === 'L' ? 'L' as const : 'R' as const } : {}),
      ...(p.nationality ? { nat: p.nationality } : {}),
      ...(p.heightCm ? { ht: p.heightCm } : {}),
      ...(p.weightKg ? { wt: p.weightKg } : {}),
      ...(p.draftYear && p.draftOverall ? { draft: { y: p.draftYear, r: p.draftRound ?? 1, o: p.draftOverall, ...(p.draftClub ? { club: p.draftClub } : {}) } } : {}),
      ...(line ? { line } : {}),
      ...(c.gamesPlayed > 0 ? { career: g ? { gp: c.gamesPlayed, so: c.shutouts } : { gp: c.gamesPlayed, g: c.goals, a: c.assists } } : {}),
      ...(cand && cand.where !== 'club' ? { where: cand.where } : {}),
      ...(cand?.where === 'club' && src.isRookie(p) ? { rookie: true } : {}),
      ...(clubPts.has(pid) ? { clubRank: clubPts.get(pid)! } : {}),
    }
  }

  /* legends: the club's own retired men and numbers, then the Hall */
  let legends: LegendCandidate[] | null = null
  const legendsOf = (): LegendCandidate[] => {
    if (legends) return legends
    const by = new Map<string, LegendCandidate>()
    const team = data.teams.get(uid)
    const book = new Map(src.retired.map((r) => [r.name.toLowerCase(), r]))
    const base = (pid: string | undefined, name: string, pos: string | undefined): { id: string; facts: CardFacts } => {
      const live = pid ? factsOf(pid) : null
      const r = book.get(name.toLowerCase())
      const at = pos ?? live?.pos ?? r?.position ?? ''
      if (!live && r && r.careerGames > 0) {
        const career: CardLine = at === 'G' ? { gp: r.careerGames, w: r.careerWins ?? 0, so: r.careerShutouts ?? 0 } : { gp: r.careerGames, g: r.careerGoals, a: Math.max(0, r.careerPoints - r.careerGoals) }
        return { id: pid ?? slug(name), facts: { name, pos: at, career } }
      }
      if (live) { const { age: _age, where: _where, ...rest } = live; void _age; void _where; return { id: pid!, facts: { ...rest, name } } }
      return { id: pid ?? slug(name), facts: { name, pos: at } }
    }
    const club = { ...(team ? { tid: uid as string, team: team.name } : {}) }
    const key = (name: string): string => name.toLowerCase()
    for (const r of team?.retiredNumbers ?? []) {
      const b = base(r.playerId, r.player, undefined)
      by.set(key(r.player), { pid: b.id, tier: 2, facts: { ...b.facts, ...club, num: r.number }, number: r.number, club: true })
    }
    for (const l of src.legends) {
      const b = base(data.players.has(asPlayerId(l.playerId)) ? l.playerId : undefined, l.name, l.position)
      const prev = by.get(key(l.name))
      const tier: CardTier = l.peakOverall >= 88 ? 3 : l.peakOverall >= 82 ? 2 : 1
      by.set(key(l.name), {
        pid: prev?.pid ?? b.id, tier: Math.max(prev?.tier ?? 0, tier) as CardTier, retiredYear: l.retiredYear, club: true,
        facts: { ...b.facts, ...(l.faceId ? { faceId: l.faceId } : {}), ...club, ...(prev?.number !== undefined ? { num: prev.number } : {}) },
        ...(prev?.number !== undefined ? { number: prev.number } : {}),
      })
    }
    for (const h of src.hall) {
      if (h.category !== 'player') continue
      const prev = by.get(key(h.name))
      if (prev) { prev.hall = h.classYear; prev.tier = 3; continue }
      const b = base(h.playerId, h.name, h.position)
      // the Hall knows no club for a man the save never saw: his card carries none
      by.set(key(h.name), { pid: b.id, tier: 3, facts: b.facts, hall: h.classYear, club: false })
    }
    legends = [...by.values()].sort((a, b) => (a.pid < b.pid ? -1 : 1))
    return legends
  }

  const awardsOf = new Map<string, string[]>()
  for (const a of src.awards) {
    // another league's honours and national-team medals do not move this hobby
    if (a.scope || /medal|Olympic|World Championship/.test(a.award)) continue
    const l = awardsOf.get(a.playerId) ?? []
    l.push(a.award)
    awardsOf.set(a.playerId, l)
  }
  const hallIds = new Set(src.hall.flatMap((h) => (h.playerId ? [h.playerId] : [])))
  const LEGEND_STATURE: Record<CardTier, number> = { 0: 6, 1: 10, 2: 28, 3: 60 }
  const stature = (pid: string): number => {
    prepare()
    const p = data.players.get(asPlayerId(pid))
    if (!p || p.retiredYear !== undefined) {
      const l = legendsOf().find((x) => x.pid === pid)
      if (l) return LEGEND_STATURE[l.tier] + (l.hall !== undefined ? 30 : 0) + (l.number !== undefined ? 15 : 0)
      // a legend printed at a club you have since left keeps a legend's standing
      if (!p) return pid.startsWith('lg:') ? LEGEND_STATURE[2] : 1
    }
    const c = src.career(p.id)
    const banked = bankedStature({ awards: awardsOf.get(pid) ?? [], goals: c.goals, points: c.goals + c.assists, gp: c.gamesPlayed, shutouts: c.shutouts, hall: hallIds.has(pid) })
    const r = rank.get(pid)
    const g = groupOf(p.position)
    const level = p.retiredYear === undefined && r !== undefined ? levelStature(r, g, clubs) : 1.5
    const pr = prodRank.get(pid)
    const season = pr === undefined ? 0 : 30 * Math.exp((-pr * RANK_SCALE[g] * 32) / Math.max(1, clubs) / 8)
    return level + season + banked
  }

  return {
    seed: src.seed, year: src.year, date: src.date, clubName: data.teams.get(uid)?.name ?? 'club',
    pool: poolOf,
    candidate: (pid) => { const p = data.players.get(asPlayerId(pid)); return p ? candidateOf(p) : null },
    facts: factsOf, legends: legendsOf, stature,
  }
}

/** Farm club → its parent; anything else is itself. */
export function parentClub(data: LeagueData, tid: string): string {
  return (data.teams.get(asTeamId(tid))?.parentTeamId as string | undefined) ?? tid
}
