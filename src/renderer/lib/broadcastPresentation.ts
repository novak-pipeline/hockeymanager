/**
 * broadcastPresentation.ts — the watched game's broadcast-package setting
 * (full / compact / off), stored in localStorage. Split out of the removed
 * commentary-audio module (voices were removed 2026-12-13); the storage key is
 * unchanged so a GM's existing choice carries over.
 */

const LS_PRESENTATION = 'hockey.broadcast.presentation'

export type PresentationSetting = 'full' | 'compact' | 'off'

export function readPresentation(): PresentationSetting {
  try {
    const v = localStorage.getItem(LS_PRESENTATION)
    if (v === 'full' || v === 'compact' || v === 'off') return v
  } catch { /* ignore */ }
  return 'full'
}

export function writePresentation(v: PresentationSetting): void {
  try { localStorage.setItem(LS_PRESENTATION, v) } catch { /* ignore */ }
}
