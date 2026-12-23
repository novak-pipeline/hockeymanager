/**
 * A player list saved as a CSV file (Lists → More → Save as a CSV file). It goes
 * in a "lists" folder inside the saves folder: next to his saves, and out of
 * reach of the save list and Steam Cloud, which only take <slot>.json there.
 */
import { mkdirSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
import { savesDir } from './saves'

/** A name Windows will take: nothing it bans, no trailing dot, none of its device names. */
export function csvFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '')
  return `${!clean || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? 'list' : clean}.csv`
}

/** Write it, over the last export of the same name, and answer where it went. */
export async function exportListCsv(name: string, csv: string): Promise<string> {
  const dir = join(savesDir(), 'lists')
  mkdirSync(dir, { recursive: true })
  const path = join(dir, csvFileName(name))
  // The mark tells Excel it is UTF-8, so names keep their accents.
  await fs.writeFile(path, `\ufeff${csv}`, 'utf8')
  return path
}

export function registerListExportIpc(ipcMain: IpcMain): void {
  ipcMain.handle('lists:exportCsv', (_event, name: unknown, csv: unknown) => {
    if (typeof name !== 'string' || typeof csv !== 'string') throw new Error('lists:exportCsv expects (name: string, csv: string)')
    return exportListCsv(name, csv)
  })
}
