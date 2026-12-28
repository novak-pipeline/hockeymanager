/**
 * WHERE HE PLAYS NEXT: a drafted kid picks his own programme each summer
 * (work queue 11f). He looks at what he has and at the clubs that want him, and
 * weighs the level, the ice he would get, school, home and how much is left to
 * learn where he is. The GM who holds his rights can give a view; it counts for
 * more with a loyal kid and never decides it.
 *
 * The real routes: US junior kids move up a league or go to college; major
 * junior kids can go to college too (NCAA rule in force since August 2025),
 * unless they have signed an NHL deal, which closes college; a European in an
 * under-20 league steps up to the men's league at home, or now and then crosses
 * to major junior. A kid already at college is left alone.
 *
 * PURE: reads rosters, returns offers and scores. Nobody is moved in here.
 */
import type { Competition, Player, PlayerId, Position, Team, TeamId } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { canonicalLeagueKey, isProLeagueAbbrev, leagueTranslationFactor } from '@engine/league/leagueStrength'
import { COLLEGE_SEASONS, collegeClassYear } from './collegeFreeAgency'
import { youthProfileOf } from './youthIntake'

/** What a point for or against a club is about. */
export type ChoiceReason = 'level' | 'ice' | 'school' | 'home' | 'settled'

export interface ProgramOffer {
  teamId: string
  club: string
  /** The world's own abbreviation ("OHL", "ULJL"). */
  league: string
  leagueKey: string
  kind: 'chl' | 'usJunior' | 'college' | 'junior' | 'men'
  /** He is there already. */
  stay: boolean
  /** League strength (NHL = 1). */
  strength: number
  /** Where he would stand among the club's men at his position (1 = best). */
  rank: number
  /** Men at his position who play every night. */
  spots: number
  score: number
  /** What each thing he weighs is worth here, to him. */
  parts: Record<ChoiceReason, number>
}

const CHL = new Set(['OHL', 'WHL', 'QMJHL'])
const US_JUNIOR = new Set(['USHL', 'NTDP', 'NAHL', 'BCHL'])
const NORTH = new Set(['canada', 'united states', 'usa', 'north america'])
/** Men who play every night, by position (a club dresses four lines, three pairs). */
const SPOTS: Record<'F' | 'D' | 'G', number> = { F: 12, D: 6, G: 2 }
const groupOf = (p: Position): 'F' | 'D' | 'G' => (p === 'G' ? 'G' : p === 'D' ? 'D' : 'F')

/** Youngest a programme takes him: high school first, then men's hockey at 18. */
const COLLEGE_MIN_AGE = 18
const MEN_MIN_AGE = 18
/** Major junior takes an import through 18. */
const IMPORT_MAX_AGE = 18
/** Extra bodies a club finds room for when a drafted kid calls. */
const ROOM_OVER = 2
const MEN_ROSTER_MAX = 27
const COLLEGE_ROSTER_MAX = 26

/** The most a GM's view is worth, for a kid who trusts the club completely. */
export const ADVICE_WEIGHT = 0.55

function hash01(id: string, salt: number): number {
  let h = 2166136261 ^ Math.imul(salt, 0x9e3779b1)
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

const nationOf = (p: Player): string => {
  const n = (p.nationality ?? '').toLowerCase()
  return n === 'usa' ? 'united states' : n
}

/** One club as the kids see it. Built once a summer for the whole world. */
export interface ProgramClub {
  team: Team
  comp: Competition
  key: string
  kind: ProgramOffer['kind']
  strength: number
  nation: string
  /** Ratings of the men who will still be there, by position, best first. */
  depth: Record<'F' | 'D' | 'G', number[]>
  /** How many of today's roster are back. */
  returning: number
  max: number
  ageLimit: number
  /** The club's regulars against its league's, in rating points. */
  standing: number
  /** What the league's regulars rate, by position: nobody calls a kid far under it. */
  bar: Record<'F' | 'D' | 'G', number>
}

const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length)

/** How far under a league's regulars a club will still take a kid: colleges and
 *  juniors recruit a year ahead, a men's club needs him to play now. */
const BAR_SLACK = { chl: 5, usJunior: 5, college: 6, junior: 6, men: 4 } as const

/** Does a college have a place for him? Most commit through the US junior
 *  leagues, a year or two after high school; major junior players have been
 *  able to since 2025-26 and a good share do; few Europeans cross. */
export function collegeOffer(p: Player, from: ProgramClub): boolean {
  const north = NORTH.has(nationOf(p))
  const chance = !north ? 0.1
    : from.kind === 'chl' ? (p.age <= 18 ? 0.45 : 0.6)
      : from.key === 'NAHL' ? (p.age <= 18 ? 0.35 : 0.75)
        : p.age <= 18 ? 0.7 : 0.92
  return hash01(p.id as string, 41) < chance
}

/** Schools a kid hears from at most: a kid with a real ceiling is chased by more of them. */
const schoolsCalling = (p: Player): number => 2 + (ratedPotential(p) >= 62 ? 1 : 0) + (hash01(p.id as string, 42) < 0.4 ? 1 : 0)

/** Does this school recruit him? A coach watches some rinks and not others, so
 *  two kids never hear from the same list. */
const schoolCalls = (p: Player, team: Team): boolean => hash01(`${p.id as string}|${team.id as string}`, 43) < 0.3

/** Every amateur and European men's club a prospect could play for in season `year`. */
export function programClubs(competitions: Competition[], teams: Map<TeamId, Team>, players: Map<PlayerId, Player>, year: number): ProgramClub[] {
  const out: ProgramClub[] = []
  for (const comp of competitions) {
    if (comp.tier !== 'simulated' || isProLeagueAbbrev(comp.abbrev)) continue
    const key = canonicalLeagueKey(comp.abbrev, comp.name)
    if (key === 'NHL' || key === 'AHL' || key === 'ECHL') continue
    const prof = youthProfileOf(comp)
    const nation = comp.nation.toLowerCase()
    if (!prof && NORTH.has(nation)) continue
    const kind: ProgramOffer['kind'] = !prof ? 'men' : prof.kind === 'college' ? 'college' : CHL.has(key) ? 'chl' : US_JUNIOR.has(key) ? 'usJunior' : 'junior'
    const strength = leagueTranslationFactor(comp)
    const first = out.length
    for (const tid of comp.teamIds) {
      const team = teams.get(tid)
      if (!team) continue
      const depth: ProgramClub['depth'] = { F: [], D: [], G: [] }
      let returning = 0
      for (const pid of team.roster) {
        const p = players.get(pid)
        if (!p || p.retiredYear !== undefined) continue
        if (kind === 'college' ? collegeClassYear(p, year - 1) >= COLLEGE_SEASONS : !!prof && p.age > prof.ageLimit) continue
        returning++
        depth[groupOf(p.position)].push(ratedOverall(p))
      }
      for (const g of ['F', 'D', 'G'] as const) depth[g].sort((a, b) => b - a)
      out.push({
        team, comp, key, kind, strength, nation, depth, returning,
        max: kind === 'men' ? MEN_ROSTER_MAX : kind === 'college' ? COLLEGE_ROSTER_MAX : (prof?.target ?? 24) + ROOM_OVER,
        ageLimit: prof && kind !== 'college' ? prof.ageLimit : 99, standing: 0, bar: { F: 0, D: 0, G: 0 },
      })
    }
    const league = out.slice(first)
    const regulars = (c: ProgramClub, g: 'F' | 'D' | 'G'): number[] => c.depth[g].slice(0, SPOTS[g])
    const bar = { F: mean(league.flatMap((c) => regulars(c, 'F'))), D: mean(league.flatMap((c) => regulars(c, 'D'))), G: mean(league.flatMap((c) => regulars(c, 'G'))) }
    for (const c of league) {
      c.bar = bar
      c.standing = mean([...regulars(c, 'F'), ...regulars(c, 'D')]) - (bar.F * 2 + bar.D) / 3
    }
  }
  return out
}

/** May he go there at all? The rules, before anybody wants anybody. */
export function mayPlay(p: Player, club: ProgramClub, from: ProgramClub, signed: boolean): boolean {
  const nation = nationOf(p)
  const north = NORTH.has(nation)
  if (p.age > club.ageLimit) return false
  switch (club.kind) {
    // A signed man is a professional to the colleges.
    case 'college': return !signed && p.age >= COLLEGE_MIN_AGE
    case 'chl':
      if (from.kind === 'chl') return false
      return north ? p.age <= 19 : p.age <= IMPORT_MAX_AGE
    // The national programme picks its own; nobody steps down from major junior.
    case 'usJunior': return north && club.key !== 'NTDP' && from.kind === 'usJunior' && club.strength > from.strength
    case 'men': return p.age >= MEN_MIN_AGE && !north && club.nation === nation
    case 'junior': return false
  }
}

/** How a kid weighs things. Drawn from who he is, so it holds all summer. */
function tastes(p: Player): Record<ChoiceReason, number> {
  const id = p.id as string
  const amb = p.personality.ambition / 20, loyal = p.personality.loyalty / 20
  const wantsSchool = p.juniorPreference === 'College' ? 0.45 : p.juniorPreference === 'Europe' ? 0.05 : 0.15
  return {
    level: 0.75 + amb * 0.5,
    ice: 0.6 + (1 - amb) * 0.3 + hash01(id, 11) * 0.2,
    school: wantsSchool + hash01(id, 12) * 0.35,
    home: 0.25 + loyal * 0.35 + hash01(id, 13) * 0.2,
    settled: 0.55 + loyal * 0.4 + hash01(id, 14) * 0.45,
  }
}

/** What a place is worth to him, thing by thing. */
function weigh(p: Player, club: ProgramClub, from: ProgramClub, taste: Record<ChoiceReason, number>): ProgramOffer {
  const g = groupOf(p.position)
  const stay = club === from
  const own = ratedOverall(p)
  const others = [...club.depth[g]]
  if (stay) { const i = others.indexOf(own); if (i >= 0) others.splice(i, 1) }
  const rank = 1 + others.filter((r) => r > own).length
  const spots = SPOTS[g]
  // Ice: a first-liner has all he wants; a man past the last spot sits.
  const ice = rank > spots ? -0.8 : 1 - (rank - 1) / spots
  // Level: each step up counts, and the next one less than the last. A kid still
  // far below the league is not looking to be fed to it.
  const step = (club.strength - from.strength) / 0.16
  const level = Math.sign(step) * Math.min(1.35, Math.abs(step) ** 0.7)
    + Math.max(-0.45, Math.min(0.45, (club.standing - from.standing) * 0.09))
  // Nothing left to learn: he runs his position by a distance where he is.
  const outgrown = stay && rank <= (g === 'F' ? 3 : 1) && g !== 'G' ? -Math.min(1, Math.max(0, own - (others[g === 'F' ? 3 : 1] ?? own)) / 8) : 0
  const nation = nationOf(p)
  const near = club.nation === nation || (NORTH.has(nation) && NORTH.has(club.nation) && club.nation === 'north america')
  // A kid who already crossed an ocean to play is not the homesick kind.
  const abroad = NORTH.has(nation) !== NORTH.has(from.nation)
  const home = (near ? 0.4 : NORTH.has(nation) && NORTH.has(club.nation) ? 0.1 : -0.8) * (abroad ? 0.35 : 1)
  const parts: Record<ChoiceReason, number> = {
    level: taste.level * (level + outgrown),
    ice: taste.ice * ice,
    school: club.kind === 'college' ? taste.school : 0,
    home: taste.home * home,
    settled: stay ? taste.settled : 0,
  }
  // The campus, the coach, who else is going: which school is a matter of taste.
  const campus = club.kind === 'college' ? -0.5 * hash01(`${p.id as string}|${club.team.id as string}`, 22) : 0
  const score = parts.level + parts.ice + parts.school + parts.home + parts.settled + campus
    + (hash01(`${p.id as string}|${club.team.id as string}`, 21) - 0.5) * 0.12
  return {
    teamId: club.team.id as string, club: club.team.name, league: club.comp.abbrev, leagueKey: club.key, kind: club.kind,
    stay, strength: club.strength, rank, spots, score, parts,
  }
}

/**
 * What is on his table: the place he has (when he may go back to it) and the
 * best offer from each league that wants him (from college, every school that
 * wants him, up to four), best to him first. Only clubs he
 * would dress for, with a bed free. `taken` counts kids already on their way.
 */
export function offersFor(args: {
  p: Player; from: ProgramClub; clubs: ProgramClub[]; signed: boolean
  taken?: ReadonlyMap<string, number>; max?: number
}): ProgramOffer[] {
  const { p, from, clubs, signed } = args
  const taste = tastes(p)
  const g = groupOf(p.position)
  const best = new Map<string, ProgramOffer>()
  const schools: ProgramOffer[] = []
  // Clubs take a kid for what he is and a little for what he will be.
  const seen = ratedOverall(p) + Math.max(0, ratedPotential(p) - ratedOverall(p)) * 0.12
  const college = collegeOffer(p, from)
  for (const club of clubs) {
    if (club === from || !mayPlay(p, club, from, signed)) continue
    if (seen < club.bar[g] - BAR_SLACK[club.kind] || (club.kind === 'college' && (!college || !schoolCalls(p, club.team)))) continue
    if (club.returning + (args.taken?.get(club.team.id as string) ?? 0) >= club.max) continue
    const o = weigh(p, club, from, taste)
    if (o.rank > SPOTS[g]) continue
    // Major junior is one door: three leagues, but he is only drafted into one.
    const door = club.kind === 'chl' ? 'chl' : club.key
    if (club.kind === 'college') schools.push(o)
    const was = best.get(door)
    if (!was || o.score > was.score) best.set(door, o)
  }
  const out = [...best.values()].sort((a, b) => b.score - a.score || (a.teamId < b.teamId ? -1 : 1)).slice(0, args.max ?? 3)
  const byScore = (a: ProgramOffer, b: ProgramOffer): number => b.score - a.score || (a.teamId < b.teamId ? -1 : 1)
  if (out.some((o) => o.kind === 'college')) out.push(...schools.sort(byScore).slice(1, schoolsCalling(p)))
  if (p.age <= from.ageLimit) out.push(weigh(p, from, from, taste))
  return out.sort((a, b) => b.score - a.score || (a.teamId < b.teamId ? -1 : 1))
}

/** How far he trusts the club's view, 0 to 1: a loyal, professional kid listens;
 *  one whose camp won't sign with us hears it and does what he likes. */
export function adviceTrust(p: Player, stance: 'ready' | 'wantsPath' | 'holdout' | 'returning'): number {
  const base = 0.25 + (p.personality.loyalty / 20) * 0.45 + (p.personality.professionalism / 20) * 0.2
  const cut = stance === 'holdout' ? 0.35 : stance === 'returning' ? 0.6 : stance === 'wantsPath' ? 0.8 : 1
  return Math.max(0.05, Math.min(1, (base + (hash01(p.id as string, 31) - 0.5) * 0.2) * cut))
}

export interface ProgramDecision {
  offer: ProgramOffer
  /** What he would have done with nobody asking. */
  alone: ProgramOffer
  /** The GM's view turned it. */
  swayed: boolean
}

/* ── the GM rings him and makes a case (engine/phone/prospectCall.ts) ── */

/** What a case can be built on: the things he weighs, his body, or nothing much. */
export type CaseReason = ChoiceReason | 'body' | 'gut'
/** Why he likes one place over another, told only when it is true. */
export type WhyHis = ChoiceReason | 'outgrown' | 'taste'
/** The most a call can be worth, promise and all: a clear favourite stays his favourite. */
export const CALL_MAX = 0.95

/** Still light for his height, and young enough for a year in the gym to matter. */
export const stillLight = (p: Player): boolean =>
  p.position !== 'G' && p.age <= 19 && p.weightKg !== undefined && p.heightCm !== undefined && p.weightKg <= 0.82 * (p.heightCm - 100)

/** The reasons that are true of `o` against his favourite, the ones he cares about most first. */
export function caseFor(p: Player, o: ProgramOffer, lean: ProgramOffer): CaseReason[] {
  const out: CaseReason[] = []
  if (o.rank < lean.rank && o.rank <= o.spots) out.push('ice')
  if (o.strength > lean.strength * 1.02) out.push('level')
  if (o.kind === 'college' && lean.kind !== 'college') out.push('school')
  if (o.parts.home > lean.parts.home + 0.05) out.push('home')
  if (o.stay) out.push('settled')
  // Men's hockey is the hard place for a light kid; anywhere else gives him the year.
  if (stillLight(p) && lean.kind === 'men' && o.kind !== 'men') out.push('body')
  return out.sort((a, b) => caseWeight(p, b, 1) - caseWeight(p, a, 1))
}

/** How much a reason moves him: what he cares about, and how far he trusts you. */
export function caseWeight(p: Player, why: CaseReason, trust: number): number {
  const t = tastes(p)
  const amb = p.personality.ambition / 20
  const care = why === 'level' ? t.level / 1.25 : why === 'ice' ? t.ice / 1.1 : why === 'school' ? t.school / 0.8
    : why === 'home' ? t.home / 0.8 : why === 'settled' ? t.settled / 1.4 : why === 'body' ? 0.3 + (1 - amb) * 0.6 : 0.1
  return 0.3 * Math.min(1, care) * (0.5 + 0.5 * trust)
}

/** What your word is worth to him. A kid you let down barely hears it. */
export function wordWeight(word: 'elc' | 'visit' | 'camp', stance: 'ready' | 'wantsPath' | 'holdout' | 'returning', trust: number, listed: boolean): number {
  const w = word === 'elc' ? { wantsPath: 0.4, ready: 0.3, holdout: 0.15, returning: 0.05 }[stance]
    : word === 'visit' ? 0.15 : listed ? 0.05 : 0.15
  return w * (0.35 + 0.65 * trust)
}

/** Why he likes `o` better than `against`, in the terms that are true today. */
export function whyHis(o: ProgramOffer, against: ProgramOffer | undefined): WhyHis {
  if (!against) return 'taste'
  const keys = ['level', 'ice', 'school', 'home', 'settled'] as const
  const top = [...keys].sort((a, b) => (o.parts[b] - against.parts[b]) - (o.parts[a] - against.parts[a]))
  for (const k of top) {
    if (o.parts[k] - against.parts[k] < 0.05) break
    if (k === 'level') {
      if (o.strength > against.strength * 1.02) return 'level'
      if (against.stay) return 'outgrown'
      continue
    }
    if (k === 'ice' && o.rank >= against.rank) continue
    return k
  }
  return 'taste'
}

/** He decides. Null with nothing on the table. `weight` replaces the plain advice when you made your case on the phone. */
export function decide(offers: ProgramOffer[], advice?: { teamId: string; trust: number; weight?: number }): ProgramDecision | null {
  const alone = offers[0]
  if (!alone) return null
  const scored = offers.map((o) => ({ o, s: o.score + (advice && advice.teamId === o.teamId ? advice.weight ?? ADVICE_WEIGHT * advice.trust : 0) }))
  scored.sort((a, b) => b.s - a.s || (a.o.teamId < b.o.teamId ? -1 : 1))
  const offer = scored[0]!.o
  return { offer, alone, swayed: offer.teamId !== alone.teamId }
}

/** The thing that speaks loudest for `o` against the best place he turned down. */
export function mainReason(o: ProgramOffer, against?: ProgramOffer): ChoiceReason {
  const keys = ['level', 'ice', 'school', 'home', 'settled'] as const
  let top: ChoiceReason = o.stay ? 'settled' : 'level'
  let gap = 0
  for (const k of keys) {
    const d = o.parts[k] - (against?.parts[k] ?? 0)
    if (d > gap + 1e-9) { gap = d; top = k }
  }
  return top
}
