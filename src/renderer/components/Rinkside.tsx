/**
 * RINKSIDE — the front-end look the owner picked (docs/ui-mockups/rinkside-title.html):
 * an LED ticker, frosted-ice panels with skate scratches, rink-line geometry,
 * goal-light red for the one main call to action. Tokens and classes live in
 * rinkside.css; these are the React pieces any screen can adopt (panel, button,
 * heading, kicker, ticker, rink lines). Visual only: no data, no IPC.
 */
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import './rinkside.css'

/** Frosted-ice panel. `goal` adds the red goal-light rail on the left edge. */
export function RsPanel(props: {
  children: ReactNode
  goal?: boolean
  className?: string
  style?: CSSProperties
  as?: 'div' | 'section' | 'aside'
}): JSX.Element {
  const Tag = props.as ?? 'div'
  return (
    <Tag className={`rs-panel${props.goal ? ' rs-goal' : ''}${props.className ? ` ${props.className}` : ''}`} style={props.style}>
      {props.children}
    </Tag>
  )
}

/** Buttons: `primary` is the goal-light red main call; `ghost` the quiet one. */
export function RsButton(
  props: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'frost' }
): JSX.Element {
  const { variant = 'frost', className, ...rest } = props
  return <button {...rest} className={`rs-btn rs-btn-${variant}${className ? ` ${className}` : ''}`} />
}

/** Condensed sporty heading. */
export function RsHeading(props: { children: ReactNode; level?: 1 | 2 | 3; className?: string }): JSX.Element {
  const Tag = (`h${props.level ?? 2}`) as 'h1' | 'h2' | 'h3'
  return <Tag className={`rs-heading rs-h${props.level ?? 2}${props.className ? ` ${props.className}` : ''}`}>{props.children}</Tag>
}

/** Small letter-spaced label above a heading or value. */
export function RsKicker(props: { children: ReactNode; tone?: 'frost' | 'red'; className?: string }): JSX.Element {
  return <span className={`rs-kicker${props.tone === 'red' ? ' red' : ''}${props.className ? ` ${props.className}` : ''}`}>{props.children}</span>
}

/** The LED ribbon: a red tag and an amber dot-matrix crawl. Items scroll when
 *  they overflow (two copies for a seamless loop); reduced motion holds it still. */
export function LedTicker(props: { tag: string; items: string[]; label?: string }): JSX.Element | null {
  if (props.items.length === 0) return null
  const run = (copy: number): JSX.Element => (
    <span className="rs-ticker-run" aria-hidden={copy > 0 ? true : undefined}>
      {props.items.map((t, i) => (
        <span key={i} className="rs-ticker-item">
          {t}
          <span className="rs-ticker-sep" aria-hidden>|</span>
        </span>
      ))}
    </span>
  )
  // Seconds per item keeps the crawl at a readable, steady speed.
  const dur = Math.max(24, props.items.join(' ').length * 0.22)
  return (
    <div className="rs-ticker" role="marquee" aria-label={props.label ?? props.tag}>
      <span className="rs-ticker-tag">{props.tag}</span>
      <div className="rs-ticker-window">
        <div className="rs-ticker-track" style={{ animationDuration: `${dur}s` }}>
          {run(0)}
          {run(1)}
        </div>
      </div>
    </div>
  )
}

/** Rink-line geometry drawn over a backdrop: the goal line on the left, a blue
 *  line slicing through, a faceoff circle and the centre-ice arc. Decorative. */
export function RinkLines(props: { variant?: 'title' | 'flow' }): JSX.Element {
  if (props.variant === 'flow') {
    return (
      <svg className="rs-rinklines" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <g fill="none" strokeWidth="2">
          <line x1="1480" y1="0" x2="1380" y2="900" stroke="rgba(47,111,178,.22)" strokeWidth="6" />
          <line x1="60" y1="0" x2="60" y2="900" stroke="rgba(229,50,45,.18)" />
          <circle cx="1460" cy="900" r="240" stroke="rgba(159,196,221,.08)" />
          <circle cx="130" cy="120" r="150" stroke="rgba(229,50,45,.07)" />
        </g>
      </svg>
    )
  }
  return (
    <svg className="rs-rinklines" viewBox="0 0 1600 900" preserveAspectRatio="xMinYMid slice" aria-hidden>
      <g fill="none" strokeWidth="2">
        <line x1="700" y1="0" x2="560" y2="900" stroke="rgba(47,111,178,.35)" strokeWidth="6" />
        <line x1="95" y1="0" x2="95" y2="900" stroke="rgba(229,50,45,.25)" />
        <circle cx="420" cy="760" r="230" stroke="rgba(229,50,45,.14)" />
        <circle cx="420" cy="760" r="5" fill="rgba(229,50,45,.3)" stroke="none" />
        <path d="M 640 900 A 260 260 0 0 1 1120 900" stroke="rgba(159,196,221,.12)" />
      </g>
    </svg>
  )
}
