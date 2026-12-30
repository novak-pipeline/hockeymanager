import { useEffect, useRef, useState } from 'react'
import type { PlayerGameLogEntry } from '../../engine/career/views'
import { useNav } from './NavContext'
import { Panel } from './ui'
import { fmtToi } from './format'
import { readRecentForm, svPctText, type FormTrend } from './recentForm'

/**
 * Recent Form: his last games as a small line chart. Skaters chart the sim's
 * match rating per game (0–10) with goal / assist markers; goalies chart
 * save% per game. A faint line marks his season average; the dashed line is
 * a 3-game rolling mean. Hover a game for the line, click it for the box
 * score when it is still on file. Hidden under three games (no empty cards).
 */
const W_DEFAULT = 560
const H_MIN = 150
const H_MAX = 300
const PAD_L = 34
const PAD_R = 10
const PAD_T = 12
const PAD_B = 22

const TREND_STYLE: Record<FormTrend, { label: string; color: string }> = {
  hot: { label: 'Hot', color: 'var(--success)' },
  cold: { label: 'Cold', color: 'var(--danger)' },
  steady: { label: 'Steady', color: 'var(--muted)' },
}

function shortDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function gameLine(g: PlayerGameLogEntry, isGoalie: boolean): string {
  const res = g.gf > g.ga ? 'W' : 'L'
  const head = `${shortDate(g.date)} · ${g.home ? 'vs' : '@'} ${g.opponentAbbr} · ${res} ${g.gf}–${g.ga}`
  if (isGoalie) {
    return `${head} · ${g.saves}/${g.shotsAgainst} saves (${svPctText(g.shotsAgainst > 0 ? g.saves / g.shotsAgainst : 0)}) · ${fmtToi(g.toi)}`
  }
  const pm = g.plusMinus > 0 ? `+${g.plusMinus}` : g.plusMinus < 0 ? `${g.plusMinus}` : '±0'
  return `${head} · ${g.goals}G ${g.assists}A · ${pm} · ${fmtToi(g.toi)} · rated ${g.rating.toFixed(1)}`
}

export function RecentFormCard(props: {
  games: PlayerGameLogEntry[] | undefined
  isGoalie: boolean
  /** Season Avr (skaters) or season SV% (goalies). */
  seasonRef: number | undefined
  className?: string
}): JSX.Element | null {
  const nav = useNav()
  const [hover, setHover] = useState<number | null>(null)
  // Draw at the real pixel width so markers and labels keep their size at any column width.
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(W_DEFAULT)
  const [H, setH] = useState(H_MIN)
  useEffect(() => {
    const el = box.current
    if (!el) return
    // The plot fills whatever height its card is given: a stretched last card in
    // a column grows the chart instead of leaving a blank band under it.
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.clientWidth)
      if (w > 0) setW(w)
      setH(Math.max(H_MIN, Math.min(H_MAX, Math.round(el.clientHeight))))
    })
    ro.observe(el)
    return () => ro.disconnect()
  })
  const read = readRecentForm(props.games, props.isGoalie, props.seasonRef)
  if (!read) return null
  const { points, reference } = read
  const isG = props.isGoalie

  const vals = points.flatMap((p) => [p.value, p.rolling])
  if (reference !== undefined) vals.push(reference)
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  if (isG) { lo = Math.max(0.7, lo - 0.02); hi = Math.min(1, hi + 0.01) } else { lo = Math.max(0, lo - 0.5); hi = Math.min(10, hi + 0.5) }
  if (hi - lo < 1e-6) hi = lo + 1
  const n = points.length
  const x = (i: number): number => PAD_L + (n > 1 ? (i * (W - PAD_L - PAD_R)) / (n - 1) : (W - PAD_L - PAD_R) / 2)
  const y = (v: number): number => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B)
  const path = (key: 'value' | 'rolling'): string =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ')
  // Opponent labels need ~40px each; thin them out (keeping the latest game) when tight.
  const step = n > 1 ? (W - PAD_L - PAD_R) / (n - 1) : W
  const labelEvery = step >= 40 ? 1 : step >= 20 ? 2 : 3
  const fmtAxis =(v: number): string => (isG ? svPctText(v) : v.toFixed(1))
  const ts = TREND_STYLE[read.trend]
  const shown = hover !== null ? points[hover] : points[n - 1]

  return (
    <Panel title="Recent Form" className={props.className ? `pp-form ${props.className}` : 'pp-form'}>
      <div className="pp-form-head">
        <span className="pp-form-trend" style={{ color: ts.color, borderColor: ts.color }}>{ts.label}</span>
        <span className="small">{read.line}</span>
        <span className="muted small pp-form-key">
          {isG ? 'SV% per game' : 'Match rating'} · <span className="pp-form-key-dash">- -</span> 3-game avg
          {reference !== undefined && <> · <span className="pp-form-key-ref">—</span> season {fmtAxis(reference)}</>}
        </span>
      </div>
      <div ref={box} className="pp-form-plot">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="pp-form-chart" role="img"
        aria-label={`${isG ? 'Save percentage' : 'Match rating'} over his last ${n} games. ${ts.label}. ${read.line}.`}
        onMouseLeave={() => setHover(null)}>
        {/* axis labels */}
        <text x={PAD_L - 6} y={y(hi) + 4} textAnchor="end" className="pp-form-axis">{fmtAxis(hi)}</text>
        <text x={PAD_L - 6} y={y(lo) + 4} textAnchor="end" className="pp-form-axis">{fmtAxis(lo)}</text>
        <line x1={PAD_L} x2={W - PAD_R} y1={y(lo)} y2={y(lo)} stroke="var(--line)" strokeWidth={1} />
        {reference !== undefined && (
          <line x1={PAD_L} x2={W - PAD_R} y1={y(reference)} y2={y(reference)} stroke="var(--muted)" strokeOpacity={0.45} strokeWidth={1} />
        )}
        <path d={path('rolling')} fill="none" stroke="var(--muted)" strokeWidth={1.4} strokeDasharray="4 4" />
        <path d={path('value')} fill="none" stroke="rgb(var(--accent-rgb))" strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => {
          const g = p.game
          const scored = !isG && g.goals > 0
          const assisted = !isG && !scored && g.assists > 0
          const shutout = isG && g.goalsAgainst === 0 && g.toi > 3300 // (the whole game: a man who came in for ten minutes has none)
          const r = scored ? 5.5 : assisted ? 4.5 : 3.2
          const fill = scored || shutout ? 'var(--accent2, #f5b301)' : assisted ? 'var(--bg1)' : 'rgb(var(--accent-rgb))'
          const stroke = scored || shutout ? 'var(--accent2, #f5b301)' : 'rgb(var(--accent-rgb))'
          const clickable = g.hasBoxScore === true
          return (
            <g key={g.gameId}>
              {hover === i && <line x1={x(i)} x2={x(i)} y1={PAD_T} y2={H - PAD_B} stroke="var(--line)" />}
              <circle cx={x(i)} cy={y(p.value)} r={r} fill={fill} stroke={stroke} strokeWidth={1.6} />
              {scored && g.goals > 1 && (
                <text x={x(i)} y={y(p.value) - 9} textAnchor="middle" className="pp-form-goals">{g.goals}G</text>
              )}
              {(labelEvery === 1 || (n - 1 - i) % labelEvery === 0 || hover === i) && (
                <text x={x(i)} y={H - 6} textAnchor="middle" className="pp-form-axis">{g.home ? '' : '@'}{g.opponentAbbr}</text>
              )}
              {/* generous hit area */}
              <rect
                x={x(i) - (W - PAD_L - PAD_R) / Math.max(1, n - 1) / 2} y={0}
                width={(W - PAD_L - PAD_R) / Math.max(1, n - 1)} height={H}
                fill="transparent"
                style={{ cursor: clickable ? 'pointer' : 'default' }}
                onMouseEnter={() => setHover(i)}
                onClick={() => { if (clickable) nav.navigate('matchcenter', { gameId: g.gameId }) }}
              >
                <title>{gameLine(g, isG)}{clickable ? ' · click for the box score' : ''}</title>
              </rect>
            </g>
          )
        })}
      </svg>
      </div>
      {shown && (
        <div className="pp-form-detail small">
          {gameLine(shown.game, isG)}
          {shown.game.hasBoxScore && (
            <button type="button" className="btn btn-ghost btn-sm pp-form-box"
              onClick={() => nav.navigate('matchcenter', { gameId: shown.game.gameId })}>Box score</button>
          )}
        </div>
      )}
    </Panel>
  )
}
