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

/** Header fields the main process lifts out of each save for listing. */
export interface SaveHeader {
  saveName?: string
  teamName?: string
  teamAbbr?: string
  teamColors?: { primary: number; secondary: number }
  year?: number
  phase?: string
  savedAt?: string
  record?: SaveRecord
  headlines?: string[]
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
}

/** What this module expects preload to expose as window.hockey. */
export interface HockeyBridge {
  version: string
  saves: {
    write(slot: string, json: string): Promise<void>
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

export async function saveCareer(slot: string, snapshot: CareerSnapshot): Promise<void> {
  // The worker knows nothing of mods; the renderer stamps the career's mod list (docs/WORKSHOP.md).
  const mods = careerMods()
  await bridge().write(slot, JSON.stringify(mods ? { ...snapshot, mods } : snapshot))
}

export async function loadCareer(slot: string): Promise<CareerSnapshot> {
  const json = await bridge().read(slot)
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new Error(`save "${slot}" is corrupt: file is not valid JSON`)
  }
  return validateSnapshot(parsed)
}

const PHASES = ['regularSeason', 'playoffs', 'offseason'] as const

export async function listCareerSaves(): Promise<CareerSaveInfo[]> {
  const entries = await bridge().list()
  return entries.map(({ slot, mtimeMs, sizeBytes, header }) => ({
    slot,
    mtimeMs,
    sizeBytes,
    saveName: header.saveName ?? slot,
    savedAt: header.savedAt ?? new Date(mtimeMs).toISOString(),
    teamName: header.teamName ?? 'Unknown club',
    ...(header.teamAbbr ? { teamAbbr: header.teamAbbr } : {}),
    ...(header.teamColors ? { teamColors: header.teamColors } : {}),
    ...(header.record ? { record: header.record } : {}),
    ...(header.headlines ? { headlines: header.headlines } : {}),
    year: header.year ?? 0,
    phase: PHASES.includes(header.phase as (typeof PHASES)[number])
      ? (header.phase as SaveSlotInfo['phase'])
      : 'regularSeason'
  }))
}

export async function deleteCareerSave(slot: string): Promise<void> {
  await bridge().delete(slot)
}
