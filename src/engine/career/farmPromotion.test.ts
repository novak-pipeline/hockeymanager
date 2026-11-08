import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, Team } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */

function farmForward(data: ReturnType<typeof generateLeague>, nhl: Team): Player {
  const ahl = data.teams.get(nhl.affiliateId!)!
  return ahl.roster.map((id) => data.players.get(id)!).find((p) => p.position === 'W' || p.position === 'C')!
}

function makeKid(p: Player): void {
  p.age = 21
  p.contract = { ...p.contract, twoWay: true }
  p.injuryStatus = null
  // Rated well clear of anyone an NHL club dresses.
  p.baseOverall = 99
}

describe('Career — in-season farm recalls on merit', () => {
  it('an AI club recalls a waiver-exempt farm forward who clearly outrates its weakest dressed forward', () => {
    const data = generateLeague({ seed: 41 })
    const career = new Career(data, 41, data.league.teams[0]!) as any
    career.phase = 'regularSeason'
    const ai = data.teams.get(data.league.teams[1]!)!
    const kid = farmForward(data, ai)
    makeKid(kid)
    ai.finances.salaryCap = 1e12
    expect(ai.roster.includes(kid.id)).toBe(false)
    career.reviewAiFarmPromotions(7)
    expect(ai.roster.includes(kid.id)).toBe(true)
    expect(data.teams.get(ai.affiliateId!)!.roster.includes(kid.id)).toBe(false)
  })

  it('leaves a farm man who is not clearly better where he is', () => {
    const data = generateLeague({ seed: 41 })
    const career = new Career(data, 41, data.league.teams[0]!) as any
    career.phase = 'regularSeason'
    const ai = data.teams.get(data.league.teams[1]!)!
    const ahl = data.teams.get(ai.affiliateId!)!
    const before = new Set(ai.roster.map(String))
    // Every farm forward rated at or below the weakest dressed NHL forward.
    const dressed = new Set(ai.lines.forwards.flat().map(String))
    const weakest = Math.min(...ai.roster.map((id) => data.players.get(id)!).filter((p) => dressed.has(p.id as string)).map((p) => ratedOverall(p)))
    for (const id of ahl.roster) {
      const p = data.players.get(id)!
      if (p.position === 'D' || p.position === 'G') continue
      p.baseOverall = Math.max(1, weakest - 10)
    }
    for (const id of ahl.roster) {
      const p = data.players.get(id)!
      if (p.position === 'D') p.baseOverall = 1
    }
    career.reviewAiFarmPromotions(7)
    expect(new Set(ai.roster.map(String))).toEqual(before)
  })

  it('never touches the GM\'s club', () => {
    const data = generateLeague({ seed: 41 })
    const userId = data.league.teams[0]!
    const career = new Career(data, 41, userId) as any
    career.phase = 'regularSeason'
    const me = data.teams.get(userId)!
    const kid = farmForward(data, me)
    makeKid(kid)
    me.finances.salaryCap = 1e12
    career.reviewAiFarmPromotions(7)
    expect(me.roster.includes(kid.id)).toBe(false)
  })

  it('does nothing outside the regular season', () => {
    const data = generateLeague({ seed: 41 })
    const career = new Career(data, 41, data.league.teams[0]!) as any
    career.phase = 'playoffs'
    const ai = data.teams.get(data.league.teams[1]!)!
    const kid = farmForward(data, ai)
    makeKid(kid)
    ai.finances.salaryCap = 1e12
    career.reviewAiFarmPromotions(7)
    expect(ai.roster.includes(kid.id)).toBe(false)
  })
})
