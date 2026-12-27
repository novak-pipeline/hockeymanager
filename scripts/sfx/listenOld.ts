// what the listening page needs of the code before 2026-12-27 (listenPage.ts): the shows had the crowd's bed and nothing else
import type { MatchSfx } from '@lib/sfx'

export const isNew = false
export const night = (): undefined => undefined
export const idle = (): void => undefined
export function show(sfx: MatchSfx): (t: number) => void {
  ;(sfx.startCrowd as unknown as (n: number) => void)(0.45)
  return () => (sfx.setCrowd as unknown as (n: number) => void)(0.45)
}
