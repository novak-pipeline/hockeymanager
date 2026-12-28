/**
 * Renderer-side helpers for the mod bridge exposed by the preload script.
 * Falls back gracefully when running in a plain browser (no window.hockey.mods).
 */
import { diffSaveMods, readSaveMods, type ModManifest, type ModProblem, type ModStatus, type SaveModRef } from '@domain/modManifest'
import { askChoice } from '../components/ChoiceDialog'
import { t } from '../i18n'
import { FACE_STAGES, faceMirrored, faceStage, isPoolFace } from '@domain/facePool'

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

/** One row of the Mods screen (src/main/mods.ts ModCatalogRow). */
export interface ModRow {
  id: string
  manifest?: ModManifest
  legacy: boolean
  origin: 'local' | 'workshop'
  folderName: string
  enabled: boolean
  status: ModStatus
  problems: ModProblem[]
  contents: { database: boolean; teamCount?: number; faces: number; logos: number; skinTones: boolean; looks?: boolean; kits: boolean; uniforms?: number; audio: number; bytes: number }
  order: number
}

export interface ModCatalog {
  mods: ModRow[]
  /** Running mods, as a save records them. */
  running: SaveModRef[]
  workshop: boolean
  gameVersion: string
}

/** "Prepare for upload" result (src/main/modPackage.ts PrepareReport). */
export interface PrepareReport {
  ok: boolean
  manifest?: ModManifest
  outDir: string
  contentDir: string
  previewPath?: string
  kept: number
  keptBytes: number
  stripped: Array<{ path: string; reason: string; detail?: string }>
  checks: Array<{ level: 'pass' | 'warn' | 'fail' | 'info'; code: string; vars?: Record<string, string | number>; text: string }>
}

// Minimal shape of the bridge surface this module needs.
interface ModsBridge {
  list(): Promise<ModListEntry[]>
  read(id: string): Promise<unknown>
  face(faceId: string): Promise<string | null>
  faceMask?(faceId: string): Promise<string | null>
  portrait?(faceId: string, age?: number, large?: boolean): Promise<{ url: string; mask: string | null; staged: boolean } | null>
  facePool?(): Promise<unknown>
  scene?(name: string): Promise<string | null>
  logo?(logoId: string): Promise<string | null>
  catalog?(refresh?: boolean): Promise<unknown>
  setState?(next: { disabled: string[]; order: string[] }): Promise<unknown>
  preview?(id: string): Promise<string | null>
  prepare?(id: string): Promise<unknown>
  openFolder?(which: 'mods' | 'staging', id?: string): Promise<string | null>
}

function bridge(): ModsBridge | null {
  const hockey = (window as unknown as { hockey?: { mods?: ModsBridge } }).hockey
  return hockey?.mods ?? null
}

/** Returns [] when bridge is absent (browser dev / tests). */
export async function listMods(): Promise<ModListEntry[]> {
  try {
    return (await bridge()?.list()) ?? []
  } catch {
    return []
  }
}

/** Returns null when bridge is absent or the mod is not found. */
export async function readModDatabase(id: string): Promise<unknown> {
  try {
    return (await bridge()?.read(id)) ?? null
  } catch {
    return null
  }
}

/** User-supplied scene backdrop (assets/scenes/<name>.png) as a data URL, or null. */
export async function getScene(name: string): Promise<string | null> {
  const b = bridge()
  if (!b) { console.warn('[scenes] mods bridge missing (preload not loaded?)'); return null }
  if (!b.scene) { console.warn('[scenes] bridge has no scene() — preload is stale, restart the app'); return null }
  try {
    return (await b.scene(name)) ?? null
  } catch (err) {
    console.warn('[scenes] IPC failed:', err)
    return null
  }
}

/** Returns a data URL string or null if the face image is absent / bridge unavailable. */
export async function getFace(faceId: string): Promise<string | null> {
  try {
    return (await bridge()?.face(faceId)) ?? null
  } catch {
    return null
  }
}

/** A player's portrait: the image, and its shirt mask when it can wear a club's sweater. */
export interface Portrait {
  url: string
  mask: string | null
  /** He looks different at another age: ask with one. */
  staged?: boolean
}

/** The built-in portraits' index for the career to hand out, or null (no pack, no desktop bridge). */
export async function readFacePoolIndex(): Promise<unknown> {
  try {
    return (await bridge()?.facePool?.()) ?? null
  } catch {
    return null
  }
}

/** The picture the other way round (domain/facePool.ts faceMirrored); as it was where nothing can draw. */
async function turned(url: string): Promise<string> {
  try {
    const im = new Image()
    im.src = url
    await im.decode()
    const c = document.createElement('canvas'), x = c.getContext('2d')
    c.width = im.naturalWidth; c.height = im.naturalHeight
    if (!x) return url
    x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(im, 0, 0)
    return c.toDataURL('image/png')
  } catch {
    return url
  }
}

const portraits = new Map<string, Promise<Portrait | null>>()

/** Pixels a side of the built-in portraits' small pictures; anything drawn bigger asks for the large one. */
export const SMALL_FACE_PX = 256

/** The face image with its shirt mask (null mask = show it as it is); null when he has no face. Cached per session. */
export function getPortrait(faceId: string, age?: number, large = false): Promise<Portrait | null> {
  // built-in faces change at the same few ages for everyone, so a birthday between two of them loads nothing new
  const key = `${age === undefined ? faceId : `${faceId}@${isPoolFace(faceId) ? faceStage(FACE_STAGES, age) : age}`}${large && isPoolFace(faceId) ? '+' : ''}`
  let p = portraits.get(key)
  if (!p) {
    p = (async () => {
      const both = bridge()?.portrait
      if (both) {
        const got = await both(faceId, age, large).catch(() => null)
        // (he shares the face with somebody far away: his picture is mirrored before the sweater goes on, so the crest is not)
        return got && faceMirrored(faceId) ? { ...got, url: await turned(got.url), mask: got.mask && (await turned(got.mask)) } : got
      }
      const url = await getFace(faceId)
      if (!url) return null
      const mask = await Promise.resolve(bridge()?.faceMask?.(faceId)).catch(() => null)
      return { url, mask: mask ?? null }
    })()
    portraits.set(key, p)
  }
  return p
}

/** Team logo (mods/<mod>/logos/<logoId>.png) as a data URL, or null. */
export async function getLogo(logoId: string): Promise<string | null> {
  try {
    return (await bridge()?.logo?.(logoId)) ?? null
  } catch {
    return null
  }
}

/** Mirror of the import script's sanitize(): team name -> logoId. */
export function logoIdFor(teamName: string): string {
  return teamName.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60)
}

/** Every installed mod for the Mods screen; null without the desktop bridge. */
export async function getModCatalog(refresh = false): Promise<ModCatalog | null> {
  try {
    return ((await bridge()?.catalog?.(refresh)) as ModCatalog | undefined) ?? null
  } catch {
    return null
  }
}

/** Save enable/disable + load order; returns the rebuilt catalog. */
export async function setModState(next: { disabled: string[]; order: string[] }): Promise<ModCatalog | null> {
  try {
    return ((await bridge()?.setState?.(next)) as ModCatalog | undefined) ?? null
  } catch {
    return null
  }
}

export async function getModPreview(id: string): Promise<string | null> {
  try {
    return (await bridge()?.preview?.(id)) ?? null
  } catch {
    return null
  }
}

/** Throws with the main process's message so the screen can show it. */
export async function prepareModUpload(id: string): Promise<PrepareReport> {
  const b = bridge()
  if (!b?.prepare) throw new Error('Prepare for upload needs the desktop app')
  return (await b.prepare(id)) as PrepareReport
}

export async function openModsFolder(which: 'mods' | 'staging' = 'mods', id?: string): Promise<string | null> {
  try {
    return (await bridge()?.openFolder?.(which, id)) ?? null
  } catch {
    return null
  }
}

/** The mods running right now, as a save records them ([] without the bridge). */
export async function runningMods(): Promise<SaveModRef[]> {
  return (await getModCatalog())?.running ?? []
}

/* ─── the mods the open career runs with (stamped into every save) ─── */

let careerModsRef: SaveModRef[] | null = null

/** Set when a career is created or loaded; saveCareer stamps it into the snapshot. */
export function setCareerMods(mods: SaveModRef[] | null): void {
  careerModsRef = mods ? mods.map((m) => ({ ...m })) : null
}

export function careerMods(): SaveModRef[] | null {
  return careerModsRef
}

/** A new career's mods: the database it was built from (none for the fictional world) plus every running facepack and kits mod. */
export function modsForNewCareer(running: SaveModRef[], databaseId: string): SaveModRef[] {
  return running.filter((m) => (m.kind === 'database' || m.kind === 'era' ? m.id === databaseId : true))
}

/**
 * Before a save loads: compare the mods it was made with to the ones running,
 * ask the GM when they differ, and remember the career's mods for the next
 * save. Resolves false when he cancels.
 */
export async function checkSaveMods(savedRaw: unknown, onAsk?: () => void): Promise<boolean> {
  const saved = readSaveMods(savedRaw)
  const running = await runningMods()
  const diff = diffSaveMods(saved, running)
  if (diff.length) {
    onAsk?.()
    const lines = diff.slice(0, 8).map((d) => `• ${d.code === 'missing'
      ? t('mods.diff.missing', { title: d.mod.title, version: d.mod.version })
      : d.code === 'version'
        ? t('mods.diff.version', { title: d.mod.title, version: d.mod.version, now: d.now })
        : t('mods.diff.added', { title: d.mod.title, version: d.mod.version })}`)
    const go = await askChoice({ title: t('mods.diff.title'), body: [t('mods.diff.body'), ...lines].join('\n'), confirmLabel: t('mods.diff.load'), cancelLabel: t('mods.diff.cancel') })
    if (!go) return false
  }
  const isDb = (k: string): boolean => k === 'database' || k === 'era'
  setCareerMods([...(saved ?? []).filter((m) => isDb(m.kind)), ...running.filter((m) => !isDb(m.kind))])
  return true
}
