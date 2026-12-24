/** What the window hands to the crash log, and what it does not. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SimClient, type WorkerLike } from '../../worker/client'
import { reportCrash, setCrashScreen, watchForCrashes } from './crashReport'

const record = vi.fn()
const screen = vi.fn()

describe('crashes in the window', () => {
  beforeEach(() => { vi.stubGlobal('window', { hockey: { crash: { record, screen, open: async () => true } } }) })
  afterEach(() => { vi.unstubAllGlobals(); record.mockClear(); screen.mockClear() })

  it('passes on uncaught errors and rejected promises with their stacks, not layout noise', () => {
    const on = new Map<string, (ev: unknown) => void>()
    watchForCrashes({ addEventListener: ((name: string, fn: (ev: unknown) => void) => { on.set(name, fn) }) as unknown as Window['addEventListener'] })
    on.get('error')!({ message: 'ResizeObserver loop completed with undelivered notifications.', error: null })
    expect(record).not.toHaveBeenCalled()
    const err = new TypeError('no such club')
    on.get('error')!({ message: 'x', error: err })
    expect(record).toHaveBeenLastCalledWith({ where: 'window', message: 'TypeError: no such club', stack: err.stack })
    on.get('unhandledrejection')!({ reason: 'gone' })
    expect(record).toHaveBeenLastCalledWith({ where: 'window', message: 'gone' })
  })

  it('names a screen once until it changes', () => {
    setCrashScreen('draft'); setCrashScreen('draft'); setCrashScreen('trades')
    expect(screen.mock.calls).toEqual([['draft'], ['trades']])
  })

  it('records the sim breaking, but not the sim saying no', () => {
    const worker: WorkerLike = { postMessage: () => undefined, terminate: () => undefined, onmessage: null }
    new SimClient(worker, (c) => reportCrash('worker', c))
    const say = (data: unknown): void => worker.onmessage!({ data } as MessageEvent)
    say({ id: 1, type: 'error', message: 'the trade market is closed' })
    expect(record).not.toHaveBeenCalled()
    say({ id: 2, type: 'error', message: 'x is undefined', stack: 'TypeError: x is undefined\n at sim' })
    expect(record).toHaveBeenLastCalledWith({ where: 'worker', message: 'x is undefined', stack: 'TypeError: x is undefined\n at sim' })
    worker.onerror!({ message: 'out of memory', filename: 'sim.worker.js', lineno: 3, colno: 4, error: null } as unknown as ErrorEvent)
    expect(record).toHaveBeenLastCalledWith({ where: 'worker', message: 'out of memory', stack: 'at sim.worker.js:3:4' })
  })
})
