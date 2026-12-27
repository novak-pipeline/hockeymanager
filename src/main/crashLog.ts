/**
 * The crash log: when the main process, the window or the sim worker fails, one entry (time, version, screen, stack)
 * goes on the end of userData/crash/crash-log.txt. The file holds the newest entries up to a size cap, the player's
 * own folder names are taken out, and nothing is ever sent anywhere. Settings → Report a problem opens the folder.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { IpcMain, WebContents } from 'electron'

export const CRASH_FILE = 'crash-log.txt'
export const CRASH_FILE_MAX = 256 * 1024
/** A failure that repeats every frame must not fill the file: each one is written once per run, this many in all. */
export const CRASHES_PER_RUN = 40
const STACK_MAX = 8000
const DIVIDER = '='.repeat(72)

export type CrashWhere = 'main' | 'window' | 'worker' | 'gpu'
const PLACE: Record<CrashWhere, string> = { main: 'Main process', window: 'Window', worker: 'Sim worker', gpu: 'Graphics process' }

export interface Crash {
  where: CrashWhere
  message: string
  stack?: string | undefined
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Take the player's home folder (his user name) out of the paths in a stack, in any spelling a path comes in. */
export function withoutHome(text: string, home: string): string {
  const parts = home.split(/[\\/]+/).filter(Boolean)
  if (parts.length === 0) return text
  const spelled = parts.map((p) => `(?:${escapeRe(p)}|${escapeRe(encodeURI(p))})`).join('[\\\\/]+')
  return text.replace(new RegExp(`${home.startsWith('/') ? '/' : ''}${spelled}(?![\\w-])`, 'gi'), '~')
}

export function crashEntry(c: Crash, at: { version: string; screen: string; now: Date; home: string }): string {
  const stack = (c.stack ?? '').trim()
  // V8 stacks open with the message; other sources may not.
  const detail = stack.includes(c.message) ? stack : [c.message, stack].filter(Boolean).join('\n')
  return [
    DIVIDER,
    `Time     ${at.now.toISOString()}`,
    `Version  ${at.version}`,
    `Where    ${PLACE[c.where]}`,
    `Screen   ${at.screen}`,
    '',
    withoutHome(detail, at.home).slice(0, STACK_MAX),
    '',
  ].join('\n')
}

/** The file with an entry added: the oldest entries go first when it is over the cap. */
export function withEntry(file: string, entry: string, max = CRASH_FILE_MAX): string {
  let out = file + entry
  while (Buffer.byteLength(out, 'utf8') > max) {
    const next = out.indexOf(DIVIDER, DIVIDER.length)
    if (next < 0) break
    out = out.slice(next)
  }
  return out
}

export interface CrashLog {
  record: (c: Crash) => void
  /** The screen the window last said it was on. */
  setScreen: (screen: string) => void
}

export function createCrashLog(deps: { dir: () => string; version: string; home?: string; now?: () => Date }): CrashLog {
  const seen = new Set<string>()
  let screen = 'starting up'
  return {
    setScreen: (s) => { screen = s },
    record: (c) => {
      const key = `${c.where}|${c.message}|${c.stack ?? ''}`
      if (seen.has(key) || seen.size >= CRASHES_PER_RUN) return
      seen.add(key)
      // Writing about a crash must never cause one.
      try {
        const dir = deps.dir()
        mkdirSync(dir, { recursive: true })
        const path = join(dir, CRASH_FILE)
        let old = ''
        try { old = readFileSync(path, 'utf8') } catch { /* the first crash */ }
        writeFileSync(path, withEntry(old, crashEntry(c, { version: deps.version, screen, now: deps.now?.() ?? new Date(), home: deps.home ?? homedir() })))
      } catch { /* disk full or locked: nothing more to do */ }
    },
  }
}

const describe = (e: unknown): { message: string; stack?: string | undefined } =>
  e instanceof Error ? { message: `${e.name}: ${e.message}`, stack: e.stack } : { message: String(e) }

/** The main process's own failures. The monitor event only listens: Electron's error box still shows as before. */
export function captureMainCrashes(log: CrashLog, proc: Pick<NodeJS.Process, 'on'> = process): void {
  proc.on('uncaughtExceptionMonitor', (err) => log.record({ where: 'main', ...describe(err) }))
  proc.on('unhandledRejection', (reason) => {
    console.error('[main] unhandled rejection', reason)
    log.record({ where: 'main', ...describe(reason) })
  })
}

/** The window's process dying outright (out of memory, a native crash). There is no stack to be had. */
export function captureWindowCrashes(log: CrashLog, wc: Pick<WebContents, 'on'>): void {
  wc.on('render-process-gone', (_e, d) => {
    if (d.reason !== 'clean-exit') log.record({ where: 'window', message: `The window's process stopped: ${d.reason} (exit code ${d.exitCode})` })
  })
}

const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v ? v.slice(0, max) : undefined)

export function registerCrashIpc(ipcMain: Pick<IpcMain, 'on' | 'handle'>, log: CrashLog, deps: { dir: () => string; openPath: (p: string) => Promise<string> }): void {
  ipcMain.on('crash:record', (_e, c: unknown) => {
    const i = (c ?? {}) as Record<string, unknown>
    const message = text(i.message, 2000)
    if (message) log.record({ where: i.where === 'worker' ? 'worker' : 'window', message, stack: text(i.stack, STACK_MAX) })
  })
  ipcMain.on('crash:screen', (_e, s: unknown) => {
    const name = text(s, 60)
    if (name) log.setScreen(name)
  })
  ipcMain.handle('crash:open', async () => {
    const dir = deps.dir()
    mkdirSync(dir, { recursive: true })
    return (await deps.openPath(dir)) === ''
  })
}
