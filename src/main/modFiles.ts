/**
 * File-level safety for mod folders (docs/WORKSHOP.md §Safety): which file types a mod may carry, size caps, content sniffing (PNG/JPEG/OGG magic, image size, UTF-8 text), confined path resolution that refuses ../ escapes and links leaving the folder, and a bounded folder walk.
 *
 * Node only (fs), no Electron, so the packaging CLI and tests use it directly.
 * Nothing here executes a file: mods are data.
 */
import { closeSync, lstatSync, openSync, readdirSync, readSync, realpathSync, statSync } from 'node:fs'
import { extname, join, relative, resolve, sep } from 'node:path'
import { isSafeRelativePath, normaliseRelativePath } from '../domain/modManifest'

/* ─── what a mod may carry ─── */

export type FileClass = 'json' | 'image' | 'audio' | 'text'

/** The only file types a mod may contain. Everything else is stripped before upload and never read by the game. */
export const ALLOWED_EXT: Record<string, FileClass> = {
  '.json': 'json',
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.ogg': 'audio',
  '.txt': 'text',
  '.md': 'text',
}

/** Executables and scripts: flagged in an installed mod, always stripped from an upload. */
export const EXECUTABLE_EXT = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.com', '.scr', '.msi', '.ps1', '.psm1', '.vbs', '.vbe', '.wsf', '.hta', '.lnk', '.reg',
  '.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx', '.node', '.wasm', '.asar', '.html', '.htm', '.svg', '.sh', '.py', '.pyc',
  '.jar', '.class', '.so', '.dylib', '.app', '.apk', '.appimage', '.deb', '.rpm',
])

export const SIZE_CAPS = {
  /** database.json (the real-roster DB runs ~37 MB). */
  databaseJson: 160 * 1024 * 1024,
  /** Any other JSON (faces.json, skin-tones.json, kits.json, commentary indexes). */
  json: 8 * 1024 * 1024,
  image: 4 * 1024 * 1024,
  /** Steam's preview image limit. */
  preview: 1024 * 1024,
  audio: 8 * 1024 * 1024,
  text: 1024 * 1024,
  /** A whole mod. */
  total: 2 * 1024 * 1024 * 1024,
  /** Files in one mod (a full facepack is ~5,000). */
  files: 60_000,
  /** Longest image side. */
  imageSide: 4096,
} as const

export function fileClass(path: string): FileClass | null {
  return ALLOWED_EXT[extname(path).toLowerCase()] ?? null
}

export function isExecutableName(path: string): boolean {
  return EXECUTABLE_EXT.has(extname(path).toLowerCase())
}

/** Editor/tool leftovers that never belong in a published mod: backups, dotfiles, OS junk. */
export function isJunkName(name: string): boolean {
  const n = name.toLowerCase()
  return n.startsWith('.') || n === 'thumbs.db' || n === 'desktop.ini' || /\.bak(\.|$)/.test(n) || n.endsWith('~') || n.endsWith('.tmp')
}

export function sizeCap(rel: string, cls: FileClass): number {
  const n = normaliseRelativePath(rel).toLowerCase()
  if (cls === 'json') return n === 'database.json' ? SIZE_CAPS.databaseJson : SIZE_CAPS.json
  return cls === 'image' ? SIZE_CAPS.image : cls === 'audio' ? SIZE_CAPS.audio : SIZE_CAPS.text
}

/* ─── confined paths ─── */

/**
 * Resolve `rel` inside `root`, or null when it would leave the folder: an unsafe
 * relative path, or a symlink/junction whose real target lies outside. The file
 * need not exist (null is returned only for escapes).
 */
export function resolveInside(root: string, rel: string): string | null {
  if (!isSafeRelativePath(rel)) return null
  const base = resolve(root)
  const full = resolve(base, normaliseRelativePath(rel))
  if (full !== base && !full.startsWith(base + sep)) return null
  try {
    const realBase = realpathSync(base)
    const realFull = realpathSync(full)
    if (realFull !== realBase && !realFull.startsWith(realBase + sep)) return null
  } catch {
    /* missing file: the lexical check above already holds */
  }
  return full
}

/* ─── content sniffing ─── */

function head(path: string, n: number): Buffer {
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(n)
    const got = readSync(fd, buf, 0, n, 0)
    return buf.subarray(0, got)
  } finally {
    closeSync(fd)
  }
}

export interface ImageInfo { format: 'png' | 'jpeg'; width: number; height: number }

/** Read an image's format and size from its header alone. Null when it is not a real PNG/JPEG. */
export function imageInfo(buf: Buffer): ImageInfo | null {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a && buf.toString('latin1', 12, 16) === 'IHDR') {
    return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue }
      const marker = buf[i + 1]!
      // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC) carry the frame size.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { format: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
      i += 2 + buf.readUInt16BE(i + 2)
    }
    return null
  }
  return null
}

export function readImageInfo(path: string): ImageInfo | null {
  try {
    // JPEG frame headers can sit behind large EXIF blocks; 256 KB covers real files.
    return imageInfo(head(path, 256 * 1024))
  } catch {
    return null
  }
}

const UTF8 = new TextDecoder('utf-8', { fatal: true })

/** Valid UTF-8 with no NUL bytes (binary smuggled under a text name fails). */
export function isCleanText(buf: Buffer): boolean {
  if (buf.includes(0)) return false
  try { UTF8.decode(buf); return true } catch { return false }
}

export interface ContentCheck { ok: boolean; reason?: string; image?: ImageInfo }

/** Check a file's bytes match its extension. JSON is checked for encoding here and parsed by the caller. */
export function checkContent(path: string, cls: FileClass): ContentCheck {
  try {
    if (cls === 'image') {
      const info = readImageInfo(path)
      if (!info) return { ok: false, reason: 'not a real PNG or JPEG' }
      const ext = extname(path).toLowerCase()
      if ((info.format === 'png') !== (ext === '.png')) return { ok: false, reason: `a ${info.format.toUpperCase()} named ${ext}` }
      if (info.width < 1 || info.height < 1 || info.width > SIZE_CAPS.imageSide || info.height > SIZE_CAPS.imageSide) {
        return { ok: false, reason: `${info.width}×${info.height} is outside 1–${SIZE_CAPS.imageSide} px` }
      }
      return { ok: true, image: info }
    }
    if (cls === 'audio') {
      return head(path, 4).toString('latin1') === 'OggS' ? { ok: true } : { ok: false, reason: 'not a real OGG file' }
    }
    // json / text: full read is bounded by the size cap the caller already applied.
    const buf = head(path, statSync(path).size)
    return isCleanText(buf) ? { ok: true } : { ok: false, reason: 'not clean UTF-8 text' }
  } catch (err) {
    return { ok: false, reason: `unreadable (${err instanceof Error ? err.message.slice(0, 80) : 'error'})` }
  }
}

/* ─── bounded walk ─── */

export interface WalkedFile {
  /** Forward-slash path relative to the mod root. */
  rel: string
  full: string
  size: number
  /** A symlink/junction — never followed, never packaged. */
  link: boolean
}

export interface WalkResult { files: WalkedFile[]; truncated: boolean }

/** Every file under `root` (links reported, not followed), at most `maxFiles` and 8 levels deep. */
export function walkMod(root: string, maxFiles: number = SIZE_CAPS.files): WalkResult {
  const files: WalkedFile[] = []
  let truncated = false
  const visit = (dir: string, depth: number): void => {
    if (truncated) return
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (files.length >= maxFiles) { truncated = true; return }
      const full = join(dir, e.name)
      const rel = normaliseRelativePath(relative(root, full))
      let st
      try { st = lstatSync(full) } catch { continue }
      if (st.isSymbolicLink()) { files.push({ rel, full, size: 0, link: true }); continue }
      if (st.isDirectory()) { if (depth < 8) visit(full, depth + 1); else truncated = true; continue }
      if (st.isFile()) files.push({ rel, full, size: st.size, link: false })
    }
  }
  visit(root, 1)
  return { files, truncated }
}
