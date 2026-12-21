/**
 * Where the offseason lives in the rail. Owner, 2026-12-06: "the screen for
 * offseason stuff needs its own dedicated easier to find area".
 */
import { describe, expect, it } from 'vitest'
import { buildNav } from './navConfig'

describe('where the desk lives', () => {
  it('in the offseason it is its own item in the rail, right under the inbox, with the draft beside it', () => {
    const nav = buildNav('offseason')
    const i = nav.findIndex((n) => n.id === 'offseason')
    expect(nav[i - 1]?.id).toBe('inbox')
    expect(nav[i]?.screen).toBe('offseason')
    expect(nav[i]?.badge).toBe('offseason')
    expect(nav[i]?.subTabs?.map((t) => t.id)).toEqual(['offseason', 'draftLottery', 'combine', 'draft'])
    // One home only: Competitions no longer claims it.
    expect(nav.filter((n) => n.match.includes('offseason')).map((n) => n.id)).toEqual(['offseason'])
  })

  it('in season the rail has no Offseason item, and old deep links still resolve', () => {
    const nav = buildNav('regularSeason')
    expect(nav.some((n) => n.id === 'offseason')).toBe(false)
    expect(nav.find((n) => n.id === 'competitions')?.match).toContain('offseason')
  })
})

describe('where the playoffs live', () => {
  it('while they run they are their own item in the rail, under the inbox, and only there', () => {
    const nav = buildNav('playoffs')
    const i = nav.findIndex((n) => n.id === 'playoffs')
    expect(nav[i - 1]?.id).toBe('inbox')
    expect(nav[i]?.screen).toBe('playoffs')
    expect(nav.filter((n) => n.match.includes('playoffs')).map((n) => n.id)).toEqual(['playoffs'])
    // The bracket and the spring's own statistics sit side by side.
    expect(nav[i]?.subTabs?.map((t) => t.id)).toEqual(['playoffs', 'playoffStats'])
    expect(nav.filter((n) => n.match.includes('playoffStats')).map((n) => n.id)).toEqual(['playoffs'])
  })

  it('in season Competitions offers the projected bracket; in the summer the bracket and its stats', () => {
    const season = buildNav('regularSeason').find((n) => n.id === 'competitions')!
    expect(season.subTabs?.map((t) => t.id)).toContain('playoffs')
    const summer = buildNav('offseason').find((n) => n.id === 'competitions')!
    expect(summer.subTabs?.map((t) => t.id)).toEqual(expect.arrayContaining(['playoffs', 'playoffStats']))
  })

  it('the rest of the year the bracket stays reachable from Competitions', () => {
    const nav = buildNav('offseason')
    expect(nav.some((n) => n.id === 'playoffs')).toBe(false)
    expect(nav.find((n) => n.id === 'competitions')?.match).toContain('playoffs')
  })
})
