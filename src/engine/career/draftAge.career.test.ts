/** Who may be drafted: 18 by 15 September of the draft year (domain/birth.ts). Careers from before the rule keep their own. */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { birthdayOf, lateBorn } from '@domain/birth'
import type { Player } from '@domain/player'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = 4107
const data = generateFictionalWorld({ seed: SEED })
const career: any = new Career(data, SEED, data.league.teams[2]!)
const amateurs = (c: any): Player[] => [...c.data.players.values()].filter((p: Player) => c.isAmateurWorldPlayer(p.id))
const reload = (c: any, change?: (league: any) => void): any => {
  const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString())))
  const back: any = Career.fromSnapshot(snap)
  change?.(back.data.league)
  return back
}

describe('the 15 September rule', () => {
  it('a new career drafts by it: only men who are 18 in time are in the class', () => {
    expect(career.data.league.draftAge).toBe('sept15')
    // (everybody turns one older before the class is drawn up)
    const june = reload(career), year = june.comingDraftYear() as number
    for (const p of june.data.players.values()) p.age++
    const cls: Player[] = june.realDraftEligibles()
    expect(cls.length).toBeGreaterThan(224)
    for (const p of cls) {
      const { month, day } = birthdayOf(p)
      expect((year - p.age + 18) * 10000 + month * 100 + day).toBeLessThanOrEqual(year * 10000 + 915)
    }
    // (the late boys of the year before are in it for the first time)
    expect(cls.some((p) => p.age === 19 && lateBorn(p))).toBe(true)
    delete june.data.league.draftAge
    expect(june.realDraftEligibles().some((p: Player) => p.age === 18 && lateBorn(p))).toBe(true)
  })

  it('a late boy is told the draft a year later, and gets two drafts like the others', () => {
    const next = career.comingDraftYear() as number
    const find = (age: number, late: boolean): Player => amateurs(career).find((p) => p.age === age && lateBorn(p) === late && !p.nhlDrafted)!
    const late = find(17, true)
    expect(career.draftLineFor(find(17, false))).toBe(`Eligible for the ${next} draft`)
    expect(career.draftLineFor(late)).toBe(`First eligible for the ${next + 1} draft`)
    expect(career.draftLineFor(find(18, true))).toBe(`Eligible for the ${next} draft`)
    expect(career.draftLineFor(find(18, false))).toBe(`Passed over in ${next - 1}, eligible again in ${next}`)
    expect(career.draftLineFor(find(19, true))).toBe(`Passed over in ${next - 1}, eligible again in ${next}`)
    expect(career.draftLineFor(find(19, false))).toBe('Undrafted')
    const chances = (p: Player): number[] => [17, 18, 19, 20, 21].filter((age) => career.isEntryDraftEligible({ ...p, age }))
    expect(chances(find(17, false))).toEqual([18, 19])
    expect(chances(late)).toEqual([19, 20])
    const profile = career.getPlayer(late.id)
    const { month, day } = birthdayOf(late)
    expect(profile.bio.birthDate).toBe(`${next - 18}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`)
    expect(profile.draftLine).toBe(`First eligible for the ${next + 1} draft`)
  })

  it('the rule and the birth dates are kept through a save', () => {
    const back = reload(career)
    expect(back.data.league.draftAge).toBe('sept15')
    for (const p of amateurs(career).slice(0, 200)) expect(back.birthDateOf(back.data.players.get(p.id))).toBe(career.birthDateOf(p))
  })

  it('a save from before the rule goes on by the year, and shows no dates', () => {
    const old = reload(career, (league) => { delete league.draftAge })
    const late = amateurs(old).find((p) => p.age === 17 && lateBorn(p) && !p.nhlDrafted)!
    expect(old.inComingDraft(late)).toBe(true)
    expect(old.draftLineFor(late)).toBe(`Eligible for the ${old.comingDraftYear()} draft`)
    expect(old.getPlayer(late.id).bio.birthDate).toBeUndefined()
    const again = reload(old)
    expect(again.data.league.draftAge).toBeUndefined()
  })
})
