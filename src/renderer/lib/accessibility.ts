/**
 * Accessibility settings (Settings → Accessibility): a colour-blind-safe palette with shapes on the good/bad marks,
 * text scaling from 90% to 140%, and reduced motion. App settings in localStorage, applied to the whole window at
 * once: the palette and motion as classes on <html> (index.css "Accessibility"), the scale as the window's zoom
 * through the preload bridge (Chromium reflows the page at the new size; scripts/dev/deck-1280.mjs --scale=1.4
 * measures what breaks at 1280x800).
 */
import { useEffect, useState } from 'react'

export interface A11yPrefs {
  /** Blue/orange in place of green/red for good/bad, and shapes on form dots and chips. */
  colorSafe: boolean
  /** 0.9 … 1.4. */
  textScale: number
  /** No sliding, pulsing or animated transitions; the OS setting turns it on too. */
  reducedMotion: boolean
}

const KEY = 'hm.a11y'
export const TEXT_SCALES = [0.9, 1, 1.1, 1.2, 1.3, 1.4] as const
export const A11Y_EVENT = 'hm:a11y'
const DEFAULTS: A11yPrefs = { colorSafe: false, textScale: 1, reducedMotion: false }

export function clampScale(x: unknown): number {
  const n = typeof x === 'number' && Number.isFinite(x) ? x : 1
  return Math.round(Math.max(0.9, Math.min(1.4, n)) * 100) / 100
}

export function readA11y(): A11yPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<A11yPrefs>
    return {
      colorSafe: raw.colorSafe === true,
      textScale: clampScale(raw.textScale ?? 1),
      reducedMotion: raw.reducedMotion === true,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function writeA11y(next: A11yPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...next, textScale: clampScale(next.textScale) })) } catch { /* private mode */ }
  applyA11y(next)
  window.dispatchEvent(new CustomEvent(A11Y_EVENT))
}

/** True when the player or the OS asked for less motion. */
export function prefersReducedMotion(): boolean {
  if (readA11y().reducedMotion) return true
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/** Put the settings on the page. Called once at start-up and on every change. */
export function applyA11y(p: A11yPrefs = readA11y()): void {
  const root = document.documentElement
  root.classList.toggle('cb-safe', p.colorSafe)
  root.classList.toggle('reduce-motion', p.reducedMotion)
  const zoom = (window as unknown as { hockey?: { setZoom?: (f: number) => void } }).hockey?.setZoom
  if (zoom) zoom(clampScale(p.textScale))
  else (root.style as unknown as { zoom: string }).zoom = String(clampScale(p.textScale)) // browser preview: CSS zoom
}

/** React: the current settings, re-read whenever they change. */
export function useA11y(): A11yPrefs {
  const [p, setP] = useState<A11yPrefs>(readA11y)
  useEffect(() => {
    const on = (): void => setP(readA11y())
    window.addEventListener(A11Y_EVENT, on)
    return () => window.removeEventListener(A11Y_EVENT, on)
  }, [])
  return p
}
