import { expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { albumPages, settleAlbum } from './cardAlbum'
import { type CardDesk, stampPacks } from './cardDesk'
import { clubGoals, goalPool } from './cardGoals'
import { emptyCards, type Card } from './cardPacks'

it('fills every visible pocket with distinct printable players in the bare league and hides impossible pages', () => {
  const data = generateLeague({seed:4242})
  const career = new Career(data,4242,data.league.teams[0]!)
  const d = (career as unknown as {cardDesk():CardDesk}).cardDesk()
  const pages = albumPages(d)
  expect(pages.length).toBeGreaterThanOrEqual(150)
  const pool = d.world.pool()
  const cards = pool.flatMap(({pid},i) => {
    const facts = d.world.facts(pid)!
    return ['holo','gold','prism','one'].map((fin,j) => ({
      ...facts, pid, id:String(i*4+j), y:d.world.year-4+j, rc: facts.rookie ? 1 : undefined, fin, print:'base', tier:1
    } as Card))
  })
  d.state.cards = cards
  const filled = new Map(albumPages(d).map(p => [p.id,p.have]))
  for (const p of pages) {
    expect(new Set(p.slots.map(x=>x.pid)).size,p.id).toBe(p.need)
    expect(filled.get(p.id),p.id).toBe(p.need)
  }
  delete d.state.album
  settleAlbum(d)
  stampPacks(d)
  expect(d.state.packs).toHaveLength(5)
  settleAlbum(d)
  stampPacks(d)
  expect(d.state.packs).toHaveLength(5)
  d.state = emptyCards(2026)
  d.world.pool = () => []
  expect(albumPages(d)).toEqual([])
})

it('deals three different goals and enforces a rolling seven-day swap', () => {
  expect(new Set(goalPool.map(g=>g.stat+g.need)).size).toBeGreaterThanOrEqual(80)
  const s = emptyCards(2026)
  const game = {year:2026,day:3,seed:1,club:'A',roster:[]}
  const board = clubGoals(s,game)
  expect(new Set(board.goals.map(g=>g.stat)).size).toBe(3)
  const first = board.goals[0]
  clubGoals(s,game,0)
  expect(board.goals[0]).not.toEqual(first)
  const second = board.goals[1]
  clubGoals(s,{...game,day:9},1)
  expect(board.goals[1]).toBe(second)
  clubGoals(s,{...game,day:10},1)
  expect(board.goals[1]).not.toBe(second)
})
