import { describe, expect, it } from 'vitest'
import { GOAL_SPOT_CALL, SAVE_HELD, SAVE_LABEL, SAVE_LOOSE, SPOT_LABEL } from './shotSpotWords'

const BANNED = /\b(delve|testament|tapestry|showcase|pivotal|crucial|robust|incredible|display of)\b/i
const all = (r: Record<string, readonly string[]>): string[] => Object.values(r).flat()

describe('shot spot words (WORK-QUEUE W)', () => {
  it('has a label and at least two calls for every spot and every save', () => {
    for (const k of Object.keys(SPOT_LABEL)) expect(GOAL_SPOT_CALL[k as keyof typeof GOAL_SPOT_CALL].length, k).toBeGreaterThanOrEqual(2)
    for (const k of Object.keys(SAVE_LABEL)) {
      expect(SAVE_HELD[k as keyof typeof SAVE_HELD].length, k).toBeGreaterThanOrEqual(2)
      expect(SAVE_LOOSE[k as keyof typeof SAVE_LOOSE].length, k).toBeGreaterThanOrEqual(2)
    }
  })

  it('names the goalie in every save line, and nothing else is a slot', () => {
    for (const l of [...all(SAVE_HELD), ...all(SAVE_LOOSE)]) {
      expect(l.match(/\{goalie\}/g)?.length, l).toBe(1)
      expect(l.replace('{goalie}', '').includes('{'), l).toBe(false)
    }
    for (const l of all(GOAL_SPOT_CALL)) expect(l.includes('{'), l).toBe(false)
  })

  it('never says a held save went loose, or a loose one was held', () => {
    for (const l of all(SAVE_HELD)) expect(/loose|rebound|kicks it out|wide/i.test(l), l).toBe(false)
    for (const l of all(SAVE_LOOSE)) expect(/covers|holds on|freezes|smothers/i.test(l), l).toBe(false)
  })

  it('stays out of the banned AI tells', () => {
    for (const l of [...all(GOAL_SPOT_CALL), ...all(SAVE_HELD), ...all(SAVE_LOOSE)]) expect(BANNED.test(l), l).toBe(false)
  })
})
