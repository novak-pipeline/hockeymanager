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
 *   3. unpackaged builds only: $OFFICE_LAB/export-r5, then $OFFICE_LAB/export (default K:/office-lab), the build step's output
 *
 * Everything from the renderer is untrusted: file names are matched against a strict whitelist
 * before any disk access, so no request can walk out of the art folder.
 */
import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { IpcMain } from 'electron'

const FILE = /^(?:office\.glb|office_items\.glb|office_first\.bin|office_env\.hdr|env_(?:day|evening)\.hdr|lm_(?:day|evening)_[A-Z]{1,12}\.webp|manifest\.json|probes\/[a-z0-9_]{1,40}\.hdr)$/

export function officeArtDirs(): string[] {
  const dirs: string[] = []
  if (process.env.HOCKEY_OFFICE_ART) dirs.push(process.env.HOCKEY_OFFICE_ART)
  try { dirs.push(join(app.getPath('userData'), 'office')) } catch { /* tests */ }
  if (app.isPackaged) dirs.push(join(process.resourcesPath, 'art', 'office')) // shipped: electron-builder.yml, extraResources
  else {
    // the round 5 room (day and evening light) beside the older bake, so an older checkout keeps the art it can read
    const lab = (process.env.OFFICE_LAB || 'K:/office-lab').replace(/\\/g, '/')
    dirs.push(join(lab, 'export-r5'), join(lab, 'export'))
  }
  return dirs
}

export function resolveOfficeDir(): string | null {
  for (const d of officeArtDirs()) {
    try {
      if (existsSync(join(d, 'office.glb')) && existsSync(join(d, 'manifest.json')) && (existsSync(join(d, 'office_env.hdr')) || existsSync(join(d, 'env_day.hdr')))) return d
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
    // the item library is built on its own (build_items.py): a room folder without one uses the next folder's
    const from = name === 'office_items.glb' ? [dir, ...officeArtDirs()] : [dir]
    for (const d of from) { try { return new Uint8Array(await readFile(join(d, name))) } catch { /* the next */ } }
    return null
  })
}
