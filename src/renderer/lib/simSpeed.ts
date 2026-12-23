/**
 * Sim speed: how fast simmed days go by and what stops a run of them (+7d, To game). An app setting in localStorage,
 * set from the button beside the sim controls (components/SimSpeed.tsx). The pace is a wait between two days on this
 * side of the worker, so it cannot change a result.
 */
import { useEffect, useState } from 'react'
import type { SimStops } from '../../engine/career/simStops'

export type SimPace = 'slow' | 'steady' | 'full'
export interface SimSpeedPrefs { pace: SimPace; stops: SimStops }

/** Milliseconds between two days. */
export const PACE_MS: Record<SimPace, number> = { slow: 1200, steady: 450, full: 0 }
export const PACES: readonly SimPace[] = ['slow', 'steady', 'full']
const KEY = 'hm.simSpeed'
const EVENT = 'hm:simSpeed'

/** Anything missing or unreadable falls back to full speed, stopping for offers, injuries and talks. */
export function parseSimSpeed(raw: string | null): SimSpeedPrefs {
  let o: { pace?: unknown; stops?: Partial<Record<keyof SimStops, unknown>> } = {}
  try { o = (JSON.parse(raw ?? '{}') ?? {}) as typeof o } catch { /* defaults */ }
  const s = o.stops ?? {}
  return {
    pace: PACES.includes(o.pace as SimPace) ? (o.pace as SimPace) : 'full',
    stops: { offers: s.offers !== false, injuries: s.injuries !== false, mail: s.mail !== false, gameDay: s.gameDay === true },
  }
}

export function readSimSpeed(): SimSpeedPrefs {
  try { return parseSimSpeed(localStorage.getItem(KEY)) } catch { return parseSimSpeed(null) }
}

export function writeSimSpeed(next: SimSpeedPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(EVENT))
}

export function useSimSpeed(): SimSpeedPrefs {
  const [p, setP] = useState(readSimSpeed)
  useEffect(() => {
    const on = (): void => setP(readSimSpeed())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return p
}
