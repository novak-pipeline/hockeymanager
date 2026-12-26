/**
 * BROADCAST OVERLAYS — the TV graphics package, drawn in HTML/CSS over the match
 * canvas so the same graphics sit over the 2D rink and the 3D arena.
 *
 * Each graphic is a small pure component fed by the director's OverlayCue data
 * + the BroadcastContext. <BroadcastOverlayLayer> mounts whichever cues are live
 * and animates them in/out (framer-motion; App's MotionConfig honours
 * prefers-reduced-motion). Layout never jitters: fixed-width scorebug cells,
 * tabular numerals, and the on-ice tag moves by transform only, smoothed and
 * clamped to the frame.
 */
import { plateName } from '../../lib/plateName'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { BroadcastContext, BroadcastPlayer } from '@engine/story/broadcastStorylines'
import type { BroadcastProjector, OverlayCue, PeriodDetail } from '../../../render2d/broadcast/types'
import type { PowerPlayWindow } from '../../../render2d/broadcast/director'
import type { MatchView } from '@render2d'
import { getPortrait, type Portrait } from '../../lib/mods'
import { PortraitImage, useFaceSweater } from '../FaceClubs'
import { CrestView } from '../Crest'
import './broadcast.css'

/* ─────────────────────────── helpers ─────────────────────────── */

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

/** A club on the graphics: its colour, the second one, the light edge that tells it from the dark panel, and the ink that reads on it. */
export type Colors = { main: string; alt: string; edge: string; on: string }

function luminance(c: number): number {
  return (0.2126 * ((c >> 16) & 0xff) + 0.7152 * ((c >> 8) & 0xff) + 0.0722 * (c & 0xff)) / 255
}
/** A team colour that reads on a dark panel (swap to secondary if too dark/light). */
export function teamInk(colors: { primary: number; secondary: number }): Colors {
  const p = colors.primary
  const s = colors.secondary
  const pOk = luminance(p) > 0.08 && luminance(p) < 0.85
  const main = pOk ? p : s
  const alt = main === p ? s : p
  // the light edge every graphic carries: a dark club (navy, black, deep green) is told from the dark panel by its bright
  // second colour, or by a pale line when it has none
  const edge = [main, alt].find((v) => luminance(v) > 0.35) ?? 0xdfe6f2
  return { main: hex(main), alt: hex(luminance(alt) > 0.85 ? 0x2a3550 : alt), edge: hex(edge), on: luminance(main) > 0.42 ? '#0b0f18' : '#ffffff' }
}

const apart = (a: string, b: string): number => {
  const v = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), p = v(a), q = v(b)
  return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!)
}
/** The visitors' colours next to the home club's: two clubs in the same colour (gold and gold) and they show their second one. */
export function awayInk(home: { primary: number; secondary: number }, away: { primary: number; secondary: number }): Colors {
  const h = teamInk(home), a = teamInk(away)
  if (apart(h.main, a.main) > 90) return a
  const other = a.main === hex(away.primary) ? away.secondary : away.primary, main = luminance(other) < 0.02 ? 0x14171d : other
  if (apart(h.main, hex(main)) <= 90) return a
  return { main: hex(main), alt: a.main, edge: luminance(main) > 0.35 ? hex(main) : a.edge, on: luminance(main) > 0.42 ? '#0b0f18' : '#ffffff' }
}

/** A club's colours as the graphics' custom properties. */
const vars = (c: Colors): CSSProperties => ({ '--bc-team': c.main, '--bc-alt': c.alt, '--bc-edge': c.edge, '--bc-on': c.on }) as CSSProperties

function split(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/)
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] ?? name }
}

function initialLast(name: string): string {
  const { first, last } = split(name)
  return first ? `${first[0]}. ${last}` : last
}

const posLabel = (p: string): string => (p === 'LW' || p === 'RW' ? p : p)

/* ─────────────────────────── face cut-out ─────────────────────────── */

const faceCache = new Map<string, Portrait | null>()

/** Facepack cut-out when the mod has one; a clean silhouette otherwise. Never a
 *  broken image. */
export function FaceCutout(props: { player: BroadcastPlayer | undefined; color: string; className?: string; style?: CSSProperties }): JSX.Element {
  const { player } = props
  const faceId = player?.faceId
  const [portrait, setPortrait] = useState<Portrait | null>(faceId ? faceCache.get(faceId) ?? null : null)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    if (!faceId || faceCache.has(faceId)) return
    let live = true
    void getPortrait(faceId).then((p) => {
      faceCache.set(faceId, p)
      if (live) setPortrait(p)
    })
    return () => { live = false }
  }, [faceId])
  const sweater = useFaceSweater(faceId, !!portrait?.mask)
  const initials = player ? player.name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() : ''
  return (
    <div className={`bc-face ${props.className ?? ''}`} style={props.style}>
      {portrait && !broken ? (
        <PortraitImage portrait={portrait} sweater={sweater} size={256} alt="" fill onError={() => setBroken(true)} />
      ) : (
        <svg viewBox="0 0 100 106" aria-hidden>
          <defs>
            <linearGradient id="bcsil" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#5b6680" />
              <stop offset="1" stopColor="#2b3346" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="38" r="22" fill="url(#bcsil)" />
          <path d="M8 106c2-26 20-40 42-40s40 14 42 40z" fill="url(#bcsil)" />
          <path d="M8 106c2-26 20-40 42-40s40 14 42 40z" fill={props.color} opacity="0.35" />
          <text x="50" y="96" textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff" opacity="0.85">{initials}</text>
        </svg>
      )}
    </div>
  )
}

/* ─────────────────────────── scorebug ─────────────────────────── */

export function Scorebug(props: {
  ctx: BroadcastContext
  view: MatchView | null
  pp: PowerPlayWindow | null
  ppRemaining: string | null
  /** An instant replay is on screen: tag it (the caller holds the live score/clock). */
  replay?: boolean
  /** Shots on goal so far (F-24): the TV bug's shot count. */
  sog?: { home: number; away: number } | null
}): JSX.Element {
  const { ctx, view } = props
  const per = view ? (view.period > 3 ? 'OT' : `${view.period}${['ST', 'ND', 'RD'][view.period - 1] ?? 'TH'}`) : '1ST'
  const away = teamInk(ctx.awayColors)
  const home = teamInk(ctx.homeColors)
  return (
    <div className="bc-scorebug bc-num">
      <div className="team" style={vars(away)}>
        <span className="abbr">{ctx.awayAbbr}</span>
        <span className="score">{view?.awayScore ?? 0}</span>
      </div>
      <div className="team" style={vars(home)}>
        <span className="abbr">{ctx.homeAbbr}</span>
        <span className="score">{view?.homeScore ?? 0}</span>
      </div>
      <div className="clock">
        <span className="per">{per}</span>
        <span>{view?.clock ?? '20:00'}</span>
      </div>
      {props.sog && (
        <div className="sog" title={`Shots on goal: ${ctx.awayAbbr} ${props.sog.away}, ${ctx.homeAbbr} ${props.sog.home}`}>
          <span className="lab">SOG</span>
          <span>{props.sog.away}</span>
          <span className="sep">·</span>
          <span>{props.sog.home}</span>
        </div>
      )}
      {props.pp && (
        <div className="pp">PP {props.pp.side === 'home' ? ctx.homeAbbr : ctx.awayAbbr} {props.ppRemaining ?? ''}</div>
      )}
      {props.replay && <div className="replay">REPLAY</div>}
    </div>
  )
}

/* ─────────────────────────── graphics ─────────────────────────── */

function colorsFor(ctx: BroadcastContext, side: 'home' | 'away'): Colors {
  return side === 'home' ? teamInk(ctx.homeColors) : awayInk(ctx.homeColors, ctx.awayColors)
}

export function ArenaTitle({ ctx }: { ctx: BroadcastContext }): JSX.Element {
  const a = colorsFor(ctx, 'away')
  const h = colorsFor(ctx, 'home')
  return (
    <div className="bc-full" style={{ '--bc-away': a.main, '--bc-home': h.main } as CSSProperties}>
      <div className="bc-title">
        <div className="kicker">{ctx.playoff ? 'PLAYOFF HOCKEY · TONIGHT' : 'TONIGHT'}</div>
        {ctx.arenaName && <div className="arena bc-caps">{ctx.arenaName}</div>}
        <div className="matchup">
          <div className="side">
            <CrestView teamId={ctx.awayTeamId} abbr={ctx.awayAbbr} colors={ctx.awayColors} className="bc-crest big" />
            <div className="nm">{ctx.awayName}</div>
            <div className="rec bc-num">{ctx.away.record}</div>
          </div>
          <div className="at">@</div>
          <div className="side">
            <CrestView teamId={ctx.homeTeamId} abbr={ctx.homeAbbr} colors={ctx.homeColors} className="bc-crest big" />
            <div className="nm">{ctx.homeName}</div>
            <div className="rec bc-num">{ctx.home.record}</div>
          </div>
        </div>
        <div className="bar" />
      </div>
    </div>
  )
}

/** Over the light show: who, where, and what they bring. The house stays in the picture. */
export function ShowTitle({ ctx }: { ctx: BroadcastContext }): JSX.Element {
  const side = (s: 'home' | 'away'): JSX.Element => (
    <div className={`side ${s === 'home' ? 'r' : ''}`} style={vars(colorsFor(ctx, s))}>
      <CrestView teamId={s === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={s === 'home' ? ctx.homeAbbr : ctx.awayAbbr} colors={s === 'home' ? ctx.homeColors : ctx.awayColors} className="crest bc-crest" />
      <div className="who">
        <div className="nm">{s === 'home' ? ctx.homeName : ctx.awayName}</div>
        <div className="rec bc-num">{s === 'home' ? ctx.home.record : ctx.away.record}</div>
      </div>
    </div>
  )
  return (
    <div className="bc-show">
      <div className="where">{ctx.playoff ? 'Playoffs' : 'Tonight'}{ctx.arenaName ? `, ${ctx.arenaName}` : ''}</div>
      <div className="row">{side('away')}{side('home')}</div>
    </div>
  )
}

/** One man over the action: number, name, and his season (or the facts he comes with). */
export function ManPlate(props: { ctx: BroadcastContext; playerId: string; kicker: string; facts: Array<[string, string]> }): JSX.Element | null {
  const { ctx } = props
  const p = ctx.players[props.playerId]
  if (!p) return null
  const c = colorsFor(ctx, p.side), { first, last } = split(p.name)
  return (
    <div className="bc-lt bc-man" style={vars(c)}>
      <div className="panel bc-texture" />
      <FaceCutout player={p} color={c.main} className="face" />
      <CrestView teamId={p.side === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={p.side === 'home' ? ctx.homeAbbr : ctx.awayAbbr}
        colors={p.side === 'home' ? ctx.homeColors : ctx.awayColors} className="crest bc-crest" />
      <div className="body">
        <div className="numpos bc-num">
          <span className="n">{p.jerseyNumber ?? ''}</span>
          <span className="p">{posLabel(p.position)}</span>
        </div>
        <div className="who">
          <div className="kick">{props.kicker}</div>
          <div className="name bc-caps">
            {first && <span className="first">{first}</span>}
            <span className="last">{last}</span>
          </div>
          <div className="facts bc-num">
            {props.facts.length > 0
              ? props.facts.map(([k, v]) => <div className="fact" key={k}><div className="k">{k}</div><div className="v">{v}</div></div>)
              : <div className="fact"><div className="v">{p.seasonLine}</div></div>}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Two men or two clubs, side by side, the numbers between them. */
export function HeadToHead(props: { ctx: BroadcastContext; d: Extract<OverlayCue['data'], { kind: 'headToHead' }> }): JSX.Element {
  const { ctx, d } = props
  const end = (s: 'home' | 'away'): JSX.Element => {
    const id = s === 'home' ? d.homeId : d.awayId, p = id ? ctx.players[id] : undefined, c = colorsFor(ctx, s), form = d.form?.[s]
    return (
      <div className={`end ${s === 'home' ? 'r' : ''}`} style={vars(c)}>
        {p ? <FaceCutout player={p} color={c.main} className="face" />
          : <CrestView teamId={s === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={s === 'home' ? ctx.homeAbbr : ctx.awayAbbr} colors={s === 'home' ? ctx.homeColors : ctx.awayColors} className="crest bc-crest" />}
        <div className="nm">{p ? split(p.name).last : s === 'home' ? ctx.homeAbbr : ctx.awayAbbr}</div>
        {form && <div className="form">{[...form].reverse().map((g, i) => <span key={i} className={g}>{g}</span>)}</div>}
      </div>
    )
  }
  return (
    <div className="bc-h2h">
      <div className="ttl">{d.title}</div>
      <div className="pan">
        {end('away')}
        <div className="rows bc-num">
          {d.rows.map(([k, a, h]) => <div className="r" key={k}><span className="a">{a}</span><span className="k">{k}</span><span className="h">{h}</span></div>)}
        </div>
        {end('home')}
      </div>
    </div>
  )
}

export function StoryCard(props: { ctx: BroadcastContext; title: string; detail: string; playerId?: string; side: 'home' | 'away' }): JSX.Element {
  const c = colorsFor(props.ctx, props.side)
  const p = props.playerId ? props.ctx.players[props.playerId] : undefined
  return (
    <div className="bc-card bc-texture" style={vars(c)}>
      {p && <FaceCutout player={p} color={c.main} className="face" />}
      <div className="txt">
        <div className="k">{props.title}</div>
        <div className="d">{props.detail}</div>
      </div>
    </div>
  )
}

export function StartingLineup({ ctx, side }: { ctx: BroadcastContext; side: 'home' | 'away' }): JSX.Element {
  const c = colorsFor(ctx, side)
  const lu = side === 'home' ? ctx.home : ctx.away
  const order = ['C', 'LW', 'RW', 'D', 'D', 'G']
  return (
    <div className="bc-full">
      <div className="bc-lineup bc-texture" style={vars(c)}>
        <div className="hd">
          <CrestView teamId={side === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={side === 'home' ? ctx.homeAbbr : ctx.awayAbbr}
            colors={side === 'home' ? ctx.homeColors : ctx.awayColors} className="bc-crest mid" />
          <div>
            <div className="t">STARTING LINEUP</div>
            <div className="n">{side === 'home' ? ctx.homeName : ctx.awayName}</div>
          </div>
        </div>
        <div className="row">
          {lu.starters.map((id, i) => {
            const p = ctx.players[id]
            if (!p) return null
            return (
              <div className="pl" key={id}>
                <FaceCutout player={p} color={c.main} className="face" />
                <div className="pos">{p.position === 'G' ? 'G' : order[i] ?? p.position}{p.jerseyNumber !== undefined ? ` · #${p.jerseyNumber}` : ''}</div>
                <div className="ln bc-caps">{split(p.name).last}</div>
                <div className="sl bc-num">{p.seasonLine}</div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function GoalieTape({ ctx }: { ctx: BroadcastContext }): JSX.Element {
  const g = (side: 'home' | 'away'): JSX.Element => {
    const id = side === 'home' ? ctx.home.goalieId : ctx.away.goalieId
    const p = id ? ctx.players[id] : undefined
    const c = colorsFor(ctx, side)
    return (
      <div className="g">
        <FaceCutout player={p} color={c.main} className="face" />
        <div className="nm bc-caps">{p ? split(p.name).last : '—'}</div>
        <div className="stat bc-num">{p?.seasonLine ?? ''}</div>
      </div>
    )
  }
  return (
    <div className="bc-full">
      <div className="bc-tape bc-texture">
        {g('away')}
        <div className="mid">IN GOAL<br />TONIGHT</div>
        {g('home')}
      </div>
    </div>
  )
}

export function GoalLowerThird(props: { ctx: BroadcastContext; cue: Extract<OverlayCue['data'], { kind: 'lowerThird' }> }): JSX.Element {
  const { ctx } = props
  const goal = props.cue.goal
  const p = ctx.players[goal.scorerId]
  const c = colorsFor(ctx, goal.side)
  const { first, last } = split(p?.name ?? '')
  const assists = goal.assistIds.map((a) => initialLast(ctx.players[a]?.name ?? a).toUpperCase()).join(', ')
  const tag = goal.strength === 'pp' ? 'PPG' : goal.strength === 'sh' ? 'SHG' : goal.strength === 'en' ? 'EN' : goal.goalsTonight === 3 ? 'HAT TRICK' : null
  const per = goal.period > 3 ? 'OT' : `${goal.period}${['ST', 'ND', 'RD'][goal.period - 1] ?? 'TH'}`
  return (
    <div className="bc-lt" style={vars(c)}>
      <div className="panel bc-texture" />
      <FaceCutout player={p} color={c.main} className="face" />
      <CrestView teamId={goal.side === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={goal.side === 'home' ? ctx.homeAbbr : ctx.awayAbbr}
        colors={goal.side === 'home' ? ctx.homeColors : ctx.awayColors} className="crest bc-crest" />
      <div className="body">
        <div className="numpos bc-num">
          <span className="n">{p?.jerseyNumber ?? '—'}</span>
          <span className="p">{posLabel(p?.position ?? '')}</span>
        </div>
        <div className="who">
          <div className="name bc-caps">
            {first && <span className="first">{first}</span>}
            <span className="last">{last}</span>
          </div>
          <div className="rule" />
          <div className="facts">
            <div className="fact"><div className="k">GOAL</div><div className="v bc-num">{goal.elapsed} {per}</div></div>
            <div className="fact"><div className="k">{goal.assistIds.length > 1 ? 'ASSISTS' : 'ASSIST'}</div><div className="v">{assists || 'UNASSISTED'}</div></div>
          </div>
        </div>
        {tag && <div className="tag">{tag}</div>}
      </div>
    </div>
  )
}

/** Which club stands on the left of the picture now, from where its men are drawn (null = cannot tell). */
export function homeOnLeft(projector: BroadcastProjector | null, home: readonly string[], away: readonly string[]): boolean | null {
  const mean = (ids: readonly string[]): number | null => {
    const xs = ids.map((id) => projector?.projectPlayer(id)?.x).filter((x): x is number => x !== undefined)
    return xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null
  }
  const h = mean(home)
  const a = mean(away)
  return h === null || a === null ? null : h <= a
}

/** Before a drop: the two lines on the ice, forwards over defence, each club on the side it stands on in the picture. */
export function FaceoffLines(props: { ctx: BroadcastContext; home: string[]; away: string[]; projector?: BroadcastProjector | null }): JSX.Element {
  const { ctx } = props
  // (looked at once, just after the cut to the draw: the plate never swaps over while it is up)
  const [left, setLeft] = useState<'home' | 'away' | null>(props.projector ? null : 'home')
  useEffect(() => {
    if (left) return
    const t = setTimeout(() => setLeft(homeOnLeft(props.projector ?? null, props.home, props.away) === false ? 'away' : 'home'), 140)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const names = useMemo(() => Object.fromEntries(Object.entries(ctx.players).map(([id, p]) => [id, p?.name])), [ctx.players])
  const isD = (id: string): boolean => /D$/.test(ctx.players[id]?.position ?? '')
  const row = (ids: string[], cls: string): JSX.Element | null => ids.length === 0 ? null : (
    // (three long names: smaller letters, never a cut name)
    <div className={cls} style={{ '--fit': Math.max(0.68, Math.min(1, 21 / ids.reduce((n, id) => n + plateName(id, names).length, 0))) } as CSSProperties}>
      {ids.map((id) => (
        <span className="man" key={id}>
          <span className="n bc-num">{ctx.players[id]?.jerseyNumber ?? ''}</span>
          {plateName(id, names)}
        </span>
      ))}
    </div>
  )
  // (three names a row: a power play's fourth and fifth forward stand at the points, in the defencemen's row)
  const rows = (ids: string[]): [string[], string[]] => {
    const f = ids.filter((id) => !isD(id))
    return [f.slice(0, 3), [...f.slice(3), ...ids.filter(isD)]]
  }
  const team = (side: 'home' | 'away', ids: string[]): JSX.Element => (
    <div className={`side ${side === (left ?? 'home') ? 'l' : 'r'}`} style={vars(colorsFor(ctx, side))}>
      <CrestView teamId={side === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={side === 'home' ? ctx.homeAbbr : ctx.awayAbbr}
        colors={side === 'home' ? ctx.homeColors : ctx.awayColors} className="crest bc-crest" />
      <div className="men bc-caps">
        {row(rows(ids)[0], 'fwd')}
        {row(rows(ids)[1], 'def')}
      </div>
    </div>
  )
  return (
    <div className="bc-lines" style={left ? undefined : { visibility: 'hidden' }}>
      {left === 'away' ? <>{team('away', props.away)}{team('home', props.home)}</> : <>{team('home', props.home)}{team('away', props.away)}</>}
    </div>
  )
}

/** What a replay is of, and which look this is. */
export function ReplayPlate(props: { ctx: BroadcastContext; side: 'home' | 'away'; kicker: string | null; text: string }): JSX.Element {
  return (
    <div className="bc-replay" role="status" aria-live="polite" style={vars(colorsFor(props.ctx, props.side))}>
      {props.kicker && <div className="k">{props.kicker}</div>}
      <div className="t">{props.text}</div>
    </div>
  )
}

/** How long the wipe takes to cover the picture; the whole pass is 0.56 s (broadcast.css). */
export const WIPE_COVER_MS = 230

/**
 * Into a replay and out of it: three boards slide in from opposite sides, like a line change, meet edge to edge with the
 * club's crest across the middle one, and carry on out the way they were going. The jump is made while they are shut.
 */
export function ReplayWipe(props: { ctx: BroadcastContext; side: 'home' | 'away'; onStart: () => void; onDone: () => void }): JSX.Element {
  const { ctx, side } = props
  const c = colorsFor(ctx, side)
  return (
    <div className="bc-wipe" aria-hidden style={vars(c)}>
      <i className="a" onAnimationStart={props.onStart} />
      <i className="b">
        <CrestView teamId={side === 'home' ? ctx.homeTeamId : ctx.awayTeamId} abbr={side === 'home' ? ctx.homeAbbr : ctx.awayAbbr}
          colors={side === 'home' ? ctx.homeColors : ctx.awayColors} className="crest bc-crest" />
      </i>
      <i className="c" onAnimationEnd={props.onDone} />
    </div>
  )
}

/** The cards the faceoff plate gives way to: they sit where it does. */
const OVER_LINES = new Set<string>(['lowerThird', 'milestone', 'periodSummary', 'penaltyCall', 'injuryCard', 'fightCard', 'momentCaption', 'storyCard'])

export function MilestoneCard(props: { ctx: BroadcastContext; playerId: string; title: string; detail: string }): JSX.Element {
  const p = props.ctx.players[props.playerId]
  const c = colorsFor(props.ctx, p?.side ?? 'home')
  return (
    <div className="bc-milestone">
      <div className="top">MILESTONE</div>
      <div className="mid">
        <FaceCutout player={p} color={c.main} className="face" />
        <div className="big">{props.title}</div>
      </div>
      <div className="d">{props.detail}</div>
    </div>
  )
}

/** The penalty call: the offender, his team, the infraction and the minutes —
 *  up while he goes to the box. */
export function PenaltyCall(props: { ctx: BroadcastContext; playerId: string; infraction: string; minutes: number; also?: ReadonlyArray<{ playerId: string; infraction: string; minutes: number }> }): JSX.Element {
  const p = props.ctx.players[props.playerId]
  const side = p?.side ?? 'home'
  const c = colorsFor(props.ctx, side)
  const abbr = side === 'home' ? props.ctx.homeAbbr : props.ctx.awayAbbr
  const line = (d: { playerId: string; infraction: string; minutes: number }): string => {
    const what = d.infraction.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (m) => m.toUpperCase())
    const len = d.infraction.includes(' and ') ? `${d.minutes} minutes` : d.minutes >= 10 ? `${d.minutes}-minute misconduct` : d.minutes >= 5 ? `${d.minutes}-minute major` : `${d.minutes} minutes`
    return `${props.ctx.players[d.playerId]?.name ?? 'Unknown'} — ${what}, ${len}`
  }
  return (
    <div className="bc-card bc-texture" style={vars(c)}>
      {p && <FaceCutout player={p} color={c.main} className="face" />}
      <div className="txt">
        <div className="k">PENALTY · {abbr}</div>
        <div className="d">{line(props)}</div>
        {props.also?.map((d) => <div key={d.playerId} className="d">{line(d)}</div>)}
      </div>
    </div>
  )
}

/** A man hurt: who, what happened, how he got off (the line is the engine's facts, injuryWords.ts). */
export function InjuryCard(props: { ctx: BroadcastContext; playerId: string; line: string }): JSX.Element {
  const p = props.ctx.players[props.playerId]
  const side = p?.side ?? 'home'
  const c = colorsFor(props.ctx, side)
  return (
    <div className="bc-card bc-texture" style={vars(c)}>
      {p && <FaceCutout player={p} color={c.main} className="face" />}
      <div className="txt">
        <div className="k">INJURY · {side === 'home' ? props.ctx.homeAbbr : props.ctx.awayAbbr} · {p?.jerseyNumber !== undefined ? `#${p.jerseyNumber} ` : ''}{p?.name ?? 'Unknown'}</div>
        <div className="d">{props.line}</div>
      </div>
    </div>
  )
}

/** The FIGHT card: both men (home first), and the result as the scorebug prints it. */
export function FightCard(props: { ctx: BroadcastContext; homeId: string; awayId: string; winnerId: string | null; result: string; reason?: string | undefined }): JSX.Element {
  const hp = props.ctx.players[props.homeId]
  const ap = props.ctx.players[props.awayId]
  const lead = props.winnerId === props.awayId ? ap : hp
  const c = colorsFor(props.ctx, lead?.side ?? 'home')
  const tag = (p: typeof hp, abbr: string) => `${p?.jerseyNumber !== undefined ? `#${p.jerseyNumber} ` : ''}${p?.name ?? 'Unknown'} (${abbr})`
  return (
    <div className="bc-card bc-texture" style={vars(c)}>
      {lead && <FaceCutout player={lead} color={c.main} className="face" />}
      <div className="txt">
        <div className="k">FIGHT · {tag(ap, props.ctx.awayAbbr)} vs {tag(hp, props.ctx.homeAbbr)}</div>
        <div className="d">{props.reason ?? `${props.result}. Five-minute majors`}</div>
      </div>
    </div>
  )
}

export function MomentCaption(props: { caption: string }): JSX.Element {
  return (
    <div className="bc-caption">
      <span className="dot">★</span>
      <span className="c">{props.caption}</span>
    </div>
  )
}

export function PeriodSummary({ ctx, s }: { ctx: BroadcastContext; s: PeriodDetail }): JSX.Element {
  const label = s.final ? 'FINAL' : `END OF ${s.period > 3 ? 'OT' : `${s.period}${['ST', 'ND', 'RD'][s.period - 1] ?? 'TH'} PERIOD`}`
  const row = (side: 'away' | 'home'): JSX.Element => {
    // (a club's own scorers on its own line, by period: "1ST Quist 6:24, Eriksson (PP) 12:22")
    const periods = [...new Set(s.goals.map((g) => g.period ?? s.period))]
    const mine = periods.map((p) => ({ p, goals: s.goals.filter((g) => g.side === side && (g.period ?? s.period) === p) })).filter((x) => x.goals.length > 0)
    return (
      <div className="row" style={vars(colorsFor(ctx, side))}>
        <b className="club">{side === 'home' ? ctx.homeAbbr : ctx.awayAbbr}</b>
        <span className="who">
          {mine.map(({ p, goals }) => (
            <span className="per" key={p}>
              {s.final && <i>{p > 3 ? 'OT' : `${p}${['ST', 'ND', 'RD'][p - 1]}`}</i>}
              {goals.map((g) => `${split(ctx.players[g.playerId]?.name ?? '').last}${g.strength === 'ev' ? '' : ` (${g.strength.toUpperCase()})`} ${g.elapsed}`).join(', ')}
            </span>
          ))}
        </span>
        <span className="sog">{s[side].shots} SOG</span>
        <b className="g">{s[side].goals}</b>
      </div>
    )
  }
  return (
    <div className="bc-summary bc-texture bc-num">
      <div className="hd">{label}</div>
      {row('away')}
      {row('home')}
    </div>
  )
}

/* ─────────────────────────── on-ice tag ─────────────────────────── */

/** A tag's man moving this share of the frame in one frame is a camera cut: the tag snaps to him. */
export const TAG_CUT_FRAC = 0.12

/**
 * World-anchored player tag. Position is read from the projector every frame
 * and eased (critically damped) toward the target, then clamped inside the
 * frame — smooth follow, no jitter, and it never leaves the picture.
 */
export function PlayerTag(props: {
  ctx: BroadcastContext
  cue: Extract<OverlayCue['data'], { kind: 'playerTag' }>
  projector: BroadcastProjector | null
  bounds: { w: number; h: number }
  /** Static position when no projector is available (screenshots, 3D pending). */
  fallback?: { x: number; y: number }
}): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)
  const pos = useRef<{ x: number; y: number } | null>(null)
  const lastTarget = useRef<{ x: number; y: number } | null>(null)
  const { ctx, cue, projector, bounds } = props
  const p = ctx.players[cue.playerId]
  const side = p?.side ?? 'home'
  const c = colorsFor(ctx, side)
  const big = cue.role === 'goal' || cue.role === 'save' || cue.role === 'milestone'
  useEffect(() => {
    let raf = 0
    const step = (): void => {
      const target = projector?.projectPlayer(cue.playerId) ?? props.fallback ?? null
      const el = ref.current
      if (target && el) {
        // a camera cut moves every head across the frame in one frame: the tag
        // goes with its man at once (owner reel 2026-11b, 0:45.9: after the cut to
        // the scorer close-up the "2ND ASSIST" chip slid across the frame over
        // the scorer on its way to Maccelli, and read as his tag)
        const last = lastTarget.current
        const cut = !!last && Math.hypot(target.x - last.x, target.y - last.y) > TAG_CUT_FRAC * Math.max(bounds.w, bounds.h)
        lastTarget.current = target
        const cur = pos.current && !cut ? pos.current : target
        const k = pos.current && !cut ? 0.18 : 1
        const next = { x: cur.x + (target.x - cur.x) * k, y: cur.y + (target.y - cur.y) * k }
        pos.current = next
        const w = el.offsetWidth
        const h = el.offsetHeight
        const x = Math.max(6, Math.min(bounds.w - w - 6, next.x - w / 2))
        // Big tags ride above the player; assist chips sit just below theirs so a
        // goal-mouth scrum never stacks three graphics on one spot.
        const y = Math.max(6, Math.min(bounds.h - h - 6, big ? next.y - h - 18 : next.y + 16))
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
        el.style.opacity = '1'
      } else if (el && !target) {
        el.style.opacity = '0'
        lastTarget.current = null
        pos.current = null
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [projector, cue.playerId, bounds.w, bounds.h, props.fallback, big])
  if (!p) return null
  const num = p.jerseyNumber !== undefined ? `${p.position === 'G' ? 'G' : p.position}#${p.jerseyNumber}` : p.position
  return (
    <div ref={ref} className={`bc-tag ${big ? '' : 'small'}`} style={{ ...vars(c), opacity: 0, zIndex: big ? 3 : 1 }}>
      {big ? (
        <div className="inner">
          <FaceCutout player={p} color={c.main} className="face" />
          <div className="row1">
            <span className="goal">{cue.label}</span>
            {cue.stat && <span className="stat bc-num">{cue.stat}</span>}
          </div>
          <div className="row2">
            <span className="nm bc-caps">{initialLast(p.name)}</span>
            <span className="np bc-num">{num}</span>
          </div>
        </div>
      ) : (
        <span className="chip">{cue.label}</span>
      )}
    </div>
  )
}

/* ─────────────────────────── the layer ─────────────────────────── */

type Variant = { initial: Record<string, number>; animate: Record<string, number>; exit: Record<string, number> }
const enter: Variant = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 8 } }
const fade: Variant = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
const ease = { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] as [number, number, number, number] }

export function BroadcastOverlayLayer(props: {
  ctx: BroadcastContext
  live: OverlayCue[]
  projector: BroadcastProjector | null
  bounds: { w: number; h: number }
  tagFallback?: (playerId: string) => { x: number; y: number } | undefined
}): JSX.Element {
  const { ctx } = props
  return (
    <AnimatePresence>
      {props.live.map((cue) => {
        const d = cue.data
        let node: JSX.Element | null = null
        let variant: Variant = enter
        switch (d.kind) {
          case 'showTitle': node = <ShowTitle ctx={ctx} />; break
          case 'manPlate': node = <ManPlate ctx={ctx} playerId={d.playerId} kicker={d.kicker} facts={d.facts} />; break
          case 'headToHead': node = <HeadToHead ctx={ctx} d={d} />; break
          case 'arenaTitle': node = <ArenaTitle ctx={ctx} />; variant = fade; break
          case 'storyCard': node = <StoryCard ctx={ctx} title={d.title} detail={d.detail} side={d.side} {...(d.playerId ? { playerId: d.playerId } : {})} />; break
          case 'startingLineup': node = <StartingLineup ctx={ctx} side={d.side} />; variant = fade; break
          case 'goalieTape': node = <GoalieTape ctx={ctx} />; variant = fade; break
          case 'lowerThird': node = <GoalLowerThird ctx={ctx} cue={d} />; break
          case 'milestone': node = <MilestoneCard ctx={ctx} playerId={d.playerId} title={d.title} detail={d.detail} />; break
          case 'momentCaption': node = <MomentCaption caption={d.caption} />; break
          case 'periodSummary': node = <PeriodSummary ctx={ctx} s={d.summary} />; break
          case 'playerTag': {
            const fb = props.tagFallback?.(d.playerId)
            node = <PlayerTag ctx={ctx} cue={d} projector={props.projector} bounds={props.bounds} {...(fb ? { fallback: fb } : {})} />
            variant = fade
            break
          }
          case 'powerPlay': node = null; break
          case 'penaltyCall': node = <PenaltyCall ctx={ctx} playerId={d.playerId} infraction={d.infraction} minutes={d.minutes} {...(d.also ? { also: d.also } : {})} />; break
          case 'injuryCard': node = <InjuryCard ctx={ctx} playerId={d.playerId} line={d.line} />; break
          case 'faceoffLines': node = props.live.some((c) => OVER_LINES.has(c.data.kind)) ? null : <FaceoffLines ctx={ctx} home={d.home} away={d.away} projector={props.projector} />; break
          case 'fightCard': node = <FightCard ctx={ctx} homeId={d.homeId} awayId={d.awayId} winnerId={d.winnerId} result={d.result} reason={d.reason} />; break
        }
        if (!node) return null
        return (
          <motion.div key={cue.id} style={{ position: 'absolute', inset: 0, zIndex: d.kind === 'playerTag' && d.role !== 'assist1' && d.role !== 'assist2' ? 3 : 1 }} transition={ease} {...variant}>
            {node}
          </motion.div>
        )
      })}
    </AnimatePresence>
  )
}
