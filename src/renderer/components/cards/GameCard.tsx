/**
 * One card, front and back (docs/CARD-PACKS.md). Everything is sized in em off --cw, so the same
 * markup is a thumbnail in the binder and the big card on the opening stage. The design is our own:
 * a metal-edged white board, the blue line cutting across the sweater with the name on it, and the
 * tier struck on a puck. A Rookie Card has its own banner frame, a legend its own old stock, and the
 * printed finishes (CardFinish.tsx) go under any of them.
 */
import { useCallback, useMemo, useRef, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import type { CardPackView, CardView } from '../../../worker/protocol'
import { CrestView } from '../Crest'
import { FinishLayers } from './CardFinish'
import { CardPortrait } from './CardPortrait'
import { ensureArt } from './finishArt'
import './cards.css'
import './finish.css'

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
const FINISH_GLOW = { holo: '#ff8fd0', prism: '#a9e9ff', gold: '#ffc21f', one: '#ff4a3d' } as const
export function glowOf(c: Pick<CardView, 'tier' | 'print' | 'finish'>): string { return c.finish ? FINISH_GLOW[c.finish] : c.print === 'one' ? '#ff4a3d' : TIER_GLOW[c.tier] }

export function fmtValue(n: number): string { return n.toLocaleString('en-US') }

/** Cards printed before finishes existed: the Cup winner is a one of one by what it is. */
const finishOf = (c: CardView): CardView['finish'] => c.finish ?? (c.print === 'one' ? 'one' : undefined)

/** Tilt and light follow the pointer. Writes CSS variables on the element; no re-render. */
function useTilt(on: boolean): { ref: RefObject<HTMLDivElement>; onPointerMove: (e: RPointerEvent) => void; onPointerLeave: () => void } {
  const ref = useRef<HTMLDivElement>(null)
  const onPointerMove = useCallback((e: RPointerEvent): void => {
    const el = ref.current
    if (!on || !el) return
    const r = el.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    el.style.setProperty('--px', x.toFixed(3))
    el.style.setProperty('--py', y.toFixed(3))
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    el.style.setProperty('--rx', `${((0.5 - y) * 16).toFixed(2)}deg`)
    el.style.setProperty('--ry', `${((x - 0.5) * 20).toFixed(2)}deg`)
    el.style.setProperty('--lit', '1')
  }, [on])
  const onPointerLeave = useCallback((): void => {
    // --px/--py stay: the light glides home from where it was left
    for (const k of ['--mx', '--my', '--rx', '--ry', '--lit']) ref.current?.style.removeProperty(k)
  }, [])
  return { ref, onPointerMove, onPointerLeave }
}

function splitName(name: string): [string, string] {
  const i = name.indexOf(' ')
  return i < 0 ? ['', name] : [name.slice(0, i), name.slice(i + 1)]
}
const sizeOf = (last: string): string => (last.length > 15 ? ' xlong' : last.length > 10 ? ' long' : '')

function Rink(): JSX.Element {
  return (
    <svg className="gc-rink" viewBox="0 0 200 240" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <circle cx="100" cy="104" r="78" /><circle cx="100" cy="104" r="4" className="dot" />
      <path d="M0 104 H200" />
    </svg>
  )
}

/** "2026 draft, round 1, 4th overall by the …" → "2026 draft, 4th overall" for the front */
function shortDraft(line: string): string {
  const m = /^(\d{4}) draft, round (\d+), (\S+) overall/.exec(line)
  return m ? `${m[1]} draft · Rd ${m[2]} · ${m[3]}` : ''
}

function CardFront({ card }: { card: CardView }): JSX.Element {
  if (card.legend) return <LegendFront card={card} />
  const [first, last] = splitName(card.name)
  const ink = inkVars(card.colors) as Record<string, string>
  const fin = finishOf(card)
  // a Rookie Card says so on its banner; everything else says it in the corner
  const label = card.rc && card.print !== 'playoff' && card.print !== 'foil' && card.print !== 'auto' ? (card.print === 'draft' ? 'Draft day' : '') : card.printLabel
  return (
    <div className={`gc-side gc-front ${TIER_CLASS[card.tier]} p-${card.print}${card.rc ? ' rc' : ''}`} style={ink}>
      {fin && <FinishLayers finish={fin} />}
      <div className="gc-board">
        <div className="gc-window">
          <div className="gc-ice" />
          {fin && <FinishLayers finish={fin} win />}
          <Rink />
          {card.number !== undefined && <div className="gc-num">{card.number}</div>}
          <div className="gc-portrait"><CardPortrait card={card} primary={ink['--p']!} secondary={ink['--s']!} /></div>
        </div>
        {card.rc && <div className="rc-banner"><b>Rookie</b><span>{card.seasonLabel}</span></div>}
        <div className="gc-top">
          {!card.rc ? <span className="gc-season">{card.seasonLabel}</span> : fin ? <span /> : <span className="gc-season rc-team">{card.team}</span>}
          <span className="gc-tags">
            {label && <span className="gc-print">{label}</span>}
            {fin && !(label && card.serial && label.length > 9) && <span className="gc-fin">{card.finishName ?? 'One of one'}</span>}
            {card.serial && <span className="gc-serial">{card.serial}</span>}
          </span>
        </div>
        {card.teamId && card.teamAbbr && (
          <CrestView teamId={card.teamId} abbr={card.teamAbbr} {...(card.team ? { name: card.team } : {})} {...(card.colors ? { colors: card.colors } : {})} className="gc-crest" />
        )}
        <div className="gc-line">
          <div className="gc-name">
            <span className="gc-first">{first}</span>
            <span className={`gc-last${sizeOf(last)}`}>{last}</span>
          </div>
        </div>
        {card.rc && <div className="rc-badge" aria-label="Rookie Card">RC</div>}
        {card.print === 'auto' && <Signature name={card.name} />}
        <div className="gc-foot">
          <span className="gc-puck">{card.pos ? <b>{card.pos}</b> : <b className="hof">HOF</b>}</span>
          <span className="gc-team">{card.rc && card.draftLine ? shortDraft(card.draftLine) : card.team ?? 'Hall of Fame'}</span>
          <span className="gc-tier">{card.tierName}</span>
        </div>
      </div>
      <div className="gc-sheen" />
    </div>
  )
}

/** A legend: old stock, an arched window, the man in sepia, and what he left behind him. */
function LegendFront({ card }: { card: CardView }): JSX.Element {
  const [first, last] = splitName(card.name)
  const ink = inkVars(card.colors) as Record<string, string>
  const fin = finishOf(card)
  const l = card.legend!
  return (
    <div className={`gc-side gc-front lg ${TIER_CLASS[card.tier]} p-${card.print}`} style={ink}>
      {fin && <FinishLayers finish={fin} />}
      <div className="lg-stock">
        <svg className="lg-rule" viewBox="0 0 235 335" aria-hidden>
          <path d="M14 8 H221 M14 327 H221 M8 14 V321 M227 14 V321" />
          {[[8, 8, 0], [227, 8, 90], [227, 327, 180], [8, 327, 270]].map(([x, y, a]) => <path key={a} className="corner" transform={`translate(${x} ${y}) rotate(${a})`} d="M0 22 C 0 8 8 0 22 0 M5 22 C 5 11 11 5 22 5 M9 9 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0" />)}
        </svg>
        <div className="lg-window">
          <div className="lg-sky" />
          {fin && <FinishLayers finish={fin} win />}
          {card.number !== undefined && <div className="lg-num">{card.number}</div>}
          <div className="gc-portrait"><CardPortrait card={card} primary={ink['--p']!} secondary={ink['--s']!} /></div>
          <div className="lg-fade" />
        </div>
        <div className="lg-top"><span>{l.years ?? ''}</span><span>{fin ? `${card.finishName}${card.serial ? ` ${card.serial}` : ''}` : 'Legends'}</span></div>
        {card.teamId && card.teamAbbr && <CrestView teamId={card.teamId} abbr={card.teamAbbr} {...(card.team ? { name: card.team } : {})} {...(card.colors ? { colors: card.colors } : {})} className="gc-crest" />}
        {(l.hall || l.inHall) && <div className="lg-seal"><b>Hall of Fame</b>{l.hall && <i>{l.hall}</i>}</div>}
        <div className="lg-plate">
          <span>{first}</span>
          <b className={sizeOf(last)}>{last}</b>
        </div>
        {card.print === 'auto' && <Signature name={card.name} />}
        <div className="lg-foot">{card.team ?? (l.inHall ? 'Hall of Fame' : 'Legends')}{l.rafters !== undefined ? `, No. ${l.rafters} retired` : ''}</div>
      </div>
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
// a record book leaves blanks: 0 games means nobody counted them
const CELL: Record<string, (l: Line) => number | string | undefined> = {
  GP: (l) => l.gp || undefined, G: (l) => l.g, A: (l) => l.a, PTS: (l) => l.pts ?? (l.g === undefined || l.a === undefined ? undefined : l.g + l.a),
  W: (l) => l.w, 'SV%': (l) => l.sv, SO: (l) => l.so,
}

function Stats({ card, lines }: { card: CardView; lines: Line[] }): JSX.Element {
  const cols = card.pos === 'G' ? GOALIE_COLS : SKATER_COLS
  return (
    <table className="gcb-stats">
      <thead><tr><th />{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.label}>
            <td>{l.label}{l.league ? <i>{l.league}</i> : null}</td>
            {cols.map((c) => { const v = CELL[c]!(l); return <td key={c}>{v === undefined ? '–' : typeof v === 'number' ? v.toLocaleString('en-US') : v}</td> })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** "Centre, 24.": the line a card gets when there is nothing on record yet. It is in the heading already. */
const bareNote = (c: CardView): boolean => /^(Goaltender|Defenceman|Centre|Winger)\b/.test(c.note)
/** The one line worth saying about a card. */
export const lineOf = (c: CardView): string => (bareNote(c) && c.scout ? c.scout : c.note)

function CardBack({ card }: { card: CardView }): JSX.Element {
  if (card.legend) return <LegendBack card={card} />
  const fin = finishOf(card)
  const rookie = card.rookieLine
  const saysNothing = bareNote(card)
  // the rookie season has its own line; the season line would only say it twice
  const lines = rookie ? card.lines.filter((l) => l.label !== rookie.label || l.league) : card.lines
  const facts = card.details ?? (card.shoots ? [[card.pos === 'G' ? 'Catches' : 'Shoots', card.shoots === 'L' ? 'Left' : 'Right'] as [string, string]] : [])
  return (
    <div className={`gc-side gc-back ${TIER_CLASS[card.tier]} p-${card.print}${card.rc ? ' rc' : ''}${fin ? ` b-${fin}` : ''}`} style={inkVars(card.colors)}>
      <div className="gc-board">
        <div className="gcb-head">
          {card.number !== undefined && <span className="gcb-num">{card.number}</span>}
          <span className="gcb-name">{card.name}</span>
          <span className="gcb-sub">{[POSITION[card.pos] ?? card.pos, card.team ?? ''].filter(Boolean).join(' · ')}</span>
          <span className="gcb-sub">{[card.age !== undefined ? `Age ${card.age}` : '', ...card.bio].filter(Boolean).join(' · ')}</span>
        </div>
        {card.rc && (
          <div className="gcb-rc">
            <span><b>RC</b>{card.draftLine ?? 'Rookie Card'}</span>
            {rookie ? <Stats card={card} lines={[{ ...rookie, label: 'Rookie season' }]} /> : <p>{card.print === 'draft' ? 'His rookie season goes here once he has played it.' : 'No games yet in his rookie season.'}</p>}
          </div>
        )}
        {lines.length > 0 && <Stats card={card} lines={lines} />}
        {!saysNothing && !(card.rc && card.draftLine && card.note.startsWith(card.draftLine)) && <p className="gcb-note">{card.note}</p>}
        {card.scout && card.print !== 'one' && <p className={`gcb-scout${lines.length === 0 && !card.rc ? ' lead' : ''}`}><b>Scouting report</b>{card.scout}</p>}
        {facts.length > 0 && <dl className="gcb-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        <div className="gcb-foot">
          <span>{card.setLabel}</span>
          <span>{[card.finishName, card.serial].filter(Boolean).join(' ') || card.tierName}</span>
        </div>
      </div>
    </div>
  )
}

function LegendBack({ card }: { card: CardView }): JSX.Element {
  const l = card.legend!
  const fin = finishOf(card)
  return (
    <div className={`gc-side gc-back lg ${TIER_CLASS[card.tier]} p-${card.print}${fin ? ` b-${fin}` : ''}`} style={inkVars(card.colors)}>
      <div className="lg-stock">
        <div className="lgb-head">
          <b>{card.name}</b>
          <span>{[card.pos && card.pos !== 'F' ? POSITION[card.pos] ?? card.pos : card.pos === 'F' ? 'Forward' : '', card.team ?? '', l.years ?? ''].filter(Boolean).join(', ')}</span>
        </div>
        {card.lines.length > 0 && <Stats card={card} lines={card.lines} />}
        {l.honours.length > 0 && <div className="lgb-hon"><h4>Honours</h4><ul>{l.honours.map((h) => <li key={h}>{h}</li>)}</ul></div>}
        <p className="lgb-note">{card.note}</p>
        {(card.details?.length ?? 0) > 0 && <dl className="gcb-facts">{card.details!.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        <div className="lgb-foot"><span>Legends</span><span>{[card.finishName, card.serial].filter(Boolean).join(' ') || card.tierName}</span></div>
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

/** `live`: a card being looked at, whose finish drifts on its own. In a grid a card only moves when hovered. */
export function GameCard(props: { card: CardView; width?: number | string; tilt?: boolean; back?: boolean; live?: boolean }): JSX.Element {
  const { card, tilt = true, back = false, live = false } = props
  const t = useTilt(tilt)
  const fin = back ? undefined : finishOf(card)
  useMemo(() => ensureArt({ finish: fin, legend: !!card.legend }), [fin, card.legend])
  // every finished card rests with the light somewhere else, so a page of them is not one picture repeated
  const rest = useMemo(() => { let h = 7; for (const c of card.playerId + card.id) h = (h * 33 + c.charCodeAt(0)) | 0; return Math.abs(h) }, [card.playerId, card.id])
  const style: Record<string, string> = {}
  if (props.width !== undefined) style['--cw'] = typeof props.width === 'number' ? `${props.width}px` : props.width
  if (fin) { style['--ix'] = (0.22 + (rest % 57) / 100).toFixed(2); style['--iy'] = (0.2 + ((rest >> 6) % 50) / 100).toFixed(2); style['--ph'] = `${-(rest % 11)}s` }
  return (
    <div ref={t.ref} className={`gc${fin ? ` fin f-${fin}` : ''}${fin && live ? ' live' : ''}`} style={style as CSSProperties} onPointerMove={t.onPointerMove} onPointerLeave={t.onPointerLeave}>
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
