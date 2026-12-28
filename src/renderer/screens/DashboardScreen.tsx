import { useState } from 'react'
import { managedSeasonLabel } from '../../engine/shared/seasonLabel'
import { isBreakingNews, type NewsCategory } from '@domain'
import type {
  BoardSummaryView,
  CalendarView,
  BoxScoreView,
  DashboardView,
  InboxView,
  OffseasonView,
} from '../../worker/protocol'
import { useShellActions } from '../components/ActionsContext'
import { PlayerLink, TeamLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { fmtDate, fmtMoney } from '../components/format'
import { newestFirst } from '../../engine/career/inboxHygiene'
import { dayToDateISO, type StandingRowView, type WeekLoadView, type WeekPlanView } from '../../engine/career/views'
import { TeamCrest } from '../components/Crest'
import { OverallStars } from '../components/Stars'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { Icon } from '../components/primitives'
import { CategoryIcon, Icons } from '../components/icons'
import { useClient, useScreenData } from '../hooks/useSim'
import { SPAN_RGB, spanDayOf, spanRange } from '../lib/calendarSpans'
import { bumpRefresh, toast } from '../components/store'
import { StorylineList } from '../components/Storylines'
import { OpeningNightCard } from '../components/OpeningNightCard'
import { t } from '../i18n'
import { injuryOutText } from '../lib/injuryText'
import { outdoorLine } from '../lib/soulText'
import { col } from '../i18n/columns'
import { intlStageLabel } from './IntlLivePanel'

/* ── category metadata ── */
const CAT_COLOR: Record<NewsCategory, string> = {
  result: 'var(--violet-h)', injury: 'var(--red)', trade: 'var(--amber)',
  contract: 'var(--amber)', draft: 'var(--cyan)', award: 'var(--amber)',
  league: 'var(--muted)', milestone: 'var(--amber)', playoffs: 'var(--amber)',
  scouting: 'var(--cyan)',
}

/* ═══════════════════════════════════════════════════════════════
   Main screen
   ═══════════════════════════════════════════════════════════════ */

/** Club home screen: FM24-style 3-col card grid. */
/** Optional dashboard panels the user can hide (core panels stay always-on). */
const OPTIONAL_PANELS: Array<{ key: string; label: string }> = [
  { key: 'injuries', label: 'Injuries' },
  { key: 'storylines', label: 'Storylines' },
  { key: 'topScorers', label: 'Top scorers' },
]
const HIDDEN_PANELS_KEY = 'hg.dash.hiddenPanels'

function loadHiddenPanels(): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_PANELS_KEY)
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
  } catch {
    return new Set()
  }
}
function saveHiddenPanels(s: Set<string>): void {
  try {
    localStorage.setItem(HIDDEN_PANELS_KEY, JSON.stringify([...s]))
  } catch {
    /* ignore */
  }
}

/** A small "Customize" popover listing the optional panels with show/hide checkboxes. */
function CustomizeMenu(props: { hidden: Set<string>; onToggle: (key: string) => void }): JSX.Element {
  return (
    <details className="dash-customize" style={{ position: 'relative' }}>
      <summary className="btn btn-ghost btn-sm" title="Customize the dashboard panels" style={{ listStyle: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        <Icon size={14}><Icons.Settings /></Icon> <span className="dash-customize-label">Customize</span>
      </summary>
      <div
        style={{
          position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 30,
          background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)',
          padding: '8px 10px', minWidth: 180, boxShadow: 'var(--violet-glow)',
        }}
      >
        <div className="muted small" style={{ marginBottom: 6 }}>Show panels</div>
        {OPTIONAL_PANELS.map((p) => (
          <label key={p.key} className="row" style={{ gap: 8, padding: '3px 0', cursor: 'pointer' }}>
            <input type="checkbox" checked={!props.hidden.has(p.key)} onChange={() => props.onToggle(p.key)} />
            <span className="small">{p.label}</span>
          </label>
        ))}
      </div>
    </details>
  )
}

export function DashboardScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const actions = useShellActions()

  const { data, loading, error } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null)
  )

  const { data: inbox } = useScreenData<InboxView>(
    () => client.getInbox(),
    (r) => (r.type === 'inbox' ? r.inbox : null)
  )

  const { data: squad } = useScreenData(
    () => client.getSquad(),
    (r) => (r.type === 'squad' ? r.squad : null)
  )

  const { data: calendar } = useScreenData(
    () => client.getCalendar(),
    (r) => (r.type === 'calendar' ? r.calendar : null)
  )

  const { data: boxScore } = useScreenData<BoxScoreView | null>(
    () => client.getLastBoxScore(),
    (r) => (r.type === 'boxScore' ? r.boxScore : null)
  )

  const [hiddenPanels, setHiddenPanels] = useState<Set<string>>(() => loadHiddenPanels())
  const togglePanel = (key: string): void => {
    setHiddenPanels((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      saveHiddenPanels(next)
      return next
    })
  }

  if (error) {
    return (
      <section>
        <ScreenHeader title={t('screen.dashboard')} />
        <Notice kind="warn">{error}</Notice>
      </section>
    )
  }
  if (!data) {
    return (
      <section>
        <ScreenHeader title={t('screen.dashboard')} />
        <Notice kind="info">{loading ? 'Loading…' : 'No dashboard data yet.'}</Notice>
      </section>
    )
  }

  const d = data
  const shown = (key: string): boolean => !hiddenPanels.has(key)

  return (
    <section className="dash-viewport">
      {/* hero identity band */}
      <DashHero d={d} customize={<CustomizeMenu hidden={hiddenPanels} onToggle={togglePanel} />} />

      {/* Banners share one wrapping row (QA 1366x768: stacked full-width
          banners pushed the Week Ahead and its "Full calendar" off the screen). */}
      <div className="dash-banners">
      {d.openingNight && <OpeningNightCard view={d.openingNight} />}
      {d.intlWatch && <IntlWatchBanner view={d.intlWatch} />}
      {d.championTeamName !== null && (
        <div className="dash-banner">
          <Icon size={20}><Icons.Trophy /></Icon>
          <span>{d.championTeamName} are the {d.year + 1} champions</span>
        </div>
      )}

      {d.gmFired && (
        <button
          className="dash-banner is-urgent"
          onClick={() => nav.navigate('gmCareer')}
        >
          <Icon size={18}><Icons.Briefcase /></Icon>
          <span>You've been let go. Review the GM job market to catch on with a new club.</span>
        </button>
      )}

      {d.deadlinePending && (
        <button
          className="dash-banner is-urgent"
          onClick={() => nav.navigate('trades')}
        >
          <Icon size={18}><Icons.Deadline /></Icon>
          <span>DEADLINE DAY — the trade window closes when you continue. Last chance to work the phones.</span>
        </button>
      )}

      {d.campPending && (
        <button
          className="dash-banner is-urgent"
          onClick={() => nav.navigate('trainingCamp')}
        >
          <Icon size={18}><Icons.Cut /></Icon>
          <span>
            {(d.campDay ?? 8) >= 8
              ? 'CUT DAY — the battles have verdicts. Make the calls before the opener, or the coach makes them for you.'
              : (d.campDay ?? 1) >= 5
                ? 'TRAINING CAMP — the first preseason game is in. One more, then cut day.'
              : (d.campDay ?? 1) >= 3
                ? 'TRAINING CAMP — the Blue-Red games are in. The preseason games settle the battles.'
                : 'TRAINING CAMP — the battles are named. Give a contender the look, then play the Blue-Red games.'}
          </span>
        </button>
      )}

      {d.devCampPending && (
        <button
          className="dash-banner"
          onClick={() => nav.navigate('devCamp')}
        >
          <Icon size={18}><Icons.DevCamp /></Icon>
          <span>Development camp is on the ice this week — the org kids, your staff's first live reads.</span>
        </button>
      )}

      {d.boardMeetingPending && (
        <button
          className="dash-banner"
          onClick={() => nav.navigate('boardMeeting')}
        >
          <Icon size={18}><Icons.Board /></Icon>
          <span>The preseason board meeting is waiting upstairs — the owner wants the season's plan before the opener.</span>
        </button>
      )}

      {d.ownerRequestPending && (
        <button
          className="dash-banner"
          onClick={() => nav.navigate('board')}
        >
          <Icon size={18}><Icons.Phone /></Icon>
          <span>The owner wants a word — respond on the Club Vision page.</span>
        </button>
      )}

      {(d.waiverClaimsAvailable ?? 0) > 0 && (
        <button
          className="dash-banner"
          onClick={() => nav.navigate('waivers')}
        >
          <Icon size={18}><Icons.Waivers /></Icon>
          <span>{d.waiverClaimsAvailable} player{d.waiverClaimsAvailable === 1 ? '' : 's'} on the waiver wire — click to review claims</span>
        </button>
      )}
      </div>


      {/* ── 3-col card grid ── */}
      <div className="dash-grid stagger">

        {/* ═══ LEFT COLUMN ═══ */}
        <div className="dash-col">

          {/* Injuries — only earns a panel when someone is actually hurt
              (health status lives in the status strip otherwise) */}
          {shown('injuries') && d.injuries.length > 0 && (
          <Panel title="Injuries">
            <div className="list">
              {d.injuries.map((p) => (
                <div key={p.playerId} className="row-between small" style={{ gap: 6 }}>
                  <span className="row" style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                    <span className="muted">{p.position}</span>
                    <PlayerLink playerId={p.playerId} name={p.name} />
                  </span>
                  <span className="chip chip-danger" style={{ display: 'block', minWidth: 0, whiteSpace: 'normal', textAlign: 'right' }}>
                    {p.injury.description} · {injuryOutText(p.injury)}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
          )}

          {/* Messages pane — the column's grower: fills to the bottom, scrolls */}
          <MessagesPane
            inbox={inbox ?? null}
            unread={d.unreadNews}
            onOpen={() => nav.navigate('inbox')}
            onOpenItem={(id) => nav.navigate('inbox', { newsId: id })}
            onMarkAllRead={() => {
              const ids = (inbox?.items ?? []).filter((i) => !i.read).map((i) => i.id)
              if (ids.length) void client.markNewsRead(ids).then(() => bumpRefresh())
            }}
          />

        </div>

        {/* ═══ CENTER COLUMN ═══ */}
        <div className="dash-col">

          {/* News hero — the day's story with the live storyline chips inside */}
          <NewsHero
            inbox={inbox ?? null}
            arcs={shown('storylines') ? (d.topArcs ?? []) : []}
            onOpenItem={(id) => nav.navigate('inbox', { newsId: id })}
          />

          {/* Next game — sized to content, right under the headline in season.
              (#8: this was the column's grower at the BOTTOM, and once the
              column overgrew the fold it was the panel that got cut off — now
              it always renders whole and the agenda below absorbs the slack.) */}
          {d.phase !== 'offseason' && (
          <Panel title={d.nextGame?.series ? `${d.nextGame.series.roundName} · Game ${d.nextGame.series.gameNumber}` : d.playoffWait ? t('po.through') : 'Next game'}>
            {d.nextGame ? (
              <div className="stack" style={{ gap: 6 }}>
                {d.nextGame.series && (
                  <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }} data-testid="dash-series">
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{d.nextGame.series.line}</span>
                    {d.nextGame.series.stakes && (
                      <span className={`chip ${/Game 7|deciding game|close it out/.test(d.nextGame.series.stakes) ? 'chip-danger' : 'chip-info'}`} style={{ fontSize: 11 }}>
                        {d.nextGame.series.stakes}
                      </span>
                    )}
                  </div>
                )}
                {/* Compact (QA 1366x768): the Watch button rides the opponent line and
                    the fixture facts share one line, so the Week Ahead below keeps
                    its room and its "Full calendar" link stays on screen. */}
                <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
                  <div className="scoreline dash-opponent" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden' }}>
                    <span className="muted" style={{ fontSize: 14 }}>{d.nextGame.home ? 'vs' : '@'}</span>
                    <TeamCrest
                      className="crest"
                      teamId={d.nextGame.opponentTeamId}
                      abbr={d.nextGame.opponentAbbr.slice(0, 2)}
                      style={{ width: 24, height: 24, fontSize: 10, flexShrink: 0 }}
                    />
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <TeamLink teamId={d.nextGame.opponentTeamId} name={d.nextGame.opponentName} />
                    </span>
                    {d.nextGame.rivalryLabel && (
                      <span className="chip chip-danger" style={{ fontSize: 12, flexShrink: 0 }}>
                        {d.nextGame.rivalryLabel}
                      </span>
                    )}
                    {d.nextGame.outdoor && (
                      <span className="chip chip-info" data-testid="outdoor-chip" title={outdoorLine(d.nextGame.outdoor)} style={{ fontSize: 12, flexShrink: 0 }}>
                        {t('outdoor.chip')}
                      </span>
                    )}
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => actions.watchNext()}
                    disabled={actions.busy}
                    style={{ flexShrink: 0 }}
                  >
                    Watch
                  </button>
                </div>
                <div className="muted small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {fmtDate(d.nextGame.date)} · {d.nextGame.home ? 'Home' : 'Away'}{d.nextGame.opponentRank > 0 ? ` · #${d.nextGame.opponentRank} in league` : ''} · {d.nextGame.opponentRecord}
                  {d.nextGame.opponentSystem && d.nextGame.opponentSystem !== '—' && (
                    <> · plays <span style={{ color: 'var(--accent)' }}>{d.nextGame.opponentSystem}</span></>
                  )}
                </div>
                {d.nextGame.allTime && (
                  <div className="muted small row dash-next-extra" style={{ gap: 5, alignItems: 'center' }} title="All-time series record from your club's history">
                    <Icon size={14}><Icons.History /></Icon> {d.nextGame.allTime}
                  </div>
                )}
                {d.nextGame.storyline && (
                  <div className="small dash-next-extra" style={{ color: 'var(--accent, #d6a056)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={d.nextGame.storyline}>
                    {d.nextGame.storyline}
                  </div>
                )}
                {d.nextGame.series?.story && (
                  <div className="small dash-next-extra" style={{ lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={d.nextGame.series.story}>
                    {d.nextGame.series.story}
                  </div>
                )}
              </div>
            ) : d.playoffWait ? (
              <div className="stack" style={{ gap: 4 }} data-testid="dash-playoff-wait">
                <span>{d.playoffWait.between ? t('po.nextOpen', { a: d.playoffWait.between[0], b: d.playoffWait.between[1] }) : t('po.nextKnown', { team: d.playoffWait.opponent ?? '' })}</span>
                {d.playoffWait.line && <span className="muted small">{d.playoffWait.line}</span>}
              </div>
            ) : (
              <span className="muted small">{d.phase === 'playoffs' ? 'Nothing left on our schedule.' : 'No game scheduled.'}</span>
            )}
          </Panel>
          )}

          {/* The Week Ahead — the agenda, in every phase. In season it is the
              column's grower and sits LAST: the fixed panels above it always
              render whole (#8), and the agenda absorbs the slack and scrolls. */}
          <WeekAhead
            d={d}
            calendar={calendar ?? null}
            onOpenCalendar={() => nav.navigate('calendar')}
            onOpenOffseason={() => nav.navigate('offseason')}
            onWatch={actions.watchNext}
            onSetLoad={(load) => {
              void client.setWeekLoad(load).then((r) => {
                if (r.type === 'error') toast(r.message, 'error')
                else bumpRefresh()
              })
            }}
            busy={actions.busy}
            fill={d.phase !== 'offseason'}
          />

          {/* Offseason: the working desk (market / expiring) — the center grower */}
          {d.phase === 'offseason' && <SummerDesk onOpen={() => nav.navigate('offseason')} />}

        </div>

        {/* ═══ RIGHT COLUMN ═══ */}
        <div className="dash-col">

          {/* Last result — moved here from the center column (#8): the right
              column has the slack in season, and the center column must fit
              news + agenda + next game inside the one-screen viewport. */}
          {d.phase !== 'offseason' && d.lastResult && (
            <LastResultHero
              result={d.lastResult}
              boxScore={boxScore ?? null}
              onBoxScore={() => nav.navigate('matchcenter')}
            />
          )}

          {/* Off-ice storylines (docs/STORYLINES.md) — only when one is live: no empty cards */}
          {shown('storylines') && (d.storylines?.length ?? 0) > 0 && (
            <Panel title="Storylines" className="dash-opt-storylines dash-shrink">
              <div className="dash-scroll"><StorylineList items={d.storylines ?? []} compact max={3} /></div>
            </Panel>
          )}

          {/* Top scorers — points once the season runs; your projected core in summer */}
          {shown('topScorers') && (
            <Panel title={d.topScorers.length > 0 ? 'Top scorers' : 'The core — season ahead'} className="dash-shrink">
              <div className="list dash-scroll">
                {d.topScorers.length > 0
                  ? d.topScorers.map((p) => (
                      <div key={p.playerId} className="row-between small">
                        <span className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', minWidth: 0 }}>
                          <PlayerFace faceId={p.faceId} name={p.name} size={24} />
                          <span className="muted" style={{ width: 22, flexShrink: 0 }}>{p.position}</span>
                          <PlayerLink playerId={p.playerId} name={p.name} />
                        </span>
                        <span className="mono" style={{ flexShrink: 0 }}>
                          {p.goals}G {p.assists}A ·{' '}
                          <strong style={{ color: 'var(--violet-h)' }}>{p.points} pts</strong>
                        </span>
                      </div>
                    ))
                  : (squad?.rows ?? [])
                      .filter((r) => r.position !== 'G')
                      .sort((a, b) => b.overall - a.overall)
                      .slice(0, 5)
                      .map((p) => (
                        <div key={p.playerId} className="row-between small">
                          <span className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', minWidth: 0 }}>
                            <PlayerFace faceId={p.faceId} name={p.name} size={24} />
                            <span className="muted" style={{ width: 22, flexShrink: 0 }}>{p.position}</span>
                            <PlayerLink playerId={p.playerId} name={p.name} />
                          </span>
                          <span className="mono" style={{ flexShrink: 0 }}>
                            <OverallStars value={p.overall} />
                          </span>
                        </div>
                      ))}
                {d.topScorers.length === 0 && (squad?.rows ?? []).length === 0 && (
                  <span className="muted small">Roster loading…</span>
                )}
              </div>
            </Panel>
          )}

          {/* Division standings mean nothing in July — the table only appears
              once there are results to rank; it grows to fill the column.
              Summer gets the market instead. */}
          {d.phase !== 'offseason' && (
            <Panel title={d.userTeam.twoDivisions ? d.divisionName : `${d.divisionName} Division`} className="dash-fill dash-fill-standings">
              <div className="dash-scroll">
                <MiniTable rows={d.divisionStandings} userTeamId={d.userTeam.teamId} first={d.userTeam.firstShown ?? 1} />
              </div>
            </Panel>
          )}

          {/* Offseason: around the league — real signings/trades as they land */}
          {d.phase === 'offseason' && <MarketPulse {...(d.offseasonStageLabel !== undefined ? { stageLabel: d.offseasonStageLabel } : {})} />}

        </div>
      </div>
    </section>
  )
}

/* ─────────────────────────────────────────────
   Sub-components
   ───────────────────────────────────────────── */

function LastFive(props: { value: string }): JSX.Element {
  const letters = props.value.split('').filter((c) => c === 'W' || c === 'L' || c === 'O')
  if (letters.length === 0) return <span className="muted small">—</span>
  return (
    <span className="last-five">
      {letters.map((c, i) => (
        <span key={i} className={c.toLowerCase()}>
          {c}
        </span>
      ))}
    </span>
  )
}

/** FM24-style news hero card showing the last result with a Player-of-the-Match block. */
function LastResultHero(props: {
  result: NonNullable<DashboardView['lastResult']>
  boxScore: BoxScoreView | null
  onBoxScore: () => void
}): JSX.Element {
  const { result, boxScore } = props
  if (!result) return <></>

  const ot = result.decidedBy !== 'regulation'

  // Derive Player of the Match from box score if available
  let potm: { name: string; stat: string; pos: string } | null = null
  if (boxScore) {
    const allSkaters = [...boxScore.homeSkaters, ...boxScore.awaySkaters]
    const top = allSkaters
      .map((sk) => ({ ...sk, pts: sk.goals + sk.assists }))
      .sort((a, b) => b.pts - a.pts || b.goals - a.goals || b.shots - a.shots)[0]
    if (top && (top.goals + top.assists) > 0) {
      potm = {
        name: top.name,
        stat: `${top.goals}G ${top.assists}A`,
        pos: top.position,
      }
    } else {
      // Fall back to top goalie by saves
      const allGoalies = [...boxScore.homeGoalies, ...boxScore.awayGoalies]
      const topG = [...allGoalies].sort((a, b) => b.saves - a.saves)[0]
      if (topG) {
        potm = {
          name: topG.name,
          stat: `${topG.saves} saves`,
          pos: 'G',
        }
      }
    }
  }

  return (
    <div className="news-hero">
      <div className="news-hero-sub">Last result · {fmtDate(result.date)}</div>
      <div className="news-hero-headline dash-board">
        {result.awayAbbr} <span className="dash-board-score">{result.awayGoals} – {result.homeGoals}</span> {result.homeAbbr}
        {ot && (
          <span
            className="chip chip-warn"
            style={{ marginLeft: 8, fontSize: 12, verticalAlign: 'middle' }}
          >
            {result.decidedBy === 'overtime' ? 'OT' : 'SO'}
          </span>
        )}
      </div>
      {potm && (
        <div className="potm-block">
          <Icon size={20} color="var(--amber)"><Icons.Star /></Icon>
          <div>
            <div className="potm-label">Player of the match</div>
            <div className="potm-name">{potm.name}</div>
            <div className="potm-stat">
              {potm.pos} · {potm.stat}
            </div>
          </div>
        </div>
      )}
      <button className="btn btn-ghost btn-sm" onClick={props.onBoxScore}>
        Box score →
      </button>
    </div>
  )
}

/** Compact division standings table with rank chips + user row highlight. */
function MiniTable(props: { rows: StandingRowView[]; userTeamId: string; first: number }): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>{col('#')}</th>
            <th>{col('Team')}</th>
            <th className="num">{col('GP')}</th>
            <th className="num">{col('W')}</th>
            <th className="num">{col('L')}</th>
            <th className="num">{col('OTL')}</th>
            <th className="num">{col('PTS')}</th>
            <th>{col('L5')}</th>
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row, i) => {
            const isUser = row.teamId === props.userTeamId
            const rankCls =
              i + props.first <= 3 ? 'rank-chip top3' : i + props.first <= 8 ? 'rank-chip top8' : 'rank-chip'
            return (
              <tr
                key={row.teamId}
                className={isUser ? 'is-user' : undefined}
              >
                <td>
                  <span className={rankCls}>{i + props.first}</span>
                </td>
                <td>
                  <span className="row" style={{ gap: 5 }}>
                    <TeamCrest
                      className="crest"
                      teamId={row.teamId}
                      abbr={row.abbreviation.slice(0, 2)}
                      style={{ width: 18, height: 18, fontSize: 8, flexShrink: 0 }}
                    />
                    {row.abbreviation}
                  </span>
                </td>
                <td className="num">{row.gamesPlayed}</td>
                <td className="num">{row.wins}</td>
                <td className="num">{row.losses}</td>
                <td className="num">{row.overtimeLosses}</td>
                <td className="num">
                  <strong style={{ color: isUser ? 'var(--violet-h)' : undefined }}>
                    {row.points}
                  </strong>
                </td>
                <td>
                  <MiniLastFive value={row.lastFive} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function MiniLastFive(props: { value: string }): JSX.Element {
  const letters = props.value.split('').filter((c) => c === 'W' || c === 'L' || c === 'O')
  if (letters.length === 0) return <span className="muted">—</span>
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {letters.map((c, i) => {
        const bg =
          c === 'W'
            ? 'var(--green)'
            : c === 'L'
            ? 'var(--red)'
            : 'var(--amber)'
        return (
          <span
            key={i}
            className="form-dot"
            data-r={c}
            title={c === 'W' ? 'Win' : c === 'L' ? 'Loss' : 'OT Loss'}
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: bg,
              display: 'inline-block',
              opacity: 0.85,
            }}
          />
        )
      })}
    </span>
  )
}

/** Media expectation chip: "Picked 11th — currently 4th" green/red by delta. */
function ExpectationChip(props: { predictedRank: number; currentRank: number }): JSX.Element {
  const { predictedRank, currentRank } = props
  const delta = predictedRank - currentRank // positive = outperforming
  const chipClass =
    delta > 0 ? 'chip chip-success' : delta < 0 ? 'chip chip-danger' : 'chip chip-violet'
  const arrow = delta > 0 ? '▲' : delta < 0 ? '▼' : '●'
  return (
    <span className={chipClass}>
      {arrow} Picked {predictedRank}{getOrdinalSuffix(predictedRank)} — currently {currentRank}{getOrdinalSuffix(currentRank)}
    </span>
  )
}

function getOrdinalSuffix(n: number): string {
  if (n >= 11 && n <= 13) return 'th'
  switch (n % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}

/** Small board-confidence chip for the dashboard season panel. */
function BoardConfidenceChip(props: {
  board: BoardSummaryView
  onNavigate: () => void
}): JSX.Element {
  const { board } = props
  const chipClass =
    board.confidence >= 60
      ? 'chip chip-success'
      : board.confidence >= 35
        ? 'chip chip-warn'
        : 'chip chip-danger'
  return (
    <button
      type="button"
      className={chipClass}
      style={{ cursor: 'pointer', border: 'none' }}
      onClick={props.onNavigate}
      title={board.mood ?? 'View owner / board expectations'}
    >
      Board: {board.confidenceLabel} · {board.statusLabel}
    </button>
  )
}

/** The Summer hub — the offseason dashboard centerpiece. Shows where you are
 *  in the summer (July 1 anchors free agency), what needs your signature, and
 *  who is on the market, instead of dead in-season match panels. */
function SummerDesk({ onOpen }: { onOpen: () => void }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data: os } = useScreenData(
    () => client.getOffseason(),
    (r) => (r.type === 'offseason' ? r.offseason : null)
  )

  return (
    <Panel title="The Offseason Desk" className="dash-fill">

      <div className="dash-scroll">
      {/* stage content */}
      {os?.stage === 'resign' && (
        <div className="stack" style={{ gap: 'var(--sp-2)' }}>
          {os.expiring.filter((r) => r.status === 'pending' && r.farm?.priority !== 'depth').length === 0 ? (
            <span className="muted small">No expiring contracts need your signature. The desk is clear for July 1.</span>
          ) : (
            <>
              <div className="muted small" style={{ textTransform: 'uppercase', letterSpacing: 1, fontSize: 10 }}>
                Expiring contracts — your call first
              </div>
              <div className="list">
                {os.expiring.filter((r) => r.status === 'pending' && r.farm?.priority !== 'depth').slice(0, 6).map((r) => (
                  <div key={r.playerId} className="row-between small">
                    <span className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
                      <PlayerFace faceId={r.faceId} name={r.name} size={24} />
                      <span className="muted" style={{ width: 20 }}>{r.position}</span>
                      <PlayerLink playerId={r.playerId} name={r.name} />
                      <span className="muted">{r.age}</span>
                      {r.farm ? <span className="chip chip-accent" style={{ fontSize: 10 }}>{r.farm.abbr}</span> : null}
                    </span>
                    <span className="mono muted">asks {fmtMoney(r.askSalary)} × {r.askYears}y</span>
                  </div>
                ))}
              </div>
            </>
          )}
          {(os.arbitration?.length ?? 0) > 0 && (
            <span className="chip chip-danger" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Icon size={14}><Icons.Arbitration /></Icon> {os.arbitration!.length} arbitration case{os.arbitration!.length === 1 ? '' : 's'} pending
            </span>
          )}
        </div>
      )}
      {os?.stage === 'freeAgency' && (
        <div className="stack" style={{ gap: 'var(--sp-2)' }}>
          <div className="muted small" style={{ textTransform: 'uppercase', letterSpacing: 1, fontSize: 10 }}>
            Best available on the open market
          </div>
          {os.freeAgents.length === 0 ? (
            <span className="muted small">
              The market is picked clean — every name worth a contract is signed. The next class arrives after the season.
            </span>
          ) : (
            <div className="list">
              {[...os.freeAgents].sort((a, b) => b.overall - a.overall).slice(0, 6).map((f) => (
                <div key={f.playerId} className="row-between small">
                  <span className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
                    <PlayerFace faceId={f.faceId} name={f.name} size={24} />
                    <span className="muted" style={{ width: 20 }}>{f.position}</span>
                    <PlayerLink playerId={f.playerId} name={f.name} />
                    <span className="muted">{f.age}</span>
                  </span>
                  <span className="mono muted">asks {fmtMoney(f.askSalary)} × {f.askYears}y · decides {f.decidesInDays}d</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {os?.stage === 'preseason' && (
        <span className="muted small">The market has closed. Training camp opens September 15, and the coach names the roster battles on day one.</span>
      )}
      {/* Loop audit F16: awards and draft weeks used to render an empty desk
          (a dashboard law breach). They show the summer's settled facts and
          the contracts waiting on July 1 instead. */}
      {(os?.stage === 'awards' || os?.stage === 'draft') && <SummerRunUp os={os} />}
      </div>

      <div className="row" style={{ marginTop: 'var(--sp-2)', flexShrink: 0 }}>
        <button className="btn btn-primary btn-sm" onClick={onOpen}>
          Work the desk →
        </button>
        <span style={{ flex: 1 }} />
        <button className="btn btn-ghost btn-sm" onClick={() => nav.navigate('transfers' as never)}>
          Trade office
        </button>
      </div>
    </Panel>
  )
}

/** The weeks between the Cup and July 1: what is settled, and what is next. */
function SummerRunUp({ os }: { os: OffseasonView }): JSX.Element {
  const expiring = os.expiring.filter((r) => r.farm?.priority !== 'depth').length
  return (
    <div className="stack" style={{ gap: 'var(--sp-2)' }}>
      <div className="muted small" style={{ textTransform: 'uppercase', letterSpacing: 1, fontSize: 10 }}>
        {os.stageLabel}
      </div>
      {os.championTeamName && (
        <span className="small">The {os.championTeamName} won the Cup.</span>
      )}
      {os.awards && os.awards.length > 0 ? (
        <div className="list">
          {os.awards.slice(0, 4).map((a) => (
            <div key={a.award} className="row-between small">
              <span className="muted">{a.award}</span>
              <span className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
                <PlayerLink playerId={a.winner.playerId} name={a.winner.name} />
                <span className="muted">{a.winner.teamAbbr}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <span className="muted small">{os.firstJune ? 'The lottery and the combine come first, then your first entry draft.' : 'The trophies are handed out on awards night, before the draft.'}</span>
      )}
      <span className="muted small">
        {expiring === 0
          ? 'None of your contracts expire this summer.'
          : `${expiring} of your contracts expire this summer. Their talks are open now, from each man's Actions menu. The re-sign desk opens after the draft; free agency opens July 1.`}
      </span>
    </div>
  )
}

/** FM-portal messages pane: day-grouped, sender lines, unread dots, filters.
 *  A digest with the texture of a real mailbox — click-through to the inbox. */
function MessagesPane({ inbox, unread, onOpen, onOpenItem, onMarkAllRead }: {
  inbox: InboxView | null
  unread: number
  onOpen: () => void
  onOpenItem: (id: string) => void
  onMarkAllRead: () => void
}): JSX.Element {
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const items = [...(inbox?.items ?? [])]
    .filter((i) => filter === 'all' || !i.read)
    .sort(newestFirst)
    .slice(0, 40)

  // Group by display date (offseason mail carries dateISO; season mail has day).
  const dateLabel = (i: (typeof items)[number]): string =>
    fmtDate(i.dateISO ?? dayToDateISO(i.year, Math.max(1, i.day)))
  const groups: Array<{ label: string; rows: typeof items }> = []
  for (const it of items) {
    const label = dateLabel(it)
    const g = groups[groups.length - 1]
    if (g && g.label === label) g.rows.push(it)
    else groups.push({ label, rows: [it] })
  }

  const SENDER: Record<string, string> = {
    result: 'Match Report', injury: 'Medical Staff', trade: 'Front Office',
    contract: 'Front Office', draft: 'Scouting Dept', award: 'League Office',
    league: 'League Office', milestone: 'Club News', playoffs: 'League Office',
    scouting: 'Scouting Dept',
  }

  return (
    <Panel title="Messages" className="dash-fill">
      <div className="row" style={{ gap: 6, marginBottom: 4, flexShrink: 0, alignItems: 'center' }}>
        {(['all', 'unread'] as const).map((f) => (
          <button
            key={f}
            className={`chip${filter === f ? ' chip-accent' : ''}`}
            style={{ cursor: 'pointer', border: 'none', fontSize: 11 }}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? 'All' : `Unread (${unread})`}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        {unread > 0 && (
          <button
            className="btn btn-ghost btn-sm"
            style={{ fontSize: 11 }}
            title="Mark every message as read"
            onClick={onMarkAllRead}
          ><Icon size={14}><Icons.Tick /></Icon> Mark all read</button>
        )}
      </div>
      <div className="dash-scroll">
      {groups.length === 0 && <span className="muted small">Nothing here — a quiet desk.</span>}
      {groups.map((g) => (
        <div key={g.label}>
          <div
            className="dash-daymark"
          >
            {g.label}
          </div>
          {g.rows.map((item) => (
            <div
              key={item.id}
              data-reach
              onClick={() => onOpenItem(item.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px',
                borderBottom: '1px solid var(--line)', cursor: 'pointer', minWidth: 0,
              }}
            >
              <span style={{ display: 'inline-flex', flexShrink: 0, color: CAT_COLOR[item.category] }}>
                <CategoryIcon category={item.category} size={14} tile />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div className="muted" style={{ fontSize: 10 }}>
                  {item.speaker ?? item.press?.byline?.split('—')[0]?.trim() ?? SENDER[item.category] ?? 'Club'}
                </div>
                <div
                  style={{
                    fontSize: 12.5, fontWeight: item.read ? 400 : 700,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    color: item.read ? 'var(--muted)' : 'var(--text)',
                  }}
                >
                  {/* Playtest #13: big/rare stories carry the BREAKING mark here too */}
                  {isBreakingNews(item) && (
                    <span
                      style={{
                        display: 'inline-block', fontSize: 8.5, fontWeight: 800, letterSpacing: 1,
                        lineHeight: '12px', color: 'var(--red)', border: '1px solid rgba(244,63,94,0.55)',
                        background: 'rgba(244,63,94,0.10)', borderRadius: 3, padding: '0 4px',
                        marginRight: 5, verticalAlign: 'middle',
                      }}
                    >
                      BREAKING
                    </span>
                  )}
                  {item.headline}
                </div>
              </span>
              {!item.read && (
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--violet-h)', flexShrink: 0 }} />
              )}
            </div>
          ))}
        </div>
      ))}
      </div>
      <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginTop: 6, flexShrink: 0 }} onClick={onOpen}>
        Open inbox →
      </button>
    </Panel>
  )
}

/* ── kind metadata for the market pulse rows ── */
const TX_META: Record<string, { Cmp: (typeof Icons)[keyof typeof Icons]; color: string }> = {
  signing: { Cmp: Icons.Signing, color: 'var(--amber)' },
  trade: { Cmp: Icons.Trade, color: 'var(--violet-h)' },
  waiver: { Cmp: Icons.Waivers, color: 'var(--muted)' },
  buyout: { Cmp: Icons.Cut, color: 'var(--red)' },
  callup: { Cmp: Icons.Up, color: 'var(--cyan)' },
  senddown: { Cmp: Icons.Down, color: 'var(--muted)' },
}

/** Around the league — the July story is the market. Real transactions from
 *  the ledger, newest first, so the right column earns its space in summer. */
function MarketPulse({ stageLabel }: { stageLabel?: string }): JSX.Element | null {
  const client = useClient()
  const nav = useNav()
  const { data: tx } = useScreenData(
    () => client.getTransactions(14),
    (r) => (r.type === 'transactions' ? r.transactions : null)
  )
  const items = tx?.items ?? []

  // Phase-aware empty state (dashboard law: no dead "nothing here" cards) — before
  // July 1 the market is loading; once it opens, deals land here as they happen.
  const preFrenzy = !stageLabel || /re-sign|awards|draft/i.test(stageLabel)
  const emptyMsg = preFrenzy
    ? 'Quiet before the storm — the wire lights up when free agency opens July 1. Every league signing and trade will land here.'
    : 'No moves across the league yet today — deals will appear here the moment they happen.'

  return (
    <Panel title="Around the league" className="dash-fill">
      <div className="dash-scroll">
        {items.length === 0 && (
          <span className="muted small">{emptyMsg}</span>
        )}
        {items.map((t) => {
          const meta = TX_META[t.kind] ?? { Cmp: Icons.Result, color: 'var(--muted)' }
          const TxIcon = meta.Cmp
          return (
            <div
              key={t.id}
              style={{
                display: 'flex', alignItems: 'flex-start', gap: 8,
                padding: '7px 2px', borderBottom: '1px solid var(--line)',
              }}
            >
              <Icon size={14} color={meta.color} style={{ marginTop: 1 }}><TxIcon /></Icon>
              <span style={{ fontSize: 12.5, lineHeight: 1.45, minWidth: 0 }}>{t.summary}</span>
            </div>
          )
        })}
      </div>
      <button
        className="btn btn-ghost btn-sm"
        style={{ width: '100%', marginTop: 6, flexShrink: 0 }}
        onClick={() => nav.navigate('leagueTransactions')}
      >
        All transactions →
      </button>
    </Panel>
  )
}

/** The news hero: the most recent stories as a big rotating card — category
 *  chip, headline at display size, a two-line excerpt, byline, page dots —
 *  with the league's live storyline chips folded into the same card. */
function NewsHero({ inbox, arcs, onOpenItem }: {
  inbox: InboxView | null
  arcs: Array<{ kind: string; headline: string }>
  onOpenItem: (id: string) => void
}): JSX.Element | null {
  const [page, setPage] = useState(0)
  const stories = [...(inbox?.items ?? [])]
    .filter((i) => i.body.length > 60)
    .sort(newestFirst)
    .slice(0, 5)
  if (stories.length === 0) return null
  const story = stories[Math.min(page, stories.length - 1)]!

  return (
    <div
      className="panel dash-news"
      onClick={() => onOpenItem(story.id)}
      title="Open this story in your inbox"
      style={{
        padding: '12px 18px', cursor: 'pointer', position: 'relative', overflow: 'hidden', flexShrink: 0,
      }}
    >
      <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 4 }}>
        <span className="chip chip-accent" style={{ fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <CategoryIcon category={story.category} size={11} /> {story.moodCause ? t('home.tag.room') : story.category.toUpperCase()}
        </span>
        <span className="muted" style={{ fontSize: 11 }}>
          {story.press?.byline ?? story.speaker ?? 'Club News'}
        </span>
      </div>
      <div className="dash-headline">
        {story.headline}
      </div>
      <div
        className="muted dash-news-body"
        style={{
          fontSize: 12.5, lineHeight: 1.45, maxWidth: '94%',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}
      >
        {story.body}
      </div>
      {/* storylines — the league's running threads, folded into the card */}
      {arcs.length > 0 && (
        <div className="row dash-news-arcs" style={{ gap: 5, marginTop: 8, flexWrap: 'wrap', overflow: 'hidden', maxHeight: 24 /* one row: a chip that does not fit drops out whole instead of ending mid-word */ }}>
          {arcs.slice(0, 3).map((arc, i) => (
            <span key={i} className="chip chip-violet" title={arc.headline} style={{ fontSize: 10, flex: '0 0 auto', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {arc.headline}
            </span>
          ))}
        </div>
      )}
      {/* toggle arrows + pagination dots — flip through the day's headlines */}
      <div className="row" style={{ gap: 6, marginTop: 8, alignItems: 'center' }}>
        {stories.length > 1 && (
          <button
            aria-label="previous story"
            onClick={(e) => { e.stopPropagation(); setPage((p) => (p - 1 + stories.length) % stories.length) }}
            className="btn btn-ghost"
            style={{ padding: '0 6px', fontSize: 14, lineHeight: 1, height: 18 }}
          >‹</button>
        )}
        {stories.map((_, i) => (
          <button
            key={i}
            onClick={(e) => { e.stopPropagation(); setPage(i) }}
            aria-label={`story ${i + 1}`}
            style={{
              width: i === page ? 26 : 8, height: 8, borderRadius: 4, border: 'none', cursor: 'pointer',
              background: i === page ? 'rgb(var(--accent-rgb, 108,92,231))' : 'var(--line)',
              transition: 'width 120ms ease',
              padding: 0,
            }}
          />
        ))}
        {stories.length > 1 && (
          <button
            aria-label="next story"
            onClick={(e) => { e.stopPropagation(); setPage((p) => (p + 1) % stories.length) }}
            className="btn btn-ghost"
            style={{ padding: '0 6px', fontSize: 14, lineHeight: 1, height: 18 }}
          >›</button>
        )}
        <span style={{ flex: 1 }} />
        <span className="muted small">Read this →</span>
      </div>
    </div>
  )
}

/** The hero identity band: who you are, where you stand, what matters —
 *  painted in the club's colours instead of a generic header row. */
function DashHero({ d, customize }: { d: DashboardView; customize: React.ReactNode }): JSX.Element {
  const nav = useNav()
  const s = d.userTeam.standing
  const played = s.wins + s.losses + s.overtimeLosses > 0
  const capFree = d.salaryCap - d.capUsed
  const capPct = d.salaryCap > 0 ? (d.capUsed / d.salaryCap) * 100 : 0
  const capColor = capPct > 100 ? 'var(--red, #e05555)' : capPct > 92 ? 'var(--amber, #d6a056)' : 'var(--green, #2ea043)'
  return (
    <div
      className="panel dash-hero"
      style={{
        display: 'flex',
        alignItems: 'center',
        // One row at every size (QA 1366x768: the wrapped two-row hero cost the
        // grid ~40px); the identity block ellipsizes instead.
        flexWrap: 'nowrap',
        padding: '8px 16px 8px 20px',
        flexShrink: 0,
      }}
    >
      <TeamCrest className="crest" teamId={d.userTeam.teamId} abbr={d.userTeam.name.slice(0, 2)} style={{ width: 44, height: 44, fontSize: 15 }} />
      <div style={{ minWidth: 150, flex: '0 1 auto' }} title={`${d.userTeam.name} · ${d.leagueName} · ${managedSeasonLabel(d.year, d.phase)}`}>
        <div className="dash-hero-name">{d.userTeam.name}</div>
        <div className="muted" style={{ fontSize: 12, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {/* the day first: it is what an ellipsis must never eat */}
          {d.phase === 'offseason' ? (d.offseasonStageLabel ?? 'Offseason') : d.phase === 'playoffs' ? 'Playoffs' : `Day ${d.day}/${d.totalDays}`}
          {' '}· {managedSeasonLabel(d.year, d.phase)} · {d.leagueName}
        </div>
      </div>

      <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--line)' }} />

      {/* record block */}
      <div style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
        <div className="dash-hero-record">
          {s.wins}–{s.losses}–{s.overtimeLosses}
          <span className="dash-hero-pts">{s.points} pts</span>
        </div>
        <div className="muted" style={{ fontSize: 11 }}>
          {played ? d.userTeam.twoDivisions ? `#${d.userTeam.conferenceRank} in ${d.divisionName}` : `#${d.userTeam.rank} overall · #${d.userTeam.conferenceRank} conf` : 'season ahead'}
        </div>
      </div>

      {played && (
        <div className="row dash-hero-form" style={{ gap: 'var(--sp-2)', alignItems: 'center', flexShrink: 0 }}>
          <span className="chip chip-violet dash-hero-streak" style={{ fontSize: 11 }}>Streak {s.streak}</span>
          <LastFive value={s.lastFive} />
        </div>
      )}

      {/* open ice between the record and the verdicts: blue line + faceoff circle */}
      <span className="dash-hero-ice" aria-hidden />

      {/* the verdict chips */}
      <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', flexWrap: 'wrap', rowGap: 4, justifyContent: 'flex-end', flex: '0 0 auto', maxWidth: '62%', whiteSpace: 'nowrap' }}>
        <div title={`${fmtMoney(d.capUsed)} used of ${fmtMoney(d.salaryCap)}`} style={{ textAlign: 'right' }}>
          <div className="dash-hero-k">Cap space</div>
          <div className="dash-hero-cap" style={{ color: capColor }}>{fmtMoney(capFree)}</div>
        </div>
        {d.predictedRank !== undefined && played && (
          <ExpectationChip predictedRank={d.predictedRank} currentRank={d.userTeam.twoDivisions ? d.userTeam.conferenceRank : d.userTeam.rank} />
        )}
        {d.predictedRank !== undefined && !played && (
          <span className="chip chip-violet">Media pick: {d.predictedRank}{getOrdinalSuffix(d.predictedRank)}</span>
        )}
        {d.board && <BoardConfidenceChip board={d.board} onNavigate={() => nav.navigate('board')} />}
        <span className={`chip ${d.injuries.length === 0 ? 'chip-success' : 'chip-danger'}`} style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {d.injuries.length === 0
            ? (<><Icon size={14}><Icons.Health /></Icon> Healthy</>)
            : (<><Icon size={14}><Icons.Injury /></Icon> {d.injuries.length} injured</>)}
        </span>
        {customize}
      </div>
    </div>
  )
}

const ordinal = (n: number): string => {
  const v = n % 100
  const suf = v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'
  return `${n}${suf}`
}

/** THE WEEK: what this week is about, how hard we skate, the coach's read and
 *  the race. Pure agenda — nothing here holds Continue. */
function WeekPlan({ week, onSetLoad, busy }: {
  week: WeekPlanView
  onSetLoad: (load: WeekLoadView | null) => void
  busy: boolean
}): JSX.Element {
  const race = week.race
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 8px' }}>
      {week.storyline && (
        <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'flex-start' }} title={week.storyline.text}>
          <Icon size={14} color="var(--violet-h)" style={{ flexShrink: 0, marginTop: 2 }}><Icons.News /></Icon>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>{week.storyline.title}</div>
            <div className="muted" style={{ fontSize: 11, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{week.storyline.text}</div>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Icon size={14} color="var(--muted)" style={{ flexShrink: 0 }}><Icons.Training /></Icon>
        <span className="muted" style={{ fontSize: 11 }}>Practice</span>
        <div style={{ display: 'flex', gap: 3 }}>
          {week.loadOptions.map((o) => (
            <button
              key={o.load}
              className={`btn btn-sm ${week.load === o.load ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '1px 8px', fontSize: 11 }}
              disabled={busy}
              title={o.effect}
              onClick={() => onSetLoad(o.load === week.staffLoad && week.loadSource === 'gm' ? null : o.load)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <span className={`chip ${week.loadSource === 'gm' ? 'chip-warn' : ''}`} style={{ fontSize: 9.5 }} title={week.loadWhy}>
          {week.loadSource === 'gm' ? 'Your call' : 'Staff call'}
        </span>
        <span className="muted" style={{ fontSize: 10.5 }} title={week.loadWhy}>{week.focusLabel} focus · {week.trainingDays} practice day{week.trainingDays === 1 ? '' : 's'}</span>
      </div>
      {race && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
          <Icon size={14} color="var(--muted)" style={{ flexShrink: 0 }}><Icons.Playoffs /></Icon>
          {race.status === 'clinched' ? (
            <span className="chip chip-success" style={{ fontSize: 10 }}>Playoff spot clinched</span>
          ) : race.status === 'eliminated' ? (
            <span className="chip chip-danger" style={{ fontSize: 10 }}>Eliminated</span>
          ) : (race.magic ?? 0) > 30 ? (
            <span><b>{race.gap >= 0 ? `+${race.gap}` : race.gap} on the playoff line</b> <span className="muted">{race.vsTeam} first out</span></span>
          ) : race.magic !== undefined ? (
            <span><b>Magic number {race.magic}</b> <span className="muted">vs {race.vsTeam} · {race.gap >= 0 ? `+${race.gap}` : race.gap} on the line</span></span>
          ) : race.tragic !== undefined ? (
            <span><b>Tragic number {race.tragic}</b> <span className="muted">vs {race.vsTeam} · {race.gap} on the line</span></span>
          ) : null}
        </div>
      )}
      {week.staffRead && (
        <div style={{ fontSize: 11, lineHeight: 1.4 }} title={week.staffRead.lines.join(' ')}>
          <span style={{ fontWeight: 700 }}>{week.staffRead.coach}:</span>{' '}
          <span className="muted">{week.staffRead.lines[0]}</span>
        </div>
      )}
    </div>
  )
}

/** The Week Ahead — the dashboard centerpiece. A vertical agenda derived from
 *  the calendar: today highlighted, then everything coming — games, summer
 *  beats, decisions. Continue visibly walks down this list. */
function WeekAhead({ d, calendar, onOpenCalendar, onOpenOffseason, onWatch, onSetLoad, busy, fill = false }: {
  d: DashboardView
  calendar: CalendarView | null
  onOpenCalendar: () => void
  onOpenOffseason: () => void
  onWatch: () => void
  onSetLoad: (load: WeekLoadView | null) => void
  busy: boolean
  /** True = act as the column's grower (#8): absorb slack, scroll the agenda. */
  fill?: boolean
}): JSX.Element {
  const offseason = d.phase === 'offseason'
  const todayISO = calendar?.todayISO ?? d.date ?? ''

  // Upcoming rows from the calendar: games + key dates after today.
  const horizonEnd = ((): string => {
    if (offseason) return '9999'
    const t = new Date(todayISO + 'T00:00:00Z')
    t.setUTCDate(t.getUTCDate() + 8)
    return t.toISOString().slice(0, 10)
  })()
  const all = (calendar?.entries ?? []).filter((e) => e.dateISO > todayISO && e.dateISO < horizonEnd)
  const gameDates = new Set(all.filter((e) => e.kind === 'game').map((e) => e.dateISO))
  // A window's own row already says when it opens.
  const opens = new Set((calendar?.spans ?? []).map((sp) => sp.startISO))
  const upcoming = all
    .filter((e) => !(e.kind === 'keydate' && e.label === 'Season Begins' && gameDates.has(e.dateISO)))
    .filter((e) => !(e.kind === 'keydate' && / Opens$/.test(e.label) && opens.has(e.dateISO)))
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
    .slice(0, 5)

  // The multi-day windows running today or starting inside the horizon
  // (training camp, the July market, a freeze…) — one row each, with its span.
  const windows = (calendar?.spans ?? [])
    .filter((sp) => sp.endISO >= todayISO && sp.startISO < horizonEnd)
    .sort((a, b) => a.startISO.localeCompare(b.startISO))
    .slice(0, 3)

  const dateCell = (iso: string): JSX.Element => {
    const dt = new Date(iso + 'T00:00:00Z')
    const mon = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][dt.getUTCMonth()]
    return (
      <div style={{ width: 38, textAlign: 'center', flexShrink: 0 }}>
        <div className="dash-date-mon">{mon}</div>
        <div className="dash-date-day">{dt.getUTCDate()}</div>
      </div>
    )
  }

  const rowStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 'var(--sp-2)',
    padding: '4px 8px', borderTop: '1px solid var(--line)',
  }

  return (
    <Panel title="The Week Ahead" className={fill ? 'dash-fill dash-fill-tight' : 'dash-shrink'}>
      {/* today — the highlighted head of the agenda */}
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', padding: '7px 10px',
          borderRadius: 8, marginBottom: 2, flexShrink: 0,
          background: 'rgba(var(--accent-rgb, 108,92,231), 0.13)',
          border: '1px solid rgba(var(--accent-rgb, 108,92,231), 0.45)',
        }}
      >
        {todayISO && dateCell(todayISO)}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="dash-today-k">Today</div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {offseason
              ? (d.offseasonStageLabel ?? 'The offseason')
              : d.nextGame && d.nextGame.date === todayISO
                ? <>vs <TeamLink teamId={d.nextGame.opponentTeamId} name={d.nextGame.opponentName} /></>
                : d.lastResult && d.lastResult.date === todayISO
                  ? `Tonight's game is in the books: ${d.lastResult.awayAbbr} ${d.lastResult.awayGoals}–${d.lastResult.homeGoals} ${d.lastResult.homeAbbr}`
                  : d.phase === 'playoffs' ? 'No game for us today' : 'Practice day, no game'}
          </div>
        </div>
        {offseason ? (
          <button className="btn btn-primary btn-sm" onClick={onOpenOffseason}>Open the desk →</button>
        ) : d.nextGame && d.nextGame.date === todayISO ? (
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={onWatch}>Watch</button>
        ) : null}
      </div>

      {/* the coming days — always in a scroll region, so whether this panel is
          the column's grower (in season) or merely shrinkable (offseason, where
          the summer desk grows), a squeezed column shortens the AGENDA instead
          of cutting off the panels below it (#8) */}
      <div className="dash-scroll">
      {/* THE WEEK: inside the scroll region, so a squeezed column scrolls the
          plan with the agenda instead of spilling it past the panel (#8). */}
      {d.week && <WeekPlan week={d.week} onSetLoad={onSetLoad} busy={busy} />}
      {windows.map((sp) => {
        const running = sp.startISO <= todayISO
        const d = spanDayOf(sp, running ? todayISO : sp.startISO)
        return (
          <div key={sp.id} style={{ ...rowStyle, borderLeft: `3px solid rgb(${SPAN_RGB[sp.kind]})`, background: `rgba(${SPAN_RGB[sp.kind]},0.07)` }}>
            {dateCell(running ? todayISO : sp.startISO)}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{sp.label}</div>
              <div className="muted" style={{ fontSize: 11 }}>
                {spanRange(sp)}{running ? ` · day ${d.n} of ${d.of}` : ` · ${d.of} days`}
              </div>
            </div>
          </div>
        )
      })}
      {upcoming.map((e, i) => (
        <div key={i} style={rowStyle}>
          {dateCell(e.dateISO)}
          {e.kind === 'game' ? (
            <>
              <TeamCrest className="crest" teamId={e.opponentAbbr} abbr={e.opponentAbbr.slice(0, 2)} style={{ width: 22, height: 22, fontSize: 9, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                <span className="muted">{e.home ? 'vs' : '@'}</span>{' '}
                <span style={{ fontWeight: 600 }}>{e.opponentName}</span>
                {(() => {
                  const wg = d.week?.games.find((g) => g.dateISO === e.dateISO)
                  if (!wg) return null
                  return (
                    <div className="muted" style={{ fontSize: 10.5 }}>
                      {wg.opponentRank > 0 ? `${ordinal(wg.opponentRank)} in the league · ` : ''}last 10 {wg.opponentLastTen}
                      {wg.backToBack && <span className="chip chip-warn" style={{ fontSize: 9, marginLeft: 5 }}>B2B</span>}
                      {wg.tag && <span className="chip" style={{ fontSize: 9, marginLeft: 5 }}>{wg.tag}</span>}
                    </div>
                  )
                })()}
              </div>
              {e.result ? (
                <span className={`chip ${e.result.won ? 'chip-success' : 'chip-danger'}`} style={{ fontSize: 10 }}>
                  {e.result.won ? 'W' : 'L'} {e.result.homeGoals}–{e.result.awayGoals}
                </span>
              ) : e.isNext ? (
                <span className="chip chip-warn" style={{ fontSize: 10 }}>next</span>
              ) : null}
            </>
          ) : (
            <>
              <Icon size={14} color="var(--violet-h)" style={{ flexShrink: 0 }}><Icons.Pin /></Icon>
              <div style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600 }}>{e.label}</div>
            </>
          )}
        </div>
      ))}
      {upcoming.length === 0 && windows.length === 0 && (
        <div className="muted small" style={{ padding: '8px 10px' }}>A quiet stretch — the calendar has the full picture.</div>
      )}
      {/* PHASE 0: the staff's info-only briefings live here now — reading them
          aloud used to be a timed meeting that stopped Continue. */}
      {(d.staffBrief ?? []).map((line, i) => (
        <div key={`sb${i}`} style={{ ...rowStyle, fontSize: 12 }}>
          <Icon size={14} color="var(--muted)" style={{ flexShrink: 0 }}><Icons.Pin /></Icon>
          <div className="muted" style={{ flex: 1, minWidth: 0 }}>Staff: {line}</div>
        </div>
      ))}
      </div>

      <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginTop: 6, flexShrink: 0 }} onClick={onOpenCalendar}>
        Full calendar →
      </button>
    </Panel>
  )
}

/** The international tournament on: the next medal games and games with the
 *  GM's players, each with Watch; the banner opens the tournament page. */
function IntlWatchBanner({ view }: { view: NonNullable<DashboardView['intlWatch']> }): JSX.Element {
  const nav = useNav()
  const actions = useShellActions()
  return (
    <div className="dash-banner" style={{ flexWrap: 'wrap', gap: 8 }}>
      <Icon size={18}><Icons.Globe /></Icon>
      <button className="btn btn-ghost btn-sm" onClick={() => nav.navigate('worldInternational')} style={{ fontWeight: 700 }}>
        {view.eventLabel}
      </button>
      {view.games.map((g) => (
        <span key={g.fixtureId} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>
            {fmtDate(g.dateISO)}: {g.home} {t('intl.vs')} {g.away}
            {g.medal ? ` · ${intlStageLabel(g)}` : ''}
            {g.yours.length > 0 ? ` · ${t('intl.yoursIn', { names: g.yours.slice(0, 3).join(', ') + (g.yours.length > 3 ? '…' : '') })}` : ''}
          </span>
          {g.watchable && (
            <button className="btn btn-primary btn-sm" disabled={actions.busy} onClick={() => actions.watchIntl?.(g.fixtureId)}>{t('intl.watch')}</button>
          )}
        </span>
      ))}
    </div>
  )
}
