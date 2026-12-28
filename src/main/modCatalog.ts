/**
 * The mod catalog: every mod folder from every ModSource (the local mods folder now, Steam Workshop subscriptions later), read through mod.json (or a manifest made up for folders from before mod.json), with the player's enable/disable and load-order state applied and the dependency/conflict rules resolved.
 *
 * Node only, no Electron: src/main/mods.ts wires it to IPC and the app paths.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  MANIFEST_FILE, MANIFEST_LIMITS, isModId, orderMods, parseJsonSafe, resolveMods, slugModId, validateManifest,
  type ModKind, type ModManifest, type ModProblem, type ModStatus, type SaveModRef,
} from '../domain/modManifest'
import { SIZE_CAPS, isExecutableName, resolveInside, walkMod } from './modFiles'
import { readUniforms } from './uniforms'

/* ─── sources ─── */

export type ModOrigin = 'local' | 'workshop'

export interface ModFolder {
  /** Folder name: the mod's name for a local mod, the item number for a Workshop download. */
  folderName: string
  path: string
  origin: ModOrigin
  workshopItemId?: string
}

/** Where mod folders come from. The game only ever reads folders; a source just says which. */
export interface ModSource {
  readonly origin: ModOrigin
  /** False when the source cannot be used on this machine (no Steam, SDK not approved yet). */
  available(): boolean
  folders(): ModFolder[]
}

/** Sub-folders of one or more mods directories (dev: <project>/mods, packaged: <userData>/mods). */
export class LocalFolderSource implements ModSource {
  readonly origin = 'local' as const
  constructor(private readonly dirs: string[]) {}
  available(): boolean { return true }
  folders(): ModFolder[] {
    const out: ModFolder[] = []
    for (const dir of this.dirs) {
      for (const name of listDirs(dir)) out.push({ folderName: name, path: join(dir, name), origin: 'local' })
    }
    return out
  }
}

/**
 * Steam Workshop subscriptions. Off until the owner approves the Steamworks SDK
 * (docs/WORKSHOP.md): then `folders()` returns one entry per subscribed,
 * installed item — ISteamUGC::GetSubscribedItems + GetItemInstallInfo give the
 * item id and its install folder — and every other part of the mod system
 * already treats those folders like local ones.
 */
export class WorkshopSource implements ModSource {
  readonly origin = 'workshop' as const
  constructor(private readonly items: () => Array<{ itemId: string; folder: string }> = () => []) {}
  available(): boolean { return false }
  folders(): ModFolder[] {
    if (!this.available()) return []
    return this.items().map((it) => ({ folderName: it.itemId, path: it.folder, origin: 'workshop' as const, workshopItemId: it.itemId }))
  }
}

function listDirs(dir: string): string[] {
  if (!existsSync(dir)) return []
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort()
  } catch {
    return []
  }
}

/* ─── reading one folder ─── */

export interface ModContents {
  database: boolean
  teamCount?: number
  faces: number
  logos: number
  skinTones: boolean
  looks: boolean
  kits: boolean
  /** Clubs with uniforms of their own in kits.json. */
  uniforms?: number
  audio: number
  bytes: number
}

export interface CatalogEntry {
  id: string
  folder: ModFolder
  manifest?: ModManifest
  /** The folder has no mod.json yet; the game made one up from what is inside. */
  legacy: boolean
  /** Problems found reading the folder (before load-order rules). */
  problems: ModProblem[]
  contents: ModContents
}

/** Database meta is parsed from a ~37 MB file; keep it per file version. */
const dbMetaCache = new Map<string, { key: string; name?: string; author?: string; season?: string; teamCount: number; clubs: Record<string, string> }>()

export function readDatabaseMeta(path: string): { name?: string; author?: string; season?: string; teamCount: number; /** full name by externalId, farm clubs too */ clubs: Record<string, string> } | null {
  let st
  try { st = statSync(path) } catch { return null }
  if (st.size > SIZE_CAPS.databaseJson) return null
  const key = `${st.mtimeMs}:${st.size}`
  const hit = dbMetaCache.get(path)
  if (hit?.key === key) return hit
  const parsed = parseJsonSafe(readFileSync(path, 'utf8'), { maxBytes: SIZE_CAPS.databaseJson, maxDepth: 32 })
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return null
  const raw = parsed.value as Record<string, unknown>
  const meta = (raw['meta'] ?? {}) as Record<string, unknown>
  let teamCount = 0
  const clubs: Record<string, string> = {}
  const name = (t: unknown): void => { const r = t as Record<string, unknown> | null; if (r && typeof r['externalId'] === 'string') clubs[r['externalId']] = `${String(r['city'] ?? '')} ${String(r['nickname'] ?? '')}`.trim().slice(0, 64) }
  for (const conf of Array.isArray(raw['conferences']) ? raw['conferences'] : []) {
    for (const div of Array.isArray((conf as Record<string, unknown>)?.['divisions']) ? (conf as Record<string, unknown[]>)['divisions']! : []) {
      const teams = (div as Record<string, unknown>)?.['teams']
      if (Array.isArray(teams)) { teamCount += teams.length; for (const t of teams) { name(t); name((t as Record<string, unknown> | null)?.['affiliate']) } }
    }
  }
  const out = {
    key,
    teamCount,
    clubs,
    ...(typeof meta['name'] === 'string' ? { name: meta['name'].slice(0, 128) } : {}),
    ...(typeof meta['author'] === 'string' ? { author: meta['author'].slice(0, 64) } : {}),
    ...(typeof meta['season'] === 'string' ? { season: meta['season'].slice(0, 32) } : {}),
  }
  dbMetaCache.set(path, out)
  return out
}

/** A manifest for a folder from before mod.json, built from what is inside it. Null when there is nothing a mod can carry. */
export function legacyManifest(folderName: string, contents: ModContents, dbMeta: ReturnType<typeof readDatabaseMeta>): ModManifest | null {
  const kind: ModKind | null = contents.database ? 'database' : contents.faces > 0 ? 'facepack' : contents.logos > 0 || contents.kits ? 'kits' : null
  if (!kind) return null
  const title = (dbMeta?.name ?? folderName).trim().slice(0, MANIFEST_LIMITS.titleMax) || folderName
  return {
    manifestVersion: 1,
    id: slugModId(folderName),
    title,
    author: (dbMeta?.author ?? 'Unknown').trim().slice(0, MANIFEST_LIMITS.authorMax) || 'Unknown',
    version: '1.0.0',
    gameVersion: '*',
    kind,
    dependencies: [],
    conflicts: [],
    loadOrder: 'normal',
    tags: [],
    ...(dbMeta?.season ? { season: dbMeta.season } : {}),
  }
}

export function readModFolder(folder: ModFolder): CatalogEntry {
  const problems: ModProblem[] = []
  const walk = walkMod(folder.path)
  const contents: ModContents = { database: false, faces: 0, logos: 0, skinTones: false, looks: false, kits: false, audio: 0, bytes: 0 }
  const unsafe: string[] = []
  for (const f of walk.files) {
    contents.bytes += f.size
    const lower = f.rel.toLowerCase()
    if (f.link) { unsafe.push(f.rel); continue }
    if (isExecutableName(f.rel)) unsafe.push(f.rel)
    else if (lower === 'database.json') contents.database = true
    else if (lower === 'skin-tones.json') contents.skinTones = true
    else if (lower === 'looks.json') contents.looks = true
    else if (lower === 'kits.json') contents.kits = true
    else if (lower.startsWith('faces/') && !lower.endsWith('.mask.png') && /\.(png|jpe?g)$/.test(lower)) contents.faces++
    else if (lower.startsWith('logos/') && /\.(png|jpe?g)$/.test(lower)) contents.logos++
    else if (lower.endsWith('.ogg')) contents.audio++
  }
  if (unsafe.length) problems.push({ code: 'unsafeFiles', files: unsafe.slice(0, 20) })

  if (contents.kits) {
    const made = readUniforms(folder.path)
    if (made.clubs.length) contents.uniforms = made.clubs.length
    if (made.notes.length) problems.push({ code: 'uniform', notes: made.notes.slice(0, 20) })
  }

  const dbMeta = contents.database ? readDatabaseMeta(join(folder.path, 'database.json')) : null
  if (dbMeta) contents.teamCount = dbMeta.teamCount

  const manifestPath = join(folder.path, MANIFEST_FILE)
  let manifest: ModManifest | undefined
  let legacy = false
  if (existsSync(manifestPath)) {
    let text = ''
    try {
      text = statSync(manifestPath).size > MANIFEST_LIMITS.manifestBytes ? '' : readFileSync(manifestPath, 'utf8')
    } catch { /* unreadable */ }
    const parsed = text ? parseJsonSafe(text, { maxBytes: MANIFEST_LIMITS.manifestBytes, maxDepth: 8 }) : { ok: false as const, error: `mod.json is empty or over ${MANIFEST_LIMITS.manifestBytes / 1024} KB` }
    if (!parsed.ok) problems.push({ code: 'invalid', errors: [`mod.json: ${parsed.error}`] })
    else {
      const res = validateManifest(parsed.value)
      if (res.ok) manifest = res.manifest
      else problems.push({ code: 'invalid', errors: res.errors })
    }
    if (manifest?.preview && !resolveInside(folder.path, manifest.preview)) problems.push({ code: 'invalid', errors: ['preview: points outside the mod folder'] })
    if ((manifest?.kind === 'database' || manifest?.kind === 'era') && !contents.database) problems.push({ code: 'invalid', errors: [`kind is ${manifest.kind} but there is no database.json`] })
  } else {
    const synth = legacyManifest(folder.folderName, contents, dbMeta)
    if (synth) { manifest = synth; legacy = true }
    else problems.push({ code: 'invalid', errors: ['no mod.json and nothing a mod can carry (database.json, faces/, logos/ or kits.json)'] })
  }

  const id = manifest?.id ?? (isModId(slugModId(folder.folderName)) ? slugModId(folder.folderName) : 'unnamed-mod')
  return { id, folder, legacy, problems, contents, ...(manifest ? { manifest } : {}) }
}

/* ─── player state ─── */

export interface ModState {
  version: 1
  /** Mods the player switched off (new mods start on). */
  disabled: string[]
  /** The player's load order, top first. */
  order: string[]
}

export const EMPTY_STATE: ModState = { version: 1, disabled: [], order: [] }

export function readModState(path: string): ModState {
  try {
    const parsed = parseJsonSafe(readFileSync(path, 'utf8'), { maxBytes: 256 * 1024, maxDepth: 4 })
    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return { ...EMPTY_STATE }
    const r = parsed.value as Record<string, unknown>
    const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(isModId))].slice(0, 2000) : [])
    return { version: 1, disabled: ids(r['disabled']), order: ids(r['order']) }
  } catch {
    return { ...EMPTY_STATE }
  }
}

export function writeModState(path: string, state: ModState): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2))
  renameSync(tmp, path)
}

/* ─── the catalog ─── */

export interface CatalogMod extends CatalogEntry {
  enabled: boolean
  status: ModStatus
  /** Position in the load order, 0 = loads first. */
  order: number
}

export function buildCatalog(sources: ModSource[], state: ModState, gameVersion: string): CatalogMod[] {
  const entries: CatalogEntry[] = []
  const seen = new Map<string, CatalogEntry>()
  for (const src of sources) {
    if (!src.available()) continue
    for (const folder of src.folders()) {
      const e = readModFolder(folder)
      const first = seen.get(e.id)
      if (first) {
        // Same id twice: the first one found (local before Workshop) runs; the copy is listed, held back.
        entries.push({ ...e, id: `${e.id}~${entries.length}`, problems: [...e.problems, { code: 'duplicate', otherSource: first.folder.origin }] })
        continue
      }
      seen.set(e.id, e)
      entries.push(e)
    }
  }
  const disabled = new Set(state.disabled)
  const ordered = orderMods(entries, state.order)
  const resolved = resolveMods(ordered.map((e) => ({ id: e.id, manifest: e.manifest, enabled: !disabled.has(e.id), problems: e.problems })), gameVersion)
  return ordered.map((e, i) => ({ ...e, enabled: !disabled.has(e.id), status: resolved[i]!.status, problems: resolved[i]!.problems, order: i }))
}

/** Running mods in load order (first = loads first, last wins). */
export function activeMods(catalog: CatalogMod[]): CatalogMod[] {
  return catalog.filter((m) => m.status === 'active')
}

export function saveRefs(mods: CatalogMod[]): SaveModRef[] {
  return mods.filter((m) => m.manifest).map((m) => ({ id: m.id, title: m.manifest!.title, version: m.manifest!.version, kind: m.manifest!.kind }))
}

/* ─── kits.json ─── */

const HEX = /^#[0-9A-Fa-f]{6}$/
const LOGO_ID = /^[A-Za-z0-9._'-]{1,60}$/

export interface KitOverride { primary?: string; secondary?: string; logoId?: string }

/** Read a kits mod's kits.json: { "teams": { "<externalId or ABBR>": { primary, secondary, logoId } } }. Bad entries are dropped. */
export function readKits(folder: string): Record<string, KitOverride> {
  const file = resolveInside(folder, 'kits.json')
  if (!file || !existsSync(file)) return {}
  try {
    if (statSync(file).size > SIZE_CAPS.json) return {}
    const parsed = parseJsonSafe(readFileSync(file, 'utf8'), { maxBytes: SIZE_CAPS.json, maxDepth: 12 })
    if (!parsed.ok) return {}
    const teams = (parsed.value as Record<string, unknown> | null)?.['teams']
    if (!teams || typeof teams !== 'object' || Array.isArray(teams)) return {}
    const out: Record<string, KitOverride> = Object.create(null) as Record<string, KitOverride>
    for (const [key, v] of Object.entries(teams).slice(0, 2000)) {
      if (!v || typeof v !== 'object' || key.length > 64) continue
      const r = v as Record<string, unknown>
      const k: KitOverride = {}
      if (typeof r['primary'] === 'string' && HEX.test(r['primary'])) k.primary = r['primary']
      if (typeof r['secondary'] === 'string' && HEX.test(r['secondary'])) k.secondary = r['secondary']
      if (typeof r['logoId'] === 'string' && LOGO_ID.test(r['logoId'])) k.logoId = r['logoId']
      if (Object.keys(k).length) out[key] = k
    }
    return out
  } catch {
    return {}
  }
}

/** Apply kit overrides (later mods win) to a database's clubs and their affiliates, matched by externalId or abbreviation. Returns a copy. */
export function applyKits(db: unknown, kitSets: Array<Record<string, KitOverride>>): unknown {
  if (!kitSets.some((k) => Object.keys(k).length) || !db || typeof db !== 'object') return db
  const copy = structuredClone(db) as Record<string, unknown>
  const patch = (team: Record<string, unknown> | undefined): void => {
    if (!team || typeof team !== 'object') return
    for (const set of kitSets) {
      const k = (typeof team['externalId'] === 'string' ? set[team['externalId']] : undefined) ?? (typeof team['abbreviation'] === 'string' ? set[team['abbreviation']] : undefined)
      if (k) Object.assign(team, k)
    }
  }
  for (const conf of Array.isArray(copy['conferences']) ? copy['conferences'] : []) {
    for (const div of Array.isArray((conf as Record<string, unknown>)?.['divisions']) ? (conf as Record<string, unknown[]>)['divisions']! : []) {
      for (const team of Array.isArray((div as Record<string, unknown>)?.['teams']) ? ((div as Record<string, unknown>)['teams'] as Array<Record<string, unknown>>) : []) {
        patch(team)
        patch(team['affiliate'] as Record<string, unknown> | undefined)
      }
    }
  }
  return copy
}
