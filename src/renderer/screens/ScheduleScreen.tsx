import type { DashboardView, RivalriesView, ScheduleView } from '../../worker/protocol'
import type { ScheduleEntryView } from '../../engine/career/views'
import { fmtDate } from '../components/format'
import { TeamCrest } from '../components/Crest'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { Sparkline } from '../components/primitives'
import { useClient, useScreenData } from '../hooks/useSim'
import { useNav } from '../components/NavContext'
import { t } from '../i18n'
import { outdoorLine } from '../lib/soulText'
import { col } from '../i18n/columns'

/** Fixtures grouped by month; next game highlighted; results shown as chips. Rival fixtures get a badge. */
export function ScheduleScreen(props: { teamId?: string } = {}): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { teamId } = props
  const { data, loading, error } = useScreenData<ScheduleView>(
    () => (teamId ? client.getTeamSchedule(teamId) : client.getSchedule()),
    (r) => (r.type === 'schedule' ? r.schedule : null)
  )

  const { data: dashboard } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null)
  )

  const { data: rivalries } = useScreenData<RivalriesView>(
    () => client.getRivalries(),
    (r) => (r.type === 'rivalries' ? r.rivalries : null)
  )

  // Build a Set of opponent teamIds that are rivals of the user.
  const userTeamId = dashboard?.userTeam.teamId ?? null
  const rivalTeamIds = new Set<string>()
  if (userTeamId && rivalries) {
    for (const rv of rivalries.rivalries) {
      if (rv.intensity >= 60) {
        if (rv.teamAId === userTeamId) rivalTeamIds.add(rv.teamBId)
        else if (rv.teamBId === userTeamId) rivalTeamIds.add(rv.teamAId)
      }
    }
  }

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.schedule')} />
      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No schedule yet."
      />
      {data && (
        <ScheduleBody
          entries={data.entries}
          rivalTeamIds={rivalTeamIds}
          onOpenBoxScore={(gameId) => nav.navigate('matchcenter', { gameId })}
        />
      )}
    </section>
  )
}

/* ── internal ── */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function monthKey(iso: string): string {
  // '2026-10-12' → '2026-10'
  return iso.slice(0, 7)
}

function monthLabel(key: string): string {
  const [year, mon] = key.split('-')
  const idx = Number(mon) - 1
  return `${MONTH_NAMES[idx] ?? key} ${year}`
}

function groupByMonth(entries: ScheduleEntryView[]): Array<{ key: string; rows: ScheduleEntryView[] }> {
  const map = new Map<string, ScheduleEntryView[]>()
  for (const e of entries) {
    const k = monthKey(e.date)
    let arr = map.get(k)
    if (!arr) { arr = []; map.set(k, arr) }
    arr.push(e)
  }
  return Array.from(map.entries()).map(([key, rows]) => ({ key, rows }))
}

function resultChip(entry: ScheduleEntryView): JSX.Element | null {
  if (!entry.result) return <span className="muted">—</span>
  const r = entry.result
  const label = r.won
    ? r.decidedBy === 'overtime' ? 'W (OT)' : r.decidedBy === 'shootout' ? 'W (SO)' : 'W'
    : r.decidedBy === 'overtime' ? 'OTL'    : r.decidedBy === 'shootout' ? 'SOL'     : 'L'
  const cls = r.won ? 'chip chip-success' : r.decidedBy !== 'regulation' ? 'chip chip-warn' : 'chip chip-danger'
  const score = `${r.homeGoals}–${r.awayGoals}`
  return <span className={cls}>{label} · {score}</span>
}

function ScheduleBody(props: { entries: ScheduleEntryView[]; rivalTeamIds: Set<string>
  onOpenBoxScore: (gameId: string) => void
}): JSX.Element {
  const groups = groupByMonth(props.entries)
  const playedEntries = props.entries.filter((e) => e.result !== null)
  const played = playedEntries.length
  const total = props.entries.length
  const wins = props.entries.filter((e) => e.result?.won).length
  const losses = props.entries.filter((e) => e.result && !e.result.won && e.result.decidedBy === 'regulation').length
  const otl = props.entries.filter((e) => e.result && !e.result.won && e.result.decidedBy !== 'regulation').length

  // Running cumulative goal differential across played games (from-the-user POV).
  let cum = 0
  const diffSeries = playedEntries.map((e) => {
    const r = e.result!
    const gf = e.home ? r.homeGoals : r.awayGoals
    const ga = e.home ? r.awayGoals : r.homeGoals
    cum += gf - ga
    return cum
  })
  const finalDiff = diffSeries.length ? diffSeries[diffSeries.length - 1]! : 0
  const trendUp = finalDiff >= 0

  return (
    <div className="stack">
      <div className="row" style={{ gap: 'var(--sp-5)', flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="stat">
          <div className="stat-value">{played}<span className="muted" style={{ fontSize: 16 }}>/{total}</span></div>
          <div className="stat-label">Games played</div>
        </div>
        {played > 0 && (
          <div className="stat">
            <div className="stat-value">{wins}–{losses}–{otl}</div>
            <div className="stat-label">W – L – OTL</div>
          </div>
        )}
        {diffSeries.length > 1 && (
          <div className="stat">
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span className="stat-value" style={{ color: trendUp ? 'var(--green)' : 'var(--red)' }}>
                {finalDiff > 0 ? `+${finalDiff}` : finalDiff}
              </span>
              <Sparkline
                data={diffSeries}
                width={132}
                height={30}
                fill
                color={trendUp ? 'var(--green)' : 'var(--red)'}
              />
            </div>
            <div className="stat-label">Goal differential trend</div>
          </div>
        )}
      </div>

      {groups.map((g) => (
        <Panel key={g.key} title={monthLabel(g.key)}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{col('Date')}</th>
                  <th>{col('H/A')}</th>
                  <th>{col('Opponent')}</th>
                  <th className="num">{col('Result')}</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((e) => {
                  const isRival = props.rivalTeamIds.has(e.opponentTeamId)
                  const playedGame = e.result !== null
                  return (
                    <tr
                      key={e.gameId}
                      className={e.isNext ? 'is-user' : undefined}
                      style={playedGame ? { cursor: 'pointer' } : undefined}
                      title={playedGame ? 'View the box score' : undefined}
                      onClick={playedGame ? () => props.onOpenBoxScore(e.gameId) : undefined}
                    >
                      <td className="muted">{fmtDate(e.date)}</td>
                      <td>
                        <span className={e.home ? 'chip chip-accent' : 'chip'}>
                          {e.home ? 'H' : 'A'}
                        </span>
                      </td>
                      <td>
                        <span className="row" style={{ gap: 'var(--sp-2)' }}>
                          <TeamCrest
                            className="crest"
                            teamId={e.opponentTeamId}
                            abbr={e.opponentAbbr.slice(0, 2)}
                            style={{ width: 20, height: 20, fontSize: 9 }}
                          />
                          {e.opponentName}
                          {e.isNext && <span className="chip chip-warn" style={{ fontSize: 10 }}>Next</span>}
                          {isRival && (
                            <span
                              className="chip chip-danger"
                              style={{ fontSize: 9, padding: '1px 5px' }}
                            >
                              Rivalry
                            </span>
                          )}
                          {e.outdoor && (
                            <span className="chip chip-info" data-testid="outdoor-chip" title={outdoorLine(e.outdoor)} style={{ fontSize: 9, padding: '1px 5px' }}>
                              {t('outdoor.chip')}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="num">{resultChip(e)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
    </div>
  )
}
