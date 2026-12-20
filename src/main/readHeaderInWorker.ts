/** The app's save-header reader: one worker thread per file (saveHeaderWorker.ts). Installed by main/index.ts. */
import createWorker from './saveHeaderWorker?nodeWorker'
import type { SaveHeader } from './saveHeader'

export function readHeaderInWorker(path: string): Promise<SaveHeader> {
  return new Promise((resolve, reject) => {
    const w = createWorker({ workerData: { path } })
    w.once('message', (h: SaveHeader) => resolve(h))
    w.once('error', reject)
    w.once('exit', (code) => reject(new Error(`save header worker exited (${code})`)))
  })
}
