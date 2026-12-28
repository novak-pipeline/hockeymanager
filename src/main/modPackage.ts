/**
 * "Prepare for upload" (docs/WORKSHOP.md §Creators): validate a mod folder, strip what a mod may not carry (executables, scripts, links, backups, oversize or fake files), check every JSON, image and text file, write a clean mod.json and a preview, and lay the result out the way the Workshop upload takes it (content/ + preview.png) with a checklist.
 *
 * Node only (fs + zlib), no Electron: the Mods screen calls it through
 * src/main/mods.ts and creators run it as scripts/modding/prepare-upload.mjs. The
 * source folder is only read (except `writeManifestInPlace`). The actual
 * Workshop upload is an owner step until the Steamworks SDK is approved.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { deflateSync } from 'node:zlib'
import {
  MANIFEST_FILE, MANIFEST_LIMITS, formatBytes, parseJsonSafe, validateManifest,
  type ModKind, type ModManifest,
} from '../domain/modManifest'
import { legacyManifest, readDatabaseMeta, type ModContents } from './modCatalog'
import { SIZE_CAPS, checkContent, fileClass, isExecutableName, isJunkName, readImageInfo, resolveInside, sizeCap, walkMod } from './modFiles'
import { EDITOR_FILE } from './editedLeagues'

export type CheckLevel = 'pass' | 'warn' | 'fail' | 'info'

/** One line of the checklist. `code` + `vars` are for the game's own words (i18n); `text` is the English line. */
export interface PrepareCheck {
  level: CheckLevel
  code: string
  vars?: Record<string, string | number>
  text: string
}

export type StripReason = 'executable' | 'notAllowed' | 'junk' | 'link' | 'tooBig' | 'badContent' | 'badJson' | 'unsafePath' | 'overLimit'

export interface StrippedFile { path: string; reason: StripReason; detail?: string }

export interface PrepareReport {
  ok: boolean
  manifest?: ModManifest
  /** The upload folder: content/ (the mod as players get it), preview.png, checklist.txt. */
  outDir: string
  contentDir: string
  previewPath?: string
  kept: number
  keptBytes: number
  stripped: StrippedFile[]
  checks: PrepareCheck[]
}

export interface PrepareOptions {
  gameVersion: string
  /** Throws with a readable message when database.json does not load (the game's own schema check). */
  validateDatabase?: (db: unknown) => void
  /** Filled into a mod.json made from scratch (CLI flags). */
  manifestDefaults?: Partial<Pick<ModManifest, 'title' | 'author' | 'version' | 'kind' | 'description'>>
  /** Also write the new mod.json into the source folder when it had none ("existing mods get manifests"). */
  writeManifestInPlace?: boolean
}

const MARKER = '.dhm-upload'

export function prepareMod(srcDir: string, outDir: string, opts: PrepareOptions): PrepareReport {
  const src = resolve(srcDir)
  const out = resolve(outDir)
  const contentDir = join(out, 'content')
  const checks: PrepareCheck[] = []
  const stripped: StrippedFile[] = []
  const add = (level: CheckLevel, code: string, text: string, vars?: Record<string, string | number>): void => {
    checks.push({ level, code, text, ...(vars ? { vars } : {}) })
  }
  const report = (manifest?: ModManifest, kept = 0, keptBytes = 0, previewPath?: string): PrepareReport => ({
    ok: !checks.some((c) => c.level === 'fail'), outDir: out, contentDir, kept, keptBytes, stripped, checks,
    ...(manifest ? { manifest } : {}), ...(previewPath ? { previewPath } : {}),
  })

  if (!existsSync(src) || !statSync(src).isDirectory()) {
    add('fail', 'noFolder', `No mod folder at ${src}.`)
    return report()
  }
  if (out === src || out.startsWith(src + sep) || src.startsWith(out + sep)) {
    add('fail', 'outInside', 'The upload folder must sit outside the mod folder.')
    return report()
  }
  // Only ever clear a folder this tool made.
  if (existsSync(out)) {
    const empty = readdirSync(out).length === 0
    if (!empty && !existsSync(join(out, MARKER))) {
      add('fail', 'outNotOurs', `${out} already holds other files. Pick an empty folder.`)
      return report()
    }
    rmSync(out, { recursive: true, force: true })
  }

  /* 1. walk and sort every file */
  const walk = walkMod(src)
  if (walk.truncated) add('fail', 'tooManyFiles', `More than ${SIZE_CAPS.files} files or folders nested deeper than 8 levels.`, { max: SIZE_CAPS.files })
  const keep: Array<{ rel: string; full: string; size: number }> = []
  const faceSizes: Array<[number, number]> = []
  let total = 0
  for (const f of walk.files) {
    if (f.rel.toLowerCase() === MANIFEST_FILE) continue // rewritten below
    if (f.link) { stripped.push({ path: f.rel, reason: 'link' }); continue }
    if (!resolveInside(src, f.rel)) { stripped.push({ path: f.rel, reason: 'unsafePath' }); continue }
    if (isExecutableName(f.rel)) { stripped.push({ path: f.rel, reason: 'executable' }); continue }
    if (f.rel.split('/').some(isJunkName)) { stripped.push({ path: f.rel, reason: 'junk' }); continue }
    const cls = fileClass(f.rel)
    // The roster editor's own marker: it says "this folder is the player's to edit", which is nobody else's business.
    if (f.rel === EDITOR_FILE) { stripped.push({ path: f.rel, reason: 'notAllowed' }); continue }
    if (!cls) { stripped.push({ path: f.rel, reason: 'notAllowed' }); continue }
    const cap = sizeCap(f.rel, cls)
    if (f.size > cap) { stripped.push({ path: f.rel, reason: 'tooBig', detail: `${formatBytes(f.size)} over ${formatBytes(cap)}` }); continue }
    const c = checkContent(f.full, cls)
    if (!c.ok) { stripped.push({ path: f.rel, reason: 'badContent', ...(c.reason ? { detail: c.reason } : {}) }); continue }
    if (cls === 'json') {
      const parsed = parseJsonSafe(readFileSync(f.full, 'utf8'), { maxBytes: cap, maxDepth: f.rel.toLowerCase() === 'database.json' ? 32 : 16 })
      if (!parsed.ok) { stripped.push({ path: f.rel, reason: 'badJson', detail: parsed.error }); continue }
    }
    if (total + f.size > SIZE_CAPS.total) { stripped.push({ path: f.rel, reason: 'overLimit', detail: `the whole mod is capped at ${formatBytes(SIZE_CAPS.total)}` }); continue }
    if (c.image && f.rel.toLowerCase().startsWith('faces/')) faceSizes.push([c.image.width, c.image.height])
    total += f.size
    keep.push(f)
  }

  const contents: ModContents = {
    database: keep.some((f) => f.rel.toLowerCase() === 'database.json'),
    faces: keep.filter((f) => !f.rel.toLowerCase().endsWith('.mask.png') && /^faces\/.+\.(png|jpe?g)$/i.test(f.rel)).length,
    logos: keep.filter((f) => /^logos\/.+\.(png|jpe?g)$/i.test(f.rel)).length,
    skinTones: keep.some((f) => f.rel.toLowerCase() === 'skin-tones.json'),
    looks: keep.some((f) => f.rel.toLowerCase() === 'looks.json'),
    kits: keep.some((f) => f.rel.toLowerCase() === 'kits.json'),
    audio: keep.filter((f) => /\.ogg$/i.test(f.rel)).length,
    bytes: total,
  }

  /* 2. the manifest */
  let manifest: ModManifest | undefined
  let madeManifest = false
  const manifestPath = join(src, MANIFEST_FILE)
  if (existsSync(manifestPath)) {
    const size = statSync(manifestPath).size
    const parsed = size > MANIFEST_LIMITS.manifestBytes
      ? { ok: false as const, error: `over ${MANIFEST_LIMITS.manifestBytes / 1024} KB` }
      : parseJsonSafe(readFileSync(manifestPath, 'utf8'), { maxBytes: MANIFEST_LIMITS.manifestBytes, maxDepth: 8 })
    if (!parsed.ok) add('fail', 'manifestBad', `mod.json: ${parsed.error}`, { error: parsed.error })
    else {
      const res = validateManifest(parsed.value)
      if (res.ok) manifest = res.manifest
      else add('fail', 'manifestInvalid', `mod.json has problems: ${res.errors.join('; ')}`, { errors: res.errors.join('; ') })
    }
  } else {
    const dbMeta = contents.database ? readDatabaseMeta(join(src, 'database.json')) : null
    const base = legacyManifest(basename(src), contents, dbMeta)
    if (base) {
      const d = opts.manifestDefaults ?? {}
      const draft: ModManifest = {
        ...base,
        gameVersion: `>=${opts.gameVersion}`,
        ...(d.title ? { title: d.title } : {}),
        ...(d.author ? { author: d.author } : {}),
        ...(d.version ? { version: d.version } : {}),
        ...(d.kind ? { kind: d.kind } : {}),
        ...(d.description ? { description: d.description } : {}),
      }
      const res = validateManifest(draft)
      if (res.ok) { manifest = res.manifest; madeManifest = true }
      else add('fail', 'manifestInvalid', `Could not write mod.json: ${res.errors.join('; ')}`, { errors: res.errors.join('; ') })
    } else {
      add('fail', 'nothingToShip', 'Nothing a mod can carry: add database.json, a faces/ or logos/ folder, or kits.json.')
    }
  }
  if (manifest) {
    if (madeManifest) add('warn', 'manifestWritten', `Wrote mod.json from the folder: "${manifest.title}" by ${manifest.author}. Check the title, author and version before uploading.`, { title: manifest.title, author: manifest.author })
    else add('pass', 'manifestOk', `mod.json reads cleanly: ${manifest.title} ${manifest.version}.`, { title: manifest.title, version: manifest.version })
    if (!manifest.description) add('warn', 'noDescription', 'No description. The Workshop page will be empty under the title.')
    if (manifest.author === 'Unknown') add('warn', 'noAuthor', 'Author is "Unknown". Put your name or handle in mod.json.')
    const needsDb: ModKind[] = ['database', 'era']
    if (needsDb.includes(manifest.kind) && !contents.database) add('fail', 'databaseMissing', `A ${manifest.kind} mod needs database.json.`, { kind: manifest.kind })
    if (manifest.kind === 'facepack' && contents.faces === 0) add('fail', 'facesMissing', 'A facepack needs PNG or JPEG files in faces/.')
    if (manifest.kind === 'kits' && !contents.kits && contents.logos === 0) add('fail', 'kitsMissing', 'A kits mod needs kits.json or images in logos/.')
  }

  /* 3. the database, through the game's own loader rules */
  if (contents.database && opts.validateDatabase) {
    try {
      const parsed = parseJsonSafe(readFileSync(join(src, 'database.json'), 'utf8'), { maxBytes: SIZE_CAPS.databaseJson, maxDepth: 32 })
      if (!parsed.ok) throw new Error(parsed.error)
      opts.validateDatabase(parsed.value)
      const teams = readDatabaseMeta(join(src, 'database.json'))?.teamCount ?? 0
      add('pass', 'databaseOk', `database.json loads: ${teams} clubs.`, { teams })
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 300) : String(err)
      add('fail', 'databaseInvalid', `database.json does not load: ${msg}`, { error: msg })
    }
  }

  /* 4. files */
  add('pass', 'filesKept', `${keep.length} files kept (${formatBytes(total)}).`, { count: keep.length, size: formatBytes(total) })
  if (stripped.length) {
    const exec = stripped.filter((s) => s.reason === 'executable').length
    add(exec ? 'warn' : 'info', 'stripped', `${stripped.length} files left out${exec ? `, ${exec} of them programs or scripts. Mods are data only` : ''}. The list is below.`, { count: stripped.length, exec })
  }
  const notSquare = faceSizes.filter(([w, h]) => w !== h).length
  if (notSquare) add('warn', 'facesNotSquare', `${notSquare} face images are not square; they will be cropped.`, { count: notSquare })

  /* 5. preview */
  let previewBuf: Buffer | null = null
  let previewName = 'preview.png'
  if (manifest?.preview) {
    const full = resolveInside(src, manifest.preview)
    const info = full && existsSync(full) ? readImageInfo(full) : null
    const size = full && existsSync(full) ? statSync(full).size : 0
    if (!full || !info) add('warn', 'previewBad', `The preview "${manifest.preview}" is missing or not a real image; made one instead.`, { file: manifest.preview })
    else if (size > SIZE_CAPS.preview) add('warn', 'previewBig', `The preview is ${formatBytes(size)}; the Workshop takes 1 MB at most. Made one instead.`, { size: formatBytes(size) })
    else {
      previewBuf = readFileSync(full)
      previewName = info.format === 'png' ? 'preview.png' : 'preview.jpg'
      add('pass', 'previewOk', `Preview ${info.width}×${info.height}.`, { w: info.width, h: info.height })
    }
  }
  if (!previewBuf && manifest) {
    previewBuf = makePreviewPng(manifest.kind)
    previewName = 'preview.png'
    if (!manifest.preview) add('warn', 'previewMade', 'No preview image; made a plain one. A screenshot of your mod in the game sells it better.')
  }

  add('info', 'rights', 'Real names, photos and logos belong to someone. Upload only what you have the right to share.')

  const ok = !checks.some((c) => c.level === 'fail')
  if (!ok || !manifest) return report(manifest, keep.length, total)

  /* 6. write the upload folder */
  const finalManifest: ModManifest = { ...manifest, preview: previewName }
  mkdirSync(contentDir, { recursive: true })
  writeFileSync(join(out, MARKER), 'Made by Prepare for upload. Safe to delete.\n')
  for (const f of keep) {
    const dest = join(contentDir, ...f.rel.split('/'))
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(f.full, dest)
  }
  writeFileSync(join(contentDir, previewName), previewBuf!)
  writeFileSync(join(contentDir, MANIFEST_FILE), `${JSON.stringify(finalManifest, null, 2)}\n`)
  const previewPath = join(out, previewName)
  writeFileSync(previewPath, previewBuf!)
  if (madeManifest && opts.writeManifestInPlace && !existsSync(manifestPath)) {
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    add('info', 'manifestSaved', `Saved the new mod.json into ${src} too.`)
  }
  const rep = report(finalManifest, keep.length, total, previewPath)
  writeFileSync(join(out, 'checklist.txt'), checklistText(rep))
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(rep, null, 2)}\n`)
  return rep
}

const STRIP_WORDS: Record<StripReason, string> = {
  executable: 'a program or script (mods are data only)',
  notAllowed: 'not a file type mods carry (JSON, PNG, JPEG, OGG, TXT, MD)',
  junk: 'a backup, hidden or system file',
  link: 'a shortcut/link (never followed)',
  tooBig: 'over the size cap',
  badContent: 'contents do not match the file type',
  badJson: 'broken JSON',
  unsafePath: 'a path that leaves the mod folder',
  overLimit: 'over the whole-mod size cap',
}

export function checklistText(r: PrepareReport): string {
  const mark: Record<CheckLevel, string> = { pass: '[ok]  ', warn: '[!]   ', fail: '[FAIL]', info: '[i]   ' }
  const lines = [
    `Prepare for upload: ${r.manifest ? `${r.manifest.title} ${r.manifest.version} (${r.manifest.kind})` : 'no manifest'}`,
    '',
    ...r.checks.map((c) => `${mark[c.level]} ${c.text}`),
    '',
  ]
  if (r.stripped.length) {
    lines.push('Left out:')
    for (const s of r.stripped.slice(0, 500)) lines.push(`  ${s.path}: ${STRIP_WORDS[s.reason]}${s.detail ? ` (${s.detail})` : ''}`)
    if (r.stripped.length > 500) lines.push(`  …and ${r.stripped.length - 500} more`)
    lines.push('')
  }
  lines.push(
    'Before you upload:',
    '  [ ] Title, author, version and description in content/mod.json are right',
    '  [ ] The preview shows what the mod is',
    '  [ ] You have the right to share every name, photo and logo in it',
    '  [ ] You started a new career with it (or loaded one) and it looked right',
    '',
    'Upload: the Steam Workshop upload opens in the game once the Workshop is switched on.',
    'content/ is the mod as players receive it; preview.png is the Workshop preview.',
  )
  return `${lines.join('\n')}\n`
}

export function stripWords(reason: StripReason): string {
  return STRIP_WORDS[reason]
}

/* ─── a plain preview card (no image library) ─── */

const KIND_RGB: Record<ModKind, [number, number, number]> = {
  database: [46, 125, 210],
  era: [176, 132, 54],
  facepack: [58, 160, 110],
  kits: [196, 64, 64],
}

let crcTable: Uint32Array | null = null
function crc32(buf: Buffer): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0 }
  }
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

/** A 512×512 PNG: dark ice, a kind-coloured band and blue lines. Enough to never upload without a preview. */
export function makePreviewPng(kind: ModKind, size = 512): Buffer {
  const [kr, kg, kb] = KIND_RGB[kind]
  const raw = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      let r = 14 + Math.round((y / size) * 10), g = 20 + Math.round((y / size) * 12), b = 32 + Math.round((y / size) * 18)
      const band = y > size * 0.62 && y < size * 0.74
      const line = Math.abs(x - size * 0.3) < 4 || Math.abs(x - size * 0.7) < 4
      const centre = Math.abs(x - size / 2) < 3
      if (band) { r = kr; g = kg; b = kb }
      else if (line) { r = 40; g = 70; b = 150 }
      else if (centre) { r = 150; g = 40; b = 40 }
      const o = row + 1 + x * 3
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
