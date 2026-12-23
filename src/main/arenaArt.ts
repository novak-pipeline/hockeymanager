/**
 * The arena art for watched games (main process, read-only).
 *
 * Not in git and not in the installer: `npm run build:arena` builds it locally (CC0 ambientCG
 * textures + a Blender-rendered crowd impostor atlas) or an art pack installs it. The 3D renderer
 * asks for it when a game opens; when it is missing the arena stays fully procedural.
 *
 * Search order (first folder holding manifest.json + the crowd atlas wins):
 *   1. $HOCKEY_ARENA_ART (any build) — an explicit folder; 'off' forces the procedural arena
 *   2. <userData>/arena — where an art pack installs
 *   3. unpackaged builds only: $ARENA_LAB/export (default K:/arena-lab/export), the build's output
 *
 * Everything from the renderer is untrusted: file names are matched against a strict whitelist
 * before any disk access, so no request can walk out of the art folder.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'

const FILE = /^(?:manifest\.json|crowd_mask\.png|crowd_shade\.png|[a-z]{1,20}\.jpg)$/

export function arenaArtDirs(): string[] {
  const env = process.env.HOCKEY_ARENA_ART
  if (env === 'off') return []
  const dirs: string[] = []
  if (env) dirs.push(env)
  try { dirs.push(join(app.getPath('userData'), 'arena')) } catch { /* tests */ }
  if (app.isPackaged) dirs.push(join(process.resourcesPath, 'art', 'arena')) // shipped: electron-builder.yml, extraResources
  else dirs.push(join((process.env.ARENA_LAB || 'K:/arena-lab').replace(/\\/g, '/'), 'export'))
  return dirs
}

export function resolveArenaDir(): string | null {
  for (const d of arenaArtDirs()) {
    try {
      if (existsSync(join(d, 'manifest.json')) && existsSync(join(d, 'crowd_mask.png')) && existsSync(join(d, 'crowd_shade.png'))) return d
    } catch { /* unreadable: try the next */ }
  }
  return null
}

export function registerArenaIpc(ipcMain: IpcMain): void {
  ipcMain.handle('arena:file', async (_e, name: unknown) => {
    if (typeof name !== 'string' || !FILE.test(name)) return null
    const dir = resolveArenaDir()
    if (!dir) return null
    try { return new Uint8Array(await readFile(join(dir, name))) } catch { return null }
  })
}
