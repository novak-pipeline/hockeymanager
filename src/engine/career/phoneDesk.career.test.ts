/** The phone wired into a career (docs/PHONE.md): real facts in, real values out, and nothing moves until the GM answers. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { receive } from '@engine/phone/desk'
import type { PhoneEffect } from '@engine/phone/types'

const make = (seed = 77): any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[0]!) }
const c = make()
for (let i = 0; i < 25; i++) c.step()

describe('the phone in a career', () => {
  it('leaves the season exactly as it was when nobody touches it', () => {
    const quiet = make()
    quiet.tickPhone = () => undefined
    for (let i = 0; i < 25; i++) quiet.step()
    const strip = (x: any): string => JSON.stringify({ ...x.exportSnapshot('a', 'b'), phone: null })
    expect(strip(quiet)).toBe(strip(c))
  })
  it('survives a save, and an old save without a phone loads', () => {
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('a', 'b')))
    expect((Career.fromSnapshot(snap) as any).phone).toEqual(c.phone)
    delete snap.phone
    const old = Career.fromSnapshot(snap) as any
    expect(old.getPhone().rows.every((r: any) => r.threadId)).toBe(true)
    old.step()
    expect(old.phone.lastTick).toBe(old.todayISO())
  })
  it('every effect moves the value it names', () => {
    const p = c.data.players.get(c.userTeam.roster[2])
    const gm = c.data.league.teams.find((t: string) => t !== c.userTeamId)
    const room = c.lockerRooms.get(c.userTeamId)
    p.morale = 60; p.form = 0; room.roomMorale = 60; c.boardState.confidence = 50; c.boardState.patience = 50
    const read: Record<string, [PhoneEffect, () => unknown]> = {
      morale: [{ k: 'morale', playerId: p.id, d: 3 }, () => p.morale],
      form: [{ k: 'form', playerId: p.id, d: 0.5 }, () => p.form],
      room: [{ k: 'room', d: 2 }, () => room.roomMorale],
      gm: [{ k: 'gm', teamId: gm, d: 2 }, () => c.relationshipWith(gm)],
      agent: [{ k: 'agent', name: 'Dale Pruitt', d: 3 }, () => JSON.stringify(c.agentRapport)],
      board: [{ k: 'board', confidence: 2, patience: 1 }, () => c.boardState.confidence + c.boardState.patience * 1000],
      backed: [{ k: 'backed', playerId: p.id }, () => JSON.stringify(p)],
      sit: [{ k: 'sit', playerId: p.id }, () => c.isScratchedFor(p.id)],
      practice: [{ k: 'practice', focus: 'recovery' }, () => c.practiceState.teamFocus],
      leak: [{ k: 'leak', playerId: p.id }, () => JSON.stringify(c.exportSnapshot('a', 'b')).length],
      press: [{ k: 'press', playerId: p.id, agent: 'Dale Pruitt' }, () => c.news.length + JSON.stringify(c.news.slice(0, 2))],
      watch: [{ k: 'watch', playerId: [...c.data.players.keys()].find((id: string) => !c.userTeam.roster.includes(id)) as string }, () => (c.scouting.watchList ?? []).length],
    }
    for (const [name, [e, get]] of Object.entries(read)) {
      const before = get()
      c.applyPhoneEffect(e, {})
      expect(get(), name).not.toEqual(before)
    }
  })
  it('a rival GM told to put it on paper really does, or says he cannot, and other offers stay on the desk', () => {
    const w = c.phoneWorld()
    const gm = w.gms[4]; const m = w.men.find((x: any) => !c.data.players.get(x.id).contract.noTradeClause)
    const other = { offerId: 'zz', partnerTeamId: w.gms[7].teamId, userGivesPlayerIds: [m.id], userGivesPicks: [], userReceivesPlayerIds: [], userReceivesPicks: [], expiresOnDay: 99 }
    c.tradeOffers = [other]
    const t = receive(c.phone, c.phoneHost(), 'feeler', `gm:${gm.teamId}`, { playerId: m.id, name: m.name, last: 'X', teamId: gm.teamId, gmName: gm.name, club: gm.club, city: gm.city, need: 'a winger', voice: 'shark', tight: true })!
    expect(c.getPhone().rings.some((r: any) => r.talkId === t.id)).toBe(true)
    c.phoneCall(t.id, 'take')
    const conv = c.phoneAnswer(t.id, 'paper')
    const his = c.tradeOffers.filter((o: any) => o.partnerTeamId === gm.teamId && o.userGivesPlayerIds.includes(m.id))
    expect(t.f.offered).toBe(his.length > 0)
    expect(!!conv.link).toBe(his.length > 0)
    expect(c.tradeOffers).toContain(other)
    c.tradeOffers = []
  })
  it('says beside every talk who the person is, family included', () => {
    c.phone.favourite = c.userTeam.roster[0]
    const ids = ['coach', 'agm', 'owner', 'staff', 'family:mom', 'family:nephew', `gm:${c.phoneWorld().gms[0].teamId}`, `player:${c.userTeam.roster[0]}`, `scout:${c.getTeamStaff(c.userTeamId).scouts[0].id}`]
    for (const id of ids) {
      const side = c.phoneSide(id)
      expect(side?.lines.length, id).toBeGreaterThan(0)
      for (const l of side.lines) expect(l.v, `${id} ${l.k}`).toMatch(/^(?!.*(undefined|NaN)).+$/)
    }
    receive(c.phone, c.phoneHost(), 'mom', 'family:mom', { when: 'any', playing: true })
    c.phone.threads.find((t: any) => t.id === 'family:mom').msgs.push({ n: 9999, by: 'me', text: 'Sunday.', at: `${c.todayISO()}T18:00` })
    expect(c.phoneSide('family:mom').lines.map((l: any) => l.k)).toContain('lastWrote')
  })
  it('the phone book only lists people with something to talk about, by name', () => {
    const book = c.getPhoneBook()
    expect(book.length).toBeGreaterThan(5)
    for (const b of book) { expect(b.name).toBeTruthy(); expect(b.topics.length).toBeGreaterThan(0) }
    const coach = book.find((b: any) => b.role === 'coach')
    const conv = c.phoneStart(coach.threadId, coach.topics[0].story)
    expect(conv.msgs.length).toBeGreaterThanOrEqual(2)
    for (const x of conv.msgs) expect(x.text).not.toMatch(/\{|undefined|NaN/)
  })
})
