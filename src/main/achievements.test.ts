import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const dataDir = mkdtempSync(join(tmpdir(), 'hm-ach-test-'))
vi.mock('electron', () => ({ app: { getPath: () => dataDir } }))

import { achievementRecordPath, readAchievementRecord, unlockAchievements } from './achievements'

describe('per-install achievement record', () => {
  it('starts empty, keeps the first unlock date, and sits beside the saves folder', async () => {
    expect((await readAchievementRecord()).unlocked).toEqual({})
    await unlockAchievements(['firstWin'], '2027-01-01T00:00:00.000Z')
    await unlockAchievements(['firstWin', 'cup'], '2028-06-01T00:00:00.000Z')
    const rec = await readAchievementRecord()
    expect(rec.unlocked).toEqual({ firstWin: '2027-01-01T00:00:00.000Z', cup: '2028-06-01T00:00:00.000Z' })
    expect(achievementRecordPath()).toBe(join(dataDir, 'achievements.json'))
    expect(JSON.parse(readFileSync(achievementRecordPath(), 'utf8')).version).toBe(1)
  })

  it('rejects anything that is not a list of ids', async () => {
    await expect(unlockAchievements('cup')).rejects.toThrow()
    await expect(unlockAchievements(['../evil'])).rejects.toThrow()
  })

  it('a damaged record starts over instead of failing', async () => {
    writeFileSync(achievementRecordPath(), '{not json')
    expect((await readAchievementRecord()).unlocked).toEqual({})
    await unlockAchievements(['sweep'], '2029-01-01T00:00:00.000Z')
    expect((await readAchievementRecord()).unlocked).toEqual({ sweep: '2029-01-01T00:00:00.000Z' })
  })
})
