import { describe, expect, it } from 'vitest'
import { buildOpeningNight, openerDateLabel, type OpeningNightFacts } from './openingNight'

const base: OpeningNightFacts = {
  date: '2026-10-01',
  opponentTeamId: 'edm',
  opponentName: 'Edmonton Klondikers',
  home: true,
  seasonGames: 82,
  rivalryLabel: null,
  promises: [],
  injured: [],
  unsettled: [],
  debuts: [],
  oldClub: [],
  revenge: [],
}

const BANNED = /delve|testament|tapestry|showcase|pivotal|crucial|journey|only time will tell|remains to be seen|undefined|\{|\}|NaN/i

describe('opening night hook', () => {
  it('reads the date the way a schedule does', () => {
    expect(openerDateLabel('2026-10-01')).toBe('Thursday, October 1')
  })

  it('leads with the GM\'s own board-room words over everything else', () => {
    const v = buildOpeningNight({
      ...base,
      promises: [{ to: 'board', text: 'Finish 8th or better — your own raised bar' }],
      debuts: [{ playerId: 'p1', name: 'Carl Quist', age: 20, position: 'C' }],
      mandateText: 'Make the playoffs.',
    })
    expect(v.headlineKind).toBe('promise')
    expect(v.headline).toBe('You told the owner "Finish 8th or better". The count starts Thursday, home to the Edmonton Klondikers.')
    expect(v.threads.map((t) => t.kind)).toEqual(['story', 'stakes'])
    expect(v.threads[0]!.playerId).toBe('p1')
  })

  it('quotes the owner one promise, not two', () => {
    const v = buildOpeningNight({
      ...base,
      promises: [{ to: 'board', text: 'Finish first overall' }, { to: 'board', text: 'A playoff berth' }],
      debuts: [{ playerId: 'p1', name: 'Carl Quist', age: 20, position: 'C' }],
    })
    expect(v.headline).toContain('first overall')
    expect(JSON.stringify(v.threads)).not.toContain('playoff berth')
  })

  it('makes a hurt key man the crisis, ahead of the stories', () => {
    const v = buildOpeningNight({
      ...base,
      home: false,
      injured: [
        { playerId: 'a', name: 'Depth Guy', description: 'Sprained wrist', gamesRemaining: 9, key: false },
        { playerId: 'b', name: 'Bo Holm', description: 'Knee sprain', gamesRemaining: 6, key: true },
      ],
      debuts: [{ playerId: 'p1', name: 'Carl Quist', age: 20, position: 'C' }],
    })
    expect(v.headlineKind).toBe('crisis')
    expect(v.playerId).toBe('b')
    expect(v.headline).toContain('Bo Holm won\'t be in the lineup Thursday: knee sprain, out about 6 games')
    expect(v.headline).toContain('at the Edmonton Klondikers')
    expect(v.matchup).toBe('At the Edmonton Klondikers')
  })

  it('uses the debut, the old club and the rivalry when nothing is on fire', () => {
    const v = buildOpeningNight({
      ...base,
      rivalryLabel: 'Rivalry Night',
      debuts: [{ playerId: 'p1', name: 'Carl Quist', age: 20, position: 'C' }],
      oldClub: [{ playerId: 'p2', name: 'Wade Nyberg', via: 'trade' }],
    })
    expect(v.headlineKind).toBe('story')
    expect(v.headline).toContain('Wade Nyberg')
    expect(v.threads.some((t) => t.text.includes('Carl Quist, 20, plays his first big-league game'))).toBe(true)
    expect(v.threads.some((t) => t.text.includes('Rivalry Night'))).toBe(true)
  })

  it('always has something specific to say: the owner\'s bar and the date', () => {
    const v = buildOpeningNight({ ...base, mandateText: 'Anything short of a championship is failure.' })
    expect(v.headline).toBe('The owner\'s bar is "Anything short of a championship is failure". Night one of 82 is Thursday, home to the Edmonton Klondikers.')
    const bare = buildOpeningNight(base)
    expect(bare.headline).toBe('Night one of 82 is Thursday, home to the Edmonton Klondikers.')
    expect(bare.threads).toEqual([])
  })

  it('never more than three threads, never an unfilled slot or a banned word', () => {
    const v = buildOpeningNight({
      ...base,
      rivalryLabel: 'Grudge Match',
      mandateText: 'Make the playoffs',
      promises: [{ to: 'player', text: 'More ice time', playerId: 'x', playerName: 'Owen Xiong', dueDate: 'November 20' }],
      injured: [{ playerId: 'b', name: 'Bo Holm', description: 'Concussion', gamesRemaining: 1, key: true }],
      unsettled: [{ playerId: 'u', name: 'Niklas Xiong', kind: 'tradeRequest' }],
      debuts: [{ playerId: 'p1', name: 'Carl Quist', age: 20, position: 'C' }, { playerId: 'p3', name: 'Ivan Quist', age: 19, position: 'D' }],
      revenge: [{ playerId: 'r', name: 'Mason Lindqvist', via: 'signing', year: 2026 }],
    })
    expect(v.threads.length).toBe(3)
    expect(v.headline).toContain('Owen Xiong has your word: "More ice time", due by November 20')
    for (const line of [v.headline, ...v.threads.map((t) => t.text)]) expect(line).not.toMatch(BANNED)
    expect(v.threads.map((t) => t.kind)).toEqual(['crisis', 'story', 'stakes'])
  })
})
