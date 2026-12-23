/**
 * Body units (Settings → Display, or a click on the height in a profile): centimetres and kilograms, or feet,
 * inches and pounds the way North American hockey prints them (6'1", 195 lb). An app setting in localStorage,
 * like the accessibility ones; the sim keeps metric and only the label changes.
 */
import { useEffect, useState } from 'react'

export type BodyUnits = 'metric' | 'imperial'
const KEY = 'hm.units'
const EVENT = 'hm:units'

export function readUnits(): BodyUnits {
  try { return localStorage.getItem(KEY) === 'imperial' ? 'imperial' : 'metric' } catch { return 'metric' }
}

export function writeUnits(u: BodyUnits): void {
  try { localStorage.setItem(KEY, u) } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(EVENT))
}

/** React: the current units, re-read whenever they change anywhere in the app. */
export function useUnits(): BodyUnits {
  const [u, setU] = useState<BodyUnits>(readUnits)
  useEffect(() => {
    const on = (): void => setU(readUnits())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return u
}

/** 185 → "185 cm" or "6'1"". */
export function fmtHeight(cm: number, u: BodyUnits): string {
  if (u === 'metric') return `${Math.round(cm)} cm`
  const inches = Math.round(cm / 2.54)
  return `${Math.floor(inches / 12)}'${inches % 12}"`
}

/** 88 → "88 kg" or "194 lb". */
export function fmtWeight(kg: number, u: BodyUnits): string {
  return u === 'metric' ? `${Math.round(kg)} kg` : `${Math.round(kg * 2.20462)} lb`
}

/** -6 → "−6 °C" or "21 °F". */
export function fmtTemp(c: number, u: BodyUnits): string {
  const v = Math.round(u === 'metric' ? c : c * 1.8 + 32)
  return `${v < 0 ? '−' : ''}${Math.abs(v)} °${u === 'metric' ? 'C' : 'F'}`
}
