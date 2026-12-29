/**
 * NHL Draft Prospect Rankings — the analyst/media consensus board of the
 * draft-eligible class, modelled on real prospect services (Central Scouting,
 * McKenzie, EliteProspects consensus). Lives under Scouting. Evolves across the
 * season: preliminary → mid-season → final. A separate U17 watch list tracks
 * younger talent that's on the radar but not yet draft-eligible.
 */
import './draftPlan.css'
import { useMemo, useState } from 'react'
import { PotentialRange, PotentialStars, StarRating } from '../components/Stars'
import { CollegeChip } from '../components/CollegeChip'
import type { DraftRankRowView, DraftRankingsView, ScoutBoardRowView } from '../../engine/career/views'
import { LogoMark } from '../components/Crest'
import { NationLink, PlayerLink, TeamLink } from '../components/NavContext'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'
import { bumpRefresh, toast } from '../components/store'
import { useHighlights } from '../components/playback/HighlightPlayer'

/** The analyst board. "Move" only exists once there is a previous board. */
function analystCols(showMove: boolean, showOdds: boolean) {
  return sortColumns<DraftRankRowView>()([
    { key: 'rank', label: 'Expected', value: (p) => p.rank, initialDir: 'asc', title: 'Where the public consensus has him' },
    ...(showMove
      ? [{ key: 'movement', label: 'Move', value: (p: DraftRankRowView) => p.movement ?? 0, title: 'Movement since the last ranking' } as const]
      : []),
    { key: 'name', label: 'Player', value: (p) => p.name, style: { textAlign: 'left' } },
    { key: 'age', label: 'Age', value: (p) => p.age, initialDir: 'asc' },
    { key: 'position', label: 'Pos', value: (p) => p.position },
    { key: 'nation', label: 'Nation', value: (p) => p.nation, style: { textAlign: 'left' } },
    { key: 'league', label: 'League', value: (p) => p.leagueAbbr, style: { textAlign: 'left' } },
    { key: 'team', label: 'Team', value: (p) => p.teamName || p.teamAbbr, style: { textAlign: 'left' } },
    { key: 'potentialStars', label: 'Potential', value: (p) => p.potentialStars, style: { textAlign: 'left' }, title: "The public book's read of his ceiling. Your own scouts' grade lives on Your Scouts' Board." },
    { key: 'projection', label: 'Projection', value: (p) => p.potentialStars, style: { textAlign: 'left' }, title: 'The role the published board projects him into.' },
    { key: 'comp', label: 'Shades of', value: (p) => p.comp?.name ?? null, style: { textAlign: 'left' }, title: 'The established player the book compares his game to.' },
    ...(showOdds
      ? [
          { key: 'pNHLer', label: 'Regular', value: (p: DraftRankRowView) => p.pNHLer ?? null, title: 'League-equivalency projection: chance of becoming an everyday player in the league' } as const,
          { key: 'pStar', label: 'Star', value: (p: DraftRankRowView) => p.pStar ?? null, title: 'League-equivalency projection: chance of becoming an impact/star player' } as const,
        ]
      : []),
  ])
}

const RADAR_COLS = sortColumns<DraftRankRowView>()([
  { key: 'rank', label: 'Expected', value: (p) => p.rank, initialDir: 'asc', title: 'Where the public consensus has him for his own draft year' },
  { key: 'name', label: 'Player', value: (p) => p.name, style: { textAlign: 'left' } },
  { key: 'age', label: 'Age', value: (p) => p.age, initialDir: 'asc' },
  { key: 'position', label: 'Pos', value: (p) => p.position },
  { key: 'nation', label: 'Nation', value: (p) => p.nation, style: { textAlign: 'left' } },
  { key: 'league', label: 'League', value: (p) => p.leagueAbbr, style: { textAlign: 'left' } },
  { key: 'team', label: 'Team', value: (p) => p.teamName || p.teamAbbr, style: { textAlign: 'left' } },
  { key: 'potentialStars', label: 'Potential', value: (p) => p.potentialStars, style: { textAlign: 'left' } },
])

const SCOUT_BOARD_COLS = sortColumns<ScoutBoardRowView>()([
  { key: 'rank', label: 'Our board', value: (p) => p.rank, initialDir: 'asc', title: 'Where your scouts rank him' },
  { key: 'consensusRank', label: 'Expected', value: (p) => p.consensusRank, initialDir: 'asc', title: 'Where the public consensus expects him to go' },
  { key: 'movement', label: 'Move', value: (p) => p.movement, title: 'How far your staff has him from the public board' },
  { key: 'name', label: 'Player', value: (p) => p.name, style: { textAlign: 'left' } },
  { key: 'age', label: 'Age', value: (p) => p.age, initialDir: 'asc' },
  { key: 'position', label: 'Pos', value: (p) => p.position },
  { key: 'league', label: 'League', value: (p) => p.leagueAbbr, style: { textAlign: 'left' } },
  { key: 'team', label: 'Team', value: (p) => p.teamName || p.teamAbbr, style: { textAlign: 'left' } },
  { key: 'potentialStars', label: 'Potential', value: (p) => p.potentialStars, style: { textAlign: 'left' } },
])

/** Stable identity so the sort hooks are not handed a new array each render. */
const NO_RANK_ROWS: DraftRankRowView[] = []

const PHASE_BLURB: Record<DraftRankingsView['phase'], string> = {
  preliminary: 'Early-season consensus — projection-led, expect movement.',
  midseason: 'The board firms up as the season’s body of work grows.',
  final: 'The final pre-draft consensus, weighting production and readiness.',
}

function Stars({ value, potential }: { value: number; potential?: boolean }): JSX.Element {
  return potential ? <PotentialStars stars={value} /> : <StarRating value={value} />
}

export function DraftRankingsScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData(
    () => client.getDraftRankings(),
    (r) => (r.type === 'draftRankings' ? r.draftRankings : null)
  )
  const allRows = data?.rankings ?? NO_RANK_ROWS
  const [board, setBoard] = useState<'analyst' | 'scouts'>('analyst')
  const [scoutId, setScoutId] = useState<string>('') // '' = staff consensus
  const [moveFilter, setMoveFilter] = useState<'all' | 'risers' | 'drops'>('all')
  const rows = useMemo(() => (moveFilter === 'risers'
    ? allRows.filter((r) => (r.movement ?? 0) > 0).sort((a, b) => (b.movement ?? 0) - (a.movement ?? 0))
    : moveFilter === 'drops'
    ? allRows.filter((r) => (r.movement ?? 0) < 0).sort((a, b) => (a.movement ?? 0) - (b.movement ?? 0))
    : allRows), [allRows, moveFilter])
  // The NHLe odds are the Data Analyst's product: no analyst on staff, no columns (never a column of dashes).
  const showOdds = !!data?.rankings.some((r) => r.pNHLer !== undefined)
  const analystColumns = useMemo(() => analystCols(data?.phase !== 'preliminary', showOdds), [data?.phase, showOdds])
  const analystSort = useTableSort(rows, analystColumns, { key: null })
  const radarSort = useTableSort(data?.radar ?? NO_RANK_ROWS, RADAR_COLS, { key: null })

  return (
    <div className="stack" style={{ gap: 'var(--sp-4)' }}>
      <ScreenHeader title={t('screen.recruitmentBoard')}>
        <span className="muted small">The public book on the draft-eligible class. Every club reads it — your edge is what your own scouts see that it doesn&apos;t.</span>
      </ScreenHeader>
      <ScreenStateNotices
        loading={loading}
        error={error}
        empty={!loading && allRows.length === 0}
        emptyText="No draft-eligible prospects to rank. Load a multi-league database to scout the class across junior, college, Europe and beyond."
      />

      {data && allRows.length > 0 && (
        <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-sm${board === 'analyst' ? ' btn-primary' : ''}`} onClick={() => setBoard('analyst')}>
            Analyst Consensus
          </button>
          <button type="button" className={`btn btn-sm${board === 'scouts' ? ' btn-primary' : ''}`} onClick={() => setBoard('scouts')}>
            Your Scouts’ Board
          </button>
          {board === 'analyst' && data.phase !== 'preliminary' && (
            <span className="row" style={{ gap: 4, marginLeft: 'auto', alignItems: 'center' }}>
              <span className="muted small">Show:</span>
              {(['all', 'risers', 'drops'] as const).map((f) => (
                <button key={f} type="button" className={`btn btn-sm${moveFilter === f ? ' btn-primary' : ''}`} onClick={() => setMoveFilter(f)}>
                  {f === 'all' ? 'All' : f === 'risers' ? '▲ Risers' : '▼ Drops'}
                </button>
              ))}
            </span>
          )}
        </div>
      )}

      {data && board === 'scouts' && (() => {
        const picked = scoutId ? data.scoutBoards.find((b) => b.scoutId === scoutId) : null
        const rows = picked ? picked.rows : data.scoutBoard
        const who = picked ? picked.scoutName : 'Staff consensus'
        return (
          <>
            {data.scoutBoards.length > 0 && (
              <Panel title="Whose board?">
                <div className="muted small" style={{ marginBottom: 8 }}>
                  The staff consensus is the board the war room drafts from. Each scout also keeps his own:
                  only the kids <b>he</b> has watched, ranked on his read. When they disagree, that is information.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 'var(--sp-2)' }}>
                  <button
                    type="button"
                    className={`panel${scoutId === '' ? ' panel-active' : ''}`}
                    style={{ textAlign: 'left', cursor: 'pointer', padding: '8px 10px', border: scoutId === '' ? '1px solid var(--violet-h)' : undefined }}
                    onClick={() => setScoutId('')}
                  >
                    <div style={{ fontWeight: 700 }}>Staff consensus</div>
                    <div className="muted small">{data.classCoverage.filed} of {data.classCoverage.total} eligibles filed on</div>
                  </button>
                  {data.scoutBoards.map((b) => (
                    <button
                      key={b.scoutId}
                      type="button"
                      className="panel"
                      style={{ textAlign: 'left', cursor: 'pointer', padding: '8px 10px', border: scoutId === b.scoutId ? '1px solid var(--violet-h)' : undefined }}
                      onClick={() => setScoutId(b.scoutId)}
                    >
                      <div style={{ fontWeight: 700 }}>{b.scoutName}</div>
                      <div className="muted small">{b.seenCount ?? b.rows.length} prospect{(b.seenCount ?? b.rows.length) === 1 ? '' : 's'} seen in person</div>
                      {b.eye && <div className="small" style={{ marginTop: 3, lineHeight: 1.35 }}>{b.eye.line}</div>}
                      {b.trackRecord && (
                        <div className="small" style={{ marginTop: 3, lineHeight: 1.35, color: b.trackRecord.trust ? (b.trackRecord.trust === 'trust' ? 'var(--success)' : b.trackRecord.trust === 'check' ? 'var(--amber)' : 'var(--text)') : b.trackRecord.classesJudged === 0 ? 'var(--muted)' : b.trackRecord.hits > b.trackRecord.publicHits ? 'var(--success)' : b.trackRecord.hits < b.trackRecord.publicHits ? 'var(--amber)' : 'var(--text)' }}>
                          {b.trackRecord.line}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                <div className="row" data-testid="board-lean" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
                  <span className="small" style={{ fontWeight: 700 }}>{t('board.leanTitle')}</span>
                  <select
                    value={data.scoutBoards.find((b) => b.leanedOn)?.scoutId ?? ''}
                    onChange={(e) => { const v = e.target.value || null; void client.setBoardLean(v).then((r) => { if (r.type === 'error') toast(r.message, 'error'); else { bumpRefresh(); refetch() } }) }}
                    style={{ minWidth: 220 }}
                  >
                    <option value="">{t('board.leanRoom')}</option>
                    {data.scoutBoards.filter((b) => (b.seenCount ?? b.rows.length) > 0).map((b) => (
                      <option key={b.scoutId} value={b.scoutId}>{b.scoutName}{b.trackRecord?.trustLabel ? ` · ${b.trackRecord.trustLabel}` : ''}</option>
                    ))}
                  </select>
                  <span className="muted small">{t('board.leanBlurb')}</span>
                </div>
              </Panel>
            )}
            <ScoutBoardPanel rows={rows} draftYear={data.draftYear} who={who} coverage={data.classCoverage} personal={!!picked} myGuys={data.myGuys} />
          </>
        )
      })()}

      {data && board === 'analyst' && allRows.length > 0 && (
        <Panel title={`Draft Prospect Rankings — ${data.draftYear} class`}>
          <div className="muted small" style={{ marginBottom: 8 }}>
            <strong style={{ color: 'var(--accent2, #e0b341)' }}>{data.phaseLabel}</strong>
            {' · '}{PHASE_BLURB[data.phase]}
            {moveFilter !== 'all' && ` · ${moveFilter === 'risers' ? 'biggest risers' : 'biggest drops'} since the last ranking`}
          </div>
          {rows.length === 0 && (
            <div className="muted small">No {moveFilter} to show at this stage.</div>
          )}
          <div className="list-window"><table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <SortHeaders columns={analystColumns} sortKey={analystSort.sortKey} dir={analystSort.dir} onSort={analystSort.sortBy} />
              </tr>
            </thead>
            <tbody>
              {analystSort.sorted.map((p) => (
                <tr key={p.playerId}>
                  <td className="muted" style={{ textAlign: 'center', fontWeight: 700 }}>{p.rank}</td>
                  {data.phase !== 'preliminary' && (
                    <td style={{ textAlign: 'center' }}><Movement value={p.movement ?? 0} /></td>
                  )}
                  <td>
                    <PlayerLink playerId={p.playerId} name={p.name} />{data.myGuys?.includes(p.playerId) && <MyGuyChip />}
                    {p.eligibility === 'reentry' && (
                      <span className="muted small" title="Re-entry eligible (passed over)"> · RE</span>
                    )}
                    {p.tape && p.tape.length > 0 && (
                      <button
                        type="button"
                        className="prospect-tape"
                        data-testid="prospect-tape"
                        title={t('highlights.prospects')}
                        onClick={() => useHighlights.getState().show({ title: `${p.name} · ${t('highlights.prospects')}`, momentIds: [p.tape![0]!] })}
                      >
                        ▶ {t('highlights.tape')}
                      </button>
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }}>{p.age}</td>
                  <td style={{ textAlign: 'center' }}>{p.position}</td>
                  <td className="muted"><NationLink nation={p.nation} /></td>
                  <td className="muted">{p.leagueAbbr}<CollegeChip cls={p.collegeClass} /></td>
                  <td className="muted" title={p.teamName || p.teamAbbr}><LogoMark name={p.teamName} /><TeamLink teamId={p.teamId} name={p.teamName || p.teamAbbr} /></td>
                  <td><Stars value={p.potentialStars} potential /></td>
                  <td className="muted" style={{ fontSize: 11.5 }}>{p.analystRole ?? '—'}</td>
                  <td style={{ fontSize: 12 }}>{p.comp ? <PlayerLink playerId={p.comp.id} name={p.comp.name} /> : <span className="muted">—</span>}</td>
                  {showOdds && <td style={{ textAlign: 'center' }}><Pct value={p.pNHLer} /></td>}
                  {showOdds && <td style={{ textAlign: 'center' }}><Pct value={p.pStar} accent /></td>}
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      )}

      {data && board === 'analyst' && data.radar.length === 0 && (
        <Panel title="On the radar — U17s your staff has watched">
          <div className="muted small" style={{ lineHeight: 1.6 }}>
            {data.radarUnseen === 0 ? (
              <>This database has no 14–16-year-olds in it — load a multi-league world and the
              radar becomes the place your scouts find players two drafts early.</>
            ) : (
              <>Nobody. There are <b>{data.radarUnseen.toLocaleString()}</b> players aged 14–16 in the
              database and your department has not watched one of them closely enough to have an
              opinion. Point a scout at a junior league or a nation under <b>Recruitment → Scouts &amp; Coverage</b> and
              the names you find here will be names nobody else has.</>
            )}
          </div>
        </Panel>
      )}

      {data && board === 'analyst' && data.radar.length > 0 && (
        <Panel title="On the radar — U17s your staff has watched">
          <div className="muted small" style={{ marginBottom: 8 }}>
            The 14–16s <b>your own scouts</b> have filed on, best projected ceiling first. This list is
            yours, not the public book&apos;s — {data.radarUnseen.toLocaleString()} more are out there unwatched.
          </div>
          <div className="list-window"><table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <SortHeaders columns={RADAR_COLS} sortKey={radarSort.sortKey} dir={radarSort.dir} onSort={radarSort.sortBy} />
              </tr>
            </thead>
            <tbody>
              {radarSort.sorted.map((p) => (
                <tr key={p.playerId}>
                  <td className="muted" style={{ textAlign: 'center' }}>{p.rank}</td>
                  <td><PlayerLink playerId={p.playerId} name={p.name} /></td>
                  <td style={{ textAlign: 'center' }}>{p.age}</td>
                  <td style={{ textAlign: 'center' }}>{p.position}</td>
                  <td className="muted"><NationLink nation={p.nation} /></td>
                  <td className="muted">{p.leagueAbbr}<CollegeChip cls={p.collegeClass} /></td>
                  <td className="muted" title={p.teamName || p.teamAbbr}><LogoMark name={p.teamName} /><TeamLink teamId={p.teamId} name={p.teamName || p.teamAbbr} /></td>
                  <td><Stars value={p.potentialStars} potential /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      )}
    </div>
  )
}

/** NHLe projection percentage (blank for goalies / unknown). */
function Pct({ value, accent }: { value: number | undefined; accent?: boolean }): JSX.Element {
  if (value === undefined) return <span className="muted" style={{ fontSize: 11 }}>—</span>
  const color = accent
    ? (value >= 50 ? 'var(--success, #4caf72)' : value >= 25 ? 'var(--accent2, #e0b341)' : 'var(--muted)')
    : (value >= 80 ? 'var(--success, #4caf72)' : value >= 50 ? 'var(--accent2, #e0b341)' : 'var(--muted)')
  return <span style={{ color, fontWeight: 700, fontSize: 12 }}>{value}%</span>
}

/** Movement chip: ▲N if your scouts have him higher than consensus, ▼N lower. */
function Movement({ value }: { value: number }): JSX.Element {
  if (value === 0) return <span className="muted" style={{ fontSize: 11 }}>—</span>
  const up = value > 0
  return (
    <span style={{ color: up ? 'var(--success, #4caf72)' : 'var(--danger, #d8584f)', fontWeight: 700, fontSize: 12 }}>
      {up ? '▲' : '▼'}{Math.abs(value)}
    </span>
  )
}

/** The GM's own name is beside him. */
function MyGuyChip(): JSX.Element {
  return <span className="dp-myguy" style={{ marginLeft: 6 }} title="You put your name beside him">Your man</span>
}

function ScoutBoardPanel({ rows, draftYear, who, coverage, personal = false, myGuys }: {
  myGuys?: string[] | undefined
  rows: ScoutBoardRowView[]; draftYear: number; who: string
  coverage: { filed: number; total: number; pct: number }
  /** A single scout's own board: only players he watched, with the staff rank beside his. */
  personal?: boolean
}): JSX.Element {
  const [seenOnly, setSeenOnly] = useState(false)
  const [splitsOnly, setSplitsOnly] = useState(false)
  const shown = rows.filter((r) => (!seenOnly || r.seen) && (!splitsOnly || !!r.split))
  const splitCount = rows.filter((r) => !!r.split).length
  // Sort the filtered set — a header click re-orders what the toggle left visible.
  const { sorted, sortKey, dir, sortBy } = useTableSort(shown, SCOUT_BOARD_COLS, { key: null })
  if (rows.length === 0 && personal) {
    return (
      <Panel title={`${who} — ${draftYear} class`}>
        <div className="muted small">
          {who} hasn’t watched anyone from this class yet, so he has no board. Put him on the draft class
          (or a junior league) under Recruitment → Scouts &amp; Coverage and his own ranking fills as he sees players.
        </div>
      </Panel>
    )
  }
  if (rows.length === 0) {
    return (
      <Panel title="Your Scouts’ Board">
        <div className="muted small">
          Your scouts haven’t built a board yet. Assign scouts to the prospect pool to develop your own rankings —
          they’ll diverge from the consensus the more your staff sees.
        </div>
      </Panel>
    )
  }
  return (
    <Panel title={`${who} — ${draftYear} class`}>
      {personal ? (
        <div className="muted small" style={{ marginBottom: 8, lineHeight: 1.6 }}>
          {who}’s own ranking: only the {rows.length} prospect{rows.length === 1 ? '' : 's'} he has watched in person, on his read.
          <b> Staff</b> is where the department consensus has the same player; a green row is a kid he likes more than the room, a red one less.
        </div>
      ) : (
      <div className="muted small" style={{ marginBottom: 8, lineHeight: 1.6 }}>
        {who === 'Staff consensus' ? 'Your staff’s' : `${who}’s`} own ranking, re-ordered from the consensus by what they’ve
        seen — intangibles, interviews, and the underlying game. <strong style={{ color: 'var(--success, #4caf72)' }}>▲</strong> means
        higher than the board; <strong style={{ color: 'var(--danger, #d8584f)' }}>▼</strong> lower.
        <br />
        A prospect nobody has watched sits at consensus with <b>no ceiling grade at all</b> — a dash,
        not a guess. Your department has filed on{' '}
        <b style={{ color: coverage.pct >= 45 ? 'var(--success, #4caf72)' : coverage.pct >= 15 ? 'var(--accent2, #e0b341)' : 'var(--danger, #d8584f)' }}>
          {coverage.filed} of {coverage.total}
        </b>{' '}
        eligibles ({coverage.pct}%).
      </div>
      )}
      {!personal && <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', marginBottom: 8 }}>
        <button type="button" className={`btn btn-sm${seenOnly ? ' btn-primary' : ''}`} onClick={() => setSeenOnly((v) => !v)}>
          {seenOnly ? 'Showing only prospects we have seen' : 'Show only prospects we have seen'}
        </button>
        {splitCount > 0 && (
          <button type="button" className={`btn btn-sm${splitsOnly ? ' btn-primary' : ''}`} onClick={() => setSplitsOnly((v) => !v)}>
            {t('board.splitsOnly', { count: splitCount })}
          </button>
        )}
        <span className="muted small">{shown.length} row{shown.length === 1 ? '' : 's'}</span>
      </div>}
      <div className="list-window"><table className="data-table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <SortHeaders columns={SCOUT_BOARD_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((p) => (
            <tr key={p.playerId} style={p.verdict === 'higher'
              ? { background: 'rgba(76,175,114,0.07)' }
              : p.verdict === 'lower' ? { background: 'rgba(216,88,79,0.07)' } : undefined}>
              <td className="muted" style={{ textAlign: 'center', fontWeight: 700 }}>{p.rank}</td>
              <td className="muted" style={{ textAlign: 'center' }}>{p.consensusRank}</td>
              <td style={{ textAlign: 'center' }}><Movement value={p.movement} /></td>
              <td>
                <PlayerLink playerId={p.playerId} name={p.name} />{myGuys?.includes(p.playerId) && <MyGuyChip />}
                {!p.seen && <span className="muted small" title="Not yet scouted"> · unseen</span>}
                {p.eligibility === 'reentry' && <span className="muted small" title="Re-entry eligible"> · RE</span>}
                {personal && p.staffRank !== undefined && <span className="muted small" title="Where the staff consensus board has him"> · staff #{p.staffRank}</span>}
                {/* E2: an arrow on its own reads as a contradiction next to a high
                    potential grade — the staff's position is stated in words. */}
                {(personal || p.verdict !== 'inline') && p.note && (
                  <div className="muted" style={{ fontSize: 10, lineHeight: 1.3 }}>{p.note}</div>
                )}
                {!personal && p.split && (
                  <div data-testid="board-split" style={{ fontSize: 10.5, lineHeight: 1.35, color: 'var(--amber)', marginTop: 1 }}
                    title={(p.splits ?? []).map((x) => `${x.scoutName} (${x.rank}): ${x.reason || t('board.withRoom')}`).join('\n')}>
                    {t('board.split')}: {p.split}
                    {(() => {
                      const hi = p.splits?.[0], lo = p.splits?.[p.splits.length - 1]
                      return hi && lo ? <span className="muted"> · “{hi.reason || t('board.withRoom')}” / “{lo.reason || t('board.withRoom')}”</span> : null
                    })()}
                  </div>
                )}
              </td>
              <td style={{ textAlign: 'center' }}>{p.age}</td>
              <td style={{ textAlign: 'center' }}>{p.position}</td>
              <td className="muted">{p.leagueAbbr}<CollegeChip cls={p.collegeClass} /></td>
              <td className="muted" title={p.teamName || p.teamAbbr}><LogoMark name={p.teamName} /><TeamLink teamId={p.teamId} name={p.teamName || p.teamAbbr} /></td>
              <td>
                {p.seen
                  ? <PotentialRange
                      stars={p.potentialStars}
                      {...(p.potentialLoStars !== undefined ? { lo: p.potentialLoStars } : {})}
                      {...(p.potentialHiStars !== undefined ? { hi: p.potentialHiStars } : {})}
                      {...(p.potentialConfidence ? { confidence: p.potentialConfidence } : {})}
                      word
                    />
                  : <span className="muted" style={{ fontSize: 11 }} title="Nobody in your building has watched him — there is no read to show">no read</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </Panel>
  )
}
