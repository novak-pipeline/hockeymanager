import { describe, expect, it } from 'vitest'
import { MATTER_POOL } from './callVoice'

/** Max, 2026-12-29, on "Is this the first step to being sent down?": "i dont even know what this means". */
const NAMES_IT: Record<string, RegExp> = {
  movedDown: /\{line\}/,
  scratched: /scratch|sitting|not in the lineup|out of the lineup|back in the lineup|not playing|dressed|upstairs|finished here/i,
  future: /contract|deal|pending|younger/i,
  tradeRequest: /trade|want out|new team|move|part ways|somewhere/i,
  firstGoal: /first|scored|one goal/i,
  backFromInjury: /\{out\}|first game back|back/i,
  milestone: /\{games\}/i,
  brokenPromise: /\{promised\}/i,
}
describe('a man says what he rang about', () => {
  for (const [topic, re] of Object.entries(NAMES_IT)) it(topic, () => {
    const lines = MATTER_POOL.filter((v) => v.conditions?.topic === topic)
    expect(lines.length).toBe(15)
    expect(lines.filter((v) => !re.test(v.text)).map((v) => v.text)).toEqual([])
  })
})
