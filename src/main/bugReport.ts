/**
 * Local bug reports (Settings → Report a problem): one folder per report under userData/reports, holding the current
 * career as a loadable save, the last log lines of this session, app/version/machine info and the player's note.
 * Nothing is sent anywhere; the player opens the folder and attaches it wherever they like. The log is a ring of the
 * main process's console plus every renderer console message, kept in memory only.
 */
import { mkdirSync, promises as fs, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { arch, cpus, freemem, platform, release, totalmem } from 'node:os'
import type { IpcMain, WebContents } from 'electron'

export const LOG_LINES = 400
const ring: string[] = []

export function logLine(level: string, text: string): void {
  const line = `${new Date().toISOString()} ${level.padEnd(5)} ${text.replace(/\s+$/, '')}`
  ring.push(line.length > 2000 ? `${line.slice(0, 2000)} …` : line)
  if (ring.length > LOG_LINES) ring.splice(0, ring.length - LOG_LINES)
}

export function recentLog(): string[] {
  return [...ring]
}

let captured = false
/** Mirror the main process's console into the ring (it still prints as before). */
export function captureMainConsole(): void {
  if (captured) return
  captured = true
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    const orig = console[level].bind(console)
    console[level] = (...args: unknown[]): void => {
      try { logLine(`main:${level}`, args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : safeJson(a))).join(' ')) } catch { /* never break logging */ }
      orig(...args)
    }
  }
}

const LEVEL_NAME = ['debug', 'info', 'warn', 'error']
/** Every console message from a window's page goes into the ring too. */
export function captureRenderer(wc: WebContents): void {
  wc.on('console-message', (...args: unknown[]) => {
    // Electron 3x passes (event, level, message, line, sourceId); newer builds pass one details object.
    const d = args[0] as { level?: string | number; message?: string; lineNumber?: number; sourceId?: string }
    const level = typeof args[1] === 'number' ? LEVEL_NAME[args[1]] ?? 'log' : String(d?.level ?? 'log')
    const message = typeof args[2] === 'string' ? args[2] : d?.message ?? ''
    const source = typeof args[4] === 'string' ? args[4] : d?.sourceId ?? ''
    const line = typeof args[3] === 'number' ? args[3] : d?.lineNumber
    logLine(`page:${level}`, `${message}${source ? `  (${source.split('/').pop()}:${line ?? '?'})` : ''}`)
  })
  wc.on('render-process-gone', (_e, details) => logLine('crash', `render process gone: ${details.reason} (exit ${details.exitCode})`))
}

function safeJson(v: unknown): string {
  try { return JSON.stringify(v) } catch { return String(v) }
}

export interface ReportInput {
  note?: string | undefined
  /** The career as save JSON (the same text a save holds), when one is open. */
  saveJson?: string | undefined
  /** What the renderer knows: screen, club, season, settings, engine version, window size. */
  context?: Record<string, unknown> | undefined
}

export interface ReportResult {
  dir: string
  files: string[]
}

const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)

/** Write one report folder under `base`. Pure Node (no Electron) so it is tested directly. */
export async function writeReport(base: string, input: ReportInput, info: Record<string, unknown>, now = new Date()): Promise<ReportResult> {
  mkdirSync(base, { recursive: true })
  let dir = join(base, `report-${stamp(now)}`)
  for (let i = 2; existsDir(dir); i++) dir = join(base, `report-${stamp(now)}-${i}`)
  mkdirSync(dir, { recursive: true })
  const files: string[] = []
  const put = async (name: string, data: string | Buffer): Promise<void> => {
    await fs.writeFile(join(dir, name), data)
    files.push(name)
  }
  const note = (input.note ?? '').trim().slice(0, 4000)
  await put('README.txt', [
    'Dynasty Hockey Manager problem report',
    `Made ${now.toISOString()}. Nothing in this folder has been sent anywhere.`,
    '',
    'note.txt     what you wrote about the problem',
    'info.json    game version, the screen you were on, your settings and this computer (no names, no accounts)',
    'log.txt      the last lines the game logged this session',
    input.saveJson ? 'career.json  your career as it was (a normal save: copy it into the saves folder to load it)' : 'career.json  (none: no career was open)',
    '',
  ].join('\r\n'))
  await put('note.txt', note ? `${note}\r\n` : '(no note)\r\n')
  await put('info.json', `${JSON.stringify({ ...info, ...(input.context ? { game: input.context } : {}) }, null, 2)}\n`)
  const log = recentLog()
  await put('log.txt', log.length ? `${log.join('\r\n')}\r\n` : '(nothing logged this session)\r\n')
  if (input.saveJson) await put('career.json', gzipSync(Buffer.from(input.saveJson, 'utf8')))
  return { dir, files }
}

function existsDir(p: string): boolean {
  try { return statSync(p).isDirectory() } catch { return false }
}

/** The machine, the build and this run. No user names, paths or accounts. */
export function machineInfo(appVersion: string): Record<string, unknown> {
  const c = cpus()
  return {
    app: { version: appVersion },
    runtime: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
    os: { platform: platform(), release: release(), arch: arch() },
    cpu: { model: c[0]?.model?.trim() ?? 'unknown', threads: c.length },
    memoryMB: { total: Math.round(totalmem() / 1048576), free: Math.round(freemem() / 1048576), gameMain: Math.round(process.memoryUsage().rss / 1048576) },
    uptimeMin: Math.round(process.uptime() / 6) / 10,
  }
}

/** Reports, newest first. */
export function listReports(base: string): string[] {
  try {
    return readdirSync(base).filter((n) => n.startsWith('report-') && existsDir(join(base, n))).sort().reverse()
  } catch {
    return []
  }
}

/** True when `p` is `base` or inside it (the open-folder call only ever opens the reports folder). */
export function insideDir(base: string, p: string): boolean {
  const rel = relative(resolve(base), resolve(p))
  return rel === '' || (!rel.startsWith('..') && !rel.includes(`..${sep}`) && !/^[a-zA-Z]:/.test(rel))
}

export function registerBugReportIpc(ipcMain: IpcMain, deps: { reportsDir: () => string; appVersion: string; openPath: (p: string) => Promise<string> }): void {
  ipcMain.handle('reports:create', async (_e, input: unknown) => {
    const i = (input ?? {}) as ReportInput
    const clean: ReportInput = {
      note: typeof i.note === 'string' ? i.note : '',
      saveJson: typeof i.saveJson === 'string' && i.saveJson.length < 200_000_000 ? i.saveJson : undefined,
      context: i.context && typeof i.context === 'object' ? i.context : undefined,
    }
    const r = await writeReport(deps.reportsDir(), clean, machineInfo(deps.appVersion))
    logLine('info', `problem report written: ${r.dir.split(/[\\/]/).pop()}`)
    return r
  })
  ipcMain.handle('reports:open', async (_e, which: unknown) => {
    const base = deps.reportsDir()
    mkdirSync(base, { recursive: true })
    const target = typeof which === 'string' && which && insideDir(base, which) ? which : base
    const err = await deps.openPath(target)
    return err === '' ? target : null
  })
  ipcMain.handle('reports:list', () => listReports(deps.reportsDir()))
}
