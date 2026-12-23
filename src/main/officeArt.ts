/**
 * The Office's baked art, for the renderer (main process, read-only).
 *
 * The art is NOT in git and NOT in the installer: it is built locally by `npm run build:office`
 * (CC0 Poly Haven props + a Cycles bake, ~40 MB) or installed as an art pack. The renderer asks
 * whether it exists and reads the few files the viewer needs; when it is missing the game simply
 * stays on the normal UI (the Office button explains how to get the art).
 *
 * Search order (first folder holding office.glb + manifest.json wins):
 *   1. $HOCKEY_OFFICE_ART (any build) — an explicit folder
 *   2. <userData>/office — where an art pack installs
 *   3. unpackaged builds only: $OFFICE_LAB/export (default K:/office-lab/export), the build step's output
 *
 * Everything from the renderer is untrusted: file names are matched against a strict whitelist
 * before any disk access, so no request can walk out of the art folder.
 */
import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'

const FILE = /^(?:office\.glb|office_items\.glb|office_env\.hdr|manifest\.json|probes\/[a-z0-9_]{1,40}\.hdr)$/

export function officeArtDirs(): string[] {
  const dirs: string[] = []
  if (process.env.HOCKEY_OFFICE_ART) dirs.push(process.env.HOCKEY_OFFICE_ART)
  try { dirs.push(join(app.getPath('userData'), 'office')) } catch { /* tests */ }
  if (app.isPackaged) dirs.push(join(process.resourcesPath, 'art', 'office')) // shipped: electron-builder.yml, extraResources
  else dirs.push(join((process.env.OFFICE_LAB || 'K:/office-lab').replace(/\\/g, '/'), 'export'))
  return dirs
}

export function resolveOfficeDir(): string | null {
  for (const d of officeArtDirs()) {
    try {
      if (existsSync(join(d, 'office.glb')) && existsSync(join(d, 'manifest.json')) && existsSync(join(d, 'office_env.hdr'))) return d
    } catch { /* unreadable: try the next */ }
  }
  return null
}

export function registerOfficeIpc(ipcMain: IpcMain): void {
  ipcMain.handle('office:status', () => {
    const dir = resolveOfficeDir()
    if (!dir) return { available: false }
    let bytes = 0
    try { bytes = statSync(join(dir, 'office.glb')).size } catch { /* ignore */ }
    return { available: true, bytes }
  })
  ipcMain.handle('office:file', async (_e, name: unknown) => {
    if (typeof name !== 'string' || !FILE.test(name)) return null
    const dir = resolveOfficeDir()
    if (!dir) return null
    try { return new Uint8Array(await readFile(join(dir, name))) } catch { return null }
  })
}
