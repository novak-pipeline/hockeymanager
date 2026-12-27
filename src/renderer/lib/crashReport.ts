/**
 * The window's side of the crash log (src/main/crashLog.ts): errors nobody caught, a screen that failed to draw and
 * the sim worker breaking go to the main process, which writes them to a file on this PC. Nothing is sent. Without
 * the desktop bridge (a browser) it does nothing.
 */
interface CrashBridge {
  record: (c: { where: 'window' | 'worker'; message: string; stack?: string | undefined }) => void
  screen: (name: string) => void
  open: () => Promise<boolean>
}
const bridge = (): CrashBridge | undefined => (window as unknown as { hockey?: { crash?: CrashBridge } }).hockey?.crash

let lastScreen = ''
/** The screen a crash is filed under, until the next one. */
export function setCrashScreen(name: string): void {
  if (name === lastScreen) return
  lastScreen = name
  bridge()?.screen(name)
}

export function reportCrash(where: 'window' | 'worker', err: unknown): void {
  const e = (typeof err === 'object' && err !== null ? err : { message: String(err) }) as { name?: unknown; message?: unknown; stack?: unknown }
  const name = typeof e.name === 'string' && e.name ? `${e.name}: ` : ''
  bridge()?.record({ where, message: `${name}${String(e.message ?? 'Unknown error')}`, ...(typeof e.stack === 'string' ? { stack: e.stack } : {}) })
}

/** Chromium raises this one as an error when a layout settles a frame late. Nothing broke. */
const HARMLESS = /^ResizeObserver loop/

export function watchForCrashes(target: Pick<Window, 'addEventListener'> = window): void {
  target.addEventListener('error', (ev) => {
    if (HARMLESS.test(ev.message)) return
    reportCrash('window', ev.error ?? { message: ev.message, stack: `at ${ev.filename}:${ev.lineno}:${ev.colno}` })
  })
  target.addEventListener('unhandledrejection', (ev) => reportCrash('window', ev.reason))
}

export async function openCrashFolder(): Promise<boolean> {
  return (await bridge()?.open()) === true
}
