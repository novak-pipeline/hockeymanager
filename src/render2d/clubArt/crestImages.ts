/**
 * The shipped crest art for the default league's clubs (src/render2d/clubArt/crests/, see its README): one emblem
 * with the club name per club, generated with Qwen-Image from our own prompts, cut out to transparency, at 256 px
 * (full) and 64 px (small badges). A club gets its image only when its identity's crest is the one the art was made
 * for (same shape and motif as src/data/clubs.ts today), so an old save whose club carries an earlier identity, and
 * every mod club, keeps the procedural crest (crest.ts) that matches its own name.
 */
import type { CrestSpec } from '@domain/clubIdentity'
import { FRANCHISES } from '@data/clubs'

// eager: the URLs are tiny strings; the images themselves load on demand
const FULL = import.meta.glob('./crests/*-256.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const SMALL = import.meta.glob('./crests/*-64.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const keyOf = (spec: Pick<CrestSpec, 'shape' | 'motif'>): string => `${spec.shape}|${spec.motif}`
const BY_CREST = new Map<string, string>()
for (const f of FRANCHISES) if (f.identity) BY_CREST.set(keyOf(f.identity.crest), f.abbreviation.toLowerCase())

/** The art file stem (club abbreviation, lower case) a crest spec was made for, or undefined. */
export function crestArtKey(spec: CrestSpec | undefined): string | undefined {
  return spec ? BY_CREST.get(keyOf(spec)) : undefined
}

/** URL of the shipped crest image for this spec at a level of detail, or undefined (procedural crest). */
export function crestImageUrl(spec: CrestSpec | undefined, lod: 'small' | 'full'): string | undefined {
  const key = crestArtKey(spec)
  if (!key) return undefined
  return lod === 'small' ? SMALL[`./crests/${key}-64.webp`] ?? FULL[`./crests/${key}-256.webp`] : FULL[`./crests/${key}-256.webp`]
}

/** Every shipped crest image URL (both sizes). */
export function allCrestImageUrls(): string[] {
  return [...Object.values(FULL), ...Object.values(SMALL)]
}

/* ── decoded images for canvas painters (3D sweaters, the 2D rink, the kit sheet) ── */

type Decoded = HTMLImageElement & { width: number; height: number }
const images = new Map<string, Decoded | null>()

/** The decoded image for a URL when it has loaded; starts the load and returns null otherwise. */
export function crestImage(url: string): Decoded | null {
  const have = images.get(url)
  if (have !== undefined) return have
  if (typeof Image === 'undefined') return null
  images.set(url, null)
  const img = new Image() as Decoded
  img.decoding = 'async'
  img.onload = () => images.set(url, img)
  img.src = url
  return null
}

/** Resolves once this crest image can be painted (or has failed: the painter then uses the drawn crest). */
export async function crestImageReady(url: string): Promise<void> {
  if (images.get(url) || typeof Image === 'undefined') return
  const img = new Image() as Decoded
  img.src = url
  try {
    await img.decode()
    images.set(url, img)
  } catch { /* the drawn crest stands in */ }
}

/** Load every shipped crest image (call once at start-up, before the first match paints its sweaters). */
export async function preloadCrestImages(): Promise<void> {
  if (typeof Image === 'undefined') return
  await Promise.all(allCrestImageUrls().map(async (url) => {
    if (images.get(url)) return
    const img = new Image() as Decoded
    img.src = url
    try {
      await img.decode()
      images.set(url, img)
    } catch {
      images.set(url, null)
    }
  }))
}
