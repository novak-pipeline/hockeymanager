/**
 * Finds the built-in face pack: generated portraits of fictional men at several ages, with shirt masks (docs/FACES-AND-CRESTS.md). Read by mods.ts after every running mod, so a facepack always wins.
 *
 * The pack is `faces.json` beside a `faces/` folder, and a `heads/` folder for the 3D view (optional): `<id>.shape.gz` (how the head bends, the same at every age), `<id>.a<age>.webp` (his colouring) and `<id>.json` (skin, eyes and hair by age). It never enters git; the first of these that has it is used:
 *   1. $HOCKEY_FACES_ART
 *   2. <userData>/faces-pack
 *   3. packaged: resources/art/faces; unpackaged: $FACE_LAB/export (default K:/facegen-lab/export), then <repo>/assets/faces
 * Without it the game shows what it always did: initials in lists, drawn players on cards.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { app } from 'electron'
import { faceBase, isPoolFace } from '../domain/facePool'
import { parseJsonSafe } from '../domain/modManifest'

const INDEX_CAP = 4 * 1024 * 1024

export function facesArtDirs(): string[] {
  const dirs: string[] = []
  if (process.env.HOCKEY_FACES_ART) dirs.push(process.env.HOCKEY_FACES_ART)
  try { dirs.push(join(app.getPath('userData'), 'faces-pack')) } catch { /* tests */ }
  if (app.isPackaged) dirs.push(join(process.resourcesPath, 'art', 'faces')) // shipped: electron-builder.yml, extraResources
  else dirs.push(join((process.env.FACE_LAB || 'K:/facegen-lab').replace(/\\/g, '/'), 'export'), join(process.cwd(), 'assets', 'faces'))
  return dirs
}

function packDir(): string | null {
  return facesArtDirs().find((d) => existsSync(join(d, 'faces.json'))) ?? null
}

/** The faces/ folder of the pack in use ([] without one). */
export function builtInFaceDirs(): string[] {
  const dir = packDir()
  return dir ? [join(dir, 'faces')] : []
}

/** faces.json, parsed; null without a pack or with a broken one. */
export function readFaceIndex(): unknown {
  const dir = packDir()
  if (!dir) return null
  try {
    const file = join(dir, 'faces.json')
    if (statSync(file).size > INDEX_CAP) return null
    const parsed = parseJsonSafe(readFileSync(file, 'utf8'), { maxBytes: INDEX_CAP, maxDepth: 6 })
    return parsed.ok ? parsed.value : null
  } catch {
    return null
  }
}

/** Bigger than any real one: a shape unpacks to 75 KB. */
const HEAD_CAP = 1024 * 1024
export interface HeadFile { shape: Uint8Array; picture: Uint8Array; info: unknown }

/** One man's 3D head at one of his ages, or null: then he wears the general head in his own skin tone. */
export async function readHead(id: string, stage: number): Promise<HeadFile | null> {
  const dir = packDir()
  if (!dir || !isPoolFace(id) || faceBase(id) !== id || !Number.isInteger(stage)) return null
  try {
    const at = (name: string): string => join(dir, 'heads', name)
    if ([`${id}.json`, `${id}.shape.gz`, `${id}.a${stage}.webp`].some((n) => statSync(at(n)).size > HEAD_CAP)) return null
    const [text, zipped, picture] = await Promise.all([readFile(at(`${id}.json`), 'utf8'), readFile(at(`${id}.shape.gz`)), readFile(at(`${id}.a${stage}.webp`))])
    const parsed = parseJsonSafe(text, { maxBytes: HEAD_CAP, maxDepth: 6 }), info = parsed.ok ? (parsed.value as { ages?: Record<string, unknown> } | null)?.ages?.[String(stage)] : undefined
    if (!info) return null
    return { shape: await promisify(gunzip)(zipped, { maxOutputLength: HEAD_CAP }), picture, info }
  } catch {
    return null
  }
}
