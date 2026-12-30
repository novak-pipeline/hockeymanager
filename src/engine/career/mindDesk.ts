/**
 * The mind desk (docs/PLAYER-WANTS.md): gathers what each player could have seen, keeps his memory between looks, and
 * hands the one answer (engine/mind/mind.ts) to everything in the career that depends on it. The stored memory moves only
 * on the calendar and on events. Reading a man (a screen, an offer) works on a copy brought up to today, so looking at
 * somebody never changes him.
 */
import { asPlayerId, asTeamId, type Competition, type MoraleMemoryKind, type Player, type PlayerId, type Team, type TeamId } from '@domain'
import { askTerms, atDealStart, clauseEligible, rightsWhenUp } from '@engine/league/contracts'
import { friendsOf } from '@engine/league/moodSpread'
import type { LockerRoomState } from '@engine/league/lockerRoom'
import { ratedOverall } from '@engine/ratings/composites'
import { fromAround } from '@data/placeCoords'
import type { ClubSeasonRow } from '@engine/story/clubStatus'
import {
  callsFor, consents, moveLooks,
  freshMemo, happened, look, think, traitsOf, type ClubLook, type EventKind, type Mind, type MindFacts, type MindMemo,
} from '@engine/mind/mind'

export interface MindHost {
  year: number
  today: string
  phase: 'regularSeason' | 'playoffs' | 'offseason'
  /** The contracts have rolled over: a man with no years left is out of contract. */
  rolled: boolean
  stage?: string
  userTeamId: TeamId
  clubs: readonly TeamId[]
  teams: ReadonlyMap<TeamId, Team>
  players: ReadonlyMap<PlayerId, Player>
  ranks: () => Map<string, number>
  /** 0 (last) to 1 (first) in the table, or null before anybody has played enough. */
  tableShare: (id: TeamId) => number | null
  posture: (id: TeamId, ranks: Map<string, number>) => 'contend' | 'retool' | 'rebuild'
  seasons: () => Map<string, ClubSeasonRow[]>
  rooms: ReadonlyMap<TeamId, LockerRoomState>
  /** This season's games and points so far; a goalie's points are 0. */
  line: (id: PlayerId) => { gp: number; pts: number }
  teamGames: (id: TeamId) => number
  losing: (id: TeamId) => number
  draftedBy: (id: string) => string | undefined
  cups: (id: string) => number
  promise: (id: string) => { text: string; due: string } | undefined
  promisesOut: () => number
  retiring: (id: string) => boolean
  homeOffer: (p: Player) => { team: Team; competition: Competition } | null
  /** The man behind the GM's bench. */
  coachId: string
  historyLabel: string
  cap: number
}

export interface MindState {
  v: 1
  men: Record<string, MindMemo>
  rosters: Record<string, string[]>
  /** The man behind the GM's bench, and the day he took over when that happened on the GM's watch. */
  coach?: { id: string; club: string; on?: number }
  /** The season of the staff's January note, and the change alerts sent this season. */
  noted?: number
  alerts?: { year: number; ids: string[] }
  /** Men of other clubs who have asked theirs for a trade: the season, and the club asked. */
  asked?: Record<string, { year: number; t: string }>
}
export const emptyMinds = (): MindState => ({ v: 1, men: {}, rosters: {} })

export const dayNumber = (iso: string): number => Math.floor(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) / 86_400_000)

/** What the mood desk already writes down (moraleMemory.ts), as events of the mind. */
const FROM_MOOD: Partial<Record<MoraleMemoryKind, EventKind>> = {
  brokenPromise: 'broke', keptPromise: 'kept', contractSnub: 'snub', outInMedia: 'leak', captainNamed: 'letter', letterTaken: 'letterLost',
  coachGone: 'coachOut', heardOut: 'heard', scratched: 'sat', friendKept: 'friendStays',
}
const FINISH: Record<ClubSeasonRow['playoff'], number> = {
  missed: -0.5, round1: 0, round2: 0.3, semi: 0.55, final: 0.8, champion: 1, lastFour: 0.1, d2round1: -0.3, d2semi: -0.2, d2final: -0.1, d2title: 0.1,
}
type Group = 'F' | 'D' | 'G'
const groupOf = (p: Player): Group => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')
const RUNGS: Record<Group, { size: number; max: number }> = { F: { size: 3, max: 4 }, D: { size: 2, max: 3 }, G: { size: 1, max: 2 } }
const lastName = (p: Player): string => p.name

interface World {
  looks: Map<string, ClubLook>
  /** League rank within his position group, 1 is the best. */
  place: Map<string, number>
  /** The ratings behind it, best first, to place a man who is on no roster. */
  sorted: Record<Group, number[]>
  rungs: Map<string, number>
  mood: Map<string, number>
  rich: number
}

export class MindDesk {
  constructor(public state: MindState, private readonly host: () => MindHost) {}

  private cache: { key: string; h: MindHost; w: World } | null = null

  /** Forget the day's league read (a roster moved inside one step of the calendar). */
  stale(): void { this.cache = null }

  private world(): { h: MindHost; w: World } {
    const h = this.host()
    // A cheap stamp of every roster and line-up: the read is taken again whenever anybody has moved.
    let stamp = 17
    for (const tid of h.clubs) {
      const t = h.teams.get(tid)
      if (!t) continue
      const mix = (id: string): void => { for (let i = 0; i < id.length; i++) stamp = (Math.imul(stamp, 31) + id.charCodeAt(i)) | 0 }
      for (const id of t.roster) mix(id as string)
      for (const l of t.lines.forwards) for (const id of l) mix(id as string)
      for (const l of t.lines.defensePairs) for (const id of l) mix(id as string)
      stamp = (Math.imul(stamp, 31) + h.teamGames(tid)) | 0
    }
    const key = `${h.today}|${h.phase}|${h.stage ?? ''}|${stamp}`
    if (this.cache?.key === key) return { h, w: this.cache.w }
    const ranks = h.ranks()
    const n = Math.max(2, h.clubs.length)
    const hist = h.seasons()
    const looks = new Map<string, ClubLook>()
    const rungs = new Map<string, number>()
    const mood = new Map<string, number>()
    const men: Record<Group, Player[]> = { F: [], D: [], G: [] }
    const pay: number[] = []
    for (const tid of h.clubs) {
      const t = h.teams.get(tid)
      if (!t) continue
      const rows = [...(hist.get(tid as string) ?? [])].sort((a, b) => b.year - a.year)
      const strength = 1 - ((ranks.get(tid as string) ?? n / 2) - 1) / (n - 1)
      const lastRow = rows[0]
      looks.set(tid as string, {
        id: tid as string, name: t.name, roster: strength, table: h.tableShare(tid) ?? (lastRow ? 1 - (lastRow.rank - 1) / (n - 1) : strength),
        springs: rows.slice(0, 2).map((r) => FINISH[r.playoff] ?? 0), posture: h.posture(tid, ranks),
      })
      t.lines.forwards.forEach((l, i) => l.forEach((id) => { if (!rungs.has(id as string)) rungs.set(id as string, Math.min(4, i + 1)) }))
      t.lines.defensePairs.forEach((l, i) => l.forEach((id) => { if (!rungs.has(id as string)) rungs.set(id as string, Math.min(3, i + 1)) }))
      let sum = 0, k = 0
      const goalies: Player[] = []
      for (const id of t.roster) {
        const p = h.players.get(id)
        if (!p) continue
        men[groupOf(p)].push(p)
        if (p.position === 'G') goalies.push(p)
        pay.push(p.contract.salary)
        sum += p.morale; k++
      }
      // The net is a matter of starts, not of tonight's card.
      goalies.sort((a, b) => h.line(b.id).gp - h.line(a.id).gp || ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))
      goalies.forEach((g, i) => rungs.set(g.id as string, Math.min(3, i + 1)))
      mood.set(tid as string, k ? sum / k : 58)
    }
    const place = new Map<string, number>()
    const sorted: Record<Group, number[]> = { F: [], D: [], G: [] }
    for (const g of ['F', 'D', 'G'] as const) {
      men[g].map((p) => ({ id: p.id as string, r: ratedOverall(p) })).sort((a, b) => b.r - a.r || (a.id < b.id ? -1 : 1)).forEach((x, i) => { place.set(x.id, i + 1); sorted[g].push(x.r) })
    }
    pay.sort((a, b) => b - a)
    const w: World = { looks, place, sorted, rungs, mood, rich: Math.max(pay[Math.floor(n * 1.5)] ?? Infinity, h.cap * 0.075) }
    this.cache = { key, h, w }
    return { h, w }
  }

  /** The big club that holds him, or the one he last belonged to when he is on the market. */
  private clubOf(h: MindHost, p: Player): Team | null {
    for (const tid of h.clubs) {
      const t = h.teams.get(tid)
      if (t?.roster.includes(p.id)) return t
    }
    for (const tid of h.clubs) {
      const t = h.teams.get(tid)
      const farm = t?.affiliateId ? h.teams.get(t.affiliateId) : undefined
      if (t && farm?.roster.includes(p.id)) return t
    }
    const memo = this.state.men[p.id as string]
    return memo ? h.teams.get(asTeamId(memo.t)) ?? null : null
  }

  /** Where he stands in the league at his position, on a roster or not. */
  private placeOf(w: World, p: Player): number {
    const at = w.place.get(p.id as string)
    if (at !== undefined) return at
    const mine = ratedOverall(p)
    return w.sorted[groupOf(p)].filter((r) => r > mine).length + 1
  }

  /** The rung an ordinary club would give him, and the one he thinks he has earned. */
  private rungsOf(w: World, h: MindHost, p: Player): { fair: number; self: number } {
    const g = groupOf(p)
    const spec = RUNGS[g]
    const n = h.clubs.length
    const place = this.placeOf(w, p)
    const at = (x: number): number => Math.max(1, Math.min(spec.max, Math.ceil(x / (spec.size * n))))
    // An ambitious man rounds himself up, a modest one does not.
    const ego = 1 - 0.18 * ((p.personality.ambition - 10.5) / 9.5) - (p.age <= 23 ? 0.12 : 0)
    return { fair: at(place), self: at(place * ego) }
  }

  facts(p: Player, club?: Team): MindFacts | null {
    const { h, w } = this.world()
    const t = club ?? this.clubOf(h, p)
    const lk = t ? w.looks.get(t.id as string) : undefined
    if (!t || !lk) return null
    const id = p.id as string
    const g = groupOf(p)
    const { fair, self } = this.rungsOf(w, h, p)
    const onRoster = t.roster.includes(p.id)
    // Hurt, he still has the job he had; healthy and out of the line-up, he has none.
    const farm = !onRoster && !!t.affiliateId && !!h.teams.get(t.affiliateId)?.roster.includes(p.id)
    // In summer the lines on file are leftovers: he goes by the men around him. What the season was like he remembers anyway.
    const summer = h.phase === 'offseason' && onRoster ? this.rungAt(p, t) : 9
    const listed = w.rungs.get(id)
    const rung = farm ? RUNGS[g].max + 1 : (listed !== undefined ? Math.min(listed, summer) : undefined) ?? (!onRoster || p.injuryStatus ? self : h.phase === 'offseason' ? this.rungAt(p, t) : RUNGS[g].max + 1)
    const mine = ratedOverall(p)
    const before = p.stats.filter((s) => (s.league ?? 'nhl') === 'nhl' && s.gamesPlayed > 0)
    const now = h.line(p.id)
    const pts = (s: (typeof before)[number]): number => s.ev.goals + s.ev.assists + s.pp.goals + s.pp.assists + s.pk.goals + s.pk.assists
    const inSeason = h.phase !== 'offseason' && now.gp > 0
    const cur = inSeason ? now : ((s) => (s ? { gp: s.gamesPlayed, pts: pts(s) } : { gp: 0, pts: 0 }))(before.find((s) => s.season === h.year))
    const past = before.filter((s) => s.season < h.year).slice(-3)
    const pastGp = past.reduce((n, s) => n + s.gamesPlayed, 0)
    const usual = pastGp >= 40 ? past.reduce((n, s) => n + pts(s), 0) / pastGp : null
    const form = g === 'G' || usual === null || usual < 0.12 || cur.gp < 20 ? 0 : Math.max(-1, Math.min(1, (cur.pts / cur.gp / usual - 1) * 1.6))
    // Seasons with this club, back from the latest one without a break.
    const mineYears = new Set<number>()
    for (const s of before) if ((s.teamId as string) === (t.id as string)) mineYears.add(s.season)
    for (const s of p.careerHistory ?? []) if (s.league === h.historyLabel && s.club === t.name && s.gamesPlayed > 0) mineYears.add(s.year)
    let seasons = 0
    for (let y = h.year - (mineYears.has(h.year) ? 0 : 1); mineYears.has(y); y--) seasons++
    const letter = (t.captainId as string | undefined) === id ? 'C' as const : (t.alternateCaptainIds ?? []).some((x) => (x as string) === id) ? 'A' as const : undefined
    const room = h.rooms.get(t.id)
    const mates = friendsOf(room, id, 40).map((f) => h.players.get(asPlayerId(f.id))).filter((q): q is Player => !!q && t.roster.includes(q.id))
    const upAt = h.rolled ? 0 : 1
    const homeHere = fromAround(p.birthplace, t.city) > 0
    let homeClub: MindFacts['homeClub']
    if (!homeHere) {
      let best = 0
      for (const tid of h.clubs) {
        const c = h.teams.get(tid)
        const f = c ? fromAround(p.birthplace, c.city) : 0
        if (c && f > best) { best = f; homeClub = { id: tid as string, name: c.name } }
        // His province has more than one club: he means any of them, and we do not know which is nearer.
        else if (c && homeClub && f === best && f > 0) homeClub = { ...homeClub, name: `${homeClub.name} and the ${c.name}` }
      }
    }
    let ahead: MindFacts['ahead']
    if (rung > 1 && onRoster) {
      const man = t.roster.map((x) => h.players.get(x)).filter((q): q is Player => !!q && q.id !== p.id && (q.position === p.position || (g === 'D' && q.position === 'D')) && (w.rungs.get(q.id as string) ?? 9) === rung - 1)
        .sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))[0]
      if (man) ahead = { name: lastName(man), ...(man.contract.yearsRemaining >= 3 && ratedOverall(man) > mine ? { until: h.year + man.contract.yearsRemaining } : {}) }
    }
    const on = dayNumber(h.today)
    const arrived = p.lastTradedISO && h.phase !== 'offseason' ? on - dayNumber(p.lastTradedISO) : undefined
    const season: MindFacts['season'] = h.phase === 'regularSeason' ? 'games' : h.phase === 'playoffs' ? 'playoffs' : h.stage === 'freeAgency' || h.stage === 'preseason' ? 'july' : h.stage === 'resign' ? 'june' : 'spring'
    const homeOffer = p.contract.yearsRemaining <= upAt && h.phase === 'offseason' ? h.homeOffer(p) : null
    const user = (t.id as string) === (h.userTeamId as string)
    const promise = user ? h.promise(id) : undefined
    const coachDays = user && this.state.coach?.club === (t.id as string) && this.state.coach.on !== undefined ? on - this.state.coach.on : undefined
    return {
      id, name: p.name, age: p.age, goalie: g === 'G', p: traitsOf(p), morale: p.morale, free: rightsWhenUp(p) === 'UFA', left: p.contract.yearsRemaining,
      paid: p.contract.salary / Math.max(1, askTerms(p, h.year).salary), rich: p.contract.salary >= w.rich, rings: h.cups(id), club: lk, rung, self, fair, outAt: RUNGS[g].max, ...(farm ? { farm: true } : {}),
      ...(ahead ? { ahead } : {}), seasons, drafted: h.draftedBy(id) === (t.id as string) || (p.nhlDrafted === true && p.draftClub === t.name),
      ...(letter ? { letter } : {}), homeHere, ...(homeClub ? { homeClub } : {}), ...(p.birthplace ? { from: p.birthplace } : {}),
      friends: mates.map(lastName), friendsUp: mates.filter((q) => q.contract.yearsRemaining <= upAt).map(lastName),
      feud: (room?.relationships ?? []).some((r) => r.kind === 'feud' && r.strength >= 40 && (r.a === id || r.b === id)), roomMood: w.mood.get(t.id as string) ?? 58,
      hurt: (p.comeback?.missed ?? 0) >= 25, form, fringe: this.placeOf(w, p) > RUNGS[g].size * RUNGS[g].max * h.clubs.length * 0.85,
      calls: Math.round(callsFor(this.placeOf(w, p) / (RUNGS[g].size * RUNGS[g].max * h.clubs.length), p.age, (p.comeback?.missed ?? 0) >= 25, p.personality.ambition) * 100) / 100, on, season,
      beforeJanuary: h.phase === 'regularSeason' && h.today < `${h.year + 1}-01-01`,
      ...(arrived !== undefined && arrived >= 0 ? { arrived } : {}), ...(coachDays !== undefined && coachDays >= 0 ? { newCoach: coachDays } : {}),
      ...(promise ? { promise } : {}), promisesOut: user ? h.promisesOut() : 0, ...(h.retiring(id) ? { retiring: true } : {}),
      ...(homeOffer ? { homeOffer: homeOffer.team.name } : {}), clause: clauseEligible(atDealStart(p)),
    }
  }

  /** His memory brought up to today: what the room wrote down since the last look, then the look itself. */
  private caughtUp(p: Player, f: MindFacts, memo: MindMemo | undefined, upTo: number): MindMemo {
    if (memo && memo.t !== f.club.id) return freshMemo(f)
    if (!memo) {
      // The first look at him (a new career, or a save from before he had a mind): he starts with what the room has
      // already written down about this club, faded by the time since.
      const m = freshMemo(f)
      for (const mm of p.moraleMemory ?? []) {
        // An old save can hold a memory without a date: he has had it a while.
        const k = FROM_MOOD[mm.kind], d = (mm.date as string | undefined) ? dayNumber(mm.date) : upTo - 60
        if (k && k !== 'friendStays' && d < upTo && upTo - d < 730) happened({ ...f, on: d }, m, k)
      }
      return m
    }
    const m: MindMemo = { ...memo, b: [...memo.b], ...(memo.e ? { e: memo.e.map((e) => ({ ...e })) } : {}) }
    for (const mm of p.moraleMemory ?? []) {
      if (!(mm.date as string | undefined)) continue
      const k = FROM_MOOD[mm.kind]
      const d = dayNumber(mm.date)
      if (!k || d < memo.on || d >= upTo) continue
      const who = mm.about?.friend
      if ((k === 'friendStays') && !who) continue
      happened(f, m, k, who)
    }
    look(f, m)
    return m
  }

  /** What he thinks today. Reads only. */
  read(p: Player, club?: Team): { f: MindFacts; memo: MindMemo; mind: Mind } | null {
    const f = this.facts(p, club)
    if (!f) return null
    const memo = this.caughtUp(p, f, this.state.men[p.id as string], f.on + 1)
    return { f, memo, mind: think(f, memo) }
  }

  /** Something the room does not write down. Lands on the stored memory. */
  tell(p: Player, k: EventKind, who?: string, scale = 1): void {
    const f = this.facts(p)
    if (!f) return
    const memo = this.caughtUp(p, f, this.state.men[p.id as string], f.on)
    happened(f, memo, k, who, scale)
    look(f, memo)
    this.state.men[p.id as string] = memo
  }

  /** Every man of these clubs takes a look around. */
  tick(clubs: readonly TeamId[]): void {
    const { h, w } = this.world()
    const bench = this.state.coach
    if (!bench || bench.club !== (h.userTeamId as string)) this.state.coach = { id: h.coachId, club: h.userTeamId as string }
    else if (bench.id !== h.coachId) this.state.coach = { id: h.coachId, club: bench.club, on: dayNumber(h.today) }
    for (const tid of clubs) {
      const t = h.teams.get(tid)
      if (!t) continue
      const men = t.roster.map((id) => h.players.get(id)).filter((p): p is Player => !!p)
      const was = this.state.rosters[tid as string]
      const nowIds = new Set(men.map((p) => p.id as string))
      const wasIds = new Set(was ?? [])
      const came = was ? men.filter((p) => !wasIds.has(p.id as string) && !p.stats.some((s) => s.season >= h.year - 1 && s.teamId === (tid as string))) : []
      // Only men who are now somebody else's, or nobody's: a man sent to the farm has not left.
      const farm = t.affiliateId ? new Set((h.teams.get(t.affiliateId)?.roster ?? []).map((x) => x as string)) : new Set<string>()
      const left = was ? was.filter((id) => !nowIds.has(id) && !farm.has(id)).map((id) => h.players.get(asPlayerId(id))).filter((p): p is Player => !!p) : []
      const skid = h.losing(tid)
      // The farm's men with a deal coming up look around as well.
      const down = [...farm].map((id) => h.players.get(asPlayerId(id))).filter((p): p is Player => !!p && p.contract.yearsRemaining <= 1)
      for (const p of [...men, ...down]) {
        const f = this.facts(p, t)
        if (!f) continue
        const memo = this.caughtUp(p, f, this.state.men[p.id as string], f.on)
        const mine = ratedOverall(p)
        const near = (q: Player): boolean => q.id !== p.id && (groupOf(p) === 'F' ? q.position === p.position : groupOf(q) === groupOf(p))
        const star = (q: Player): boolean => (w.place.get(q.id as string) ?? 9999) <= RUNGS[groupOf(q)].size * h.clubs.length * 0.8
        const best = (xs: Player[]): Player | undefined => [...xs].sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))[0]
        const rival = best(came.filter((q) => near(q) && Math.abs(ratedOverall(q) - mine) <= 5))
        if (rival) happened(f, memo, 'rivalIn', lastName(rival))
        const opened = best(left.filter((q) => near(q) && ratedOverall(q) >= mine && ratedOverall(q) - mine <= 6))
        if (opened) happened(f, memo, 'rivalOut', lastName(opened))
        const help = best(came.filter((q) => q.id !== p.id && star(q)))
        if (help && help !== rival) happened(f, memo, 'helpIn', lastName(help))
        const lost = best(left.filter((q) => star(q)))
        if (lost && lost !== opened) happened(f, memo, 'helpOut', lastName(lost))
        const last = (k: EventKind): number => Math.max(-9999, ...(memo.e ?? []).filter((e) => e.k === k).map((e) => e.on))
        if (skid >= 6 && f.on - last('slump') > 45) happened(f, memo, 'slump')
        const scare = last('rivalIn')
        if (f.season === 'games' && scare > 0 && f.on - scare >= 40 && f.rung <= f.self) happened(f, memo, 'heldSpot')
        look(f, memo)
        this.state.men[p.id as string] = memo
        // The GM's own men come to him in person (career.ts maybeRaiseInteractions).
        if ((tid as string) !== (h.userTeamId as string) && this.state.asked?.[p.id as string]?.year !== h.year && think(f, memo).option === 'out') {
          (this.state.asked ??= {})[p.id as string] = { year: h.year, t: tid as string }
        }
      }
      // The farm's men too: one who goes down and comes back up is not a newcomer.
      this.state.rosters[tid as string] = [...men.map((p) => p.id as string), ...farm]
    }
  }

  /** A man left a room: call before his friendships are forgotten. */
  leaving(teamId: TeamId, id: PlayerId): void {
    const h = this.host()
    const gone = h.players.get(id)
    const t = h.teams.get(teamId)
    if (!gone || !t || !h.clubs.includes(teamId)) return
    for (const fr of friendsOf(h.rooms.get(teamId), id as string, 40)) {
      const p = h.players.get(asPlayerId(fr.id))
      if (p && t.roster.includes(p.id) && this.state.men[p.id as string]) this.tell(p, 'friendOut', lastName(gone))
    }
  }

  /** A club signed one of its own: his friends are glad, and a better man on less money can count. */
  signed(teamId: TeamId, man: Player, salary: number): void {
    const h = this.host()
    const t = h.teams.get(teamId)
    if (!t) return
    const friends = new Set(friendsOf(h.rooms.get(teamId), man.id as string, 40).map((x) => x.id))
    for (const id of t.roster) {
      const p = h.players.get(id)
      if (!p || p.id === man.id || !this.state.men[id as string]) continue
      if (friends.has(id as string)) this.tell(p, 'friendStays', lastName(man))
      if (groupOf(p) === groupOf(man) && ratedOverall(p) >= ratedOverall(man) && p.contract.salary * 1.3 < salary && p.contract.yearsRemaining <= 2) this.tell(p, 'paidMore', lastName(man))
    }
  }

  /** Men who are out of the league for good leave nothing behind in the save. */
  prune(): void {
    const h = this.host()
    for (const id of Object.keys(this.state.men)) {
      const p = h.players.get(asPlayerId(id))
      if (!p || p.retiredYear !== undefined) delete this.state.men[id]
    }
    for (const [id, a] of Object.entries(this.state.asked ?? {})) if (a.year < h.year) delete this.state.asked![id]
  }

  /** The rung he would play on with this club's men as they are. */
  rungAt(p: Player, club: Team): number {
    const { h } = this.world()
    const g = groupOf(p)
    const mine = ratedOverall(p)
    const better = club.roster.filter((id) => { const q = h.players.get(id); return !!q && q.id !== p.id && groupOf(q) === g && ratedOverall(q) > mine }).length
    return Math.min(RUNGS[g].max, Math.floor(better / RUNGS[g].size) + 1)
  }

  /** How a trade to this club looks to him, and whether he would give up his clause for it. */
  move(p: Player, from: Team, to: Team, nudge = 0): { yes: boolean; v: number; why: { key: Mind['forGo']; good: boolean } } | null {
    const r = this.read(p, from)
    const look = this.world().w.looks.get(to.id as string)
    if (!r || !look) return null
    const m = moveLooks(r.f, r.memo, { club: look, rung: this.rungAt(p, to), home: fromAround(p.birthplace, to.city) > 0, friend: false })
    const yes = consents(r.f, m.v + nudge)
    const top = [...m.parts].sort((a, b) => (yes ? b.v - a.v : a.v - b.v))[0]!
    return { yes, v: m.v, why: { key: top.key, good: yes } }
  }

  /** A first-line forward, a top-pair defenceman or a starting goalie, the way the league ranks him. */
  isReal(p: Player): boolean {
    const { h, w } = this.world()
    return (w.place.get(p.id as string) ?? 9999) <= RUNGS[groupOf(p)].size * h.clubs.length
  }
}

/** The rung a role promised at the table means. */
export function pitchRung(pitch: string | undefined, p: Player): number | undefined {
  const g = groupOf(p)
  const at: Record<string, [number, number, number]> = { star: [1, 1, 1], topSix: [2, 1, 1], middleSix: [3, 2, 2], specialist: [4, 3, 2], depth: [4, 3, 2] }
  const row = pitch ? at[pitch] : undefined
  return row ? row[g === 'F' ? 0 : g === 'D' ? 1 : 2] : undefined
}
