/**
 * Save-file persistence (Electron main process). Saves live as one file per
 * slot under <userData>/saves (still named <slot>.json); writes are atomic
 * (tmp + rename) so a crash mid-write never corrupts an existing save.
 *
 * Payloads are gzip-compressed on disk. A career snapshot is dominated by
 * imported per-season stat lines (careerHistory) — highly repetitive text that
 * compresses ~10x — so a 57 MB JSON snapshot lands as ~5 MB on disk, turning a
 * multi-second autosave into a sub-second one. Compression runs async on the
 * libuv threadpool, off the main thread. Reads are transparent: the gzip magic
 * number distinguishes a compressed file from a legacy plain-JSON one, so saves
 * written before this change still load unchanged.
 *
 * The renderer reaches this module only through the 'saves:*' IPC channels —
 * registerSaveIpc() is the single hook main/index.ts calls. Slot names are
 * validated here because they originate in the renderer and become file names.
 *
 * Steam Cloud (docs/STEAM-DECK.md §Cloud saves): every save is one file, <slot>.json, in this one folder, and
 * nothing else in the folder ends in .json — the temp file of a write in flight is <slot>.json.<pid>-<n>.tmp and the
 * header cache sits outside — so Auto-Cloud's pattern "*.json" carries exactly the saves. A save holds no absolute
 * path (saves.test.ts checks a real career's snapshot), so a save made on a desktop opens on a Deck.
 */
import { mkdirSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import { gzip, gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { app } from 'electron'
import type { IpcMain } from 'electron'
import { extractHeader, type SaveHeader } from './saveHeader'
import { swapIn, whenFree } from './swapIn'

export type { SaveHeader, SaveRecord } from './saveHeader'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

/** First two bytes of any gzip stream (RFC 1952). Used to sniff legacy saves. */
const GZIP_MAGIC_0 = 0x1f
const GZIP_MAGIC_1 = 0x8b

const SLOT_PATTERN = /^[a-z0-9-]{1,40}$/i

export interface SaveListEntry {
  slot: string
  mtimeMs: number
  sizeBytes: number
  header: SaveHeader
  /** The file is there but cannot be opened: cut off, garbled, or not a save at all. Listed so the player sees it
   *  and the game can offer the newest good autosave instead (src/renderer/lib/saveRecovery.ts). */
  damaged?: boolean
}

/** The autosave slot and its rotated copies, newest first: autosave, autosave-1 … autosave-(keep-1). */
export const AUTOSAVE_SLOT = 'autosave'
export const AUTOSAVE_KEEP_DEFAULT = 5
export const AUTOSAVE_KEEP_MAX = 20
/** Rotated copies sit at least this far apart, so twelve-second autosaves never push a whole session out in a minute. */
export const AUTOSAVE_ROTATE_GAP_MS = 5 * 60 * 1000
export const isAutosaveSlot = (slot: string): boolean => slot === AUTOSAVE_SLOT || /^autosave-\d{1,2}$/.test(slot)

/** An Ironman career's one file (src/renderer/lib/ironman.ts). */
export const isIronmanSlot = (slot: string): boolean => /^ironman-[a-z0-9]{1,24}$/.test(slot)
/** The write before the last one, kept out of the save list (it does not end in .json) and read only when the save
 *  itself will not unpack: one save must not mean one power cut loses the career. */
const spareOf = (slot: string): string => `${slotPath(slot)}.spare`

function assertValidSlot(slot: string): void {
  if (typeof slot !== 'string' || !SLOT_PATTERN.test(slot)) {
    throw new Error(
      `invalid save slot ${JSON.stringify(slot)}: must match ${SLOT_PATTERN} (letters, digits, hyphens; max 40 chars)`
    )
  }
}

/** Directory holding all save files; created on first use. */
export function savesDir(): string {
  const dir = join(app.getPath('userData'), 'saves')
  mkdirSync(dir, { recursive: true })
  return dir
}

const slotPath = (slot: string): string => join(savesDir(), `${slot}.json`)

/**
 * Atomic write: gzip the JSON, write to <slot>.json.tmp, then rename over
 * <slot>.json. Compression happens on the libuv threadpool so it never blocks
 * the main thread; the file keeps its .json name (contents are gzip, sniffed on
 * read) so slot handling and the renderer bridge are untouched.
 */
let tmpCounter = 0

/** The write under way for each slot. Two writes of one slot go in the order they were asked for, so the later save is
 *  the one left on disk, and they never fight over the file. */
const writing = new Map<string, Promise<void>>()

export async function writeSave(slot: string, json: string, opts: { keep?: number; gapMs?: number } = {}): Promise<void> {
  assertValidSlot(slot)
  if (typeof json !== 'string') throw new Error('save payload must be a string')
  const mine = (writing.get(slot) ?? Promise.resolve()).catch(() => undefined).then(() => writeSlot(slot, json, opts))
  writing.set(slot, mine)
  try {
    await mine
  } finally {
    if (writing.get(slot) === mine) writing.delete(slot)
  }
}

async function writeSlot(slot: string, json: string, opts: { keep?: number; gapMs?: number }): Promise<void> {
  if (slot === AUTOSAVE_SLOT) await rotateAutosaves(opts.keep ?? AUTOSAVE_KEEP_DEFAULT, opts.gapMs)
  const dest = slotPath(slot)
  if (isIronmanSlot(slot)) await fs.copyFile(dest, spareOf(slot)).catch(() => undefined) // none yet: the first write
  // A temp name of its own per write, so a leftover from a killed run is never written into.
  const tmp = `${dest}.${process.pid}-${++tmpCounter}.tmp`
  const compressed = await gzipAsync(json)
  const fh = await fs.open(tmp, 'w')
  try {
    await fh.writeFile(compressed)
    // On disk before the rename: a Deck put to sleep or a power cut mid-save leaves the old save, never half a new one.
    await fh.sync()
  } finally {
    await fh.close()
  }
  try {
    await swapIn(tmp, dest)
  } catch (err) {
    await fs.unlink(tmp).catch(() => undefined)
    throw err
  }
}

const mtimeOf = async (path: string): Promise<number | null> => {
  try { return (await fs.stat(path)).mtimeMs } catch { return null }
}

/**
 * Autosave rotation: keep the last `keep` autosaves (autosave.json plus autosave-1 … autosave-(keep-1)). Before the
 * autosave is overwritten, the copy on disk moves down to autosave-1 when the newest rotated copy is at least
 * AUTOSAVE_ROTATE_GAP_MS older than it; the oldest falls off the end. Copies beyond the kept count (the player turned
 * the number down) are removed. A damaged autosave is never rotated in over a good copy: it is only copied if it
 * still unpacks. Each step is a rename, so a crash mid-rotation loses at most the oldest copy.
 */
export async function rotateAutosaves(keep: number, gapMs = AUTOSAVE_ROTATE_GAP_MS): Promise<void> {
  const k = Math.max(1, Math.min(AUTOSAVE_KEEP_MAX, Math.floor(Number.isFinite(keep) ? keep : AUTOSAVE_KEEP_DEFAULT)))
  const dir = savesDir()
  // Drop copies past the kept count.
  for (const f of await fs.readdir(dir)) {
    const m = /^autosave-(\d{1,2})\.json$/.exec(f)
    if (m && Number(m[1]) > k - 1) await fs.unlink(join(dir, f)).catch(() => undefined)
  }
  if (k <= 1) return
  const current = slotPath(AUTOSAVE_SLOT)
  const curMtime = await mtimeOf(current)
  if (curMtime === null) return
  const newestCopy = await mtimeOf(slotPath(`${AUTOSAVE_SLOT}-1`))
  // Too soon after the last copy. (A copy dated in the future means the clock was set back: rotate, or the copies would
  // stand still until the clock caught up.)
  if (newestCopy !== null && gapMs > 0 && curMtime - newestCopy < gapMs && curMtime - newestCopy > -1000) return
  if (!(await opensCleanly(current))) return
  for (let i = k - 1; i >= 2; i--) {
    const from = slotPath(`${AUTOSAVE_SLOT}-${i - 1}`)
    if ((await mtimeOf(from)) === null) continue
    // A copy that will not move stays where it is, and nothing is written over it.
    try { await swapIn(from, slotPath(`${AUTOSAVE_SLOT}-${i}`)) } catch { return }
  }
  // Copy, not move: if the new autosave's write then fails, autosave.json is still the last good one.
  const tmp = `${slotPath(`${AUTOSAVE_SLOT}-1`)}.${process.pid}-${++tmpCounter}.tmp`
  await fs.copyFile(current, tmp)
  await fs.utimes(tmp, curMtime / 1000, curMtime / 1000).catch(() => undefined)
  await swapIn(tmp, slotPath(`${AUTOSAVE_SLOT}-1`))
}

/** True when the file unpacks and parses as a JSON object: the cheap half of "is this a save" (the snapshot check
 *  is the renderer's, through validateSnapshot). */
async function opensCleanly(path: string): Promise<boolean> {
  try {
    const parsed: unknown = JSON.parse(await whenFree(() => readSlotJson(path)))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
  } catch {
    return false
  }
}

/** Temp files left by a write that never finished (the app was killed): older than an hour, they are junk. */
async function sweepStaleTemps(dir: string, files: string[], nowMs = Date.now()): Promise<void> {
  for (const f of files) {
    if (!f.endsWith('.tmp')) continue
    try {
      const st = await fs.stat(join(dir, f))
      if (nowMs - st.mtimeMs > 60 * 60 * 1000) await fs.unlink(join(dir, f))
    } catch { /* gone already */ }
  }
}

/** Read a slot file and return its JSON text, gunzipping if it is compressed. */
async function readSlotJson(path: string): Promise<string> {
  const buf = await fs.readFile(path)
  if (buf.length >= 2 && buf[0] === GZIP_MAGIC_0 && buf[1] === GZIP_MAGIC_1) {
    return (await gunzipAsync(buf)).toString('utf8')
  }
  // Legacy save written before compression was introduced: plain UTF-8 JSON.
  return buf.toString('utf8')
}

/** Thrown when a save file is there but will not open. The message starts with DAMAGED_PREFIX so the renderer can
 *  tell it from a missing file across IPC (Electron passes only the message). */
export const DAMAGED_PREFIX = 'SAVE_DAMAGED:'

export async function readSave(slot: string): Promise<string> {
  assertValidSlot(slot)
  let text: string
  try {
    text = await readSlotJson(slotPath(slot))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`save slot "${slot}" not found`)
    }
    if (isIronmanSlot(slot)) {
      try { return await readSlotJson(spareOf(slot)) } catch { /* no spare either: damaged, as below */ }
    }
    // zlib: unexpected end of file (cut off mid-write or mid-sync), incorrect header check (garbled bytes).
    throw new Error(`${DAMAGED_PREFIX} save "${slot}" cannot be unpacked (${(err as Error).message})`)
  }
  if (text.trim() === '' || text.charCodeAt(0) === 0) throw new Error(`${DAMAGED_PREFIX} save "${slot}" is empty`)
  return text
}

/**
 * Reads one save file's header. The app installs the worker-thread reader (index.ts): unpacking and parsing a
 * career takes seconds, and on the main process it hung the window ("not responding") at every launch. Default:
 * in process (tests).
 */
export type HeaderReader = (path: string) => Promise<SaveHeader>
let readHeader: HeaderReader = async (path) => extractHeader(JSON.parse(await readSlotJson(path)))
export function setHeaderReader(reader: HeaderReader): void {
  readHeader = reader
}

/** Headers already read, kept by file time and size so an unchanged save is never parsed twice. Bump the version
 *  when extractHeader gains a field. Outside saves/ so it can never be taken for a slot. */
const HEADER_CACHE_VERSION = 2 // 2: ironman
interface HeaderCache { version: number; entries: Record<string, { mtimeMs: number; sizeBytes: number; header: SaveHeader }> }
const headerCachePath = (): string => join(app.getPath('userData'), 'save-headers.json')

async function readHeaderCache(): Promise<HeaderCache['entries']> {
  try {
    const c = JSON.parse(await fs.readFile(headerCachePath(), 'utf8')) as HeaderCache
    return c.version === HEADER_CACHE_VERSION && c.entries && typeof c.entries === 'object' ? c.entries : {}
  } catch {
    return {} // none yet, or damaged: the saves are read again
  }
}

/** All readable saves, newest first. Corrupt or unparseable files are skipped. */
export async function listSaves(): Promise<SaveListEntry[]> {
  const dir = savesDir()
  const files = await fs.readdir(dir)
  await sweepStaleTemps(dir, files)
  const cached = await readHeaderCache()
  const next: HeaderCache['entries'] = {}
  let changed = false
  const entries: SaveListEntry[] = []
  // When the autosaves move down one, each keeps its time and size under its new name, so only the newest is read. (The
  // copy's time is set back by hand and can be off by a fraction of a millisecond.)
  const autosaves = Object.entries(cached).filter(([k]) => isAutosaveSlot(k)).map(([, v]) => v)
  const moved = (stat: { mtimeMs: number; size: number }): SaveHeader | undefined =>
    autosaves.find((k) => k.sizeBytes === stat.size && Math.abs(k.mtimeMs - stat.mtimeMs) < 2)?.header
  const row = async (file: string): Promise<void> => {
    const slot = file.slice(0, -'.json'.length)
    try {
      const path = join(dir, file)
      const stat = await fs.stat(path)
      const own = cached[slot]
      const fresh = own !== undefined && own.mtimeMs === stat.mtimeMs && own.sizeBytes === stat.size
      const header = fresh ? own.header : (isAutosaveSlot(slot) ? moved(stat) : undefined) ?? await readHeader(path)
      if (!fresh) changed = true
      next[slot] = { mtimeMs: stat.mtimeMs, sizeBytes: stat.size, header }
      entries.push({ slot, mtimeMs: stat.mtimeMs, sizeBytes: stat.size, header })
    } catch {
      // Listed, not hidden: the player should see that the file is there and broken, and Load offers a way back.
      try {
        const stat = await fs.stat(join(dir, file))
        entries.push({ slot, mtimeMs: stat.mtimeMs, sizeBytes: stat.size, header: {}, damaged: true })
      } catch { /* gone */ }
    }
  }
  // Four at a time: each unread save is ~85 MB unpacked, in a thread of its own.
  const queue = files.filter((f) => f.endsWith('.json') && SLOT_PATTERN.test(f.slice(0, -'.json'.length)))
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let f = queue.shift(); f !== undefined; f = queue.shift()) await row(f)
  }))
  if (changed || Object.keys(cached).some((k) => !(k in next))) {
    const tmp = `${headerCachePath()}.${process.pid}.tmp`
    await fs.writeFile(tmp, JSON.stringify({ version: HEADER_CACHE_VERSION, entries: next })).then(() => fs.rename(tmp, headerCachePath())).catch(() => { /* only a cache */ })
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return entries
}

/** Idempotent: deleting a slot that does not exist is not an error. */
export async function deleteSave(slot: string): Promise<void> {
  assertValidSlot(slot)
  if (isIronmanSlot(slot)) await fs.unlink(spareOf(slot)).catch(() => undefined)
  try {
    await fs.unlink(slotPath(slot))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
}

/**
 * Registers the 'saves:*' IPC handlers. Arguments arrive from the renderer and
 * are untrusted: types are checked here and slot names re-validated inside
 * each operation before touching the filesystem.
 */
export function registerSaveIpc(ipcMain: IpcMain): void {
  ipcMain.handle('saves:write', (_event, slot: unknown, json: unknown, keep: unknown) => {
    if (typeof slot !== 'string' || typeof json !== 'string') {
      throw new Error('saves:write expects (slot: string, json: string)')
    }
    return writeSave(slot, json, typeof keep === 'number' && Number.isFinite(keep) ? { keep } : {})
  })

  ipcMain.handle('saves:read', (_event, slot: unknown) => {
    if (typeof slot !== 'string') throw new Error('saves:read expects (slot: string)')
    return readSave(slot)
  })

  ipcMain.handle('saves:list', () => listSaves())

  ipcMain.handle('saves:delete', (_event, slot: unknown) => {
    if (typeof slot !== 'string') throw new Error('saves:delete expects (slot: string)')
    return deleteSave(slot)
  })
}
