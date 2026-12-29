/**
 * Hands the bought skater to the match viewer (main process, read-only): opens the sealed file (skaterPack.ts) in memory.
 * An installed game reads it from resources/art/skater; a build that is not installed from the git-ignored owner folder.
 * No file, no key or a damaged file: null, and today's skater plays.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'
import { openPack } from './skaterPack'

/** Put in by the build (electron.vite.config.ts); a build made without his files has none. */
declare const __SKATER_KEY__: string

export function skaterPackPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'art', 'skater', 'skater.pak')
  // (started as `electron out/main/index.js`, as the picture tools do, the app's path is out/main and he was not found there)
  return join(app.getAppPath().replace(/[\\/]out[\\/]main[\\/]?$/, ''), 'src/render3d/assets/owner/sealed/skater.pak')
}

export async function readSkater(key: string = typeof __SKATER_KEY__ === 'string' ? __SKATER_KEY__ : ''): Promise<Record<string, Uint8Array> | null> {
  if (!key) return null
  try { return openPack(await readFile(skaterPackPath()), Buffer.from(key, 'base64')) } catch (e) {
    console.warn('[skater] sealed model not opened, today\'s plays:', e instanceof Error ? e.message : e)
    return null
  }
}

export function registerSkaterIpc(ipcMain: IpcMain): void {
  ipcMain.handle('skater:files', () => readSkater())
}
