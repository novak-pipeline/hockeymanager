/**
 * THE FANTASY DRAFT (docs/LEAGUE-MODES.md §2): every professional in the loaded database goes into one pool and the
 * clubs are drafted from nothing before the career starts. Works on `LeagueData` ahead of `new Career`, so scouting,
 * the room, the odds and the owner's mandate are all built from the drafted clubs and never know another roster.
 *
 * The GM picks on the clock in a snake; the other clubs pick on value over a replacement at the position, a horizon
 * that fits their plan (win now, balanced, youth), what they still need, what the man costs and the room left under
 * the cap. When the rounds on the clock are done the staffs carry on by the same rules until every club holds 23 men
 * and a full farm. No club can end short: a pick that would leave too little money for a legal roster is refused.
 *
 * Every draw comes from this file's own seed stream. The same league, club, settings and picks give the same draft,
 * which is how an unfinished one is resumed: it is replayed from the GM's picks.
 */
import type { Contract, Player, PlayerId, Position, Team, TeamId } from '@domain'
import type { LeagueData } from '@data/generate'
import { buildLines } from '@data/generate'
import { editionMinSalary } from '@data/leagueRules'
import { overallToStars, ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { Rng, deriveSeed } from '@engine/shared/rng'

export interface FantasySettings {
  /** Rounds the GM picks himself; the staffs fill the rest of every organisation. */
  rounds: 10 | 15 | 20 | 23
  /** 'kept': every man brings the deal he has. 'even': all deals are written again, the best man the best paid. */
  contracts: 'kept' | 'even'
  /** Unsigned draft picks (junior, college, Europe): in the pool, or left with the club that holds them. */
  prospects: 'pool' | 'stay'
  /** The clubs' first-round picks of the next open entry draft: on the board, or left where they are. */
  picks: 'pool' | 'stay'
  /** Where the GM picks in round one. */
  slot: 'random' | 'first' | 'last'
}

export const DEFAULT_FANTASY: FantasySettings = { rounds: 23, contracts: 'kept', prospects: 'pool', picks: 'stay', slot: 'random' }
export const FANTASY_CHOICES = {
  rounds: [10, 15, 20, 23],
  contracts: ['kept', 'even'],
  prospects: ['pool', 'stay'],
  picks: ['stay', 'pool'],
  slot: ['random', 'first', 'last'],
} as const satisfies { [K in keyof FantasySettings]: ReadonlyArray<FantasySettings[K]> }

export function cleanFantasy(raw: unknown): FantasySettings {
  const out: Record<string, unknown> = { ...DEFAULT_FANTASY }
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(FANTASY_CHOICES) as Array<keyof FantasySettings>) {
      const v = (raw as Record<string, unknown>)[k]
      if ((FANTASY_CHOICES[k] as readonly unknown[]).includes(v)) out[k] = v
    }
  }
  return out as unknown as FantasySettings
}

export type FantasyPlan = 'winNow' | 'balanced' | 'youth'
const PLANS: Record<FantasyPlan, { years: number; keep: number; pick: number }> = {
  winNow: { years: 3, keep: 0.62, pick: 0.45 },
  balanced: { years: 5, keep: 0.78, pick: 1 },
  youth: { years: 7, keep: 0.88, pick: 1.35 },
}

/** One line of the big board. Never carries a raw rating: stars, like every other screen. */
export interface FantasyRow {
  id: string
  kind: 'pro' | 'prospect' | 'pick'
  name: string
  /** Absent on a draft pick. */
  position?: Position
  age?: number
  stars?: number
  /** What he could become, as the scouts read him (a read, so it can miss). Under 25 only. */
  ceiling?: number
  salary?: number
  years?: number
  /** The club he belonged to, by its tag; a pick's own club. */
  from: string
  nationality?: string
  /** His last season on file: games, goals, assists; a goalie's games, wins, goals against. */
  last?: { league: string; gp: number; g: number; a: number; w?: number; ga?: number }
  /** Place on the public big board, 1 = best. */
  rank: number
}

export interface FantasyPick {
  overall: number
  round: number
  teamId: string
  id: string
  /** Made by the staff after the rounds on the clock. */
  staff?: boolean
}

export interface FantasyDraftView {
  /** The whole board. Sent once, with the first view. */
  /** Names the board, for a resume (FantasyResume). Comes with it. */
  pool?: string
  board?: FantasyRow[]
  settings: FantasySettings
  clubs: Array<{ teamId: string; name: string; abbr: string; plan?: FantasyPlan }>
  /** Round-one order; even rounds run backwards. */
  order: string[]
  userTeamId: string
  picks: FantasyPick[]
  onClock: { teamId: string; overall: number; round: number } | null
  /** Picks until the GM is up again (0 = now); null when he has no more. */
  untilMine: number | null
  queue: string[]
  mine: {
    ids: string[]
    capUsed: number
    cap: number
    /** The most he may spend on one man now and still fill a legal roster. */
    mostForOne: number
    needs: { F: number; D: number; G: number }
  }
  /** What his own staff would do now: the man and why. */
  advice: { id: string; why: FantasyWhy } | null
  done: boolean
}
/** An unfinished draft as it is kept: the engine is played again from the seed up to here. */
export interface FantasyResume {
  /** FantasyDraftView.pool of the draft that was left. */
  pool: string
  /** Picks made by the whole league. */
  made: number
  /** The GM's own, in order. */
  mine: string[]
  queue: string[]
}

export type FantasyRefusal = 'gone' | 'full' | 'goalies' | 'shape' | 'money' | 'notUp'
export type FantasyWhy = 'best' | 'goalie' | 'need' | 'value' | 'youth'

export type FantasyAct =
  | { kind: 'pick'; id: string }
  | { kind: 'queue'; ids: string[] }
  /** One pick by whoever is up. */
  | { kind: 'one' }
  | { kind: 'toMe' }
  /** The staff picks for the GM: the first man left in his queue, else their own choice. */
  | { kind: 'auto' }
  /** Queue and staff take every pick he has left. */
  | { kind: 'rest' }

/** What stays in the save (League.fantasyDraft): enough for the papers to look back on. */
export interface FantasyRecord {
  year: number
  settings: FantasySettings
  picks: Array<{ overall: number; teamId: string; playerId: string; name: string; position: Position; rank: number }>
  /** Clubs by what they drafted, best first. */
  table: Array<{ teamId: string; worth: number }>
  /** Next open entry draft's first-rounders that changed hands: original club to new owner. */
  firsts?: Record<string, string>
  firstsYear?: number
  /** Set when the one-year look back has run. */
  lookedBack?: number
}

interface Item extends FantasyRow {
  player?: Player
  now: number
  /** Worth by plan, 0-100. */
  worth: Record<FantasyPlan, number>
  /** One season's worth, for pay and grading. */
  season: number
  price: number
  /** Dollars he costs over what he is worth a season, in millions (negative: a bargain). */
  over: number
  taken: boolean
}
interface Club {
  id: TeamId
  plan: FantasyPlan
  roster: Item[]
  farm: Item[]
  rights: Item[]
  spent: number
  worth: number
}

const ROSTER = 23
const MIN = { F: 12, D: 6, G: 2 } as const
const MIN_CENTRES = 4
const GOALIES_MOST = 4
/** What a man further down a club's chart is worth to it: he plays less. */
const DEPTH: Record<Position, readonly number[]> = {
  C: [1, 0.96, 0.8, 0.55, 0.28, 0.1],
  W: [1, 1, 0.95, 0.92, 0.75, 0.68, 0.5, 0.42, 0.25, 0.12],
  D: [1, 1, 0.92, 0.86, 0.66, 0.58, 0.3, 0.12],
  G: [0.85, 0.28, 0.03],
}
/** The man a club could have for nothing, by how many of the position the league dresses. */
const DRESSED: Record<Position, number> = { C: 4.5, W: 9, D: 7, G: 2 }
const POSITION_WEIGHT: Record<Position, number> = { C: 1.2, W: 0.92, D: 1, G: 0.8 }
/** How far a club's own plan moves it off the ordinary read of a man. The rest of it is what everybody sees. */
const PLAN_SHARE: Record<FantasyPlan, number> = { winNow: 0.6, balanced: 1, youth: 0.5 }
/** Share of the ceiling an average club's payroll comes to when every deal is written again. */
const EVEN_PAYROLL = 0.88
const group = (p: Position): 'F' | 'D' | 'G' => (p === 'G' ? 'G' : p === 'D' ? 'D' : 'F')

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** His rating `k` seasons from now, by age alone: up toward his ceiling to 25, down from 31. */
function ahead(now: number, ceiling: number, age: number, k: number): number {
  let o = now
  for (let i = 1; i <= k; i++) {
    const a = age + i
    if (a <= 26 && ceiling > o) o += (ceiling - o) * 0.3
    else if (a >= 36) o -= 2.2
    else if (a >= 31) o -= 1
  }
  return o
}

export class FantasyDraft {
  readonly settings: FantasySettings
  private readonly items = new Map<string, Item>()
  private readonly clubs = new Map<string, Club>()
  private readonly order: string[]
  private readonly picks: FantasyPick[] = []
  private queue: string[] = []
  private readonly minPay: number
  private readonly cap: number
  private finished = false
  constructor(private readonly data: LeagueData, private readonly userTeamId: TeamId, settings: unknown, private readonly seed: number) {
    this.settings = cleanFantasy(settings)
    const year = data.league.season.year
    this.minPay = Math.round(Math.max(editionMinSalary(year + 1), 0) * Math.min(1, this.capOf(data.league.teams[0]!) / 95_500_000))
    this.cap = Math.min(...data.league.teams.map((id) => this.capOf(id)))
    this.fillPool(year)

    const rng = new Rng(deriveSeed(seed, 0xfa47, 1))
    const order = rng.shuffle([...data.league.teams]) as TeamId[]
    if (this.settings.slot !== 'random') {
      order.splice(order.indexOf(userTeamId), 1)
      if (this.settings.slot === 'first') order.unshift(userTeamId)
      else order.push(userTeamId)
    }
    this.order = order as string[]
    for (const id of data.league.teams) {
      const r = rng.next()
      this.clubs.set(id as string, { id, plan: id === userTeamId ? 'balanced' : r < 0.34 ? 'winNow' : r < 0.76 ? 'balanced' : 'youth', roster: [], farm: [], rights: [], spent: 0, worth: 0 })
    }
  }

  /** Play a draft that was left back to where it stood. False when this is not the board it was drafted from. */
  resume(r: FantasyResume): boolean {
    if (r.pool !== this.poolKey()) return false
    const mine = [...r.mine]
    while (this.picks.length < Math.min(r.made, this.clockPicks)) {
      if (!this.userUp()) { this.stepOther(); continue }
      const id = mine.shift()
      if (id === undefined || this.refusal(this.userClub, id)) return false
      this.take(this.userClub, this.items.get(id)!)
    }
    this.act({ kind: 'queue', ids: r.queue })
    return true
  }

  /** Names the board: who is on it, in what order, at what price. */
  private poolKey(): string {
    return hash(`${this.seed}|${this.order.join()}|${[...this.items.values()].map((i) => `${i.id}:${i.price}`).join()}`).toString(36)
  }

  /** The real league's ceiling: a career with a bigger one keeps the difference as room, it does not draft it away. */
  private capOf(id: TeamId): number { return this.data.teams.get(id)!.finances.salaryCap / ((this.data.league.careerRules?.capSize ?? 100) / 100) }
  private get userClub(): Club { return this.clubs.get(this.userTeamId as string)! }

  /* ── the pool ── */

  private fillPool(year: number): void {
    const { data } = this
    const n = data.league.teams.length
    const pros: Array<{ p: Player; from: string }> = []
    const proIds = new Set<string>()
    for (const tid of data.league.teams) {
      const t = data.teams.get(tid)!
      for (const id of [...t.roster, ...(t.affiliateId ? data.teams.get(t.affiliateId)?.roster ?? [] : [])]) {
        const p = data.players.get(id)
        if (!p || proIds.has(id as string)) continue
        proIds.add(id as string)
        pros.push({ p, from: t.abbreviation })
      }
    }
    // The last man the league dresses at each position: what a club could have for nothing.
    const free = {} as Record<Position, number>
    for (const pos of ['C', 'W', 'D', 'G'] as const) {
      const at = pros.filter((x) => x.p.position === pos).map((x) => ratedOverall(x.p)).sort((a, b) => b - a)
      free[pos] = (at[Math.min(at.length - 1, Math.round(DRESSED[pos] * n))] ?? 50) - 1
    }
    const season = (o: number, pos: Position): number => Math.pow(Math.max(0, o - free[pos]), 1.45) * POSITION_WEIGHT[pos]
    const over = (o: number, ceiling: number, age: number, pos: Position, plan: FantasyPlan): number => {
      const { years, keep } = PLANS[plan]
      let v = 0
      for (let k = 0; k < years && age + k <= 41; k++) v += Math.pow(keep, k) * season(ahead(o, ceiling, age, k), pos)
      return v
    }
    const make = (p: Player, from: string, kind: 'pro' | 'prospect'): Item => {
      const now = ratedOverall(p)
      // The scouts' read of a young man's ceiling: right on average, wrong man by man.
      const miss = p.age >= 25 ? 0 : new Rng(deriveSeed(this.seed, 0xfa47, 2, hash(p.id as string))).normal(0, kind === 'prospect' ? 5.5 : 3.5)
      const ceiling = p.age >= 25 ? now : Math.max(now, Math.min(97, ratedPotential(p) + miss))
      // An unsigned kid may never get there, and he helps nobody this winter.
      const odds = kind === 'prospect' ? 0.62 : 1
      const last = [...(p.careerHistory ?? [])].sort((a, b) => b.year - a.year || b.gamesPlayed - a.gamesPlayed)[0]
      return {
        id: p.id as string, kind, name: p.name, position: p.position, age: p.age, from, player: p, now, taken: false, rank: 0,
        stars: overallToStars(now), ...(p.age < 25 ? { ceiling: overallToStars(ceiling) } : {}),
        ...(p.nationality ? { nationality: p.nationality } : {}),
        ...(last ? { last: { league: last.league, gp: last.gamesPlayed, g: last.goals, a: last.assists, ...(p.position === 'G' ? { w: last.wins, ga: last.goalsAgainst } : {}) } } : {}),
        season: season(now, p.position), price: 0, over: 0,
        worth: {
          winNow: odds * over(now, ceiling, p.age, p.position, 'winNow'),
          balanced: odds * over(now, ceiling, p.age, p.position, 'balanced'),
          youth: odds * over(now, ceiling, p.age, p.position, 'youth'),
        },
      }
    }
    const list = pros.map(({ p, from }) => make(p, from, 'pro'))

    // What the league pays its men now, dealt out by what they are worth now: a fair wage with no curve of its own.
    const settled = list.filter((i) => !this.onEntryDeal(i.player!))
    const wages = settled.map((i) => i.player!.contract.salary).sort((a, b) => b - a)
    if (this.settings.contracts === 'even') {
      // The men who will fill the big clubs share what those clubs can pay; the money above the minimum is scaled.
      const seats = Math.min(wages.length, n * ROSTER)
      const paid = wages.slice(0, seats).reduce((t, w) => t + Math.max(0, w - this.minPay), 0)
      const k = paid > 0 ? Math.max(0, n * (EVEN_PAYROLL * this.cap - ROSTER * this.minPay)) / paid : 1
      for (let w = 0; w < seats; w++) if (wages[w]! > this.minPay) wages[w] = Math.round((this.minPay + Math.min(0.17 * this.cap, (wages[w]! - this.minPay) * k)) / 25_000) * 25_000
    }
    const ranked = [...settled].sort((a, b) => b.season - a.season || b.now - a.now || (a.id < b.id ? -1 : 1))
    const fair = new Map(ranked.map((i, k) => [i.id, wages[k]!]))
    for (const i of list) {
      const p = i.player!
      if (this.settings.contracts === 'even' && fair.has(i.id)) p.contract = this.freshDeal(p, fair.get(i.id)!, year)
      const c = p.contract
      c.expiryYear = year + 1 + c.yearsRemaining
      i.salary = c.salary
      i.years = c.yearsRemaining
      i.price = Math.max(this.minPay, c.salary)
      i.over = fair.has(i.id) ? ((c.salary - fair.get(i.id)!) / 1e6) * (Math.min(4, Math.max(1, c.yearsRemaining)) / 2.5) : 0
    }
    if (this.settings.prospects === 'pool') {
      const abbr = new Map(data.league.teams.map((id) => [id as string, data.teams.get(id)!.abbreviation]))
      for (const p of data.players.values()) {
        if (!p.rightsTeamId || proIds.has(p.id as string) || !abbr.has(p.rightsTeamId as string)) continue
        list.push(make(p, abbr.get(p.rightsTeamId as string)!, 'prospect'))
      }
    }
    for (const plan of Object.keys(PLANS) as FantasyPlan[]) {
      const top = Math.max(...list.map((i) => i.worth[plan]), 1)
      for (const i of list) i.worth[plan] = (100 * i.worth[plan]) / top
    }
    for (const plan of ['winNow', 'youth'] as const) for (const i of list) i.worth[plan] = PLAN_SHARE[plan] * i.worth[plan] + (1 - PLAN_SHARE[plan]) * i.worth.balanced
    if (this.settings.picks === 'pool') {
      // A first-rounder two summers out is worth about what the last man of the fourth round is.
      const at = list.map((i) => i.worth.balanced).sort((a, b) => b - a)[n * 4] ?? 10
      for (const tid of data.league.teams) {
        const t = data.teams.get(tid)!
        list.push({
          id: `pick:${tid}`, kind: 'pick', name: t.name, from: t.abbreviation, now: 0, season: 0, price: 0, over: 0, taken: false, rank: 0,
          worth: { winNow: at * PLANS.winNow.pick, balanced: at, youth: at * PLANS.youth.pick },
        })
      }
    }
    list.sort((a, b) => b.worth.balanced - a.worth.balanced || b.now - a.now || (a.id < b.id ? -1 : 1))
    list.forEach((i, k) => { i.rank = k + 1; this.items.set(i.id, i) })
  }

  /** A young man on his first deal keeps it either way: nobody writes him a better one before it is up. */
  private onEntryDeal(p: Player): boolean {
    return !!p.contract.entryLevel || (p.age <= 22 && p.contract.salary <= 1_500_000)
  }

  private freshDeal(p: Player, salary: number, year: number): Contract {
    const roll = hash(`${this.seed}:${p.id as string}`) % 3
    const base = p.age <= 24 ? 2 : p.age <= 28 ? 3 : p.age <= 32 ? 2 : 1
    const years = Math.min(p.age >= 35 ? 2 : 5, base + roll)
    const c: Contract = { salary, yearsRemaining: years, expiryYear: year + 1 + years, noTradeClause: p.contract.noTradeClause, twoWay: salary < 1_100_000, termYears: years }
    if (p.contract.clause) c.clause = p.contract.clause
    return c
  }

  /* ── the clock ── */

  private get clockPicks(): number { return this.settings.rounds * this.order.length }
  private clubAt(n: number): string {
    const size = this.order.length
    const round = Math.floor(n / size)
    const k = n % size
    return this.order[round % 2 === 0 ? k : size - 1 - k]!
  }
  private userUp(): boolean { return this.picks.length < this.clockPicks && this.clubAt(this.picks.length) === (this.userTeamId as string) }

  private count(c: Club, g: 'F' | 'D' | 'G'): number { return c.roster.filter((i) => group(i.position!) === g).length }
  private short(c: Club): { F: number; D: number; G: number } {
    return { F: Math.max(0, MIN.F - this.count(c, 'F')), D: Math.max(0, MIN.D - this.count(c, 'D')), G: Math.max(0, MIN.G - this.count(c, 'G')) }
  }
  /** The most one more man may cost and still leave the money for a legal roster at close to the minimum. */
  private mostForOne(c: Club): number {
    const left = Math.max(0, ROSTER - c.roster.length - 1)
    return Math.min(this.cap, this.capOf(c.id)) - c.spent - left * this.minPay * 1.15
  }

  /** Why this club may not take him; null when it may. */
  private refusal(c: Club, id: string): Exclude<FantasyRefusal, 'notUp'> | null {
    const i = this.items.get(id)
    if (!i || i.taken) return 'gone'
    if (i.kind !== 'pro') return null
    if (c.roster.length >= ROSTER) return 'full'
    const g = group(i.position!)
    if (g === 'G' && this.count(c, 'G') >= GOALIES_MOST) return 'goalies'
    const s = this.short(c)
    if (s.F + s.D + s.G - (s[g] > 0 ? 1 : 0) > ROSTER - c.roster.length - 1) return 'shape'
    return i.price > this.mostForOne(c) ? 'money' : null
  }

  private take(c: Club, i: Item, staff = false): void {
    i.taken = true
    c.worth += i.worth.balanced
    if (i.kind === 'pro') { c.roster.push(i); c.spent += i.price } else c.rights.push(i)
    const overall = this.picks.length + 1
    this.picks.push({ overall, round: Math.ceil(overall / this.order.length), teamId: c.id as string, id: i.id, ...(staff ? { staff: true } : {}) })
    this.queue = this.queue.filter((q) => q !== i.id)
  }

  /** What a club makes of a man on this pick. */
  private want(c: Club, i: Item): number {
    let v = i.worth[c.plan]
    if (i.position && i.kind === 'pro') {
      const at = c.roster.filter((r) => r.position === i.position && r.now >= i.now).length
      const have = c.roster.filter((r) => r.position === i.position).length
      // Better men already ahead of him: he plays down the chart. Worse ones: he pushes them down, most of his worth holds.
      const chart = DEPTH[i.position]
      v *= 0.75 * (chart[at] ?? 0.04) + 0.25 * (chart[have] ?? 0.04)
      // Nobody waits forever for a goalie.
      if (i.position === 'G' && have === 0) v *= 1 + 0.07 * Math.max(0, c.roster.length - 4)
      v -= i.over * 2.1
    } else {
      // A kid who can't play yet, or a pick: each one leaves a roster spot to fill later and cheaper.
      v *= Math.pow(0.72, c.rights.length)
    }
    // Two clubs never read a man quite alike.
    return v * (0.9 + 0.2 * ((hash(`${c.id as string}|${i.id}|${this.seed}`) % 1000) / 1000))
  }

  /** The club's own choice on this pick. */
  private choose(c: Club): Item {
    const left = ROSTER - c.roster.length - 1
    // Money kept back for the men still to come: about what the lower half of a roster costs.
    const saving = Math.min(this.cap, this.capOf(c.id)) - c.spent - left * this.minPay * 1.9
    const centres = c.roster.filter((r) => r.position === 'C').length
    const s = this.short(c)
    let best: Item | null = null
    let bestV = -Infinity
    for (const careful of [true, false]) {
      // The board runs in order of worth, so the men worth a look are near the top of each position's list.
      const looks: Record<string, number> = { C: 45, W: 60, D: 50, G: 30, kid: 40, pick: 8 }
      for (const i of this.items.values()) {
        if (i.taken || (c.roster.length >= ROSTER && i.kind === 'pro')) continue
        if (careful && i.price > saving && i.price > this.minPay * 1.15) continue
        const list = i.kind === 'pro' ? i.position! : i.kind === 'prospect' ? 'kid' : 'pick'
        if (looks[list]! <= 0) continue
        if (this.refusal(c, i.id)) continue
        if (i.kind === 'pro' && i.position === 'W' && MIN_CENTRES - centres >= left + 1 - s.D - s.G && MIN_CENTRES > centres) continue
        looks[list]!--
        const v = this.want(c, i)
        if (v > bestV) { bestV = v; best = i }
      }
      if (best) break
    }
    if (!best) throw new Error(`fantasy draft: nobody left for ${c.id as string}`)
    return best
  }

  private stepOther(): void {
    const c = this.clubs.get(this.clubAt(this.picks.length))!
    this.take(c, this.choose(c))
  }
  private toUser(): void { while (this.picks.length < this.clockPicks && !this.userUp()) this.stepOther() }
  private autoMine(): void {
    const c = this.userClub
    const q = this.queue.find((id) => !this.refusal(c, id))
    this.take(c, q ? this.items.get(q)! : this.choose(c))
  }

  act(a: FantasyAct): { ok: boolean; message?: FantasyRefusal } {
    switch (a.kind) {
      case 'queue':
        this.queue = [...new Set(a.ids)].filter((id) => this.items.get(id)?.taken === false)
        return { ok: true }
      case 'pick': {
        if (!this.userUp()) return { ok: false, message: 'notUp' }
        const no = this.refusal(this.userClub, a.id)
        if (no) return { ok: false, message: no }
        this.take(this.userClub, this.items.get(a.id)!)
        return { ok: true }
      }
      case 'one':
        if (this.picks.length < this.clockPicks) { if (this.userUp()) this.autoMine(); else this.stepOther() }
        return { ok: true }
      case 'toMe': this.toUser(); return { ok: true }
      case 'auto':
        if (!this.userUp()) return { ok: false, message: 'notUp' }
        this.autoMine()
        return { ok: true }
      case 'rest':
        while (this.picks.length < this.clockPicks) { if (this.userUp()) this.autoMine(); else this.stepOther() }
        return { ok: true }
    }
  }

  get done(): boolean { return this.picks.length >= this.clockPicks }

  view(withBoard = false): FantasyDraftView {
    const c = this.userClub
    const up = this.done ? null : this.clubAt(this.picks.length)
    let until: number | null = null
    for (let n = this.picks.length; n < this.clockPicks; n++) if (this.clubAt(n) === (this.userTeamId as string)) { until = n - this.picks.length; break }
    let advice: FantasyDraftView['advice'] = null
    if (!this.done && until !== null) {
      const i = this.choose(c)
      const s = this.short(c)
      const g = i.position ? group(i.position) : null
      const why: FantasyWhy = i.kind !== 'pro' || (i.age ?? 30) <= 22 ? 'youth' : g === 'G' ? 'goalie' : i.over < -1.5 ? 'value' : c.roster.length >= 6 && g && s[g] >= (g === 'D' ? 4 : 8) ? 'need' : 'best'
      advice = { id: i.id, why }
    }
    return {
      ...(withBoard ? { pool: this.poolKey(), board: [...this.items.values()].map(({ id, kind, name, position, age, stars, ceiling, salary, years, from, nationality, last, rank }) => ({
        id, kind, name, from, rank, ...(position ? { position } : {}), ...(age !== undefined ? { age } : {}), ...(stars !== undefined ? { stars } : {}), ...(ceiling !== undefined ? { ceiling } : {}),
        ...(salary !== undefined ? { salary } : {}), ...(years !== undefined ? { years } : {}), ...(nationality ? { nationality } : {}), ...(last ? { last } : {}),
      })) } : {}),
      settings: this.settings,
      clubs: this.data.league.teams.map((id) => { const t = this.data.teams.get(id)!; return { teamId: id as string, name: t.name, abbr: t.abbreviation } }),
      order: [...this.order],
      userTeamId: this.userTeamId as string,
      picks: this.picks.map((p) => ({ ...p })),
      onClock: up ? { teamId: up, overall: this.picks.length + 1, round: Math.floor(this.picks.length / this.order.length) + 1 } : null,
      untilMine: until,
      queue: [...this.queue],
      mine: { ids: [...c.roster, ...c.rights].map((i) => i.id), capUsed: c.spent, cap: this.capOf(c.id), mostForOne: Math.max(0, this.mostForOne(c)), needs: this.short(c) },
      advice,
      done: this.done,
    }
  }

  /* ── the staffs' rounds, and the league as drafted ── */

  /**
   * Fill every club, hand out what is left, and write the clubs into the league. Whoever nobody took is a free agent
   * (his old deal is off); returned so the career can open its market with them.
   */
  finish(): { record: FantasyRecord; freeAgents: PlayerId[] } {
    if (this.finished) throw new Error('fantasy draft: already finished')
    this.act({ kind: 'rest' })
    this.finished = true
    const { data } = this
    const n = this.order.length
    // 1. The big clubs, to 23.
    for (let turn = this.picks.length, idle = 0; idle < n * 2; turn++) {
      const c = this.clubs.get(this.clubAt(turn))!
      if (c.roster.length >= ROSTER) { idle++; continue }
      idle = 0
      const pool = this.items
      let best: Item | null = null
      let bestV = -Infinity
      for (const i of pool.values()) {
        if (i.taken || i.kind !== 'pro' || this.refusal(c, i.id)) continue
        const s = this.short(c)
        const must = s.F + s.D + s.G >= ROSTER - c.roster.length
        if (must && s[group(i.position!)] === 0) continue
        if (i.position === 'G' && this.count(c, 'G') >= 2) continue
        // Early in a roster the money is for the men still to come; the last seats take whoever fits best.
        if (i.price > this.minPay * 1.15 && i.price > (Math.min(this.cap, this.capOf(c.id)) - c.spent) / Math.max(1, (ROSTER - c.roster.length) * 0.45)) continue
        const v = this.want(c, i) + i.now * 0.02
        if (v > bestV) { bestV = v; best = i }
      }
      if (!best) best = [...pool.values()].filter((i) => !i.taken && i.kind === 'pro' && !this.refusal(c, i.id)).sort((a, b) => a.price - b.price || b.now - a.now)[0] ?? null
      if (!best) throw new Error(`fantasy draft: ${c.id as string} can't fill a legal roster`)
      this.take(c, best, true)
    }
    // 2. The farms: men on farm money, so their pay never sits on the big club's books. If those run short, the
    //    cheapest of the rest sign two-way deals to have a job.
    const cheap = (i: Item): boolean => (i.salary ?? 0) <= this.minPay * 1.2
    const pros = [...this.items.values()].filter((i) => !i.taken && i.kind === 'pro')
    const size = Math.max(20, Math.min(25, Math.floor(pros.length / n) - 2))
    for (const g of ['G', 'D', 'F'] as const) {
      const need = n * (g === 'G' ? 3 : g === 'D' ? Math.round(size * 0.33) : size - 3 - Math.round(size * 0.33))
      const here = pros.filter((i) => group(i.position!) === g)
      const short = need - here.filter(cheap).length
      if (short <= 0) continue
      for (const i of here.filter((x) => !cheap(x)).sort((a, b) => a.now - b.now || (a.id < b.id ? -1 : 1)).slice(0, short)) {
        i.player!.contract = { salary: this.minPay, minorSalary: Math.round(this.minPay * 0.25), yearsRemaining: 1, expiryYear: data.league.season.year + 2, noTradeClause: false, twoWay: true, termYears: 1 }
        i.salary = i.price = this.minPay
      }
    }
    const shape = { G: 2, D: Math.round(size * 0.33), F: 0 }
    shape.F = size - shape.G - shape.D
    // The third goalie an organisation needs when two are hurt, if there are enough to go round.
    if (pros.filter((i) => cheap(i) && i.position === 'G').length >= n * 3) { shape.G = 3; shape.F-- }
    const upside = (i: Item): number => i.worth.youth * 1.2 + i.now * 0.35
    const pools = { F: [] as Item[], D: [] as Item[], G: [] as Item[] }
    for (const i of pros.filter(cheap).sort((a, b) => upside(b) - upside(a) || (a.id < b.id ? -1 : 1))) pools[group(i.position!)].push(i)
    for (const g of ['G', 'D', 'F'] as const) {
      for (let r = 0; r < shape[g]; r++) {
        for (const id of r % 2 ? [...this.order] : [...this.order].reverse()) {
          const i = pools[g].shift()
          if (!i) break
          i.taken = true
          this.clubs.get(id)!.farm.push(i)
        }
      }
    }
    // 3. The kids nobody spent a pick on, round the table, the clubs with fewest first.
    const kids = [...this.items.values()].filter((i) => !i.taken && i.kind === 'prospect').sort((a, b) => b.worth.balanced - a.worth.balanced || (a.id < b.id ? -1 : 1))
    for (let r = 0; kids.length > 0; r++) {
      for (const id of r % 2 ? [...this.order] : [...this.order].reverse()) {
        const c = this.clubs.get(id)!
        const held = c.rights.filter((i) => i.kind === 'prospect').length
        if (held > r) continue
        const i = kids.shift()
        if (!i) break
        i.taken = true
        c.rights.push(i)
      }
    }

    // 4. Into the league.
    const year = data.league.season.year
    const firsts: Record<string, string> = {}
    for (const c of this.clubs.values()) {
      const big = data.teams.get(c.id)!
      const farm = big.affiliateId ? data.teams.get(big.affiliateId) : undefined
      this.seat(big, c.roster.map((i) => i.player!))
      if (farm) this.seat(farm, c.farm.map((i) => i.player!))
      big.finances.capUsed = c.spent
      delete big.finances.retained
      for (const i of c.rights) {
        if (i.kind === 'pick') firsts[i.id.slice(5)] = c.id as string
        else i.player!.rightsTeamId = c.id
      }
    }
    const freeAgents: PlayerId[] = []
    for (const i of this.items.values()) {
      if (i.taken || i.kind !== 'pro') continue
      i.player!.contract = { ...i.player!.contract, yearsRemaining: 0, expiryYear: year + 1, noTradeClause: false }
      delete i.player!.contract.clause
      freeAgents.push(i.player!.id)
    }
    const record: FantasyRecord = {
      year, settings: this.settings,
      picks: this.picks.filter((p) => !p.staff && !p.id.startsWith('pick:')).map((p) => ({ overall: p.overall, teamId: p.teamId, playerId: p.id, name: this.items.get(p.id)!.name, position: this.items.get(p.id)!.position!, rank: this.items.get(p.id)!.rank })),
      table: [...this.clubs.values()].map((c) => ({ teamId: c.id as string, worth: Math.round(this.clubWorth(c) * 10) / 10 })).sort((a, b) => b.worth - a.worth || (a.teamId < b.teamId ? -1 : 1)),
      ...(this.settings.picks === 'pool' ? { firsts, firstsYear: year + 2 } : {}),
    }
    data.league.fantasyDraft = record
    return { record, freeAgents }
  }

  /** A club's draft in one number: each man by where he plays, half this winter and half the years after. */
  private clubWorth(c: Club): number {
    let sum = 0
    for (const pos of ['C', 'W', 'D', 'G'] as const) {
      c.roster.filter((i) => i.position === pos).sort((a, b) => b.now - a.now).forEach((i, k) => { sum += (0.5 * i.worth.winNow + 0.5 * i.worth.balanced) * (DEPTH[pos][k] ?? 0.04) })
    }
    return sum + c.rights.reduce((s, i) => s + i.worth.balanced * 0.4, 0)
  }

  private seat(team: Team, men: Player[]): void {
    team.roster = men.map((p) => p.id)
    delete team.captainId
    delete team.alternateCaptainIds
    let starter: Player | null = null
    for (const p of men) {
      if (p.position === 'G' && (!starter || ratedOverall(p) > ratedOverall(starter))) starter = p
      // Whatever his old club had him down as, and whoever he had a list against, went with the old club.
      delete p.squadStatus
      delete p.lineRole
      delete p.tradeStatus
      delete p.contract.noTradeList
      delete p.contract.retainedByOthers
      delete p.rightsTeamId
      delete p.juniorReturnTeamId
    }
    for (const p of men) if (p.position === 'G') p.role = p === starter ? 'starter' : 'backup'
    if (men.filter((p) => p.position === 'C').length > 0 && men.filter((p) => p.position === 'W').length > 1 && starter) team.lines = buildLines(men)
  }
}
