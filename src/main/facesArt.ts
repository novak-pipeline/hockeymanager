/**
 * Finds the built-in face pack: generated portraits of fictional men at several ages, with shirt masks (docs/FACES-AND-CRESTS.md). Read by mods.ts after every running mod, so a facepack always wins.
 *
 * The pack is `faces.json` beside a `faces/` folder (256 px), a `large/` folder with the same men at 640 px for the cards (optional), and a `heads/` folder for the 3D view (optional): `<id>.shape.gz` (how the head bends at 28), `<id>.a<age>.shape.gz` (optional: what is different at that age, a beard or a fuller jaw), `<id>.a<age>.webp` (his colouring) and `<id>.json` (skin, eyes and hair by age). It never enters git; the first of these that has it is used:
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
import { openPack } from './skaterPack'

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

/** The same man's bigger picture and its mask, beside the faces/ folder of the built-in pack; null for a mod's folder. */
export function largeFace(facesDir: string, name: string): { dir: string; picture: string; mask: string } | null {
  const dir = packDir()
  if (!dir || facesDir !== join(dir, 'faces')) return null
  const large = join(dir, 'large')
  return existsSync(join(large, name)) ? { dir: large, picture: name, mask: name.replace(/\.webp$/i, '.mask.webp') } : null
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

/** Put in by the build (electron.vite.config.ts, scripts/release/sealHeads.ts); a build made without heads has none. */
declare const __HEADS_KEY__: string

/** His files by their short names: sealed in one as they ship, or loose as scripts/faces/pack.py leaves them on the PC that made them. */
async function headFiles(dir: string, id: string, stage: number, key: string): Promise<Record<string, Uint8Array>> {
  const small = (path: string): string => { if (statSync(path).size > HEAD_CAP) throw new Error('too big for a head'); return path }
  const sealed = join(dir, `${id}.head`)
  if (key && existsSync(sealed)) return openPack(await readFile(small(sealed)), Buffer.from(key, 'base64'))
  const names = ['json', 'shape.gz', `a${stage}.webp`, ...(existsSync(join(dir, `${id}.a${stage}.shape.gz`)) ? [`a${stage}.shape.gz`] : [])]
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await readFile(small(join(dir, `${id}.${n}`)))] as const)))
}

/** His shape at an age: the numbers of the one at 28, each with its difference added (16 bits that run over, as pack.py took them). */
export function shapeAt(base: Uint8Array, change: Uint8Array | null): Uint8Array {
  if (!change || change.byteLength !== base.byteLength) return base
  const out = new Uint8Array(base.byteLength), a = new DataView(base.buffer, base.byteOffset, base.byteLength), b = new DataView(change.buffer, change.byteOffset, change.byteLength), o = new DataView(out.buffer)
  for (let i = 0; i + 1 < out.byteLength; i += 2) o.setUint16(i, (a.getUint16(i, true) + b.getUint16(i, true)) & 0xffff, true)
  return out
}

/** One man's 3D head at one of his ages, or null: then he wears the general head in his own skin tone. */
export async function readHead(id: string, stage: number, key: string = typeof __HEADS_KEY__ === 'string' ? __HEADS_KEY__ : ''): Promise<HeadFile | null> {
  const dir = packDir()
  if (!dir || !isPoolFace(id) || faceBase(id) !== id || !Number.isInteger(stage)) return null
  try {
    const { json, 'shape.gz': zipped, [`a${stage}.webp`]: picture, [`a${stage}.shape.gz`]: change } = await headFiles(join(dir, 'heads'), id, stage, key)
    if (!json || !zipped || !picture) return null
    const parsed = parseJsonSafe(Buffer.from(json).toString('utf8'), { maxBytes: HEAD_CAP, maxDepth: 6 }), info = parsed.ok ? (parsed.value as { ages?: Record<string, unknown> } | null)?.ages?.[String(stage)] : undefined
    if (!info) return null
    const open = (z: Uint8Array): Promise<Uint8Array> => promisify(gunzip)(z, { maxOutputLength: HEAD_CAP })
    return { shape: shapeAt(await open(zipped), change ? await open(change) : null), picture, info }
  } catch {
    return null
  }
}
