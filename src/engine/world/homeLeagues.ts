/**
 * GOING HOME — the European free agent who signs back home instead of taking
 * his chances on the July market.
 *
 * Every summer a few dozen men with NHL games behind them sign in the KHL, the
 * SHL, Liiga, the Swiss league or the DEL. Most are Europeans in their late
 * twenties and thirties who can make more, play more and live at home: a
 * bottom-six forward with an expiring deal is worth a top-line role and a
 * captaincy in Gothenburg or Helsinki. Russians have the KHL's money on top.
 * Before this, nobody left by choice; Europeans only went home when no NHL club
 * would sign them in July (the world sweep, worldFreeAgency.ts).
 *
 * The decision is a stable roll keyed by (player, year), so the warning the GM
 * gets in June ("Frolunda have made him an offer, he takes it if he's not
 * signed by June 30") is the decision July 1 executes. Re-sign him first and he
 * stays. Pure: no career state.
 */
import type { Competition, Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { canonicalLeagueKey } from '@engine/league/leagueStrength'
import { indexed, wageIndex } from '@engine/league/economy'

/** Senior leagues a man can go home to, by the nation that runs them. */
const SENIOR_HOME_LEAGUES = new Set(['KHL', 'SHL', 'LIIGA', 'NL', 'EXTRALIGA', 'DEL'])

/** Nations without a simulated men's league send their players to a neighbour's. */
const HOME_NATION: Record<string, string> = {
  russia: 'russia', belarus: 'russia', kazakhstan: 'russia', latvia: 'russia',
  sweden: 'sweden', norway: 'sweden', denmark: 'sweden',
  finland: 'finland',
  czechia: 'czechia', 'czech republic': 'czechia', slovakia: 'czechia',
  switzerland: 'switzerland',
  germany: 'germany', austria: 'germany',
}

/** The nation whose league is his "home", or null for a North American (or a
 *  nation with no league to go back to). */
export function homeNationOf(p: Pick<Player, 'nationality'>): string | null {
  return HOME_NATION[(p.nationality ?? '').trim().toLowerCase()] ?? null
}

/** A stable 0..1 roll from a string (FNV-1a). */
export function roll01(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 100_000) / 100_000
}

/**
 * How likely a European unrestricted free agent is to sign at home rather than
 * test July. Age leads (a 30-year-old has more reason to go than a 25-year-old),
 * a regular NHL job holds him (an established top-nine man rarely leaves), and
 * a man who spent the year in the minors has the least keeping him. Russians
 * carry the KHL's money on top. Bounded well under even odds so the market
 * still gets most of them.
 */
export function homeBoundChance(p: Player, nhlGpLast: number): number {
  if (!homeNationOf(p)) return 0
  const ovr = ratedOverall(p)
  const age = p.age
  let c = age <= 24 ? 0.05 : age <= 27 ? 0.15 : age <= 30 ? 0.28 : age <= 33 ? 0.38 : 0.45
  if (ovr >= 72) c *= 0.25
  else if (ovr >= 66) c *= 0.6
  else if (ovr < 58) c *= 1.3
  if (nhlGpLast === 0) c *= 1.5
  else if (nhlGpLast >= 60) c *= 0.7
  if (homeNationOf(p) === 'russia') c *= 1.3
  return Math.min(0.6, c)
}

/** Does he sign at home this summer? Stable per (player, year). */
export function goesHome(p: Player, year: number, nhlGpLast: number): boolean {
  return roll01(`home-${p.id as string}-${year}`) < homeBoundChance(p, nhlGpLast)
}

export interface HomeClub {
  team: Team
  competition: Competition
}

function topAverage(team: Team, players: Map<PlayerId, Player>): number {
  const ovrs = team.roster.map((id) => players.get(id)).filter((x): x is Player => !!x).map(ratedOverall).sort((a, b) => b - a).slice(0, 18)
  return ovrs.length ? ovrs.reduce((s, v) => s + v, 0) / ovrs.length : 40
}

/**
 * The club back home that signs him: in his nation's top senior league, the
 * strongest club with a roster spot (an NHL man is a headline signing anywhere
 * in Europe, so he picks the best one that has room). Null when no such club
 * exists (or every one is full).
 */
export function homeClubFor(args: {
  player: Player
  competitions: Competition[]
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  rosterMax?: number
}): HomeClub | null {
  const nation = homeNationOf(args.player)
  if (!nation) return null
  const max = args.rosterMax ?? 28
  const options: Array<HomeClub & { avg: number }> = []
  for (const comp of args.competitions) {
    if (comp.tier !== 'simulated') continue
    if (!SENIOR_HOME_LEAGUES.has(canonicalLeagueKey(comp.abbrev, comp.name))) continue
    if ((comp.nation ?? '').toLowerCase() !== nation) continue
    for (const tid of comp.teamIds) {
      const team = args.teams.get(tid)
      if (!team || team.tier !== 'world' || team.roster.length >= max) continue
      options.push({ team, competition: comp, avg: topAverage(team, args.players) })
    }
  }
  if (options.length === 0) return null
  // The strongest few clubs bid; which one lands him is stable per man.
  options.sort((a, b) => b.avg - a.avg || (a.team.id < b.team.id ? -1 : 1))
  const field = options.slice(0, Math.min(4, options.length))
  const pick = field[Math.floor(roll01(`homeclub-${args.player.id as string}`) * field.length)]!
  return { team: pick.team, competition: pick.competition }
}

/** What a club back home pays an NHL man: a lead role's wage in that league,
 *  well under an NHL deal except in the KHL. */
export function homeDeal(p: Player, competition: Competition): { salary: number; years: number } {
  const ovr = ratedOverall(p)
  const base = 0.35 + Math.pow(Math.max(0, ovr - 45) / 40, 2) * 3.2
  const salary = Math.round(base * competition.strength * 1e6 * wageIndex() / 25_000) * 25_000
  const years = p.age >= 32 ? 1 : 1 + Math.floor(roll01(`homeyears-${p.id as string}`) * 3)
  return { salary: Math.max(indexed(250_000), salary), years }
}
