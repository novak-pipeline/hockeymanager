/**
 * The screen between the click and the ice (Max, 2026-12-25: the match froze on opening and its buttons were dead). Up at once,
 * in the broadcast's own graphics: the two clubs, their records, who is in goal, and a bar that moves only when something is done.
 * It says what is known: a goalie or a building appears when the engine has named him, never a guess.
 */
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { BroadcastContext, BroadcastPlayer } from '@engine/story/broadcastStorylines'
import type { DashboardView } from '@engine/career/views'
import type { OpeningStep } from '../../../render3d/opening'
import type { WatchMode } from '../../../render2d/playbackDirector'
import { WATCH_MODES } from '../../lib/watchModes'
import { CrestView, useClubColors } from '../Crest'
import { awayInk, FaceCutout, teamInk, type Colors } from './BroadcastOverlays'
import './broadcast.css'

export interface OpeningClub { teamId: string; abbr: string; name: string; record: string; colors?: { primary: number; secondary: number } | undefined; goalie?: BroadcastPlayer | undefined }
export interface OpeningFacts { home?: OpeningClub; away?: OpeningClub; where: string }
/** The engine's share of the bar when a game is made first; the 3D picture has the rest. */
export const ENGINE_SHARE = 0.35

const SAYS: Record<OpeningStep | 'game', string> = {
  game: 'Setting up the game',
  models: 'Loading the players',
  building: 'Building the arena',
  programs: 'Preparing the picture',
  players: 'Dressing both teams',
}

/** Tonight as the broadcast knows it: everything. */
export function openingFromContext(ctx: BroadcastContext): OpeningFacts {
  const club = (side: 'home' | 'away'): OpeningClub => {
    const l = ctx[side], home = side === 'home'
    return { teamId: home ? ctx.homeTeamId : ctx.awayTeamId, abbr: home ? ctx.homeAbbr : ctx.awayAbbr, name: home ? ctx.homeName : ctx.awayName,
      colors: home ? ctx.homeColors : ctx.awayColors, record: l.record, goalie: l.goalieId ? ctx.players[l.goalieId] : undefined }
  }
  return { home: club('home'), away: club('away'), where: `${ctx.playoff ? 'Playoffs' : 'Tonight'}${ctx.arenaName ? `, ${ctx.arenaName}` : ''}` }
}

/** Tonight as the desk knows it at the click: the clubs and their records. */
export function openingFromDashboard(d: DashboardView | null): OpeningFacts {
  const next = d?.nextGame
  // (his next game is not the next day's: the engine may find nothing to show him, so nobody is announced yet)
  if (!d || !next || (!next.series && next.day > d.day + 1)) return { where: 'Tonight' }
  const s = d.userTeam.standing
  const mine: OpeningClub = { teamId: d.userTeam.teamId, abbr: d.userTeam.abbreviation, name: d.userTeam.name, record: next.series ? '' : `${s.wins}-${s.losses}-${s.overtimeLosses}` }
  const theirs: OpeningClub = { teamId: next.opponentTeamId, abbr: next.opponentAbbr, name: next.opponentName, record: next.series ? '' : next.opponentRecord }
  return { home: next.home ? mine : theirs, away: next.home ? theirs : mine, where: next.series ? next.series.roundName : 'Tonight' }
}

const inkVars = (c: Colors): CSSProperties => ({ '--bc-team': c.main, '--bc-alt': c.alt, '--bc-edge': c.edge, '--bc-on': c.on }) as CSSProperties
const PLAIN = { primary: 0x2a3550, secondary: 0xdfe6f2 }

export function MatchLoading(props: { facts: OpeningFacts; share: number; step: OpeningStep | 'game'; onLeave?: () => void
  /** How he will watch, asked while it loads: the picked one, and what a pick does. */
  mode?: WatchMode | null; onMode?: (m: WatchMode) => void }): JSX.Element {
  const { facts } = props
  const known = { home: useClubColors(facts.home?.teamId), away: useClubColors(facts.away?.teamId) }
  const colors = { home: facts.home?.colors ?? known.home ?? PLAIN, away: facts.away?.colors ?? known.away ?? PLAIN }
  const ink = { home: teamInk(colors.home), away: awayInk(colors.home, colors.away) }
  const pct = Math.round(Math.max(0, Math.min(1, props.share)) * 100)
  const side = (s: 'home' | 'away'): JSX.Element | null => {
    const club = facts[s]
    if (!club) return null
    const g = club.goalie
    return (
      <div className={`side ${s === 'home' ? 'r' : ''}`} style={inkVars(ink[s])}>
        <div className="club">
          <CrestView teamId={club.teamId} abbr={club.abbr} name={club.name} colors={colors[s]} className="crest bc-crest" />
          <div className="who">
            <div className="nm">{club.name}</div>
            <div className="rec bc-num">{club.record}</div>
          </div>
        </div>
        <div className={`goalie ${g ? 'on' : ''}`}>
          {g && <>
            <FaceCutout player={g} color={ink[s].main} className="face" />
            <div className="who">
              <div className="k">In goal</div>
              <div className="nm">{g.name}</div>
              {/* (no line before his first game of the season) */}
              {!g.seasonLine.startsWith('—') && <div className="rec bc-num">{g.seasonLine}</div>}
            </div>
          </>}
        </div>
      </div>
    )
  }
  return createPortal(
    <div className="match-loading" data-testid="match-loading">
      <div className="bc-loading">
        <div className="where">{facts.where}</div>
        <div className="row">{side('away')}{side('home')}</div>
        {props.onMode && (
          <div className="modes" role="group" aria-label="How to watch">
            {WATCH_MODES.map((m) => (
              <button key={m.mode} className={props.mode === m.mode ? 'on' : ''} aria-pressed={props.mode === m.mode} title={m.desc} onClick={() => props.onMode!(m.mode)}>
                <b>{m.title}</b><span className="bc-num">{m.time}</span>
              </button>
            ))}
          </div>
        )}
        <div className="track" role="progressbar" aria-label="Loading the match" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
          style={{ '--bc-away': ink.away.main, '--bc-home': ink.home.main } as CSSProperties}>
          <div className="fill" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <div className="foot">
          <span className="now">{SAYS[props.step]}{props.onMode ? (props.mode ? '. Starts by itself when it is ready' : '. Pick how you want to watch') : ''}</span>
          <span className="bc-num">{pct}%</span>
          {props.onLeave && <button className="btn btn-ghost" onClick={props.onLeave}>Leave game</button>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
