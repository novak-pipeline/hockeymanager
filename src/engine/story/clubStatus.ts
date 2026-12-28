/**
 * CLUB STATUS — the standing a player earns at a club, and keeps.
 *
 * Four tiers, lowest to highest:
 *   - Fan Favourite: the building loves him. Not only for being good: grit,
 *     loyalty, a kid the club drafted, a local boy, a Cup.
 *   - Key Player:    central to the club RIGHT NOW. Live only, never stored.
 *   - Club Icon:     long-serving, a big contributor.
 *   - Club Legend:   a franchise great.
 *
 * Fan Favourite, Icon and Legend are EARNED from what actually happened at the
 * club (seasons, games, points or wins, the captaincy, Cups and Finals, awards,
 * franchise records, match-night moments) and they are PERMANENT: a legend who
 * is traded, walks or retires is still a legend there. A tier can rise, never
 * fall.
 *
 * Pure + deterministic: no RNG, no wall clock. Career gathers the facts from
 * live state (player stats, imported career rows, the chronicle, the record
 * book, its own club-season log) and hands them here.
 *
 * Thresholds were tuned with the autopilot so that, after ten simulated
 * seasons, a typical club carries about 1-3 legends, 2-5 icons and a handful
 * of fan favourites (see clubStatus.test.ts and the report in the commit).
 */
import type { Player } from '@domain/player'
import type { AwardRecord, ImportedClubRecord } from './records'
import { aOrAn, plural, possessive } from './prose'
import { PER_82 } from '@engine/league/seasonLength'
import { titleYear } from '@engine/shared/seasonLabel'

/* ─────────────────────────────── tiers ─────────────────────────────── */

export type ClubTier = 'fanFavourite' | 'keyPlayer' | 'icon' | 'legend'
/** The tiers that are stored and never lost. */
export type EarnedTier = 'fanFavourite' | 'icon' | 'legend'

export const CLUB_TIER_RANK: Record<ClubTier, number> = { fanFavourite: 1, keyPlayer: 2, icon: 3, legend: 4 }
export const CLUB_TIER_LABEL: Record<ClubTier, string> = {
  fanFavourite: 'Fan Favourite',
  keyPlayer: 'Key Player',
  icon: 'Club Icon',
  legend: 'Club Legend',
}

/* ──────────────────────────── thresholds ──────────────────────────── */

/** A season counts toward tenure only with at least this many games at the club. */
export const MIN_SEASON_GP = 20

/** Legacy score (contribution) weights. */
export const LEGACY = {
  /** Per counted season at the club (capped at `seasonCap`). */
  perSeason: 3,
  seasonCap: 18,
  /** Skaters: per point at the club. */
  perPoint: 0.05,
  /** Goalies: per win / per shutout at the club. */
  perWin: 0.12,
  perShutout: 0.4,
  /** Per season wearing the C. */
  perCaptainYear: 3,
  /** Per Cup won with the club / per Final lost with the club. */
  perCup: 8,
  perFinalLoss: 3,
  /** Per major individual award won in this sweater (MVP, scoring titles, best D/G). */
  perMajorAward: 5,
  /** Per lesser award (rookie, playmaker). */
  perMinorAward: 2,
  /** Per franchise all-time record held (career points, goals, assists, games, wins, shutouts). */
  perRecord: 6,
  /** A man in the Hall counts for more at the clubs he gave his years to. */
  perHall: 12,
} as const

/** Fan score (popularity) weights — deliberately not just ability. */
export const FAN = {
  homegrown: 6,
  hometown: 6,
  /** Loyalty: +1 per season past `loyalFrom` seasons, capped. */
  loyalFrom: 3,
  loyalCap: 10,
  /** Personality loyalty (1-20 scale) at or above this reads as a one-club man. */
  loyalTrait: 15,
  loyalTraitBonus: 2,
  /** Grit: penalty minutes per 82 games at the club. */
  gritHighPim: 90,
  gritHigh: 5,
  gritPim: 60,
  grit: 3,
  /** Per rivalry scrap / goalie steal remembered on match night (each capped). */
  perFight: 2,
  fightCap: 6,
  perSteal: 2,
  stealCap: 6,
  perCup: 4,
  perCaptainYear: 1,
  /** Skaters: per point; goalies: per win. */
  perPoint: 0.02,
  perWin: 0.04,
} as const

/** Tier gates: score AND minimum counted seasons. */
export const TIER_GATES = {
  legend: { legacy: 75, seasons: 8 },
  icon: { legacy: 50, seasons: 6 },
  fanFavourite: { fan: 13, seasons: 3 },
} as const

/** Major vs minor individual awards, by the record book's award names. */
export const MAJOR_AWARDS: ReadonlySet<string> = new Set([
  'Most Valuable Player', 'Art Ross Trophy', 'Top Goal Scorer', 'Best Defenseman', 'Best Goaltender',
])
export const MINOR_AWARDS: ReadonlySet<string> = new Set(['Rookie of the Year', 'Best Playmaker'])

/** Fan displeasure when the GM trades or releases a man with a tier. Small,
 *  capped per season, never a lockout (fun over realism). */
export const DEPARTURE_TOLL: Record<EarnedTier, { fans: number; mood: number; confidence: number }> = {
  fanFavourite: { fans: 2, mood: 3, confidence: 0 },
  icon: { fans: 3, mood: 4, confidence: 2 },
  legend: { fans: 5, mood: 6, confidence: 4 },
}
/** Most fan-interest points one season of such moves can cost. */
export const DEPARTURE_FANS_CAP = 6
/** Most board-confidence points one season of such moves can cost. */
export const DEPARTURE_CONFIDENCE_CAP = 5

/* ─────────────────────────────── types ─────────────────────────────── */

/** `lastFour` and the `d2` ones only happen in a league of two divisions (docs/LEAGUE-MODES.md §4). */
export type PlayoffFinish = 'missed' | 'round1' | 'round2' | 'semi' | 'final' | 'champion' | 'lastFour' | 'd2round1' | 'd2semi' | 'd2final' | 'd2title'

/** One club's season, logged at the rollover. */
export interface ClubSeasonRow {
  year: number
  /** League rank (1 = best). */
  rank: number
  divRank: number
  /** Promotion and relegation: 0 in Division One, 1 in Division Two. */
  tier?: 0 | 1
  points: number
  wins: number
  losses: number
  otl: number
  playoff: PlayoffFinish
  captainId?: string
  captainName?: string
  coachName?: string
  /** User club only: board confidence after the season review. */
  boardConfidence?: number
}

/** Everything known about one player's time at one club. */
export interface ClubTenureFacts {
  playerId: string
  teamId: string
  name: string
  position: string
  faceId?: string
  /** Seasons with ≥ MIN_SEASON_GP games at the club. */
  seasons: number
  games: number
  goals: number
  assists: number
  points: number
  wins: number
  shutouts: number
  pim: number
  firstYear: number
  lastYear: number
  captainYears: number
  cupYears: number[]
  finalLosses: number
  majorAwards: string[]
  minorAwards: string[]
  /** Franchise career records he holds ('points', 'goals', …). */
  records: string[]
  homegrown: boolean
  hometown: boolean
  fights: number
  steals: number
  /** Personality loyalty 1-20, when known. */
  loyalty?: number
  /** On the club's books today (NHL roster or its farm). */
  current: boolean
  /** A historical franchise great from the imported record book (not in the DB). */
  historical?: boolean
  /** Historical entries: the tier the record book alone earns him. */
  historicalTier?: EarnedTier
  /** He has gone into the Hall. */
  hallOfFame?: boolean
}

/** A stored, earned standing. */
export interface ClubStatusRecord {
  playerId: string
  teamId: string
  tier: EarnedTier
  /** Season the current tier was reached. */
  earnedYear: number
  name: string
  position: string
  faceId?: string
  seasons: number
  games: number
  goals: number
  assists: number
  points: number
  wins: number
  shutouts: number
  firstYear: number
  lastYear: number
  captainYears: number
  cupYears: number[]
  records: string[]
  homegrown: boolean
  /** One factual line about him at this club. */
  story: string
  historical?: true
  /** How he left, once he has. Cleared if he comes back. */
  departed?: { year: number; how: 'traded' | 'released' | 'walked' | 'retired' }
  /** Number retired by the club in his honour. */
  numberRetired?: number
}

export interface ClubCeremony {
  teamId: string
  /** The season that holds the ceremony: another club's at its home opener, the GM's own on the night `gameId` says. */
  year: number
  number: number
  name: string
  playerId: string
  /** The home game it comes before (numberNight.ts). Additive: older saves have none until the career dates it. */
  gameId?: string
  /** The GM has been reminded of the night. */
  reminded?: true
  /** It has been held: the banner hangs. */
  held?: true
}

export interface ClubStatusState {
  version: 1
  records: ClubStatusRecord[]
  /** [teamId, rows oldest-first]. */
  seasons: Array<[string, ClubSeasonRow[]]>
  /** [playerId, teamId] — the club a man retired from (his last season's line
   *  is archived as 'FA' once he is off the roster). */
  retiredFrom: Array<[string, string]>
  /** [playerId, teamId|null] — where each tiered man was last seen. */
  lastSeen: Array<[string, string | null]>
  ceremonies: ClubCeremony[]
  /** The imported franchise record book (this league's clubs only). Only a new
   *  career built from a mod DB carries it; it is not in the league data after
   *  a load, so it is kept here. */
  importedRecords?: ImportedClubRecord[]
  /** Departure toll already paid this season. */
  toll?: { year: number; fans: number; confidence: number }
  /** Board confidence samples, oldest first: the trend line on Club Vision. */
  confidenceTrail?: Array<{ year: number; day: number; value: number }>
}

export function emptyClubStatus(): ClubStatusState {
  return { version: 1, records: [], seasons: [], retiredFrom: [], lastSeen: [], ceremonies: [] }
}

/* ───────────────────────────── scoring ───────────────────────────── */

export function legacyScore(f: ClubTenureFacts): number {
  let s = Math.min(f.seasons, LEGACY.seasonCap) * LEGACY.perSeason
  if (f.position === 'G') s += f.wins * LEGACY.perWin + f.shutouts * LEGACY.perShutout
  else s += f.points * LEGACY.perPoint
  s += f.captainYears * LEGACY.perCaptainYear
  s += f.cupYears.length * LEGACY.perCup + f.finalLosses * LEGACY.perFinalLoss
  s += f.majorAwards.length * LEGACY.perMajorAward + f.minorAwards.length * LEGACY.perMinorAward
  s += f.records.length * LEGACY.perRecord
  if (f.hallOfFame) s += LEGACY.perHall
  return s
}

export function fanScore(f: ClubTenureFacts): number {
  let s = 0
  if (f.homegrown) s += FAN.homegrown
  if (f.hometown) s += FAN.hometown
  if (f.seasons > FAN.loyalFrom) s += Math.min(FAN.loyalCap, f.seasons - FAN.loyalFrom)
  if ((f.loyalty ?? 0) >= FAN.loyalTrait && f.seasons >= 3) s += FAN.loyalTraitBonus
  const pimPer82 = f.games > 0 ? (f.pim / f.games) * PER_82 : 0
  if (f.games >= 120) {
    if (pimPer82 >= FAN.gritHighPim) s += FAN.gritHigh
    else if (pimPer82 >= FAN.gritPim) s += FAN.grit
  }
  s += Math.min(FAN.fightCap, f.fights * FAN.perFight)
  s += Math.min(FAN.stealCap, f.steals * FAN.perSteal)
  s += f.cupYears.length * FAN.perCup + f.captainYears * FAN.perCaptainYear
  s += f.position === 'G' ? f.wins * FAN.perWin : f.points * FAN.perPoint
  return s
}

/** The highest stored tier these facts earn, or null. */
export function earnedTierFor(f: ClubTenureFacts): EarnedTier | null {
  if (f.historical) return f.historicalTier ?? null
  const legacy = legacyScore(f)
  if (legacy >= TIER_GATES.legend.legacy && f.seasons >= TIER_GATES.legend.seasons) return 'legend'
  if (legacy >= TIER_GATES.icon.legacy && f.seasons >= TIER_GATES.icon.seasons) return 'icon'
  if (fanScore(f) >= TIER_GATES.fanFavourite.fan && f.seasons >= TIER_GATES.fanFavourite.seasons) return 'fanFavourite'
  return null
}

export function higherTier<T extends ClubTier>(a: T, b: T): T {
  return CLUB_TIER_RANK[a] >= CLUB_TIER_RANK[b] ? a : b
}

/* ──────────────────────────── the story line ──────────────────────────── */

const RECORD_LABEL: Record<string, string> = {
  points: 'points', goals: 'goals', assists: 'assists', games: 'games played', wins: 'wins', shutouts: 'shutouts',
}

function yearsList(ys: number[]): string {
  const s = [...ys].sort((a, b) => a - b).map(String)
  if (s.length <= 1) return s[0] ?? ''
  return `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}`
}

/** One factual line about him at this club, strongest fact first. */
export function storyLine(f: ClubTenureFacts, teamName: string): string {
  if (f.historical) {
    const r = f.records[0]
    return r ? `The franchise's all-time leader in ${RECORD_LABEL[r] ?? r}.` : `A name in the ${possessive(teamName)} record book.`
  }
  // The card and the news already print his stat line, so the story names the
  // facts BEHIND it: the record, the Cups, the letter, where he came from.
  const facts: string[] = []
  if (f.records.includes('points')) facts.push("The franchise's all-time leading scorer.")
  else if (f.records.includes('wins')) facts.push('The winningest goalie in franchise history.')
  else if (f.records.length > 0) facts.push(`Holds the franchise record for career ${RECORD_LABEL[f.records[0]!] ?? f.records[0]}.`)
  if (f.cupYears.length > 0) facts.push(`${f.cupYears.length === 1 ? 'Won the Cup' : `Won ${f.cupYears.length} Cups`} here (${yearsList(f.cupYears.map(titleYear))}).`)
  if (f.captainYears >= 2) facts.push(`Wore the C for ${plural(f.captainYears, 'season')}.`)
  if (f.homegrown && f.seasons >= 3) facts.push(`Drafted by the club; ${plural(f.seasons, 'season')} in its sweater.`)
  if (f.hometown) facts.push(`A local kid playing for the home club.`)
  const pimPer82 = f.games > 0 ? (f.pim / f.games) * PER_82 : 0
  if (f.games >= 120 && pimPer82 >= FAN.gritPim) facts.push(`${f.pim} penalty minutes in this sweater, and nobody in the stands minded.`)
  if (f.fights >= 2) facts.push(`Dropped the gloves for the club ${f.fights} times on nights people remember.`)
  if (facts.length > 0) return facts.slice(0, 2).join(' ')
  const tenure = f.seasons > 0 ? `${plural(f.seasons, 'season')} here` : 'his time here'
  return f.position === 'G'
    ? `${cap(plural(f.wins, 'win'))} and ${plural(f.shutouts, 'shutout')} in ${tenure}.`
    : `${f.points} points, ${f.goals} of them goals, over ${tenure}.`
}

function cap(s: string): string {
  return s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s
}

/* ──────────────────────────── evaluation ──────────────────────────── */

export interface TierChange {
  record: ClubStatusRecord
  /** null when he had no standing before. */
  from: EarnedTier | null
  to: EarnedTier
}

/**
 * Fold freshly gathered facts into the stored standings. Creates or upgrades
 * records (never downgrades), refreshes the stat snapshot while the facts keep
 * growing, and returns every tier change for the news desk.
 */
export function evaluateClubStatus(
  state: ClubStatusState,
  factsByTeam: Map<string, ClubTenureFacts[]>,
  teamNames: Map<string, string>,
  year: number,
): TierChange[] {
  const byKey = new Map<string, ClubStatusRecord>(state.records.map((r) => [`${r.teamId}|${r.playerId}`, r]))
  const changes: TierChange[] = []
  for (const [teamId, list] of factsByTeam) {
    const teamName = teamNames.get(teamId) ?? 'the club'
    for (const f of list) {
      const tier = earnedTierFor(f)
      const key = `${teamId}|${f.playerId}`
      const rec = byKey.get(key)
      if (!rec) {
        if (!tier) continue
        const created: ClubStatusRecord = { ...snapshotOf(f, teamName), teamId, tier, earnedYear: year }
        state.records.push(created)
        byKey.set(key, created)
        changes.push({ record: created, from: null, to: tier })
        continue
      }
      // Refresh the snapshot only while the record keeps growing (a retired
      // man's line is final; an imported-only line never shrinks it).
      if (f.games >= rec.games) Object.assign(rec, snapshotOf(f, teamName))
      if (tier && CLUB_TIER_RANK[tier] > CLUB_TIER_RANK[rec.tier]) {
        const from = rec.tier
        rec.tier = tier
        rec.earnedYear = year
        changes.push({ record: rec, from, to: tier })
      }
    }
  }
  return changes
}

function snapshotOf(f: ClubTenureFacts, teamName: string): Omit<ClubStatusRecord, 'teamId' | 'tier' | 'earnedYear' | 'departed' | 'numberRetired'> {
  return {
    playerId: f.playerId,
    name: f.name,
    position: f.position,
    ...(f.faceId !== undefined ? { faceId: f.faceId } : {}),
    seasons: f.seasons,
    games: f.games,
    goals: f.goals,
    assists: f.assists,
    points: f.points,
    wins: f.wins,
    shutouts: f.shutouts,
    firstYear: f.firstYear,
    lastYear: f.lastYear,
    captainYears: f.captainYears,
    cupYears: [...f.cupYears],
    records: [...f.records],
    homegrown: f.homegrown,
    story: storyLine(f, teamName),
    ...(f.historical ? { historical: true as const } : {}),
  }
}

/* ──────────────────────────── fact gathering ──────────────────────────── */

export interface ClubRef {
  id: string
  name: string
  abbreviation: string
  city: string
}

export interface TenureInputs {
  clubs: ClubRef[]
  players: Iterable<Player>
  /** The league label our league carries in imported careers (null = none). */
  historyLabel: string | null
  awards: AwardRecord[]
  clubSeasons: Map<string, ClubSeasonRow[]>
  retiredFrom: Map<string, string>
  /** playerId → teamId that drafted him (chronicle provenance). */
  draftedBy: Map<string, string>
  /** `${playerId}|${teamId}` → match-night moments with that club. */
  moments: Map<string, { fights: number; steals: number }>
  /** playerId → the NHL club whose books he is on today (farm mapped to parent). */
  currentClubOf: Map<string, string>
  importedRecords: ImportedClubRecord[]
  /** Ids of men inducted into the Hall. */
  hallMembers?: ReadonlySet<string>
}

const CAREER_RECORD_KEY: Record<string, string> = {
  'Most career points': 'points',
  'Most career goals': 'goals',
  'Most career assists': 'assists',
  'Most career games': 'games',
  'Most career wins': 'wins',
  'Most career shutouts': 'shutouts',
}
/** Imported franchise leaders not in the DB: which records make a legend. */
const HISTORICAL_LEGEND_RECORDS: ReadonlySet<string> = new Set(['points', 'wins'])

interface Acc {
  years: Map<number, { gp: number; g: number; a: number; w: number; so: number; pim: number }>
}

/** Gather every player's tenure facts at every club of ours. */
export function gatherTenureFacts(inp: TenureInputs): Map<string, ClubTenureFacts[]> {
  const byName = new Map(inp.clubs.map((c) => [c.name, c] as const))
  const byId = new Map(inp.clubs.map((c) => [c.id, c] as const))
  const byAbbr = new Map(inp.clubs.map((c) => [c.abbreviation, c] as const))
  const out = new Map<string, ClubTenureFacts[]>()
  for (const c of inp.clubs) out.set(c.id, [])

  // Awards by player → [{award, year, teamId}]
  const awardsOf = new Map<string, Array<{ award: string; year: number; teamId: string }>>()
  for (const a of inp.awards) {
    if (a.scope) continue
    const club = byAbbr.get(a.teamAbbr)
    if (!club) continue
    let l = awardsOf.get(a.playerId)
    if (!l) { l = []; awardsOf.set(a.playerId, l) }
    l.push({ award: a.award, year: a.year, teamId: club.id })
  }

  for (const p of inp.players) {
    const pid = p.id as string
    const accs = new Map<string, Acc>()
    const add = (teamId: string, year: number, gp: number, g: number, a: number, w: number, so: number, pim: number): void => {
      let acc = accs.get(teamId)
      if (!acc) { acc = { years: new Map() }; accs.set(teamId, acc) }
      const y = acc.years.get(year) ?? { gp: 0, g: 0, a: 0, w: 0, so: 0, pim: 0 }
      y.gp += gp; y.g += g; y.a += a; y.w += w; y.so += so; y.pim += pim
      acc.years.set(year, y)
    }
    const simYears = new Set<number>()
    for (const s of p.stats) {
      if (s.league === 'ahl') continue
      let teamId = s.teamId
      if (!byId.has(teamId)) {
        // His final season is archived as 'FA' once he has retired off a roster.
        const rf = inp.retiredFrom.get(pid)
        if (rf && p.retiredYear !== undefined && s.season === p.retiredYear && byId.has(rf)) teamId = rf
        else continue
      }
      simYears.add(s.season)
      add(teamId, s.season, s.gamesPlayed,
        s.ev.goals + s.pp.goals + s.pk.goals,
        s.ev.assists + s.pp.assists + s.pk.assists,
        s.wins ?? 0, s.shutouts, s.penaltyMinutes)
    }
    if (inp.historyLabel !== null) {
      for (const h of p.careerHistory ?? []) {
        if (h.league !== inp.historyLabel || simYears.has(h.year)) continue
        const club = byName.get(h.club)
        if (!club) continue
        add(club.id, h.year, h.gamesPlayed, h.goals, h.assists, h.wins, h.shutouts, h.penaltyMinutes)
      }
    }
    if (accs.size === 0) continue
    const drafted = inp.draftedBy.get(pid)
    const myAwards = awardsOf.get(pid) ?? []
    for (const [teamId, acc] of accs) {
      const club = byId.get(teamId)!
      let games = 0, goals = 0, assists = 0, wins = 0, shutouts = 0, pim = 0, seasons = 0
      let firstYear = Number.POSITIVE_INFINITY, lastYear = 0
      for (const [y, v] of acc.years) {
        games += v.gp; goals += v.g; assists += v.a; wins += v.w; shutouts += v.so; pim += v.pim
        if (v.gp >= MIN_SEASON_GP) seasons++
        if (v.gp > 0) { firstYear = Math.min(firstYear, y); lastYear = Math.max(lastYear, y) }
      }
      if (games === 0) continue
      const rows = inp.clubSeasons.get(teamId) ?? []
      let captainYears = 0, finalLosses = 0
      const cupYears = new Set<number>()
      for (const r of rows) {
        if (r.captainId === pid) captainYears++
        const played = (acc.years.get(r.year)?.gp ?? 0) > 0
        if (!played) continue
        if (r.playoff === 'champion') cupYears.add(r.year)
        else if (r.playoff === 'final') finalLosses++
      }
      const majorAwards: string[] = []
      const minorAwards: string[] = []
      for (const a of myAwards) {
        if (a.teamId !== teamId) continue
        if (a.award === 'Stanley Cup') cupYears.add(a.year)
        else if (MAJOR_AWARDS.has(a.award)) majorAwards.push(a.award)
        else if (MINOR_AWARDS.has(a.award)) minorAwards.push(a.award)
      }
      const m = inp.moments.get(`${pid}|${teamId}`)
      const homegrown = drafted === teamId || (drafted === undefined && p.draftClub === club.name)
      const hometown = !!p.birthplace && club.city.length > 0 &&
        (p.birthplace === club.city || p.birthplace.startsWith(`${club.city},`))
      out.get(teamId)!.push({
        playerId: pid,
        teamId,
        name: p.name,
        position: p.position,
        ...(p.faceId !== undefined ? { faceId: p.faceId } : {}),
        seasons,
        games, goals, assists, points: goals + assists, wins, shutouts, pim,
        firstYear: Number.isFinite(firstYear) ? firstYear : lastYear,
        lastYear,
        captainYears,
        cupYears: [...cupYears].sort((a, b) => a - b),
        finalLosses,
        majorAwards, minorAwards,
        records: [],
        homegrown, hometown,
        fights: m?.fights ?? 0,
        steals: m?.steals ?? 0,
        ...(p.personality ? { loyalty: p.personality.loyalty } : {}),
        current: inp.currentClubOf.get(pid) === teamId,
        ...(inp.hallMembers?.has(pid) ? { hallOfFame: true } : {}),
      })
    }
  }

  // Franchise records: the live leaders vs the imported book.
  const importedByClub = new Map<string, ImportedClubRecord[]>()
  for (const r of inp.importedRecords) {
    const club = byName.get(r.club)
    if (!club || !CAREER_RECORD_KEY[r.type] || !(r.value > 0) || !r.player) continue
    let l = importedByClub.get(club.id)
    if (!l) { l = []; importedByClub.set(club.id, l) }
    l.push(r)
  }
  for (const club of inp.clubs) {
    const list = out.get(club.id)!
    const imported = importedByClub.get(club.id) ?? []
    const statOf = (f: ClubTenureFacts, key: string): number =>
      key === 'points' ? (f.position === 'G' ? 0 : f.points)
      : key === 'goals' ? (f.position === 'G' ? 0 : f.goals)
      : key === 'assists' ? (f.position === 'G' ? 0 : f.assists)
      : key === 'games' ? f.games
      : key === 'wins' ? (f.position === 'G' ? f.wins : 0)
      : (f.position === 'G' ? f.shutouts : 0)
    const historical = new Map<string, ClubTenureFacts>()
    for (const key of ['points', 'goals', 'assists', 'games', 'wins', 'shutouts']) {
      let best: ClubTenureFacts | null = null
      for (const f of list) if (statOf(f, key) > 0 && (!best || statOf(f, key) > statOf(best, key))) best = f
      const imp = imported.find((r) => CAREER_RECORD_KEY[r.type] === key)
      if (imp) {
        const live = list.find((f) => f.name === imp.player)
        if (live) {
          // The book's holder is one of ours: his line may be truer than ours.
          if (!best || imp.value >= statOf(best, key)) best = live
        } else if (!best || imp.value > statOf(best, key)) {
          best = null
          const h = historical.get(imp.player) ?? historicalFacts(imp.player, club.id)
          h.records.push(key)
          if (key === 'points') h.points = imp.value
          else if (key === 'goals') h.goals = imp.value
          else if (key === 'assists') h.assists = imp.value
          else if (key === 'games') h.games = imp.value
          else if (key === 'wins') { h.wins = imp.value; h.position = 'G' }
          else { h.shutouts = imp.value; h.position = 'G' }
          historical.set(imp.player, h)
        }
      }
      if (best) best.records.push(key)
    }
    for (const h of historical.values()) {
      h.historicalTier = h.records.some((r) => HISTORICAL_LEGEND_RECORDS.has(r)) ? 'legend' : 'icon'
      list.push(h)
    }
  }
  return out
}

function historicalFacts(name: string, teamId: string): ClubTenureFacts {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return {
    playerId: `hist-club-${teamId}-${slug || 'unknown'}`,
    teamId, name, position: 'F',
    seasons: 0, games: 0, goals: 0, assists: 0, points: 0, wins: 0, shutouts: 0, pim: 0,
    firstYear: 0, lastYear: 0, captainYears: 0, cupYears: [], finalLosses: 0,
    majorAwards: [], minorAwards: [], records: [], homegrown: false, hometown: false,
    fights: 0, steals: 0, current: false, historical: true,
  }
}

/* ───────────────────────── key players (live) ───────────────────────── */

export interface KeyPlayerCandidate {
  playerId: string
  position: string
  /** This season (or last, early on) at the club. */
  games: number
  points: number
  isCaptain: boolean
}

/** Who is central to the club right now: the captain, the two leading
 *  scorers, the No. 1 goalie. Needs a real sample of games. */
export function keyPlayersOf(cands: KeyPlayerCandidate[], minGames = 10): Set<string> {
  const out = new Set<string>()
  for (const c of cands) if (c.isCaptain) out.add(c.playerId)
  const skaters = cands.filter((c) => c.position !== 'G' && c.games >= minGames)
    .sort((a, b) => b.points - a.points || b.games - a.games || (a.playerId < b.playerId ? -1 : 1))
  for (const c of skaters.slice(0, 2)) out.add(c.playerId)
  const g = cands.filter((c) => c.position === 'G' && c.games >= minGames)
    .sort((a, b) => b.games - a.games || (a.playerId < b.playerId ? -1 : 1))[0]
  if (g) out.add(g.playerId)
  return out
}

/* ───────────────────────────── news copy ───────────────────────────── */

/** Stable pick: same subject, same line. */
function pick<T>(pool: readonly T[], key: string): T {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) }
  return pool[(h >>> 0) % pool.length]!
}

function surname(name: string): string {
  const parts = name.split(' ')
  return parts[parts.length - 1] ?? name
}

const fmtN = (n: number): string => n.toLocaleString('en-US')

export { statLine as clubStatLine }
function statLine(r: ClubStatusRecord): string {
  return r.position === 'G'
    ? `${fmtN(r.wins)} wins and ${plural(r.shutouts, 'shutout')} in ${fmtN(r.games)} ${r.games === 1 ? 'game' : 'games'}`
    : `${fmtN(r.goals)} goals and ${fmtN(r.points)} points in ${fmtN(r.games)} ${r.games === 1 ? 'game' : 'games'}`
}

/** His story, unless it is only his stat line (the body already prints that). */
export function storyBesideStats(r: Pick<ClubStatusRecord, 'story' | 'points' | 'wins' | 'firstYear'>): string {
  const statOnly = r.story.startsWith(`${r.points} points,`) || r.story.startsWith(cap(plural(r.wins, 'win')))
  return statOnly ? (r.firstYear > 0 ? `In the lineup here since ${r.firstYear}.` : '') : r.story
}

/** "X is now a Club Icon" — the news item for a new tier. */
export function tierNews(r: ClubStatusRecord, teamName: string, ownClub: boolean): { headline: string; body: string } {
  const key = `${r.playerId}|${r.teamId}|${r.tier}`
  const sn = surname(r.name)
  const tenure = `${plural(r.seasons, 'season')} with the ${teamName}`
  const story = storyBesideStats(r)
  const telegraph = ownClub
    ? pick([
        ' Move him and the fans will have something to say about it.',
        ' The front office should know: the stands would take a trade personally.',
        ' Any deal for him now comes with a reaction in the building.',
      ], `${key}|t`)
    : ''
  if (r.tier === 'legend') {
    const headline = pick([
      `${r.name} takes his place among the ${teamName} greats`,
      `${sn} is ${aOrAn(teamName)} ${teamName} legend`,
      `${aOrAn(teamName) === 'an' ? 'An' : 'A'} ${teamName} legend: ${r.name}`,
      `${r.name}, franchise great`,
    ], key)
    const body = pick([
      `${tenure}, ${statLine(r)}. ${story}`,
      `${story} ${cap(tenure)}, ${statLine(r)}. The legends wall has a new name.`,
      `${cap(statLine(r))} across ${tenure}. ${story} His name goes on the wall with the franchise's best.`,
    ], `${key}|b`)
    return { headline, body: body + telegraph }
  }
  if (r.tier === 'icon') {
    const headline = pick([
      `${r.name} is now ${aOrAn(teamName)} ${teamName} icon`,
      `${sn} has become a fixture of the ${teamName}`,
      `${possessive(teamName)} icon: ${r.name}`,
      `${r.name} joins the club's icons`,
    ], key)
    const body = pick([
      `${tenure}, ${statLine(r)}. ${story}`,
      `${story} ${cap(statLine(r))} over ${tenure}.`,
      `${cap(statLine(r))} in this sweater, ${tenure}. ${story}`,
    ], `${key}|b`)
    return { headline, body: body + telegraph }
  }
  const headline = pick([
    `${r.name} has the building on his side`,
    `The crowd's favourite: ${r.name}`,
    `${sn} is a fan favourite in the stands`,
    `Fans have adopted ${r.name}`,
  ], key)
  const why = r.homegrown
    ? 'A player the club drafted.'
    : r.cupYears.length > 0 ? `He has a Cup ring from his time here (${r.cupYears.map(titleYear).join(', ')}).`
    : story
  const body = pick([
    `${tenure}, ${statLine(r)}. ${why}`,
    `${why} ${cap(tenure)}, ${statLine(r)}.`,
    `${cap(statLine(r))} in ${tenure.replace(' with the ', ' for the ')}. ${why}`,
  ], `${key}|b`)
  return { headline, body: body + telegraph }
}

/** The GM traded or released a man the fans hold dear. */
export function departureNews(
  r: ClubStatusRecord, teamName: string, how: 'traded' | 'released', tollApplied: { fans: number; confidence: number },
): { headline: string; body: string } {
  const key = `${r.playerId}|${r.teamId}|dep|${how}`
  const sn = surname(r.name)
  const label = CLUB_TIER_LABEL[r.tier].toLowerCase()
  const headline = how === 'traded'
    ? pick([
        `Fans sour on the ${sn} trade`,
        `${teamName} fans did not want ${sn} moved`,
        `The ${sn} deal stings in the stands`,
      ], key)
    : pick([
        `Releasing ${sn} goes down badly with the fans`,
        `${teamName} fans angry over ${sn} release`,
        `${sn} cut loose, and the stands noticed`,
      ], key)
  const reaction = tollApplied.confidence > 0
    ? 'Fan interest dipped, and ownership asked the front office about it.'
    : tollApplied.fans > 0
      ? 'Fan interest dipped on the news.'
      : 'The call-in shows had plenty to say. The building has had its say on these moves already this season.'
  const body = `${r.name} was a ${label} here: ${plural(r.seasons, 'season')}, ${statLine(r)}. ${reaction}`
  return { headline, body }
}

/** Another club moved one of its icons or legends on. */
export function farewellNews(r: ClubStatusRecord, teamName: string, toName: string | null): { headline: string; body: string } {
  const key = `${r.playerId}|${r.teamId}|bye`
  const sn = surname(r.name)
  const headline = pick([
    `${sn} leaves the ${teamName} after ${plural(r.seasons, 'season')}`,
    `${teamName} lose a familiar face: ${sn} moves on`,
  ], key)
  const body = `${r.name}, a ${CLUB_TIER_LABEL[r.tier].toLowerCase()} with the ${teamName}, ${toName ? `joins the ${toName}` : 'is on the move'}. ${cap(statLine(r))} there.`
  return { headline, body }
}

/** A man with a standing at the club comes back. */
export function homecomingNews(r: ClubStatusRecord, teamName: string, yearsAway: number): { headline: string; body: string } {
  const key = `${r.playerId}|${r.teamId}|home|${r.departed?.year ?? 0}`
  const sn = surname(r.name)
  const headline = pick([
    `${r.name} comes home to the ${teamName}`,
    `${sn} is back in ${aOrAn(teamName)} ${teamName} sweater`,
    `Welcome back, ${sn}`,
  ], key)
  const away = yearsAway <= 0 ? 'the same year he left' : yearsAway === 1 ? 'a year after he left' : `${yearsAway} years after he left`
  const body = `${r.name} rejoins the ${teamName} ${away}. ${r.story} The fans never stopped counting him as one of theirs.`
  return { headline, body }
}

/** The club retires his number. `own`: the GM's club, whose night gets a date of its own once the schedule is in. */
export function numberRetirementNews(r: ClubStatusRecord, teamName: string, number: number, ceremonyYear: number, own = false): { headline: string; body: string } {
  const key = `${r.playerId}|${r.teamId}|num`
  const headline = pick([
    `${teamName} will retire No. ${number} for ${r.name}`,
    `No. ${number} goes to the rafters: ${r.name}`,
    `Nobody wears ${number} again: the ${teamName} honour ${surname(r.name)}`,
  ], key)
  const body = `${plural(r.seasons, 'season')} with the ${teamName}, ${statLine(r)}. ${storyBesideStats(r)} His No. ${number} goes to the rafters ${own ? `at a home game in ${ceremonyYear}-${String((ceremonyYear + 1) % 100).padStart(2, '0')}` : `at the ${ceremonyYear} home opener`}, and nobody wears it again.`.replace('  ', ' ')
  return { headline, body }
}
