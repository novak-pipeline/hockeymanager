/** A former player's second career (docs/handoff/RETIREES-TO-STAFF.md): what he is worth, how he moves, what the GM can ask and is told. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import {
  aptitude, BENCH_TAIL_POOL, LADDER_POOL, OLD_PLAYER_CALL_POOL, OLD_PLAYER_RINGS_POOL, secondJudgment, secondRating, seasonsToward, seasonsWorked,
} from '@engine/league/retireeCareer'
import { retireePlan, type RetireeFacts } from '@engine/league/retireeJobs'
import { jobAnswer, type RetireeMind } from '@engine/league/retirementTalk'

/* eslint-disable @typescript-eslint/no-explicit-any */
const career = (): any => { const data = generateLeague({ seed: 41 }); return new Career(data, 41, data.league.teams[0]!) }
const reload = (c: any): any => Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString()))))

/** A man who has stopped playing, with a real career. `drive` far over the league's middle: he wants to work. */
function retire(c: any, p: any, o: { year?: number; club?: string; drive?: number; lead?: number; games?: number; ambition?: number } = {}): any {
  const d = o.drive ?? 17
  const year = o.year ?? c.year - 1
  p.retiredYear = year
  p.age = 37
  p.leadership = o.lead ?? 82
  p.personality = { ambition: o.ambition ?? 8, professionalism: d, loyalty: 12, temperament: 14, determination: d }
  p.stats = Array.from({ length: Math.ceil((o.games ?? 640) / 80) }, (_, n) => ({
    ...(p.stats[0] ?? {}), season: year - 1 - n, teamId: o.club ?? c.userTeamId, gamesPlayed: 80, shutouts: 0,
    ev: { goals: 10, assists: 15 }, pp: { goals: 2, assists: 3 }, pk: { goals: 0, assists: 0 },
  }))
  for (const t of c.data.teams.values()) t.roster = t.roster.filter((id: any) => id !== p.id)
  c.clubStatus.retiredFrom.push([p.id, o.club ?? c.userTeamId])
  return p
}
const men = (c: any, n: number, club = c.userTeamId): any[] => c.data.teams.get(club).roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p.position !== 'G').slice(0, n)
const july = (c: any): void => { c.phase = 'offseason'; c.offseason = { ...(c.offseason ?? {}), stage: 'freeAgency' } }
const onStaffs = (c: any, id: string): string[] => {
  const out: string[] = []
  for (const [tid, ts] of c.teamStaffMap) for (const m of [ts.headCoach, ts.assistantGM, ...ts.assistantCoaches, ...ts.scouts]) if (m.formerPlayerId === id) out.push(`${tid}|${m.role}`)
  return out
}
/** Give him this many seasons in a job at a club. */
function serve(c: any, p: any, role: 'scout' | 'assistantCoach' | 'assistantGM', club: string, seasons: number): void {
  c.secondCareers.set(p.id, { playerId: p.id, path: [{ role, teamId: club, from: c.dealYear - seasons }] })
  const m = { ...c.retireeAsStaff(p, role), contract: { salary: 100_000, through: c.dealYear + 2 } }
  const ts = c.getTeamStaff(club)
  if (role === 'assistantGM') ts.assistantGM = m
  else (role === 'scout' ? ts.scouts : ts.assistantCoaches).push(m)
  c.syncSecondCareers()
}

describe('how good he is', () => {
  const good = { room: 0.9, sense: 0.7, ambition: 0.5, pro: 0.8, temper: 0.6 }
  const dull = { room: 0.2, sense: 0.3, ambition: 0.5, pro: 0.3, temper: 0.4 }
  const extra = { captainYears: 0, clubs: 2 }
  it('starts green and learns: the room makes the coach, the seasons make him good', () => {
    const mean = (r: typeof good, n: number): number => {
      let s = 0
      for (let i = 0; i < 200; i++) s += secondRating(`p${i}`, 'assistantCoach', aptitude(r, 'assistantCoach', extra), n)
      return s / 200
    }
    expect(mean(good, 0)).toBeLessThan(60)
    expect(mean(good, 0)).toBeGreaterThan(mean(dull, 0) + 5)
    expect(mean(good, 8)).toBeGreaterThan(mean(good, 0) + 10)
    expect(mean(good, 8)).toBeGreaterThan(mean(dull, 8) + 8)
    for (let n = 1; n < 15; n++) expect(secondRating('p7', 'scout', 0.6, n)).toBeGreaterThanOrEqual(secondRating('p7', 'scout', 0.6, n - 1))
    expect(secondJudgment(60, 'scout', 8)).toBeGreaterThan(secondJudgment(60, 'scout', 0))
  })
  it('counts seasons by what they teach', () => {
    const path = [{ role: 'scout' as const, teamId: 'a', from: 2027, to: 2030 }, { role: 'assistantGM' as const, teamId: 'b', from: 2031 }]
    expect(seasonsWorked(path, 2033)).toBe(6)
    expect(seasonsWorked(path, 2033, ['assistantGM'])).toBe(2)
    expect(seasonsToward(path, 2033, 'assistantGM')).toBeCloseTo(4 * 0.6 + 2)
    expect(seasonsToward(path, 2033, 'headCoach')).toBeLessThan(2)
  })
  it('some men who said they were finished come round after a few winters, and say so', () => {
    const f = (i: number, yearsOut: number): RetireeFacts => ({
      playerId: `x${i}`, name: 'A B', position: 'C', age: 37, personality: { ambition: 10, professionalism: 10, loyalty: 10, temperament: 10, determination: 10 },
      leadership: 52, hockeySense: 60, careerGames: 700, careerPoints: 300, clubs: 2, captainYears: 0, yearsOut,
    })
    expect(retireePlan(f(1, 0), 10.5).track).toBe('out')
    const later = retireePlan(f(1, 5), 10.5)
    expect(later.track).not.toBe('out')
    expect(later.reason).toMatch(/five seasons/i)
  })
})

describe('a call to a man who said he was finished', () => {
  it('is no more often than yes, but not a dead end, and years for the club count', () => {
    const plan = { track: 'out' as const, away: 0, roles: [], wants: '', reason: '' }
    const yes = (gamesHere: number, yearsOut?: number): number => Array.from({ length: 1000 }, (_, i) => jobAnswer({
      plan, baseline: 10.5, ambition: 10, determination: 10, gamesHere, word: 0, morale: 50, payShare: 0.03, age: 38, family: 0.5, abroad: false, ...(yearsOut !== undefined ? { yearsOut } : {}),
    } as RetireeMind, 'scout', i / 1000).yes).filter(Boolean).length / 1000
    expect(yes(500, 3)).toBeGreaterThan(0.15)
    expect(yes(500, 3)).toBeLessThan(0.5)
    expect(yes(500, 3)).toBeGreaterThan(yes(80, 3) * 1.5)
    expect(yes(500, 3)).toBeGreaterThan(yes(500) * 1.5)
  })
})

describe('the record and the market', () => {
  it('a save from before the record reads his jobs off the staffs, and judges him by who he is', () => {
    const c = career()
    const p = retire(c, men(c, 1)[0], { year: c.year - 4 })
    const club = c.data.league.teams[3] as string
    serve(c, p, 'assistantCoach', club, 3)
    const m = c.getTeamStaff(club).assistantCoaches.find((x: any) => x.formerPlayerId === p.id)
    m.startedYear = c.year - 3
    m.rating = 40
    delete m.demeanor
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString())))
    delete snap.secondCareers
    delete snap.oldPlayerCalls
    const k = Career.fromSnapshot(snap) as any
    expect(k.stintsOf(p.id)).toEqual([{ role: 'assistantCoach', teamId: club, from: c.year - 3 }])
    const now = k.getTeamStaff(club).assistantCoaches.find((x: any) => x.formerPlayerId === p.id)
    expect(now.rating).toBeGreaterThan(45)
    expect(now.demeanor).toBeDefined()
    // and it is the same after another trip through a save
    expect(reload(k).stintsOf(p.id)).toEqual(k.stintsOf(p.id))
  }, 60_000)

  it('one man is on the market once, and off it when a club hires him', () => {
    const c = career()
    july(c)
    const p = retire(c, men(c, 1)[0], { year: c.year - 3 })
    const club = c.data.league.teams[3] as string
    serve(c, p, 'assistantCoach', club, 2)
    const ts = c.getTeamStaff(club)
    const m = ts.assistantCoaches.find((x: any) => x.formerPlayerId === p.id)
    ts.assistantCoaches.splice(ts.assistantCoaches.indexOf(m), 1)
    c.staffToMarket(m, 'Somewhere')
    c.syncSecondCareers()
    expect(c.getStaffMarket().rows.filter((r: any) => r.name === p.name)).toHaveLength(1)
    // His seasons are not lost with the job.
    expect(c.stintsOf(p.id)[0].to).toBe(c.year)
    for (let i = 0; i < 12 && onStaffs(c, p.id).length === 0; i++) { c.aiRetireeHires(); c.data.league.season.year++ }
    c.syncSecondCareers()
    expect(onStaffs(c, p.id)).toHaveLength(1)
    expect(c.staffDesk.market.some((x: any) => x.formerPlayerId === p.id)).toBe(false)
    expect(c.stintsOf(p.id).length).toBe(2)
  }, 60_000)
})

describe('moving up', () => {
  it('a scout with his seasons in becomes an assistant GM, and his old chair is filled', () => {
    const c = career()
    july(c)
    const clubs = c.data.league.teams.slice(3, 9) as string[]
    const ps = men(c, 6).map((p: any, i: number) => retire(c, p, { year: c.year - 8, club: clubs[i]!, ambition: 20, lead: 45 }))
    ps.forEach((p: any, i: number) => { p.ratings.mental.anticipation = 85; p.ratings.mental.vision = 85; serve(c, p, 'scout', clubs[i]!, 7); c.getTeamStaff(clubs[i]!).assistantGM.rating = 45 })
    const mine = JSON.stringify(c.getTeamStaff(c.userTeamId))
    const sizes = clubs.map((t) => c.getTeamStaff(t).scouts.length)
    for (let i = 0; i < 4; i++) { c.retireesMoveUp(); c.syncSecondCareers(); c.data.league.season.year++ }
    const up = ps.filter((p: any) => onStaffs(c, p.id)[0]?.endsWith('assistantGM'))
    expect(up.length).toBeGreaterThan(0)
    for (const p of ps) expect(onStaffs(c, p.id)).toHaveLength(1)
    // His club hires a scout off the staff market over the summer, by opening night at the latest.
    c.closeClubChairs()
    expect(clubs.map((t) => c.getTeamStaff(t).scouts.length)).toEqual(sizes)
    expect(c.stintsOf(up[0].id).map((s: any) => s.role)).toEqual(['scout', 'assistantGM'])
    expect(JSON.stringify(c.getTeamStaff(c.userTeamId))).toBe(mine)
    expect(c.news.some((n: any) => n.playerId === up[0].id && /assistant GM/i.test(`${n.headline} ${n.body}`))).toBe(true)
  }, 60_000)

  it('an assistant GM with the seasons behind him can be named general manager, and is one man in one job', () => {
    const c = career()
    july(c)
    const at = c.data.league.teams[5] as string
    const p = retire(c, men(c, 1)[0], { year: c.year - 11, club: at })
    serve(c, p, 'assistantGM', at, 9)
    let named: string | null = null
    for (const tid of c.data.league.teams.slice(1) as string[]) {
      c.hireGmSuccessor(tid, 'Old Man')
      if (c.gmPersonaFor(tid).formerPlayerId === p.id) { named = tid; break }
    }
    expect(named).not.toBeNull()
    expect(c.gmPersonaFor(named).name).toBe(p.name)
    expect(onStaffs(c, p.id)).toEqual([])
    expect(c.getTeamStaff(at).assistantGM.formerPlayerId).toBeUndefined()
    expect(c.getPlayer(p.id).retiree.job).toMatch(/^General manager, /)
    expect(c.stintsOf(p.id).map((s: any) => s.role)).toEqual(['assistantGM', 'gm'])
    expect(reload(c).gmPersonaFor(named).formerPlayerId).toBe(p.id)
  }, 60_000)

  it('no club gives a man a bench who has never stood behind one', () => {
    const c = career()
    july(c)
    const p = retire(c, men(c, 1)[0], { year: c.year - 5, lead: 95 })
    const rng = { next: () => 0, int: () => 0 }
    expect(c.retireeForBench(c.data.league.teams[4], rng)).toBeNull()
    serve(c, p, 'assistantCoach', c.data.league.teams[4], 6)
    expect(c.retireeForBench(c.data.league.teams[4], { ...c.rngFor(1), next: () => 0.1, int: () => 0, normal: () => 60, float: () => 0.5 })?.formerPlayerId).toBe(p.id)
  }, 60_000)
})

describe('a great man who has just stopped', () => {
  it('is counted with the season he has just played, and only the games he played here', () => {
    const c = career()
    july(c)
    c.staffBudgetNo = () => null
    const [p, q] = men(c, 2)
    for (const x of [p, q]) { retire(c, x, { year: c.year }); c.gp.set(x.id, 71) }
    c.seasonClubs.set(q.id, [{ teamId: c.data.league.teams[3], gamesPlayed: 50 }, { teamId: c.userTeamId, gamesPlayed: 21 }])
    expect(c.gamesForUsToDate(p)).toBe(711)
    expect(c.gamesForUsToDate(q)).toBe(661)
    expect(c.hireRetiree(p.id, 'assistantCoach', undefined, undefined, true).ok).toBe(true)
    expect(c.news.find((n: any) => n.playerId === p.id).body).toContain('He played 711 games for this club')
  }, 60_000)

  it('no other club has him behind a bench within weeks; his own GM may still talk him into it', () => {
    const f = (i: number, legend: boolean): RetireeFacts => ({
      playerId: `g${i}`, name: 'A B', position: 'C', age: 38, personality: { ambition: 18, professionalism: 18, loyalty: 10, temperament: 14, determination: 18 },
      leadership: 85, hockeySense: 80, careerGames: 700, careerPoints: 500, clubs: 1, captainYears: 5, ...(legend ? { legend: true } : {}),
    })
    for (let i = 0; i < 60; i++) expect(retireePlan(f(i, true), 10.5).away).toBeGreaterThanOrEqual(1)
    expect(Array.from({ length: 60 }, (_, i) => retireePlan(f(i, false), 10.5).away).some((n) => n === 0)).toBe(true)
    const c = career()
    july(c)
    c.staffBudgetNo = () => null
    const p = retire(c, men(c, 1)[0], { year: c.year, games: 1200, drive: 20 })
    for (let i = 0; i < 8; i++) c.aiRetireeHires()
    expect(onStaffs(c, p.id)).toEqual([])
    const row = c.getPlayer(p.id).retiree
    expect(row.mayRefuse).toBe(true)
    expect(row.roles.length).toBeGreaterThan(0)
    // he said yes in their talk: that stands
    expect(c.hireRetiree(p.id, 'assistantCoach', undefined, undefined, true).ok).toBe(true)
  }, 60_000)
})

describe('the GM and his old players', () => {
  it('he can ring a man who said he was done: one call a season, a yes or a no that stands', () => {
    let yes = 0
    let no = 0
    const c = career()
    july(c)
    c.staffBudgetNo = () => null
    for (const p of men(c, 14)) {
      retire(c, p, { year: c.year - 2, drive: 6, lead: 60, ambition: 6 })
      const before = c.getPlayer(p.id).retiree
      expect(before.mayRefuse).toBe(true)
      expect(before.roles.map((r: any) => r.role)).toEqual(['assistantCoach', 'scout'])
      const r = c.hireRetiree(p.id, 'scout')
      expect(r.message).not.toMatch(/\{|undefined/)
      const after = c.getPlayer(p.id).retiree
      if (r.ok) { yes++; expect(after.onYourStaff).toBe(true); c.getTeamStaff(c.userTeamId).scouts.length = 1; c.syncSecondCareers(); continue }
      no++
      expect(after.status).toBe('out')
      expect(r.message).toContain(after.said)
      expect(c.hireRetiree(p.id, 'assistantCoach').message).toMatch(/already this season/)
      expect(reload(c).getPlayer(p.id).retiree.said).toBe(after.said)
      c.data.league.season.year++
      expect(c.getPlayer(p.id).retiree.roles.length).toBeGreaterThan(0)
      c.data.league.season.year--
    }
    expect(no).toBeGreaterThan(yes)
  }, 120_000)

  it('one who gave the club years rings first; hired, he starts; left waiting, nobody is the worse for it', () => {
    const c = career()
    july(c)
    c.staffBudgetNo = () => null
    const p = retire(c, men(c, 1)[0], { year: c.year - 2 })
    c.oldPlayerRings()
    const talk = c.interactions.find((i: any) => i.kind === 'oldHand')
    expect(talk.playerId).toBe(p.id)
    expect(talk.message).not.toMatch(/\{|undefined/)
    // he waits for the answer: no other club takes him meanwhile, and he is not tidied away as a man who left
    c.aiRetireeHires()
    c.closeDepartedTalks()
    expect(onStaffs(c, p.id)).toEqual([])
    expect(talk.status).toBe('open')
    const k = reload(c)
    k.staffBudgetNo = () => null
    const job = talk.options.find((o: any) => o.id.startsWith('job:')).id
    const r = k.respondToInteraction(talk.id, job)
    expect(r.ok).toBe(true)
    expect(onStaffs(k, p.id)).toHaveLength(1)
    c.settleOldHands()
    expect(talk.status).toBe('resolved')
    c.oldPlayerRings()
    expect(c.interactions.filter((i: any) => i.kind === 'oldHand')).toHaveLength(1)
  }, 60_000)

  it('his ring and yours are a talk on the phone, and end in a job with a term or a no', () => {
    const c = career()
    july(c)
    Object.assign(c.offseason, { year: c.year, draft: null, faDay: 0 })
    c.staffBudgetNo = () => null
    const say = (i: any, pick: (ids: string[]) => string): void => {
      let t = c.phoneCall(`pi:${i.id}`, 'take')
      for (let n = 0; i.status === 'open'; n++) {
        expect(n).toBeLessThan(10)
        for (const o of t.options) expect(o.text).not.toMatch(/\{|undefined/)
        t = c.phoneAnswer(`pi:${i.id}`, pick(t.options.map((o: any) => o.id)))
      }
      for (const m of t.msgs) expect(m.text).not.toMatch(/\{|undefined/)
    }
    // He rings: ask, hire him for one season.
    const [a, b, ...more] = men(c, 14)
    retire(c, a, { year: c.year - 2 })
    c.oldPlayerRings()
    const rang = c.interactions.find((i: any) => i.kind === 'oldHand')
    say(rang, (ids) => ids.find((x) => x.startsWith('ask:')) ?? ids.find((x) => x.startsWith('say:job:')) ?? 'b:one')
    const staff = (): any[] => { const ts = c.getTeamStaff(c.userTeamId); return [...ts.assistantCoaches, ...ts.scouts, ts.assistantGM] }
    expect(staff().find((m) => m.formerPlayerId === a.id).contract.through).toBe(c.dealYear)
    expect(c.getPhoneThread(`player:${a.id}`).side).toBeDefined()
    // He rings and there is nothing.
    retire(c, b, { year: c.year - 2 })
    c.oldPlayerRings()
    const second = c.interactions.find((i: any) => i.kind === 'oldHand' && i.status === 'open')
    c.phoneCall(`pi:${second.id}`, 'take')
    c.phoneAnswer(`pi:${second.id}`, 'later')
    expect(second.status).toBe('open')
    say(second, (ids) => ids.find((x) => x === 'say:later') ?? 'b:ring')
    expect(onStaffs(c, b.id)).toEqual([])
    // You ring: some say yes, some no, and a no stands for the season.
    let yes = 0, no = 0
    for (const p of more) {
      retire(c, p, { year: c.year - 2, drive: 6, lead: 60, ambition: 6 })
      expect(c.callOldPlayer(p.id)).toMatchObject({ ok: true, threadId: `player:${p.id}` })
      const i = c.interactions.find((x: any) => x.playerId === p.id && x.byGm)
      say(i, (ids) => ids.find((x) => x.startsWith('ask:')) ?? ids.find((x) => x.startsWith('say:job:')) ?? 'b:full')
      if (onStaffs(c, p.id).length > 0) { yes++; c.getTeamStaff(c.userTeamId).scouts.length = 1; c.getTeamStaff(c.userTeamId).assistantCoaches.length = 1; c.syncSecondCareers(); continue }
      no++
      expect(c.callOldPlayer(p.id).ok).toBe(false)
    }
    expect(no).toBeGreaterThan(0)
    expect(yes + no).toBe(more.length)
  }, 120_000)

  it('old teammates are glad to see him: three men at most, a little each, and his page names them', () => {
    const c = career()
    c.staffBudgetNo = () => null
    const [p, ...rest] = men(c, 6)
    retire(c, p, { year: c.year - 1 })
    for (const x of rest) x.stats = [{ ...p.stats[0], teamId: c.userTeamId }]
    const others = men(c, 20).filter((x: any) => !rest.includes(x))
    for (const x of others) x.stats = []
    const r = c.hireRetiree(p.id, 'assistantCoach')
    expect(r.ok).toBe(true)
    expect(r.message).toMatch(/played with him/)
    const glad = [...c.data.players.values()].filter((x: any) => (x.moraleMemory ?? []).some((m: any) => m.kind === 'oldMate')) as any[]
    expect(glad.length).toBe(3)
    for (const x of glad) expect(x.moraleMemory.find((m: any) => m.kind === 'oldMate').weight).toBeLessThanOrEqual(2.5)
    const row = c.getTeamStaffView().assistantCoaches.find((m: any) => m.former?.playerId === p.id)
    expect(row.former).toMatchObject({ games: 640, forUs: 640, path: [expect.stringMatching(/^Assistant coach, .*since/)] })
    expect(row.former.mates.length).toBeGreaterThanOrEqual(3)
  }, 60_000)
})

describe('the words', () => {
  it('use only their slots and are three deep', () => {
    const pools = [
      [LADDER_POOL, ['name', 'last', 'team', 'gp', 'seasons', 'was', 'ours', 'old', 'style']],
      [BENCH_TAIL_POOL, ['last', 'gp', 'seasons', 'ours']],
      [OLD_PLAYER_CALL_POOL, ['job', 'rather']],
      [OLD_PLAYER_RINGS_POOL, ['here', 'years']],
    ] as const
    const ids = new Set<string>()
    for (const [pool, slots] of pools) {
      const buckets = new Map<string, number>()
      for (const v of pool) {
        expect(ids.has(v.id)).toBe(false)
        ids.add(v.id)
        // a style label can be "loyal to his own" or "aggressive dealer": no article fits them all
        expect(`${v.text} ${v.text2 ?? ''}`, v.id).not.toMatch(/\ban? \{style\}/)
        for (const m of `${v.text} ${v.text2 ?? ''}`.matchAll(/\{(\w+)\}/g)) expect(slots, v.id).toContain(m[1])
        const k = JSON.stringify(v.conditions ?? {})
        buckets.set(k, (buckets.get(k) ?? 0) + 1)
      }
      for (const [k, n] of buckets) expect(n, k).toBeGreaterThanOrEqual(3)
    }
  })
})
