/** The crash log: what an entry holds, that the file stays small, and that nothing about it can break the game. */
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { CRASHES_PER_RUN, CRASH_FILE, CRASH_FILE_MAX, captureMainCrashes, captureWindowCrashes, createCrashLog, registerCrashIpc, withEntry, withoutHome } from './crashLog'

const HOME = 'C:\\Users\\Some Player'
function fresh() {
  const dir = join(mkdtempSync(join(tmpdir(), 'hm-crash-')), 'crash')
  const log = createCrashLog({ dir: () => dir, version: '1.2.3', home: HOME, now: () => new Date('2026-12-24T10:00:00Z') })
  return { dir, log, read: () => readFileSync(join(dir, CRASH_FILE), 'utf8') }
}

describe('the crash log', () => {
  it('writes the time, version, screen and stack, without the player\'s user name', () => {
    const { log, read } = fresh()
    log.setScreen('trades')
    log.record({ where: 'window', message: 'TypeError: x is undefined', stack: `TypeError: x is undefined\n    at draw (file:///C:/Users/Some%20Player/game/index.js:4:2)\n    at C:\\Users\\some player\\game\\a.js:1:1` })
    const file = read()
    expect(file).toContain('2026-12-24T10:00:00.000Z')
    expect(file).toContain('1.2.3')
    expect(file).toMatch(/Where +Window/)
    expect(file).toMatch(/Screen +trades/)
    expect(file).toContain('at draw (file:///~/game/index.js:4:2)')
    expect(file).not.toMatch(/some( |%20)player/i)
    expect(file.match(/TypeError: x is undefined/g)).toHaveLength(1)
  })

  it('leaves a path that only looks like the home folder alone', () => {
    expect(withoutHome('/home/max/game, /home/maxine/game', '/home/max')).toBe('~/game, /home/maxine/game')
  })

  it('writes a repeating error once, and stops after so many in one run', () => {
    const { log, read } = fresh()
    for (let i = 0; i < 500; i++) log.record({ where: 'window', message: 'same every frame' })
    expect(read().match(/same every frame/g)).toHaveLength(1)
    for (let i = 0; i < 500; i++) log.record({ where: 'worker', message: `error ${i}` })
    expect(read().match(/^Time /gm)).toHaveLength(CRASHES_PER_RUN)
  })

  it('stays under its cap by dropping the oldest entries whole', () => {
    const { dir, log, read } = fresh()
    log.record({ where: 'main', message: 'the oldest' })
    const one = read()
    let file = ''
    for (let i = 0; Buffer.byteLength(file) < CRASH_FILE_MAX - one.length; i++) file += one.replace('the oldest', `older ${i}`)
    writeFileSync(join(dir, CRASH_FILE), file)
    log.record({ where: 'main', message: 'the newest' })
    expect(statSync(join(dir, CRASH_FILE)).size).toBeLessThanOrEqual(CRASH_FILE_MAX)
    expect(read()).toContain('the newest')
    expect(read()).not.toContain('older 0\n')
    expect(read().startsWith('=')).toBe(true)
    expect(withEntry('', one, 10)).toBe(one)
  })

  it('never throws when the folder cannot be written', () => {
    const { dir, log } = fresh()
    writeFileSync(dir, 'a file where the folder should be')
    expect(() => log.record({ where: 'main', message: 'boom' })).not.toThrow()
  })

  it('hears the main process and the window die, but not a normal close', () => {
    const { log, read } = fresh()
    const on = new Map<string, (...a: unknown[]) => void>()
    const source = { on: vi.fn((name: string, fn: (...a: unknown[]) => void) => { on.set(name, fn) }) }
    captureMainCrashes(log, source as unknown as NodeJS.Process)
    captureWindowCrashes(log, source as unknown as Electron.WebContents)
    // The monitor only listens, so Electron still shows its own error box.
    expect([...on.keys()]).not.toContain('uncaughtException')
    on.get('render-process-gone')!({}, { reason: 'clean-exit', exitCode: 0 })
    expect(read).toThrow()
    on.get('uncaughtExceptionMonitor')!(new RangeError('too deep'))
    on.get('render-process-gone')!({}, { reason: 'oom', exitCode: 9 })
    expect(read()).toMatch(/Where +Main process[\s\S]*RangeError: too deep[\s\S]*Where +Window[\s\S]*oom \(exit code 9\)/)
  })

  it('takes the window\'s and the worker\'s crashes, ignores rubbish, and opens only its own folder', async () => {
    const { dir, log, read } = fresh()
    const on = new Map<string, (...a: unknown[]) => unknown>()
    const reg = (name: string, fn: (...a: unknown[]) => unknown): void => { on.set(name, fn) }
    const openPath = vi.fn(async () => '')
    registerCrashIpc({ on: reg, handle: reg } as unknown as Electron.IpcMain, log, { dir: () => dir, openPath })
    on.get('crash:record')!({}, null)
    on.get('crash:record')!({}, { message: 7 })
    expect(read).toThrow()
    on.get('crash:screen')!({}, 'draft')
    on.get('crash:record')!({}, { where: 'worker', message: 'TypeError: no pick', stack: 'at pick (sim.worker.js:1:1)' })
    expect(read()).toMatch(/Where +Sim worker\nScreen +draft\n\nTypeError: no pick\nat pick/)
    expect(await on.get('crash:open')!({}, 'C:/Windows')).toBe(true)
    expect(openPath).toHaveBeenCalledWith(dir)
  })
})
