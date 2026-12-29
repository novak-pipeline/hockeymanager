/**
 * Opening the 3D match without holding the page still (Max's notes, 2026-12-25: buttons dead for 15-25 s). The graphics driver
 * builds the picture's ~100 shader programs; drawing with one that is not finished stops the whole page until it is. So: ask for
 * them all, come back when they are finished, and only then draw. Between the other big steps the page gets a turn.
 */
export type OpeningStep = 'models' | 'building' | 'programs' | 'players'
/** Where each step ends on the bar: its share of the time, measured in Electron on Max's PC (docs/handoff/arena.md). */
const ENDS: Record<OpeningStep, readonly [number, number]> = { models: [0, 0.11], building: [0.11, 0.4], programs: [0.4, 0.54], players: [0.54, 1] }

/** How far the opening is, 0..1: `part` of `step` is done. */
export function openingShare(step: OpeningStep, part: number): number {
  const [a, b] = ENDS[step]
  return part >= 1 ? b : a + (b - a) * Math.max(0, part)
}

/** The renderer's own part of the opening; loading tonight's game into it is the rest. */
export const CREATED = 0.9

/** The opening was called off (he left the match while it loaded). */
export class OpeningCancelled extends Error {
  constructor() { super('the match was left while it opened') }
}

/** Give the page a turn: clicks, hovers and the bar's picture. */
export const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

/**
 * three's own wait (compileAsync) goes on after the renderer is gone and then fails in a timer nobody can catch. This asks for the
 * programs of the materials just compiled once, and stops looking the moment `gone` says so.
 */
export async function builtOrGone(made: Iterable<{ isReady(): boolean } | undefined>, gone: () => boolean, everyMs = 10): Promise<void> {
  let left = [...made].filter((p) => p !== undefined)
  while (!gone() && (left = left.filter((p) => !p.isReady())).length > 0) await new Promise((r) => setTimeout(r, everyMs))
}

/** Wait until the driver has finished every program asked for, giving a turn with the share that is. Never waits in place. */
export async function programsReady(list: () => ReadonlyArray<{ isReady(): boolean }>, turn: (part: number) => Promise<void>, everyMs = 30, limitMs = 120_000): Promise<number> {
  const t0 = performance.now()
  for (;;) {
    const all = list(), done = all.reduce((n, p) => n + (p.isReady() ? 1 : 0), 0)
    await turn(done / Math.max(1, all.length))
    // (a driver that never answers: go on as before, the first picture then waits for it)
    if (done === all.length || performance.now() - t0 > limitMs) return all.length
    await new Promise((r) => setTimeout(r, everyMs))
  }
}
