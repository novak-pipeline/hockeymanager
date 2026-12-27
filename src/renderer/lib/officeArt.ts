/**
 * The Office's baked art, read through the main-process bridge (src/main/officeArt.ts).
 *
 * The art is not shipped in git or the installer (npm run build:office makes it locally; an art pack
 * can install it). When it is missing — or there is no bridge at all (the dev server in a plain
 * browser) — the office is simply unavailable and the game stays on the normal UI.
 *
 * Files arrive as bytes and are turned into blob: URLs once per session (the renderer's CSP allows
 * blob: for fetch and images), so re-entering the office does not re-read 30 MB from disk.
 */
import type { OfficeLightFiles, OfficeManifest } from '@render3d/office/officeViewer'
import { readFirstLook, type FirstLook } from './firstLook'
import type { OfficeLight } from '@render3d/office/officeMood'

interface OfficeBridge {
  status(): Promise<{ available: boolean; bytes?: number }>
  file(name: string): Promise<Uint8Array | null>
}

function bridge(): OfficeBridge | null {
  return (window as unknown as { hockey?: { office?: OfficeBridge } }).hockey?.office ?? null
}

export interface OfficeArt {
  manifest: OfficeManifest
  glbUrl: string
  /** art baked before the light states: one panorama, one set of probes */
  envUrl?: string
  probeUrls: Record<string, string>
  /** round 5 art: the files of one light state, read once */
  lightFiles?: (light: OfficeLight) => Promise<OfficeLightFiles>
  /** the item library (scripts/blender/office/build_items.py); absent on older art builds */
  itemsUrl?: string
  /** small copies of the pictures, for a door opened before the room is ready; empty on older art builds */
  firstLook?: FirstLook
}

export type OfficeArtStatus = 'ready' | 'missing' | 'noBridge'

/** Is the art installed? Cheap: one IPC round trip, no file read. */
export async function officeArtStatus(): Promise<OfficeArtStatus> {
  const b = bridge()
  if (!b) return 'noBridge'
  try { return (await b.status()).available ? 'ready' : 'missing' } catch { return 'missing' }
}

/** Why the Office button is disabled, or null when the office can open. */
export function officeUnavailableNote(s: OfficeArtStatus | null): string | null {
  if (s === 'ready' || s === null) return null
  if (s === 'noBridge') return 'The office needs the desktop app.'
  return 'The office art is not installed. Build it with `npm run build:office` (or install the art pack).'
}

let cached: Promise<OfficeArt | null> | null = null

const toUrl = (bytes: Uint8Array, type: string): string =>
  URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type }))

/** Load (once per session) everything the viewer needs. Null when anything essential is missing. */
export function loadOfficeArt(): Promise<OfficeArt | null> {
  cached ??= (async () => {
    const b = bridge()
    if (!b) return null
    const [mBytes, glb, items, first] = await Promise.all([b.file('manifest.json'), b.file('office.glb'), b.file('office_items.glb'), b.file('office_first.bin')])
    if (!mBytes || !glb) return null
    const manifest = JSON.parse(new TextDecoder().decode(mBytes)) as OfficeManifest
    const ids = Object.keys(manifest.probes ?? {}).filter((id) => /^[a-z0-9_]{1,40}$/.test(id))
    const probes = async (pre: string): Promise<Record<string, string>> => {
      const out: Record<string, string> = {}
      await Promise.all(ids.map(async (id) => {
        const bytes = await b.file(`probes/${pre}${id}.hdr`)
        if (bytes) out[id] = toUrl(bytes, 'application/octet-stream')
      }))
      return out
    }
    const base = {
      manifest,
      glbUrl: toUrl(glb, 'model/gltf-binary'),
      firstLook: readFirstLook(first, { room: glb.byteLength, items: items?.byteLength ?? 0 }),
      ...(items ? { itemsUrl: toUrl(items, 'model/gltf-binary') } : {}),
    }
    if (!manifest.states) {
      const env = await b.file('office_env.hdr')
      return env ? { ...base, envUrl: toUrl(env, 'application/octet-stream'), probeUrls: await probes('') } : null
    }
    // the room is lit two ways and only one of them is on the screen: the other is read the day it is needed
    const lights = new Map<OfficeLight, Promise<OfficeLightFiles>>()
    const read = async (light: OfficeLight): Promise<OfficeLightFiles> => {
      const lm: Record<string, string> = {}
      const [env, probeUrls] = await Promise.all([
        b.file(`env_${light}.hdr`), probes(`${light}_`),
        ...Object.keys(manifest.groups ?? {}).map(async (g) => {
          const bytes = await b.file(`lm_${light}_${g}.webp`)
          if (!bytes) throw new Error(`the office's ${light} light is incomplete`)
          lm[g] = toUrl(bytes, 'image/webp')
        }),
      ])
      if (!env) throw new Error(`the office's ${light} light is incomplete`)
      return { lm, envUrl: toUrl(env as Uint8Array, 'application/octet-stream'), probeUrls: probeUrls as Record<string, string> }
    }
    const lightFiles = (light: OfficeLight): Promise<OfficeLightFiles> => {
      let p = lights.get(light)
      if (!p) { p = read(light); lights.set(light, p); p.catch(() => lights.delete(light)) }
      return p
    }
    return { ...base, probeUrls: {}, lightFiles }
  })().catch(() => null)
  // a failed read may be fixed by building the art: let the next open try again
  void cached.then((a) => { if (!a) cached = null })
  return cached
}
