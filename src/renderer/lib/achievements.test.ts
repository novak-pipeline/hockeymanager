import { describe, expect, it, vi } from 'vitest'
import { ACHIEVEMENTS, achievementsView, emptyAchievements, evaluateAchievements } from '@engine/career/achievements'
import { emptyOffice } from '@engine/career/office'
import { en } from '../i18n/en'
import { de } from '../i18n/de'
import { useUiStore } from '../components/store'
import { announceAchievements, syncAchievementSinks, type AchievementSink } from './achievements'

describe('achievement strings', () => {
  it('every achievement has a name and description in English and German', () => {
    for (const table of [en, de] as Array<Record<string, unknown>>) {
      for (const a of ACHIEVEMENTS) {
        expect(typeof table[`ach.${a.id}.name`], `${a.id} name`).toBe('string')
        expect(typeof table[`ach.${a.id}.desc`], `${a.id} desc`).toBe('string')
      }
    }
  })

  it('names and descriptions carry no AI tells and no real trademarks', () => {
    const BANNED = /\b(?:delve|testament|tapestry|realm|journey|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*|game-changer)\b/i
    const TRADEMARKS = /Stanley|Hart\b|Vezina|Norris|Calder|Art Ross|Conn Smythe|Presidents'? Trophy|\bNHL\b/
    const table = en as unknown as Record<string, string>
    for (const a of ACHIEVEMENTS) {
      const text = `${table[`ach.${a.id}.name`]} ${table[`ach.${a.id}.desc`]}`
      expect(text).not.toMatch(BANNED)
      expect(text).not.toMatch(TRADEMARKS)
    }
  })
})

describe('achievement sinks', () => {
  const view = (): ReturnType<typeof achievementsView> => {
    const s = emptyAchievements()
    const office = emptyOffice(2027)
    office.keys.push('cup:2027')
    evaluateAchievements(s, { year: 2027, userTeamId: 'u', office, seasonWins: 3, seasonPoints: 6, captainId: null, boardConfidence: 60, firedAtYear: null }, 9)
    return achievementsView(s)
  }

  it('sends every unlock, with its Steam API name, to each available sink and skips the rest', async () => {
    const got: Array<[string[], string[]]> = []
    const live: AchievementSink = { name: 'live', available: () => true, unlock: async (ids, api) => { got.push([ids, api]) } }
    const off: AchievementSink = { name: 'off', available: () => false, unlock: vi.fn(async () => {}) }
    await syncAchievementSinks(view(), [live, off])
    expect(got).toHaveLength(1)
    expect(got[0]![0]).toEqual(['firstWin', 'cup'])
    expect(got[0]![1]).toEqual(['ACH_FIRST_WIN', 'ACH_CUP'])
    expect(off.unlock).not.toHaveBeenCalled()
  })

  it('a sink that fails does not stop the others', async () => {
    const seen: string[] = []
    const bad: AchievementSink = { name: 'bad', available: () => true, unlock: async () => { throw new Error('disk full') } }
    const good: AchievementSink = { name: 'good', available: () => true, unlock: async (ids) => { seen.push(...ids) } }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await syncAchievementSinks(view(), [bad, good])
    expect(seen).toEqual(['firstWin', 'cup'])
    warn.mockRestore()
  })

  it('says nothing about a game still being watched, and everything once it is over', async () => {
    const v = view()
    const seen: string[] = []
    let watching = false
    const client = {
      getAchievements: async () => { if (seen.length === 0 && opens) watching = true; return { id: 1, type: 'achievements', achievements: v } as never },
      markAchievementsSeen: async (ids: string[]) => { seen.push(...ids); return { id: 1, type: 'ok' } as never },
    }
    let opens = false
    const unlock = vi.fn(async () => {})
    const sinks: AchievementSink[] = [{ name: 'live', available: () => true, unlock }]
    const toasts = (): number => useUiStore.getState().toasts.length
    const before = toasts()
    watching = true
    expect(await announceAchievements(client, () => watching, -1, sinks)).toBe(-1)
    // (the game is opened while the list is on its way)
    watching = false
    opens = true
    expect(await announceAchievements(client, () => watching, -1, sinks)).toBe(-1)
    expect([seen.length, unlock.mock.calls.length, toasts() - before]).toEqual([0, 0, 0])
    watching = opens = false
    expect(await announceAchievements(client, () => watching, -1, sinks)).toBe(v.unlockedCount)
    expect(seen).toEqual(v.fresh)
    expect(unlock).toHaveBeenCalledTimes(1)
    expect(toasts() - before).toBe(v.fresh.length)
  })
})
