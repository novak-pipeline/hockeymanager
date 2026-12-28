/** How a real man in a mod looks, in plain words (mods/<mod>/looks.json, by faceId): hair colour, hair kind, beard. Never his face: the 3D man keeps the general head. */

export const HAIR_COLOURS = ['black', 'dark brown', 'brown', 'light brown', 'blond', 'red', 'grey'] as const
/** The six kinds the 3D hair comes in (render3d/manHair.ts). */
export const HAIR_CUTS = ['shaved', 'buzz', 'short', 'curly', 'medium', 'long'] as const
export const BEARDS = ['none', 'stubble', 'moustache', 'goatee', 'short', 'full'] as const
export type HairColour = (typeof HAIR_COLOURS)[number]
export type HairCut = (typeof HAIR_CUTS)[number]
export type Beard = (typeof BEARDS)[number]
/** A trait that is left out is not known: the man gets one from his id, as before. */
export interface ManLook { hair?: HairColour; cut?: HairCut; beard?: Beard }

const one = <T extends string>(all: readonly T[], v: unknown): T | undefined => (typeof v === 'string' ? all.find((w) => w === v.trim().toLowerCase()) : undefined)

/** What of an entry can be used; null when nothing can. 'unknown' and words the game does not have count as left out. */
export function readLook(v: unknown): ManLook | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>, hair = one(HAIR_COLOURS, o.hair), cut = one(HAIR_CUTS, o.cut), beard = one(BEARDS, o.beard)
  return hair || cut || beard ? { ...(hair ? { hair } : {}), ...(cut ? { cut } : {}), ...(beard ? { beard } : {}) } : null
}
