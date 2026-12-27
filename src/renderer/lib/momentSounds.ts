/**
 * Sounds away from the ice: the phone, the draft lottery, awards, a card pack. They go through the
 * match's own player (sfx.ts), at the volumes set in Settings, and master at zero means nothing is
 * even started. One player for all of them, closed when it has been quiet for a while.
 */
import { MatchSfx } from './sfx'
import { MATCH_AUDIO_EVENT, readMatchAudio } from './matchAudio'
import type { SfxKey } from './sfxPlan'

const IDLE_MS = 20_000

let sfx: MatchSfx | null = null
let idle = 0

function close(): void {
  window.removeEventListener(MATCH_AUDIO_EVENT, onPrefs)
  sfx?.dispose()
  sfx = null
}
function onPrefs(): void { sfx?.setPrefs(readMatchAudio()) }

/** Opens the player, and reads in the sounds that are coming, ahead of the first one. False when the volume is at zero or there is no audio. */
export function openMomentSounds(soon: readonly SfxKey[] = []): boolean {
  if (typeof window === 'undefined') return false
  const p = readMatchAudio()
  if (p.master <= 0) return false
  try {
    if (!sfx) {
      sfx = new MatchSfx()
      window.addEventListener(MATCH_AUDIO_EVENT, onPrefs)
    }
    sfx.setPrefs(p)
    sfx.resume()
    window.clearTimeout(idle)
    idle = window.setTimeout(close, IDLE_MS)
    if (soon.length) void sfx.loadRecorded(soon).catch(() => { /* built-in fallbacks */ })
    return true
  } catch { sfx = null; return false }
}

/** One sound, now, or once its recording is in if that takes no longer than `lateMs`. Never throws: no sound may block a screen. */
export function momentSound(key: SfxKey, gain = 1, crowd = false, lateMs = 500): void {
  if (!openMomentSounds()) return
  const mine = sfx!
  const asked = performance.now()
  void mine.loadRecorded([key]).catch(() => false).then(() => {
    if (mine !== sfx || performance.now() - asked > lateMs) return
    try { mine.play(key, gain, 0, 0, crowd ? 'crowd' : 'fx', 0) } catch { /* no sound */ }
  })
}

/** The phone rings (three times, then lets it be). Returns what stops it. */
export function ringPhone(): () => void {
  const timers = [0, 2600, 5200].map((ms) => window.setTimeout(() => momentSound('phone_ring', 0.8, false, 2000), ms))
  return () => { for (const t of timers) window.clearTimeout(t) }
}
