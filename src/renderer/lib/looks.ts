/** Hair and beards of real men, from the running mods' looks.json (faceId to words), for a watched game and for highlight clips. Old saves get them too: nothing of it is saved with a career. */
import type { ManLook } from '../../domain/manLook'
import type { WatchedGame } from '../../worker/protocol'

type Bridge = { looks?(): Promise<Record<string, ManLook>> }
let known: Record<string, ManLook> = {}
let asked: Promise<Record<string, ManLook>> | null = null

/** What the mods say, read once; `again` for a new game (the player may have changed the file or his mods). */
export function modLooks(again = false): Promise<Record<string, ManLook>> {
  if (again || !asked) {
    asked = (async () => {
      try { known = (await (globalThis as unknown as { hockey?: { mods?: Bridge } }).hockey?.mods?.looks?.()) ?? {} } catch { known = {} }
      return known
    })()
  }
  return asked
}

/** The looks of these men (player id to faceId), as far as they are known now. */
export function looksOf(faces: Record<string, string> | undefined, looks = known): Record<string, ManLook> {
  const out: Record<string, ManLook> = {}
  for (const [id, faceId] of Object.entries(faces ?? {})) if (Object.hasOwn(looks, faceId)) out[id] = looks[faceId]!
  return out
}

export async function withModLooks(game: WatchedGame): Promise<WatchedGame> {
  return { ...game, playerLooks: looksOf(game.playerPhotos, await modLooks(true)) }
}
