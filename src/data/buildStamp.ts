/**
 * The build a save was started on and last saved with (docs/YEARLY-UPDATES.md §4, item 4): the game version
 * (package.json) and the rules edition (leagueRules.ts). Patch notes, bug reports and the "new rules are for new
 * careers" message all need to know which build and which rules a career began under.
 */
import { version } from '../../package.json'
import { LEAGUE_RULES } from './leagueRules'

/** The game's own version (package.json), the one mods' `gameVersion` ranges are checked against. */
export const GAME_VERSION: string = version

export interface BuildStamp {
  /** Game version, e.g. "1.1.0". */
  gameVersion: string
  /** Rules edition, e.g. "2026-27". */
  rulesEdition: string
}

/** This build's stamp. */
export function currentBuildStamp(): BuildStamp {
  return { gameVersion: GAME_VERSION, rulesEdition: LEAGUE_RULES.edition }
}

/** A stamp read back from a save, or null when it is missing or malformed (a save from before stamps). */
export function readBuildStamp(raw: unknown): BuildStamp | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r['gameVersion'] !== 'string' || typeof r['rulesEdition'] !== 'string') return null
  return { gameVersion: r['gameVersion'], rulesEdition: r['rulesEdition'] }
}
