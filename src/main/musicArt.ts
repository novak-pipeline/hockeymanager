/**
 * The soundtrack's audio files (main process, read-only).
 *
 * The track list is in git (src/renderer/lib/soundtrackManifest.json); the audio is not, and is
 * not in the installer yet: scripts/music builds it locally (docs/SOUNDTRACK.md) or an audio
 * pack installs it. The music player asks which files exist when the app opens; with none, the
 * player stays hidden and the game is silent between games, as before.
 *
 * Search order (first folder holding at least one track wins):
 *   1. $HOCKEY_MUSIC (any build) — an explicit folder; 'off' forces no music
 *   2. <userData>/music — where an audio pack installs
 *   3. <app>/assets/music — the in-repo drop folder (its .ogg files are git-ignored)
 *   4. unpackaged builds only: $MUSIC_LAB/export (default K:/music-lab/export), the build's output
 *
 * Everything from the renderer is untrusted: file names are matched against a strict whitelist
 * before any disk access, so no request can walk out of the folder.
 */
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'

/** `<slug>.ogg` — lower-case words and digits joined by single hyphens, nothing else. */
export const MUSIC_FILE = /^[a-z0-9]{1,24}(?:-[a-z0-9]{1,24}){0,5}\.ogg$/

export function musicDirs(): string[] {
  const env = process.env.HOCKEY_MUSIC
  if (env === 'off') return []
  const dirs: string[] = []
  if (env) dirs.push(env)
  try { dirs.push(join(app.getPath('userData'), 'music')) } catch { /* tests */ }
  try { dirs.push(join(app.getAppPath(), 'assets', 'music')) } catch { /* tests */ }
  if (!app.isPackaged) dirs.push(join((process.env.MUSIC_LAB || 'K:/music-lab').replace(/\\/g, '/'), 'export'))
  return dirs
}

/** The track files in one folder (whitelisted names only); [] when unreadable. */
export function listTracks(dir: string): string[] {
  try {
    return readdirSync(dir).filter((f) => MUSIC_FILE.test(f)).sort()
  } catch {
    return []
  }
}

export function resolveMusicDir(): { dir: string; files: string[] } | null {
  for (const dir of musicDirs()) {
    const files = listTracks(dir)
    if (files.length) return { dir, files }
  }
  return null
}

export function registerMusicIpc(ipcMain: IpcMain): void {
  ipcMain.handle('music:list', () => resolveMusicDir()?.files ?? [])
  ipcMain.handle('music:file', async (_e, name: unknown) => {
    if (typeof name !== 'string' || !MUSIC_FILE.test(name)) return null
    const found = resolveMusicDir()
    if (!found) return null
    try { return new Uint8Array(await readFile(join(found.dir, name))) } catch { return null }
  })
}
