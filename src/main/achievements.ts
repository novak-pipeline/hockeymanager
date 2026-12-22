/**
 * The per-install achievement record (docs/STEAM-DECK.md): every achievement unlocked in any career on this machine,
 * with the first time it was unlocked, in <userData>/achievements.json. Beside saves/, never inside it, so Steam
 * Cloud's save pattern does not carry it (Steam keeps its own achievement record once the Steam sink is live).
 * Written atomically (tmp + rename), one write at a time. Ids are validated here: they come from the renderer.
 */
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'
import { swapIn } from './swapIn'

export interface AchievementRecord {
  version: 1
  /** id → ISO time it was first unlocked on this install. */
  unlocked: Record<string, string>
}

const ID = /^[a-zA-Z0-9]{1,40}$/

export const achievementRecordPath = (): string => join(app.getPath('userData'), 'achievements.json')

async function load(): Promise<AchievementRecord> {
  try {
    const raw = JSON.parse(await fs.readFile(achievementRecordPath(), 'utf8')) as Partial<AchievementRecord>
    const unlocked: Record<string, string> = {}
    for (const [k, v] of Object.entries(raw.unlocked ?? {})) if (ID.test(k) && typeof v === 'string') unlocked[k] = v
    return { version: 1, unlocked }
  } catch {
    return { version: 1, unlocked: {} } // none yet, or damaged: start over (the careers still hold theirs)
  }
}

let chain: Promise<unknown> = Promise.resolve()
const inTurn = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = chain.then(fn, fn)
  chain = next.catch(() => undefined)
  return next
}

export function readAchievementRecord(): Promise<AchievementRecord> {
  return inTurn(load)
}

/** Add ids (already-known ones keep their first date). Returns the record. */
export function unlockAchievements(ids: unknown, nowISO = new Date().toISOString()): Promise<AchievementRecord> {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !ID.test(id))) {
    return Promise.reject(new Error('achievements:unlock expects an array of achievement ids'))
  }
  return inTurn(async () => {
    const rec = await load()
    let changed = false
    for (const id of ids as string[]) if (!rec.unlocked[id]) { rec.unlocked[id] = nowISO; changed = true }
    if (changed) {
      const dest = achievementRecordPath()
      const tmp = `${dest}.${process.pid}.tmp`
      await fs.mkdir(app.getPath('userData'), { recursive: true })
      await fs.writeFile(tmp, JSON.stringify(rec))
      await swapIn(tmp, dest)
    }
    return rec
  })
}

export function registerAchievementIpc(ipcMain: IpcMain): void {
  ipcMain.handle('achievements:read', () => readAchievementRecord())
  ipcMain.handle('achievements:unlock', (_event, ids: unknown) => unlockAchievements(ids))
}
