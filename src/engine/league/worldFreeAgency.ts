/**
 * Global free-agent market (#5). After the NHL free-agency window closes, the
 * players NHL clubs passed on don't just vanish — the wider world signs them.
 * An aging vet with no NHL offer lands in the KHL or SHL; a fringe player drops
 * to the AHL/Europe; a Swede tends to go home. This sweep is what makes the
 * world's economy breathe and produces the "where did he end up?" stories.
 *
 * Pure given its inputs + seed: it mutates team rosters and player contracts and
 * returns the signings (notable ones flagged for news) plus the still-unsigned.
 */
import type { Competition, Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import type { Rng } from '@engine/shared/rng'
import { youthProfileOf } from '@engine/world/youthIntake'
import { canEnrol } from '@engine/world/collegeFreeAgency'
import { canonicalLeagueKey } from './leagueStrength'
import { indexed, wageIndex } from './economy'

export interface WorldSigning {
  playerId: PlayerId
  teamId: TeamId
  competitionId: string
  competitionName: string
  /** League's nation (lowercase), for news copy — the OHL is not "overseas". */
  competitionNation: string
  salary: number
  years: number
  /** A recognisable name (aging ex-NHLer / quality player) worth a news item. */
  notable: boolean
}

/** Modest world-league contract scaled by ability and league strength. */
function worldContract(ovr: number, strength: number, rng: Rng): { salary: number; years: number } {
  const base = 0.2 + Math.pow(Math.max(0, ovr - 40) / 50, 2) * 3.5 // €/$M, well below NHL
  const salary = Math.round(base * strength * 1e6 * rng.float(0.85, 1.15) * wageIndex())
  const years = rng.range(1, 2)
  return { salary: Math.max(indexed(150_000), salary), years }
}

/** A stable index in [0, n) from a player id. */
function hashPick(id: string, n: number): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0) % n
}

/** Amateur programs: junior, college, U20 loops. Their paper is a stub, not a job. */
const AMATEUR_LEAGUE = /(^|\s)(u\d\d|j\d\d|junior|jr\.?)(\s|$)/i
/** What a senior world club carries once the summer is done. Above it, it lets
 *  the men it rates least go and leaves the room for kids coming out of junior. */
const SENIOR_RENEW_ROSTER = 24
/** Most a junior or college program carries when a man is placed there. */
const AMATEUR_ROSTER_MAX = 26
/** Most a senior world club carries when a man is placed there. */
const SENIOR_ROSTER_MAX = 27
/** A world pro this good has NHL clubs reading his name in June. */
const NHL_MARKET_BAR = 58
const NHL_MARKET_MIN_AGE = 22
const NHL_MARKET_MAX_AGE = 33
/** Most men that good sign at home again. Some test the NHL. */
const NHL_MARKET_CHANCE = 0.35
/** How far below a club's top-18 average a man can be and still make it. */
const FIT_MARGIN = 4
/** A man this good is a pro: he signs in a league at least this strong (not the ECHL, not a junior loop). */
const PRO_FLOOR_OVR = 60
const PRO_FLOOR_STRENGTH = 0.4
/** Nations whose players the KHL counts as its own; anyone else is an import. */
const KHL_HOME = new Set(['russia', 'belarus', 'kazakhstan', 'latvia'])
/** An import the KHL pays for. */
const KHL_IMPORT_OVR = 62

interface WorldClubInfo {
  competition: Competition
  amateur: boolean
}

const amateurLeague = (comp: Competition): boolean =>
  !!youthProfileOf(comp) || comp.upperAgeLimit !== undefined || AMATEUR_LEAGUE.test(comp.name)

/** The oldest a man can be in an amateur league. */
const amateurAgeLimit = (comp: Competition): number => youthProfileOf(comp)?.ageLimit ?? comp.upperAgeLimit ?? 20

/** Every world club, with its league and whether that league is amateur. */
function worldClubs(args: {
  competitions: Competition[]
  teams: Map<TeamId, Team>
}): Map<TeamId, WorldClubInfo> {
  const out = new Map<TeamId, WorldClubInfo>()
  for (const competition of args.competitions) {
    const key = canonicalLeagueKey(competition.abbrev, competition.name)
    if (key === 'NHL' || key === 'AHL') continue
    const amateur = amateurLeague(competition)
    for (const tid of competition.teamIds) {
      if (args.teams.get(tid)?.tier === 'world') out.set(tid, { competition, amateur })
    }
  }
  return out
}

/**
 * July 1 at every world club. An amateur's contract is a stub: when it runs out
 * he is still on the team, so it rolls over, and his league's age limit decides
 * when he leaves (juniorPathways.ts). A senior club re-ups the men it wants at
 * its own wage. Neither sends anybody to the NHL market just because paper ran
 * out. The exceptions are the ones that happen in real summers: a pro good
 * enough for an NHL job who goes looking for one, and a senior club over its
 * roster letting its bottom men go, who then look for a club lower down.
 *
 * A man with an NHL club's rights stays where he is; so does a kid on an
 * entry-level deal, whose paper belongs to his NHL club, not this one.
 */
export function renewWorldContracts(args: {
  competitions: Competition[]
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  year: number
  rng: Rng
}): { renewed: number; toMarket: PlayerId[]; released: PlayerId[] } {
  const { teams, players, year, rng } = args
  const clubs = worldClubs(args)
  const toMarket: PlayerId[] = []
  const released: PlayerId[] = []
  let renewed = 0
  for (const [tid, { competition, amateur }] of [...clubs].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const team = teams.get(tid)
    if (!team) continue
    const lapsed = team.roster
      .map((id) => players.get(id))
      .filter((p): p is Player => !!p && p.retiredYear === undefined && p.contract.yearsRemaining <= 0 && !p.contract.entryLevel)
    if (lapsed.length === 0) continue
    if (amateur) {
      for (const p of lapsed) {
        p.contract = { ...p.contract, yearsRemaining: 1, expiryYear: year + 1 }
        renewed++
      }
      continue
    }
    const gone = new Set<string>()
    for (const p of [...lapsed].sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))) {
      const ovr = ratedOverall(p)
      if (!p.rightsTeamId && ovr >= NHL_MARKET_BAR && p.age >= NHL_MARKET_MIN_AGE && p.age <= NHL_MARKET_MAX_AGE && rng.chance(NHL_MARKET_CHANCE)) {
        toMarket.push(p.id)
        gone.add(p.id as string)
      }
    }
    // Lowest-rated first, the older man first at the same rating.
    const cuts = lapsed
      .filter((p) => !gone.has(p.id as string) && !p.rightsTeamId)
      .sort((a, b) => ratedOverall(a) - ratedOverall(b) || b.age - a.age || (a.id < b.id ? -1 : 1))
    const over = team.roster.length - gone.size - SENIOR_RENEW_ROSTER
    for (const p of cuts.slice(0, Math.max(0, over))) {
      released.push(p.id)
      gone.add(p.id as string)
    }
    for (const p of lapsed) {
      if (gone.has(p.id as string)) continue
      const { salary, years } = worldContract(ratedOverall(p), competition.strength, rng)
      p.contract = { ...p.contract, salary, yearsRemaining: years, expiryYear: year + years, twoWay: false }
      renewed++
    }
    if (gone.size > 0) team.roster = team.roster.filter((id) => !gone.has(id as string))
  }
  return { renewed, toMarket, released }
}

/**
 * Find world clubs for men with none. A kid inside a youth league's age limit
 * goes to a program at home; anyone else goes to the strongest senior club at
 * home he's good enough for. North Americans can cross the border. Men no club
 * has a place for come back in `unplaced`, for the caller to decide.
 */
export function placeInWorld(args: {
  competitions: Competition[]
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  ids: PlayerId[]
  year: number
  rng: Rng
}): { placed: Array<{ playerId: PlayerId; teamId: TeamId }>; unplaced: PlayerId[] } {
  const { teams, players, year, rng } = args
  const homeKey = (n: string): string => {
    const k = n.toLowerCase()
    return k === 'usa' ? 'united states' : k
  }
  interface Club { team: Team; comp: Competition; avg: number }
  const amateurs = new Map<string, Club[]>()
  const seniors = new Map<string, Club[]>()
  const strengthOf = (team: Team): number => {
    const ovrs = team.roster.map((id) => players.get(id)).filter((p): p is Player => !!p).map(ratedOverall).sort((a, b) => b - a).slice(0, 18)
    return ovrs.length ? ovrs.reduce((s, v) => s + v, 0) / ovrs.length : 40
  }
  for (const [tid, { competition, amateur }] of worldClubs(args)) {
    if (competition.tier !== 'simulated') continue
    const team = teams.get(tid)
    if (!team) continue
    const bucket = amateur ? amateurs : seniors
    const key = homeKey(competition.nation)
    const list = bucket.get(key) ?? []
    list.push({ team, comp: competition, avg: strengthOf(team) })
    bucket.set(key, list)
  }
  const placed: Array<{ playerId: PlayerId; teamId: TeamId }> = []
  const unplaced: PlayerId[] = []
  const men = args.ids
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p)
    .sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))
  for (const p of men) {
    const home = homeKey(p.nationality ?? '')
    const ovr = ratedOverall(p)
    const neighbour = home === 'canada' ? 'united states' : home === 'united states' ? 'canada' : null
    const near = (m: Map<string, Club[]>): Club[] => [...(m.get(home) ?? []), ...(neighbour ? m.get(neighbour) ?? [] : [])]
    const program = near(amateurs)
      .filter((c) => p.age <= amateurAgeLimit(c.comp) && (youthProfileOf(c.comp)?.kind !== 'college' || canEnrol(p, year)) && c.team.roster.length < AMATEUR_ROSTER_MAX)
      .sort((a, b) => a.team.roster.length - b.team.roster.length || (a.team.id < b.team.id ? -1 : 1))[0]
    if (program) {
      program.team.roster.push(p.id)
      p.contract = { salary: 0, yearsRemaining: 1, expiryYear: year + 1, noTradeClause: false, twoWay: false }
      placed.push({ playerId: p.id, teamId: program.team.id })
      continue
    }
    const club = near(seniors)
      .filter((c) => c.team.roster.length < SENIOR_ROSTER_MAX && ovr >= c.avg - FIT_MARGIN)
      .sort((a, b) => b.avg - a.avg || (a.team.id < b.team.id ? -1 : 1))[0]
    if (!club) {
      unplaced.push(p.id)
      continue
    }
    club.team.roster.push(p.id)
    const { salary, years } = worldContract(ovr, club.comp.strength, rng)
    p.contract = { salary, yearsRemaining: years, expiryYear: year + years, noTradeClause: false, twoWay: false }
    placed.push({ playerId: p.id, teamId: club.team.id })
  }
  return { placed, unplaced }
}

export function worldFreeAgencySweep(args: {
  competitions: Competition[]
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  faPool: PlayerId[]
  year: number
  rng: Rng
  /** Roster size a world team carries up to (default 27 — world/junior clubs run
   *  deeper benches than an NHL 23, leaving room to absorb free agents). */
  rosterTarget?: number
  /** Skip free agents below this current ability (the unsignable dregs). */
  minOverall?: number
}): { signings: WorldSigning[]; remaining: PlayerId[] } {
  const { teams, players, rng, year } = args
  const rosterTarget = args.rosterTarget ?? 27
  const minOverall = args.minOverall ?? 45

  // Simulated-tier teams, strongest league first, with room to sign.
  interface Slot { teamId: TeamId; comp: Competition; nation: string }
  const slots: Slot[] = []
  const sortedComps = [...args.competitions]
    .filter((c) => c.tier === 'simulated')
    .sort((a, b) => b.strength - a.strength)
  for (const comp of sortedComps) {
    for (const tid of comp.teamIds) {
      slots.push({ teamId: tid, comp, nation: comp.nation.toLowerCase() })
    }
  }
  if (slots.length === 0) return { signings: [], remaining: [...args.faPool] }

  const roomOf = (tid: TeamId): number => {
    const t = teams.get(tid)
    return t ? rosterTarget - t.roster.length : 0
  }

  // Free agents worth signing, best first.
  const candidates = args.faPool
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && ratedOverall(p) >= minOverall)
    .sort((a, b) => ratedOverall(b) - ratedOverall(a))

  const signings: WorldSigning[] = []
  const signed = new Set<string>()
  const avgCache = new Map<string, number>()
  const avgOf = (tid: TeamId): number => {
    const hit = avgCache.get(tid as string)
    if (hit !== undefined) return hit
    const t = teams.get(tid)
    const ovrs = (t?.roster ?? []).map((id) => players.get(id)).filter((x): x is Player => !!x).map(ratedOverall).sort((a, b) => b - a).slice(0, 18)
    const v = ovrs.length ? ovrs.reduce((a, b) => a + b, 0) / ovrs.length : 40
    avgCache.set(tid as string, v)
    return v
  }

  for (const p of candidates) {
    const ovr = ratedOverall(p)
    const nat = (p.nationality ?? '').toLowerCase()
    // Prefer a league in the player's nation with room; else the strongest
    // league with room. Stronger players are tried against stronger leagues
    // first (slots are pre-sorted by strength).
    // Age eligibility: junior loops enforce their upper limit, and the NCAA
    // is amateur — no professional signs there whatever the export says.
    const eligible = (comp: Competition): boolean => {
      // A man on the open market is not going back to school: college players
      // reach it only when their eligibility is done (collegeFreeAgency.ts).
      if (canonicalLeagueKey(comp.abbrev) === 'NCAA') return false
      const cap = comp.upperAgeLimit ?? 99
      return p.age <= cap
    }
    const withRoom = slots.filter((s) => roomOf(s.teamId) > 0 && eligible(s.comp))
    if (withRoom.length === 0) continue
    // A club signs a man it would dress: within FIT_MARGIN of its top-18. A real
    // pro does not drop to the ECHL or a junior loop because it is "home", and
    // the KHL takes imports only when they are clearly better than its own.
    const fits = (s: Slot): boolean => ovr >= avgOf(s.teamId) - FIT_MARGIN
    const worthy = (s: Slot): boolean => !(ovr >= PRO_FLOOR_OVR && s.comp.strength < PRO_FLOOR_STRENGTH)
    const importOk = (s: Slot): boolean =>
      s.nation === nat || canonicalLeagueKey(s.comp.abbrev, s.comp.name) !== 'KHL' || KHL_HOME.has(nat) || ovr >= KHL_IMPORT_OVR
    const good = withRoom.filter((s) => worthy(s) && importOk(s))
    const fitting = good.filter(fits)
    // Abroad, he goes where a club calls, not always to the strongest league:
    // the fitting leagues split the imports (stable per man).
    const abroad = fitting.filter((s) => s.nation !== nat)
    const leagues = [...new Set(abroad.map((s) => s.comp.id))]
    const chosen = leagues.length > 0 ? leagues[hashPick(p.id as string, leagues.length)] : undefined
    const abroadPick = chosen ? abroad.filter((s) => s.comp.id === chosen) : []
    const homeFirst = nat
      ? [...fitting.filter((s) => s.nation === nat), ...abroadPick, ...abroad, ...good, ...withRoom]
      : [...abroadPick, ...fitting, ...good, ...withRoom]
    const slot = homeFirst[0]!
    const team = teams.get(slot.teamId)
    if (!team) continue

    const { salary, years } = worldContract(ovr, slot.comp.strength, rng)
    team.roster.push(p.id)
    p.contract = {
      salary,
      yearsRemaining: years,
      expiryYear: year + years,
      noTradeClause: false,
      twoWay: false,
    }
    signed.add(p.id as string)
    signings.push({
      playerId: p.id,
      teamId: slot.teamId,
      competitionId: slot.comp.id,
      competitionName: slot.comp.name,
      competitionNation: slot.comp.nation.toLowerCase(),
      salary,
      years,
      // Aging ex-NHLers and quality players make the headlines.
      notable: (p.age >= 30 && ovr >= 55) || ovr >= 66,
    })
  }

  const remaining = args.faPool.filter((id) => !signed.has(id as string))
  return { signings, remaining }
}
