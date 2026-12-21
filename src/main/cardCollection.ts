/**
 * The All Careers card binder on disk (docs/CARD-PACKS.md): <userData>/card-collection.json, gzip like a
 * save and written the same way (tmp + rename). It sits beside saves/, never inside it: no save file is
 * read or written here, and deleting a save leaves its cards alone.
 *
 * The last copy that read back clean is kept as card-collection.bak.json. A damaged file is set aside
 * (card-collection.damaged.json) and the backup takes over; with neither, the collection starts again and
 * each career puts its own cards back the next time it is loaded.
 */
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { gzip, gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { app } from 'electron'
import type { IpcMain } from 'electron'
import { emptyCollection, mergeReport, parseCollection, parseReport, type CardCollection } from '../domain/cardCollection'
import { swapIn } from './swapIn'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

const file = (name: string): string => join(app.getPath('userData'), name)
export const collectionPath = (): string => file('card-collection.json')
export const collectionBackupPath = (): string => file('card-collection.bak.json')
const damagedPath = (): string => file('card-collection.damaged.json')

/** null = no such file; 'damaged' = there is one and it is not a collection. */
async function readOne(path: string): Promise<CardCollection | null | 'damaged'> {
  let buf: Buffer
  try {
    buf = await fs.readFile(path)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err // locked or unreadable right now: not the same as damaged, and nothing may be written over it
  }
  try {
    const text = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b ? (await gunzipAsync(buf)).toString('utf8') : buf.toString('utf8')
    return parseCollection(JSON.parse(text)) ?? 'damaged'
  } catch {
    return 'damaged'
  }
}

async function load(): Promise<{ col: CardCollection; clean: boolean }> {
  const main = await readOne(collectionPath())
  if (main && main !== 'damaged') return { col: main, clean: true }
  if (main === 'damaged') await fs.copyFile(collectionPath(), damagedPath()).catch(() => { /* keep going */ })
  const bak = await readOne(collectionBackupPath())
  return { col: bak && bak !== 'damaged' ? bak : emptyCollection(), clean: false }
}

async function store(col: CardCollection, keepOld: boolean): Promise<void> {
  const dest = collectionPath()
  const tmp = `${dest}.tmp`
  await fs.writeFile(tmp, await gzipAsync(JSON.stringify(col)))
  // what is on disk now read back clean a moment ago: it becomes the backup
  if (keepOld) await fs.copyFile(dest, collectionBackupPath()).catch(() => { /* the new copy still lands */ })
  await swapIn(tmp, dest)
}

/** One at a time: two reports never read the same file and write over each other. */
let queue: Promise<unknown> = Promise.resolve()
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const p = queue.then(job, job)
  queue = p.catch(() => { /* the caller hears about it */ })
  return p
}

export function readCollection(): Promise<CardCollection> { return inTurn(async () => (await load()).col) }

/** Add a career's cards (each once) and bring its values up to date. Returns the whole collection. */
export function syncCollection(raw: unknown, nowISO = new Date().toISOString()): Promise<CardCollection> {
  const report = parseReport(raw)
  if (!report) return Promise.reject(new Error('cards:sync expects a collection report'))
  return inTurn(async () => {
    const { col, clean } = await load()
    const { changed } = mergeReport(col, report, nowISO)
    if (changed) await store(col, clean)
    return col
  })
}

export function registerCollectionIpc(ipcMain: IpcMain): void {
  ipcMain.handle('cards:read', () => readCollection())
  ipcMain.handle('cards:sync', (_event, report: unknown) => syncCollection(report))
}
