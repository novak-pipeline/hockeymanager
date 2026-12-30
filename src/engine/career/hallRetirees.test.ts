/**
 * The Hall and retired men, through the real career. White-box: a season is
 * minutes of sim, so the state a summer would leave is set up by hand and the
 * private hooks are called directly.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { pendingHallClass, ensureHall } from '@engine/story/hall'
import { dayToDateISO } from './views'
import type { Player, PlayerId } from '@domain'

type Harness = {
  year: number
  phase: string
  data: { players: Map<PlayerId, Player>; teams: Map<string, { roster: PlayerId[] }> }
  recordsState: import('@engine/story/records').RecordsState
  hallVoteIfDue(): void
  hallInduct(c: import('@engine/story/hall').HallClass): void
  aiRetireeHires(): void
  finishDay(day: number, played: Set<PlayerId>, outcomes: never[]): void
  retireePlanOf(p: Player): import('@engine/league/retireeJobs').RetireePlan
  retiredMen(y: number): Player[]
  careerTotalsOf(id: PlayerId): { gamesPlayed: number }
  clubStatus: { retiredFrom: Array<[string, string]> }
  news: Array<{ headline: string; body: string; dateISO?: string; reach?: string }>
  userTeamId: string
}

function newCareer(): { c: Career; h: Harness } {
  const data = generateLeague({ seed: 41 })
  const c = new Career(data, 41, data.league.teams[0]!)
  return { c, h: c as unknown as Harness }
}

/** Retire a rostered man with an imported career long enough to be somebody. */
function retireMan(h: Harness, p: Player, year: number, plan: { drive?: number; games?: number } = {}): void {
  p.retiredYear = year
  const d = plan.drive ?? 18
  p.personality = { ambition: d, professionalism: d, loyalty: 12, temperament: 14, determination: d }
  p.age = 38
  for (const t of h.data.teams.values()) t.roster = t.roster.filter((id) => id !== p.id)
  ;(h as unknown as { careerTotalsOf: (id: PlayerId) => unknown }).careerTotalsOf = ((orig) => (id: PlayerId) => {
    const r = orig(id) as { gamesPlayed: number }
    return id === p.id ? { ...r, gamesPlayed: plan.games ?? 800 } : r
  })((h as unknown as { careerTotalsOf: (id: PlayerId) => unknown }).careerTotalsOf.bind(h))
}

function legend(h: Harness, p: Player, retiredYear: number, points: number): void {
  h.recordsState.retiredLegends.push({
    playerId: p.id as string, name: p.name, retiredYear, careerPoints: points,
    careerGoals: Math.round(points * 0.4), careerGames: 1200, hallOfFame: false, position: 'C', peakPoints: 110,
  })
}

const userRoster = (_c: Career, h: Harness): Player[] =>
  (h.data.teams.get(h.userTeamId)?.roster ?? []).map((id) => h.data.players.get(id)!)

describe('nothing changes the GM\'s staff unless he does it', () => {
  it('leaves his head coach and AGM alone through the AI summer', () => {
    const { c, h } = newCareer()
    const ts = c.getTeamStaff(h.userTeamId)
    const before = [ts.headCoach.id, ts.assistantGM.id, ts.assistantCoaches.map((m) => m.id).join(), ts.scouts.map((m) => m.id).join()]
    const roster = userRoster(c, h).slice(0, 8)
    for (const p of roster) {
      retireMan(h, p, h.year - 1)
      h.clubStatus.retiredFrom.push([p.id as string, h.userTeamId])
    }
    for (let i = 0; i < 6; i++) h.aiRetireeHires()
    const after = c.getTeamStaff(h.userTeamId)
    expect([after.headCoach.id, after.assistantGM.id, after.assistantCoaches.map((m) => m.id).join(), after.scouts.map((m) => m.id).join()]).toEqual(before)
  })

  it('has no silent replacement left in the career', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/engine/career/career.ts', 'utf8')
    expect(src).not.toMatch(/hireableStaff/)
    // One caller: the builder behind the GM's offer and the AI summer.
    expect(src.match(/hireRetiredPlayer\(\{/g)).toHaveLength(1)
  })
})

describe('offering a retired man a job', () => {
  it('hires a willing man into the role he wants, once', () => {
    const { c, h } = newCareer()
    const p = userRoster(c, h)[0]!
    retireMan(h, p, h.year - 1)
    const plan = h.retireePlanOf(p)
    expect(plan.track).not.toBe('out')
    const role = plan.roles[0]!
    const res = c.hireRetiree(p.id as string, role)
    expect(res.ok).toBe(true)
    const ts = c.getTeamStaff(h.userTeamId)
    const onStaff = [ts.headCoach, ts.assistantGM, ...ts.assistantCoaches, ...ts.scouts].filter((m) => m.formerPlayerId === (p.id as string))
    expect(onStaff).toHaveLength(1)
    expect(onStaff[0]!.role).toBe(role)
    expect(c.hireRetiree(p.id as string, role).ok).toBe(false)
    expect(c.getRetireeMarket().rows.some((r) => r.playerId === (p.id as string))).toBe(false)
  })

  it('takes no for an answer', () => {
    const { c, h } = newCareer()
    const p = userRoster(c, h)[1]!
    retireMan(h, p, h.year - 1, { drive: 2, games: 1400 })
    const plan = h.retireePlanOf(p)
    expect(plan.track).toBe('out')
    const res = c.hireRetiree(p.id as string, 'assistantCoach')
    expect(res.ok).toBe(false)
    expect(res.message).toMatch(/done with the game/)
    const view = c.getRetireeMarket()
    expect(view.rows.some((r) => r.playerId === (p.id as string))).toBe(false)
  })

  it('refuses a job he never asked for, and an active player outright', () => {
    const { c, h } = newCareer()
    const [a, b] = userRoster(c, h)
    retireMan(h, a!, h.year - 1)
    const plan = h.retireePlanOf(a!)
    const wrong = (['headCoach', 'assistantCoach', 'assistantGM', 'scout'] as const).find((r) => !plan.roles.includes(r))!
    expect(c.hireRetiree(a!.id as string, wrong).ok).toBe(false)
    expect(c.hireRetiree(b!.id as string, 'scout').ok).toBe(false)
  })

  it('shows a profile with staff routes and no contract talks', () => {
    const { c, h } = newCareer()
    const p = userRoster(c, h)[2]!
    retireMan(h, p, h.year - 1)
    const view = c.getPlayer(p.id as string)
    expect(view?.retiree?.status).toBe('open')
    expect(view?.retiree?.roles.length).toBeGreaterThan(0)
    // his page shows what he can do for a staff now
    const sheet = view?.retiree?.sheet
    expect(Object.keys(sheet?.attributes ?? {}).length).toBeGreaterThan(3)
    for (const v of Object.values(sheet?.attributes ?? {})) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(20) }
    expect(view?.actionFacts?.contractTalks).toBeNull()
  })
})

describe('AI clubs hire retirees', () => {
  it('puts willing men on AI staffs, former clubs first', () => {
    const { c, h } = newCareer()
    const donors = [...h.data.teams.keys()].filter((t) => t !== h.userTeamId && (c as unknown as { data: { league: { teams: string[] } } }).data.league.teams.includes(t))
    const men: Player[] = []
    for (const t of donors.slice(0, 10)) {
      const p = h.data.players.get(h.data.teams.get(t)!.roster[0]!)!
      retireMan(h, p, h.year - 1)
      h.clubStatus.retiredFrom.push([p.id as string, t])
      men.push(p)
    }
    for (let i = 0; i < 5; i++) h.aiRetireeHires()
    const census = c.hallCensus()
    const hired = Object.values(census.employed).reduce((a, b) => a + b, 0)
    expect(hired).toBeGreaterThan(0)
    expect(census.userStaffRetirees).toBe(0)
    expect(census.employed['headCoach'] ?? 0).toBe(0)
  })
})

describe('the Hall on the calendar', () => {
  it('votes in late June and inducts on a November match day', () => {
    const { c, h } = newCareer()
    const p = userRoster(c, h)[0]!
    retireMan(h, p, h.year - 4)
    legend(h, p, h.year - 4, 1500)
    h.hallVoteIfDue()
    const cls = pendingHallClass(h.recordsState)!
    expect(cls.year).toBe(h.year + 1)
    expect(cls.voteISO).toBe(`${h.year + 1}-06-28`)
    expect(cls.inductionISO.slice(0, 8)).toBe(`${h.year + 1}-11-`)
    const voteNews = h.news.find((n) => n.body.includes('selection committee met'))
    expect(voteNews?.dateISO).toBe(cls.voteISO)
    expect(h.recordsState.retiredLegends.at(-1)!.hallOfFame).toBe(false)

    // The next season, in October and then past the second Monday of November.
    const hook = (day: number): void => {
      const pending = pendingHallClass(h.recordsState)
      if (pending && dayToDateISO(cls.year, day) >= pending.inductionISO) h.hallInduct(pending)
    }
    hook(20)
    expect(pendingHallClass(h.recordsState)).not.toBeNull()
    hook(45)
    expect(pendingHallClass(h.recordsState)).toBeNull()
    expect(h.recordsState.retiredLegends.at(-1)!.hallOfFame).toBe(true)
    expect(ensureHall(h.recordsState).members.some((m) => m.playerId === (p.id as string))).toBe(true)
    expect(c.getPlayer(p.id as string)?.retiree?.hallStatus).toMatch(/In the Hall, class of/)
  })

  it('mails the GM when his own man is elected and again when he goes in', () => {
    const { c, h } = newCareer()
    const p = userRoster(c, h)[0]!
    p.stats = [...Array(6)].map((_, i) => ({ ...(p.stats[0] ?? {}), season: h.year - 6 + i, teamId: h.userTeamId, gamesPlayed: 82, league: 'nhl',
      ev: { goals: 20, assists: 30 }, pp: { goals: 0, assists: 0 }, pk: { goals: 0, assists: 0 }, shutouts: 0 })) as unknown as Player['stats']
    retireMan(h, p, h.year - 4)
    h.clubStatus.retiredFrom.push([p.id as string, h.userTeamId])
    legend(h, p, h.year - 4, 1500)
    const before = h.news.length
    h.hallVoteIfDue()
    const own = h.news.slice(0, h.news.length - before).filter((n) => n.reach === 'ownClub')
    expect(own).toHaveLength(1)
    expect(own[0]!.body).toMatch(/seasons for the/)
    const cls = pendingHallClass(h.recordsState)!
    const mid = h.news.length
    h.hallInduct(cls)
    const inducted = h.news.slice(0, h.news.length - mid)
    expect(inducted.filter((n) => n.reach === 'ownClub')).toHaveLength(1)
    const hallStories = inducted.filter((n) => n.body.includes('went into the Hall'))
    expect(hallStories.length).toBeGreaterThan(1)
    expect(hallStories.every((n) => n.dateISO === cls.inductionISO)).toBe(true)
  })

  it('carries a pending class through a save and keeps old members', () => {
    const { c, h } = newCareer()
    const p = userRoster(c, h)[0]!
    retireMan(h, p, h.year - 4)
    legend(h, p, h.year - 4, 1500)
    h.hallVoteIfDue()
    const snap = c.exportSnapshot('t', new Date(0).toISOString())
    const r = structuredClone(snap)
    const back = Career.fromSnapshot(r) as unknown as Harness
    expect(pendingHallClass(back.recordsState)?.entries[0]?.id).toBe(p.id)

    const old = structuredClone(snap)
    const seededMembers = old.records!.retiredLegends.filter((l) => l.hallOfFame).length
    delete (old.records as { hall?: unknown }).hall
    const loaded = Career.fromSnapshot(old) as unknown as Harness
    expect(ensureHall(loaded.recordsState).members).toHaveLength(seededMembers)
  })
})
