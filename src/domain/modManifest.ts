/**
 * The mod package format (docs/WORKSHOP.md): one folder, one mod.json manifest, validated here with clear errors; plus the pure rules every mod source shares — version ranges, load order, dependencies and conflicts, path confinement and defensive JSON parsing.
 *
 * Pure and free of Node/Electron so the main process, the packaging CLI and the
 * renderer read the same rules. Mods are DATA ONLY: nothing here (or anywhere)
 * evaluates, imports or runs a file from a mod.
 */

/* ─── the manifest ─── */

export const MANIFEST_FILE = 'mod.json'
export const MANIFEST_VERSION = 1

export const MOD_KINDS = ['database', 'facepack', 'kits', 'era'] as const
export type ModKind = (typeof MOD_KINDS)[number]

export const LOAD_ORDER_HINTS = ['first', 'normal', 'last'] as const
export type LoadOrderHint = (typeof LOAD_ORDER_HINTS)[number]

export interface ModDependency {
  id: string
  /** Version range the dependency must satisfy ('*' = any). */
  version: string
}

export interface ModManifest {
  manifestVersion: 1
  /** Stable id: lowercase letters, digits and dashes, 3–64 long. Not the folder name (Workshop folders are numbers). */
  id: string
  title: string
  author: string
  /** The mod's own version, x.y.z. */
  version: string
  /** Game versions this mod works with, e.g. ">=1.0.0 <2.0.0" or "*". */
  gameVersion: string
  kind: ModKind
  description?: string
  dependencies: ModDependency[]
  /** Mods that must not run alongside this one. */
  conflicts: string[]
  loadOrder: LoadOrderHint
  /** Preview image inside the folder (PNG/JPEG), e.g. "preview.png". */
  preview?: string
  /** Display label for database/era mods, e.g. "1987-88". */
  season?: string
  tags: string[]
}

export const MANIFEST_LIMITS = {
  /** mod.json itself. */
  manifestBytes: 64 * 1024,
  idMin: 3,
  idMax: 64,
  /** Steam's own title limit. */
  titleMax: 128,
  authorMax: 64,
  /** Steam's own description limit. */
  descriptionMax: 8000,
  listMax: 32,
  tagMax: 32,
} as const

export interface ManifestResult {
  ok: boolean
  manifest?: ModManifest
  /** Plain-English problems, each naming the field ("title: must be 1–128 characters"). */
  errors: string[]
}

const ID_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
const SEMVER_RE = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

export function isModId(v: unknown): v is string {
  return typeof v === 'string' && v.length >= MANIFEST_LIMITS.idMin && v.length <= MANIFEST_LIMITS.idMax && ID_RE.test(v)
}

/** Validate a parsed mod.json. Unknown fields are ignored; every problem is listed, not just the first. */
export function validateManifest(raw: unknown): ManifestResult {
  const errors: string[] = []
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['mod.json must be a JSON object'] }
  const r = raw as Record<string, unknown>

  const text = (key: string, max: number, required: boolean, multiline = false): string | undefined => {
    const v = r[key]
    if (v === undefined || v === null || v === '') {
      if (required) errors.push(`${key}: required`)
      return undefined
    }
    if (typeof v !== 'string') { errors.push(`${key}: must be text`); return undefined }
    const s = v.trim()
    if (!s) { if (required) errors.push(`${key}: required`); return undefined }
    if (s.length > max) errors.push(`${key}: at most ${max} characters (has ${s.length})`)
    if (CONTROL_RE.test(s) || (!multiline && /[\r\n\t]/.test(s))) errors.push(`${key}: contains control characters`)
    return s
  }

  if (r['manifestVersion'] !== MANIFEST_VERSION) errors.push(`manifestVersion: must be ${MANIFEST_VERSION}`)
  const id = r['id']
  if (!isModId(id)) errors.push(`id: ${MANIFEST_LIMITS.idMin}–${MANIFEST_LIMITS.idMax} lowercase letters, digits or dashes (got ${JSON.stringify(id)?.slice(0, 80)})`)
  const title = text('title', MANIFEST_LIMITS.titleMax, true)
  const author = text('author', MANIFEST_LIMITS.authorMax, true)
  const version = typeof r['version'] === 'string' ? r['version'].trim() : ''
  if (!parseVersion(version)) errors.push(`version: must look like 1.0.0 (got ${JSON.stringify(r['version'])?.slice(0, 40)})`)
  const gameVersion = typeof r['gameVersion'] === 'string' ? r['gameVersion'].trim() : ''
  if (!parseRange(gameVersion)) errors.push(`gameVersion: must be a range like ">=1.0.0 <2.0.0" or "*" (got ${JSON.stringify(r['gameVersion'])?.slice(0, 40)})`)
  const kind = r['kind']
  if (!MOD_KINDS.includes(kind as ModKind)) errors.push(`kind: one of ${MOD_KINDS.join(', ')} (got ${JSON.stringify(kind)?.slice(0, 40)})`)
  const description = text('description', MANIFEST_LIMITS.descriptionMax, false, true)
  const season = text('season', 32, false)

  const dependencies: ModDependency[] = []
  const deps = r['dependencies']
  if (deps !== undefined) {
    if (!Array.isArray(deps)) errors.push('dependencies: must be a list')
    else if (deps.length > MANIFEST_LIMITS.listMax) errors.push(`dependencies: at most ${MANIFEST_LIMITS.listMax}`)
    else deps.forEach((d, i) => {
      // "id", "id@>=1.2.0" or { id, version }
      let depId: unknown, range: unknown = '*'
      if (typeof d === 'string') { const at = d.indexOf('@'); depId = at < 0 ? d : d.slice(0, at); if (at >= 0) range = d.slice(at + 1) }
      else if (d && typeof d === 'object') { depId = (d as Record<string, unknown>)['id']; range = (d as Record<string, unknown>)['version'] ?? '*' }
      if (!isModId(depId)) { errors.push(`dependencies[${i}]: not a valid mod id`); return }
      if (typeof range !== 'string' || !parseRange(range)) { errors.push(`dependencies[${i}]: version must be a range like ">=1.0.0"`); return }
      if (depId === id) { errors.push(`dependencies[${i}]: a mod cannot depend on itself`); return }
      dependencies.push({ id: depId, version: range.trim() })
    })
  }

  const conflicts: string[] = []
  const conf = r['conflicts']
  if (conf !== undefined) {
    if (!Array.isArray(conf)) errors.push('conflicts: must be a list of mod ids')
    else if (conf.length > MANIFEST_LIMITS.listMax) errors.push(`conflicts: at most ${MANIFEST_LIMITS.listMax}`)
    else conf.forEach((c, i) => { if (isModId(c) && c !== id) conflicts.push(c); else errors.push(`conflicts[${i}]: not a valid mod id`) })
  }

  const lo = r['loadOrder'] ?? 'normal'
  if (!LOAD_ORDER_HINTS.includes(lo as LoadOrderHint)) errors.push(`loadOrder: one of ${LOAD_ORDER_HINTS.join(', ')}`)

  let preview: string | undefined
  if (r['preview'] !== undefined) {
    const p = r['preview']
    if (typeof p !== 'string' || !isSafeRelativePath(p) || !/\.(png|jpe?g)$/i.test(p)) errors.push('preview: a PNG or JPEG path inside the mod folder, like "preview.png"')
    else preview = normaliseRelativePath(p)
  }

  const tags: string[] = []
  if (r['tags'] !== undefined) {
    if (!Array.isArray(r['tags'])) errors.push('tags: must be a list of words')
    else for (const tg of r['tags'].slice(0, MANIFEST_LIMITS.listMax)) {
      if (typeof tg === 'string' && tg.trim() && tg.length <= MANIFEST_LIMITS.tagMax && !CONTROL_RE.test(tg)) tags.push(tg.trim())
      else errors.push('tags: each tag is 1–32 characters of text')
    }
  }

  if (errors.length) return { ok: false, errors }
  const manifest: ModManifest = {
    manifestVersion: 1,
    id: id as string,
    title: title!,
    author: author!,
    version,
    gameVersion,
    kind: kind as ModKind,
    dependencies,
    conflicts,
    loadOrder: lo as LoadOrderHint,
    tags,
    ...(description ? { description } : {}),
    ...(preview ? { preview } : {}),
    ...(season ? { season } : {}),
  }
  return { ok: true, manifest, errors: [] }
}

/** A clean mod id from any folder or title ("NHL EHM 2026" → "nhl-ehm-2026"). */
export function slugModId(s: string): string {
  const slug = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MANIFEST_LIMITS.idMax).replace(/-+$/, '')
  return slug.length >= MANIFEST_LIMITS.idMin ? slug : `mod-${slug || 'unnamed'}`.slice(0, MANIFEST_LIMITS.idMax)
}

/* ─── versions ─── */

export type Version = [number, number, number]

export function parseVersion(v: string): Version | null {
  const m = SEMVER_RE.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

type Comparator = { op: '>=' | '<=' | '>' | '<' | '='; v: Version }

/** "*" | space-separated comparators (">=1.0.0 <2.0.0", "=1.2.3", "1.2.3"). Null when malformed. */
export function parseRange(range: string): Comparator[] | null {
  const s = range.trim()
  if (!s || s.length > 64) return null
  if (s === '*') return []
  const out: Comparator[] = []
  for (const part of s.split(/\s+/)) {
    const m = /^(>=|<=|>|<|=)?(.+)$/.exec(part)
    const v = m && parseVersion(m[2]!)
    if (!m || !v) return null
    out.push({ op: (m[1] as Comparator['op']) ?? '=', v })
  }
  return out
}

export function satisfies(version: string, range: string): boolean {
  const v = parseVersion(version)
  const cs = parseRange(range)
  if (!v || !cs) return false
  return cs.every(({ op, v: w }) => {
    const c = compareVersions(v, w)
    return op === '>=' ? c >= 0 : op === '<=' ? c <= 0 : op === '>' ? c > 0 : op === '<' ? c < 0 : c === 0
  })
}

/* ─── load order, dependencies, conflicts ─── */

/** One problem with a mod, as data; the Mods screen words it (i18n). */
export type ModProblem =
  | { code: 'invalid'; errors: string[] }
  | { code: 'duplicate'; otherSource: string }
  | { code: 'gameVersion'; range: string; game: string }
  | { code: 'missingDep'; dep: string; range: string }
  | { code: 'depDisabled'; dep: string }
  | { code: 'depVersion'; dep: string; range: string; has: string }
  | { code: 'depHeldBack'; dep: string }
  | { code: 'depLoadsAfter'; dep: string }
  | { code: 'conflict'; other: string }
  | { code: 'unsafeFiles'; files: string[] }
  /** Parts of kits.json's uniforms that are left out (src/main/uniforms.ts); the club wears its own there. */
  | { code: 'uniform'; notes: UniformNote[] }

/** One thing wrong with a uniform in a mod: which club ('' = the whole file), where in it, and what. */
export interface UniformNote {
  club: string
  where: string
  code: 'shape' | 'colour' | 'choice' | 'number' | 'tooMany' | 'path' | 'unknown' | 'json' | 'missing' | 'tooBig' | 'notPng' | 'pixels' | 'square'
  got?: string
}

export type ModStatus = 'active' | 'disabled' | 'held'

export interface ResolveInput {
  /** Manifest id (or the folder's id when the manifest is broken). */
  id: string
  manifest?: ModManifest | undefined
  enabled: boolean
  /** Problems found while reading the folder (bad manifest, duplicate id, unsafe files). */
  problems?: ModProblem[] | undefined
}

export interface ResolvedMod {
  id: string
  status: ModStatus
  problems: ModProblem[]
}

const HINT_RANK: Record<LoadOrderHint, number> = { first: 0, normal: 1, last: 2 }

/**
 * The load order: the player's saved order first (ids he has arranged), then mods
 * he has never placed, sorted by their loadOrder hint and title. Later mods win
 * when two change the same thing.
 */
export function orderMods<T extends { id: string; manifest?: ModManifest | undefined }>(mods: T[], saved: readonly string[]): T[] {
  const pos = new Map(saved.map((id, i) => [id, i]))
  const placed = mods.filter((m) => pos.has(m.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!)
  const fresh = mods.filter((m) => !pos.has(m.id)).sort((a, b) =>
    HINT_RANK[a.manifest?.loadOrder ?? 'normal'] - HINT_RANK[b.manifest?.loadOrder ?? 'normal']
    || (a.manifest?.title ?? a.id).localeCompare(b.manifest?.title ?? b.id))
  // A fresh 'first' mod goes ahead of everything; the rest join at the end,
  // each after any fresh mod it depends on.
  const depsFirst = (list: T[]): T[] => {
    const byId = new Map(list.map((m) => [m.id, m]))
    const out: T[] = []
    const seen = new Set<string>()
    const visit = (m: T, depth: number): void => {
      if (seen.has(m.id) || depth > list.length) return
      seen.add(m.id)
      for (const d of m.manifest?.dependencies ?? []) { const dm = byId.get(d.id); if (dm) visit(dm, depth + 1) }
      out.push(m)
    }
    for (const m of list) visit(m, 0)
    return out
  }
  return [...depsFirst(fresh.filter((m) => m.manifest?.loadOrder === 'first')), ...placed, ...depsFirst(fresh.filter((m) => m.manifest?.loadOrder !== 'first'))]
}

/**
 * Decide which mods run. Input must already be in load order. A mod is held back
 * (listed, not loaded) when its manifest is broken, it was made for another game
 * version, a dependency is missing/disabled/held/too old, or it conflicts with a
 * mod that loads before it. A dependency that loads AFTER its dependant is a
 * warning only.
 */
export function resolveMods(ordered: ResolveInput[], gameVersion: string): ResolvedMod[] {
  const byId = new Map<string, ResolveInput>()
  for (const m of ordered) if (!byId.has(m.id)) byId.set(m.id, m)
  const index = new Map(ordered.map((m, i) => [m.id, i]))
  const status = new Map<string, ModStatus>()
  const problems = new Map<string, ModProblem[]>()
  const blocking = (p: ModProblem): boolean => p.code !== 'depLoadsAfter' && p.code !== 'unsafeFiles' && p.code !== 'uniform'

  for (const m of ordered) {
    const ps: ModProblem[] = [...(m.problems ?? [])]
    if (!m.manifest && !ps.some((p) => p.code === 'invalid')) ps.push({ code: 'invalid', errors: ['mod.json is missing'] })
    if (m.manifest && !satisfies(gameVersion, m.manifest.gameVersion) && parseVersion(gameVersion)) {
      ps.push({ code: 'gameVersion', range: m.manifest.gameVersion, game: gameVersion })
    }
    problems.set(m.id, ps)
    status.set(m.id, !m.enabled ? 'disabled' : ps.some(blocking) ? 'held' : 'active')
  }

  // Dependencies and conflicts can cascade (A needs B, B is held) — settle to a fixed point.
  for (let pass = 0; pass < ordered.length + 1; pass++) {
    let changed = false
    for (const m of ordered) {
      if (!m.manifest || status.get(m.id) === 'disabled') continue
      const ps = (problems.get(m.id) ?? []).filter((p) => !['missingDep', 'depDisabled', 'depVersion', 'depHeldBack', 'depLoadsAfter', 'conflict'].includes(p.code))
      for (const dep of m.manifest.dependencies) {
        const d = byId.get(dep.id)
        if (!d?.manifest) ps.push({ code: 'missingDep', dep: dep.id, range: dep.version })
        else if (!satisfies(d.manifest.version, dep.version)) ps.push({ code: 'depVersion', dep: dep.id, range: dep.version, has: d.manifest.version })
        else if (status.get(dep.id) === 'disabled') ps.push({ code: 'depDisabled', dep: dep.id })
        else if (status.get(dep.id) === 'held') ps.push({ code: 'depHeldBack', dep: dep.id })
        else if ((index.get(dep.id) ?? 0) > (index.get(m.id) ?? 0)) ps.push({ code: 'depLoadsAfter', dep: dep.id })
      }
      // Declared either way round; the mod that loads later is the one held back.
      for (const other of ordered) {
        if (other.id === m.id || !other.manifest || status.get(other.id) !== 'active') continue
        const declared = m.manifest.conflicts.includes(other.id) || other.manifest.conflicts.includes(m.id)
        if (declared && (index.get(other.id) ?? 0) < (index.get(m.id) ?? 0)) ps.push({ code: 'conflict', other: other.id })
      }
      problems.set(m.id, ps)
      const next: ModStatus = ps.some(blocking) ? 'held' : 'active'
      if (next !== status.get(m.id)) { status.set(m.id, next); changed = true }
    }
    if (!changed) break
  }

  return ordered.map((m) => ({ id: m.id, status: status.get(m.id)!, problems: problems.get(m.id) ?? [] }))
}

/* ─── the mods a save was made with ─── */

export interface SaveModRef {
  id: string
  title: string
  version: string
  kind: ModKind
}

export type SaveModDiff =
  | { code: 'missing'; mod: SaveModRef }
  | { code: 'version'; mod: SaveModRef; now: string }
  | { code: 'added'; mod: SaveModRef }

/** How the running mods differ from the ones a save was made with (empty = same). */
export function diffSaveMods(saved: readonly SaveModRef[] | undefined, running: readonly SaveModRef[]): SaveModDiff[] {
  if (!saved) return []
  const now = new Map(running.map((m) => [m.id, m]))
  const was = new Set(saved.map((m) => m.id))
  const out: SaveModDiff[] = []
  for (const m of saved) {
    const r = now.get(m.id)
    if (!r) out.push({ code: 'missing', mod: m })
    else if (r.version !== m.version) out.push({ code: 'version', mod: m, now: r.version })
  }
  // A database added later changes nothing in a running career; faces and kits do.
  for (const m of running) if (!was.has(m.id) && m.kind !== 'database' && m.kind !== 'era') out.push({ code: 'added', mod: m })
  return out
}

/** Defensive read of a save's `mods` field (any shape in, clean refs out). */
export function readSaveMods(raw: unknown): SaveModRef[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: SaveModRef[] = []
  for (const m of raw.slice(0, 256)) {
    if (!m || typeof m !== 'object') continue
    const r = m as Record<string, unknown>
    if (isModId(r['id']) && typeof r['version'] === 'string' && MOD_KINDS.includes(r['kind'] as ModKind)) {
      out.push({ id: r['id'], version: r['version'].slice(0, 32), kind: r['kind'] as ModKind, title: typeof r['title'] === 'string' ? r['title'].slice(0, 128) : r['id'] })
    }
  }
  return out
}

/* ─── safety: paths ─── */

const WIN_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i

/**
 * True when `p` is a plain relative path that stays inside its folder: no
 * absolute or drive paths, no "..", no NUL, no Windows device names, no
 * alternate data streams. Backslashes count as separators.
 */
export function isSafeRelativePath(p: string): boolean {
  if (typeof p !== 'string' || !p || p.length > 260) return false
  if (p.includes('\0') || p.includes(':')) return false
  const n = p.replace(/\\/g, '/')
  if (n.startsWith('/') || n.startsWith('~')) return false
  const parts = n.split('/')
  if (parts.length > 8) return false
  return parts.every((s) => s !== '' && s !== '.' && s !== '..' && !WIN_RESERVED.test(s) && !/[<>|?*"]/.test(s) && !/[. ]$/.test(s))
}

export function normaliseRelativePath(p: string): string {
  return p.replace(/\\/g, '/')
}

/* ─── safety: JSON ─── */

export interface SafeJsonOptions {
  maxBytes: number
  /** Deepest nesting allowed (objects + arrays). */
  maxDepth?: number
}

export type SafeJson = { ok: true; value: unknown } | { ok: false; error: string }

const POISON = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * JSON.parse with guard rails for files a stranger wrote: a size cap checked
 * before parsing, a BOM tolerated, prototype-poisoning keys dropped, and a depth
 * cap (one iterative walk does both). Never throws.
 */
export function parseJsonSafe(text: string, opts: SafeJsonOptions): SafeJson {
  if (typeof text !== 'string') return { ok: false, error: 'not text' }
  // Length in UTF-16 units is a lower bound on bytes; good enough as a pre-check, the caller caps the raw file too.
  if (text.length > opts.maxBytes) return { ok: false, error: `file is over ${formatBytes(opts.maxBytes)}` }
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  let value: unknown
  try {
    value = JSON.parse(src)
  } catch (err) {
    return { ok: false, error: `not valid JSON (${err instanceof Error ? err.message.slice(0, 120) : 'parse error'})` }
  }
  const maxDepth = opts.maxDepth ?? 64
  // Iterative walk so a hostile file cannot blow the stack.
  const stack: Array<[unknown, number]> = [[value, 1]]
  while (stack.length) {
    const [v, d] = stack.pop()!
    if (v === null || typeof v !== 'object') continue
    if (d > maxDepth) return { ok: false, error: `nested deeper than ${maxDepth} levels` }
    if (Array.isArray(v)) {
      for (const c of v) if (c !== null && typeof c === 'object') stack.push([c, d + 1])
      continue
    }
    // JSON.parse makes "__proto__" an own key, not the prototype; drop it (and its cousins) so no later merge can act on it.
    for (const k of POISON) if (Object.hasOwn(v, k)) delete (v as Record<string, unknown>)[k]
    for (const k in v) {
      const c = (v as Record<string, unknown>)[k]
      if (c !== null && typeof c === 'object') stack.push([c, d + 1])
    }
  }
  return { ok: true, value }
}

export function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${Math.round((n / (1024 * 1024)) * 10) / 10} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} bytes`
}
