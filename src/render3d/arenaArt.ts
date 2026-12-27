/**
 * The arena's art: the people (people.ts; ours, in git and in the build) and two CC0 bowl textures that are optional
 * (npm run build:arena; read through the preload bridge, window.hockey.arena, src/main/arenaArt.ts).
 *
 * No browser (tests) or no people file resolves to null and the arena stays fully procedural. Loaded once per session and
 * shared by every watched game.
 */
import { loadPeople, type PeopleArt } from './people'
import * as THREE from 'three'

export interface ArenaArt {
  /** The crowd and the staff, ours and in the build (assets/people.bin). */
  people: PeopleArt
  concrete: THREE.Texture | null
  metal: THREE.Texture | null
}

interface ArenaBridge {
  file(name: string): Promise<Uint8Array | null>
}

function bridge(): ArenaBridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { hockey?: { arena?: ArenaBridge } }).hockey?.arena ?? null
}

async function texture(b: ArenaBridge, name: string, type: string, srgb: boolean): Promise<THREE.Texture | null> {
  if (!/^[a-z_]{1,24}\.(png|jpg)$/.test(name)) return null
  const bytes = await b.file(name)
  if (!bytes) return null
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type }))
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url)
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    tex.userData.shared = true // one copy for the session: an arena's dispose() leaves it alone
    return tex
  } finally {
    URL.revokeObjectURL(url)
  }
}

let cached: Promise<ArenaArt | null> | null = null

/** The arena art, or null where there is none (never throws). */
export function loadArenaArt(): Promise<ArenaArt | null> {
  cached ??= (async (): Promise<ArenaArt | null> => {
    if (typeof window === 'undefined') return null
    const people = await loadPeople()
    if (!people) return null
    const b = bridge()
    const map = async (name: string): Promise<THREE.Texture | null> => {
      try {
        const t = b ? await texture(b, name, 'image/jpeg', true) : null
        if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping
        return t
      } catch { return null }
    }
    const [concrete, metal] = await Promise.all([map('concrete.jpg'), map('metal.jpg')])
    return { people, concrete, metal }
  })()
  return cached
}
