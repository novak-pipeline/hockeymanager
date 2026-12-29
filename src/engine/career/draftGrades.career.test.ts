/**
 * The draft report card, end to end on a generated league: the columnist marks
 * against the public list the draft board shows, as it stood on draft morning.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, TeamId } from '@domain'
import { Career } from './career'
import { letterIndex, type DraftClassRecord } from './draftGrades'

const SEED = 7171
const c = (career: Career): any => career

function fresh(seed = SEED): { career: Career; user: TeamId } {
  const data = generateLeague({ seed })
  const user = data.league.teams[0]!
  return { career: new Career(data, seed, user), user }
}

function toDraft(career: Career): void {
  c(career).enterOffseason()
  for (let i = 0; i < 20 && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
  expect(career.draftPending()).toBe(true)
}

function finishDraft(career: Career): void {
  career.autoDraft()
  career.advanceOffseason()
}

const newsWith = (career: Career, kind: string) =>
  c(career).news.filter((n: { press?: { kind: string } }) => n.press?.kind === kind)

describe('draft day on a generated league', () => {
  let career: Career
  let record: DraftClassRecord
  let onScreen: Map<string, number>
  beforeAll(() => {
    career = fresh().career
    toDraft(career)
    onScreen = new Map(career.getDraft()!.prospects.map((p) => [p.playerId, p.rank]))
    finishDraft(career)
    record = c(career).draftGrades.classes[0]
  }, 120_000)

  it('grades every club, on a real spread of letters', () => {
    expect(record.clubs).toHaveLength(c(career).data.league.teams.length)
    const letters = new Map<string, number>()
    for (const club of record.clubs) letters.set(club.letter, (letters.get(club.letter) ?? 0) + 1)
    expect(letters.size).toBeGreaterThanOrEqual(6)
    expect(Math.max(...letters.values()) / record.clubs.length).toBeLessThanOrEqual(0.34)
  })

  it('gives every man the public rank the draft board showed that morning, and it does not move afterwards', () => {
    expect(record.boardKind).toBe('analyst')
    const [card] = newsWith(career, 'draft grades')
    expect(card.body).toMatch(/consensus board/i)
    expect(card.body).not.toMatch(/my own list|my list/i)
    const picks = record.clubs.flatMap((x) => x.picks)
    expect(picks.length).toBeGreaterThan(90)
    for (const p of picks) expect(p.rank, p.name).toBe(onScreen.get(p.playerId))
    // ranked afresh later, and through a save: the card keeps its numbers
    const cls = c(career).data.league.draftClasses.find((x: { year: number }) => x.year === record.year)
    const was = (cls?.prospects ?? []).map((x: { rank: number }) => x.rank)
    cls?.prospects.forEach((x: { rank: number }, i: number) => { x.rank = 999 - i })
    const later: DraftClassRecord = c(Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-01-01'))))).draftGrades.classes[0]
    cls?.prospects.forEach((x: { rank: number }, i: number) => { x.rank = was[i] })
    for (const p of later.clubs.flatMap((x) => x.picks)) expect(p.rank, p.name).toBe(onScreen.get(p.playerId))
  })

  it('the card names every club, the steal and the reach, and prints no rating', () => {
    const [card] = newsWith(career, 'draft grades')
    for (const club of record.clubs) expect(card.body).toContain(`${club.name}: `)
    const all = record.clubs.flatMap((x) => x.picks)
    const steal = all.find((p) => p.playerId === record.storylines.stealId)!
    const reach = all.find((p) => p.playerId === record.storylines.reachId)!
    expect(card.body).toContain(steal.name)
    expect(card.body).toContain(reach.name)
    expect(card.body).not.toMatch(/\{|\bundefined\b|NaN|%/)
    expect(card.body).not.toMatch(/overall \d|potential/i)
  })

  it('the GM gets his own piece, with the letter from the card and who needs a deal', () => {
    const mine = record.clubs.find((x) => x.teamId === record.userTeamId)!
    const [own] = newsWith(career, 'draft grade')
    expect(own.headline + own.body).toContain(mine.letter)
    expect(own.teamId).toBe(record.userTeamId)
    for (const p of mine.picks) expect(own.body).toContain(p.name)
    const unsigned = mine.picks.filter((p) => c(career).isUnsignedPick(c(career).data.players.get(p.playerId)))
    expect(unsigned.length).toBeGreaterThan(0)
    for (const p of unsigned) expect(own.body).toContain(p.name)
    expect(own.body).not.toMatch(/\{|\bundefined\b|NaN/)
  })

  it('the pieces land on the desk and the Feed', () => {
    const inbox = career.getInbox().items.map((n) => n.headline)
    expect(inbox).toContain(newsWith(career, 'draft grades')[0].headline)
    expect(inbox).toContain(newsWith(career, 'draft grade')[0].headline)
    const posts = c(career).feedPosts.filter((p: { authorId?: string; body: string }) => p.authorId === 'analyst')
    expect(posts.some((p: { body: string }) => /Carver|card|graded/i.test(p.body))).toBe(true)
  })

  it('the History screen can read it again', () => {
    const view = career.getHistory().draftGrades!
    expect(view).toHaveLength(1)
    expect(view[0]!.ownList).toBe(false)
    expect(view[0]!.clubs.some((x) => x.isUser)).toBe(true)
    expect(view[0]!.pieces.map((p) => p.kind)).toEqual(['card', 'own'])
  })

  it('survives a save, and an old save loads with no history', () => {
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-01-01')))
    expect(c(Career.fromSnapshot(snap)).draftGrades.classes[0].clubs).toHaveLength(record.clubs.length)
    delete snap.draftGrades
    expect(c(Career.fromSnapshot(snap)).draftGrades.classes).toEqual([])
  }, 60_000)

  it('runs once per class', () => {
    const n = newsWith(career, 'draft grades').length
    c(career).publishDraftGrades()
    expect(newsWith(career, 'draft grades').length).toBe(n)
  })
})

describe('edges of draft day', () => {
  it('a club with no picks gets an honest incomplete, and the GM still gets a piece', () => {
    const { career, user } = fresh(7172)
    toDraft(career)
    const os = c(career).offseason
    // Every pick the GM's club held goes to the next club before the draft opens.
    const other = c(career).data.league.teams[1]
    for (const pick of os.draft.order) if (pick.ownerTeamId === user) pick.ownerTeamId = other
    finishDraft(career)
    const record: DraftClassRecord = c(career).draftGrades.classes[0]
    const mine = record.clubs.find((x) => x.teamId === (user as string))!
    expect(mine.letter).toBe('INC')
    expect(record.clubs[record.clubs.length - 1]!.teamId).toBe(user)
    const [card] = newsWith(career, 'draft grades')
    expect(card.body).toContain(`${mine.name}: incomplete.`)
    const [own] = newsWith(career, 'draft grade')
    expect(own.headline + own.body).toMatch(/incomplete|sit out|no grade|No picks/i)
    expect(own.body).not.toMatch(/\{|\bundefined\b/)
  }, 120_000)

  it('a save from before draft morning was filed still gets a card', () => {
    const { career } = fresh(7173)
    toDraft(career)
    const d = c(career).offseason.draft
    delete d.publicBoard
    delete d.publicBoardKind
    delete d.scoutReads
    finishDraft(career)
    const record: DraftClassRecord = c(career).draftGrades.classes[0]
    expect(record.boardKind).toBe('proxy')
    expect(record.clubs.flatMap((x) => x.picks).some((p) => p.rank !== null)).toBe(true)
  }, 120_000)
})

describe('three and five years on', () => {
  /** Put a career on a drafted man, as the archive would hold it. */
  function played(p: Player, gp: number, goals: number): void {
    p.stats.push({
      season: 2030, league: 'nhl', teamId: 'x', gamesPlayed: gp, shutouts: 0,
      ev: { goals, assists: goals, shots: 0 }, pp: { goals: 0, assists: 0, shots: 0 }, pk: { goals: 0, assists: 0, shots: 0 },
    } as never)
  }

  it('the re-grade quotes the old letter, reads what happened, and the review names the scouts', () => {
    const { career, user } = fresh(7174)
    toDraft(career)
    const d = c(career).offseason.draft
    finishDraft(career)
    const record: DraftClassRecord = c(career).draftGrades.classes[0]
    const players = c(career).data.players
    const all = record.clubs.flatMap((x) => x.picks)

    // The man the writer called the reach became a star. The GM's first pick,
    // rated high by a named scout, came to nothing.
    const reach = all.find((p) => p.playerId === record.storylines.reachId)!
    played(players.get(reach.playerId), 240, 90)
    const mine = record.clubs.find((x) => x.teamId === (user as string))!
    record.scoutReads = [
      { playerId: mine.picks[0]!.playerId, name: mine.picks[0]!.name, scoutName: 'Nils Lund', role: 'Top-six F', high: true },
      { playerId: mine.picks[1]!.playerId, name: mine.picks[1]!.name, scoutName: 'Ada Kerr', role: 'Top-pair D', high: true },
    ]
    played(players.get(mine.picks[1]!.playerId), 180, 40)

    c(career).data.league.season.year = d.year + 2 // the draft three years on
    c(career).publishDraftRegrades()
    const [regrade] = newsWith(career, 'draft regrade')
    expect(regrade.press.byline).toBe(record.byline)
    expect(regrade.body).toContain(reach.name)
    expect(regrade.body).toMatch(/240 games/)
    expect(regrade.body).toMatch(/I had that wrong|I was wrong|I owe|saw it and I didn't/)
    expect(regrade.body).toMatch(/ then, [A-F][+-]? now\./)
    expect(regrade.body).not.toMatch(/\{|\bundefined\b|NaN/)

    const stored = c(career).draftGrades.classes[0] as DraftClassRecord
    expect(stored.regrades.map((r) => r.years)).toEqual([3])
    const reachClub = record.clubs.find((x) => x.picks.some((p) => p.playerId === reach.playerId))!
    const now = stored.regrades[0]!.clubs.find((x) => x.teamId === reachClub.teamId)!
    expect(letterIndex(now.letter)).toBeLessThan(letterIndex(reachClub.letter))

    const [review] = newsWith(career, 'draft review')
    expect(review.body).toContain('Nils Lund')
    expect(review.body).toContain('Ada Kerr')
    expect(review.body).toMatch(/a top-six forward|a top-pair defenceman/)

    // Once only, then the five-year mark, and the original letters never move.
    const letters = stored.clubs.map((x) => x.letter)
    c(career).publishDraftRegrades()
    expect(newsWith(career, 'draft regrade')).toHaveLength(1)
    c(career).data.league.season.year = d.year + 4
    c(career).publishDraftRegrades()
    expect(stored.regrades.map((r) => r.years)).toEqual([3, 5])
    expect(stored.clubs.map((x) => x.letter)).toEqual(letters)
    expect(newsWith(career, 'draft regrade')).toHaveLength(2)
    const view = career.getHistory().draftGrades![0]!
    expect(view.clubs[0]!.regrades.map((r) => r.years)).toEqual([3, 5])
    expect(view.pieces.filter((p) => p.kind === 'regrade').map((p) => p.years)).toEqual([3, 5])
  }, 120_000)
})
