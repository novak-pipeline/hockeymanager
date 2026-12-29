/**
 * THE FICTIONAL WORLD (what ships): the generated league plus its junior, college and
 * European leagues, in the same shape the real-roster import gives the engine
 * (`League.competitions` through `buildCompetitions`), so scouting, the draft class,
 * In the system, call-ups, transfers and World Juniors all run on the one set of plumbing.
 *
 * What it adds to `generateLeague`:
 *  - every league in `feederClubs.ts`, with full rosters (ids continue the t / p counters);
 *  - six birth years of amateurs, 15 to 20, from the same newgen maker the summer intake
 *    uses, so the coming class and the ones behind it are already playing on opening night;
 *  - the last few drafts: unsigned picks still in junior, college or Europe, each with the
 *    club that holds his rights;
 *  - six more men on every farm club, and a scouting department for every club;
 *  - nationalities for the big-league and farm men (national teams pick from them).
 *
 * The big league and its farms open at BIG_LEAGUE_LEVEL, the imported league's level. Everything
 * else here draws from its OWN Rng after the league is built: every man and club `generateLeague`
 * makes keeps his ratings and contract, and the schedule stands.
 */
import { lateBorn } from '@domain/birth'
import { asPlayerId, asTeamId, type Player, type Position, type Team, type TeamId } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { rightsDeadline, pathForLeague } from '@engine/league/entryLevel'
import { generateTeamStaff } from '@engine/league/staff'
import { Rng, deriveSeed } from '@engine/shared/rng'
import { LEAGUE_YOUTH, makeNewgen, rollCeiling, type LeagueYouthProfile } from '@engine/world/youthIntake'
import { FEEDER_COLORS, FEEDER_LEAGUES, type FeederLeague } from './feederClubs'
import { DEFAULT_TACTICS, buildLines, generateLeague, makeAhlPlayer, type GenerateOptions, type LeagueData, type LeagueLevel } from './generate'
import { LEAGUE_RULES } from './leagueRules'
import { buildCompetitions, type RawCompetition } from './leagueWorld'
import { generateNationName } from './nationNames'

type Mix = ReadonlyArray<readonly [string, number]>

/** One club: two goalies, eight defencemen, fourteen forwards. */
const SLOTS: readonly Position[] = ['G', 'D', 'D', 'C', 'W', 'W', 'D', 'C', 'W', 'W', 'D', 'C', 'W', 'D', 'W', 'G', 'D', 'C', 'W', 'D', 'W', 'C', 'W', 'D']
/** Ages on a junior roster, one per slot (shuffled). The 15-year-olds are the few who
 *  made the league early; the next summer's intake brings the rest of their year. */
const JUNIOR_AGES = [15, 16, 16, 16, 16, 17, 17, 17, 17, 17, 18, 18, 18, 18, 18, 19, 19, 19, 19, 19, 20, 20, 20, 20]
/** Ages on a college roster: four years of eligibility, 19 to 22, a few either side. */
const COLLEGE_AGES = [18, 19, 19, 19, 19, 19, 20, 20, 20, 20, 20, 20, 21, 21, 21, 21, 21, 21, 22, 22, 22, 22, 22, 23]
const COLLEGE_MIX: Mix = [['United States', 63], ['Canada', 27], ['Canada-QC', 4], ['Sweden', 2], ['Finland', 2], ['Czechia', 1], ['Slovakia', 1]]

/**
 * Odds of an elite ceiling by age, against a fresh birth year (1). A year that has been
 * through the draft has already sent its best to the big league and the farm clubs, so
 * the ones still outside are thinner at the top the older they are.
 */
const LEFT_BEHIND: Readonly<Record<number, number>> = { 18: 0.8, 19: 0.65, 20: 0.5, 21: 0.4, 22: 0.35, 23: 0.3 }
/** How much of the way from his 16-year-old self to his ceiling a man has come, by age. */
const GROWN: Readonly<Record<number, number>> = { 15: 0, 16: 0, 17: 0.08, 18: 0.18, 19: 0.3, 20: 0.42, 21: 0.54, 22: 0.65, 23: 0.75 }
/** Picks from a past draft still unsigned and playing outside the pros, by age now. */
const STILL_UNSIGNED: ReadonlyArray<readonly [number, number]> = [[18, 170], [19, 135], [20, 80], [21, 60]]
const DRAFT_PICKS_PER_CLUB = 7
/** Where the regional scouts live. */
const SCOUT_MARKETS = ['Canada', 'Canada', 'Canada', 'United States', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia']

/** Where the big league's men come from (its own draft shares; engine/league/offseason.ts). */
const BIG_LEAGUE_MIX: Mix = [
  ['Canada', 34], ['Canada-QC', 7], ['United States', 28], ['Sweden', 9.5], ['Finland', 5.5], ['Russia', 6], ['Czechia', 3.5],
  ['Slovakia', 1.5], ['Switzerland', 1.3], ['Germany', 1], ['Denmark', 0.7], ['Latvia', 0.7], ['Belarus', 0.6], ['Norway', 0.4], ['Austria', 0.3],
]

function pickOf(rng: Rng, mix: Mix): string {
  let r = rng.next() * mix.reduce((s, [, w]) => s + w, 0)
  for (const [k, w] of mix) { r -= w; if (r < 0) return k }
  return mix[0]![0]
}

/** A three-letter tag for a town, clear of every tag in `used`. */
function tagFor(town: string, used: Set<string>): string {
  const words = town.normalize('NFD').replace(/[^A-Za-z\s-]/g, '').toUpperCase().split(/[\s-]+/).filter(Boolean)
  const all = words.join('')
  const tries: string[] = []
  if (words.length > 1) tries.push(words[0]!.slice(0, 2) + words[1]![0]!, words[0]![0]! + words[1]!.slice(0, 2))
  for (let i = 1; i < all.length; i++) for (let j = i + 1; j < all.length; j++) tries.push(all[0]! + all[i]! + all[j]!)
  for (let n = 0; n < 26 * 26; n++) tries.push(all[0]! + String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26)))
  const tag = tries.find((t) => t.length === 3 && !used.has(t))!
  used.add(tag)
  return tag
}

/**
 * The big league's opening level, set to the imported league's (2026-12-22, docs/SCOUTING-ACCURACY.md):
 * its men average about 71 overall and 28 years old, its goalies about 75. The kids in the feeder leagues
 * come from the same talent curve as the import's, so at the calibration fixture's 55 almost any of them
 * grew into a regular, half the third-to-seventh-rounders made it, and the league climbed two points a year.
 */
export const BIG_LEAGUE_LEVEL: LeagueLevel = {
  clubs: 70.5, goalies: 5, farms: 53, age: { mean: 28.4, sd: 4.3, min: 19 },
  /**
   * A forward is a better shooter and passer than he is a skater or a checker, and a defenceman does not shoot like a forward
   * (2026-12-23, docs/WORLD-AUDIT.md). Built flat, every man was as good at everything as he was overall, so nobody finished much
   * above the level of the game he was in and the league scored 2.84-2.88 goals a team-game where the import scores 3.21-3.24.
   * The import's own shape, softened (forwards' scoring 13 over the game's level in both), and each position adds up to about
   * the same overall, so talent, pay and the draft bar stay where they were.
   */
  shape: {
    forward: {
      technical: { wristShot: 6, slapShot: 6, deflections: 6, passing: 3 },
      physical: { speed: -5, acceleration: -5, agility: -5, balance: -5 },
      mental: { offensiveIQ: 3, vision: 3, defensiveIQ: -6, positioning: -6 },
      defensive: { stickChecking: -6, shotBlocking: -6 },
    },
    defence: {
      technical: { wristShot: -10, slapShot: -7, deflections: -20 },
      mental: { defensiveIQ: 1, positioning: 1 },
      defensive: { shotBlocking: 4, takeaway: 1 },
    },
  },
}

const JUNIOR_ANY: LeagueYouthProfile = LEAGUE_YOUTH.NCAA!

export function generateFictionalWorld(opts: GenerateOptions): LeagueData {
  const data = generateLeague({ level: BIG_LEAGUE_LEVEL, ...opts })
  const year = opts.startYear ?? LEAGUE_RULES.startYear
  const rng = new Rng((opts.seed ^ 0xfeede4) >>> 0)
  const { teams, players, league } = data
  let teamNum = teams.size
  let playerNum = league.players.length
  playerNum = deepenFarms(data, new Rng(deriveSeed(opts.seed, 0xfeed, 4)), year, playerNum)
  const taken = new Set([...players.values()].map((p) => p.name))
  dressBigLeague(data, new Rng(deriveSeed(opts.seed, 0xfeed, 1)), taken)
  protectVeterans(data, new Rng(deriveSeed(opts.seed, 0xfeed, 5)))

  const usedTags = new Set([...teams.values()].map((t) => t.abbreviation))
  const comps: RawCompetition[] = []
  const membership: Array<{ teamId: TeamId; competitionId: string }> = []
  const clubsOf = new Map<string, Team[]>()

  const man = (a: { leagueKey: string; profile: LeagueYouthProfile; age: number; position: Position; pool: string; ceiling?: number; caliber?: number }): Player => {
    const id = asPlayerId(`p${playerNum++}`)
    // (a late birthday has not been through his first draft yet, so the best of them are still here)
    const talent = LEFT_BEHIND[a.age - (lateBorn({ id }) ? 1 : 0)] ?? 1
    const ceiling = a.ceiling ?? rollCeiling(rng, a.pool, talent)
    const base = 10 + 0.4 * ceiling
    const caliber = a.caliber ?? Math.round(base + (GROWN[a.age] ?? 1) * (ceiling - base) + (a.age < 16 ? -2.5 : 0) + rng.normal(0, 3.2))
    const p = makeNewgen({
      rng, id, year, age: a.age, poolKey: a.pool, profile: a.profile,
      leagueKey: a.leagueKey, taken, position: a.position, ceiling, caliber,
    })
    if (a.age > 20) p.nhlDraftEligible = false
    players.set(p.id, p)
    return p
  }

  const addClub = (l: FeederLeague, town: string, nick: string, tag: string, colors: Team['colors'], roster: Player[]): void => {
    const id = asTeamId(`t${teamNum++}`)
    const seconds = roster.filter((p) => p.position === 'G').sort((a, b) => ratedOverall(b) - ratedOverall(a)).slice(1)
    for (const g of seconds) g.role = 'backup'
    const team: Team = {
      id, name: `${town} ${nick}`, abbreviation: tag, city: town, colors,
      conferenceId: compId(l), divisionId: compId(l),
      roster: roster.map((p) => p.id), lines: buildLines(roster), tactics: structuredClone(DEFAULT_TACTICS),
      finances: { budget: 20e6, salaryCap: 0, capUsed: roster.reduce((s, p) => s + p.contract.salary, 0), revenue: 0 },
      staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
      tier: 'world',
    }
    teams.set(id, team)
    membership.push({ teamId: id, competitionId: compId(l) })
    const list = clubsOf.get(l.abbrev) ?? []
    list.push(team)
    clubsOf.set(l.abbrev, list)
  }

  FEEDER_LEAGUES.forEach((l, li) => {
    comps.push({
      id: compId(l), name: l.name, abbrev: l.abbrev, nation: l.nation, level: l.level, reputation: l.reputation,
      ...(l.upperAgeLimit !== undefined ? { upperAgeLimit: l.upperAgeLimit } : {}),
    })
    const sides = (l.sidesOf ? clubsOf.get(l.sidesOf) ?? [] : []).map((t) => ({ town: t.city, nick: `${t.name.slice(t.city.length + 1)} U20`, tag: t.abbreviation, colors: { ...t.colors } }))
    const own = l.clubs.map((entry, i) => {
      const [town, nick] = entry.split('/') as [string, string]
      const [primary, secondary] = FEEDER_COLORS[(li * 5 + i) % FEEDER_COLORS.length]!
      return { town, nick, tag: tagFor(town, usedTags), colors: { primary, secondary } }
    })
    for (const club of [...sides, ...own]) {
      const roster: Player[] = []
      if (l.men) {
        const m = l.men
        const strength = rng.normal(0, 1.6)
        SLOTS.forEach((position, i) => {
          const kid = i >= SLOTS.length - m.kids
          const [mean, sd, lo, hi] = m.ages
          // Two of a club's kids are under 21 and two are 21 or 22: the ones good enough to be here.
          const age = kid ? (i % 2 ? rng.range(18, 20) : rng.range(21, 22)) : Math.round(Math.min(hi, Math.max(lo, rng.normal(mean, sd))))
          const skill = Math.round(m.mean + strength + rng.normal(0, m.sd) - (kid ? 5 : 0))
          const pool = pickOf(rng, m.mix)
          const home = kid ? m.mix[0]![0] : pool
          const p = kid
            ? man({ leagueKey: l.key, profile: JUNIOR_ANY, age, position, pool: home, caliber: skill })
            : man({ leagueKey: l.key, profile: JUNIOR_ANY, age, position, pool: home, caliber: skill, ceiling: skill + (age <= 25 ? 4 : 1) })
          const years = rng.range(1, 3)
          const strengthOf = l.reputation >= 17 ? 0.6 : l.reputation >= 15 ? 0.5 : 0.27
          p.contract = {
            salary: Math.round(((0.2 + Math.pow(Math.max(0, skill - 38) / 40, 2) * 2) * strengthOf * 1e6) / 5000) * 5000,
            yearsRemaining: years, expiryYear: year + years, noTradeClause: false, twoWay: false,
          }
          roster.push(p)
        })
      } else {
        const profile = LEAGUE_YOUTH[l.key]!
        const college = profile.kind === 'college'
        const ages = rng.shuffle([...(college ? COLLEGE_AGES : JUNIOR_AGES)])
        SLOTS.forEach((position, i) => {
          const pool = pickOf(rng, college ? COLLEGE_MIX : profile.mix)
          roster.push(man({ leagueKey: l.key, profile, age: ages[i]!, position, pool }))
        })
      }
      addClub(l, club.town, club.nick, club.tag, club.colors, roster)
    }
  })

  league.competitions = buildCompetitions({ comps, membership, season: year })
  // The youth years above ARE the first intake: next summer runs the normal one.
  league.worldHistory = { seasons: [], records: [], international: [], intakeStarted: true }
  data.staffByTeam = staffClubs(data, opts.seed)
  replayDrafts(data, new Rng(deriveSeed(opts.seed, 0xfeed, 2)), year)
  return data
}

/** What a farm club gets on top of its twenty, best use first. */
const FARM_DEPTH: ReadonlyArray<readonly [Position, boolean]> = [['G', false], ['D', false], ['W', true], ['D', true], ['C', false], ['W', true]]

/**
 * Six more men on every farm club. Without feeder leagues each summer's whole draft class
 * landed on the farms, so twenty men and exactly two goalies were enough to open with.
 * Here a pick stays in junior or college for two or three years, and an organisation has
 * to open deep enough to last until its first ones arrive.
 */
function deepenFarms(data: LeagueData, rng: Rng, year: number, nextId: number): number {
  for (const id of data.league.ahlTeams ?? []) {
    const farm = data.teams.get(id)!
    const men = farm.roster.map((pid) => data.players.get(pid)!)
    const level = men.reduce((s, p) => s + ratedOverall(p), 0) / men.length
    for (const [position, kid] of FARM_DEPTH) {
      const p = makeAhlPlayer(rng, asPlayerId(`p${nextId++}`), position, level + (kid ? 3 : 0), year, kid)
      // A teenager would still be in junior.
      if (p.age < 20) p.age = 20
      if (position === 'G') p.role = 'backup'
      data.players.set(p.id, p)
      men.push(p)
    }
    farm.roster = men.map((p) => p.id)
    farm.lines = buildLines(men)
    farm.finances.capUsed = men.reduce((s, p) => s + p.contract.salary, 0)
  }
  return nextId
}

const compId = (l: FeederLeague): string => `fic-${l.abbrev.toLowerCase()}`

/** Nationalities for the men `generateLeague` made, and names from home. Ratings and contracts are untouched. (North Americans kept the
 *  names of the mixed list until 2026-12-28: a Valtteri Yermolov under a Canadian flag.) */
function dressBigLeague(data: LeagueData, rng: Rng, taken: Set<string>): void {
  const used = new Set(taken)
  for (const p of data.players.values()) {
    const key = pickOf(rng, BIG_LEAGUE_MIX)
    const na = key === 'Canada' || key === 'United States'
    const bio = generateNationName(rng, key, na ? undefined : taken)
    // (two of one name: the second keeps his own first name)
    p.name = !na || !used.has(bio.name) ? bio.name : `${p.name.split(' ')[0]!} ${bio.name.slice(bio.name.indexOf(' ') + 1)}`
    used.add(p.name)
    p.nationality = bio.nationality
    p.birthplace = bio.birthplace
    // A pro under contract was drafted or passed over long ago: not an amateur.
    p.nhlDraftEligible = false
  }
}

/** Share of men holding a no-trade clause, by what they earn (under $2M, $2-4M, $4-6M, $6-8M, over) at 27 to 30 and at 31
 *  and up: the imported league's shares. A man under 27 has never been a free agent, so he has none. */
export const CLAUSE_SHARE = { prime: [0, 0.27, 0.7, 0.88, 0.93], veteran: [0.25, 0.63, 0.83, 0.93, 0.97] } as const

/**
 * No-trade clauses on the big clubs, as common as they really are. Without them nearly every veteran could be moved, and
 * the league traded half again as often as the real one, with 38 to 50 deals on deadline day (measured 2026-12-23).
 */
function protectVeterans(data: LeagueData, rng: Rng): void {
  for (const tid of data.league.teams) {
    for (const id of data.teams.get(tid)!.roster) {
      const p = data.players.get(id)
      const roll = rng.next()
      const full = rng.next()
      if (!p) continue
      const band = Math.min(4, Math.floor(p.contract.salary / 2e6))
      const share = p.age < 27 ? 0 : (p.age < 31 ? CLAUSE_SHARE.prime : CLAUSE_SHARE.veteran)[band]!
      p.contract.noTradeClause = roll < share
      // the best paid get the full no-move; most others name some clubs they will not go to
      p.contract.clause = roll >= share ? 'none' : full < (band >= 3 ? 0.55 : 0.3) ? 'full' : 'modified'
    }
  }
}

/** Every club's staff, with a scouting department big enough to cover these leagues: eight
 *  to eleven men, one or more short of the most a club may carry (career.maxScouts). */
export function staffClubs(data: Pick<LeagueData, 'league'>, seed: number): NonNullable<LeagueData['staffByTeam']> {
  const existingNames = new Set<string>()
  const out: NonNullable<LeagueData['staffByTeam']> = new Map()
  data.league.teams.forEach((id, i) => {
    const r = new Rng(deriveSeed(seed, 0xfeed, 3, i))
    out.set(id, generateTeamStaff(r, { existingNames, extraScouts: r.range(6, 8), scoutNations: SCOUT_MARKETS }))
  })
  return out
}

/** The last few drafts, as far as they still matter: picks nobody has signed yet. */
function replayDrafts(data: LeagueData, rng: Rng, year: number): void {
  const clubs = data.league.teams.map((id) => data.teams.get(id)!)
  const total = clubs.length * DRAFT_PICKS_PER_CLUB
  for (const [age, wanted] of STILL_UNSIGNED) {
    const draftYear = year - (age - 18)
    const pool: Array<{ p: Player; path: ReturnType<typeof pathForLeague>; score: number }> = []
    for (const comp of data.league.competitions!) {
      const l = FEEDER_LEAGUES.find((x) => x.abbrev === comp.abbrev)!
      const path = pathForLeague(l.key)
      // His rights would have run out by now: nobody holds him.
      if (rightsDeadline(draftYear, path) <= year) continue
      for (const tid of comp.teamIds) for (const id of data.teams.get(tid)!.roster) {
        const p = data.players.get(id)!
        // What the clubs saw on the day, not what he will be: scouts miss, both ways.
        if (p.age - (lateBorn(p) ? 1 : 0) === age) pool.push({ p, path, score: ratedPotential(p) * (p.position === 'G' ? 0.88 : 1) + 0.35 * ratedOverall(p) + rng.normal(0, 7) })
      }
    }
    pool.sort((a, b) => b.score - a.score || (a.p.id < b.p.id ? -1 : 1))
    const count = Math.min(pool.length, Math.round((wanted * total) / 224))
    const picks = rng.shuffle(Array.from({ length: total }, (_, i) => i + 1)).slice(0, count).sort((a, b) => a - b)
    const order = Array.from({ length: DRAFT_PICKS_PER_CLUB }, () => rng.shuffle([...clubs]))
    picks.forEach((overallPick, i) => {
      const { p, path } = pool[i]!
      const round = Math.ceil(overallPick / clubs.length)
      const club = order[round - 1]![(overallPick - 1) % clubs.length]!
      p.nhlDrafted = true
      p.nhlDraftEligible = false
      p.draftYear = draftYear
      p.draftRound = round
      p.draftOverall = overallPick
      p.draftClub = club.name
      p.rightsTeamId = club.id
      p.rightsDeadlineYear = rightsDeadline(draftYear, path)
    })
  }
}
