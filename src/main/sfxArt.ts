/**
 * The recorded match soundscape (main process, read-only).
 *
 * Not in git and not in the installer: `npm run build:sfx` builds it locally (CC0 Freesound
 * recordings, cut + levelled + encoded to Ogg/Opus, plus a few synthesised sounds; see
 * scripts/sfx) or an audio pack installs it. The match viewer asks for it when a game opens;
 * when it is missing the game plays its procedural sounds (src/renderer/lib/sfx.ts).
 *
 * Search order (first folder holding manifest.json wins):
 *   1. $HOCKEY_SFX (any build) — an explicit folder; 'off' forces the procedural sounds
 *   2. <userData>/sfx — where an audio pack installs
 *   3. unpackaged builds only: $SFX_LAB/export-r3 (default K:/sfx-lab/export-r3), the build's output,
 *      then export-r2, the set before it
 *
 * Everything from the renderer is untrusted: file names are matched against a strict whitelist
 * before any disk access, so no request can walk out of the folder.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'

/** manifest.json, or `<sound>_<n>.ogg` — lower-case words, an index, nothing else. */
export const SFX_FILE = /^(?:manifest\.json|[a-z]{1,16}(?:_[a-z]{1,16}){0,3}_\d{1,2}\.ogg)$/

export function sfxDirs(): string[] {
  const env = process.env.HOCKEY_SFX
  if (env === 'off') return []
  const dirs: string[] = []
  if (env) dirs.push(env)
  try { dirs.push(join(app.getPath('userData'), 'sfx')) } catch { /* tests */ }
  if (app.isPackaged) dirs.push(join(process.resourcesPath, 'art', 'sfx')) // shipped: electron-builder.yml, extraResources
  else for (const set of ['export-r3', 'export-r2']) dirs.push(join((process.env.SFX_LAB || 'K:/sfx-lab').replace(/\\/g, '/'), set))
  return dirs
}

export function resolveSfxDir(): string | null {
  for (const d of sfxDirs()) {
    try {
      if (existsSync(join(d, 'manifest.json'))) return d
    } catch { /* unreadable: try the next */ }
  }
  return null
}

export function registerSfxIpc(ipcMain: IpcMain): void {
  ipcMain.handle('sfx:file', async (_e, name: unknown) => {
    if (typeof name !== 'string' || !SFX_FILE.test(name)) return null
    const dir = resolveSfxDir()
    if (!dir) return null
    try { return new Uint8Array(await readFile(join(dir, name))) } catch { return null }
  })
}
