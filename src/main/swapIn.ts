/**
 * swapIn: put a finished temp file in place of the real one (the second half of an atomic write).
 *
 * On Windows a rename over an existing file is refused (EPERM, EACCES, EBUSY) while anything else holds that file for a
 * moment: antivirus, the search indexer, Steam Cloud. That passes in milliseconds, so it is tried again for about two
 * seconds before giving up. Any other error, or one that outlasts the retries, is thrown: a save that did not land
 * must never look like one that did.
 */
import { promises as fs } from 'node:fs'

const PASSING = new Set(['EPERM', 'EACCES', 'EBUSY'])
const WAITS_MS = [10, 20, 40, 80, 150, 250, 400, 500, 500]

export async function swapIn(tmp: string, dest: string, rename: (a: string, b: string) => Promise<void> = fs.rename): Promise<void> {
  return whenFree(() => rename(tmp, dest))
}

/** Do a file job, trying again while something else holds the file for a moment. */
export async function whenFree<T>(job: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await job()
    } catch (err) {
      const wait = WAITS_MS[i]
      if (wait === undefined || !PASSING.has((err as NodeJS.ErrnoException).code ?? '')) throw err
      await new Promise((r) => setTimeout(r, wait))
    }
  }
}
