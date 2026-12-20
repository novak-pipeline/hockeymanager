/**
 * The career's global keyboard shortcuts (lib/shortcuts.ts GLOBAL_SHORTCUTS): the "?" overlay, F1 for the GM
 * encyclopedia, Ctrl+S, Alt+Left, [ ] and { } (the pad's LB/RB and LT/RT), and the go-to letters. Space, O, Ctrl+K
 * and Esc keep their own handlers. Nothing fires while typing in a field or under an open dialog; while a game is
 * being watched only "?" works (it lists the match keys).
 */
import { useEffect } from 'react'
import { matchShortcut, LETTER_KEYS_OWNED_BY } from '../lib/shortcuts'
import { back, clickRel, scope } from './useGamepadNav'
import type { NavApi } from '../components/NavContext'

export function useShortcuts(opts: {
  nav: NavApi
  watched: boolean
  officeOpen: boolean
  overlayOpen: boolean
  setOverlay: (open: boolean) => void
  onSave: () => void
}): void {
  const { nav, watched, officeOpen, overlayOpen, setOverlay, onSave } = opts
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || e.defaultPrevented) return
      const el = e.target as HTMLElement | null
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return
      const s = matchShortcut(e)
      if (!s || s.action.kind === 'builtin') return
      if (s.action.kind === 'help') {
        e.preventDefault()
        setOverlay(!overlayOpen)
        return
      }
      if (watched || officeOpen || overlayOpen) return
      if (scope() !== document.body) return // a dialog is open: its keys only
      const a = s.action
      if (a.kind === 'go' && LETTER_KEYS_OWNED_BY.includes(nav.screen)) return
      e.preventDefault()
      switch (a.kind) {
        case 'encyclopedia': nav.navigate('encyclopedia', {}); break
        case 'save': onSave(); break
        case 'back': if (nav.canGoBack) nav.goBack(); else back(); break
        case 'tab': clickRel('.subtabbar .subtab:not([disabled])', '.active', a.step); break
        case 'side': clickRel('.sidebar-item', '.active', a.step); break
        case 'go': if (nav.screen !== a.screen) nav.navigate(a.screen); break
        default: break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nav, watched, officeOpen, overlayOpen, setOverlay, onSave])
}
