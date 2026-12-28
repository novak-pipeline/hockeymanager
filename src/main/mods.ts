/**
 * Mod discovery and face-image IO for the main process: the mod catalog (ModSource: local folder now, Workshop later), enable/disable + load order, defensive database reads, faces/logos/skin tones from running mods, preview images and "Prepare for upload".
 *
 * Mods live in <projectRoot>/mods/ (dev) or <userData>/mods/ (packaged), one
 * folder per mod with a mod.json manifest (docs/WORKSHOP.md); folders from
 * before mod.json still load from what is inside them. Mods are data only.
 *
 * All IPC from the renderer is untrusted; faceIds are validated against a
 * strict allowlist pattern before any file access is attempted.
 */
import { isSkinTone } from '../domain/skinTone'
import { readLook, type ManLook } from '../domain/manLook'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import type { IpcMain } from 'electron'
import { isModId, parseJsonSafe, type ModManifest, type SaveModRef } from '../domain/modManifest'
import { validateModDatabase } from '../data/modSchema'
import {
  LocalFolderSource, readDatabaseMeta, WorkshopSource, activeMods, applyKits, buildCatalog, readKits, readModState, saveRefs, writeModState,
  type CatalogMod, type ModSource,
} from './modCatalog'
import { SIZE_CAPS, imageInfo, resolveInside } from './modFiles'
import { builtInFaceDirs, largeFace, readFaceIndex, readHead } from './facesArt'
import { faceBase, faceStage } from '../domain/facePool'
import { prepareMod, type PrepareReport } from './modPackage'
import { deleteEdited, listEdited, readDatabaseFile, readMarker, saveEdited, writeDatabaseFile, type EditedLeague } from './editedLeagues'
import { asDataUrl, readMine, readPicked, readUniforms, saveMine } from './uniforms'
import { isPicturePath, type UniformSet } from '../domain/uniform'
import { csvFileName } from './listExport'
import { version as GAME_VERSION } from '../../package.json'

/* ─── constants ─── */

/** Only these characters are legal in a faceId (prevents path traversal).
 *  The apostrophe is allowed because facepack files are named after the player
 *  (o'reilly, k'andre_miller, l'heureux) and it cannot form a traversal. */
const FACE_ID_PATTERN = /^[A-Za-z0-9._'-]+$/

export interface ModListEntry {
  id: string
  name: string
  kind?: 'database' | 'era'
  version?: string
  season?: string
  teamCount: number
  /** Made in the roster editor. */
  edited?: true
}

/* ─── directory helpers ─── */

/**
 * Candidate directories to scan for mods.  Dev runs from the project root so
 * process.cwd()/mods picks up K:\Hockey Game\mods\nhl-ehm\.  packaged builds
 * use <userData>/mods.
 */
export function modsDirs(): string[] {
  const dirs: string[] = []
  // Project-root mods (dev)
  const devMods = join(process.cwd(), 'mods')
  dirs.push(devMods)
  // User-data mods (packaged / user-installed)
  try {
    const userMods = join(app.getPath('userData'), 'mods')
    if (userMods !== devMods) dirs.push(userMods)
  } catch {
    // app may not be ready yet in test environments
  }
  return dirs
}

/* ─── the catalog (src/main/modCatalog.ts) ─── */

/** Where mod folders come from: the local folder now; Steam Workshop subscriptions slot in here (docs/WORKSHOP.md). */
export function modSources(): ModSource[] {
  return [new LocalFolderSource(modsDirs()), new WorkshopSource()]
}

function statePath(): string {
  try { return join(app.getPath('userData'), 'mods-state.json') } catch { return join(process.cwd(), 'mods-state.json') }
}

/** The game's own version (package.json). Not app.getVersion(): an unpackaged run reports Electron's version. */
function gameVersion(): string {
  return GAME_VERSION
}

let catalogCache: CatalogMod[] | null = null

/** The catalog, built once and rebuilt on refresh or when the player changes mods. */
export function getCatalog(refresh = false): CatalogMod[] {
  if (!catalogCache || refresh) {
    catalogCache = buildCatalog(modSources(), readModState(statePath()), gameVersion())
    faceSources = null
    logoPathCache.clear()
  }
  return catalogCache
}

/** Running mods, last = wins: resource lookups walk this list from the end. */
function activeByPriority(): CatalogMod[] {
  return activeMods(getCatalog()).reverse()
}

function locateMod(id: string): CatalogMod | null {
  return getCatalog().find((m) => m.id === id && m.status === 'active' && m.contents.database) ?? null
}

/** Save the player's enable/disable + load order, then rebuild. Unknown ids are kept (a mod can be away and come back). */
export function setModState(next: { disabled: unknown; order: unknown }): CatalogMod[] {
  const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(isModId))].slice(0, 2000) : [])
  writeModState(statePath(), { version: 1, disabled: ids(next.disabled), order: ids(next.order) })
  return getCatalog(true)
}

/** The Mods screen's view of the catalog: plain data, no absolute paths. */
export interface ModCatalogRow {
  id: string
  manifest?: ModManifest
  legacy: boolean
  origin: CatalogMod['folder']['origin']
  folderName: string
  enabled: boolean
  status: CatalogMod['status']
  problems: CatalogMod['problems']
  contents: CatalogMod['contents']
  order: number
}

export function catalogRows(refresh = false): { mods: ModCatalogRow[]; running: SaveModRef[]; workshop: boolean; gameVersion: string } {
  const cat = getCatalog(refresh)
  return {
    mods: cat.map((m) => ({
      id: m.id, legacy: m.legacy, origin: m.folder.origin, folderName: m.folder.folderName, enabled: m.enabled,
      status: m.status, problems: m.problems, contents: m.contents, order: m.order, ...(m.manifest ? { manifest: m.manifest } : {}),
    })),
    running: saveRefs(activeMods(cat)),
    workshop: new WorkshopSource().available(),
    gameVersion: gameVersion(),
  }
}

/* ─── list ─── */

/**
 * The database and era mods a new career can be built from: running mods only,
 * in load order. (Folders without mod.json still list, from database.json meta.)
 */
export function listMods(): ModListEntry[] {
  return activeMods(getCatalog())
    .filter((m) => m.contents.database && m.manifest && (m.manifest.kind === 'database' || m.manifest.kind === 'era'))
    .map((m) => ({
      id: m.id,
      name: m.manifest!.title,
      kind: m.manifest!.kind as 'database' | 'era',
      version: m.manifest!.version,
      ...(m.manifest!.season ? { season: m.manifest!.season } : {}),
      teamCount: m.contents.teamCount ?? 0,
      ...(readMarker(m.folder.path) ? { edited: true as const } : {}),
    }))
}

/* ─── read database ─── */

/**
 * The parsed database.json for mod `id`, defensively parsed (size cap, depth
 * cap, no prototype keys), with every running kits mod's kits.json applied.
 * Throws if not found or broken.
 */
export function readModDatabase(id: string): unknown {
  const mod = locateMod(id)
  if (!mod) throw new Error(`mod "${id}" is not installed or not switched on`)
  const dbPath = resolveInside(mod.folder.path, 'database.json')
  if (!dbPath) throw new Error(`mod "${id}" database is outside its folder`)
  let text: string
  try {
    if (statSync(dbPath).size > SIZE_CAPS.databaseJson) throw new Error('database.json is over the size cap')
    text = readFileSync(dbPath, 'utf8')
  } catch (err) {
    throw new Error(`failed to read mod "${id}" database: ${err instanceof Error ? err.message : String(err)}`)
  }
  const parsed = parseJsonSafe(text, { maxBytes: SIZE_CAPS.databaseJson, maxDepth: 32 })
  if (!parsed.ok) throw new Error(`failed to read mod "${id}" database: ${parsed.error}`)
  // An edited league was opened with the kits already on it; putting them on again would undo its own colours.
  if (readMarker(mod.folder.path)) return parsed.value
  const kits = activeMods(getCatalog()).filter((m) => m.contents.kits).map((m) => readKits(m.folder.path))
  return applyKits(parsed.value, kits)
}

/** A mod's preview image as a data URL (confined to its folder, real PNG/JPEG, 1 MB cap), or null. */
export async function readPreview(id: string): Promise<string | null> {
  const mod = getCatalog().find((m) => m.id === id)
  const rel = mod?.manifest?.preview
  if (!mod || !rel) return null
  const full = resolveInside(mod.folder.path, rel)
  if (!full || !existsSync(full)) return null
  try {
    if (statSync(full).size > SIZE_CAPS.preview) return null
    const buf = await readFile(full)
    const info = imageInfo(buf)
    return info ? `data:image/${info.format};base64,${buf.toString('base64')}` : null
  } catch {
    return null
  }
}

/** Run "Prepare for upload" on a local mod into <userData>/workshop-staging/<id>. */
export async function prepareForUpload(id: string): Promise<PrepareReport> {
  const mod = getCatalog().find((m) => m.id === id)
  if (!mod || mod.folder.origin !== 'local') throw new Error(`mod "${id}" is not a local mod`)
  const out = join(app.getPath('userData'), 'workshop-staging', mod.id)
  return prepareMod(mod.folder.path, out, { gameVersion: gameVersion(), validateDatabase: (db) => { validateModDatabase(db) } })
}

/* ─── leagues made in the roster editor (src/main/editedLeagues.ts) ─── */

const editedDir = (): string => join(app.getPath('userData'), 'mods')

const FILE_FILTERS = [{ name: 'League database', extensions: ['json'] }]

/** Ask where to, then write the league there. Null when the player backed out. */
async function exportEdited(name: string, db: unknown): Promise<string | null> {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = { defaultPath: join(app.getPath('documents'), csvFileName(name).replace(/\.csv$/, '.json')), filters: FILE_FILTERS }
  const r = await (win ? dialog.showSaveDialog(win, opts) : dialog.showSaveDialog(opts))
  if (r.canceled || !r.filePath) return null
  writeDatabaseFile(r.filePath, db)
  return r.filePath
}

/** Ask for a file and keep the league in it as a new edited one. Null when the player backed out. */
async function importEdited(): Promise<EditedLeague | null> {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = { properties: ['openFile' as const], filters: FILE_FILTERS }
  const r = await (win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts))
  if (r.canceled || !r.filePaths[0]) return null
  const db = readDatabaseFile(r.filePaths[0])
  const base = db.generated ? { kind: 'fictional', seed: db.generated.seed } : { kind: 'file' }
  const saved = saveEdited(editedDir(), getCatalog().map((m) => m.id), { title: db.meta.name, base, db })
  getCatalog(true)
  return saved
}

/* ─── uniforms (src/main/uniforms.ts) ─── */

/** Every running mod's uniforms in load order (the last one for a club wins), and which pictures there are: "mod/file" with a
 *  stamp of the file. A picture itself is asked for when it is worn: a league's worth is hundreds of megabytes. */
export function runningUniforms(): { made: Array<{ club: string; set: UniformSet; mod: string }>; pictures: Record<string, string> } {
  const made: Array<{ club: string; set: UniformSet; mod: string }> = [], pictures: Record<string, string> = {}
  const running = activeMods(getCatalog()), named = new Map<string, string>()
  // (a club may go by its id in a running database: the game knows it by its name)
  if (running.some((m) => m.contents.uniforms)) for (const m of running) if (m.contents.database) for (const [id, name] of Object.entries(readDatabaseMeta(join(m.folder.path, 'database.json'))?.clubs ?? {})) if (name) named.set(id, name)
  for (const m of running) {
    if (!m.contents.uniforms) continue
    const u = readUniforms(m.folder.path)
    for (const c of u.clubs) made.push({ ...c, club: named.get(c.club) ?? c.club, mod: m.id })
    for (const [file, path] of Object.entries(u.pictures)) { try { const st = statSync(path); pictures[`${m.id}/${file}`] = `${Math.round(st.mtimeMs)}-${st.size}` } catch { /* gone since: not worn */ } }
  }
  return { made, pictures }
}

/** One picture of a running mod's uniforms as a data URL, or null. Checked again: the file may have changed. */
function uniformPicture(id: string): string | null {
  const cut = id.indexOf('/'), mod = activeMods(getCatalog()).find((m) => m.id === id.slice(0, cut) && m.contents.uniforms)
  const path = mod && isPicturePath(id.slice(cut + 1)) ? resolveInside(mod.folder.path, id.slice(cut + 1)) : null
  try { return path && statSync(path).size <= SIZE_CAPS.image && imageInfo(readFileSync(path))?.format === 'png' ? asDataUrl(path) : null } catch { return null }
}

/** Ask for a PNG. Null when the player backed out; throws what is wrong with it. */
async function pickUniformPicture(kind: 'sheet' | 'patchImage'): Promise<{ name: string; url: string } | null> {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = { properties: ['openFile' as const], filters: [{ name: 'PNG', extensions: ['png'] }] }
  const r = await (win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts))
  const path = r.canceled ? undefined : r.filePaths[0]
  return path ? { name: basename(path).slice(0, 80), url: readPicked(path, kind) } : null
}

/** Ask where to, then write the blank sheet there. Null when the player backed out. */
async function saveUniformTemplate(url: string): Promise<string | null> {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(url)
  if (!m || url.length > SIZE_CAPS.image * 2) throw new Error('uniforms:template expects a PNG')
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = { defaultPath: join(app.getPath('documents'), 'uniform-template.png'), filters: [{ name: 'PNG', extensions: ['png'] }] }
  const r = await (win ? dialog.showSaveDialog(win, opts) : dialog.showSaveDialog(opts))
  if (r.canceled || !r.filePath) return null
  writeFileSync(r.filePath, Buffer.from(m[1]!, 'base64'))
  return r.filePath
}

/* ─── face images ─── */

/** A folder portraits come from, and what is in it: faceId -> its plain picture and its age stages. */
interface FaceSource { dir: string; faces: Map<string, { plain?: string; stages: Map<number, string> }> }

const FACE_FILE = /^(.+?)(?:\.a(\d{1,2}))?\.(png|webp)$/i

/** One reading of each faces/ folder, dropped when the mods change. */
let faceSources: FaceSource[] | null = null

function readFaceDir(dir: string): FaceSource {
  const faces: FaceSource['faces'] = new Map()
  let names: string[] = []
  try { names = readdirSync(dir) } catch { /* no faces here */ }
  for (const name of names) {
    if (/\.mask\.png$/i.test(name)) continue
    const m = FACE_FILE.exec(name)
    if (!m) continue
    const face = faces.get(m[1]!) ?? { stages: new Map<number, string>() }
    if (m[2] === undefined) face.plain = name
    else face.stages.set(Number(m[2]), name)
    faces.set(m[1]!, face)
  }
  return { dir, faces }
}

/** Running mods first (last in the load order wins), then the game's own pack, so any facepack overrides it. */
function allFaceSources(): FaceSource[] {
  const mods = activeByPriority() // rebuilds the catalog when it has to, which also drops the old readings
  if (faceSources) return faceSources
  const dirs = mods.filter((m) => m.contents.faces).map((m) => resolveInside(m.folder.path, 'faces')).filter((d): d is string => d !== null)
  faceSources = [...dirs, ...builtInFaceDirs()].map(readFaceDir)
  return faceSources
}

function assertFaceId(faceId: string): void {
  if (!FACE_ID_PATTERN.test(faceId)) {
    throw new Error(`invalid faceId ${JSON.stringify(faceId)}: only [A-Za-z0-9._'-] allowed`)
  }
}

async function imageUrl(dir: string, name: string): Promise<string | null> {
  const path = resolveInside(dir, name)
  if (!path || !existsSync(path)) return null
  try {
    if (statSync(path).size > SIZE_CAPS.image) return null
    return `data:image/${name.toLowerCase().endsWith('.webp') ? 'webp' : 'png'};base64,${(await readFile(path)).toString('base64')}`
  } catch {
    return null
  }
}

/** A man's picture at his age, and the shirt mask beside it (docs/FACES-AND-CRESTS.md). */
export interface FaceImages {
  url: string
  /** Null for a photo: it is shown as it is. */
  mask: string | null
  /** The picture depends on his age (`<faceId>.a28.png` and the like): ask again with one when it was left out. */
  staged: boolean
}

/**
 * The first source that has this face, whole: the picture and the mask always come from the same pack. A pack with age
 * stages shows the one for his age (28 when nobody knows it); one plain `faces/<faceId>.png` is the same at any age.
 * `large` asks for the built-in pack's bigger picture, for a card; a mod's photo has the size it has.
 */
export async function readPortrait(asked: string, age?: number, large = false): Promise<FaceImages | null> {
  assertFaceId(asked)
  // (men who share a built-in face share its files; the screens turn the picture round for every other one)
  const faceId = faceBase(asked)
  for (const src of allFaceSources()) {
    const face = src.faces.get(faceId)
    if (!face) continue
    const stage = faceStage([...face.stages.keys()], age ?? 28)
    const name = stage !== undefined ? face.stages.get(stage)! : face.plain!
    const big = large ? largeFace(src.dir, name) : null
    if (big) {
      const [url, mask] = await Promise.all([imageUrl(big.dir, big.picture), imageUrl(big.dir, big.mask)])
      if (url && mask) return { url, mask, staged: stage !== undefined }
    }
    const url = await imageUrl(src.dir, name)
    if (!url) return null
    return { url, mask: await imageUrl(src.dir, name.replace(/\.[a-z]+$/i, '.mask.png')), staged: stage !== undefined }
  }
  return null
}

/** The face image as a data URL, or null when no running mod and no built-in portrait has it. */
export async function readFace(faceId: string, age?: number): Promise<string | null> {
  return (await readPortrait(faceId, age))?.url ?? null
}

/** The shirt mask beside a generated portrait, or null. A portrait with one is drawn in the player's club's sweater. */
export async function readFaceMask(faceId: string, age?: number): Promise<string | null> {
  return (await readPortrait(faceId, age))?.mask ?? null
}

/* ─── skin tones (mods/<mod>/skin-tones.json) ─── */

function tonesFrom(file: string, out: Record<string, number>): void {
  try {
    if (statSync(file).size > SIZE_CAPS.json) return
    const parsed = parseJsonSafe(readFileSync(file, 'utf8'), { maxBytes: SIZE_CAPS.json, maxDepth: 4 })
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return
    for (const [id, tone] of Object.entries(parsed.value)) if (isSkinTone(tone) && !Object.hasOwn(out, id)) out[id] = tone
  } catch { /* a broken file never blocks a match */ }
}

function looksFrom(file: string, out: Record<string, ManLook>): void {
  try {
    if (statSync(file).size > SIZE_CAPS.json) return
    const parsed = parseJsonSafe(readFileSync(file, 'utf8'), { maxBytes: SIZE_CAPS.json, maxDepth: 4 })
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return
    for (const [id, v] of Object.entries(parsed.value)) { const look = readLook(v); if (look && !Object.hasOwn(out, id)) out[id] = look }
  } catch { /* a broken file never blocks a match */ }
}

/** One file of every running mod, merged by `from`; the mod last in the load order wins. With `dirs`, scans those mods directories directly (tests, tools). */
function fromMods<T>(name: string, has: 'skinTones' | 'looks', from: (file: string, out: Record<string, T>) => void, dirs?: string[]): Record<string, T> {
  const out: Record<string, T> = {}
  if (dirs) {
    for (const dir of dirs) {
      if (!existsSync(dir)) continue
      try {
        for (const d of readdirSync(dir, { withFileTypes: true })) {
          const file = join(dir, d.name, name)
          if (d.isDirectory() && existsSync(file)) from(file, out)
        }
      } catch { continue }
    }
    return out
  }
  for (const mod of activeByPriority()) {
    if (!mod.contents[has]) continue
    const file = resolveInside(mod.folder.path, name)
    if (file) from(file, out)
  }
  return out
}

/** Every running mod's optional skin-tones.json (faceId -> palette index 0..7). Bad entries are skipped. */
export const readSkinTones = (dirs?: string[]): Record<string, number> => fromMods('skin-tones.json', 'skinTones', tonesFrom, dirs)

/** Every running mod's optional looks.json (faceId -> hair and beard in words, domain/manLook.ts). Words the game does not know are left out. */
export const readLooks = (dirs?: string[]): Record<string, ManLook> => fromMods('looks.json', 'looks', looksFrom, dirs)

/* ─── team logos (mods/<mod>/logos/<logoId>.png) ─── */

/** logoId lookup cache: logoId -> absolute PNG path. Misses are NOT cached so
 *  a freshly imported logo pack shows up without a restart. */
const logoPathCache = new Map<string, string>()

/**
 * Search the running mods' logos/ folders (last in the load order first) for
 * <logoId>.png (logoId = the team's full name sanitized to [A-Za-z0-9._-],
 * mirrored by the renderer and the dev import script). Data URL or null.
 */
export async function readLogo(logoId: string): Promise<string | null> {
  if (!FACE_ID_PATTERN.test(logoId) || logoId.length > 60) return null

  const cached = logoPathCache.get(logoId)
  if (cached) {
    try {
      const buf = await readFile(cached)
      return `data:image/png;base64,${buf.toString('base64')}`
    } catch {
      logoPathCache.delete(logoId)
    }
  }

  for (const mod of activeByPriority()) {
    if (!mod.contents.logos) continue
    const candidate = resolveInside(mod.folder.path, `logos/${logoId}.png`)
    if (candidate && existsSync(candidate)) {
      logoPathCache.set(logoId, candidate)
      try {
        if (statSync(candidate).size > SIZE_CAPS.image) return null
        const buf = await readFile(candidate)
        return `data:image/png;base64,${buf.toString('base64')}`
      } catch {
        return null
      }
    }
  }
  return null
}

/* ─── scene backdrops (assets/scenes/<name>.png) ─── */

const scenePathCache = new Map<string, string | null>()

function scenesDirs(): string[] {
  const dirs: string[] = []
  // app.getAppPath() is the project root in dev and the asar root when
  // packaged — the reliable anchor. cwd is the fallback for odd launchers.
  try {
    dirs.push(join(app.getAppPath(), 'assets', 'scenes'))
  } catch {
    /* app not ready in tests */
  }
  const cwdScenes = join(process.cwd(), 'assets', 'scenes')
  if (!dirs.includes(cwdScenes)) dirs.push(cwdScenes)
  try {
    const userScenes = join(app.getPath('userData'), 'assets', 'scenes')
    if (!dirs.includes(userScenes)) dirs.push(userScenes)
  } catch {
    /* app not ready in tests */
  }
  return dirs
}

/** User-supplied backdrop art for meeting scenes ('boardroom', 'war-room'…).
 *  Returns a data URL or null; null results are NOT cached so newly dropped
 *  artwork appears without a restart. */
export async function readScene(name: string): Promise<string | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(name)) return null
  const cached = scenePathCache.get(name)
  if (cached) {
    try {
      const buf = await readFile(cached)
      return `data:image/png;base64,${buf.toString('base64')}`
    } catch {
      scenePathCache.delete(name)
    }
  }
  const dirs = scenesDirs()
  for (const dir of dirs) {
    const candidate = join(dir, `${name}.png`)
    if (existsSync(candidate)) {
      scenePathCache.set(name, candidate)
      try {
        const buf = await readFile(candidate)
        return `data:image/png;base64,${buf.toString('base64')}`
      } catch (err) {
        console.warn(`[scenes] found but unreadable: ${candidate}`, err)
        return null
      }
    }
  }
  console.warn(`[scenes] '${name}.png' not found in: ${dirs.join(' | ')}`)
  return null
}

/* ─── IPC registration ─── */

/**
 * Register mods:list / mods:read / mods:face IPC handlers.
 * Mirror the pattern used in saves.ts / registerSaveIpc.
 */
export function registerModIpc(ipcMain: IpcMain): void {
  ipcMain.handle('mods:list', () => listMods())

  ipcMain.handle('mods:catalog', (_event, refresh: unknown) => catalogRows(refresh === true))

  ipcMain.handle('mods:setState', (_event, next: unknown) => {
    if (!next || typeof next !== 'object') throw new Error('mods:setState expects ({ disabled, order })')
    const r = next as Record<string, unknown>
    setModState({ disabled: r['disabled'], order: r['order'] })
    return catalogRows()
  })

  ipcMain.handle('edited:list', () => listEdited(editedDir()))

  ipcMain.handle('edited:save', (_event, req: unknown) => {
    if (!req || typeof req !== 'object') throw new Error('edited:save expects ({ id?, title, base, db })')
    const saved = saveEdited(editedDir(), getCatalog(true).map((m) => m.id), req as Parameters<typeof saveEdited>[2])
    getCatalog(true)
    return saved
  })

  ipcMain.handle('edited:delete', (_event, id: unknown) => { deleteEdited(editedDir(), id); getCatalog(true) })

  ipcMain.handle('edited:export', (_event, name: unknown, db: unknown) => {
    if (typeof name !== 'string') throw new Error('edited:export expects (name: string, db)')
    return exportEdited(name, db)
  })

  ipcMain.handle('edited:import', () => importEdited())

  ipcMain.handle('uniforms:all', () => runningUniforms())
  ipcMain.handle('uniforms:picture', (_event, id: unknown) => (typeof id === 'string' && id.length < 400 ? uniformPicture(id) : null))
  ipcMain.handle('uniforms:mine', () => {
    const u = readMine(editedDir())
    return { id: u.id, clubs: u.clubs, pictures: Object.fromEntries(Object.entries(u.pictures).map(([f, p]) => [f, asDataUrl(p)])) }
  })
  ipcMain.handle('uniforms:save', (_event, req: unknown) => {
    const r = (req ?? {}) as Record<string, unknown>
    saveMine(editedDir(), r['club'], r['set'] ?? null, r['pictures'])
    getCatalog(true)
    return runningUniforms()
  })
  ipcMain.handle('uniforms:pick', (_event, kind: unknown) => pickUniformPicture(kind === 'patchImage' ? 'patchImage' : 'sheet'))
  ipcMain.handle('uniforms:template', (_event, url: unknown) => {
    if (typeof url !== 'string') throw new Error('uniforms:template expects a PNG')
    return saveUniformTemplate(url)
  })

  ipcMain.handle('mods:preview', (_event, id: unknown) => (isModId(id) ? readPreview(id) : null))

  ipcMain.handle('mods:prepare', (_event, id: unknown) => {
    if (typeof id !== 'string') throw new Error('mods:prepare expects (id: string)')
    return prepareForUpload(id)
  })

  /** Open the local mods folder (made if missing) or a prepared upload folder in the file browser. */
  ipcMain.handle('mods:openFolder', async (_event, which: unknown, id: unknown) => {
    let dir: string
    if (which === 'staging' && isModId(id)) dir = join(app.getPath('userData'), 'workshop-staging', id)
    else dir = app.isPackaged ? join(app.getPath('userData'), 'mods') : (modsDirs()[0] ?? join(app.getPath('userData'), 'mods'))
    mkdirSync(dir, { recursive: true })
    const err = await shell.openPath(dir)
    return err === '' ? dir : null
  })

  ipcMain.handle('mods:read', (_event, id: unknown) => {
    if (typeof id !== 'string') throw new Error('mods:read expects (id: string)')
    return readModDatabase(id)
  })

  ipcMain.handle('mods:face', (_event, faceId: unknown) => {
    if (typeof faceId !== 'string') throw new Error('mods:face expects (faceId: string)')
    return readFace(faceId)
  })

  ipcMain.handle('mods:faceMask', (_event, faceId: unknown) => {
    if (typeof faceId !== 'string') throw new Error('mods:faceMask expects (faceId: string)')
    return readFaceMask(faceId)
  })

  /** Picture and mask in one go, at the man's age. */
  ipcMain.handle('mods:portrait', (_event, faceId: unknown, age: unknown, large: unknown) => {
    if (typeof faceId !== 'string') throw new Error('mods:portrait expects (faceId: string, age?: number, large?: boolean)')
    return readPortrait(faceId, typeof age === 'number' && Number.isFinite(age) ? age : undefined, large === true)
  })

  /** The built-in portraits' index (faces.json) for the career to hand out, or null when the pack is not installed. */
  ipcMain.handle('mods:facePool', () => readFaceIndex())

  /** A made-up man's 3D head at one of his ages. */
  ipcMain.handle('mods:head', (_event, id: unknown, stage: unknown) => {
    if (typeof id !== 'string' || typeof stage !== 'number') throw new Error('mods:head expects (id: string, stage: number)')
    return readHead(id, stage)
  })

  ipcMain.handle('mods:scene', (_event, name: unknown) => {
    if (typeof name !== 'string') throw new Error('mods:scene expects (name: string)')
    return readScene(name)
  })

  ipcMain.handle('mods:skinTones', () => readSkinTones())
  ipcMain.handle('mods:looks', () => readLooks())

  ipcMain.handle('mods:logo', (_event, logoId: unknown) => {
    if (typeof logoId !== 'string') throw new Error('mods:logo expects (logoId: string)')
    return readLogo(logoId)
  })
}
