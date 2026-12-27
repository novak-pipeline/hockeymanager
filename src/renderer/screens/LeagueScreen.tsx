/**
 * LeagueScreen — EHM-style mega-screen for the League section.
 *
 * Sub-tabs: Overview | Standings | Schedule | Player Stats | Team Stats |
 *           Transactions | Scoreboard | History | Scouting | Draft | Offseason | Playoffs
 *
 * The Overview tab is new; the rest re-parent existing screens.
 */
import { useMemo, useState } from 'react'
import type {
  LeagueLeadersView,
  LeagueStatsView,
  ScoreboardView,
  StandingsView,
  TransactionsView,
} from '../../worker/protocol'
import { PlayerLink } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { Notice, Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { TeamCrest } from '../components/Crest'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { StandingsScreen } from './StandingsScreen'
import { StatsScreen } from './StatsScreen'
import { LeagueStatsTableScreen } from './LeagueStatsTableScreen'
import { HistoryScreen } from './HistoryScreen'
import { ScoutingScreen } from './ScoutingScreen'
import { ListsScreen } from './lists/ListsHub'
import { DraftRankingsScreen } from './DraftRankingsScreen'
import { DraftScreen } from './DraftScreen'
import { OffseasonScreen } from './OffseasonScreen'
import { PlayoffsScreen } from './PlayoffsScreen'
import { PlayoffStatsScreen } from './PlayoffStatsScreen'
import { ScheduleScreen } from './ScheduleScreen'
import { t } from '../i18n'

type LeagueTab =
  | 'leagueOverview'
  | 'standings'
  | 'leagueSchedule'
  | 'stats'
  | 'leagueLeaders'
  | 'leagueTeamStats'
  | 'leagueTransactions'
  | 'leagueScoreboard'
  | 'leagueHistory'
  | 'scouting'
  | 'scoutingCentre'
  | 'scoutingShortlist'
  | 'scoutingPlayers'
  | 'scoutingFocus'
  | 'scoutingCoverage'
  | 'scoutingDraft'
  | 'draft'
  | 'offseason'
  | 'playoffs'
  | 'playoffStats'

/* ── stat category metadata ── */
interface LeaderCategory {
  key: Exclude<keyof LeagueLeadersView, 'division'>
  label: string
  unit: string
  decimals: number
}

const LEADER_CATEGORIES: LeaderCategory[] = [
  { key: 'goals',          label: 'Goals',            unit: 'G',    decimals: 0 },
  { key: 'assists',        label: 'Assists',           unit: 'A',    decimals: 0 },
  { key: 'points',         label: 'Points',            unit: 'PTS',  decimals: 0 },
  { key: 'plusMinus',      label: 'Plus/Minus',        unit: '±',    decimals: 0 },
  { key: 'goalsAgainstAvg', label: 'Goals Against Avg', unit: 'GAA',  decimals: 2 },
  { key: 'savePct',        label: 'Save %',            unit: 'SV%',  decimals: 3 },
]

/* ══════════════════════════════════════════════════════════════
   Root component
   ══════════════════════════════════════════════════════════════ */

export function LeagueScreen(props: { tab: LeagueTab }): JSX.Element {
  const { tab } = props

  switch (tab) {
    case 'leagueOverview':     return <LeagueOverviewTab />
    case 'standings':          return <StandingsScreen />
    case 'leagueSchedule':     return <LeagueScheduleTab />
    case 'stats':              return <LeagueStatsTableScreen />
    case 'leagueLeaders':      return <StatsScreen />
    case 'leagueTeamStats':    return <LeagueTeamStatsTab />
    case 'leagueTransactions': return <LeagueTransactionsTab />
    case 'leagueScoreboard':   return <LeagueScoreboardTab />
    case 'leagueHistory':      return <HistoryScreen />
    case 'scouting':           return <ScoutingScreen tab="overview" />
    case 'scoutingCentre':     return <ScoutingScreen tab="centre" />
    case 'scoutingShortlist':  return <ListsScreen />
    case 'scoutingPlayers':    return <ScoutingScreen tab="players" />
    case 'scoutingFocus':      return <ScoutingScreen tab="focus" />
    case 'scoutingCoverage':   return <ScoutingScreen tab="focus" />
    case 'scoutingDraft':      return <DraftRankingsScreen />
    case 'draft':              return <DraftScreen />
    case 'offseason':          return <OffseasonScreen />
    case 'playoffs':           return <PlayoffsScreen />
    case 'playoffStats':       return <PlayoffStatsScreen />
  }
}

/* ══════════════════════════════════════════════════════════════
   OVERVIEW TAB — leader cards + conference standings
   ══════════════════════════════════════════════════════════════ */

function LeagueOverviewTab(): JSX.Element {
  const client = useClient()

  const { data: leaders, loading: loadingLeaders, error: errorLeaders } = useScreenData<LeagueLeadersView>(
    () => client.getLeagueLeaders(5),
    (r) => (r.type === 'leagueLeaders' ? r.leaders : null)
  )

  const { data: standings, loading: loadingStandings } = useScreenData<StandingsView>(
    () => client.getStandings(),
    (r) => (r.type === 'standings' ? r.standings : null)
  )

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.leagueOverview')} />

      {errorLeaders && <Notice kind="warn">{errorLeaders}</Notice>}
      {loadingLeaders && !leaders && <Notice kind="info">Loading leaders…</Notice>}

      {leaders && (
        <Panel title={leaders.division ? `${leaders.division} leaders` : 'League leaders'}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: 'var(--sp-3)',
            }}
          >
            {LEADER_CATEGORIES.map((cat) => {
              const entries = leaders[cat.key]
              return (
                <LeaderCard
                  key={cat.key}
                  title={cat.label}
                  unit={cat.unit}
                  entries={entries}
                  decimals={cat.decimals}
                />
              )
            })}
          </div>
        </Panel>
      )}

      {standings && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--sp-4)' }}>
          {standings.conferences.map((conf) => (
            <Panel key={conf.name} title={conf.lines ? conf.name : `${conf.name} Conference`}>
              <ConferenceStandingsTable rows={conf.rows} />
            </Panel>
          ))}
        </div>
      )}
      {loadingStandings && !standings && <Notice kind="info">Loading standings…</Notice>}
    </section>
  )
}

function LeaderCard(props: {
  title: string
  unit: string
  entries: LeagueLeadersView['points']
  decimals: number
}): JSX.Element {
  const { decimals } = props
  type Entry = { playerId: string; name: string; teamAbbr: string; value: number; faceId?: string }
  const entries = props.entries as Entry[]
  const fmt = (v: number): string =>
    decimals > 0 ? v.toFixed(decimals).replace(/^0\./, '.') : String(v)
  const leader = entries[0]
  const rest = entries.slice(1)
  return (
    <div
      style={{
        background: 'var(--bg2)',
        borderRadius: 'var(--radius-sm)',
        padding: 'var(--sp-3)',
        border: '1px solid var(--line)',
      }}
    >
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.8px',
          color: 'var(--muted)',
          marginBottom: 'var(--sp-2)',
        }}
      >
        {props.title}
      </div>

      {!leader && <span className="muted small">Nobody has played a game yet this season.</span>}

      {leader && (
        <>
          {/* Category leader — big headshot, FM-style */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', marginBottom: rest.length ? 'var(--sp-3)' : 0 }}>
            <PlayerFace faceId={leader.faceId} name={leader.name} size={52} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <PlayerLink playerId={leader.playerId} name={leader.name} />
              <div className="muted" style={{ fontSize: 11, marginTop: 1 }}>{leader.teamAbbr}</div>
            </div>
            <span className="mono" style={{ fontWeight: 800, fontSize: 22, color: 'var(--violet-h)', flexShrink: 0 }}>
              {fmt(leader.value)}
            </span>
          </div>

          {/* Chasing pack — compact rows */}
          {rest.map((entry, i) => (
            <div
              key={entry.playerId}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--sp-2)',
                padding: '3px 0',
                borderTop: '1px solid var(--line)',
              }}
            >
              <span className="muted mono" style={{ width: 14, fontSize: 10, flexShrink: 0, textAlign: 'right' }}>{i + 2}</span>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <PlayerLink playerId={entry.playerId} name={entry.name} className="small" />
                <span className="muted" style={{ fontSize: 10, flexShrink: 0 }}>{entry.teamAbbr}</span>
              </div>
              <span className="mono" style={{ fontSize: 12, flexShrink: 0 }}>{fmt(entry.value)}</span>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

interface ConfStandingRow {
  teamId: string
  name: string
  abbreviation: string
  gamesPlayed: number
  wins: number
  losses: number
  overtimeLosses: number
  points: number
  lastFive: string
}

/** Rank travels with the row so the placing chip survives a re-sort. */
type RankedConfRow = ConfStandingRow & { rank: number }

const CONF_COLS = sortColumns<RankedConfRow>()([
  { key: 'rank', label: '#', value: (r) => r.rank, initialDir: 'asc', title: 'Conference position' },
  { key: 'team', label: 'Team', value: (r) => r.name },
  { key: 'gamesPlayed', label: 'GP', value: (r) => r.gamesPlayed, align: 'right' },
  { key: 'wins', label: 'W', value: (r) => r.wins, align: 'right' },
  { key: 'losses', label: 'L', value: (r) => r.losses, align: 'right' },
  { key: 'overtimeLosses', label: 'OTL', value: (r) => r.overtimeLosses, align: 'right' },
  { key: 'points', label: 'PTS', value: (r) => r.points, align: 'right' },
])

function ConferenceStandingsTable(props: { rows: ConfStandingRow[] }): JSX.Element {
  const ranked = useMemo<RankedConfRow[]>(
    () => props.rows.map((r, i) => ({ ...r, rank: i + 1 })),
    [props.rows],
  )
  const { sorted, sortKey, dir, sortBy } = useTableSort(ranked, CONF_COLS, { key: null })
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <SortHeaders columns={CONF_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.teamId}>
              <td>
                <span
                  className={row.rank <= 3 ? 'rank-chip top3' : row.rank <= 8 ? 'rank-chip top8' : 'rank-chip'}
                >
                  {row.rank}
                </span>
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
                <strong>{row.points}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   SCHEDULE TAB — re-parents ScheduleScreen (user schedule)
   ══════════════════════════════════════════════════════════════ */

function LeagueScheduleTab(): JSX.Element {
  return (
    <section className="stack">
      <Notice kind="info">
        League-wide schedule not available. Showing your club's fixtures below.
      </Notice>
      <ScheduleScreen />
    </section>
  )
}

/* ══════════════════════════════════════════════════════════════
   TEAM STATS TAB — PP% / PK% special-teams table
   ══════════════════════════════════════════════════════════════ */

function LeagueTeamStatsTab(): JSX.Element {
  const client = useClient()

  const { data, loading, error } = useScreenData<LeagueStatsView>(
    () => client.getLeagueStats(),
    (r) => (r.type === 'leagueStats' ? r.stats : null)
  )

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.teamStats')} />
      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No team stats yet — play some games first."
      />
      {data && data.specialTeams.length > 0 && (
        <Panel title="Special Teams">
          <SpecialTeamsTable rows={data.specialTeams} />
          <div className="muted small" style={{ marginTop: 'var(--sp-2)' }}>
            Ranked by PP% by default — click any column to re-order. PK% = kills / times shorthanded.
          </div>
        </Panel>
      )}
      {data && data.specialTeams.length === 0 && (
        <Notice kind="info">No penalty data yet. Play some games to populate special-teams stats.</Notice>
      )}
    </section>
  )
}

type SpecialTeamsRow = LeagueStatsView['specialTeams'][number]
type RankedSpecialTeamsRow = SpecialTeamsRow & { rank: number }

const SPECIAL_TEAMS_COLS = sortColumns<RankedSpecialTeamsRow>()([
  { key: 'rank', label: '#', value: (r) => r.rank, initialDir: 'asc', title: 'Power-play rank' },
  { key: 'team', label: 'Team', value: (r) => r.teamName },
  { key: 'ppGoals', label: 'PP Goals', value: (r) => r.ppGoals, align: 'right' },
  { key: 'ppOpportunities', label: 'PP Opp', value: (r) => r.ppOpportunities, align: 'right' },
  { key: 'ppPct', label: 'PP%', value: (r) => r.ppPct, align: 'right' },
  { key: 'pkKills', label: 'PK Kills', value: (r) => r.pkKills, align: 'right' },
  { key: 'timesShorthanded', label: 'Times SH', value: (r) => r.timesShorthanded, align: 'right' },
  { key: 'pkPct', label: 'PK%', value: (r) => r.pkPct, align: 'right' },
])

function SpecialTeamsTable(props: { rows: SpecialTeamsRow[] }): JSX.Element {
  const ranked = useMemo<RankedSpecialTeamsRow[]>(
    () => props.rows.map((r, i) => ({ ...r, rank: i + 1 })),
    [props.rows],
  )
  const { sorted, sortKey, dir, sortBy } = useTableSort(ranked, SPECIAL_TEAMS_COLS, { key: null })
  return (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <SortHeaders columns={SPECIAL_TEAMS_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <tr key={row.teamId}>
                    <td>
                      <span className={row.rank <= 3 ? 'rank-chip top3' : 'rank-chip'}>
                        {row.rank}
                      </span>
                    </td>
                    <td>
                      <span className="row" style={{ gap: 5 }}>
                        <TeamCrest
                          className="crest"
                          teamId={row.teamId}
                          abbr={row.teamAbbr.slice(0, 2)}
                          style={{ width: 18, height: 18, fontSize: 8, flexShrink: 0 }}
                        />
                        {row.teamAbbr}
                        <span className="muted small">{row.teamName}</span>
                      </span>
                    </td>
                    <td className="num">{row.ppGoals}</td>
                    <td className="num">{row.ppOpportunities}</td>
                    <td className="num">
                      <strong style={{ color: ppColor(row.ppPct) }}>
                        {(row.ppPct * 100).toFixed(1)}%
                      </strong>
                    </td>
                    <td className="num">{row.pkKills}</td>
                    <td className="num">{row.timesShorthanded}</td>
                    <td className="num">
                      <strong style={{ color: pkColor(row.pkPct) }}>
                        {(row.pkPct * 100).toFixed(1)}%
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
  )
}

function ppColor(pct: number): string {
  if (pct >= 0.22) return 'var(--green)'
  if (pct >= 0.17) return 'var(--text)'
  return 'var(--red)'
}

function pkColor(pct: number): string {
  if (pct >= 0.82) return 'var(--green)'
  if (pct >= 0.77) return 'var(--text)'
  return 'var(--red)'
}

/* ══════════════════════════════════════════════════════════════
   TRANSACTIONS TAB — trade / signing ledger
   ══════════════════════════════════════════════════════════════ */

const KIND_CHIP: Record<string, string> = {
  trade:    'chip chip-warn',
  signing:  'chip chip-success',
  release:  'chip chip-danger',
  draft:    'chip chip-violet',
  callup:   'chip',
  waiver:   'chip',
}

const KIND_LABEL: Record<string, string> = {
  trade:    'Trade',
  signing:  'Signing',
  release:  'Release',
  draft:    'Draft',
  callup:   'Call-up',
  waiver:   'Waiver',
}

function LeagueTransactionsTab(): JSX.Element {
  const client = useClient()

  const { data, loading, error } = useScreenData<TransactionsView>(
    () => client.getTransactions(100),
    (r) => (r.type === 'transactions' ? r.transactions : null)
  )

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.transactions')} />
      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No transactions recorded yet."
      />
      {data && data.items.length === 0 && (
        <Notice kind="info">No transactions yet this season.</Notice>
      )}
      {data && data.items.length > 0 && (
        <Panel title="Recent Transactions">
          <TransactionsTable items={data.items} />
        </Panel>
      )}
    </section>
  )
}

type TransactionRow = TransactionsView['items'][number]

const TRANSACTION_COLS = sortColumns<TransactionRow>()([
  { key: 'day', label: 'Day', value: (t) => t.day },
  { key: 'kind', label: 'Type', value: (t) => KIND_LABEL[t.kind] ?? t.kind, title: 'Group the wire by what happened' },
  { key: 'teams', label: 'Teams', value: (t) => t.teamNames.join(' / ') },
  { key: 'summary', label: 'Summary' },
])

/** The league wire. Newest first by default; sortable so a GM can pull every
 *  trade, or every move one club made, out of a season's worth of noise. */
function TransactionsTable(props: { items: TransactionRow[] }): JSX.Element {
  const newestFirst = useMemo(() => [...props.items].reverse(), [props.items])
  const { sorted, sortKey, dir, sortBy } = useTableSort(newestFirst, TRANSACTION_COLS, { key: null })
  return (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <SortHeaders columns={TRANSACTION_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((tx) => (
                  <tr key={tx.id}>
                    <td className="muted mono" style={{ whiteSpace: 'nowrap' }}>
                      Day {tx.day}
                    </td>
                    <td>
                      <span className={KIND_CHIP[tx.kind] ?? 'chip'} style={{ fontSize: 10 }}>
                        {KIND_LABEL[tx.kind] ?? tx.kind}
                      </span>
                    </td>
                    <td>
                      <span className="muted small">
                        {tx.teamNames.join(' / ')}
                      </span>
                    </td>
                    <td style={{ maxWidth: 400 }}>
                      <span style={{ fontSize: 13 }}>{tx.summary}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   SCOREBOARD TAB — league-wide scores for a selected day
   ══════════════════════════════════════════════════════════════ */

function LeagueScoreboardTab(): JSX.Element {
  const client = useClient()
  const [selectedDay, setSelectedDay] = useState<number | null>(null)

  const { data, loading, error, refetch } = useScreenData<ScoreboardView>(
    () => selectedDay !== null ? client.getScoreboard(selectedDay) : client.getScoreboard(),
    (r) => (r.type === 'scoreboard' ? r.scoreboard : null)
  )

  function handleDayJump(delta: number): void {
    const base = selectedDay ?? (data?.day ?? 1)
    const next = Math.max(1, base + delta)
    setSelectedDay(next)
    refetch()
  }

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.scoreboard')} />
      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No scoreboard data yet."
      />

      {data && (
        <>
          {/* Day navigation */}
          <div className="row" style={{ gap: 'var(--sp-3)', alignItems: 'center' }}>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => handleDayJump(-1)}
              disabled={loading}
            >
              ← Prev day
            </button>
            <span style={{ fontWeight: 600 }}>Day {data.day}</span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => handleDayJump(+1)}
              disabled={loading}
            >
              Next day →
            </button>
          </div>

          {data.entries.length === 0 ? (
            <Notice kind="info">No games scheduled on day {data.day}.</Notice>
          ) : (
            <Panel title={`Results — Day ${data.day}`}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 'var(--sp-3)',
                }}
              >
                {data.entries.map((entry) => (
                  <ScoreCard key={entry.gameId} entry={entry} />
                ))}
              </div>
            </Panel>
          )}
        </>
      )}
    </section>
  )
}

function ScoreCard(props: {
  entry: ScoreboardView['entries'][number]
}): JSX.Element {
  const { entry } = props
  const homeWon = entry.final && entry.homeGoals > entry.awayGoals
  const awayWon = entry.final && entry.awayGoals > entry.homeGoals

  return (
    <div
      style={{
        background: 'var(--bg2)',
        border: '1px solid var(--line)',
        borderRadius: 'var(--radius-sm)',
        padding: 'var(--sp-3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--sp-1)',
      }}
    >
      {/* Away team */}
      <div className="row-between" style={{ gap: 'var(--sp-2)' }}>
        <span
          style={{
            fontWeight: awayWon ? 700 : 400,
            color: awayWon ? 'var(--text)' : 'var(--muted)',
          }}
        >
          {entry.awayAbbr}
        </span>
        <span
          className="mono"
          style={{
            fontSize: 18,
            fontWeight: awayWon ? 700 : 400,
            color: awayWon ? 'var(--violet-h)' : 'var(--muted)',
          }}
        >
          {entry.awayGoals}
        </span>
      </div>

      {/* Home team */}
      <div className="row-between" style={{ gap: 'var(--sp-2)' }}>
        <span
          style={{
            fontWeight: homeWon ? 700 : 400,
            color: homeWon ? 'var(--text)' : 'var(--muted)',
          }}
        >
          {entry.homeAbbr}
        </span>
        <span
          className="mono"
          style={{
            fontSize: 18,
            fontWeight: homeWon ? 700 : 400,
            color: homeWon ? 'var(--violet-h)' : 'var(--muted)',
          }}
        >
          {entry.homeGoals}
        </span>
      </div>

      {/* Status */}
      <div style={{ marginTop: 'var(--sp-1)' }}>
        {entry.final ? (
          <span className="chip chip-success" style={{ fontSize: 10 }}>Final</span>
        ) : (
          <span className="chip" style={{ fontSize: 10 }}>Scheduled</span>
        )}
      </div>
    </div>
  )
}
