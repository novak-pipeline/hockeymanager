/**
 * HelpTip: a hover / focus tooltip for a rating name (what the attribute does, what moves it; lib/ratingHelp.ts).
 * The trigger is focusable, so Tab and the controller reach it too; the card is portalled to the body and kept
 * inside the window. An optional link opens the GM encyclopedia on a topic.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { RatingHelp } from '../lib/ratingHelp'

export function HelpTip(props: { help: RatingHelp | null; children: ReactNode; extra?: string; className?: string }): JSX.Element {
  const [box, setBox] = useState<{ x: number; y: number } | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId()
  const show = useCallback((): void => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setBox({ x: r.left, y: r.bottom + 6 })
  }, [])
  const hide = useCallback((): void => setBox(null), [])
  useEffect(() => {
    if (!box) return
    const onScroll = (): void => setBox(null)
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [box])
  if (!props.help) return <span className={props.className}>{props.children}</span>
  const h = props.help
  return (
    <span
      ref={ref}
      className={`helptip-trigger${props.className ? ` ${props.className}` : ''}`}
      tabIndex={0}
      aria-describedby={box ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {props.children}
      {box && createPortal(
        <div id={id} role="tooltip" className="helptip-card" style={clampToWindow(box)}>
          <div className="helptip-title">{h.title}</div>
          <div className="helptip-what">{h.what}</div>
          {h.moves.length > 0 && (
            <ul className="helptip-moves">{h.moves.map((m, i) => <li key={i}>{m}</li>)}</ul>
          )}
          {props.extra && <div className="helptip-extra">{props.extra}</div>}
        </div>,
        document.body,
      )}
    </span>
  )
}

const CARD_W = 300
const CARD_H = 190

function clampToWindow(p: { x: number; y: number }): React.CSSProperties {
  const w = window.innerWidth
  const h = window.innerHeight
  const x = Math.max(8, Math.min(p.x, w - CARD_W - 8))
  // Below the name when it fits, above it otherwise.
  const y = p.y + CARD_H > h - 8 ? Math.max(8, p.y - CARD_H - 30) : p.y
  return { left: x, top: y, width: CARD_W }
}
