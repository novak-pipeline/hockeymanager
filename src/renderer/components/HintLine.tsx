/**
 * HINT LINE (EXCELLENCE B1.3, lib/hints.ts): the one-line contextual hint,
 * pinned under the real control it is about, the first time a player meets a
 * key screen. Never modal: the line takes no clicks except its own two
 * buttons. Silent for a player who just acts: it waits HINT_DWELL_MS, and any
 * click or key on the screen before then files it as seen without showing it.
 * Shown once, it goes for good on ×, on the player's next click anywhere, or
 * when he leaves the screen. Mounted once in the shell, beside the mentor card.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNav } from './NavContext'
import { HINT_DWELL_MS, hintState, markHintSeen, pickHint, setHintsEnabled, useHints, type HintDef } from '../lib/hints'
import { Icon } from './primitives'
import { Icons } from './icons'
import { t } from '../i18n'

function findAnchor(selectors: readonly string[] | undefined): HTMLElement | null {
  if (!selectors) return null
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (el.closest('.hint-line')) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return el
    }
  }
  return null
}

interface Placed { top: number; left: number; above: boolean; arrowLeft: number }

const WIDTH = 360

function place(anchor: HTMLElement | null): Placed {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (!anchor) return { top: 72, left: Math.max(8, vw / 2 - WIDTH / 2), above: false, arrowLeft: -1 }
  const r = anchor.getBoundingClientRect()
  const above = r.bottom + 70 > vh
  const left = Math.min(Math.max(8, r.left + r.width / 2 - WIDTH / 2), vw - WIDTH - 8)
  const arrowLeft = Math.min(Math.max(14, r.left + r.width / 2 - left), WIDTH - 14)
  return { top: above ? r.top - 10 : r.bottom + 10, left, above, arrowLeft }
}

export function HintLine(props: { hidden?: boolean }): JSX.Element | null {
  const nav = useNav()
  const st = useHints()
  const [hint, setHint] = useState<HintDef | null>(null)
  const [shown, setShown] = useState(false)
  const [pos, setPos] = useState<Placed | null>(null)
  const anchorRef = useRef<HTMLElement | null>(null)
  const screen = nav.screen as string

  // A new screen: look for its hint, wait a beat, and stay silent if the player acts.
  useEffect(() => {
    setHint(null); setShown(false); setPos(null)
    if (props.hidden || !st.enabled) return
    let cancelled = false
    let acted = false
    const onAct = (e: Event): void => {
      if ((e.target as HTMLElement | null)?.closest?.('.hint-line')) return
      acted = true
    }
    document.addEventListener('pointerdown', onAct, true)
    document.addEventListener('keydown', onAct, true)
    let started = Date.now()
    let candidate: HintDef | null = null
    const tick = (): void => {
      if (cancelled) return
      candidate = pickHint(screen, hintState(), (sels) => findAnchor(sels) !== null)
      if (acted) {
        // He knew what to do. File what this screen would have taught him.
        if (candidate) markHintSeen(candidate.id)
        return
      }
      // The mentor's note is teaching the same thing: let him read that first.
      if (candidate?.quietWhile && document.querySelector(candidate.quietWhile)) started = Date.now()
      else if (Date.now() - started >= HINT_DWELL_MS) {
        if (candidate) setHint(candidate)
        return
      }
      timer = window.setTimeout(tick, 300)
    }
    let timer = window.setTimeout(tick, 300)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('pointerdown', onAct, true)
      document.removeEventListener('keydown', onAct, true)
    }
    // Read the seen set live (hintState) rather than re-running on it: filing
    // a hint must not re-arm the screen. Only the screen and the switch do.
  }, [screen, props.hidden, st.enabled])

  // Showing: pin it to the control, mark it seen, and follow layout changes.
  useLayoutEffect(() => {
    if (!hint) return
    const anchor = findAnchor(hint.anchor)
    anchorRef.current = anchor
    anchor?.classList.add('hint-target')
    setPos(place(anchor))
    setShown(true)
    markHintSeen(hint.id)
    // Read it and act (on the target or anywhere else): the line goes.
    const onAct = (e: Event): void => {
      if ((e.target as HTMLElement | null)?.closest?.('.hint-line')) return
      setHint(null)
    }
    document.addEventListener('pointerdown', onAct, true)
    let raf = 0
    const follow = (): void => {
      const a = anchorRef.current
      if (a && !a.isConnected) { setHint(null); return }
      setPos(place(a))
      raf = window.setTimeout(follow, 250) as unknown as number
    }
    raf = window.setTimeout(follow, 250) as unknown as number
    return () => {
      window.clearTimeout(raf)
      document.removeEventListener('pointerdown', onAct, true)
      anchor?.classList.remove('hint-target')
    }
  }, [hint])

  if (!hint || !shown || !pos || props.hidden) return null
  return (
    <div
      className={`hint-line${pos.above ? ' is-above' : ''}`}
      role="note"
      data-hint={hint.id}
      style={{ top: pos.top, left: pos.left, width: WIDTH, ...(pos.above ? { transform: 'translateY(-100%)' } : {}) }}
    >
      {pos.arrowLeft >= 0 && <span className="hint-line-arrow" style={{ left: pos.arrowLeft }} aria-hidden />}
      <span className="hint-line-icon" aria-hidden><Icon size={14}><Icons.Sparkle /></Icon></span>
      <span className="hint-line-text">{t(hint.text)}</span>
      <button className="hint-line-x" aria-label={t('hints.dismiss')} title={t('hints.dismiss')} onClick={() => setHint(null)}>
        <Icon size={14}><Icons.Close /></Icon>
      </button>
      <button className="hint-line-off" onClick={() => { setHintsEnabled(false); setHint(null) }}>{t('hints.off')}</button>
    </div>
  )
}
