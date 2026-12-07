/**
 * phoneTexts.ts — the text thread open on the GM's phone, if any.
 *
 * A one-slot store shared by whoever opens a thread (the player actions menu:
 * "Ask about him", "Shop him around") and the overlay that draws it. Kept
 * outside React so a menu that is already closing can still hand the thread
 * over. Renderer-only; the words and the facts come from the engine.
 */
import type { TradeTextThreadView } from '@engine/career/views'

/** A thread on screen. `fresh` = the last message has only just been sent, so
 *  the overlay shows him typing before it lands. */
export interface OpenTexts {
  thread: TradeTextThreadView
  fresh: boolean
  nonce: number
}

let current: OpenTexts | null = null
const listeners = new Set<() => void>()

export function openPhoneTexts(thread: TradeTextThreadView, fresh = true): void {
  current = { thread, fresh, nonce: Date.now() }
  for (const l of listeners) l()
}

export function closePhoneTexts(): void {
  if (!current) return
  current = null
  for (const l of listeners) l()
}

export function currentPhoneTexts(): OpenTexts | null {
  return current
}

export function subscribePhoneTexts(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
