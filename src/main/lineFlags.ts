/**
 * "This line is off": the lines the developer flags while playing the test version (right click on any text).
 * One JSON list beside the saves. Registered only when the game is not packaged, so players never meet it.
 */
import { app, ipcMain } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface LineFlag { at: string; screen: string; text: string; note: string }

const MAX = 2000
const words = (x: unknown, n: number): string => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '')

/** Adds one flag and answers how many there are. A list that can't be read is set aside, never written over. */
export function addLineFlag(file: string, input: unknown, now: string): number {
  const o = (input ?? {}) as Record<string, unknown>
  const text = words(o['text'], 1200)
  let list: LineFlag[] = []
  if (existsSync(file)) {
    try {
      const got: unknown = JSON.parse(readFileSync(file, 'utf8'))
      if (!Array.isArray(got)) throw new Error('not a list')
      list = got as LineFlag[]
    } catch { renameSync(file, `${file}.${now.replace(/\D/g, '')}.bad`) }
  }
  if (text === '') return list.length
  list = [...list, { at: now, screen: words(o['screen'], 60), text, note: words(o['note'], 500) }].slice(-MAX)
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(list, null, 1), 'utf8')
  renameSync(tmp, file)
  return list.length
}

export function registerLineFlags(): void {
  if (app.isPackaged) return
  ipcMain.handle('flags:add', (_event, input: unknown) => addLineFlag(join(app.getPath('userData'), 'text-flags.json'), input, new Date().toISOString()))
}
