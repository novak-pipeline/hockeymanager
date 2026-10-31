/**
 * The arena art (npm run build:arena): a crowd impostor atlas + CC0 bowl textures, built locally
 * and kept out of git. Read through the preload bridge (window.hockey.arena, src/main/arenaArt.ts);
 * the dev harness installs the same bridge over its dev server.
 *
 * Missing art — or no bridge (a plain browser, tests) — resolves to null and the arena stays
 * fully procedural (today's look). Loaded once per session and shared by every watched game.
 */
import * as THREE from 'three'

export interface CrowdAtlasLayout {
  /** Cell size in feet, and the anchor (the floor under the fan) height inside the cell. */
  cellW: number
  cellH: number
  anchorV: number
  /** The elevation the views were drawn from (deg). */
  elevDeg: number
  cols: number
  rows: number
  poses: string[]
  views: string[]
  variants: Array<{ sex: 'm' | 'f'; top: string; hair: string; jersey: boolean; headwear: boolean; bald: boolean }>
}

export interface ArenaManifest {
  version: number
  crowd: CrowdAtlasLayout & { mask: string; shade: string }
  textures: Partial<Record<'concrete' | 'metal', string>>
}

export interface ArenaArt {
  manifest: ArenaManifest
  /** RGBA: shirt, skin, hair weights, coverage. Data (no colour space). */
  crowdMask: THREE.Texture
  /** RGBA: R shading (display-encoded), G jersey-trim weight, coverage. Data. */
  crowdShade: THREE.Texture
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

/** The arena art if it is installed, else null (never throws). */
export function loadArenaArt(): Promise<ArenaArt | null> {
  cached ??= (async (): Promise<ArenaArt | null> => {
    const b = bridge()
    if (!b) return null
    const mBytes = await b.file('manifest.json')
    if (!mBytes) return null
    const manifest = JSON.parse(new TextDecoder().decode(mBytes)) as ArenaManifest
    if (manifest.version !== 1 || !manifest.crowd || !(manifest.crowd.cols > 0) || !(manifest.crowd.rows > 0)) return null
    const [crowdMask, crowdShade, concrete, metal] = await Promise.all([
      texture(b, manifest.crowd.mask, 'image/png', false),
      texture(b, manifest.crowd.shade, 'image/png', false),
      manifest.textures.concrete ? texture(b, manifest.textures.concrete, 'image/jpeg', true) : Promise.resolve(null),
      manifest.textures.metal ? texture(b, manifest.textures.metal, 'image/jpeg', true) : Promise.resolve(null),
    ])
    if (!crowdMask || !crowdShade) return null
    for (const t of [crowdMask, crowdShade]) {
      t.generateMipmaps = true
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.anisotropy = 4
    }
    for (const t of [concrete, metal]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping
    return { manifest, crowdMask, crowdShade, concrete, metal }
  })().catch((e) => {
    console.warn('[render3d] arena art unavailable, procedural arena', e)
    return null
  })
  // a failed read may be fixed by building the art: let the next game try again
  void cached.then((a) => { if (!a) cached = null })
  return cached
}
