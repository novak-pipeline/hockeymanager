/**
 * Asks that used to sit on the desk for ever (story audit 2026-10 F4, F5):
 *  - an unanswered owner request now lapses after ten days, telegraphed on the
 *    card, with a small dated confidence nick, and frees the desk;
 *  - a scene summoned in the summer and never answered closes at the rollover
 *    instead of filling the open-conversation cap all next season.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function makeCareer(seed: number): { career: Career; c: any } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[0]!)
  return { career, c: career as any }
}

function raiseOwnerAsk(c: any): number {
  for (let day = 1; day < 400; day++) {
    c.maybeGenerateOwnerRequest(day)
    if (c.ownerRequest) return day
  }
  throw new Error('the owner never asked')
}

describe('an ignored owner ask lapses', () => {
  it('says when he wants an answer, waits ten days, then stops asking at a small cost', () => {
    const { career, c } = makeCareer(801)
    const day = raiseOwnerAsk(c)
    const card = career.getInbox().items.find((n) => n.headline === c.ownerRequest.title)
    expect(card?.body).toMatch(/He wants an answer by [A-Z][a-z]{2} \d{1,2}\./)
    expect(career.getOwnerRequest()?.answerBy).toBeTruthy()
    const conf0 = c.boardState.confidence

    c.lapseIgnoredOwnerRequest(day + Career.OWNER_ASK_EXPIRY_DAYS - 1)
    expect(c.ownerRequest, 'still waiting on day 9').not.toBeNull()

    c.lapseIgnoredOwnerRequest(day + Career.OWNER_ASK_EXPIRY_DAYS)
    expect(c.ownerRequest).toBeNull()
    expect(career.getOwnerRequest()).toBeNull()
    const lost = conf0 - c.boardState.confidence
    expect(lost).toBeGreaterThanOrEqual(1)
    expect(lost).toBeLessThanOrEqual(3) // small: never worse than a few points
    const note = c.news.find((n: any) => n.headline === 'The owner stopped asking')
    expect(note?.body).toMatch(/He asked you on [A-Z][a-z]{2} \d{1,2}:/)
    // The desk is clear: the next ask can come.
    expect(raiseOwnerAsk(c)).toBeGreaterThan(0)
  })

  it('an accepted ask is a commitment and is NOT lapsed', () => {
    const { career, c } = makeCareer(802)
    const day = raiseOwnerAsk(c)
    career.respondToOwnerRequest(true)
    c.lapseIgnoredOwnerRequest(day + 40)
    expect(c.ownerRequest?.commitment).toBeTruthy()
  })

  it('an ask left over from last season lapses on the first day of the new one', () => {
    const { c } = makeCareer(803)
    raiseOwnerAsk(c)
    c.ownerRequest.year = c.year - 1
    c.lapseIgnoredOwnerRequest(1)
    expect(c.ownerRequest).toBeNull()
  })
})

describe('the owner never asks for what the market cannot deliver (owner, 2026-11-05)', () => {
  const marketKinds = new Set(['signMarketableStar', 'trimPayroll', 'pushForPlayoffs'])

  it('asks for no trade-market move in the last days before the deadline or after it', () => {
    for (let seed = 810; seed < 830; seed++) {
      const { c } = makeCareer(seed)
      for (let day = c.deadlineDay - 5; day < c.deadlineDay + 60; day++) {
        c.ownerRequest = null
        c.maybeGenerateOwnerRequest(day)
        if (c.ownerRequest) expect(marketKinds.has(c.ownerRequest.kind), `${c.ownerRequest.kind} on day ${day}`).toBe(false)
      }
    }
  })

  it('drops an unanswered market ask when the deadline passes, at no cost', () => {
    const { c } = makeCareer(831)
    raiseOwnerAsk(c)
    c.ownerRequest.kind = 'signMarketableStar'
    c.ownerRequest.day = c.deadlineDay - 2
    const conf = c.boardState.confidence
    const patience = c.boardState.patience
    c.lapseIgnoredOwnerRequest(c.deadlineDay + 1)
    expect(c.ownerRequest).toBeNull()
    expect(c.boardState.confidence).toBe(conf)
    expect(c.boardState.patience).toBe(patience)
    expect(c.news.some((n: any) => n.headline === 'The owner dropped it')).toBe(true)
  })

  it('keeps a commitment the GM already made before the deadline', () => {
    const { career, c } = makeCareer(832)
    raiseOwnerAsk(c)
    c.ownerRequest.kind = 'signMarketableStar'
    career.respondToOwnerRequest(true)
    c.lapseIgnoredOwnerRequest(c.deadlineDay + 1)
    expect(c.ownerRequest?.commitment).toBeTruthy()
  })
})

describe('summer scenes do not silence the next season', () => {
  it('two unanswered summer scenes close, and a concern can be raised again', () => {
    const { career, c } = makeCareer(804)
    const [a, b] = c.userTeam.roster.slice(0, 2).map((id: unknown) => id as string)
    for (const [pid, day] of [[a, 201], [b, 225]] as const) {
      c.interactions.unshift({
        id: `i-summer-${pid}`, playerId: pid, teamId: c.userTeamId as string,
        year: c.year - 1, day, kind: 'unhappy', severity: 'serious', scene: true,
        message: 'A summer scene.', options: [{ id: 'x', label: 'X', tone: 'firm' }], status: 'open',
      })
    }
    expect(c.interactions.filter((i: any) => i.status === 'open')).toHaveLength(2)
    const morale0 = c.data.players.get(a).morale
    c.expireStaleInteractions(1)
    expect(c.interactions.filter((i: any) => i.status === 'open')).toHaveLength(0)
    // A scene was a moment: closing it costs nothing.
    expect(c.data.players.get(a).morale).toBe(morale0)
    expect(c.interactions.find((i: any) => i.id === `i-summer-${a}`).outcome).toMatch(/moment passed/)
    // The desk is free: a fresh season's concern is no longer blocked by the cap.
    const p = c.data.players.get(a)
    p.morale = 20
    p.personality.ambition = 16
    let raised = false
    for (let day = 20; day < 200 && !raised; day += 15) {
      c.maybeRaiseInteractions(day)
      raised = c.interactions.some((i: any) => i.status === 'open')
    }
    expect(raised).toBe(true)
    expect(career.getInbox().interactions?.length ?? 0).toBeGreaterThan(0)
  })

  it('an unanswered summer CONCERN still counts as ignored, with the usual small cost', () => {
    const { c } = makeCareer(805)
    const pid = c.userTeam.roster[3] as string
    c.interactions.unshift({
      id: 'i-summer-concern', playerId: pid, teamId: c.userTeamId as string,
      year: c.year - 1, day: 210, kind: 'future', severity: 'mild',
      message: 'Where do I stand?', options: [{ id: 'x', label: 'X', tone: 'firm' }], status: 'open',
    })
    c.closeLastSeasonsConversations()
    expect(c.interactions[0].status).toBe('resolved')
    expect(c.data.players.get(pid).moraleMemory?.[0]?.kind).toBe('ignored')
  })
})

describe('a stale press conference does not survive a load (loop audit F19)', () => {
  it('a presser more than four days old is gone whenever it is asked for', () => {
    const { career, c } = makeCareer(806)
    c.pressConference = { id: 'pc-old', question: 'After a heavy defeat...', context: '', day: 12, year: c.year }
    c.currentDay = 14
    expect(career.getPressConference()?.id).toBe('pc-old')
    const loaded = Career.fromSnapshot(career.exportSnapshot('t', '2026-11-11T00:00:00.000Z')) as any
    loaded.currentDay = 42
    expect(loaded.getPressConference()).toBeNull()
  })
})

describe('a question about the season expires by the calendar', () => {
  it('an April exit is not asked about on 29 May', () => {
    const { career, c } = makeCareer(807)
    c.phase = 'playoffs'
    let today = '2027-04-24'
    c.todayISO = () => today
    c.askAboutTheExit('Winnipeg Brigade')
    expect(career.getPressConference()?.question).toMatch(/Your season is over/)
    expect(career.getPressConference()?.context).toContain('Winnipeg Brigade')
    today = '2027-04-28'
    expect(career.getPressConference()).not.toBeNull()
    today = '2027-05-29'
    expect(career.getPressConference()).toBeNull()
  })

  it('an old save with an undated question drops it once the summer is on', () => {
    const { career, c } = makeCareer(808)
    c.pressConference = { id: 'pc-undated', question: 'Your season is over.', context: '', day: c.currentDay, year: c.year }
    expect(career.getPressConference()?.id).toBe('pc-undated')
    c.phase = 'offseason'
    expect(career.getPressConference()).toBeNull()
  })
})

describe("the GM's own club is read off the table in season", () => {
  it('a club well clear of the line is not called middle of the league on deadline day', () => {
    const { c } = makeCareer(809)
    c.phase = 'regularSeason'
    c.currentDay = 120
    for (const tid of c.data.league.teams) {
      const mine = tid === c.userTeamId
      Object.assign(c.standings.get(tid), { gamesPlayed: 60, wins: mine ? 35 : 27, losses: mine ? 20 : 27, overtimeLosses: mine ? 5 : 6, points: mine ? 75 : 60 })
    }
    c.tableReadCache = null
    // The roster on paper is as ordinary as it gets.
    const ranks = new Map(c.data.league.teams.map((t: string) => [t, 16]))
    const read = c.livePostureFor(c.userTeamId, ranks)
    expect(read.reason).toMatch(/^on pace to clear the playoff line by \d+ points$/)
    expect(read.posture).toBe('contend')
    // Before there is a table to read, it is the roster that speaks.
    for (const tid of c.data.league.teams) Object.assign(c.standings.get(tid), { gamesPlayed: 3, points: 3 })
    c.tableReadCache = null
    expect(c.livePostureFor(c.userTeamId, ranks).reason).toMatch(/roster/)
  })
})
