/**
 * Save recovery (docs/STEAM-DECK.md §3): telling a damaged save from any other load failure, and finding the newest autosave
 * that still opens so the game can offer it instead of failing. Pure apart from the `open` callback, so the same
 * code runs against the real files in src/main/saveRecovery.test.ts.
 */
import type { CareerSnapshot } from '@engine/career/views'

/** Set by the main process (src/main/saves.ts DAMAGED_PREFIX) when a file will not unpack; Electron forwards only
 *  the message across IPC, so the prefix is the signal. */
export const DAMAGED_PREFIX = 'SAVE_DAMAGED:'

/** The autosave slot and its rotated copies (autosave-1 … autosave-19). */
export const isAutosaveSlot = (slot: string): boolean => slot === 'autosave' || /^autosave-\d{1,2}$/.test(slot)

/** A load failed because the file itself is bad: cut off, garbled, not JSON, or not a career snapshot. A missing
 *  file or a worker error is not damage. */
export function isDamagedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.includes(DAMAGED_PREFIX) || /is corrupt|invalid snapshot/.test(msg)
}

export interface RecoveryEntry {
  slot: string
  mtimeMs: number
  damaged?: boolean
}

export interface Recovery {
  slot: string
  mtimeMs: number
  snapshot: CareerSnapshot
}

/**
 * The newest autosave, other than the one that failed, that opens and passes the snapshot check. Autosaves listed as
 * damaged are skipped without a read; the rest are tried newest first, and one that throws is passed over.
 */
export async function findRecovery(
  failedSlot: string,
  entries: readonly RecoveryEntry[],
  open: (slot: string) => Promise<CareerSnapshot>,
): Promise<Recovery | null> {
  const candidates = entries
    .filter((e) => e.slot !== failedSlot && !e.damaged && isAutosaveSlot(e.slot))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const c of candidates) {
    try {
      return { slot: c.slot, mtimeMs: c.mtimeMs, snapshot: await open(c.slot) }
    } catch {
      continue
    }
  }
  return null
}
