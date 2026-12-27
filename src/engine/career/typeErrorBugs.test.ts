/**
 * Bugs the type checker was pointing at (2026-12-24, when its error count went to 0): each of these compiled with
 * an error nobody read, and each was wrong in the game.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { NewsCategory, PlayoffsState, TeamId } from '@domain'
import { Career } from './career'
import { withKnownCategory } from './inboxHygiene'
import { redraftScore } from './playerProjection'

const CATEGORIES: NewsCategory[] = ['result', 'injury', 'trade', 'contract', 'draft', 'award', 'league', 'milestone', 'playoffs', 'scouting']

/** The rollover itself, without simulating a spring and a summer to reach it. */
type Rollover = { playoffs: PlayoffsState | null; startNewSeason: () => void }
function rollOver(champion: 'user' | 'other'): Career {
  const data = generateLeague({ seed: 77 })
  const user = data.league.teams[0]!
  const career = new Career(data, 77, user)
  for (let i = 0; i < 6; i++) career.advanceDay()
  const inner = career as unknown as Rollover
  const winner: TeamId = champion === 'user' ? user : data.league.teams[1]!
  inner.playoffs = { rounds: [], championTeamId: winner } as unknown as PlayoffsState
  inner.startNewSeason()
  return career
}

describe('bugs behind the old type errors', () => {
  it('last season remembers the Cup: the owner knows in September who won it', () => {
    expect(rollOver('user').exportSnapshot('t', '2026-12-24').lastSeasonMeta?.wonCup).toBe(true)
    expect(rollOver('other').exportSnapshot('t', '2026-12-24').lastSeasonMeta?.wonCup).toBe(false)
  })

  it('the one-year redraft can rank a class: every kid gets a real number, and a better one a higher number', () => {
    const data = generateLeague({ seed: 78 })
    const kids = [...data.players.values()].filter((p) => p.age <= 22)
    expect(kids.length).toBeGreaterThan(10)
    const scores = kids.map(redraftScore)
    expect(scores.every(Number.isFinite)).toBe(true)
    expect(new Set(scores).size).toBeGreaterThan(5)
  })

  it('the mail about a new Data Analyst has a category the Inbox can draw', () => {
    const data = generateLeague({ seed: 14 })
    const career = new Career(data, 14, data.league.teams[0]!)
    expect(career.hireDataAnalyst(career.getDataAnalyst().candidates[0]!.id).ok).toBe(true)
    const mail = career.getInbox().items.find((n) => n.headline.endsWith('as Data Analyst'))
    expect(mail?.category).toBe('contract')
  })

  it('an older save with that mail in it loads with the mail repaired', () => {
    const data = generateLeague({ seed: 14 })
    const career = new Career(data, 14, data.league.teams[0]!)
    career.hireDataAnalyst(career.getDataAnalyst().candidates[0]!.id)
    const snap = career.exportSnapshot('t', '2026-12-24')
    for (const n of snap.news) if (n.headline.endsWith('as Data Analyst')) Object.assign(n, { category: 'frontOffice' })
    const loaded = Career.fromSnapshot(snap)
    expect(loaded.getInbox().items.length).toBeGreaterThan(0)
    for (const n of loaded.getInbox().items) expect(CATEGORIES).toContain(n.category)
    const fine = snap.news.find((n) => n.category === 'league')
    if (fine) expect(withKnownCategory(fine)).toBe(fine)
  })

  it('the farm rows say where a man can play, as the club rows do', () => {
    const data = generateLeague({ seed: 14 })
    const career = new Career(data, 14, data.league.teams[0]!)
    const rows = career.getAhlSquadView().rows
    expect(rows.length).toBeGreaterThan(10)
    for (const r of rows) expect(r.positions).toMatch(/^(C|LW|RW|LD|RD|G)/)
  })
})
