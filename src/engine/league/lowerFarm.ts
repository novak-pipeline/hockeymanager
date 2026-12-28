/**
 * The second affiliate: the club one level under the farm (docs/FARM-SYSTEM.md "One level below the farm").
 *
 * Pure rules. Which club a big club is tied to, who may be sent there, whose turn it is, and how the lower league's
 * calendar sits over the big league's season. The career layer moves the men (career.ts); nothing here draws a random
 * number of its own.
 *
 * There are 32 big clubs and about 20 clubs below, so some of those clubs serve two big clubs at once.
 */
import type { Competition, Player, ScheduledGame, Team, TeamId } from '@domain'
import { placeDistance } from '@data/placeCoords'
import { canonicalLeagueKey } from './leagueStrength'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'

/** Men one big club may have down there at once, and goalies among them (a net has one starter). */
export const LOWER_MAX_MEN = 5
export const LOWER_MAX_GOALIES = 1
/** A game down there is worth this much ice time to a man's development; a farm game is worth 1. */
export const LOWER_GAME_WEIGHT = 0.7
/** Points a skater scores there for every one the pro par table gives his rating (measured over a season, 2026-12-27: 3.2 to 3.6). */
export const LOWER_POINTS_PAR = 3.3
/** Big-league games after which a man may say no to the assignment, unless he is on his entry-level deal. */
export const LOWER_SAY_NO_GAMES = 80
/** The age from which a man on a full big-league contract says no. */
export const LOWER_SAY_NO_AGE = 28
/** Farm bodies who must stay healthy behind him before he goes. */
export const FARM_KEEP = { F: 12, D: 6, G: 2 } as const
/** The recent games "running hot" is read from. */
export const LOWER_LOG = 5

export type Grp = 'F' | 'D' | 'G'
export const grpOf = (p: Pick<Player, 'position'>): Grp => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')

/** The league one level under the farm, when this world plays one. */
export function lowerLeague(comps: readonly Competition[] | undefined): Competition | undefined {
  return comps?.find((c) => c.tier === 'simulated' && c.teamIds.length >= 2 && canonicalLeagueKey(c.abbrev, c.name) === 'ECHL')
}

/* ───────────────────────── who is tied to whom ───────────────────────── */

export interface LinkClub { id: TeamId; city: string }

/** How many big clubs one lower club can serve in this world. */
export const lowerShare = (bigs: number, lowers: number): number => Math.max(1, Math.ceil(bigs / Math.max(1, lowers)))

/**
 * Tie every big club to one lower club: the pairs already given stand (up to the share), every lower club gets one
 * before any gets two, and the total travel is as short as swapping pairs can make it. Same input, same answer.
 */
export function linkLowerClubs(bigs: readonly LinkClub[], lowers: readonly LinkClub[], given: ReadonlyMap<TeamId, TeamId> = new Map()): Map<TeamId, TeamId> {
  const out = new Map<TeamId, TeamId>()
  if (lowers.length === 0) return out
  const share = lowerShare(bigs.length, lowers.length)
  const load = new Map<TeamId, number>(lowers.map((l) => [l.id, 0]))
  const put = (b: TeamId, l: TeamId): void => { out.set(b, l); load.set(l, load.get(l)! + 1) }
  for (const b of bigs) {
    const l = given.get(b.id)
    if (l !== undefined && (load.get(l) ?? Infinity) < share) put(b.id, l)
  }
  // A place the map does not know is far from everywhere, so it takes what is left.
  const far = (b: LinkClub, l: LinkClub): number => placeDistance(b.city, l.city) ?? 9999
  const fixed = new Set(out.keys())
  const pairs = bigs.flatMap((b, i) => lowers.map((l, j) => ({ b, l, i, j, d: far(b, l) }))).sort((x, y) => x.d - y.d || x.i - y.i || x.j - y.j)
  for (let round = 1; round <= share; round++) for (const p of pairs) if (!out.has(p.b.id) && load.get(p.l.id)! < round) put(p.b.id, p.l.id)
  // Swap two clubs' partners whenever that shortens the road for the pair of them.
  const lowerOf = new Map(lowers.map((l) => [l.id, l]))
  const free = bigs.filter((b) => !fixed.has(b.id))
  for (let pass = 0, moved = true; moved && pass < 40; pass++) {
    moved = false
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
      const a = free[i]!, b = free[j]!
      const la = lowerOf.get(out.get(a.id)!)!, lb = lowerOf.get(out.get(b.id)!)!
      if (la !== lb && far(a, lb) + far(b, la) < far(a, la) + far(b, lb) - 1) { out.set(a.id, lb.id); out.set(b.id, la.id); moved = true }
    }
  }
  return out
}

/**
 * One pairing changes hands: `pick` is a number in [0, 1) that chooses the club that moves. It goes to the nearest lower
 * club with a place, and only from a club that keeps another partner, so no club below is left on its own. Null when
 * nobody can move.
 */
export function switchLowerClub(bigs: readonly LinkClub[], lowers: readonly LinkClub[], links: ReadonlyMap<TeamId, TeamId>, pick: number): { big: TeamId; from: TeamId; to: TeamId } | null {
  const share = lowerShare(bigs.length, lowers.length)
  const load = new Map<TeamId, number>()
  for (const l of links.values()) load.set(l, (load.get(l) ?? 0) + 1)
  const open = lowers.filter((l) => (load.get(l.id) ?? 0) < share)
  const can = bigs.filter((b) => { const l = links.get(b.id); return l !== undefined && load.get(l)! > 1 })
  const big = can[Math.floor(pick * can.length)]
  if (!big || open.length === 0) return null
  const to = [...open].sort((x, y) => (placeDistance(big.city, x.city) ?? 9999) - (placeDistance(big.city, y.city) ?? 9999) || (x.id < y.id ? -1 : 1))[0]!
  return { big: big.id, from: links.get(big.id)!, to: to.id }
}

/* ───────────────────────── who may go ───────────────────────── */

export interface LowerFacts {
  name: string
  age: number
  group: Grp
  /** His first deal: he goes where he is sent. */
  entryLevel: boolean
  /** Paid at least the big league's minimum (not a farm-only deal). */
  bigDeal: boolean
  bigGames: number
  noMove: boolean
  injured: boolean
  /** Under twenty and signed out of major junior. */
  juniorAge: boolean
  /** His rights are held and he has no contract. */
  unsigned: boolean
  /** Healthy men at his position the farm has today, him included. */
  farmHealthy: number
  club: string
  farm: string
  /** Our men there now, and the goalies among them. */
  men: number
  goalies: number
  inSeason: boolean
  /** That league has games left this season. */
  gamesLeft: boolean
}

export interface LowerGate { ok: boolean; why: string }

/** May he go today, and if not, why not. */
export function lowerGate(f: LowerFacts): LowerGate {
  const no = (why: string): LowerGate => ({ ok: false, why })
  if (!f.inSeason) return no(`${f.club} aren't playing now. Men go down once the season starts`)
  if (!f.gamesLeft) return no(`${f.club} are done for the season`)
  if (f.unsigned) return no('He has no contract with you yet')
  if (f.juniorAge) return no('Under twenty and out of major junior: he plays for the big club or in junior')
  if (f.injured) return no('He is hurt. He stays with the farm until he can play')
  if (f.noMove) return no('He holds a no-move clause')
  if (!f.entryLevel && f.bigGames >= LOWER_SAY_NO_GAMES) return no(`He can say no to this one, and with ${f.bigGames} games in the big league he does`)
  if (!f.entryLevel && f.bigDeal && f.age >= LOWER_SAY_NO_AGE) return no(`He can say no to this one, and at ${f.age} he does`)
  if (f.group === 'G' && f.goalies >= LOWER_MAX_GOALIES) return no(`You have a goalie with ${f.club} already. They can't start two`)
  if (f.men >= LOWER_MAX_MEN) return no(`${f.club} have ${f.men} of your men. They have no room for another`)
  if (f.farmHealthy - 1 < FARM_KEEP[f.group]) return no(`${f.farm} need him: they would be short of ${f.group === 'G' ? 'goalies' : f.group === 'D' ? 'defencemen' : 'forwards'}`)
  return { ok: true, why: f.entryLevel || !f.bigDeal ? 'He gets his games there, and you can bring him back any day' : 'He agrees to go. You can bring him back any day' }
}

/* ───────────────────────── whose turn it is ───────────────────────── */

/** The men on a farm roster who are healthy and have no spot in its lineup. */
export function farmExtras(farm: Pick<Team, 'roster' | 'lines'>, man: (id: Player['id']) => Player | undefined): Player[] {
  const on = new Set<string>([...farm.lines.forwards.flat(), ...farm.lines.defensePairs.flat(), ...farm.lines.goalies].map((id) => id as string))
  return farm.roster.map(man).filter((p): p is Player => !!p && !p.injuryStatus && !p.intlDuty && !on.has(p.id as string))
}

/** Is this a man who should be playing somewhere, not a depth body the farm keeps for injuries? */
export const needsGames = (p: Player): boolean => p.age <= (p.position === 'G' ? 26 : 24)

/** Goalies first, then the kid with the most ahead of him. */
export const byNeed = (a: Player, b: Player): number =>
  Number(b.position === 'G') - Number(a.position === 'G') || ratedPotential(b) - ratedPotential(a) || (a.id < b.id ? -1 : 1)

export interface LowerLogGame { p: number; sa: number; sv: number }

/** Running hot over his last games there: better than a point a game for a skater, .930 for a goalie. */
export function runningHot(log: readonly LowerLogGame[] | undefined, goalie: boolean): boolean {
  if (!log || log.length < (goalie ? 3 : LOWER_LOG)) return false
  if (!goalie) return log.reduce((n, g) => n + g.p, 0) >= LOWER_LOG + 1
  const sa = log.reduce((n, g) => n + g.sa, 0)
  return sa > 0 && log.reduce((n, g) => n + g.sv, 0) / sa >= 0.93
}

/** Would he take the last spot in the farm's lineup at his position? */
export function beatsLastFarmMan(p: Player, farm: Pick<Team, 'roster' | 'lines'>, man: (id: Player['id']) => Player | undefined): boolean {
  const rows = p.position === 'G' ? farm.lines.goalies : p.position === 'D' ? farm.lines.defensePairs.flat() : farm.lines.forwards.flat()
  const last = rows.map(man).filter((x): x is Player => !!x && grpOf(x) === grpOf(p)).sort((a, b) => ratedOverall(a) - ratedOverall(b))[0]
  return !!last && ratedOverall(p) >= ratedOverall(last) + 2
}

/* ───────────────────────── the calendar ───────────────────────── */

/**
 * Lay a league's rounds over the big league's match days. Those schedules are built one round a day from day one, so a
 * 57-game season was over in January, and a round on a night the big league is dark was never played. The rounds keep
 * their order and their opponents; only the days move. A season already under way keeps the calendar it has. Laying it
 * twice changes nothing.
 */
export function spreadSchedule(games: ScheduledGame[], matchDays: readonly number[]): boolean {
  if (games.length === 0 || matchDays.length < 2 || games.some((g) => g.result)) return false
  const rounds = [...new Set(games.map((g) => g.day))].sort((a, b) => a - b)
  if (rounds.length < 2 || rounds.length > matchDays.length) return false
  const day = new Map(rounds.map((d, i) => [d, matchDays[Math.round((i * (matchDays.length - 1)) / (rounds.length - 1))]!]))
  for (const g of games) g.day = day.get(g.day)!
  return true
}

/* ───────────────────────── his place in their lineup ───────────────────────── */

/**
 * Give an assigned man a spot in the lower club's lineup, which is what he was sent for: the first line where he is the
 * better man at his position, everybody below moving down one, and the last man sits. An assigned goalie always dresses,
 * first in line ahead of the goalies the club signed itself; of two assigned men the better one goes first.
 */
export function seatAssigned(team: Pick<Team, 'lines'> & { roster: Team['roster'] }, p: Player, man: (id: Player['id']) => Player | undefined, assigned: (id: Player['id']) => boolean): boolean {
  const L = team.lines
  if (p.position === 'G') {
    const two = L.goalies.filter((id) => id !== p.id && team.roster.includes(id)).map(man).filter((g): g is Player => !!g && g.position === 'G')
    const ahead = L.goalies[0]
    if (ahead === p.id || (ahead && L.goalies.includes(p.id) && assigned(ahead))) return false
    const mate = two.find((g) => assigned(g.id)) ?? two.sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]
    if (!mate) { L.goalies = [p.id, p.id]; return true }
    L.goalies = assigned(mate.id) && ratedOverall(mate) > ratedOverall(p) ? [mate.id, p.id] : [p.id, mate.id]
    return true
  }
  const rows = (p.position === 'D' ? L.defensePairs : L.forwards) as Array<Array<Player['id']>>
  if (rows.some((r) => r.includes(p.id))) return false
  const slots = rows.flatMap((r) => r.map((_, c) => ({ r, c }))).filter(({ r, c }) => man(r[c]!)?.position === p.position)
  let up = p
  for (const [i, { r, c }] of slots.entries()) {
    const here = man(r[c]!)!
    // On the last slot an assigned man beats anyone the club signed itself.
    if (ratedOverall(up) <= ratedOverall(here) && !(i === slots.length - 1 && assigned(up.id) && !assigned(here.id))) continue
    r[c] = up.id
    if (up === p) for (const u of [...L.powerPlayUnits, ...L.penaltyKillUnits]) { const k = u.indexOf(here.id); if (k >= 0) u[k] = p.id }
    up = here
  }
  return up !== p
}
