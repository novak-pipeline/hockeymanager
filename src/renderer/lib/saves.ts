/**
 * Renderer-side save helpers. All disk access happens in the main process;
 * this module talks to it through the window.hockey bridge the preload script
 * exposes (ipcRenderer.invoke under the hood) and layers snapshot validation
 * on top so screens only ever see a structurally sound CareerSnapshot.
 *
 * The bridge surface declared here is the contract the preload must satisfy.
 */
import { validateSnapshot } from '@engine/career/serialize'
import type { CareerSnapshot, SaveSlotInfo } from '@engine/career/views'
import { careerMods } from './mods'
import { settle, slotFor } from './ironman'
import { DAMAGED_PREFIX, findRecovery, isDamagedError } from './saveRecovery'
import { askChoice } from '../components/ChoiceDialog'
import { fmtDate } from '../components/format'
import { managedSeasonLabel } from '../../engine/shared/seasonLabel'
import { t } from '../i18n'

/** How many autosaves the game keeps (Settings → Saves), 1–20; the newest is always "autosave". */
const AUTOSAVE_KEEP_KEY = 'hm.autosaveKeep'
export const AUTOSAVE_KEEP_DEFAULT = 5
export const AUTOSAVE_KEEP_OPTIONS = [1, 3, 5, 10, 20] as const
export function readAutosaveKeep(): number {
  try {
    const n = Number(localStorage.getItem(AUTOSAVE_KEEP_KEY))
    return Number.isInteger(n) && n >= 1 && n <= 20 ? n : AUTOSAVE_KEEP_DEFAULT
  } catch {
    return AUTOSAVE_KEEP_DEFAULT
  }
}
export function writeAutosaveKeep(n: number): void {
  try { localStorage.setItem(AUTOSAVE_KEEP_KEY, String(Math.max(1, Math.min(20, Math.round(n))))) } catch { /* private mode */ }
}

/** Header fields the main process lifts out of each save for listing. */
export interface SaveHeader {
  saveName?: string
  teamName?: string
  teamAbbr?: string
  teamColors?: { primary: number; secondary: number }
  year?: number
  phase?: string
  savedAt?: string
  gameDateISO?: string
  record?: SaveRecord
  headlines?: string[]
  /** Display-only: the game version and rules edition the career was started on, and the version the file was
   *  saved with (docs/YEARLY-UPDATES.md §4, item 4). Absent on saves from before stamps. */
  startedOn?: { gameVersion: string; rulesEdition: string }
  savedWith?: { gameVersion: string; rulesEdition: string }
  ironman?: true
}

/** The user club's record this season, lifted for the title screen. */
export interface SaveRecord {
  gp: number
  w: number
  l: number
  otl: number
  pts: number
}

export interface SaveListEntry {
  slot: string
  mtimeMs: number
  sizeBytes: number
  header: SaveHeader
  damaged?: boolean
}

/** What this module expects preload to expose as window.hockey. */
export interface HockeyBridge {
  version: string
  saves: {
    write(slot: string, json: string, keep?: number): Promise<void>
    read(slot: string): Promise<string>
    list(): Promise<SaveListEntry[]>
    delete(slot: string): Promise<void>
  }
  mods?: {
    list(): Promise<Array<{ id: string; name: string; season?: string; teamCount: number }>>
    read(id: string): Promise<unknown>
    face(faceId: string): Promise<string | null>
  }
}

/** Save-slot list rows for the load screen, enriched with file metadata. */
export type CareerSaveInfo = SaveSlotInfo & {
  mtimeMs: number
  sizeBytes: number
  /** Display-only crest data for the title screen; absent on older saves. */
  teamAbbr?: string
  teamColors?: { primary: number; secondary: number }
  /** Display-only title-screen extras; absent on older saves. */
  record?: SaveRecord
  headlines?: string[]
  /** The in-game date the save was written on (YYYY-MM-DD); absent on older saves. */
  gameDateISO?: string
  /** The build and rules a career was started on / last saved with; absent on saves from before stamps. */
  startedOn?: { gameVersion: string; rulesEdition: string }
  savedWith?: { gameVersion: string; rulesEdition: string }
  /** An Ironman career: this is its only save. */
  ironman?: true
  /** The file is there but will not open (src/main/saves.ts listSaves). */
  damaged?: boolean
}

function bridge(): HockeyBridge['saves'] {
  const hockey = (window as unknown as { hockey?: Partial<HockeyBridge> }).hockey
  if (!hockey?.saves) {
    throw new Error(
      'save bridge unavailable: window.hockey.saves is missing — preload script not loaded (saving requires the desktop app)'
    )
  }
  return hockey.saves as HockeyBridge['saves']
}

/** The text a save file holds: the snapshot plus the career's mod list (the worker knows nothing of mods; docs/WORKSHOP.md). */
export function saveText(snapshot: CareerSnapshot): string {
  const mods = careerMods()
  return JSON.stringify(mods ? { ...snapshot, mods } : snapshot)
}

/** `asked` is the slot the caller wants; an Ironman career goes to its own file whatever that is. */
export async function saveCareer(asked: string, snapshot: CareerSnapshot): Promise<void> {
  const json = saveText(snapshot)
  const slot = slotFor(asked, snapshot)
  // The autosave rotates (keep the last N, Settings → Saves); a named save is one file.
  if (slot === 'autosave') await bridge().write(slot, json, readAutosaveKeep())
  else await bridge().write(slot, json)
  if (snapshot.ironman) settle()
}

export async function loadCareer(slot: string): Promise<CareerSnapshot> {
  const json = await bridge().read(slot)
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new Error(`${DAMAGED_PREFIX} save "${slot}" is corrupt: file is not valid JSON`)
  }
  try {
    return validateSnapshot(parsed)
  } catch (err) {
    throw new Error(`${DAMAGED_PREFIX} save "${slot}": ${err instanceof Error ? err.message : String(err)}`)
  }
}

const PHASES = ['regularSeason', 'playoffs', 'offseason'] as const

export async function listCareerSaves(): Promise<CareerSaveInfo[]> {
  const entries = await bridge().list()
  return entries.map(({ slot, mtimeMs, sizeBytes, header, damaged }) => ({
    slot,
    ...(damaged ? { damaged: true } : {}),
    mtimeMs,
    sizeBytes,
    saveName: header.saveName ?? slot,
    savedAt: header.savedAt ?? new Date(mtimeMs).toISOString(),
    teamName: header.teamName ?? 'Unknown club',
    ...(header.teamAbbr ? { teamAbbr: header.teamAbbr } : {}),
    ...(header.teamColors ? { teamColors: header.teamColors } : {}),
    ...(header.record ? { record: header.record } : {}),
    ...(header.gameDateISO ? { gameDateISO: header.gameDateISO } : {}),
    ...(header.headlines ? { headlines: header.headlines } : {}),
    ...(header.ironman ? { ironman: true as const } : {}),
    ...(header.startedOn ? { startedOn: header.startedOn } : {}),
    ...(header.savedWith ? { savedWith: header.savedWith } : {}),
    year: header.year ?? 0,
    phase: PHASES.includes(header.phase as (typeof PHASES)[number])
      ? (header.phase as SaveSlotInfo['phase'])
      : 'regularSeason'
  }))
}

export async function deleteCareerSave(slot: string): Promise<void> {
  await bridge().delete(slot)
}

/** "12 Oct 2026 · 14:05" for a file time. */
function whenLabel(mtimeMs: number): string {
  const d = new Date(mtimeMs)
  const iso = new Date(mtimeMs - d.getTimezoneOffset() * 60000).toISOString()
  return `${fmtDate(iso)} · ${iso.slice(11, 16)}`
}

/**
 * Load a save; if the file is damaged, find the newest autosave that opens and ask the GM whether to load it
 * (docs/STEAM-DECK.md §3). Resolves the snapshot to open and the slot it came from, or null when he declines. A failure that
 * is not damage (a missing file) throws as before; damage with no good autosave throws a plain sentence.
 */
export async function loadCareerOrRecover(
  slot: string,
  label: string,
  onAsk?: () => void,
): Promise<{ snapshot: CareerSnapshot; slot: string; recoveredWhen?: string } | null> {
  try {
    return { snapshot: await loadCareer(slot), slot }
  } catch (err) {
    if (!isDamagedError(err)) throw err
    const rec = await findRecovery(slot, await bridge().list(), loadCareer)
    onAsk?.()
    if (!rec) throw new Error(t('saves.damagedNone', { name: label }))
    const teams = new Map(rec.snapshot.leagueData.teams as unknown as Array<[string, { name?: string }]>)
    const when = whenLabel(rec.mtimeMs)
    const go = await askChoice({
      title: t('saves.damagedTitle'),
      body: t('saves.damagedBody', {
        name: label,
        team: teams.get(rec.snapshot.userTeamId)?.name ?? '—',
        season: managedSeasonLabel(rec.snapshot.year, rec.snapshot.phase),
        when,
      }),
      confirmLabel: t('saves.damagedLoad'),
      cancelLabel: t('common.cancel'),
    })
    return go ? { snapshot: rec.snapshot, slot: rec.slot, recoveredWhen: when } : null
  }
}
