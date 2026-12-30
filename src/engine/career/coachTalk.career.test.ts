/** You ring your coach about the system and his men (docs/PHONE.md): what he says is counted, and what you agree on is played. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { readSystem } from './coachTalk'

const make = (seed = 77): any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[0]!) }
const run = (c: any, days: number): void => { const to = c.currentDay + days; for (let i = 0; i < 200 && c.currentDay < to; i++) c.step() }
const games = (c: any): number => c.standings.get(c.userTeamId).gamesPlayed
/** Quiet the thread so the next call can start. */
const clear = (c: any): void => { for (const t of c.phone.talks) if (t.threadId === 'coach') t.state = 'done'; for (const i of c.interactions) if (i.status === 'open') i.status = 'resolved' }
/** Look at the first of his three systems and answer. */
const talk = (c: any, how: string): string => {
  clear(c)
  delete c.phone.lastOf['ccSystem|coach']
  let r = c.phoneStart('coach', 'ccSystem')
  expect(r.options.map((o: any) => o.id)).toEqual(['a', 'b', 'c', 'leave'])
  r = c.phoneAnswer(r.talkId, 'a')
  expect(r.options.map((o: any) => o.id)).toEqual(['now', 'ease', 'try', 'leave'])
  const id = c.phone.talks.find((t: any) => t.id === r.talkId).f.sysId
  c.phoneAnswer(r.talkId, how)
  return id
}

describe('ringing your coach', () => {
  it('his read of a system is the one the games use, and "switch now" is played', () => {
    const c = make(); run(c, 14)
    const h = c.coachTalkHost(), was = c.userTeam.coachSystem
    const id = talk(c, 'now')
    const f = c.phone.talks.filter((t: any) => t.story === 'ccSystem').at(-1).f
    const d = readSystem(h, id).mean - readSystem(h, was).mean
    if (f.read === 'better') expect(d).toBeGreaterThan(0)
    if (f.read === 'worse') expect(d).toBeLessThan(0)
    expect(c.userTeam.coachSystem).toBe(id)
    expect(c.getTeamStaff(c.userTeamId).headCoach.profile.system).toBe(id)
    run(c, 10)
    expect(c.userTeam.coachSystem).toBe(id)
  })

  it('eased in: both are played for six games, then the new one stays', () => {
    const c = make(); run(c, 14)
    const was = c.userTeam.coachSystem, id = talk(c, 'ease'), from = games(c), seen = new Set<string>()
    for (let i = 0; i < 60 && games(c) < from + 6; i++) { seen.add(c.userTeam.coachSystem); c.step() }
    expect([...seen].sort()).toEqual([id, was].sort())
    run(c, 3)
    expect(c.userTeam.coachSystem).toBe(id)
    expect(c.phone.coach.system).toBeUndefined()
  })

  it('five games on trial: he writes with the true results, and "go back" puts everything back', () => {
    const c = make(); run(c, 14)
    const was = c.userTeam.coachSystem, tactics = JSON.stringify(c.userTeam.tactics)
    const before = structuredClone(c.standings.get(c.userTeamId))
    const id = talk(c, 'try')
    expect(c.userTeam.coachSystem).toBe(id)
    // The save comes back in the middle of it.
    const book = JSON.parse(JSON.stringify(c.exportSnapshot('a', 'b'))).phone.coach.system
    expect(book.how).toBe('try')
    for (let i = 0; i < 60 && !c.phone.coach.system?.told; i++) { clear(c); c.step() }
    const d = c.phone.coach.system.done, now = c.standings.get(c.userTeamId)
    expect(d.w + d.l + d.o).toBeGreaterThanOrEqual(5)
    expect(d.w).toBeLessThanOrEqual(now.wins - before.wins)
    const t = c.phone.talks.find((x: any) => x.story === 'ccTried')
    expect(t.options.map((o: any) => o.id)).toEqual(['keep', 'back'])
    c.phoneAnswer(t.id, 'back')
    expect(c.userTeam.coachSystem).toBe(was)
    expect(JSON.stringify(c.userTeam.tactics)).toBe(tactics)
  }, 120_000)

  it('names the men the numbers name, and each button does its thing', () => {
    let earned = 0, cold = 0
    for (const seed of [77, 5, 12]) {
      const c = make(seed); run(c, 30)
      for (const s of ['ccEarn', 'ccSlump', 'ccNeed', 'ccCallUp']) {
        clear(c)
        const r = c.phoneStart('coach', s)
        const f = c.phone.talks.at(-1).f
        for (const m of c.phone.threads.find((t: any) => t.id === 'coach').msgs) expect(m.text, m.text).not.toMatch(/[{}]|undefined|null|NaN/)
        if (s === 'ccEarn' && f.who) { earned++; expect(c.userTeam.lines.forwards.findIndex((x: any) => x.includes(f.manId))).toBe(f.line + 1); c.phoneAnswer(r.talkId, 'up'); const b = c.phone.coach; expect(b.rules.length + b.asks.length).toBe(1) }
        if (s === 'ccSlump' && f.who) { cold++; const log = c.playerGameLog.get(f.manId).filter((e: any) => !e.playoff && e.toi > 0).slice(-5); expect(log.reduce((n: number, e: any) => n + e.goals + e.assists, 0)).toBeLessThanOrEqual(1) }
        if (s === 'ccCallUp') { c.phoneAnswer(r.talkId, 'up'); const up = c.userTeam.roster.includes(f.manId); expect(up || c.phone.threads.find((t: any) => t.id === 'coach').msgs.some((m: any) => m.note)).toBe(true) }
      }
    }
    expect(earned + cold).toBeGreaterThan(0)
  }, 120_000)
})
