/** A rival's offer sheet pays the GM with the rival's own picks, not with copies of them: on Max's save one pick stood
 *  twice in the draft order, so the club that held it picked first and second (2026-12-27). */
import { expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
it('letting an RFA walk moves the picks and makes none; an old save with a copy loses the rival\'s', () => {
  const data = generateLeague({ seed: 88 })
  const career = new Career(data, 88, data.league.teams[0]!)
  career.startAtOffseason()
  const c = career as any
  c.offseason.stage = 'resign'
  const uid = c.userTeamId as string
  const key = (p: any): string => `${p.year}|${p.round}|${p.originalTeamId}`
  const twice = (x: any): number => x.picks.length - new Set(x.picks.map(key)).size
  const man = c.userTeam.roster.map((id: any) => c.resolve(id)).filter((p: any) => p.position !== 'G')[0]
  const suitor = data.league.teams[5]!
  c.data.teams.get(suitor).finances.salaryCap = 500_000_000
  const before = c.picks.length
  const mine = c.picks.filter((p: any) => p.ownerTeamId === uid).length
  c.offerSheets = [{ playerId: man.id, fromTeamId: suitor, salary: 9_000_000, years: 5, decideDay: 3 }]
  const slots = c.offerSheetCompSlots(9_000_000)
  expect(slots.length).toBeGreaterThan(0)
  expect(career.declineOfferSheet(man.id).ok).toBe(true)
  expect(twice(c)).toBe(0)
  expect(c.picks.length).toBe(before)
  expect(c.picks.filter((p: any) => p.ownerTeamId === uid)).toHaveLength(mine + slots.length)

  // The fault as old saves carry it.
  const paid = c.picks.find((p: any) => p.originalTeamId === suitor && p.ownerTeamId === uid)
  c.picks.unshift({ ...paid, ownerTeamId: suitor })
  const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', new Date(0).toISOString())))) as any
  expect(twice(loaded)).toBe(0)
  expect(loaded.picks.find((p: any) => key(p) === key(paid)).ownerTeamId).toBe(uid)
}, 240_000)
