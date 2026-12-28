/** Gives a watched game's real players the skin tone their mod lists for their face photo (mods/<mod>/skin-tones.json), so old saves get it too. */
import type { WatchedGame } from '../../worker/protocol'
import { withModLooks } from './looks'

type Bridge = { skinTones?(): Promise<Record<string, number>> }

/** Pure half: a listed tone replaces the neutral default; a player whose own data holds a tone is never in `playerFaceIds`. */
export function applyModSkinTones(game: WatchedGame, tones: Record<string, number>): WatchedGame {
  const out = { ...game.playerSkinTones }
  for (const [id, faceId] of Object.entries(game.playerFaceIds ?? {})) if (Object.hasOwn(tones, faceId)) out[id] = tones[faceId]!
  return { ...game, playerSkinTones: out }
}

/** The tones, and the hair and beards beside them (looks.json). */
export async function withModSkinTones(plain: WatchedGame): Promise<WatchedGame> {
  const game = await withModLooks(plain)
  const mods = (window as unknown as { hockey?: { mods?: Bridge } }).hockey?.mods
  try {
    const tones = await mods?.skinTones?.()
    return tones ? applyModSkinTones(game, tones) : game
  } catch {
    return game
  }
}
