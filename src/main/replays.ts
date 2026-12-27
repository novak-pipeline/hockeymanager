/**
 * Saved replays (My Replays). One gzipped JSON file each under <userData>/replays, outside saves/: they belong to the
 * player, not to a career, and outlive both. Same rules as saves.ts: atomic writes (tmp + rename), ids checked here
 * because they come from the renderer and become file names. What is in them: src/render2d/playback/clip.ts.
 */
import { mkdirSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import { gzip, gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { app, BrowserWindow, dialog } from 'electron'
import type { IpcMain } from 'electron'
import { swapIn } from './swapIn'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)
const ID = /^[a-z0-9-]{1,60}$/i
const MAX_JSON = 40_000_000
const MAX_VIDEO = 600_000_000
export const NAME_MAX = 80

export function replaysDir(): string {
  const dir = join(app.getPath('userData'), 'replays')
  mkdirSync(dir, { recursive: true })
  return dir
}
function pathOf(id: string): string {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error(`invalid replay id ${JSON.stringify(id)}`)
  return join(replaysDir(), `${id}.json`)
}

export async function writeReplay(id: string, json: string): Promise<void> {
  const dest = pathOf(id)
  if (typeof json !== 'string' || json.length > MAX_JSON) throw new Error('replay is not text, or far too big')
  const o = JSON.parse(json) as { id?: unknown }
  if (o === null || typeof o !== 'object' || o.id !== id) throw new Error('replay does not carry its own id')
  const tmp = `${dest}.${process.pid}.tmp`
  await fs.writeFile(tmp, await gzipAsync(json))
  await swapIn(tmp, dest)
}

export async function readReplay(id: string): Promise<string> {
  return (await gunzipAsync(await fs.readFile(pathOf(id)))).toString('utf8')
}

/** Every readable replay without its stream, newest first. A damaged file is left alone and not listed. */
export async function listReplays(): Promise<Array<Record<string, unknown>>> {
  const out: Array<Record<string, unknown>> = []
  for (const file of await fs.readdir(replaysDir())) {
    const id = file.endsWith('.json') ? file.slice(0, -5) : ''
    if (!ID.test(id)) continue
    try {
      const { stream: _stream, parts: _parts, names: _n, numbers: _u, hands: _h, homePlayerIds: _p, ...meta } = JSON.parse(await readReplay(id)) as Record<string, unknown>
      if (meta['id'] === id) out.push(meta)
    } catch {
      continue
    }
  }
  return out.sort((a, b) => Number(b['savedAt'] ?? 0) - Number(a['savedAt'] ?? 0))
}

export async function renameReplay(id: string, name: string): Promise<void> {
  const clean = String(name).trim().slice(0, NAME_MAX)
  if (!clean) throw new Error('a replay needs a name')
  const o = JSON.parse(await readReplay(id)) as Record<string, unknown>
  await writeReplay(id, JSON.stringify({ ...o, name: clean }))
}

export async function deleteReplay(id: string): Promise<void> {
  await fs.unlink(pathOf(id)).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e })
}

/** The film of a replay, where the player says. Returns the path, or null when he backs out. */
async function exportVideo(win: BrowserWindow | null, name: string, bytes: Uint8Array): Promise<string | null> {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_VIDEO) throw new Error('no video')
  const file = `${String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, NAME_MAX) || 'replay'}.webm`
  const opts = { defaultPath: join(app.getPath('videos'), file), filters: [{ name: 'Video', extensions: ['webm'] }] }
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (r.canceled || !r.filePath) return null
  await fs.writeFile(r.filePath, bytes)
  return r.filePath
}

export function registerReplayIpc(ipcMain: IpcMain): void {
  ipcMain.handle('replays:list', () => listReplays())
  ipcMain.handle('replays:read', (_e, id: string) => readReplay(id))
  ipcMain.handle('replays:write', (_e, id: string, json: string) => writeReplay(id, json))
  ipcMain.handle('replays:rename', (_e, id: string, name: string) => renameReplay(id, name))
  ipcMain.handle('replays:delete', (_e, id: string) => deleteReplay(id))
  ipcMain.handle('replays:export', (e, name: string, bytes: Uint8Array) => exportVideo(BrowserWindow.fromWebContents(e.sender), name, bytes))
}
