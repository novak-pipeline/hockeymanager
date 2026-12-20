/**
 * MENU KIT — the shared pieces of the front end (title, new career, load,
 * settings-from-title): scene backdrop, club crest, keyboard/controller-style
 * focus navigation, key hints and the loading card. Styles in menus.css on the
 * Rinkside tokens (rinkside.css; shared pieces in Rinkside.tsx).
 */
import { usePadActive } from '../hooks/useGamepadNav'
import { padGlyph } from '../lib/padNav'
import type { ClubIdentity } from '@domain/clubIdentity'
import { IdentityCrest } from './ClubArt'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { getScene } from '../lib/mods'
import { teamLogoUrl } from './Crest'
import { RinkLines } from './Rinkside'
import { t } from '../i18n'
import './rinkside.css'
import './menus.css'

/** The scene backdrop, or null when the bridge/art isn't there. */
export function useSceneArt(name: string): string | null {
  const [art, setArt] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void getScene(name).then((url) => { if (alive) setArt(url) })
    return () => { alive = false }
  }, [name])
  return art
}

/** Full-bleed scene art with a slow drift, a scrim and a designed fallback
 *  (ice-white rink lines on deep navy) when the art is not installed. */
export function MenuBackdrop(props: {
  scene: string
  /** 'hero' leaves the photograph readable on the right; 'work' dims it to atmosphere. */
  tone: 'hero' | 'work'
  focus?: string
}): JSX.Element {
  const art = useSceneArt(props.scene)
  return (
    <div className={`mk-backdrop mk-${props.tone}`} aria-hidden>
      <div className="mk-fallback">
        <span className="mk-fb-line red" />
        <span className="mk-fb-line blue l" />
        <span className="mk-fb-line blue r" />
        <span className="mk-fb-circle" />
      </div>
      {art && (
        <div
          key={art}
          className="mk-art"
          style={{ backgroundImage: `url(${art})`, ...(props.focus ? { backgroundPosition: props.focus } : {}) }}
        />
      )}
      <div className="mk-scrim" />
      {props.tone === 'work' && <RinkLines variant="flow" />}
      <div className="mk-grain" />
    </div>
  )
}

/* ── crest ── */

function hex(c: number): string {
  return `#${(c >>> 0).toString(16).padStart(6, '0').slice(-6)}`
}
function lum(c: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/** A club crest: the mod logo when a logo pack has one, else a shield in the
 *  club's colours with its abbreviation. */
export function ClubCrest(props: {
  name?: string | undefined
  abbr: string
  colors?: { primary: number; secondary: number; tertiary?: number | undefined } | undefined
  size: number
  className?: string
  /** The club's identity spec: draws its generated crest instead of the stock shield. */
  identity?: ClubIdentity | undefined
}): JSX.Element {
  const [logo, setLogo] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setLogo(null)
    if (props.name) void teamLogoUrl(props.name).then((u) => { if (alive) setLogo(u) }).catch(() => {})
    return () => { alive = false }
  }, [props.name])
  const cls = `mk-crest${props.className ? ` ${props.className}` : ''}`
  if (logo) {
    return (
      <span className={cls} style={{ width: props.size, height: props.size }}>
        <img src={logo} alt="" />
      </span>
    )
  }
  if (props.identity && props.colors) {
    return (
      <span className={cls} style={{ width: props.size, height: props.size }}>
        <IdentityCrest identity={props.identity} palette={props.colors} abbr={props.abbr || ''} size={props.size} />
      </span>
    )
  }
  const p = props.colors?.primary ?? 0x2a3140
  const s = props.colors?.secondary ?? 0x8b93a3
  const ink = Math.abs(lum(p) - lum(s)) < 0.22 ? (lum(p) < 0.5 ? '#ffffff' : '#10131a') : hex(s)
  const fs = props.abbr.length > 3 ? 13 : props.abbr.length === 3 ? 16 : 19
  return (
    <span className={cls} style={{ width: props.size, height: props.size }}>
      <svg viewBox="0 0 64 64" width={props.size} height={props.size} role="img" aria-label={props.abbr}>
        <path d="M32 3 L57 11 V30 C57 45 46 55 32 61 C18 55 7 45 7 30 V11 Z" fill={hex(s)} />
        <path d="M32 7.5 L53 14.2 V30 C53 42.6 43.7 51.3 32 56.6 C20.3 51.3 11 42.6 11 30 V14.2 Z" fill={hex(p)} />
        <path d="M11 38 H53" stroke={hex(s)} strokeOpacity="0.55" strokeWidth="2.2" />
        <text
          x="32" y="33" textAnchor="middle" dominantBaseline="middle"
          fontFamily="Inter, 'Segoe UI', sans-serif" fontWeight="900" fontSize={fs}
          letterSpacing="0.5" fill={ink}
        >
          {props.abbr}
        </text>
      </svg>
    </span>
  )
}

/** CSS variables carrying a club's colour into a panel (wash, rules, chips). */
export function clubVars(colors?: { primary: number; secondary: number }): CSSProperties {
  if (!colors) return {}
  const p = colors.primary
  // Lift very dark primaries so the wash still reads on a near-black panel.
  const lift = lum(p) < 0.12 ? colors.secondary : p
  const r = (lift >> 16) & 255, g = (lift >> 8) & 255, b = lift & 255
  return { ['--club-rgb' as string]: `${r}, ${g}, ${b}` } as CSSProperties
}

/* ── keyboard / controller navigation ── */

const NAV_SELECTOR = '[data-nav]:not(:disabled)'

function isTyping(el: Element | null): boolean {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')
}

/** Spatial focus movement inside `root`: arrow keys move to the nearest
 *  [data-nav] element in that direction (lists and grids alike), Home/End
 *  jump to the ends, Enter/Space click (native on buttons), Esc calls onBack.
 *  `autoFocus` focuses the first [data-nav-default] (or first item) on mount. */
export function useMenuNav(
  root: RefObject<HTMLElement>,
  opts: { onBack?: (() => void) | undefined; enabled?: boolean; autoFocusKey?: unknown } = {}
): void {
  const back = useRef(opts.onBack)
  back.current = opts.onBack
  const enabled = opts.enabled !== false

  useEffect(() => {
    if (!enabled) return
    const el = root.current
    if (!el) return
    const items = Array.from(el.querySelectorAll<HTMLElement>(NAV_SELECTOR))
    if (el.contains(document.activeElement) && document.activeElement !== document.body) return
    const first = el.querySelector<HTMLElement>(`[data-nav-default]:not(:disabled)`) ?? items[0]
    first?.focus({ preventScroll: true })
  }, [root, enabled, opts.autoFocusKey])

  useEffect(() => {
    if (!enabled) return
    function onKey(e: KeyboardEvent): void {
      const el = root.current
      if (!el || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const active = document.activeElement as HTMLElement | null
      // Never steal keys from a control outside this menu, or from a slider.
      if (active && active !== document.body && !el.contains(active)) return
      if (active instanceof HTMLInputElement && active.type === 'range') return
      if (e.key === 'Escape') {
        if (isTyping(active) && active && (active as HTMLInputElement).value) return
        if (back.current) { e.preventDefault(); back.current() }
        return
      }
      const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down'
        : e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right'
        : e.key === 'Home' ? 'home' : e.key === 'End' ? 'end' : null
      if (!dir) return
      if (isTyping(active) && dir !== 'down' && dir !== 'up') return
      const items = Array.from(el.querySelectorAll<HTMLElement>(NAV_SELECTOR)).filter((n) => n.offsetParent !== null)
      if (items.length === 0) return
      e.preventDefault()
      if (dir === 'home') { items[0]!.focus(); return }
      if (dir === 'end') { items[items.length - 1]!.focus(); return }
      const cur = active && items.includes(active) ? active : null
      if (!cur) { items[0]!.focus(); return }
      const a = cur.getBoundingClientRect()
      const ax = a.left + a.width / 2, ay = a.top + a.height / 2
      let best: HTMLElement | null = null
      let bestScore = Infinity
      for (const n of items) {
        if (n === cur) continue
        const b = n.getBoundingClientRect()
        const bx = b.left + b.width / 2, by = b.top + b.height / 2
        const dx = bx - ax, dy = by - ay
        let main: number, cross: number
        if (dir === 'up') { if (b.bottom > a.top + 2) continue; main = -dy; cross = Math.abs(dx) }
        else if (dir === 'down') { if (b.top < a.bottom - 2) continue; main = dy; cross = Math.abs(dx) }
        else if (dir === 'left') { if (b.right > a.left + 2) continue; main = -dx; cross = Math.abs(dy) }
        else { if (b.left < a.right - 2) continue; main = dx; cross = Math.abs(dy) }
        const score = main + cross * 2.5
        if (score < bestScore) { bestScore = score; best = n }
      }
      if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [root, enabled])
}

/** The key legend along the bottom edge, like a console front end. */
export function KeyHints(props: { hints: Array<[string, string]> }): JSX.Element {
  // With a controller in hand (docs/STEAM-DECK.md) the legend shows its buttons, not keys.
  const pad = usePadActive()
  return (
    <div className="mk-hints" aria-hidden>
      {props.hints.map(([k, label]) => (
        <span key={label} className="mk-hint">
          <kbd className={pad ? 'pad' : undefined}>{pad ? padGlyph(k) : k}</kbd>
          {label}
        </span>
      ))}
    </div>
  )
}

/** The game's wordmark. */
export function Wordmark(props: { size: 'hero' | 'small' }): JSX.Element {
  return (
    <div className={`mk-wordmark ${props.size}`}>
      <span className="mk-wm-show">DYNASTY</span>
      {props.size === 'hero' && (
        <span className="mk-wm-rule" aria-hidden>
          <i className="b" /><i className="r" /><i className="b" />
        </span>
      )}
      {props.size === 'hero' && <span className="mk-wm-sub">Hockey Manager</span>}
    </div>
  )
}

/** Step markers for the new-career flow. */
export function Steps(props: { current: 1 | 2 | 3 }): JSX.Element {
  const steps = [t('steps.world'), t('steps.club'), t('steps.contract')]
  return (
    <ol className="mk-steps" aria-label={t('steps.aria', { n: props.current })}>
      {steps.map((s, i) => {
        const n = i + 1
        const state = n < props.current ? 'done' : n === props.current ? 'now' : 'next'
        return (
          <li key={s} className={`mk-step ${state}`}>
            <span className="mk-step-n">{n}</span>
            <span className="mk-step-label">{s}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Full-screen loading card for the slow hops (building a world, taking a
 *  job, opening a save). Fades in fast; the bar sweeps until the work lands. */
export function MenuLoading(props: {
  title: string
  detail: string
  crest?: ReactNode
}): JSX.Element {
  return (
    <div className="mk-loading" role="status" aria-live="polite">
      <div className="mk-loading-card">
        {props.crest ?? <Wordmark size="small" />}
        <div className="mk-loading-title">{props.title}</div>
        <div className="mk-loading-bar"><i /></div>
        <div className="mk-loading-detail">{props.detail}</div>
      </div>
    </div>
  )
}

/** Settings opened from the title: the same backdrop, a framed panel, Esc back. */
export function MenuSettingsFrame(props: { onBack: () => void; children: ReactNode }): JSX.Element {
  const tabsRef = useRef<HTMLElement>(null)
  useMenuNav(tabsRef)
  const back = useRef(props.onBack)
  back.current = props.onBack
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const a = document.activeElement
      if (isTyping(a) && (a as HTMLInputElement).value) return
      e.preventDefault()
      back.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="menu-root menu-flow menu-settings">
      <MenuBackdrop scene="fe-rafters" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack}>
          <span aria-hidden>←</span> {t('common.mainMenu')}
        </button>
        <h1 className="ms-title">{t('screen.settings')}</h1>
        <span className="nc-top-spacer" />
      </header>
      <main className="ms-panel mk-enter d1" ref={tabsRef}>{props.children}</main>
      <footer className="nc-bar slim">
        <KeyHints hints={[['←→', t('keys.section')], ['Esc', t('common.mainMenu')]]} />
      </footer>
    </div>
  )
}
