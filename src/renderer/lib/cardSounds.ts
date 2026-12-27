/**
 * Sounds for opening a pack, through the player all sounds away from the ice share (momentSounds.ts),
 * at the volumes set in Settings.
 */
import { momentSound, openMomentSounds } from './momentSounds'

/** Call when the pack comes up, and again from the click that tears it (browsers only allow sound from a gesture). */
export function cardSoundsStart(): void {
  openMomentSounds(['pack_tear', 'card_flip', 'ball_pop', 'lights_out', 'crowd_swell', 'crowd_cheer', 'crowd_roar', 'reveal', 'horn_goal'])
}

export const cardSound = {
  tear: (): void => momentSound('pack_tear', 1),
  deal: (): void => momentSound('card_flip', 0.6),
  flip: (): void => momentSound('card_flip', 1),
  /** one step up the ladder while a big card is charging */
  rung: (n: number): void => momentSound('ball_pop', 0.5 + n * 0.15),
  crack: (): void => { momentSound('lights_out', 0.7); momentSound('crowd_swell', 0.7, true) },
  charge: (): void => momentSound('crowd_swell', 0.8, true),
  gold: (): void => { momentSound('card_flip', 1); momentSound('reveal', 0.8); momentSound('crowd_cheer', 0.8, true) },
  diamond: (): void => { momentSound('horn_goal', 0.55); momentSound('crowd_roar', 0.9, true) },
}
