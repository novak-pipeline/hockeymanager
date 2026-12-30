/**
 * The career as the card printer sees it (docs/CARD-PACKS.md): who is in the league, how good each man
 * is this season, his printed facts, and his standing in the hobby. Read only: every field is derived
 * from state other systems own, and nothing here draws a random number.
 *
 * Level (tier) = rank by rating among the league's men at the same position, so it holds on any
 * database. Standing (the moving half of book value) = what his career has banked (points, goals, wins,
 * games, Cups, awards, the Hall), plus his rank and this season's production. A man who has made it keeps
 * the best standing he ever had. Potential is never read: a prospect's card moves when he does something,
 * not when the engine knows he will.
 */
import type { LeagueData } from '@data/generate'
import { asPlayerId, asTeamId, type Player, type PlayerId, type TeamId } from '@domain'
import type { GamePlayerStat } from '@engine/shared/outcome'
import type { AwardRecord, LegendRecord } from '@engine/story/records'
import type { HallMember } from '@engine/story/hall'
import { ratedOverall } from '@engine/ratings/composites'
import type { ClubStatusRecord } from '@engine/story/clubStatus'
import type { ImportedCareer } from '@engine/story/careerLedger'
import { scoutLine, seasonWords } from '@engine/story/cardCopy'
import type { SetMan, SetSeason, SetSource } from './cardSets'
import type { ClubLegend } from './views'
import type { CardCandidate, CardFacts, CardLine, CardStanding, CardTier, CardWorld, LegendCandidate, LegendPrint } from './cardPacks'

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
  /** career wins of a goalie, the imported seasons included */
  goalieCareerWins?(p: Player): number
  /** player id → playoff MVP awards won since the save began */
  playoffMvps?: ReadonlyMap<string, number>
  /** what the database recorded of him in this league before the save; null = no record at all */
  imported(p: Player): ImportedCareer | null
  /** the club's own read of one attribute on the profile's 1–20 scale; undefined = not watched enough */
  read?(p: Player, key: string): number | undefined
  awards: readonly AwardRecord[]
  hall: readonly HallMember[]
  legends: readonly ClubLegend[]
  /** the record book's retired men: their numbers go on a legend's back */
  retired: readonly LegendRecord[]
  /** The portrait of a great from before the career (career/faceDesk.ts). */
  pastFace?: (name: string) => string | undefined
  /** every club's earned standings: its legends and icons, with their numbers there */
  clubRecords: readonly ClubStatusRecord[]
  /** player id → club abbreviation, from the all-time record book */
  recordClub: ReadonlyMap<string, string>
  /** the league's names for its trophies */
  awardName(id: string): string
  cupName: string
}

/** Earliest season the Hall's dates can be trusted: imported record books mark "unknown" as 1900. */
const KNOWN_YEAR = 1917
/** A man with no record anywhere this young has no career to hide in a league's first season. */
const FRESH_LEAGUE_ROOKIE_AGE = 20
const DEBUT_MAX_AGE = 24

/**
 * Does the database have careers, but not the season just before the save began? Asked of that season
 * itself: the save goes on adding other leagues' seasons to the same histories, so the newest row says nothing.
 */
export function missingLastSeason(recorded: ReadonlySet<number>, firstYear: number): boolean {
  return !recorded.has(firstYear - 1) && [...recorded].some((y) => y < firstYear - 1)
}

/**
 * Is this his first season in the league? Evidence only, because a Rookie Card is a claim for good:
 *  - a game in the league in an earlier season, watched or imported, says no;
 *  - drafted since the save began: yes;
 *  - in the save's first season the past is only what the database recorded. If the database is missing
 *    the season before (`gap`), a clean sheet proves nothing and he gets no card; with no database
 *    record at all, only the very young and the league's own rookie of the year count;
 *  - later on the save has watched him since its first day, so a clean sheet is proof.
 */
export function isRookieSeason(a: {
  age: number; year: number; firstYear: number
  playedBefore: boolean
  imported: { gamesPlayed: number } | null
  /** the database keeps careers for this league at all */
  hasDatabase: boolean
  /** the database stops short of the season before the save */
  gap: boolean
  draftYear?: number
  rookieAward?: boolean
}): boolean {
  if (a.playedBefore || (a.imported && a.imported.gamesPlayed > 0)) return false
  if ((a.draftYear !== undefined && a.draftYear >= a.firstYear)) return true
  if (a.year <= a.firstYear) {
    if (a.imported) return !a.gap
    return !a.hasDatabase && (a.rookieAward === true || a.age <= FRESH_LEAGUE_ROOKIE_AGE)
  }
  return a.imported !== null || a.age - (a.year - a.firstYear) <= DEBUT_MAX_AGE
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

const AWARD_WORTH: Record<string, number> = { 'Most Valuable Player': 60, 'Playoff MVP': 45, 'Stanley Cup': 18 }
const AWARD_DEFAULT = 32

export interface CareerRecord {
  /** one entry per win: awards, 'Playoff MVP', 'Stanley Cup' */
  awards: readonly string[]
  goals: number
  points: number
  gp: number
  shutouts: number
  wins?: number
  /** position: a defenceman's points are harder to come by, a goalie is judged on wins and shutouts */
  pos?: string
  hall: boolean
}

/**
 * What a career has banked for good: points, goals, games, wins, shutouts, Cups, awards, round numbers and
 * the Hall. Every part only ever grows, so nothing here can go down when a man gets old.
 */
export function bankedStature(a: CareerRecord): number {
  const goalie = a.pos === 'G'
  let v = 14 * Math.min(1.6, a.gp / (goalie ? 700 : 1000))
  if (goalie) {
    v += 75 * Math.pow((a.wins ?? 0) / 400, 1.2) + 35 * Math.pow(a.shutouts / 50, 1.1)
    if ((a.wins ?? 0) >= 300) v += 15
    if ((a.wins ?? 0) >= 400) v += 15
  } else {
    v += 60 * Math.pow(((a.pos === 'D' ? 1.5 : 1) * a.points) / 1000, 1.3) + 40 * Math.pow(((a.pos === 'D' ? 1.5 : 1) * a.goals) / 500, 1.4)
  }
  // each further win of the same award adds less, so a dynasty does not print money
  const seen = new Map<string, number>()
  for (const name of a.awards) {
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    v += (AWARD_WORTH[name] ?? AWARD_DEFAULT) / n
  }
  if (a.goals >= 300) v += 6
  if (a.goals >= 500) v += 14
  if (a.points >= 1000) v += 20
  if (a.gp >= 1000) v += 8
  if (a.shutouts >= 50) v += 10
  if (a.hall) v += HALL_WORTH
  return v
}

const HALL_WORTH = 90
/** Games after which a man has made it: from here on his cards never go below the best they have been. */
const MADE_IT = { skater: 300, goalie: 150 }

/** 0–1: how much of his best standing a man keeps whatever happens next. A prospect keeps none of his hype. */
export function madeIt(a: { gp: number; pos?: string; hall: boolean }): number {
  return a.hall ? 1 : Math.min(1, a.gp / (a.pos === 'G' ? MADE_IT.goalie : MADE_IT.skater))
}
/** What the end of a career adds: a finished record is a fifth more in demand. */
const RETIRED_LIFT = 0.2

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

/** A record book's line. It writes 0 for what nobody counted, so a zero that cannot be true is left out. */
function bookLine(r: LegendRecord, g: boolean): CardLine | undefined {
  if (g) return r.careerGames > 0 || (r.careerWins ?? 0) > 0 ? { gp: r.careerGames, w: r.careerWins ?? 0, ...(r.careerShutouts ? { so: r.careerShutouts } : {}) } : undefined
  return skaterLine(r.careerGames, r.careerGoals, r.careerPoints - r.careerGoals, r.careerPoints)
}
function recordLine(r: ClubStatusRecord, g: boolean): CardLine | undefined {
  if (g) return r.games > 0 || r.wins > 0 ? { gp: r.games, w: r.wins, ...(r.shutouts ? { so: r.shutouts } : {}) } : undefined
  // a name off the games list: nobody wrote down a point either way
  if (r.historical && r.goals === 0 && r.assists === 0 && r.points === 0) return r.games > 0 ? { gp: r.games } : undefined
  // known only as a goal scorer: his assists were never written down
  if (r.goals > 0 && r.assists === 0 && r.points <= r.goals) return { gp: r.games, g: r.goals }
  return skaterLine(r.games, r.goals || Math.max(0, r.points - r.assists), r.assists || Math.max(0, r.points - r.goals), r.points)
}
function skaterLine(gp: number, g: number, a: number, pts: number): CardLine | undefined {
  if (gp <= 0 && pts <= 0 && g <= 0) return undefined
  // points with no goals and no assists behind them: the split was never recorded
  if (pts > 0 && (g <= 0 || a <= 0)) return pts > 5 ? { gp, pts } : { gp, g, a }
  return { gp, g, a }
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

  /* who is a rookie, from what the save and its database can prove */
  let era: { first: number; gap: boolean } | null = null
  const eraOf = (): { first: number; gap: boolean } => {
    if (era) return era
    let first = src.year
    const recorded = new Set<number>()
    for (const p of data.players.values()) {
      for (const s of p.stats) if (s.season < first) first = s.season
      for (const h of p.careerHistory ?? []) recorded.add(h.year)
    }
    return (era = { first, gap: missingLastSeason(recorded, first) })
  }
  const rookieAwards = new Set(src.awards.filter((a) => a.award === 'Rookie of the Year' && !a.scope && a.year === src.year).map((a) => a.playerId))
  const rookies = new Map<string, boolean>()
  const isRookie = (p: Player): boolean => {
    const hit = rookies.get(p.id as string)
    if (hit !== undefined) return hit
    const e = eraOf()
    const v = isRookieSeason({
      age: p.age, year: src.year, firstYear: e.first, gap: e.gap, hasDatabase: src.homeLeague !== null,
      playedBefore: p.stats.some((s) => s.league !== 'ahl' && s.season < src.year && s.gamesPlayed > 0),
      imported: src.imported(p), ...(p.draftYear !== undefined ? { draftYear: p.draftYear } : {}), rookieAward: rookieAwards.has(p.id as string),
    })
    rookies.set(p.id as string, v)
    return v
  }

  const candidateOf = (p: Player): CardCandidate | null => {
    prepare()
    if (p.retiredYear !== undefined) return null
    const pid = p.id as string
    const tid = clubOf.get(pid)
    const team = tid ? data.teams.get(tid) : undefined
    if (tid && clubIds.has(tid)) {
      return { pid, tier: tierOfRank(rank.get(pid) ?? 9999, groupOf(p.position), clubs), where: 'club', org: tid === uid, ...(isRookie(p) ? { rookie: true } : {}) }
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
  /** His line in the top league for one season: live, or as archived. */
  const seasonLine = (pid: string, year: number): CardLine | undefined => {
    const p = data.players.get(asPlayerId(pid))
    if (!p) return undefined
    const g = p.position === 'G'
    const here = src.totals.get(p.id), hereGp = src.gp.get(p.id) ?? 0
    if (year === src.year && here && hereGp > 0) return { y: year, ...statLine(g, here, hereGp, src.goalieWins.get(p.id), src.shutouts.get(p.id)) }
    const s = p.stats.find((x) => x.season === year && x.league !== 'ahl' && x.gamesPlayed > 0)
    if (!s) return undefined
    return { y: year, ...statLine(g, { goals: s.ev.goals + s.pp.goals + s.pk.goals, assists: s.ev.assists + s.pp.assists + s.pk.assists, saves: s.saves, shotsAgainst: s.shotsAgainst }, s.gamesPlayed, s.wins, s.shutouts) }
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

  const clubByAbbr = new Map(data.league.teams.map((id) => { const t = data.teams.get(id); return [t?.abbreviation ?? '', t?.name ?? ''] as const }))
  /** His draft, when it is this league's: a database can carry a junior club's draft at sixteen instead. */
  const draftOf = (p: Player): Pick<CardFacts, 'draft'> => {
    if (!p.draftYear || !p.draftOverall || p.age - (src.year - p.draftYear) < 17) return {}
    return { draft: { y: p.draftYear, r: p.draftRound ?? 1, o: p.draftOverall, ...(p.draftClub ? { club: clubByAbbr.get(p.draftClub) || p.draftClub } : {}) } }
  }

  const factsOf = (pid: string, album = false): CardFacts | null => {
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
    const read = src.read
    const scout = album ? undefined : scoutLine({ pos: p.position, role: p.role, ...(read ? { read: (k: string) => read(p, k) } : {}), key: pid })
    return {
      name: p.name, pos: p.position, age: p.age,
      ...(p.jerseyNumber ? { num: p.jerseyNumber } : {}),
      ...(team ? { tid: team.id as string, team: team.name } : {}),
      ...(p.faceId ? { faceId: p.faceId } : {}),
      ...(p.handedness ? { hand: p.handedness === 'L' ? 'L' as const : 'R' as const } : {}),
      ...(p.nationality ? { nat: p.nationality } : {}),
      ...(p.birthplace ? { born: p.birthplace } : {}),
      ...(scout ? { scout } : {}),
      ...(p.heightCm ? { ht: p.heightCm } : {}),
      ...(p.weightKg ? { wt: p.weightKg } : {}),
      ...draftOf(p),
      ...(line ? { line } : {}),
      ...(c.gamesPlayed > 0 ? { career: g ? { gp: c.gamesPlayed, so: c.shutouts } : { gp: c.gamesPlayed, g: c.goals, a: c.assists } } : {}),
      ...(cand && cand.where !== 'club' ? { where: cand.where } : {}),
      ...(cand?.rookie ? { rookie: true } : {}),
      ...(clubPts.has(pid) ? { clubRank: clubPts.get(pid)! } : {}),
    }
  }

  /* closed seasons, for the curated sets and late printings */
  const clubByAbbrId = new Map(data.league.teams.map((id) => [data.teams.get(id)?.abbreviation ?? '', id as string]))
  const pointsOf = (l: CardLine): number => (l.g ?? 0) + (l.a ?? 0)
  const tiersThen = new Map<number, Map<string, CardTier>>()
  /** His level in a season gone by, from what he did in it: points among his position, wins for a goalie. */
  const tierThen = (pid: string, y: number): CardTier => {
    let of = tiersThen.get(y)
    if (!of) {
      tiersThen.set(y, (of = new Map()))
      const by: Record<Group, Array<{ id: string; v: number }>> = { F: [], D: [], G: [] }
      for (const p of data.players.values()) {
        const l = seasonLine(p.id as string, y)
        if (l) by[groupOf(p.position)].push({ id: p.id as string, v: p.position === 'G' ? l.w ?? 0 : pointsOf(l) })
      }
      for (const g of ['F', 'D', 'G'] as const) by[g].sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1)).forEach((x, i) => of!.set(x.id, tierOfRank(i, g, clubs)))
    }
    return of.get(pid) ?? 0
  }
  const lateFacts: NonNullable<CardWorld['lateFacts']> = (pid, year, draft) => {
    const p = data.players.get(asPlayerId(pid))
    const now = p ? factsOf(pid) : null
    if (!p || !now) return null
    // a retired man's age stands still from the summer he stopped
    const ageIn = (y: number): number => p.age - ((p.retiredYear ?? src.year) - y)
    const { where: _w, rookie: _r, clubRank: _c, line: _l, scout: _s, tid: _t, team: _n, ...rest } = now
    void _w; void _r; void _c; void _l; void _s; void _t; void _n
    if (draft && rest.draft) return { facts: { ...rest, age: ageIn(year) }, tier: 0, y: year }
    const played = p.stats.filter((x) => x.league !== 'ahl' && x.gamesPlayed > 0)
    const row = played.find((x) => x.season === year) ?? [...played].sort((a, b) => b.season - a.season)[0]
    const line = row ? seasonLine(pid, row.season) : undefined
    if (!row || !line) return null
    const team = data.teams.get(asTeamId(row.teamId))
    return { facts: { ...rest, age: ageIn(row.season), line, ...(team ? { tid: team.id as string, team: team.name } : {}) }, tier: tierThen(pid, row.season), y: row.season }
  }
  const manOf = (p: Player, why?: string): SetMan => ({ pid: p.id as string, name: p.name, pos: p.position, ...(why ? { why } : {}) })
  const withLine = (p: Player, y: number): SetMan => { const l = seasonLine(p.id as string, y); return manOf(p, l ? seasonWords(l) : undefined) }
  const seasonFor = (y: number): SetSeason => {
    const out: SetSeason = { rookies: [], awards: [], draft: [] }
    const alive = (id: string): Player | undefined => data.players.get(asPlayerId(id))
    const won = src.awards.filter((a) => a.year === y && !a.scope)
    const score = (p: Player): number => { const l = seasonLine(p.id as string, y); return l ? (p.position === 'G' ? (l.w ?? 0) * 2 : pointsOf(l)) : -1 }
    const best = (list: Player[]): Player[] => list.map((p) => ({ p, v: score(p) })).filter((x) => x.v >= 0).sort((a, b) => b.v - a.v || (a.p.id < b.p.id ? -1 : 1)).map((x) => x.p)
    const ranked = best([...data.players.values()])
    const leaders = (group: Group): SetMan[] => ranked.filter(p => groupOf(p.position) === group).slice(0, 3).map(p => withLine(p, y))
    out.leaders = { forwards: leaders('F'), defence: leaders('D'), goalies: leaders('G') }
    const cup = won.filter((a) => a.award === 'Stanley Cup')
    const clubId = cup[0] ? clubByAbbrId.get(cup[0].teamAbbr) : undefined
    if (clubId) {
      const men = best(cup.flatMap((a) => alive(a.playerId) ?? []))
      const of = (g: Group, n: number): Player[] => men.filter((p) => groupOf(p.position) === g).slice(0, n)
      out.champions = { club: data.teams.get(asTeamId(clubId))?.name ?? '', clubId, men: [...of('F', 3), ...of('D', 2), ...of('G', 1)].map((p) => withLine(p, y)) }
    }
    const named = new Map<string, string[]>()
    for (const a of won) if (a.award !== 'Stanley Cup' && !/medal|Olympic|World Championship/.test(a.award)) named.set(a.playerId, [...(named.get(a.playerId) ?? []), src.awardName(a.award)])
    for (const p of data.players.values()) if (p.marks?.some((m) => m.why === 'playoffMvp' && m.year === y)) named.set(p.id as string, [...(named.get(p.id as string) ?? []), src.awardName('Playoff MVP')])
    out.awards = [...named].flatMap(([id, l]) => { const p = alive(id); return p ? [manOf(p, l.join(', '))] : [] }).slice(0, 5)
    const e = eraOf()
    const roy = new Set(won.filter((a) => a.award === 'Rookie of the Year').map((a) => a.playerId))
    const fresh: Player[] = []
    for (const p of data.players.values()) {
      const l = seasonLine(p.id as string, y)
      if (!l || l.gp < 20) continue
      if (isRookieSeason({
        age: p.age - ((p.retiredYear ?? src.year) - y), year: y, firstYear: e.first, gap: e.gap, hasDatabase: src.homeLeague !== null,
        playedBefore: p.stats.some((x) => x.league !== 'ahl' && x.season < y && x.gamesPlayed > 0), imported: src.imported(p),
        ...(p.draftYear !== undefined ? { draftYear: p.draftYear } : {}), rookieAward: roy.has(p.id as string),
      })) fresh.push(p)
    }
    out.rookies = best(fresh).slice(0, 5).map((p) => withLine(p, y))
    const picks = new Map<number, Player>()
    for (const p of data.players.values()) {
      if (p.draftYear !== y + 1 || !p.draftOverall || p.draftOverall > 5 || !draftOf(p).draft || !(p.nhlDrafted || p.rightsTeamId || p.stats.length > 0)) continue
      if (!picks.has(p.draftOverall)) picks.set(p.draftOverall, p)
    }
    out.draft = [...picks].sort((a, b) => a[0] - b[0]).map(([o, p]) => manOf(p, `Pick ${o}`))
    if (y === src.year) out.topline = (data.teams.get(uid)?.lines?.forwards?.[0] ?? []).flatMap((id) => { const p = data.players.get(id); return p ? [withLine(p, y)] : [] })
    return out
  }
  const sets: SetSource = {
    clubId: uid as string, cupName: src.cupName, season: seasonFor,
    club: () => {
      const mine = (data.teams.get(uid)?.roster ?? []).flatMap((id) => data.players.get(id) ?? [])
      const top = [...mine].sort((a, b) => standing(b.id as string).now - standing(a.id as string).now || (a.id < b.id ? -1 : 1)).slice(0, 5)
      const old = legendsOf().filter((l) => l.facts.tid === (uid as string)).sort((a, b) => standing(b.pid).now - standing(a.pid).now || (a.pid < b.pid ? -1 : 1)).slice(0, 3)
      return {
        name: data.teams.get(uid)?.name ?? 'club',
        legends: old.map((l) => ({ pid: l.pid, name: l.facts.name, pos: l.facts.pos, ...(l.number !== undefined ? { why: `Number ${l.number}, retired` } : {}) })), men: top.map((p) => manOf(p)),
      }
    },
  }

  const awardsOf = new Map<string, string[]>()
  const cupsOf = new Map<string, number>()
  const honoursOf = new Map<string, Map<string, number>>()
  for (const a of src.awards) {
    // another league's honours and national-team medals do not move this hobby
    if (a.scope || /medal|Olympic|World Championship/.test(a.award)) continue
    const l = awardsOf.get(a.playerId) ?? []
    l.push(a.award)
    awardsOf.set(a.playerId, l)
    if (a.award === 'Stanley Cup') { cupsOf.set(a.playerId, (cupsOf.get(a.playerId) ?? 0) + 1); continue }
    const h = honoursOf.get(a.playerId) ?? new Map<string, number>()
    h.set(a.award, (h.get(a.award) ?? 0) + 1)
    honoursOf.set(a.playerId, h)
  }

  /* legends: every club's retired greats and numbers, the Hall, and the record book's retired men */
  let legends: LegendCandidate[] | null = null
  const legendsOf = (): LegendCandidate[] => {
    if (legends) return legends
    const key = (name: string): string => name.toLowerCase()
    interface Entry { name: string; pid?: string; pos?: string; faceId?: string; records: ClubStatusRecord[]; numbers: Array<{ tid: string; n: number }>; hall?: number | true; book?: LegendRecord; own?: ClubLegend }
    const by = new Map<string, Entry>()
    // a man still playing is not a legend yet, whatever an old record book calls him
    const playing = new Set<string>()
    const byId = new Map<string, Player>()
    for (const p of data.players.values()) { byId.set(p.id as string, p); if (p.retiredYear === undefined) playing.add(key(p.name)) }
    const entry = (name: string, pid: string | undefined, gone = false): Entry | null => {
      const live = pid ? byId.get(pid) : undefined
      if (live ? live.retiredYear === undefined : !gone && playing.has(key(name))) return null
      const k = key(name)
      let e = by.get(k)
      if (!e) by.set(k, (e = { name, records: [], numbers: [] }))
      if (live) e.pid = pid!
      return e
    }
    for (const tid of data.league.teams) for (const r of data.teams.get(tid)?.retiredNumbers ?? []) entry(r.player, r.playerId)?.numbers.push({ tid: tid as string, n: r.number })
    for (const r of src.clubRecords) {
      if (r.tier !== 'legend' && r.tier !== 'icon') continue
      const e = entry(r.name, r.playerId)
      if (!e) continue
      e.records.push(r)
      // the old record book knows two positions, goalie and everybody else
      if (!r.historical || r.position === 'G') e.pos ??= r.position
      if (r.faceId) e.faceId ??= r.faceId
    }
    for (const l of src.legends) {
      if (l.peakOverall < 82) continue
      const e = entry(l.name, l.playerId)
      if (!e) continue
      e.own = l
      e.pos ??= l.position
      if (l.faceId) e.faceId ??= l.faceId
    }
    for (const h of src.hall) {
      if (h.category !== 'player') continue
      // the Hall and a dated retirement settle it: a namesake still playing is somebody else
      const e = entry(h.name, h.playerId, !h.id.startsWith('hist-'))
      if (!e) continue
      e.hall = h.classYear >= KNOWN_YEAR + 28 ? h.classYear : true
      if (h.position) e.pos = h.position
    }
    for (const r of src.retired) {
      const great = r.hallOfFame || r.careerPoints >= 800 || (r.careerWins ?? 0) >= 300
      const e = great ? entry(r.name, r.playerId, r.retiredYear > KNOWN_YEAR) : by.get(key(r.name)) ?? null
      if (!e) continue
      e.book = r
      if (r.hallOfFame) e.hall ??= true
      if (r.position) e.pos ??= r.position
    }

    const abbrTeam = new Map(data.league.teams.map((id) => [data.teams.get(id)?.abbreviation ?? '', id as string]))
    const make = (e: Entry): LegendCandidate => {
      const live = e.pid ? byId.get(e.pid) : undefined
      const pos = live?.position ?? e.pos ?? ''
      const g = pos === 'G'
      // his best-known club: where he played most; a retired number, then the record book, when nobody counted
      const best = [...e.records].sort((a, b) => b.games - a.games || b.points - a.points || (a.teamId < b.teamId ? -1 : 1))[0]
      const games = new Map<string, number>()
      for (const x of live?.stats ?? []) if (x.league !== 'ahl' && clubIds.has(asTeamId(x.teamId))) games.set(x.teamId, (games.get(x.teamId) ?? 0) + x.gamesPlayed)
      const most = [...games].sort((a, b) => b[1] - a[1])[0]?.[0]
      const own = e.numbers.find((n) => n.tid === (uid as string))
      const bookAbbr = e.book ? src.recordClub.get(e.book.playerId) : undefined
      const tid = best?.teamId ?? own?.tid ?? e.numbers[0]?.tid ?? most ?? (bookAbbr ? abbrTeam.get(bookAbbr) : undefined)
      const team = tid ? data.teams.get(asTeamId(tid)) : undefined
      const rafters = e.numbers.find((n) => n.tid === tid)?.n ?? best?.numberRetired
      const num = rafters ?? e.numbers[0]?.n ?? live?.jerseyNumber

      const totals = live ? src.career(live.id) : null
      const club = best ? recordLine(best, g) : undefined
      const book = e.book ? bookLine(e.book, g) : undefined
      const pts = (l: CardLine | undefined): number => l?.pts ?? (l?.g ?? 0) + (l?.a ?? 0)
      // the league's book and the club's can split the same points differently; a card shows one split, the club's
      const career = book && club && !g && pts(book) === pts(club) ? { ...club, gp: Math.max(book.gp, club.gp) } : book ? book
        : totals && totals.gamesPlayed > 0 ? (g ? { gp: totals.gamesPlayed, so: totals.shutouts } : { gp: totals.gamesPlayed, g: totals.goals, a: totals.assists }) : undefined

      const seasons: number[] = []
      for (const x of live?.stats ?? []) if (x.league !== 'ahl' && x.gamesPlayed > 0) seasons.push(x.season)
      for (const h of live?.careerHistory ?? []) if (h.league === src.homeLeague && h.gamesPlayed > 0) seasons.push(h.year)
      if (seasons.length === 0 && best && best.firstYear > KNOWN_YEAR) seasons.push(best.firstYear, best.lastYear)
      const last = live?.retiredYear ?? (e.book && e.book.retiredYear > KNOWN_YEAR ? e.book.retiredYear : undefined)
      const from = seasons.length > 0 ? Math.min(...seasons) : undefined
      const to = seasons.length > 0 ? Math.max(...seasons) : last

      const honours: string[] = []
      const ids = [...new Set([e.pid, e.book?.playerId].filter((x): x is string => !!x))]
      const won = new Map<string, number>()
      let cups = e.book?.importedCups ?? 0
      for (const id of ids) {
        cups += cupsOf.get(id) ?? 0
        for (const [a, n] of honoursOf.get(id) ?? []) won.set(a, (won.get(a) ?? 0) + n)
      }
      cups = Math.max(cups, ...e.records.map((r) => r.cupYears.length))
      const times = (name: string, n: number): string => (n > 1 ? `${name}, ${n} times` : name)
      if (cups > 0) honours.push(cups > 1 ? `Won the ${src.cupName} ${cups} times` : `Won the ${src.cupName}`)
      for (const [a, n] of [...won].sort((x, y) => (AWARD_WORTH[y[0]] ?? AWARD_DEFAULT) * y[1] - (AWARD_WORTH[x[0]] ?? AWARD_DEFAULT) * x[1])) honours.push(times(src.awardName(a), n))
      if (best && best.captainYears > 0) honours.push(best.captainYears === 1 ? 'Captain for a season' : `Captain for ${best.captainYears} seasons`)
      if (best?.records.length) honours.push(`Franchise leader: ${best.records.join(', ')}`)

      const tier: CardTier = e.hall !== undefined ? 3
        : Math.max(e.numbers.length > 0 ? 2 : 1, best?.tier === 'legend' ? 2 : 1, e.own ? (e.own.peakOverall >= 88 ? 3 : 2) : 1) as CardTier
      const leg: LegendPrint = {
        honours: honours.slice(0, 5),
        ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}),
        ...(typeof e.hall === 'number' ? { hall: e.hall } : {}), ...(rafters !== undefined ? { rafters } : {}), ...(club ? { club } : {}),
      }
      const faceId = live ? live.faceId ?? e.faceId : e.faceId ?? src.pastFace?.(e.name)
      return {
        pid: e.pid ?? slug(e.name), tier, club: e.records.some((r) => r.teamId === (uid as string)) || !!own || !!e.own,
        ...(e.hall !== undefined ? { hall: typeof e.hall === 'number' ? e.hall : 0 } : {}),
        ...(to !== undefined ? { retiredYear: to } : {}), ...(rafters !== undefined ? { number: rafters } : {}),
        facts: {
          name: e.name, pos, ...(num !== undefined ? { num } : {}), ...(team ? { tid: tid!, team: team.name } : {}), ...(faceId ? { faceId } : {}),
          ...(live ? {
            hand: live.handedness === 'L' ? 'L' as const : 'R' as const, ...(live.nationality ? { nat: live.nationality } : {}),
            ...(live.heightCm ? { ht: live.heightCm } : {}), ...(live.weightKg ? { wt: live.weightKg } : {}), ...(live.birthplace ? { born: live.birthplace } : {}),
            ...draftOf(live),
          } : {}),
          ...(career ? { career } : {}), leg,
        },
      }
    }
    // "Ray" in one book and "Raymond" in another: same surname, same club, one first name inside the other
    const all = [...by.values()].map(make)
    const rich = (l: LegendCandidate): number => (l.facts.career ? 4 : 0) + (l.facts.leg?.club ? 2 : 0) + (l.hall !== undefined ? 1 : 0)
    const split = (l: LegendCandidate): [string, string] => { const i = l.facts.name.lastIndexOf(' '); return [l.facts.name.slice(0, Math.max(0, i)).toLowerCase(), `${l.facts.name.slice(i + 1).toLowerCase()}|${l.facts.tid ?? ''}`] }
    const bySurname = new Map<string, LegendCandidate[]>()
    const same = new Set<LegendCandidate>()
    for (const l of all) {
      const [first, rest] = split(l)
      const twin = (bySurname.get(rest) ?? []).find((o) => { const f = split(o)[0]; return Math.min(f.length, first.length) >= 3 && (f.startsWith(first) || first.startsWith(f)) })
      if (twin) {
        const [keep, drop] = rich(twin) >= rich(l) ? [twin, l] : [l, twin]
        if (keep.number === undefined && drop.number !== undefined) { keep.number = drop.number; keep.facts = { ...keep.facts, num: drop.number, leg: { ...keep.facts.leg!, rafters: drop.number } } }
        same.add(drop)
      }
      bySurname.set(rest, [...(bySurname.get(rest) ?? []), l])
    }
    legends = all.filter((l) => !same.has(l)).sort((a, b) => (a.pid < b.pid ? -1 : 1))
    return legends
  }

  const hallIds = new Set(src.hall.flatMap((h) => (h.playerId ? [h.playerId] : [])))
  const LEGEND_STATURE: Record<CardTier, number> = { 0: 6, 1: 10, 2: 28, 3: 60 }
  /** A legend's standing by what the books say of him: his place in the club's history, and his record. */
  const legendStature = (l: LegendCandidate): number => {
    const c = l.facts.career ?? l.facts.leg?.club
    const pts = c ? c.pts ?? (c.g ?? 0) + (c.a ?? 0) : 0
    const book = bankedStature({ awards: [], goals: c?.g ?? 0, points: pts, gp: c?.gp ?? 0, shutouts: c?.so ?? 0, wins: c?.w ?? 0, pos: l.facts.pos, hall: l.hall !== undefined })
    return Math.max(LEGEND_STATURE[l.tier] + (l.hall !== undefined ? 30 : 0) + (l.number !== undefined ? 15 : 0), book)
  }
  const standings = new Map<string, CardStanding>()
  const standing = (pid: string): CardStanding => {
    const hit = standings.get(pid)
    if (hit) return hit
    prepare()
    const p = data.players.get(asPlayerId(pid))
    const l = !p || p.retiredYear !== undefined ? legendsOf().find((x) => x.pid === pid) : undefined
    let out: CardStanding
    // a legend printed at a club you have since left keeps a legend's standing
    if (!p) out = l ? { now: legendStature(l), kept: 1, lift: 0 } : pid.startsWith('lg:') ? { now: LEGEND_STATURE[2], kept: 1, lift: 0 } : { now: 1, kept: 1, lift: 0 }
    else {
      const c = src.career(p.id)
      const hall = hallIds.has(pid), gone = p.retiredYear !== undefined
      const mvps = Math.max(src.playoffMvps?.get(pid) ?? 0, p.marks?.some((m) => m.why === 'playoffMvp') ? 1 : 0)
      const record: CareerRecord = {
        awards: [...(awardsOf.get(pid) ?? []), ...Array<string>(p.stanleyCups ?? 0).fill('Stanley Cup'), ...Array<string>(mvps).fill('Playoff MVP')],
        goals: c.goals, points: c.goals + c.assists, gp: c.gamesPlayed, shutouts: c.shutouts, wins: p.position === 'G' ? src.goalieCareerWins?.(p) ?? 0 : 0, pos: p.position, hall: false,
      }
      const banked = bankedStature(record)
      const r = rank.get(pid)
      const g = groupOf(p.position)
      const level = !gone && r !== undefined ? levelStature(r, g, clubs) : 1.5
      const pr = gone ? undefined : prodRank.get(pid)
      const season = pr === undefined ? 0 : 30 * Math.exp((-pr * RANK_SCALE[g] * 32) / Math.max(1, clubs) / 8)
      const kept = madeIt({ ...record, hall })
      const lift = (hall ? HALL_WORTH : 0) + (gone ? banked * RETIRED_LIFT * kept : 0)
      out = { now: Math.max(level + season + banked + lift, l ? legendStature(l) : 0), kept, lift }
    }
    standings.set(pid, out)
    return out
  }

  // One desk spans one request. Share the public facts between card backs and album pockets.
  const albumIndex = new Map<string,CardFacts | null>()
  return {
    seed: src.seed, year: src.year, date: src.date, clubName: data.teams.get(uid)?.name ?? 'club',
    pool: poolOf, albumFacts: pid => {
      if (!albumIndex.has(pid)) albumIndex.set(pid,factsOf(pid,true))
      return albumIndex.get(pid) ?? null
    },
    candidate: (pid) => { const p = data.players.get(asPlayerId(pid)); return p ? candidateOf(p) : null },
    facts: factsOf, legends: legendsOf, stature: (pid) => standing(pid).now, standing, seasonLine, lateFacts, sets, legend: (pid) => legendsOf().find((l) => l.pid === pid),
  }
}

/** Farm club → its parent; anything else is itself. */
export function parentClub(data: LeagueData, tid: string): string {
  return (data.teams.get(asTeamId(tid))?.parentTeamId as string | undefined) ?? tid
}
