/**
 * Sounds for opening a pack: the match's own recordings through the match's own player, at the
 * volumes set in Settings. Nothing is added; with no recordings installed it plays the same built-in
 * fallbacks the match does.
 */
import { MatchSfx } from './sfx'
import { readMatchAudio } from './matchAudio'
import type { SfxKey } from './sfxPlan'

let sfx: MatchSfx | null = null

/** Call from the click that starts the opening (browsers only allow sound from a gesture). */
export function cardSoundsStart(): void {
  const p = readMatchAudio()
  if (p.master <= 0) return
  try {
    if (!sfx) {
      sfx = new MatchSfx()
      void sfx.loadRecorded().catch(() => { /* built-in fallbacks */ })
    }
    sfx.setPrefs(p)
    sfx.resume()
  } catch { sfx = null }
}

export function cardSoundsStop(): void {
  const s = sfx
  sfx = null
  // let the last cheer ring out
  if (s) window.setTimeout(() => s.dispose(), 4000)
}

const play = (key: SfxKey, gain: number, crowd = false): void => {
  try { sfx?.play(key, gain, 0, 0, crowd ? 'crowd' : 'fx', 0) } catch { /* sound never blocks an opening */ }
}

export const cardSound = {
  tear: (): void => play('skate_stop', 0.9),
  deal: (): void => play('stick_receive', 0.5),
  flip: (): void => play('stick_pass', 0.6),
  /** one step up the ladder while a big card is charging */
  rung: (n: number): void => play('stick_receive', 0.45 + n * 0.15),
  crack: (): void => { play('skate_stop', 0.8); play('crowd_swell', 0.6, true) },
  charge: (): void => play('crowd_swell', 0.7, true),
  gold: (): void => play('crowd_roar', 0.7, true),
  diamond: (): void => { play('horn_goal', 0.6); play('crowd_roar', 1, true) },
}
