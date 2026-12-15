/**
 * The match's playback bar: a thin line with the night's events on it, revealed as they are watched, and one row of
 * controls under it. Everything on the line comes through `revealed()` and the game-clock axis (render2d/playback/
 * marks.ts): nothing ahead of the furthest point watched says anything. Presentational; MatchViewer owns the game.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { clockLabel, isMinor, MARK, pills, revealed, type PlaybackAxis, type PlaybackMark } from '../../../render2d/playback/marks'
import { Icon } from '../primitives'
import { Icons, type AppIcon } from '../icons'
import { MarkIcon } from './MarkIcon'
import { markText } from './markText'
import './playback.css'

export interface PlaybackBarProps {
  axis: PlaybackAxis
  marks: readonly PlaybackMark[]
  /** Where the picture is, and the furthest it has been (playback seconds). */
  at: number
  furthest: number
  playing: boolean
  ended: boolean
  /** A replay has the picture: the bar holds still. */
  locked: boolean
  names: Record<string, string>
  abbrs: { home: string; away: string }
  inks: { home: string; away: string }
  onToggle(): void
  onSeek(t: number): void
  /** Step by seconds; past the furthest point it skips ahead (and shows what it passed). */
  onSkip(seconds: number): void
  onFrame(dir: 1 | -1): void
  onLive(): void
  /** A range picked for a clip (null = not picking). */
  range: { from: number; to: number } | null
  onRange(r: { from: number; to: number }): void
  /** While a clip is being cut the bar is only these seconds, so its handles can be told apart. */
  zoom: { from: number; to: number } | null
  /** Right-hand controls, and the volume beside the play buttons. */
  volume: ReactNode
  speed: ReactNode
  right: ReactNode
}

const PILL_PX = 24
const MINOR_PX = 15

export function PlaybackBar(p: PlaybackBarProps): JSX.Element {
  const track = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(900)
  const [hover, setHover] = useState<{ x: number; marks: PlaybackMark[] } | null>(null)
  const [ghost, setGhost] = useState<number | null>(null)
  const drag = useRef<'seek' | 'from' | 'to' | null>(null)
  useEffect(() => {
    const el = track.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 900))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const seen = useMemo(() => revealed(p.marks, p.furthest), [p.marks, p.furthest])
  const z = p.zoom
  const xOf = (t: number): number => (z ? Math.max(0, Math.min(1, (Math.min(t, p.furthest) - z.from) / (z.to - z.from))) : p.axis.x(t, p.furthest))
  const tUnder = (x: number): number => (z ? Math.min(p.furthest, z.from + Math.max(0, Math.min(1, x)) * (z.to - z.from)) : p.axis.tAt(x, p.furthest))
  const rows = useMemo(() => {
    const on = z ? seen.filter((m) => m.t >= z.from && m.t <= z.to) : seen
    return {
      major: pills(on.filter((m) => !isMinor(m.kind)), xOf, PILL_PX / w),
      minor: pills(on.filter((m) => isMinor(m.kind)), xOf, MINOR_PX / w),
    }
    // (the axis only changes scale when overtime starts; the marks only when one is passed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen, w, p.axis, p.axis.total(p.furthest), z?.from, z?.to])

  const xAt = xOf(p.at)
  const xFar = xOf(p.furthest)
  const behind = p.furthest - p.at > 1.5 && !p.locked

  const tOf = (clientX: number): number => {
    const b = track.current!.getBoundingClientRect()
    return tUnder((clientX - b.left) / b.width)
  }
  const move = (clientX: number): void => {
    const t = tOf(clientX)
    if (drag.current === 'seek') p.onSeek(t)
    else if (drag.current && p.range) p.onRange(drag.current === 'from' ? { from: Math.min(t, p.range.to - 1.5), to: p.range.to } : { from: p.range.from, to: Math.max(t, p.range.from + 1.5) })
  }
  const start = (kind: 'seek' | 'from' | 'to') => (e: React.PointerEvent): void => {
    if (p.locked || e.button !== 0) return
    e.stopPropagation()
    drag.current = kind
    track.current!.setPointerCapture(e.pointerId)
    if (kind === 'seek') move(e.clientX)
  }
  const jump = (m: PlaybackMark): void => {
    if (!p.locked) p.onSeek(Math.max(0, m.t - MARK.leadS[m.kind]))
  }

  const pill = (minor: boolean) => (g: { x: number; marks: PlaybackMark[] }): JSX.Element => {
    const top = g.marks.find((m) => m.kind === 'goal') ?? g.marks[0]!
    const side = g.marks.every((m) => m.side === top.side) ? top.side : null
    const style = { left: `${g.x * 100}%`, ...(side ? { '--mk': p.inks[side] } : {}) } as CSSProperties
    const label = g.marks.map((m) => { const t = markText(m, p.names, p.abbrs); return `${t.title}, ${t.when}` }).join('; ')
    return (
      <button key={g.marks[0]!.id} type="button" className={`pb-mark${minor ? ' minor' : ''}${g.marks.length > 1 ? ' many' : ''} k-${top.kind}`} style={style}
        aria-label={`Go to ${label}`} disabled={p.locked}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => jump(g.marks[0]!)}
        onMouseEnter={() => setHover(g)} onMouseLeave={() => setHover((h) => (h === g ? null : h))}
        onFocus={() => setHover(g)} onBlur={() => setHover(null)}>
        <MarkIcon kind={top.kind} size={minor ? 13 : 14} />
        {g.marks.length > 1 && <span className="pb-count">{g.marks.length}</span>}
      </button>
    )
  }

  return (
    <div className={`pb${p.locked ? ' locked' : ''}${z ? ' zoom' : ''}`}>
      <div className="pb-rail">
        <div className="pb-row-major">{rows.major.map(pill(false))}</div>
        <div ref={track} className="pb-track" role="slider" tabIndex={0} aria-label="Game so far"
          aria-valuemin={0} aria-valuemax={Math.round(p.axis.clockAt(p.furthest))} aria-valuenow={Math.round(p.axis.clockAt(p.at))} aria-valuetext={clockLabel(p.axis.clockAt(p.at))}
          onPointerDown={start('seek')}
          onPointerMove={(e) => { setGhost((e.clientX - e.currentTarget.getBoundingClientRect().left) / w); if (drag.current) move(e.clientX) }}
          onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
          onPointerLeave={() => setGhost(null)}>
          <div className="pb-line" />
          <div className="pb-seen" style={{ width: `${xFar * 100}%` }} />
          <div className="pb-now" style={{ width: `${xAt * 100}%` }} />
          {p.range && (
            <div className="pb-range" style={{ left: `${xOf(p.range.from) * 100}%`, width: `${Math.max(0.4, (xOf(p.range.to) - xOf(p.range.from)) * 100)}%` }}>
              <i onPointerDown={start('from')} /><i onPointerDown={start('to')} />
            </div>
          )}
          <div className="pb-head" style={{ left: `${xAt * 100}%` }} />
          {ghost !== null && ghost >= 0 && ghost <= xFar && !drag.current && !hover && (
            <div className="pb-ghost" style={{ left: `${ghost * 100}%` }}>{clockLabel(p.axis.clockAt(tUnder(ghost)))}</div>
          )}
        </div>
        <div className="pb-row-minor">{rows.minor.map(pill(true))}</div>
        {hover && (
          <div className="pb-tip" style={{ left: `${Math.max(11, Math.min(89, hover.x * 100))}%` }} role="status">
            {hover.marks.map((m) => {
              const t = markText(m, p.names, p.abbrs)
              return (
                <div key={m.id}>
                  <span style={m.side ? { color: p.inks[m.side] } : undefined}><MarkIcon kind={m.kind} size={13} /></span>
                  <div><b>{t.title}</b>{t.detail && <small>{t.detail}</small>}</div>
                  <em>{t.when}</em>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="pb-controls">
        <button type="button" className="pb-btn pb-play" onClick={p.onToggle} title={p.playing ? 'Pause (Space)' : p.ended && !behind ? 'From the start (Space)' : 'Play (Space)'} aria-label={p.playing ? 'Pause' : 'Play'}>
          <Icon size={18}>{p.playing ? <Icons.Pause /> : p.ended && !behind ? <Icons.Restart /> : <Icons.Play />}</Icon>
        </button>
        {p.playing || p.locked ? (
          <>
            <BarButton icon={Icons.SkipBack} title="Back 10 seconds (J)" onClick={() => p.onSkip(-10)} disabled={p.locked} />
            <BarButton icon={Icons.SkipForward} title="Ahead 10 seconds (L)" onClick={() => p.onSkip(10)} disabled={p.locked || p.ended} />
          </>
        ) : (
          <>
            <BarButton icon={Icons.ChevronLeft} title="One frame back (,)" onClick={() => p.onFrame(-1)} />
            <BarButton icon={Icons.ChevronRight} title="One frame on (.)" onClick={() => p.onFrame(1)} disabled={p.ended} />
          </>
        )}
        {p.volume}
        <span className="pb-time"><b>{clockLabel(p.axis.clockAt(p.at))}</b> / {clockLabel(p.axis.total(p.furthest))}</span>
        {behind && <button type="button" className="pb-live" onClick={p.onLive} title="Back to the furthest point you have watched">Back to live</button>}
        <span className="pb-gap" />
        {p.speed}
        {p.right}
      </div>
    </div>
  )
}

export function BarButton({ icon: I, title, onClick, active, disabled, label }: { icon: AppIcon; title: string; onClick(): void; active?: boolean; disabled?: boolean; label?: string }): JSX.Element {
  return (
    <button type="button" className={`pb-btn${active ? ' on' : ''}${label ? ' wide' : ''}`} title={title} aria-label={label ?? title} aria-pressed={active} onClick={onClick} disabled={disabled}>
      <Icon size={16}><I /></Icon>{label && <span>{label}</span>}
    </button>
  )
}

/** A bar button that opens a panel above it. Closes on Esc, and on a click outside unless `sticky` (the clip panel: its handles are on the bar). */
export function BarMenu({ icon: I, title, label, children, wide, sticky, open, onOpen }: { icon: AppIcon; title: string; label?: string; children: ReactNode; wide?: boolean; sticky?: boolean; open: boolean; onOpen(open: boolean): void }): JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent): void => { if (!sticky && !root.current?.contains(e.target as Node)) onOpen(false) }
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onOpen(false) } }
    window.addEventListener('pointerdown', out, true)
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('keydown', esc, true) }
  }, [open, onOpen, sticky])
  return (
    <div className="pb-menu" ref={root}>
      <button type="button" className={`pb-btn${open ? ' on' : ''}${label ? ' wide' : ''}`} title={title} aria-label={label ?? title} aria-expanded={open} onClick={() => onOpen(!open)}>
        <Icon size={16}><I /></Icon>{label && <span>{label}</span>}
      </button>
      {open && <div className={`pb-pop${wide ? ' wide' : ''}`} role="dialog" aria-label={label ?? title}>{children}</div>}
    </div>
  )
}

/** A row of choices in a panel. */
export function BarChoice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: ReadonlyArray<{ id: T; label: string; hint?: string }>; onPick(v: T): void }): JSX.Element {
  return (
    <div className="pb-choice">
      <span>{label}</span>
      <div role="group" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.id)} type="button" className={o.id === value ? 'on' : ''} aria-pressed={o.id === value} title={o.hint} onClick={() => onPick(o.id)}>{o.label}</button>
        ))}
      </div>
    </div>
  )
}
