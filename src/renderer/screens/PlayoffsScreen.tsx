/**
 * The Playoffs (docs/PLAYOFFS.md §4): the GM's own series first (the score,
 * what the next game means, the storylines and the leaders, the staff waiting
 * before the next game), then the bracket, where any series opens to its story.
 * Earlier springs the club remembers sit underneath.
 */
import { useState } from 'react'
import type { PlayoffBracketView, SeriesView } from '../../worker/protocol'
import { useTeamCrestColor } from '../components/Crest'
import { inkOn } from '../components/ThemeScope'
import { Notice, ScreenHeader } from '../components/ui'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { useClient, useScreenData } from '../hooks/useSim'
import { useShellActions } from '../components/ActionsContext'
import { useNav } from '../components/NavContext'
import { t } from '../i18n'

export function PlayoffsScreen(): JSX.Element {
  const client = useClient()
  const actions = useShellActions()
  const nav = useNav()
  const { data, loading, error } = useScreenData<PlayoffBracketView>(
    () => client.getPlayoffs(),
    (r) => (r.type === 'playoffs' ? r.playoffs : null)
  )
  const [openId, setOpenId] = useState<string | null>(null)

  if (error) {
    return (
      <section>
        <ScreenHeader title={t('screen.playoffs')} />
        <Notice kind="warn">{error}</Notice>
      </section>
    )
  }
  if (!data) {
    return (
      <section>
        <ScreenHeader title={t('screen.playoffs')} />
        <Notice kind="info">{loading ? 'Loading…' : 'The playoffs have not started.'}</Notice>
      </section>
    )
  }

  const winsNeeded = Math.ceil(data.bestOf / 2)
  const all = data.rounds.flatMap((r) => r.series)
  const mine = data.userSeriesId ? all.find((s) => s.seriesId === data.userSeriesId) : undefined
  const roundName = (n: number): string => data.rounds.find((r) => r.round === n)?.name ?? ''
  const opened = openId ? all.find((s) => s.seriesId === openId) : undefined

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.playoffsYear', { year: data.year })}>
        {data.championTeamName && (
          <span className="chip chip-warn"><Icon size={14}><Icons.Trophy /></Icon> {data.championTeamName} — Champions</span>
        )}
      </ScreenHeader>

      {data.championTeamName && (
        <div className="dash-banner anim-scale">
          <Icon size={18}><Icons.Trophy /></Icon> {data.championTeamName} win the {data.year} championship!
        </div>
      )}

      {mine && data.userAlive && !data.championTeamName && (
        <SeriesSpotlight
          series={mine}
          roundName={roundName(mine.round)}
          winsNeeded={winsNeeded}
          meetingDue={!!data.meetingDue}
          onMeeting={() => nav.navigate('staffBriefing')}
        />
      )}

      {!data.championTeamName && (!data.userQualified || !data.userAlive) && (() => {
        // Out of it: the bracket plays a night at a time and the desk stays
        // open. Skipping ahead is offered here, by name, and never forced.
        const live = data.rounds.find((r) => r.series.some((s) => !s.finished)) ?? data.rounds[data.rounds.length - 1]
        const last = !!live && live.round >= data.rounds.length
        return (
          <div className="panel" data-testid="playoff-skip" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ fontWeight: 700 }}>
                {data.userQualified ? 'Your club has been eliminated.' : 'Your club did not qualify this season.'}
              </div>
              <div className="muted small" style={{ lineHeight: 1.5 }}>
                Continue plays one night of the bracket; the scores reach your inbox each morning. Your scouts, your contracts and the trade phones stay open while it runs.
              </div>
            </div>
            {!last && live && (
              <button className="btn" disabled={actions.busy} onClick={() => actions.skipPlayoffs('round')} title="Play every night left in this round at once">
                Skip to the end of the {live.name}
              </button>
            )}
            <button className="btn" disabled={actions.busy} onClick={() => actions.skipPlayoffs('cup')} title="Play the rest of the playoffs at once. The draft lottery is the next stop.">
              Skip to the draft lottery
            </button>
            <button className="btn btn-ghost" disabled={actions.busy} onClick={() => actions.skipPlayoffs('draft')} title="Play the rest of the playoffs and take the lottery, the combine and awards night as mail">
              Skip to the entry draft
            </button>
          </div>
        )
      })()}

      {/* An opened series sits above the bracket, where the tap was seen. */}
      {opened && <SeriesStory series={opened} roundName={roundName(opened.round)} />}

      {/* Bracket — one column per round; a series opens to its story. */}
      <div
        className="stagger"
        data-testid="playoff-bracket"
        style={{
          display: 'flex',
          gap: 'var(--sp-4)',
          alignItems: 'flex-start',
          overflowX: 'auto',
          paddingBottom: 'var(--sp-2)',
        }}
      >
        {data.rounds.map((round) => (
          <div
            key={round.round}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--sp-3)',
              // rounds share the window; names get the room before the page does
              minWidth: 230,
              flex: '1 1 230px',
              maxWidth: 440,
            }}
          >
            <div
              className="stat-tile-k"
              style={{ textAlign: 'center' }}
            >
              {round.name}
            </div>
            {round.series.length === 0 && (
              <div className="muted small" style={{ textAlign: 'center', padding: '18px 0', border: '1px dashed var(--line)', borderRadius: 'var(--radius)' }}>
                Waiting on the {roundName(round.round - 1) || 'previous round'}
              </div>
            )}
            {round.series.map((series) => (
              <SeriesCard
                key={series.seriesId}
                series={series}
                winsNeeded={winsNeeded}
                open={openId === series.seriesId}
                onOpen={() => setOpenId(openId === series.seriesId ? null : series.seriesId)}
              />
            ))}
          </div>
        ))}
      </div>

      {data.memories && data.memories.length > 0 && (
        <div className="panel" style={{ padding: '10px 14px' }}>
          <div className="muted" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 6 }}>
            Springs the club remembers
          </div>
          {data.memories.map((m) => (
            <div key={m} className="small" style={{ padding: '3px 0' }}>{m}</div>
          ))}
        </div>
      )}
    </section>
  )
}

/** The stakes chip: louder when a season is on the line. */
function StakesChip(props: { label: string }): JSX.Element | null {
  const { label } = props
  if (!label) return null
  const loud = /Game 7|close it out/.test(label)
  return <span className={`chip ${loud ? 'chip-danger' : 'chip-info'}`} data-testid="series-stakes">{label}</span>
}

/** The user's live series, front and centre. */
function SeriesSpotlight(props: { series: SeriesView; roundName: string; winsNeeded: number; meetingDue: boolean; onMeeting: () => void }): JSX.Element {
  const { series, roundName, winsNeeded, meetingDue, onMeeting } = props
  const hi = series.highSeed
  const lo = series.lowSeed
  const hiColor = useTeamCrestColor(hi.teamId)
  const loColor = useTeamCrestColor(lo.teamId)
  return (
    <div className="panel" data-testid="series-spotlight" style={{ padding: '14px 16px', border: '1px solid rgba(var(--accent-rgb),0.45)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <span className="stat-tile-k">Your series · {roundName}</span>
        <StakesChip label={series.stakesLabel ?? ''} />
        <span style={{ flex: 1 }} />
        {meetingDue && (
          <button className="btn btn-primary" onClick={onMeeting} data-testid="playoff-meeting">
            Your staff want a word before the next game
          </button>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 16 }}>
        <BigSide name={hi.name} abbr={hi.abbr} seed={hi.seed} wins={hi.wins} winsNeeded={winsNeeded} color={hiColor} align="left" />
        <div style={{ fontFamily: 'var(--display)', fontSize: 26, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{hi.wins}–{lo.wins}</div>
        <BigSide name={lo.name} abbr={lo.abbr} seed={lo.seed} wins={lo.wins} winsNeeded={winsNeeded} color={loColor} align="right" />
      </div>
      <GameStrip series={series} />
      <StoryBody series={series} />
    </div>
  )
}

function BigSide(props: { name: string; abbr: string; seed: number; wins: number; winsNeeded: number; color: string; align: 'left' | 'right' }): JSX.Element {
  const { name, abbr, seed, wins, winsNeeded, color, align } = props
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexDirection: align === 'left' ? 'row' : 'row-reverse', textAlign: align }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: '50%', background: color, color: inkOn(parseInt(color.slice(1), 16) || 0), fontWeight: 800, fontSize: 13 }}>
        {abbr.slice(0, 3)}
      </span>
      <div>
        <div className="box-team">{name}</div>
        <div className="muted small">Seed {seed} · <WinPips wins={wins} winsNeeded={winsNeeded} winner={wins >= winsNeeded} /></div>
      </div>
    </div>
  )
}

/** Game boxes G1..G7: played results, then what is still to come. */
function GameStrip(props: { series: SeriesView }): JSX.Element {
  const { series } = props
  const slots = Array.from({ length: 7 }, (_, i) => series.games[i])
  const done = series.finished
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
      {slots.map((g, i) => {
        if (!g && done) return null
        return (
          <div
            key={i}
            className="small"
            style={{
              minWidth: 86, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--line)',
              background: g ? 'var(--bg1)' : 'transparent', opacity: g ? 1 : 0.85, fontVariantNumeric: 'tabular-nums',
            }}
          >
            <div className="muted" style={{ fontSize: 10, fontWeight: 700 }}>G{i + 1}{g?.overtime ? ' · OT' : ''}</div>
            {g ? <div>{g.awayAbbr} {g.awayGoals} @ {g.homeAbbr} {g.homeGoals}</div> : <div>{i === series.games.length ? 'Next' : '—'}</div>}
          </div>
        )
      })}
    </div>
  )
}

/** Storylines and leaders: the series in sentences and numbers. */
function StoryBody(props: { series: SeriesView }): JSX.Element | null {
  const { series } = props
  const lines = series.storylines ?? []
  const leaders = series.leaders ?? []
  if (lines.length === 0 && leaders.length === 0) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)', gap: 16, marginTop: 12 }}>
      <div>
        {lines.map((l) => (
          <p key={l} style={{ margin: '0 0 6px', lineHeight: 1.45 }}>{l}</p>
        ))}
      </div>
      <div>
        {leaders.map((l) => (
          <div key={`${l.label}${l.name}`} className="small" style={{ display: 'flex', gap: 6, padding: '2px 0' }}>
            <span className="muted" style={{ width: 70, flexShrink: 0 }}>{l.label}</span>
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name} <span className="muted">{l.teamAbbr}</span></span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{l.line}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** A series opened from the bracket: its story under the bracket. */
function SeriesStory(props: { series: SeriesView; roundName: string }): JSX.Element {
  const { series, roundName } = props
  return (
    <div className="panel" data-testid="series-story" style={{ padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700 }}>{series.highSeed.name} vs {series.lowSeed.name}</span>
        <span className="muted small">{roundName} · {series.seriesLine ?? series.statusLabel}</span>
        <StakesChip label={series.stakesLabel ?? ''} />
      </div>
      <GameStrip series={series} />
      <StoryBody series={series} />
    </div>
  )
}

function SeriesCard(props: { series: SeriesView; winsNeeded: number; open: boolean; onOpen: () => void }): JSX.Element {
  const { series, winsNeeded, open, onOpen } = props
  const hi = series.highSeed
  const lo = series.lowSeed
  const hiColor = useTeamCrestColor(hi.teamId)
  const loColor = useTeamCrestColor(lo.teamId)

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="series-card"
      style={{
        all: 'unset',
        cursor: 'pointer',
        background: 'var(--bg1)',
        border: `1px solid ${open ? 'var(--accent)' : series.involvesUser ? 'rgba(var(--accent-rgb),0.45)' : 'var(--line)'}`,
        borderRadius: 'var(--radius)',
        overflow: 'hidden',
        display: 'block',
      }}
      title="Open the series"
    >
      <div style={{ padding: 'var(--sp-3) var(--sp-3) var(--sp-2)' }}>
        <TeamRow name={hi.name} abbr={hi.abbr} seed={hi.seed} wins={hi.wins} winsNeeded={winsNeeded} color={hiColor} leader={hi.wins > lo.wins} winner={series.finished && hi.wins > lo.wins} />
        <div style={{ height: 6 }} />
        <TeamRow name={lo.name} abbr={lo.abbr} seed={lo.seed} wins={lo.wins} winsNeeded={winsNeeded} color={loColor} leader={lo.wins > hi.wins} winner={series.finished && lo.wins > hi.wins} />
      </div>
      <div style={{ padding: '6px var(--sp-3)', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--sp-2)' }}>
        <span className="muted" style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {series.seriesLine ?? series.statusLabel}
        </span>
        {series.stakesLabel && /Game 7|close it out/.test(series.stakesLabel) && (
          <span className="chip chip-danger" style={{ fontSize: 10, padding: '0 5px' }}>{series.stakesLabel.startsWith('Game 7') ? 'G7' : 'Close-out'}</span>
        )}
      </div>
    </button>
  )
}

function TeamRow(props: {
  name: string
  abbr: string
  seed: number
  wins: number
  winsNeeded: number
  color: string
  leader: boolean
  winner: boolean
}): JSX.Element {
  const { name, abbr, seed, wins, winsNeeded, color, leader, winner } = props
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', opacity: winner === false && !leader && wins === 0 ? 0.88 : 1 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, borderRadius: '50%', background: color, color: inkOn(parseInt(color.slice(1), 16) || 0), fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
        {abbr.slice(0, 2)}
      </span>
      <span className="muted" style={{ fontSize: 11, width: 18, textAlign: 'right', flexShrink: 0 }}>({seed})</span>
      <span style={{ flex: 1, fontSize: 13, fontWeight: winner || leader ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
      </span>
      <WinPips wins={wins} winsNeeded={winsNeeded} winner={winner} />
    </div>
  )
}

function WinPips(props: { wins: number; winsNeeded: number; winner: boolean }): JSX.Element {
  const { wins, winsNeeded, winner } = props
  return (
    <span style={{ display: 'inline-flex', gap: 3, flexShrink: 0, verticalAlign: 'middle' }}>
      {Array.from({ length: winsNeeded }).map((_, i) => {
        const filled = i < wins
        return (
          <span
            key={i}
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: filled ? (winner ? 'var(--accent2)' : 'var(--accent)') : 'var(--bg2)',
              border: `1px solid ${filled ? 'transparent' : 'var(--line)'}`,
            }}
          />
        )
      })}
    </span>
  )
}
