/**
 * One card, front and back (docs/CARD-PACKS.md). Everything is sized in em off --cw, so the same
 * markup is a thumbnail in the binder and the big card on the opening stage. The design is our own:
 * a metal-edged white board, the blue line cutting across the sweater with the name on it, and the
 * tier struck on a puck.
 */
import { useCallback, useRef, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import type { CardPackView, CardView } from '../../../worker/protocol'
import { CrestView } from '../Crest'
import { CardPortrait } from './CardPortrait'
import './cards.css'

type Colors = { primary: number; secondary: number }

function hex(c: number): string { return `#${(c >>> 0).toString(16).padStart(6, '0').slice(-6)}` }
function lum(c: number): number { return (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255 }
function mix(a: number, b: number, k: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** Club colours made safe for print, as the CSS variables the card, cover and wrapper read. */
export function inkVars(colors: Colors | undefined): CSSProperties {
  // a legend with no club on file gets the sepia of an old team photo
  let p = colors?.primary ?? 0x7a5630
  let s = colors?.secondary ?? 0xf1dfb8
  if (lum(p) > 0.82) [p, s] = [s, p]
  // a partner colour too close to the first one is moved away from it
  if (Math.abs(lum(p) - lum(s)) < 0.14) s = mix(s, lum(p) > 0.5 ? 0x0a0f18 : 0xffffff, 0.6)
  // the name sits on the line: a light primary is darkened until white reads on it
  const line = lum(p) > 0.5 ? mix(p, 0x0a0f18, 0.45) : p
  return { ['--p' as string]: hex(p), ['--s' as string]: hex(s), ['--line' as string]: hex(line) }
}

const TIER_CLASS = ['t-bronze', 't-silver', 't-gold', 't-diamond'] as const
/** The light a tier throws on the stage. */
const TIER_GLOW = ['#d9995f', '#cfdeec', '#ffc94d', '#8be9ff'] as const
export function glowOf(c: Pick<CardView, 'tier' | 'print'>): string { return c.print === 'one' ? '#ff4a3d' : TIER_GLOW[c.tier] }

export function fmtValue(n: number): string { return n.toLocaleString('en-US') }

const isFoil = (c: CardView): boolean => c.print === 'foil' || c.print === 'one' || c.print === 'auto' || c.tier === 3

/** Tilt and sheen follow the pointer. Writes CSS variables on the element; no re-render. */
function useTilt(on: boolean): { ref: RefObject<HTMLDivElement>; onPointerMove: (e: RPointerEvent) => void; onPointerLeave: () => void } {
  const ref = useRef<HTMLDivElement>(null)
  const onPointerMove = useCallback((e: RPointerEvent): void => {
    const el = ref.current
    if (!on || !el) return
    const r = el.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    el.style.setProperty('--rx', `${((0.5 - y) * 16).toFixed(2)}deg`)
    el.style.setProperty('--ry', `${((x - 0.5) * 20).toFixed(2)}deg`)
    el.style.setProperty('--lit', '1')
  }, [on])
  const onPointerLeave = useCallback((): void => {
    for (const k of ['--mx', '--my', '--rx', '--ry', '--lit']) ref.current?.style.removeProperty(k)
  }, [])
  return { ref, onPointerMove, onPointerLeave }
}

function CardFront({ card }: { card: CardView }): JSX.Element {
  const i = card.name.indexOf(' ')
  const first = i < 0 ? '' : card.name.slice(0, i), last = i < 0 ? card.name : card.name.slice(i + 1)
  const long = last.length > 15 ? ' xlong' : last.length > 10 ? ' long' : ''
  const ink = inkVars(card.colors) as Record<string, string>
  return (
    <div className={`gc-side gc-front ${TIER_CLASS[card.tier]} p-${card.print}`} style={ink}>
      <div className="gc-board">
        <div className="gc-window">
          <div className="gc-ice" />
          <svg className="gc-rink" viewBox="0 0 200 240" preserveAspectRatio="xMidYMid slice" aria-hidden>
            <circle cx="100" cy="104" r="78" /><circle cx="100" cy="104" r="4" className="dot" />
            <path d="M0 104 H200" />
          </svg>
          {card.number !== undefined && <div className="gc-num">{card.number}</div>}
          <div className="gc-portrait"><CardPortrait card={card} primary={ink['--p']!} secondary={ink['--s']!} /></div>
        </div>
        <div className="gc-top">
          <span className="gc-season">{card.seasonLabel}</span>
          {card.printLabel && <span className="gc-print">{card.printLabel}</span>}
        </div>
        {card.teamId && card.teamAbbr && (
          <CrestView teamId={card.teamId} abbr={card.teamAbbr} {...(card.colors ? { colors: card.colors } : {})} className="gc-crest" />
        )}
        <div className="gc-line">
          <div className="gc-name">
            <span className="gc-first">{first}</span>
            <span className={`gc-last${long}`}>{last}</span>
          </div>
        </div>
        {card.print === 'auto' && <Signature name={card.name} />}
        <div className="gc-foot">
          <span className="gc-puck">{card.pos ? <b>{card.pos}</b> : <b className="hof">HOF</b>}</span>
          <span className="gc-team">{card.team ?? 'Hall of Fame'}</span>
          <span className="gc-tier">{card.print === 'one' ? '1 of 1' : card.tierName}</span>
        </div>
      </div>
      {isFoil(card) && <div className="gc-holo" />}
      <div className="gc-sheen" />
    </div>
  )
}

/** A signature: the system's script face over a fast underline. */
function Signature({ name }: { name: string }): JSX.Element {
  return (
    <svg className="gc-sign" viewBox="0 0 200 60" aria-hidden>
      <text x="100" y="38" textAnchor="middle" textLength={Math.min(184, 40 + name.length * 9)} lengthAdjust="spacingAndGlyphs">{name}</text>
      <path d="M38 48 C 80 42 130 44 172 36 C 150 46 120 50 104 54" />
    </svg>
  )
}

const POSITION: Record<string, string> = { C: 'Centre', W: 'Winger', LW: 'Left wing', RW: 'Right wing', D: 'Defence', G: 'Goaltender' }
const SKATER_COLS = ['GP', 'G', 'A', 'PTS'] as const
const GOALIE_COLS = ['GP', 'W', 'SV%', 'SO'] as const
type Line = CardView['lines'][number]
const CELL: Record<string, (l: Line) => number | string | undefined> = {
  GP: (l) => l.gp, G: (l) => l.g, A: (l) => l.a, PTS: (l) => (l.g === undefined ? undefined : l.g + (l.a ?? 0)),
  W: (l) => l.w, 'SV%': (l) => l.sv, SO: (l) => l.so,
}

function CardBack({ card }: { card: CardView }): JSX.Element {
  const cols = card.pos === 'G' ? GOALIE_COLS : SKATER_COLS
  return (
    <div className={`gc-side gc-back ${TIER_CLASS[card.tier]} p-${card.print}`} style={inkVars(card.colors)}>
      <div className="gc-board">
        <div className="gcb-head">
          {card.number !== undefined && <span className="gcb-num">{card.number}</span>}
          <span className="gcb-name">{card.name}</span>
          <span className="gcb-sub">{[card.pos, card.age !== undefined ? `Age ${card.age}` : '', ...card.bio].filter(Boolean).join(' · ')}</span>
        </div>
        {card.lines.length > 0 ? (
          <table className="gcb-stats">
            <thead><tr><th />{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {card.lines.map((l) => (
                <tr key={l.label}>
                  <td>{l.label}{l.league ? <i>{l.league}</i> : null}</td>
                  {cols.map((c) => {
                    const v = CELL[c]!(l)
                    return <td key={c}>{v === undefined ? '–' : typeof v === 'number' ? v.toLocaleString('en-US') : v}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <dl className="gcb-facts">
            {card.pos && <><dt>Position</dt><dd>{POSITION[card.pos] ?? card.pos}</dd></>}
            {card.shoots && card.pos !== 'G' && <><dt>Shoots</dt><dd>{card.shoots === 'L' ? 'Left' : 'Right'}</dd></>}
            {card.team && <><dt>Club</dt><dd>{card.team}</dd></>}
          </dl>
        )}
        <p className="gcb-note">{card.note}</p>
        <div className="gcb-foot">
          <span>{card.setLabel}</span>
          <span>{card.print === 'one' ? '1 of 1' : card.tierName}</span>
        </div>
      </div>
    </div>
  )
}

/** What every face-down card in a pack shows: no hint of what is on the other side. */
export function CardCover({ colors, teamId, abbr }: { colors: Colors; teamId: string; abbr: string }): JSX.Element {
  return (
    <div className="gc-side gc-cover" style={inkVars(colors)}>
      <div className="gcc-in">
        <svg viewBox="0 0 250 350" aria-hidden>
          <path className="red" d="M0 175 H250" /><circle cx="125" cy="175" r="66" />
          <path className="blue" d="M0 66 H250 M0 284 H250" />
        </svg>
        <CrestView teamId={teamId} abbr={abbr} colors={colors} className="gcc-crest" />
      </div>
    </div>
  )
}

export function GameCard(props: { card: CardView; width?: number | string; tilt?: boolean; back?: boolean }): JSX.Element {
  const { card, tilt = true, back = false } = props
  const t = useTilt(tilt)
  return (
    <div ref={t.ref} className="gc" style={props.width !== undefined ? { ['--cw' as string]: typeof props.width === 'number' ? `${props.width}px` : props.width } : undefined}
      onPointerMove={t.onPointerMove} onPointerLeave={t.onPointerLeave}>
      <div className="gc-tilt">{back ? <CardBack card={card} /> : <CardFront card={card} />}</div>
    </div>
  )
}

/** The sealed pack. Two pieces (strip and body) share the same art so the tear lines up. */
export function PackWrapper({ pack, width }: { pack: CardPackView; width: number }): JSX.Element {
  const t = useTilt(true)
  const gold = pack.theme === 'cup' || pack.theme === 'legends'
  const half = (cls: string): JSX.Element => (
    <div className={`pk-half ${cls}`}>
      <div className="pk-art">
        <svg viewBox="0 0 270 358" preserveAspectRatio="none" aria-hidden>
          <circle cx="135" cy="125" r="86" /><circle cx="135" cy="125" r="62" />
          <path className="fat" d="M-20 60 L290 8" /><path d="M0 125 H270" />
        </svg>
      </div>
      <CrestView teamId={pack.teamId} abbr={pack.teamAbbr} colors={pack.colors} className="pk-crest" />
      <div className="pk-name"><b className={pack.name.length > 12 ? 'long' : ''}>{pack.name}</b><span>{pack.seasonLabel}, five cards</span></div>
      <div className="pk-foil" />
    </div>
  )
  return (
    <div ref={t.ref} className={`pk${gold ? ' pk-gold' : ''}`} style={{ ...inkVars(pack.colors), ['--pw' as string]: `${width}px` }} onPointerMove={t.onPointerMove} onPointerLeave={t.onPointerLeave}>
      {half('pk-body')}
      {half('pk-strip')}
    </div>
  )
}
