/**
 * Uniforms in kits mods (docs/WORKSHOP.md, "Uniforms"): reading the `uniforms` blocks of a mod's kits.json with the pictures
 * they name, and the folder the uniform editor saves to. The files are untrusted: sizes and kinds are checked before anything
 * is decoded, names cannot leave the folder, and a broken part is reported and left out. Node only, no Electron.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseJsonSafe, validateManifest, type UniformNote } from '../domain/modManifest'
import { PATCH_PIXELS, SHEET_PIXELS, isPicturePath, picturesOf, readUniformSet, type UniformSet } from '../domain/uniform'
import { SIZE_CAPS, imageInfo, readImageInfo, resolveInside, walkMod, type ImageInfo } from './modFiles'

export interface FolderUniforms {
  clubs: Array<{ club: string; set: UniformSet }>
  notes: UniformNote[]
  /** The pictures that passed, by the name kits.json gives them. */
  pictures: Record<string, string>
}

/** Clubs and pictures one mod may dress (a whole league and its farm clubs, three sweaters each). */
const MAX_CLUBS = 256, MAX_PICTURES = 400

/** Why this is no picture we take, or null. `info`: what its header says. */
function pictureFault(info: ImageInfo | null, bytes: number, kind: 'sheet' | 'patchImage'): Pick<UniformNote, 'code' | 'got'> | null {
  if (bytes > SIZE_CAPS.image) return { code: 'tooBig', got: `${(bytes / 1048576).toFixed(1)} MB` }
  const L = kind === 'sheet' ? SHEET_PIXELS : PATCH_PIXELS
  if (info?.format !== 'png') return { code: 'notPng' }
  const size = `${info.width}×${info.height}`
  if (Math.max(info.width, info.height) > L.max || Math.min(info.width, info.height) < L.min) return { code: 'pixels', got: size }
  if (kind === 'sheet' && info.width !== info.height) return { code: 'square', got: size }
  return null
}

/** Every uniform in a mod folder's kits.json, and the paths of the pictures that passed (only their headers are read here). */
export function readUniforms(folder: string): FolderUniforms {
  const out: FolderUniforms = { clubs: [], notes: [], pictures: {} }
  const file = resolveInside(folder, 'kits.json')
  if (!file || !existsSync(file)) return out
  const bad = (code: UniformNote['code'], got?: string): FolderUniforms => { out.notes.push({ club: '', where: 'kits.json', code, ...(got ? { got } : {}) }); return out }
  let teams: Record<string, unknown>
  try {
    if (!lstatSync(file).isFile() || statSync(file).size > SIZE_CAPS.json) return bad('tooBig')
    const parsed = parseJsonSafe(readFileSync(file, 'utf8').replace(/^\ufeff/, ''), { maxBytes: SIZE_CAPS.json, maxDepth: 12 })
    if (!parsed.ok) return bad('json', parsed.error)
    const t = (parsed.value as Record<string, unknown> | null)?.['teams']
    if (!t || typeof t !== 'object' || Array.isArray(t)) return bad('shape')
    teams = t as Record<string, unknown>
  } catch (err) {
    return bad('json', err instanceof Error ? err.message.slice(0, 80) : '')
  }
  let seen = 0
  const passed = new Set<string>()
  for (const [club, raw] of Object.entries(teams)) {
    const block = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)['uniforms'] : undefined
    if (block === undefined || !club.trim() || club.length > 64) continue
    if (out.clubs.length >= MAX_CLUBS) { out.notes.push({ club, where: 'uniforms', code: 'tooMany' }); break }
    const { set, problems } = readUniformSet(block)
    for (const p of problems) out.notes.push({ club, ...p })
    if (!set) continue
    for (const p of picturesOf(set)) {
      const drop = (n: Pick<UniformNote, 'code' | 'got'>): void => { out.notes.push({ club, where: `${p.key}.${p.kind}`, ...n }); delete set[p.key]![p.kind] }
      if (passed.has(`${p.kind}|${p.file}`)) continue
      if (++seen > MAX_PICTURES) { drop({ code: 'tooMany', got: p.file }); continue }
      const full = resolveInside(folder, p.file)
      try {
        if (!full || !existsSync(full) || !lstatSync(full).isFile()) { drop({ code: 'missing', got: p.file }); continue }
        const fault = pictureFault(readImageInfo(full), statSync(full).size, p.kind)
        if (fault) { drop({ got: p.file, ...fault }); continue }
        out.pictures[p.file] = full
        passed.add(`${p.kind}|${p.file}`)
      } catch { drop({ code: 'missing', got: p.file }) }
    }
    out.clubs.push({ club, set })
  }
  return out
}

/** A picture as the renderer takes it. */
export const asDataUrl = (path: string): string => `data:image/png;base64,${readFileSync(path).toString('base64')}`

/* ─── the editor's own folder ─── */

export const MY_UNIFORMS = 'my-uniforms'
/** Marks the folder as the editor's: only a folder with it is ever written to. (A dotfile: left out of an upload.) */
const MARKER = '.uniform-editor'

function put(path: string, data: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.tmp`, data)
  renameSync(`${path}.tmp`, path)
}

/** The editor's folder in `dir`: the first of my-uniforms, my-uniforms-2 … that is its own or free. */
export function myFolder(dir: string): { id: string; path: string } {
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? MY_UNIFORMS : `${MY_UNIFORMS}-${n}`, path = join(dir, id)
    if (!existsSync(path) || (lstatSync(path).isDirectory() && existsSync(join(path, MARKER)))) return { id, path }
  }
  throw new Error('There is no free folder for your uniforms.')
}

/** What the player has made himself, club by club. */
export function readMine(dir: string): FolderUniforms & { id: string } {
  const { id, path } = myFolder(dir)
  return { id, ...readUniforms(path) }
}

/** Keep one club's uniforms (null: take them off again). `pictures`: new ones as PNG data URLs, by the file name `set` uses. */
export function saveMine(dir: string, club: unknown, raw: unknown, pictures: unknown = {}): { id: string } {
  if (typeof club !== 'string' || !club.trim() || club.length > 64) throw new Error('Which club is it for?')
  const { id, path } = myFolder(dir)
  const teams: Record<string, { uniforms: UniformSet }> = {}
  for (const c of readUniforms(path).clubs) teams[c.club] = { uniforms: c.set }
  delete teams[club]
  if (raw !== null) {
    const { set, problems } = readUniformSet(raw)
    if (problems.length) throw new Error(`${problems[0]!.where}: ${problems[0]!.code}`)
    if (set) {
      for (const p of picturesOf(set)) {
        const url = (pictures as Record<string, unknown> | null)?.[p.file]
        if (typeof url !== 'string') { if (!existsSync(join(path, p.file))) throw new Error(`${p.file} is missing.`); continue }
        const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(url)
        if (!m || url.length > SIZE_CAPS.image * 1.4 || !isPicturePath(p.file)) throw new Error(`${p.file} is not a PNG picture.`)
        const buf = Buffer.from(m[1]!, 'base64'), fault = pictureFault(imageInfo(buf), buf.length, p.kind)
        if (fault) throw new Error(`${p.file}: ${fault.code} ${fault.got ?? ''}`.trim())
        // The marker goes in first: a save cut short still leaves a folder the editor may finish.
        put(join(path, MARKER), 'Made by the uniform editor.\n')
        put(join(path, p.file), buf)
      }
      teams[club] = { uniforms: set }
    }
  }
  const manifest = validateManifest({
    manifestVersion: 1, id, title: 'My uniforms', author: 'Uniform editor', version: '1.0.0', gameVersion: '*', kind: 'kits', loadOrder: 'last',
    description: 'Uniforms made in the game.',
  })
  if (!manifest.ok) throw new Error(manifest.errors.join('; '))
  put(join(path, MARKER), 'Made by the uniform editor.\n')
  put(join(path, 'kits.json'), JSON.stringify({ teams }, null, 2))
  put(join(path, 'mod.json'), JSON.stringify(manifest.manifest, null, 2))
  // pictures nobody wears any more
  const worn = new Set(Object.values(teams).flatMap((t) => picturesOf(t.uniforms).map((p) => p.file)))
  for (const f of walkMod(path).files) if (!f.link && f.rel.endsWith('.png') && !worn.has(f.rel)) rmSync(f.full, { force: true })
  return { id }
}

/** A picture the player picked: checked, and handed over as a data URL. Throws a code the editor has words for. */
export function readPicked(path: string, kind: 'sheet' | 'patchImage'): string {
  const fault = pictureFault(readImageInfo(path), statSync(path).size, kind)
  if (fault) throw new Error(`uniform:${fault.code}:${fault.got ?? ''}`)
  return asDataUrl(path)
}
