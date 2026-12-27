/**
 * The yellow rings (under the puck carrier, round the puck) are a help from the wide camera and nothing but
 * "game" in a close shot: how much of them shows in a shot.
 */

/** How tall a six-foot man stands in the picture (share of its height), `dist` ft from a lens with `fovDeg` up and down. */
export function manShare(dist: number, fovDeg: number): number {
  return 6 / Math.max(0.1, 2 * dist * Math.tan((fovDeg * Math.PI) / 360))
}

/** Full up to the first (the wide camera with a man at the near side), gone from the second (share of the picture a man fills). */
export const MARK_FADE = { full: 0.25, gone: 0.37 } as const

/** 0..1 of the rings; `off` = a replay, a face shot or any shot that follows one man. */
export function markFade(share: number, off: boolean): number {
  if (off) return 0
  const u = Math.max(0, Math.min(1, (share - MARK_FADE.full) / (MARK_FADE.gone - MARK_FADE.full)))
  return 1 - u * u * (3 - 2 * u)
}
