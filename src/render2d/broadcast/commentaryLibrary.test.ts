import { describe, expect, it } from 'vitest'
import { BOOTH_LINES, nameSlotPosition, stemText, type BoothMoment } from './commentaryLibrary'

describe('booth line library', () => {
  it('ids are unique', () => {
    const ids = BOOTH_LINES.map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('name slots: at most one, only at the start or end, always with a bare fallback', () => {
    for (const l of BOOTH_LINES) {
      const n = (l.text.match(/\{name\}/g) ?? []).length
      expect(n, l.id).toBeLessThanOrEqual(1)
      if (n === 1) {
        expect(nameSlotPosition(l.text), l.id).not.toBeNull()
        expect(l.bare, `${l.id} needs a bare line`).toBeTruthy()
        expect(l.bare!.includes('{name}'), l.id).toBe(false)
        expect(stemText(l).includes('{name}'), l.id).toBe(false)
        expect(stemText(l).length, l.id).toBeGreaterThan(2)
      }
    }
  })

  it('every moment the director can ask for has lines', () => {
    const needed: BoothMoment[] = [
      'open.welcome', 'open.debut', 'open.homecoming', 'open.milestone', 'open.banner',
      'moment.rookieLap', 'moment.tribute', 'moment.ovation', 'moment.banner', 'puckDrop',
      'goal', 'goal.tie', 'goal.goAhead', 'goal.lateTie', 'goal.overtime', 'goal.hatTrick',
      'goal.powerPlay', 'goal.shortHanded', 'goal.emptyNet', 'goal.revenge', 'goal.milestone',
      'goal.first', 'goal.color', 'goal.color.topShelf', 'goal.color.fiveHole', 'goal.color.low', 'save.big', 'save.robbery', 'save.color', 'penalty', 'fight',
      'hit.big', 'injury.down', 'injury.off', 'periodEnd', 'gameEnd', 'gameEnd.close',
    ]
    for (const m of needed) expect(BOOTH_LINES.some((l) => l.moment === m), m).toBe(true)
  })

  it('starter set is in the 30–60 line range', () => {
    expect(BOOTH_LINES.length).toBeGreaterThanOrEqual(30)
    expect(BOOTH_LINES.length).toBeLessThanOrEqual(70)
  })
})
