/**
 * The charts of Stories in the numbers (docs/STORIES-IN-NUMBERS-DESIGN.md), one component per shape: a countdown
 * whose list reshuffles as the measure gets better, a scatter with the outliers named, expected against actual, a
 * scoring pace and where it lands, a trade season by season, a club's points against its play, two men on the same
 * rows. One lit subject, everybody else faint; names open the player; motion is short and stops for reduced motion.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClubColors, NumbersFinding } from '../../../worker/protocol'
import { chartInk } from '../../lib/clubAccent'
import { placeScatterNames } from '../../lib/scatterNames'
import { useStill } from '../meeting/Reveal'
import { useNameIndex } from '../Linkify'
import { PlayerLink, TeamLink, useNav } from '../NavContext'
import './numbers.css'

type Chart = NumbersFinding['chart']
type Of<K extends Chart['kind']> = Extract<Chart, { kind: K }>
interface Common { colors: ClubColors; /** No links: the card is a page of its own (Season Wrapped). */ plain: boolean; still: boolean; height: number; play: boolean }

const seasonName = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, '0')}`

/** The width it was given, so text is drawn at its real size at every size. */
function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = (): void => setW(Math.round(el.clientWidth))
    read()
    const ob = new ResizeObserver(read)
    ob.observe(el)
    return () => ob.disconnect()
  }, [])
  return [ref, w]
}

function Who(props: { id: string; name: string; club?: boolean; plain: boolean }): JSX.Element {
  if (props.plain) return <span>{props.name}</span>
  return props.club ? <TeamLink teamId={props.id} name={props.name} /> : <PlayerLink playerId={props.id} name={props.name} />
}

/* ── countdown: the versions reshuffle the list ── */

function Countdown({ c, ...o }: { c: Of<'countdown'> } & Common): JSX.Element {
  const last = c.versions.length - 1
  const [v, setV] = useState(o.play && !o.still ? 0 : last)
  const touched = useRef(false)
  useEffect(() => {
    if (!o.play || o.still || touched.current || v >= last) return
    const id = setTimeout(() => setV(v + 1), 1900)
    return () => clearTimeout(id)
  }, [v, o.play, o.still, last])
  const ver = c.versions[v]!
  // Everybody who appears in any version keeps one row, so he slides instead of blinking.
  const all = useMemo(() => {
    const m = new Map<string, { name: string; teamId?: string }>()
    for (const x of c.versions) for (const r of x.rows) if (!m.has(r.id)) m.set(r.id, { name: r.name, ...(r.teamId ? { teamId: r.teamId } : {}) })
    return [...m]
  }, [c])
  const hi = Math.max(...ver.rows.map((r) => Math.abs(r.value)), 0.001)
  const lo = Math.min(...ver.rows.map((r) => Math.abs(r.value)))
  // A save percentage runs from .915 to .931: start the bars near the bottom of the list or they all look alike.
  const floor = c.signed && v === last ? 0 : lo > hi * 0.8 ? lo - (hi - lo) * 0.6 : 0
  const step = 42
  return (
    <div className="nm-count">
      {last > 0 && <div className="nm-steps" role="tablist" aria-label="How the measure was built">
        {c.versions.map((x, i) => (
          <button key={x.name} type="button" role="tab" aria-selected={i === v} className={`nm-step${i === v ? ' is-on' : ''}${i < v ? ' is-past' : ''}`}
            onClick={(e) => { e.stopPropagation(); touched.current = true; setV(i) }}>
            <b>{i + 1}</b><span>{x.name}</span>
          </button>
        ))}
      </div>}
      {last === 0 && <p className="nm-flaw is-final" style={{ marginTop: 0 }}>{ver.name}</p>}
      <div className="nm-rows" style={{ height: Math.min(5, last === 0 ? all.length : 5) * step }}>
        {all.map(([id, who]) => {
          const at = ver.rows.findIndex((r) => r.id === id)
          const r = ver.rows[at]
          const lit = c.lit.includes(id)
          const w = r ? Math.max(3, ((Math.abs(r.value) - floor) / (hi - floor || 1)) * 100) : 0
          return (
            <div key={id} className={`nm-row${lit ? ' is-lit' : ''}`} aria-hidden={!r} style={{ transform: `translateY(${(at < 0 ? 5 : at) * step}px)`, opacity: r ? 1 : 0, pointerEvents: r ? 'auto' : 'none', ['--nm-club' as string]: chartInk(who.teamId ? o.colors[who.teamId] : undefined) }}>
              <span className="nm-rank">{at < 0 ? '' : at + 1}</span>
              <span className="nm-name"><Who id={id} name={who.name} plain={o.plain || !!c.plain} club={who.teamId === id} /> {!c.plain && who.teamId && who.teamId !== id && <em>{o.colors[who.teamId]?.abbr}</em>}</span>
              <span className="nm-bar"><i style={{ width: `${w}%` }} /></span>
              <span className="nm-val">{r?.text}</span>
              <span className="nm-sub">{r?.sub}</span>
            </div>
          )
        })}
      </div>
      {last > 0 && <p className={`nm-flaw${ver.flaw ? '' : ' is-final'}`}>{ver.flaw ? <><b>The catch:</b> {ver.flaw}</> : <>This is the list that counts.</>}</p>}
    </div>
  )
}

/* ── scatter: the crowd faint, the outliers named ── */

const axisText = (n: number, f: 'pct' | 'money' | 'n'): string => (f === 'pct' ? `${Math.round(n)}%` : f === 'money' ? `$${Math.round(n * 10) / 10}M` : `${Math.round(n)}`)
function niceTicks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / n
  const mag = 10 ** Math.floor(Math.log10(raw || 1))
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t * 1000) / 1000)
  return out
}

function Scatter({ c, ...o }: { c: Of<'scatter'> } & Common): JSX.Element {
  const [ref, w] = useWidth()
  const nav = useNavMaybe(o.plain)
  const names = useIdNames(!o.plain && c.subject === 'player')
  const [hover, setHover] = useState<string | null>(null)
  const h = Math.max(200, Math.min(o.height, w * 0.72))
  const m = { l: 44, r: 14, t: 36, b: 38 }
  const span = (i: 1 | 2): [number, number] => {
    const xs = c.dots.map((d) => d[i]); const lo = Math.min(...xs); const hi = Math.max(...xs); const pad = (hi - lo || 1) * 0.07
    return [i === 1 && c.fmt.x === 'n' || i === 2 && c.fmt.y === 'n' ? Math.max(0, lo - pad) : lo - pad, hi + pad]
  }
  const [x0, x1] = span(1); const [y0, y1] = span(2)
  const px = (x: number): number => m.l + ((x - x0) / (x1 - x0)) * (w - m.l - m.r)
  const py = (y: number): number => h - m.b - ((y - y0) / (y1 - y0)) * (h - m.t - m.b)
  const [a, b] = c.line
  // The line, cut where it leaves the box.
  const ends = [x0, x1].map((x) => { const y = a + b * x; const cy = Math.max(y0, Math.min(y1, y)); return [b ? (cy - a) / b : x, cy] as const })
  const named = new Map(c.named.map((n) => [n.id, n]))
  const sur = (n: string): string => n.split(' ').slice(1).join(' ') || n
  // Two men with one surname get an initial, or the chart names nobody.
  const last = (n: string): string => (c.subject === 'club' ? n : c.named.filter((x) => sur(x.name) === sur(n)).length > 1 ? `${n.charAt(0)}. ${sur(n)}` : sur(n))
  const under = { x: w - m.r - c.under.length * 6.4 - 6, y: h - m.b - 18, w: c.under.length * 6.4, h: 16 }
  const spots = w > 0 ? placeScatterNames(
    c.dots.map(([id, x, y]) => ({ id, x: px(x), y: py(y), r: c.lit.includes(id) ? 7 : named.has(id) ? 4.5 : 2.6, text: named.has(id) ? last(named.get(id)!.name) : '', weight: c.lit.includes(id) ? 10 : named.has(id) ? 5 : 0 })),
    { left: m.l, right: w - m.r, top: m.t, bottom: h - m.b }, [under],
  ) : new Map<string, never>()
  const on = hover ? c.dots.find((d) => d[0] === hover) : undefined
  const nameOf = (id: string): string => (c.subject === 'club' ? o.colors[id]?.abbr : undefined) ?? named.get(id)?.name ?? names?.get(id) ?? ''
  const nearest = (e: React.MouseEvent<SVGSVGElement>): string | null => {
    const r = e.currentTarget.getBoundingClientRect(); const k = r.width / w || 1
    const [mx, my] = [(e.clientX - r.left) / k, (e.clientY - r.top) / k]
    let best: string | null = null; let d = 18 ** 2
    for (const [id, x, y] of c.dots) { const q = (px(x) - mx) ** 2 + (py(y) - my) ** 2; if (q < d) { d = q; best = id } }
    return best
  }
  return (
    <div className="nm-chart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${c.y} against ${c.x}. Lit: ${c.lit.map((id) => named.get(id)?.name ?? '').join(', ')}`} style={{ cursor: hover && nav ? 'pointer' : 'default' }}
          onMouseMove={(e) => setHover(nearest(e))} onMouseLeave={() => setHover(null)}
          onClick={(e) => { const id = nearest(e); if (id && nav) { e.stopPropagation(); nav.navigate(c.subject === 'club' ? 'squad' : 'player', c.subject === 'club' ? { teamId: id } : { playerId: id }) } }}>
          {niceTicks(x0, x1, w > 520 ? 6 : 4).map((t) => <g key={`x${t}`}><line className="nm-grid" x1={px(t)} x2={px(t)} y1={m.t} y2={h - m.b} /><text className="nm-tick" x={px(t)} y={h - m.b + 15} textAnchor="middle">{axisText(t, c.fmt.x)}</text></g>)}
          {niceTicks(y0, y1, 4).map((t) => <g key={`y${t}`}><line className="nm-grid" x1={m.l} x2={w - m.r} y1={py(t)} y2={py(t)} /><text className="nm-tick" x={m.l - 6} y={py(t) + 4} textAnchor="end">{axisText(t, c.fmt.y)}</text></g>)}
          <text className="nm-axis" x={w - m.r} y={h - 6} textAnchor="end">{c.x}</text>
          <text className="nm-axis" x={m.l} y={11}>{`Up: ${c.y.charAt(0).toLowerCase()}${c.y.slice(1)}`}</text>
          <line className="nm-fit" x1={px(ends[0]![0])} y1={py(ends[0]![1])} x2={px(ends[1]![0])} y2={py(ends[1]![1])} />
          <text className="nm-zone" x={m.l} y={28}>{c.over}</text>
          <text className="nm-zone" x={w - m.r - 6} y={under.y + 12} textAnchor="end">{c.under}</text>
          {c.dots.map(([id, x, y]) => {
            const lit = c.lit.includes(id); const n = named.get(id)
            const club = c.subject === 'club' ? o.colors[id] : n?.teamId ? o.colors[n.teamId] : undefined
            return <circle key={id} className={`nm-dot${lit ? ' is-lit' : n ? ' is-named' : ''}`} cx={px(x)} cy={py(y)} r={lit ? 7 : n ? 4.5 : c.subject === 'club' ? 4 : 2.6} style={lit || n || c.subject === 'club' ? { fill: chartInk(club) } : undefined} />
          })}
          {c.lit.map((id) => { const d = c.dots.find((x) => x[0] === id); return d ? <line key={id} className="nm-drop" x1={px(d[1])} x2={px(d[1])} y1={py(d[2])} y2={py(a + b * d[1])} /> : null })}
          {[...spots].map(([id, s]) => <text key={id} className={`nm-label${c.lit.includes(id) ? ' is-lit' : ''}`} x={s.x} y={s.y} textAnchor={s.anchor}>{last(named.get(id)!.name)}</text>)}
          {on && <circle className="nm-ring" cx={px(on[1])} cy={py(on[2])} r={9} />}
        </svg>
      )}
      {on && nameOf(on[0]) && (
        <div className="nm-tip" style={{ left: Math.max(4, Math.min(w - 194, px(on[1]) - 95)), top: py(on[2]) > 74 ? py(on[2]) - 70 : py(on[2]) + 14 }}>
          <b>{nameOf(on[0])}</b><span>{c.x}: {axisText(on[1], c.fmt.x)}</span><span>{c.y}: {axisText(on[2], c.fmt.y)}</span>
        </div>
      )}
    </div>
  )
}

/** Id to name for the dots nobody named, off the same index the links use. */
function useIdNames(want: boolean): Map<string, string> | null {
  const idx = useNameIndex()
  return useMemo(() => {
    if (!want || !idx) return null
    const cap = (s: string): string => s.replace(/(^|[\s'-])(\p{Ll})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
    return new Map([...idx].map(([n, id]) => [id, cap(n)]))
  }, [idx, want])
}
/** Season Wrapped plays outside the shell's navigation; a plain chart never asks for it. */
function useNavMaybe(plain: boolean): ReturnType<typeof useNav> | null {
  // `plain` never changes for a mounted chart, so the order of hooks is stable.
  return plain ? null : useNav()
}

/* ── expected against actual ── */

function Gap({ c, ...o }: { c: Of<'gap'> } & Common): JSX.Element {
  const hi = Math.max(...c.rows.flatMap((r) => [r.expected, r.actual]), 1) * 1.04
  return (
    <div className="nm-gap">
      <div className="nm-key"><span><i className="nm-k-exp" />{c.expected}</span><span><i className="nm-k-act" />{c.actual}</span></div>
      {c.rows.map((r, i) => {
        const [lo, up] = [Math.min(r.expected, r.actual), Math.max(r.expected, r.actual)]
        const d = r.actual - Math.round(r.expected)
        return (
          <div key={r.id} className={`nm-gaprow${c.lit.includes(r.id) ? ' is-lit' : ''}${d < 0 ? ' is-short' : ''}`} style={{ ['--nm-club' as string]: chartInk(r.teamId ? o.colors[r.teamId] : undefined), ['--nm-i' as string]: i }} title={`${r.name}: ${r.actual} goals, chances worth ${r.expected.toFixed(1)}`}>
            <span className="nm-name"><Who id={r.id} name={r.name} plain={o.plain || !!c.plain} /></span>
            <span className="nm-track">
              <i className="nm-luck" style={{ left: `${(lo / hi) * 100}%`, width: `${((up - lo) / hi) * 100}%` }} />
              <i className="nm-exp" style={{ left: `${(r.expected / hi) * 100}%` }} />
              <i className="nm-act" style={{ left: `${(r.actual / hi) * 100}%` }}><b>{r.actual}</b></i>
            </span>
            <span className="nm-val">{d > 0 ? '+' : ''}{d}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ── a pace, and where it lands ── */

function Pace({ c, ...o }: { c: Of<'pace'> } & Common): JSX.Element {
  const [ref, w] = useWidth()
  const h = Math.max(200, Math.min(o.height, w * 0.6))
  const m = { l: 34, r: 128, t: 14, b: 34 }
  const top = Math.max(c.now.pace, c.land.high, ...c.past.map((p) => p.per)) * 1.08
  const px = (g: number): number => m.l + (g / c.games) * (w - m.l - m.r)
  const py = (g: number): number => h - m.b - (g / top) * (h - m.t - m.b)
  const ink = chartInk(o.colors[c.teamId])
  const [nx, ny] = [px(Math.min(c.games, c.now.gp)), py(c.now.g)]
  const ex = px(c.games)
  // Above its line, unless his own number sits there.
  const pastAt = py(Math.max(0, ...c.past.map((p) => p.per)))
  const pastY = Math.abs(pastAt - 5 - (ny - 10)) < 18 ? Math.max(pastAt + 14, ny + 7) : pastAt - 5
  // Labels at the right edge, pushed apart so none sits on another.
  const labels = [
    { y: py(c.now.pace), text: `${c.now.pace} at this pace`, cls: 'is-pace' },
    { y: py(c.land.mid), text: `${c.land.mid} most likely`, cls: 'is-mid' },
  ].sort((a, b) => a.y - b.y)
  if (labels[1]!.y - labels[0]!.y < 17) { const mid = (labels[0]!.y + labels[1]!.y) / 2; labels[0]!.y = mid - 8.5; labels[1]!.y = mid + 8.5 }
  return (
    <div className="nm-chart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${c.name}: ${c.now.g} goals in ${c.now.gp} games, on pace for ${c.now.pace}, most likely ${c.land.mid}, between ${c.land.low} and ${c.land.high}`}>
          {niceTicks(0, top, 4).map((t) => <g key={t}><line className="nm-grid" x1={m.l} x2={ex} y1={py(t)} y2={py(t)} /><text className="nm-tick" x={m.l - 6} y={py(t) + 4} textAnchor="end">{t}</text></g>)}
          {[0, 20, 40, 60, c.games].map((g) => <text key={g} className="nm-tick" x={px(g)} y={h - m.b + 15} textAnchor="middle">{g}</text>)}
          <text className="nm-axis" x={ex} y={h - 4} textAnchor="end">Games</text>
          {c.past.map((p) => <g key={p.season}><line className="nm-past" x1={m.l} x2={ex} y1={py(p.per)} y2={py(p.per)} /></g>)}
          {c.past.length > 0 && <text className="nm-tick" x={m.l + 4} y={pastY}>{c.past.length === 1 ? `His ${seasonName(c.past[0]!.season)} rate` : `His last ${c.past.length} seasons`}</text>}
          <path className="nm-fan" d={`M${nx} ${ny}L${ex} ${py(c.land.high)}L${ex} ${py(c.land.low)}Z`} fill={ink} />
          <line className="nm-pace" x1={nx} y1={ny} x2={ex} y2={py(c.now.pace)} />
          <line className="nm-mid" x1={nx} y1={ny} x2={ex} y2={py(c.land.mid)} stroke={ink} />
          <line className="nm-now" x1={px(0)} y1={py(0)} x2={nx} y2={ny} stroke={ink} />
          <circle cx={nx} cy={ny} r={6} style={{ fill: ink }} className="nm-dot is-lit" />
          <text className="nm-label is-lit" x={nx - 8} y={ny - 10} textAnchor="end">{`${c.now.g} in ${c.now.gp}`}</text>
          {labels.map((l) => <text key={l.cls} className={`nm-end ${l.cls}`} x={ex + 8} y={l.y + 4}>{l.text}</text>)}
        </svg>
      )}
      <p className="nm-foot">Eight times in ten he finishes between {c.land.low} and {c.land.high}.</p>
    </div>
  )
}

/* ── the trade, season by season ── */

function Ledger({ c, ...o }: { c: Of<'ledger'> } & Common): JSX.Element {
  const seasons = [...new Set(c.sides.flatMap((s) => s.seasons.map((x) => x.season)))].sort((a, b) => a - b)
  const val = (i: number, y: number): number => c.sides[i]!.seasons.find((s) => s.season === y)?.value ?? 0
  const hi = Math.max(1, ...seasons.flatMap((y) => [val(0, y), val(1, y)]))
  return (
    <div className="nm-ledger">
      <div className="nm-lhead">
        {c.sides.map((s, i) => (
          <div key={s.teamId} className={`nm-lside is-${i}`} style={{ ['--nm-club' as string]: chartInk(o.colors[s.teamId]) }}><b>{s.total}</b><span>{o.colors[s.teamId]?.abbr}</span></div>
        ))}
      </div>
      {seasons.map((y) => (
        <div key={y} className="nm-lrow">
          {[0, 1].map((i) => (
            <span key={i} className={`nm-lbar is-${i}`} style={{ ['--nm-club' as string]: chartInk(o.colors[c.sides[i]!.teamId]) }}><i style={{ width: `${(val(i, y) / hi) * 78}%` }} /><em>{val(i, y)}</em></span>
          ))}
          <span className="nm-lyear">{seasonName(y)}</span>
        </div>
      ))}
      <div className="nm-lassets">
        {c.sides.map((s, i) => (
          <ul key={s.teamId} className={`is-${i}`}>
            {s.assets.map((a, k) => <li key={k}><span>{a.playerId ? <Who id={a.playerId} name={a.label} plain={o.plain} /> : a.label}</span><b>{a.value}</b></li>)}
            {s.assets.length === 0 && <li><span className="muted">Nothing that played</span></li>}
          </ul>
        ))}
      </div>
    </div>
  )
}

/* ── a club: the points it has, the points its play was worth ── */

function PointsLine({ c, ...o }: { c: Of<'line'> } & Common): JSX.Element {
  const [ref, w] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const h = Math.max(200, Math.min(o.height, w * 0.6))
  const m = { l: 34, r: 132, t: 14, b: 34 }
  const pts = c.points
  const end = pts[pts.length - 1]!
  const gmax = end.gp; const gmin = pts[0]!.gp
  // Against an average club, so months of climbing do not hide the gap.
  const vs = (v: number, gp: number): number => v - gp * c.par
  const vals = pts.flatMap((p) => [vs(p.actual, p.gp), vs(p.expected, p.gp)])
  const [lo, hi] = [Math.min(...vals, -2) - 1, Math.max(...vals, 2) + 1]
  const px = (g: number): number => m.l + ((g - gmin) / Math.max(1, gmax - gmin)) * (w - m.l - m.r)
  const py = (v: number): number => h - m.b - ((v - lo) / (hi - lo)) * (h - m.t - m.b)
  const path = (k: 'actual' | 'expected'): string => pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.gp).toFixed(1)} ${py(vs(p[k], p.gp)).toFixed(1)}`).join('')
  const ink = chartInk(o.colors[c.teamId])
  const labels = [{ k: 'a', y: py(vs(end.actual, gmax)), text: `${end.actual} points` }, { k: 'e', y: py(vs(end.expected, gmax)), text: `play worth ${Math.round(end.expected)}` }].sort((p, q) => p.y - q.y)
  if (labels[1]!.y - labels[0]!.y < 17) { const mid = (labels[0]!.y + labels[1]!.y) / 2; labels[0]!.y = mid - 8.5; labels[1]!.y = mid + 8.5 }
  const on = at === null ? null : pts[at]!
  return (
    <div className="nm-chart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${end.actual} points after ${end.gp} games; the play was worth ${Math.round(end.expected)}`} onMouseLeave={() => setAt(null)}
          onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - r.left) * (w / r.width); let b = 0; pts.forEach((p, i) => { if (Math.abs(px(p.gp) - x) < Math.abs(px(pts[b]!.gp) - x)) b = i }); setAt(b) }}>
          <line className="nm-base" x1={m.l} x2={w - m.r} y1={py(0)} y2={py(0)} />
          <text className="nm-tick" x={m.l + 2} y={py(0) - 5}>An average club</text>
          {niceTicks(lo, hi, 4).filter((t) => t !== 0).map((t) => <g key={t}><line className="nm-grid" x1={m.l} x2={w - m.r} y1={py(t)} y2={py(t)} /><text className="nm-tick" x={m.l - 6} y={py(t) + 4} textAnchor="end">{t > 0 ? `+${t}` : t}</text></g>)}
          {niceTicks(gmin, gmax, 5).map((t) => <text key={t} className="nm-tick" x={px(t)} y={h - m.b + 15} textAnchor="middle">{t}</text>)}
          <text className="nm-axis" x={w - m.r} y={h - 4} textAnchor="end">Games played</text>
          <path className="nm-fan" fill={ink} d={`${path('actual')}${[...pts].reverse().map((p) => `L${px(p.gp).toFixed(1)} ${py(vs(p.expected, p.gp)).toFixed(1)}`).join('')}Z`} />
          <path className="nm-pace" d={path('expected')} />
          <path className="nm-now" d={path('actual')} stroke={ink} />
          <circle className="nm-dot is-lit" cx={px(gmax)} cy={py(vs(end.actual, gmax))} r={5} style={{ fill: ink }} />
          {labels.map((l) => <text key={l.k} className={`nm-end ${l.k === 'a' ? 'is-mid' : 'is-pace'}`} x={w - m.r + 8} y={l.y + 4}>{l.text}</text>)}
          {on && <line className="nm-rule" x1={px(on.gp)} x2={px(on.gp)} y1={m.t} y2={h - m.b} />}
        </svg>
      )}
      <p className="nm-foot">{on ? `After ${on.gp} games: ${on.actual} points, play worth ${Math.round(on.expected)}.` : 'Points above or below an average club. The shaded part is what the play does not explain.'}</p>
    </div>
  )
}

/* ── two men, the same rows ── */

function Versus({ c, ...o }: { c: Of<'versus'> } & Common): JSX.Element {
  const inks = [chartInk(o.colors[c.a.teamId]), chartInk(o.colors[c.b.teamId])]
  if (inks[0] === inks[1]) inks[1] = '#9fb0c3'
  return (
    <div className="nm-versus" style={{ ['--nm-a' as string]: inks[0], ['--nm-b' as string]: inks[1] }}>
      <div className="nm-vhead">
        <span><Who id={c.a.id} name={c.a.name} plain={o.plain} /> <em>{o.colors[c.a.teamId]?.abbr}</em></span>
        <span><em>{o.colors[c.b.teamId]?.abbr}</em> <Who id={c.b.id} name={c.b.name} plain={o.plain} /></span>
      </div>
      {c.rows.map((r, i) => {
        const lo = r.from ?? 0; const top = Math.max(r.to ?? Math.max(r.a, r.b), lo + 0.0001)
        const w = (v: number): number => Math.max(1, Math.min(100, ((v - lo) / (top - lo)) * 100))
        const best = r.a === r.b ? '' : (r.a > r.b) !== !!r.low ? 'a' : 'b'
        return (
          <div key={r.label} className="nm-vrow" style={{ ['--nm-i' as string]: i }}>
            <span className="nm-vlabel">{r.label}</span>
            <b className={best === 'a' ? 'is-best' : ''}>{r.aText}</b>
            <span className="nm-vbar is-a"><i style={{ width: `${w(r.a)}%` }} /></span>
            <span className="nm-vbar is-b"><i style={{ width: `${w(r.b)}%` }} /></span>
            <b className={best === 'b' ? 'is-best' : ''}>{r.bText}</b>
          </div>
        )
      })}
    </div>
  )
}

export function NumbersChartView(props: { chart: Chart; colors: ClubColors; plain?: boolean; play?: boolean; height?: number }): JSX.Element {
  const still = useStill()
  const o: Common = { colors: props.colors, plain: props.plain ?? false, still, height: props.height ?? 330, play: props.play ?? false }
  const c = props.chart
  const body = c.kind === 'countdown' ? <Countdown c={c} {...o} />
    : c.kind === 'scatter' ? <Scatter c={c} {...o} />
    : c.kind === 'gap' ? <Gap c={c} {...o} />
    : c.kind === 'pace' ? <Pace c={c} {...o} />
    : c.kind === 'ledger' ? <Ledger c={c} {...o} />
    : c.kind === 'line' ? <PointsLine c={c} {...o} />
    : <Versus c={c} {...o} />
  return <div className={`nm${still ? ' is-still' : ''}`}>{body}</div>
}

/** A finding whole: the number, the headline, the chart, how it is made and what it cannot say. */
export function NumbersStory(props: { finding: NumbersFinding; colors: ClubColors; play?: boolean; height?: number; /** The words are already on the page (a Feed post). */ chartOnly?: boolean }): JSX.Element {
  const f = props.finding
  return (
    <article className={`nm-story${props.chartOnly ? ' is-post' : ''}`} style={{ ['--nm-club' as string]: chartInk(f.teamIds[0] ? props.colors[f.teamIds[0]] : undefined) }}>
      <header>
        <div className="nm-big"><b>{f.big.value}</b><span>{f.big.label}</span></div>
        {!props.chartOnly && <div className="nm-words"><h3>{f.headline}</h3><p>{f.body}</p></div>}
      </header>
      <NumbersChartView chart={f.chart} colors={props.colors} {...(props.play ? { play: true } : {})} {...(props.height ? { height: props.height } : {})} />
      <p className="nm-how">{f.how}{!props.chartOnly && <> {f.caveat}</>}</p>
    </article>
  )
}
