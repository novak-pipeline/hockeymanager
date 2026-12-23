/**
 * Leagues made in the roster editor, stored as ordinary database mods (docs/WORKSHOP.md, "The roster editor"): one
 * folder each in <userData>/mods, with mod.json, database.json and an editor.json that marks the folder as the
 * editor's own. Only a folder with that marker is ever written over or deleted, so a roster someone installed and the
 * game's own league cannot be touched. Import and export move one database.json; the file is untrusted and only read.
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MANIFEST_LIMITS, isModId, parseJsonSafe, slugModId, validateManifest, type ModManifest } from '../domain/modManifest'
import { validateModDatabase, type ModDatabase } from '../data/modSchema'
import { SIZE_CAPS } from './modFiles'

export const EDITOR_FILE = 'editor.json'
const PREFIX = 'edited-'
/** Nothing in a database is anywhere near this long; a longer text is a broken or hostile file. */
const MAX_TEXT = 4000

/** What an edited league was made from, so "back to the original" still works when it is opened again. */
export type EditedBase = { kind: 'fictional'; seed: number } | { kind: 'mod'; id: string; title: string } | { kind: 'file' }

export interface EditedLeague { id: string; title: string; base: EditedBase; savedAt: string }

function cleanBase(v: unknown): EditedBase {
  const b = (v ?? {}) as Record<string, unknown>
  if (b['kind'] === 'fictional' && Number.isSafeInteger(b['seed'])) return { kind: 'fictional', seed: b['seed'] as number }
  if (b['kind'] === 'mod' && isModId(b['id'])) return { kind: 'mod', id: b['id'], title: String(b['title'] ?? b['id']).slice(0, MANIFEST_LIMITS.titleMax) }
  return { kind: 'file' }
}

/** The folder's marker, or null when it is not one of ours (or not a plain folder with a plain marker file). */
export function readMarker(folder: string): { base: EditedBase; savedAt: string } | null {
  try {
    if (!lstatSync(folder).isDirectory()) return null
    const file = join(folder, EDITOR_FILE)
    const st = lstatSync(file)
    if (!st.isFile() || st.size > SIZE_CAPS.json) return null
    const parsed = parseJsonSafe(readFileSync(file, 'utf8'), { maxBytes: SIZE_CAPS.json, maxDepth: 6 })
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return null
    const r = parsed.value as Record<string, unknown>
    if (r['editor'] !== 1) return null
    return { base: cleanBase(r['base']), savedAt: typeof r['savedAt'] === 'string' ? r['savedAt'].slice(0, 40) : '' }
  } catch {
    return null
  }
}

/** The folder of an edited league we may write to, or an error. The id picks a folder name; it is never a path. */
function ownFolder(dir: string, id: unknown): string {
  if (!isModId(id) || !id.startsWith(PREFIX)) throw new Error('That is not a league made in the roster editor.')
  const folder = join(dir, id)
  if (!readMarker(folder)) throw new Error('That is not a league made in the roster editor.')
  return folder
}

export function listEdited(dir: string): EditedLeague[] {
  if (!existsSync(dir)) return []
  const out: EditedLeague[] = []
  for (const name of readdirSync(dir)) {
    if (!isModId(name) || !name.startsWith(PREFIX)) continue
    const mark = readMarker(join(dir, name))
    if (!mark) continue
    let title = name
    try { title = String((JSON.parse(readFileSync(join(dir, name, 'mod.json'), 'utf8')) as { title?: unknown }).title ?? name) } catch { /* the folder name will do */ }
    out.push({ id: name, title, ...mark })
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

function put(path: string, text: string): void {
  const tmp = `${path}.tmp`
  writeFileSync(tmp, text, 'utf8')
  renameSync(tmp, path)
}

/**
 * Save an edited league: over itself when `id` is given, else as a new one. `taken` are the ids of every installed mod.
 * A league with problems may be saved (it is work in progress); it is the start of a career that refuses it.
 */
export function saveEdited(dir: string, taken: readonly string[], req: { id?: unknown; title: unknown; base: unknown; db: unknown }, now = new Date()): EditedLeague {
  // eslint-disable-next-line no-control-regex
  let title = typeof req.title === 'string' ? req.title.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MANIFEST_LIMITS.titleMax) : ''
  if (!title) throw new Error('Give the league a name first.')
  if (req.id === undefined) {
    // Two leagues of one name could not be told apart in the lists.
    const names = new Set(listEdited(dir).map((l) => l.title))
    const plain = title.slice(0, MANIFEST_LIMITS.titleMax - 5)
    for (let n = 2; names.has(title); n++) title = `${plain} (${n})`
  }
  const db = req.db as ModDatabase | null
  if (!db || typeof db !== 'object' || db.formatVersion !== 1 || !Array.isArray(db.conferences)) throw new Error('There is no league to save.')
  const text = JSON.stringify({ ...db, meta: { ...db.meta, name: title } })
  if (text.length > SIZE_CAPS.databaseJson) throw new Error('This league is too big to save.')

  let id: string
  if (req.id !== undefined) {
    ownFolder(dir, req.id)
    id = req.id as string
  } else {
    const slug = slugModId(title).slice(0, MANIFEST_LIMITS.idMax - PREFIX.length - 4).replace(/-+$/, '')
    id = PREFIX + slug
    for (let n = 2; taken.includes(id) || existsSync(join(dir, id)); n++) id = `${PREFIX}${slug}-${n}`
  }
  const manifest: ModManifest = {
    manifestVersion: 1, id, title, author: 'Roster editor', version: '1.0.0', gameVersion: '*', kind: 'database', loadOrder: 'normal',
    ...(db.meta?.season ? { season: db.meta.season } : {}),
  } as ModManifest
  const checked = validateManifest(manifest)
  if (!checked.ok) throw new Error(checked.errors.join('; '))
  const saved: EditedLeague = { id, title, base: cleanBase(req.base), savedAt: now.toISOString() }
  const folder = join(dir, id)
  mkdirSync(folder, { recursive: true })
  // The marker goes in first: a save cut short still leaves a folder the editor may finish or delete.
  put(join(folder, EDITOR_FILE), JSON.stringify({ editor: 1, base: saved.base, savedAt: saved.savedAt }))
  put(join(folder, 'database.json'), text)
  put(join(folder, 'mod.json'), JSON.stringify(manifest, null, 2))
  return saved
}

export function deleteEdited(dir: string, id: unknown): void {
  rmSync(ownFolder(dir, id), { recursive: true, force: true })
}

function longText(v: unknown): boolean {
  if (typeof v === 'string') return v.length > MAX_TEXT
  if (v && typeof v === 'object') return Object.values(v).some(longText)
  return false
}

/** Read a database someone sent. Throws a message a player can act on; nothing is stored here. */
export function readDatabaseFile(path: string): ModDatabase {
  const size = statSync(path).size
  if (size > SIZE_CAPS.databaseJson) throw new Error('The file is too big to be a league database.')
  const parsed = parseJsonSafe(readFileSync(path, 'utf8').replace(/^\ufeff/, ''), { maxBytes: SIZE_CAPS.databaseJson, maxDepth: 32 })
  if (!parsed.ok) throw new Error(`The file is not a league database: ${parsed.error}`)
  const v = parsed.value as Record<string, unknown> | null
  if (!v || typeof v !== 'object' || Array.isArray(v) || !('conferences' in v)) throw new Error('The file is not a league database: it has no conferences and clubs in it.')
  if (longText(v)) throw new Error('The file is not a league database: a text in it is far too long.')
  try {
    return validateModDatabase(v)
  } catch (err) {
    throw new Error(`The league in this file is broken: ${err instanceof Error ? err.message.replace(/^ModDatabase validation error: /, '') : String(err)}`)
  }
}

export function writeDatabaseFile(path: string, db: unknown): void {
  put(path, JSON.stringify(validateModDatabase(db)))
}
