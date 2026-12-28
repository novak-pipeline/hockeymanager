/**
 * THE EXPANSION CLUB (docs/HOCKEY-SOUL.md, "The expansion draft"): a career that starts with a club that did not exist.
 * Works on `LeagueData` ahead of `new Career`, like the fantasy draft, so the room, the odds and the owner are built
 * from the league as it stands once the draft is over.
 *
 * `addExpansionClub` puts the club and an empty farm into the league and draws the season up again for an odd number of
 * clubs. `ExpansionDraft` is the draft under the NHL's rules of 2017 and 2021: every other club protects seven forwards,
 * three defencemen and a goalie, or eight skaters and a goalie; men with a no-move clause have to be protected; first and
 * second year pros and unsigned picks are exempt; each club leaves two forwards, a defenceman and a goalie who can play.
 * The new club takes one man from every club, at least 14 forwards, 9 defencemen and 3 goalies, for 60 to 100 per cent
 * of the cap. A club that stands to lose a better man than it can live with may ring with a pick, as it would for real.
 *
 * Every draw comes from this file's own seed stream: the same league, club and choices give the same draft.
 */
import type { ClubIdentity, Player, PlayerId, Position, ScheduledGame, Team, TeamColors, TeamId } from '@domain'
import { asTeamId } from '@domain'
import type { LeagueData } from '@data/generate'
import { LEAGUE_RULES, editionMinSalary, onEditionTrack } from '@data/leagueRules'
import { budgetForCap, buildLines, buildSchedule, buildWeightedSchedule, freshStanding } from '@data/generate'
import { overallToStars, ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { Rng, deriveSeed } from '@engine/shared/rng'
import { repairLines } from './lineup'
import { holdsNoMove } from './contracts'
import { canonicalLeagueKey } from './leagueStrength'
import { clubDepthOf, clubPlayerValue, contractBurden, defaultPostureFor, onIceValue, pickValue, playerValue, teamPhilosophy, type ClubLens } from './trades'

export const EXPANSION_TEAM_ID = 'exp0'
export const EXPANSION_FARM_ID = 'exp0-farm'

/* ───────────────────────── the club ───────────────────────── */

export interface ExpansionClubSpec {
  city: string
  nickname: string
  abbreviation: string
  colors: TeamColors
  /** The division it plays in, by name or id. */
  division: string
  identity: ClubIdentity
  farm: { city: string; nickname: string; abbreviation: string }
}

export type ClubSpecProblem = 'city' | 'nickname' | 'abbr' | 'abbrTaken' | 'nameTaken' | 'farm' | 'farmTaken'

const tidy = (s: unknown, max: number): string => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const key = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** What is still wrong with a club as filled in; empty when it can join the league. */
export function clubSpecProblems(spec: Pick<ExpansionClubSpec, 'city' | 'nickname' | 'abbreviation' | 'farm'>, clubs: ReadonlyArray<{ name: string; abbreviation: string }>): ClubSpecProblem[] {
  const out: ClubSpecProblem[] = []
  const [city, nick, abbr] = [tidy(spec.city, 24), tidy(spec.nickname, 20), tidy(spec.abbreviation, 3)]
  if (city.length < 2) out.push('city')
  if (nick.length < 2) out.push('nickname')
  if (!/^[\p{L}\d]{2,3}$/u.test(abbr)) out.push('abbr')
  else if (clubs.some((c) => key(c.abbreviation) === key(abbr))) out.push('abbrTaken')
  const names = new Set(clubs.map((c) => key(c.name)))
  if (city && nick && names.has(key(`${city} ${nick}`))) out.push('nameTaken')
  const farm = `${tidy(spec.farm.city, 24)} ${tidy(spec.farm.nickname, 20)}`
  if (tidy(spec.farm.city, 24).length < 2 || tidy(spec.farm.nickname, 20).length < 2) out.push('farm')
  else if (names.has(key(farm)) || key(farm) === key(`${city} ${nick}`)) out.push('farmTaken')
  return out
}

/** The 1st, 2nd... place of a man on the big club's lists, by group. */
type Group = 'F' | 'D' | 'G'
const groupOf = (p: Position): Group => (p === 'G' ? 'G' : p === 'D' ? 'D' : 'F')

/** Put the club into a league that has not started: its team, its farm, its place in the division and a season for an
 *  odd number of clubs. Both rosters are empty until the draft is finished. */
export function addExpansionClub(data: LeagueData, spec: ExpansionClubSpec): { team: Team; farm: Team } {
  const { league, teams } = data
  const id = asTeamId(EXPANSION_TEAM_ID), farmId = asTeamId(EXPANSION_FARM_ID)
  if (teams.has(id)) throw new Error('This league already has an expansion club.')
  const wrong = clubSpecProblems(spec, [...teams.values()])
  if (wrong.length > 0) throw new Error(`The new club can't join yet: ${wrong.join(', ')}.`)
  const div = league.divisions.find((d) => d.id === spec.division || d.name === spec.division) ?? league.divisions[0]!
  const conf = league.conferences.find((c) => c.divisionIds.includes(div.id)) ?? league.conferences[0]!
  const like = teams.get(league.teams[0]!)!
  const likeFarm = like.affiliateId ? teams.get(like.affiliateId) : undefined
  const cap = like.finances.salaryCap
  const colors: TeamColors = { primary: spec.colors.primary & 0xffffff, secondary: spec.colors.secondary & 0xffffff, ...(spec.colors.tertiary !== undefined ? { tertiary: spec.colors.tertiary & 0xffffff } : {}) }
  const lines = { forwards: [], defensePairs: [], goalies: [], powerPlayUnits: [], penaltyKillUnits: [] } as unknown as Team['lines']
  const [city, nick] = [tidy(spec.city, 24), tidy(spec.nickname, 20)]
  const team: Team = {
    id, name: `${city} ${nick}`, abbreviation: tidy(spec.abbreviation, 3).toUpperCase(), city, colors,
    conferenceId: conf.id, divisionId: div.id, roster: [], lines, tactics: structuredClone(like.tactics),
    finances: { budget: budgetForCap(cap), salaryCap: cap, capUsed: 0, revenue: 0 },
    staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
    affiliateId: farmId, identity: { ...structuredClone(spec.identity), founded: league.season.year },
  }
  const farm: Team = {
    id: farmId, name: `${tidy(spec.farm.city, 24)} ${tidy(spec.farm.nickname, 20)}`, abbreviation: tidy(spec.farm.abbreviation, 3).toUpperCase() || 'FRM', city: tidy(spec.farm.city, 24),
    colors: { primary: colors.secondary, secondary: colors.primary, ...(colors.tertiary !== undefined ? { tertiary: colors.tertiary } : {}) },
    conferenceId: likeFarm?.conferenceId ?? 'ahl-conf', divisionId: likeFarm?.divisionId ?? 'ahl-div', roster: [], lines: structuredClone(lines), tactics: structuredClone(like.tactics),
    finances: { budget: 12e6, salaryCap: cap, capUsed: 0, revenue: 0 }, staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
    tier: 'ahl', parentTeamId: id,
  }
  teams.set(id, team)
  teams.set(farmId, farm)
  league.teams.push(id)
  div.teamIds.push(id)
  league.season.standings.push(freshStanding(id))
  league.schedule = expansionSchedule(data)
  if (league.ahlTeams) {
    league.ahlTeams.push(farmId)
    league.ahlStandings?.push(freshStanding(farmId))
    league.ahlSchedule = buildSchedule(league.ahlTeams, 2, league.season.year, { evenOut: true })
  }
  return { team, farm }
}

function expansionSchedule(data: LeagueData): ScheduledGame[] {
  const { league, teams } = data
  const seats = league.teams.map((t) => ({ id: t, conferenceId: teams.get(t)!.conferenceId, divisionId: teams.get(t)!.divisionId }))
  const year = league.season.year
  return league.divisions.length >= 2 && seats.length >= 24
    ? buildWeightedSchedule(seats, year, { evenOut: true, ...(league.gamesPerSeason !== undefined ? { gamesPerSeason: league.gamesPerSeason } : {}) })
    : buildSchedule(league.teams, 4, year, { evenOut: true })
}

/* ───────────────────────── the draft ───────────────────────── */

export const EXPANSION_MIN = { F: 14, D: 9, G: 3 } as const
/** More than this at a position and somebody never plays. */
const MOST = { F: 20, D: 12, G: 4 } as const
export const EXPANSION_FLOOR = 0.6
const SCHEMES = [{ shape: '7-3-1', F: 7, D: 3, skaters: 10 }, { shape: '8-1', F: 8, D: 8, skaters: 8 }] as const
/** Farm bodies the club signs besides the men it drafts. */
const FARM = { C: 4, W: 8, D: 6, G: 2 } as const
/** Centres and wingers a big club dresses, for the staff's own list. */
const DRESSED = { C: 4, W: 8 } as const
/** A club that rings gives up at most this share of what it would lose, and this much when pushed. */
const PAYS = 0.6, PAYS_MOST = 0.85
const OFFERS_MOST = 8
/** Clubs that will part with a first-rounder over this draft; the rest keep theirs. */
const FIRSTS_MOST = 3

/** One man a club has left open. Stars, never a raw rating. */
export interface ExpansionRow {
  id: string
  teamId: string
  name: string
  position: Position
  age: number
  stars: number
  ceiling?: number
  /** What he counts on a big club next season: his deal, or the league minimum for a man on farm pay. */
  salary: number
  years: number
  /** Last season on file: games, goals, assists; a goalie's games, wins and goals against. */
  last?: { league: string; gp: number; g: number; a: number; w?: number; ga?: number }
  /** Place on our staff's list of everybody open, 1 = best. */
  rank: number
}
export interface ExpansionList {
  teamId: string
  name: string
  abbr: string
  shape: '7-3-1' | '8-1'
  /** Who it protected. `must`: his no-move clause made it. */
  kept: Array<{ id: string; name: string; position: Position; must?: true }>
  exempt: number
  /** Men who waived their no-move clause because the club had no room for them. */
  waived?: string[]
}
export interface PickRef { year: number; round: number }
export interface ExpansionOffer {
  id: string
  teamId: string
  /** 'leave': stay off this man and take somebody else. 'take': take this man, and his contract. */
  kind: 'leave' | 'take'
  playerId: string
  picks: PickRef[]
  state: 'open' | 'agreed' | 'declined'
  /** He has been asked for more: he came up, or he would not. Once. */
  asked?: 'raised' | 'firm'
}
export interface ExpansionDraftView {
  /** Everybody open, and every club's list. Sent once, with the first view. */
  board?: ExpansionRow[]
  /** Names the board, for a resume (ExpansionResume). Comes with it. */
  boardKey?: string
  lists?: ExpansionList[]
  team: { teamId: string; name: string; abbr: string }
  /** Club to the man chosen from it. */
  picks: Record<string, string>
  offers: ExpansionOffer[]
  count: { F: number; D: number; G: number }
  min: { F: number; D: number; G: number }
  capUsed: number
  cap: number
  floor: number
  /** The first morning's books with this list: what the big club costs, the room left, and who starts on the farm
   *  (his pay is off the cap down there). */
  morning: { used: number; room: number; big: number; farm: number }
  /** Why the list can't go in yet; empty when it can. */
  open: Array<'clubs' | 'F' | 'D' | 'G' | 'over' | 'floor'>
  /** What the staff would do with the club asked about, or null. */
  advice: Record<string, string>
}
export type ExpansionAct =
  | { kind: 'take'; id: string }
  | { kind: 'clear'; teamId: string }
  /** The staff fills in every club without a choice, inside the rules. */
  | { kind: 'rest' }
  | { kind: 'reset' }
  | { kind: 'offer'; id: string; answer: 'accept' | 'more' | 'decline' | 'undo' }
export type ExpansionRefusal = 'gone' | 'agreed'
/** What the GM had done in a draft that was left: enough to do it again on the same board. */
export interface ExpansionResume {
  /** ExpansionDraft.boardKey of the draft that was left. */
  board: string
  picks: string[]
  offers: Array<{ id: string; state: ExpansionOffer['state']; asked?: true }>
}
/** Where the draft stands, as the engine takes it back. */
export const expansionResumeOf = (v: ExpansionDraftView, board: string): ExpansionResume => ({
  board, picks: Object.values(v.picks),
  offers: v.offers.filter((o) => o.asked || o.state !== 'open').map((o) => ({ id: o.id, state: o.state, ...(o.asked ? { asked: true as const } : {}) })),
})

/** What stays in the save (League.expansion). */
export interface ExpansionRecord {
  year: number
  teamId: string
  farmId: string
  picks: Array<{ fromTeamId: string; playerId: string; name: string; position: Position; rank: number }>
  /** Picks that came with a deal. */
  deals: Array<{ teamId: string; kind: 'leave' | 'take'; playerId: string; name: string; picks: PickRef[] }>
  /** Men the farm signed, and from whose farm. */
  farm: Array<{ fromTeamId: string; playerId: string }>
  /** The first entry draft it was given a place in (its own year, or the next when that one had been held). */
  firstDraft?: number
  /** Set when the one-year look back has run. */
  lookedBack?: number
}

/** Next season's league minimum as the career will install it, and the oldest pay a deal keeps (Career.installContractRules). */
function comingMinimum(data: LeagueData, cap: number): { min: number; signed: number } {
  const { league } = data
  const year = league.season.year
  const base = league.economy?.baseCap
  const indexed = (n: number): number => Math.round((n * (base && base > 0 ? cap / base : 1)) / 25_000) * 25_000
  const own = league.ownContractRules?.minSalary
  if (own !== undefined || !onEditionTrack(cap, data.teams.get(league.teams[0]!)?.finances.capSeason ?? year)) {
    const min = indexed(own ?? LEAGUE_RULES.leagueMinSalary)
    return { min, signed: min }
  }
  return { min: editionMinSalary(year + 1), signed: editionMinSalary(year - 1) }
}

interface Man { p: Player; teamId: TeamId; big: boolean; worth: number; row: ExpansionRow }

const hash = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
const PRO = new Set(['NHL', 'AHL', 'ECHL'])
const proSeasons = (p: Player): number => new Set((p.careerHistory ?? []).filter((h) => h.gamesPlayed >= 10 && PRO.has(canonicalLeagueKey(h.league, h.league))).map((h) => h.year)).size
/** First and second year pros are exempt. A league without histories goes by age. */
const isExempt = (p: Player): boolean => (p.careerHistory?.length ? p.age <= 25 && proSeasons(p) <= 2 : p.age <= 21)

export class ExpansionDraft {
  private readonly lists: ExpansionList[] = []
  private readonly men = new Map<string, Man>()
  private readonly byClub = new Map<string, Man[]>()
  private readonly picks = new Map<string, string>()
  private readonly offers: ExpansionOffer[] = []
  private readonly limit = new Map<string, number>()
  /** Clubs whose first-rounders are on the table. */
  private readonly firsts = new Set<string>()
  private readonly cap: number
  /** Next season's league minimum, and the pay from which a deal stays as it was signed. */
  private readonly pay0: { min: number; signed: number }
  private readonly clubs: TeamId[]
  private finished = false

  /** `firstPicks`: the first entry draft whose picks are still to be traded. */
  constructor(private readonly data: LeagueData, private readonly team: Team, private readonly seed: number, private readonly firstPicks: number) {
    this.clubs = data.league.teams.filter((id) => id !== team.id)
    this.cap = team.finances.salaryCap
    this.pay0 = comingMinimum(data, this.cap)
    for (const id of this.clubs) this.protect(data.teams.get(id)!)
    const all = [...this.men.values()].sort((a, b) => b.worth - a.worth || (a.row.id < b.row.id ? -1 : 1))
    all.forEach((m, i) => { m.row.rank = i + 1 })
    for (const list of this.byClub.values()) list.sort((a, b) => a.row.rank - b.row.rank)
    this.ring()
  }

  /* ── the lists ── */

  private lens(t: Team): ClubLens {
    const philosophy = teamPhilosophy(t.id)
    return { philosophy, posture: defaultPostureFor(philosophy), depth: clubDepthOf(t, this.data.players), capSpace: t.finances.salaryCap - t.finances.capUsed, deadlineProximity: 0 }
  }

  /** A man who has played enough to be left open under the rule: 40 big-league games last season or 70 in two. */
  private played(p: Player, big: boolean): boolean {
    const h = p.careerHistory
    if (!h?.length) return big
    if (p.position === 'G') return true
    const at = (y: number): number => h.filter((x) => x.year === y && canonicalLeagueKey(x.league, x.league) === 'NHL').reduce((n, x) => n + x.gamesPlayed, 0)
    const last = Math.max(...h.map((x) => x.year))
    return at(last) >= 40 || at(last) + at(last - 1) >= 70
  }

  private protect(t: Team): void {
    const { players, teams } = this.data
    const farm = t.affiliateId ? teams.get(t.affiliateId) : undefined
    const under = (ids: readonly PlayerId[], big: boolean): Array<{ p: Player; big: boolean }> => ids.flatMap((id) => { const p = players.get(id); return p && p.contract.yearsRemaining >= 1 && p.retiredYear === undefined ? [{ p, big }] : [] })
    const org = [...under(t.roster, true), ...under(farm?.roster ?? [], false)]
    const lens = this.lens(t)
    const at = org.filter((m) => !isExempt(m.p)).map((m) => ({ ...m, v: clubPlayerValue(m.p, lens), must: holdsNoMove(m.p), g: groupOf(m.p.position), played: this.played(m.p, m.big) }))
      .sort((a, b) => Number(b.must) - Number(a.must) || b.v - a.v || ((a.p.id as string) < (b.p.id as string) ? -1 : 1))
    type M = (typeof at)[number]
    const total = (l: M[]): number => l.reduce((s, m) => s + Math.max(0, m.v) + (m.must ? 1000 : 0), 0)
    let best: { shape: '7-3-1' | '8-1'; kept: M[]; sum: number } | null = null
    for (const s of SCHEMES) {
      const n = { F: 0, D: 0, G: 0 }
      const kept: M[] = []
      for (const m of at) {
        // A contract nobody wants is not worth a place on the list.
        if (!m.must && m.v <= 0) continue
        if (m.g === 'G' ? n.G >= 1 : n[m.g] >= s[m.g] || n.F + n.D >= s.skaters) continue
        n[m.g]++
        kept.push(m)
      }
      if (!best || total(kept) > best.sum) best = { shape: s.shape, kept, sum: total(kept) }
    }
    const kept = new Set(best!.kept)
    // Two forwards, a defenceman and a goalie who can play have to be open: the least of the protected ones goes back.
    for (const [g, need] of [['F', 2], ['D', 1], ['G', 1]] as const) {
      const can = at.filter((m) => m.g === g && m.played)
      while (can.filter((m) => !kept.has(m)).length < need) {
        const out = [...kept].filter((m) => m.g === g && m.played && !m.must).sort((a, b) => a.v - b.v)[0]
        if (!out) break
        kept.delete(out)
      }
    }
    const waived = at.filter((m) => m.must && !kept.has(m)).map((m) => m.p.name)
    this.lists.push({
      teamId: t.id as string, name: t.name, abbr: t.abbreviation, shape: best!.shape, exempt: org.length - at.length,
      kept: at.filter((m) => kept.has(m)).map((m) => ({ id: m.p.id as string, name: m.p.name, position: m.p.position, ...(m.must ? { must: true as const } : {}) })),
      ...(waived.length ? { waived } : {}),
    })
    const open: Man[] = at.filter((m) => !kept.has(m)).map((m) => ({ p: m.p, teamId: t.id, big: m.big, worth: this.worth(m.p), row: this.rowOf(m.p, t.id) }))
    this.byClub.set(t.id as string, open)
    for (const m of open) this.men.set(m.row.id, m)
  }

  /** His cap hit with the new club: up there a farm deal pays the league minimum (contracts.ts, onNhlSideOfDeal). */
  private hit(p: Player): number { return p.contract.salary >= this.pay0.signed ? p.contract.salary : this.pay0.min }

  /** What a man is worth to a club that starts from nothing: half what he does this winter, half what he can be moved for. */
  private worth(p: Player): number { return 0.55 * onIceValue(p) + 0.45 * playerValue(p) - 0.35 * contractBurden(p) }

  private rowOf(p: Player, teamId: TeamId): ExpansionRow {
    const now = ratedOverall(p)
    // The scouts' read of a young man: right on average, wrong man by man.
    const miss = p.age >= 25 ? 0 : new Rng(deriveSeed(this.seed, 0xe4a0, 2, hash(p.id as string))).normal(0, 3.5)
    const last = [...(p.careerHistory ?? [])].sort((a, b) => b.year - a.year || b.gamesPlayed - a.gamesPlayed)[0]
    return {
      id: p.id as string, teamId: teamId as string, name: p.name, position: p.position, age: p.age, stars: overallToStars(now), rank: 0,
      ...(p.age < 25 ? { ceiling: overallToStars(Math.max(now, Math.min(97, ratedPotential(p) + miss))) } : {}),
      salary: this.hit(p), years: p.contract.yearsRemaining,
      ...(last ? { last: { league: last.league, gp: last.gamesPlayed, g: last.goals, a: last.assists, ...(p.position === 'G' ? { w: last.wins, ga: last.goalsAgainst } : {}) } } : {}),
    }
  }

  /* ── the phone ── */

  /** Clubs that would sooner pay than lose the man at the top of their list, or that want a contract gone. */
  private ring(): void {
    const year = this.data.league.season.year
    const calls: Array<{ o: ExpansionOffer; most: number; pull: number }> = []
    this.clubs.forEach((id, i) => {
      const t = this.data.teams.get(id)!
      const open = this.byClub.get(id as string)!
      const lens = this.lens(t)
      const mood = new Rng(deriveSeed(this.seed, 0xe4a0, 3, i)).next()
      const make = (kind: 'leave' | 'take', m: Man, loss: number): void => {
        const picks = this.pay(id, loss * PAYS, year, true)
        if (picks.length === 0) return
        calls.push({ o: { id: `o${i}`, teamId: id as string, kind, playerId: m.row.id, picks, state: 'open' }, most: loss * PAYS_MOST, pull: loss * (0.4 + mood) })
      }
      const [a, b] = open
      if (a && b) {
        const loss = clubPlayerValue(a.p, lens) - Math.max(0, clubPlayerValue(b.p, lens))
        if (loss > 0 && mood < 0.7) { make('leave', a, loss); return }
      }
      const tight = t.finances.capUsed > t.finances.salaryCap * 0.93
      const heavy = [...open].filter((m) => m.p.contract.yearsRemaining >= 2 && contractBurden(m.p) >= 6).sort((x, y) => contractBurden(y.p) - contractBurden(x.p))[0]
      if (heavy && tight) make('take', heavy, contractBurden(heavy.p))
    })
    for (const c of calls.sort((a, b) => b.pull - a.pull).slice(0, OFFERS_MOST)) {
      if (this.firsts.size < FIRSTS_MOST && this.pay(asTeamId(c.o.teamId), c.most, year, true).some((r) => r.round === 1)) this.firsts.add(c.o.teamId)
      else c.o.picks = this.pay(asTeamId(c.o.teamId), (c.most * PAYS) / PAYS_MOST, year)
      this.offers.push(c.o)
      this.limit.set(c.o.id, c.most)
    }
  }

  private pickWorth(id: TeamId, r: PickRef, year: number): number {
    return pickValue({ year: r.year, round: r.round, originalTeamId: id, ownerTeamId: id }, { year: year + 1 })
  }
  /** The dearest one or two of a club's own picks that come to no more than this. */
  private pay(id: TeamId, budget: number, year: number, first = this.firsts.has(id as string)): PickRef[] {
    const own: PickRef[] = [this.firstPicks, this.firstPicks + 1].flatMap((y) => (first ? [1, 2, 3, 4, 5] : [2, 3, 4, 5]).map((round) => ({ year: y, round })))
    let best: PickRef[] = [], top = 0
    const look = (refs: PickRef[]): void => {
      if (refs.length > 1 && refs.every((r) => r.round === 1)) return // nobody pays two first-rounders for one name on a list
      const v = refs.reduce((s, r) => s + this.pickWorth(id, r, year), 0)
      if (v <= budget && v > top + 0.01) { best = refs; top = v }
    }
    own.forEach((a, i) => { look([a]); for (const b of own.slice(i + 1)) look([a, b]) })
    return best
  }

  private deal(teamId: string): ExpansionOffer | undefined { return this.offers.find((o) => o.teamId === teamId && o.state === 'agreed') }

  /** Why the man can't be taken now; null when he can. */
  private refusal(m: Man | undefined): ExpansionRefusal | null {
    if (!m) return 'gone'
    const d = this.deal(m.teamId as string)
    return d && (d.kind === 'leave') === (d.playerId === m.row.id) ? 'agreed' : null
  }

  /* ── what the staff would do ── */

  private tally(picks: ReadonlyMap<string, string>): { F: number; D: number; G: number; C: number; W: number; cap: number } {
    const n = { F: 0, D: 0, G: 0, C: 0, W: 0, cap: 0 }
    for (const id of picks.values()) { const m = this.men.get(id)!; n[groupOf(m.p.position)]++; if (m.p.position === 'C' || m.p.position === 'W') n[m.p.position]++; n.cap += m.row.salary }
    return n
  }
  /** `strict` weighs the money rules harder, for a list the first search leaves just outside them. */
  private score(picks: ReadonlyMap<string, string>, strict: number): number {
    const n = this.tally(picks), dollar = (40 * strict) / 1e6
    let s = 0
    for (const id of picks.values()) s += this.men.get(id)!.worth
    for (const g of ['F', 'D', 'G'] as const) s -= 400 * Math.max(0, EXPANSION_MIN[g] - n[g]) + 60 * Math.max(0, n[g] - MOST[g])
    for (const g of ['C', 'W'] as const) s -= 200 * Math.max(0, DRESSED[g] - n[g])
    return s - dollar * Math.max(0, n.cap - this.cap) - dollar * Math.max(0, this.cap * EXPANSION_FLOOR - n.cap)
  }
  /** Every open club filled in, the GM's own choices left alone: the best man of each, then single swaps while any helps. */
  private filled(): Map<string, string> {
    const out = new Map(this.picks)
    const free = this.clubs.map((c) => c as string).filter((c) => !out.has(c))
    const can = new Map(free.map((c) => [c, this.byClub.get(c)!.filter((m) => !this.refusal(m)).slice(0, 40)]))
    for (const c of free) { const m = can.get(c)![0]; if (m) out.set(c, m.row.id) }
    for (const strict of [1, 5, 25]) {
      for (let pass = 0, now = this.score(out, strict); pass < 120; pass++) {
        let best: { c: string; id: string; s: number } | null = null
        for (const c of free) {
          const was = out.get(c)
          if (was === undefined) continue
          for (const m of can.get(c)!) {
            if (m.row.id === was) continue
            out.set(c, m.row.id)
            const s = this.score(out, strict)
            if (s > now + 1e-6 && (!best || s > best.s)) best = { c, id: m.row.id, s }
          }
          out.set(c, was)
        }
        if (!best) break
        out.set(best.c, best.id)
        now = best.s
      }
      const cap = this.tally(out).cap
      if (cap <= this.cap && cap >= this.cap * EXPANSION_FLOOR) break
    }
    return out
  }

  /* ── the GM ── */

  act(a: ExpansionAct): { ok: boolean; message?: ExpansionRefusal } {
    switch (a.kind) {
      case 'take': {
        const m = this.men.get(a.id)
        const no = this.refusal(m)
        if (no) return { ok: false, message: no }
        this.picks.set(m!.teamId as string, a.id)
        return { ok: true }
      }
      case 'clear': {
        if (this.deal(a.teamId)?.kind === 'take') return { ok: false, message: 'agreed' }
        this.picks.delete(a.teamId)
        return { ok: true }
      }
      case 'rest':
        for (const [c, id] of this.filled()) this.picks.set(c, id)
        return { ok: true }
      case 'reset':
        for (const c of [...this.picks.keys()]) if (this.deal(c)?.kind !== 'take') this.picks.delete(c)
        return { ok: true }
      case 'offer': return this.answer(a.id, a.answer)
    }
  }

  private answer(id: string, how: 'accept' | 'more' | 'decline' | 'undo'): { ok: boolean; message?: ExpansionRefusal } {
    const o = this.offers.find((x) => x.id === id)
    if (!o) return { ok: false, message: 'gone' }
    if (how === 'undo') {
      if (o.state === 'agreed' && o.kind === 'take') this.picks.delete(o.teamId)
      o.state = 'open'
    } else if (how === 'decline') {
      if (o.state === 'open') o.state = 'declined'
    } else if (o.state !== 'open') return { ok: false, message: 'gone' }
    else if (how === 'accept') {
      o.state = 'agreed'
      if (o.kind === 'take') this.picks.set(o.teamId, o.playerId)
      else if (this.picks.get(o.teamId) === o.playerId) this.picks.delete(o.teamId)
    } else if (!o.asked) {
      const year = this.data.league.season.year
      const up = this.pay(asTeamId(o.teamId), this.limit.get(o.id)!, year)
      const worth = (l: PickRef[]): number => l.reduce((s, r) => s + this.pickWorth(asTeamId(o.teamId), r, year), 0)
      if (worth(up) > worth(o.picks) * 1.08) { o.picks = up; o.asked = 'raised' } else o.asked = 'firm'
    }
    return { ok: true }
  }

  /** Names this board and its phone calls, so a database changed since is noticed. */
  private boardKey(): string {
    return hash(`${this.seed}|${this.firstPicks}|${this.cap}|${[...this.men.values()].map((m) => `${m.row.id}:${m.row.teamId}:${m.row.rank}:${m.row.salary}`).join()}|${[...this.limit].map(([id, most]) => `${id}:${Math.round(most * 100)}`).join()}`).toString(36)
  }

  /** Do again what the GM had done in a draft he left. False when this is not that board. */
  resume(r: ExpansionResume): boolean {
    if (r.board !== this.boardKey()) return false
    for (const o of r.offers) {
      if (o.asked && !this.answer(o.id, 'more').ok) return false
      if (o.state !== 'open' && !this.answer(o.id, o.state === 'agreed' ? 'accept' : 'decline').ok) return false
    }
    return r.picks.every((id) => this.act({ kind: 'take', id }).ok)
  }

  /** Who starts where: 13 forwards, eight defencemen and two goalies with the big club, the best first; the rest report to the farm. */
  private split(taken: readonly Man[]): { big: Player[]; down: Player[] } {
    const now = [...taken].sort((a, b) => ratedOverall(b.p) - ratedOverall(a.p) || (a.row.id < b.row.id ? -1 : 1))
    const seats = { ...DRESSED, D: 8, G: 2 }
    const big: Player[] = [], left: Player[] = []
    for (const m of now) if (seats[m.p.position] > 0) { seats[m.p.position]--; big.push(m.p) } else left.push(m.p)
    const down = left.filter((p) => { const up = p.position !== 'D' && p.position !== 'G' && big.length < 23; if (up) big.push(p); return !up })
    return { big, down }
  }
  private morning(): ExpansionDraftView['morning'] {
    const { big, down } = this.split([...this.picks.values()].map((id) => this.men.get(id)!))
    const used = big.reduce((s, p) => s + this.hit(p), 0)
    return { used, room: this.cap - used, big: big.length, farm: down.length }
  }

  private open(): ExpansionDraftView['open'] {
    const n = this.tally(this.picks)
    const out: ExpansionDraftView['open'] = []
    if (this.clubs.some((c) => !this.picks.has(c as string) && this.byClub.get(c as string)!.length > 0)) out.push('clubs')
    for (const g of ['F', 'D', 'G'] as const) if (n[g] < this.min[g]) out.push(g)
    if (n.cap > this.cap) out.push('over')
    if (n.cap < this.cap * EXPANSION_FLOOR && this.clubs.length >= 24) out.push('floor')
    return out
  }
  /** A small league can't fill 26 places one man a club. */
  private get min(): { F: number; D: number; G: number } {
    const n = this.clubs.length
    return n >= 26 ? { ...EXPANSION_MIN } : { F: Math.floor(n * 0.5), D: Math.floor(n * 0.3), G: n >= 10 ? 2 : 1 }
  }

  view(withBoard = false): ExpansionDraftView {
    const n = this.tally(this.picks)
    return {
      ...(withBoard ? { board: [...this.men.values()].map((m) => m.row).sort((a, b) => a.rank - b.rank), boardKey: this.boardKey(), lists: this.lists } : {}),
      team: { teamId: this.team.id as string, name: this.team.name, abbr: this.team.abbreviation },
      picks: Object.fromEntries(this.picks), offers: this.offers.map((o) => ({ ...o, picks: [...o.picks] })),
      count: { F: n.F, D: n.D, G: n.G }, min: this.min, capUsed: n.cap, cap: this.cap, floor: Math.round(this.cap * EXPANSION_FLOOR), morning: this.morning(),
      open: this.open(), advice: Object.fromEntries([...this.filled()].filter(([c]) => !this.picks.has(c))),
    }
  }

  /* ── into the league ── */

  /** The men change clubs, the farm signs its bodies, and the record is written. Refuses a list that breaks a rule. */
  finish(): ExpansionRecord {
    if (this.finished) throw new Error('expansion draft: already finished')
    const open = this.open()
    if (open.length > 0) throw new Error(`expansion draft: the list is not finished (${open.join(', ')})`)
    this.finished = true
    const { data } = this
    const taken = [...this.picks.values()].map((id) => this.men.get(id)!)
    const farm = data.teams.get(this.team.affiliateId!)!
    const from = new Map<string, Team>()
    const pull = (p: Player, t: Team | undefined): void => {
      if (!t || !t.roster.includes(p.id)) return
      t.roster = t.roster.filter((x) => x !== p.id)
      if (t.captainId === p.id) delete t.captainId
      if (t.alternateCaptainIds) t.alternateCaptainIds = t.alternateCaptainIds.filter((x) => x !== p.id)
      from.set(t.id as string, t)
    }
    for (const m of taken) {
      const t = data.teams.get(m.teamId)!
      pull(m.p, t)
      pull(m.p, t.affiliateId ? data.teams.get(t.affiliateId) : undefined)
    }
    const record: ExpansionRecord = {
      year: data.league.season.year, teamId: this.team.id as string, farmId: farm.id as string,
      picks: taken.sort((a, b) => a.row.rank - b.row.rank).map((m) => ({ fromTeamId: m.teamId as string, playerId: m.row.id, name: m.p.name, position: m.p.position, rank: m.row.rank })),
      deals: this.offers.filter((o) => o.state === 'agreed').map((o) => ({ teamId: o.teamId, kind: o.kind, playerId: o.playerId, name: this.men.get(o.playerId)!.p.name, picks: o.picks })),
      farm: [],
    }
    const { big, down } = this.split(taken)
    // Bodies for the farm: men the deepest farms can spare, one from each, nobody a club would miss.
    const need = { ...FARM }
    for (const p of down) need[p.position]--
    const farms = this.clubs.flatMap((id) => { const f = data.teams.get(data.teams.get(id)!.affiliateId ?? asTeamId('')); return f ? [{ owner: id, f }] : [] })
    const lent = new Set<string>()
    for (const g of ['G', 'D', 'C', 'W'] as const) {
      for (let round = 0; need[g] > 0 && round < 3; round++) {
        const can = farms.filter((x) => round > 0 || !lent.has(x.owner as string)).flatMap(({ owner, f }) => {
          const here = f.roster.map((id) => data.players.get(id)).filter((p): p is Player => !!p && p.position === g)
          if (here.length <= FARM[g] - (g === 'G' ? 0 : 1)) return []
          const spare = here.filter((p) => p.age >= 22 && !p.contract.entryLevel).sort((a, b) => onIceValue(a) - onIceValue(b) || (a.id < b.id ? -1 : 1))[Math.min(round + 1, here.length - 1)]
          return spare ? [{ owner, f, p: spare, deep: here.length }] : []
        }).sort((a, b) => b.deep - a.deep || ratedOverall(b.p) - ratedOverall(a.p) || ((a.p.id as string) < (b.p.id as string) ? -1 : 1))
        for (const c of can) {
          if (need[g] <= 0) break
          pull(c.p, c.f)
          down.push(c.p)
          lent.add(c.owner as string)
          record.farm.push({ fromTeamId: c.owner as string, playerId: c.p.id as string })
          need[g]--
        }
      }
    }
    seat(this.team, big, data.players)
    seat(farm, down, data.players)
    for (const t of from.values()) {
      const men = t.roster.map((id) => data.players.get(id)).filter((p): p is Player => !!p)
      lineUp(t, men, data.players)
      t.finances.capUsed = men.reduce((s, p) => s + p.contract.salary, 0)
    }
    data.league.expansion = record
    return record
  }
}

/** Lines for a changed roster: the plain depth chart, or what can be made of a roster short of a position. */
function lineUp(team: Team, men: Player[], players: Map<PlayerId, Player>): void {
  const n = (at: Position): number => men.filter((p) => p.position === at).length
  if (n('C') >= 4 && n('W') >= 8 && n('D') >= 6 && n('G') >= 1) team.lines = buildLines(men)
  else repairLines(team, players)
}

/** The men arrive: whatever the old club had them down as stays behind. */
function seat(team: Team, men: Player[], players: Map<PlayerId, Player>): void {
  team.roster = men.map((p) => p.id)
  const starter = men.filter((p) => p.position === 'G').sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]
  for (const p of men) {
    delete p.squadStatus
    delete p.lineRole
    delete p.tradeStatus
    delete p.ntcWaived
    delete p.contract.noTradeList
    delete p.contract.retainedByOthers
    delete p.rightsTeamId
    delete p.juniorReturnTeamId
    delete (p as { jerseyNumber?: number }).jerseyNumber
    if (p.position === 'G') p.role = p === starter ? 'starter' : 'backup'
  }
  team.finances.capUsed = men.reduce((s, p) => s + p.contract.salary, 0)
  lineUp(team, men, players)
}
