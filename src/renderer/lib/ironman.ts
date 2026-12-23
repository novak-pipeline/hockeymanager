/**
 * Ironman (work queue 14): a career with one save file. The career carries its file's id inside the snapshot, so a
 * write always lands in the right file whichever button, timer or panel asked for it, and an older copy is never kept
 * to go back to. Pure bookkeeping; the disk side is src/main/saves.ts.
 */
import type { CareerSnapshot } from '@engine/career/views'

/** The file a snapshot belongs in: its own for an Ironman career, else the one asked for. */
export function slotFor(asked: string, snapshot: Pick<CareerSnapshot, 'ironman'>): string {
  return snapshot.ironman ? `ironman-${snapshot.ironman.id}` : asked
}

export const isIronmanSlot = (slot: string): boolean => /^ironman-[a-z0-9]{1,24}$/.test(slot)

/** A new career's id: the clock plus a few random letters, so two machines never pick the same one. */
export function newIronmanId(nowMs: number = Date.now(), rnd: () => number = Math.random): string {
  return `${nowMs.toString(36)}${Math.floor(rnd() * 46656).toString(36).padStart(3, '0')}`
}

/** An Ironman save follows the last change by at most this long (a normal autosave waits 12 seconds). */
export const IRONMAN_SAVE_MS = 4000

let touched = false
/** Anything the GM pressed since the last write may have changed the career. */
export const touch = (): void => { touched = true }
export const settle = (): void => { touched = false }
export const isTouched = (): boolean => touched
