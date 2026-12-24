import { useMemo, useState } from 'react'
import type { AppIcon } from '../components/icons'
import type { HistoryView } from '../../worker/protocol'
import type { DraftClassHistoryView, FranchiseHistoryView, HallBallotRow, HallMemberView, HallView, SeasonStoryView, TradeTreeNodeView, TradeTreeView } from '@engine/career/views'
import type { AwardRecord, LegendRecord, RecordEntry, SeasonArchive } from '@engine/story/records'
import { PlayerLink, TeamLink, useNav } from '../components/NavContext'
import { Notice, Panel, ScreenStateNotices } from '../components/ui'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'

const SEASON_COLS = sortColumns<SeasonArchive>()([
  { key: 'year', label: 'Season', value: (s) => s.year, style: { width: 72 } },
  { key: 'champion', label: 'Champion', value: (s) => s.championName ?? null },
  { key: 'presidents', label: "Presidents'", value: (s) => s.presidentsTeamName ?? null },
  { key: 'points', label: 'Points Leader', value: (s) => s.leaders.points?.value ?? null },
  { key: 'goals', label: 'Goals Leader', value: (s) => s.leaders.goals?.value ?? null },
  { key: 'wins', label: 'Wins Leader', value: (s) => s.leaders.wins?.value ?? null },
  {
    key: 'userTeamRank',
    label: 'Your Rank',
    value: (s) => s.userTeamRank,
    align: 'right',
    initialDir: 'asc',
    title: 'Where your club finished — your best years first',
  },
])

const AWARD_COLS = sortColumns<AwardRecord>()([
  { key: 'year', label: 'Season', value: (e) => e.year, style: { width: 72 } },
  { key: 'winner', label: 'Winner', value: (e) => e.playerName },
  { key: 'team', label: 'Team', value: (e) => e.teamAbbr },
  { key: 'value', label: 'Value', value: (e) => e.value, align: 'right' },
])
import { useClient, useScreenData } from '../hooks/useSim'
import { col } from '../i18n/columns'
import { useT } from '../i18n'
import { seasonLabel, titleYear } from '@engine/shared/seasonLabel'

/* ── tab ids ── */
type TabId = 'records' | 'seasons' | 'awards' | 'legends' | 'hall' | 'franchises' | 'drafts' | 'chronicle' | 'trades'

const TABS: Array<{ id: TabId; label: string; labelKey?: 'history.tab.chronicle' | 'history.tab.trades' }> = [
  { id: 'chronicle', label: 'Chronicle', labelKey: 'history.tab.chronicle' },
  { id: 'records', label: 'Records' },
  { id: 'seasons', label: 'Seasons' },
  { id: 'awards',  label: 'Awards' },
  { id: 'legends', label: 'Legends' },
  { id: 'hall',    label: 'The Hall' },
  { id: 'franchises', label: 'Franchises' },
  { id: 'drafts', label: 'Draft Grades' },
  { id: 'trades', label: 'Trade Trees', labelKey: 'history.tab.trades' },
]

/* ── gold accent helpers ── */
const GOLD        = '#d4a017'
const GOLD_DIM    = 'rgba(212,160,23,0.18)'
const GOLD_BORDER = 'rgba(212,160,23,0.35)'
const SILVER      = '#9ba3af'
const BRONZE      = '#c97c3b'

function rankColor(rank: number): string {
  if (rank === 1) return GOLD
  if (rank === 2) return SILVER
  if (rank === 3) return BRONZE
  return 'var(--muted)'
}

/** Format a RecordEntry value: save pct to .000, integers plain */
function fmtValue(stat: string, value: number): string {
  if (stat === 'savePct') return value.toFixed(3)
  return String(value)
}

/* ═══════════════════════════════════════════════════════════════
   Main screen
   ═══════════════════════════════════════════════════════════════ */

export function HistoryScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error } = useScreenData<HistoryView>(
    () => client.getHistory(),
    (r) => (r.type === 'history' ? r.history : null),
  )
  const nav = useNav()
  const [tab, setTab] = useState<TabId>(nav.params.tab === 'chronicle' ? 'chronicle' : 'records')
  const t = useT()

  return (
    <section className="stack">
      {/* Prestigious header with gold glow */}
      <div
        className="screen-header"
        style={{ borderBottom: `1px solid ${GOLD_BORDER}`, paddingBottom: 'var(--sp-3)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
          <Icon size={24} color="var(--amber)"><Icons.Trophy /></Icon>
          <div>
            <h1
              className="screen-title"
              style={{ color: GOLD, letterSpacing: 1 }}
            >
              TROPHY ROOM
            </h1>
            <div
              className="muted small"
              style={{ fontSize: 11, marginTop: 2 }}
            >
              League history · records · legends
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            className={`tab${tab === tb.id ? ' active' : ''}`}
            onClick={() => setTab(tb.id)}
          >
            {tb.labelKey ? t(tb.labelKey) : tb.label}
          </button>
        ))}
      </div>

      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No history recorded yet. Complete a season to see records."
      />

      {data && (
        <>
          {tab === 'records' && <RecordsTab data={data} />}
          {tab === 'seasons' && <SeasonsTab seasons={data.seasons} />}
          {tab === 'awards'  && <AwardsTab awards={data.awards} />}
          {tab === 'legends' && <LegendsTab legends={data.legends} />}
          {tab === 'hall' && data.hall && <HallTab hall={data.hall} />}
          {tab === 'franchises' && <FranchisesTab franchises={data.franchises ?? []} />}
          {tab === 'drafts' && <DraftGradesTab classes={data.draftGrades ?? []} />}
          {tab === 'chronicle' && <ChronicleTab stories={data.seasonStories ?? []} />}
          {tab === 'trades' && <TradeTreesTab trees={data.tradeTrees ?? []} />}
        </>
      )}
    </section>
  )
}

/* ═══════════════════════════════════════════════════════════════
   RECORDS TAB
   ═══════════════════════════════════════════════════════════════ */

function RecordsTab(props: { data: HistoryView }): JSX.Element {
  const { data } = props

  const singleSeasonBoards: Array<{ label: string; stat: string; entries: RecordEntry[] }> = [
    { label: 'Goals (Single Season)',   stat: 'goals',   entries: data.singleSeason.goals },
    { label: 'Assists (Single Season)', stat: 'assists', entries: data.singleSeason.assists },
    { label: 'Points (Single Season)',  stat: 'points',  entries: data.singleSeason.points },
    { label: 'Wins (Single Season)',    stat: 'wins',    entries: data.singleSeason.wins },
    { label: 'Shutouts (Single Season)', stat: 'shutouts', entries: data.singleSeason.shutouts ?? [] },
    { label: 'Save % (Single Season)',  stat: 'savePct', entries: data.singleSeason.savePct },
  ]

  const careerBoards: Array<{ label: string; stat: string; entries: RecordEntry[] }> = [
    { label: 'Goals (Career)',        stat: 'goals',       entries: data.career.goals },
    { label: 'Assists (Career)',      stat: 'assists',     entries: data.career.assists },
    { label: 'Points (Career)',       stat: 'points',      entries: data.career.points },
    { label: 'Games Played (Career)', stat: 'gamesPlayed', entries: data.career.gamesPlayed },
  ]

  const hasAnySingleSeason = singleSeasonBoards.some((b) => b.entries.length > 0)
  const hasAnyCareer = careerBoards.some((b) => b.entries.length > 0)

  return (
    <div className="stack">
      {/* Section: Single Season */}
      <BoardSectionHeader label="Single-Season Records" />
      {!hasAnySingleSeason && (
        <Notice kind="info">No single-season records yet — complete a season to populate these boards.</Notice>
      )}
      <div className="grid grid-3" style={{ gap: 'var(--sp-4)' }}>
        {singleSeasonBoards.map((board) => (
          <RecordBoard key={board.label} label={board.label} stat={board.stat} entries={board.entries} />
        ))}
      </div>

      {/* Section: Career */}
      <BoardSectionHeader label="Career Records" />
      {!hasAnyCareer && (
        <Notice kind="info">No career records yet — players must retire before appearing here.</Notice>
      )}
      <div className="grid grid-3" style={{ gap: 'var(--sp-4)' }}>
        {careerBoards.map((board) => (
          <RecordBoard key={board.label} label={board.label} stat={board.stat} entries={board.entries} />
        ))}
      </div>
    </div>
  )
}

function BoardSectionHeader(props: { label: string }): JSX.Element {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--sp-3)',
        margin: 'var(--sp-3) 0 var(--sp-2)',
      }}
    >
      <span
        style={{
          flex: 'none',
          width: 3,
          height: 18,
          borderRadius: 2,
          background: GOLD,
          opacity: 0.8,
        }}
      />
      <span
        style={{
          fontSize: 11,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 1,
          color: GOLD,
          opacity: 0.85,
        }}
      >
        {props.label}
      </span>
    </div>
  )
}

function RecordBoard(props: { label: string; stat: string; entries: RecordEntry[] }): JSX.Element {
  const { label, stat, entries } = props

  return (
    <div
      className="panel"
      style={{
        padding: 0,
        overflow: 'hidden',
        border: `1px solid ${entries.length > 0 ? GOLD_BORDER : 'var(--line)'}`,
        background: entries.length > 0 ? `linear-gradient(160deg, ${GOLD_DIM} 0%, var(--bg1) 40%)` : 'var(--bg1)',
      }}
    >
      {/* board header */}
      <div
        style={{
          padding: 'var(--sp-3) var(--sp-4)',
          borderBottom: `1px solid ${entries.length > 0 ? GOLD_BORDER : 'var(--line)'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 0.8,
            color: entries.length > 0 ? GOLD : 'var(--violet-h)',
          }}
        >
          {label}
        </span>
      </div>

      {entries.length === 0 ? (
        <div style={{ padding: 'var(--sp-4)', color: 'var(--muted)', fontSize: 12 }}>
          No entries yet
        </div>
      ) : (
        <div>
          {entries.slice(0, 10).map((entry, idx) => (
            <RecordRow
              key={`${entry.playerId}-${entry.year}-${idx}`}
              rank={idx + 1}
              entry={entry}
              stat={stat}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function RecordRow(props: { rank: number; entry: RecordEntry; stat: string }): JSX.Element {
  const { rank, entry, stat } = props
  const color = rankColor(rank)

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--sp-3)',
        padding: '5px var(--sp-4)',
        borderTop: rank === 1 ? 'none' : '1px solid rgba(42,34,64,0.5)',
        background: rank === 1 ? `rgba(212,160,23,0.06)` : 'transparent',
        transition: 'background 0.1s ease',
      }}
      onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.background = 'var(--bg3)' }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.background = rank === 1 ? `rgba(212,160,23,0.06)` : 'transparent' }}
    >
      {/* rank */}
      <span
        style={{
          width: 20,
          textAlign: 'center',
          fontSize: 12,
          fontWeight: 700,
          color,
          flexShrink: 0,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {rank === 1 ? '▲' : rank}
      </span>

      {/* player + team */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <PlayerLink playerId={entry.playerId} name={entry.playerName} />
        <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 1 }}>
          {entry.teamAbbr} · {seasonLabel(entry.year)}
        </div>
      </div>

      {/* value */}
      <span
        style={{
          fontSize: 15,
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          color: rank <= 3 ? color : 'var(--text)',
          flexShrink: 0,
        }}
      >
        {fmtValue(stat, entry.value)}
      </span>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   SEASONS TAB
   ═══════════════════════════════════════════════════════════════ */

function SeasonsTab(props: { seasons: SeasonArchive[] }): JSX.Element {
  const { seasons } = props

  if (seasons.length === 0) {
    return (
      <Notice kind="info">No completed seasons yet. Finish a season to archive it here.</Notice>
    )
  }

  // Newest first by default; any header click takes over.
  const newestFirst = useMemo(() => [...seasons].reverse(), [seasons])
  const { sorted, sortKey, dir, sortBy } = useTableSort(newestFirst, SEASON_COLS, { key: null })

  return (
    <Panel>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={SEASON_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
            </tr>
          </thead>
          <tbody>
            {sorted.map((season) => (
              <SeasonRow key={season.year} season={season} />
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function SeasonRow(props: { season: SeasonArchive }): JSX.Element {
  const { season } = props
  const isChampion = season.championName !== null
  const championStyle = isChampion
    ? { background: `rgba(212,160,23,0.10)`, borderLeft: `3px solid ${GOLD}` }
    : {}

  return (
    <tr style={championStyle}>
      {/* Year */}
      <td style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        {seasonLabel(season.year)}
      </td>

      {/* Champion */}
      <td>
        {season.championName ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
            <Icon size={14} color="var(--amber)"><Icons.Trophy /></Icon>
            <span style={{ color: GOLD, fontWeight: 600 }}>{season.championName}</span>
          </span>
        ) : (
          <span className="muted">—</span>
        )}
      </td>

      {/* Presidents' */}
      <td>
        {season.presidentsTeamName ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
            <Icon size={14} color="var(--cyan)"><Icons.Award /></Icon>
            <span style={{ color: 'var(--cyan)', fontSize: 12 }}>{season.presidentsTeamName}</span>
          </span>
        ) : (
          <span className="muted">—</span>
        )}
      </td>

      {/* Leaders */}
      <td><LeaderCell entry={season.leaders.points} /></td>
      <td><LeaderCell entry={season.leaders.goals} /></td>
      <td><LeaderCell entry={season.leaders.wins} /></td>

      {/* Your rank */}
      <td className="num">
        <span
          style={{
            fontWeight: 700,
            color: season.userTeamRank === 1
              ? GOLD
              : season.userTeamRank <= 8
              ? 'var(--green)'
              : season.userTeamRank <= 12
              ? 'var(--amber)'
              : 'var(--muted)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          #{season.userTeamRank}
        </span>
      </td>
    </tr>
  )
}

function LeaderCell(props: { entry: RecordEntry | null }): JSX.Element {
  if (!props.entry) return <span className="muted">—</span>
  const e = props.entry
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 1 }}>
      <PlayerLink playerId={e.playerId} name={e.playerName} />
      <span style={{ fontSize: 10, color: 'var(--muted)' }}>
        {e.teamAbbr} · <strong style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{e.value}</strong>
      </span>
    </span>
  )
}

/* ═══════════════════════════════════════════════════════════════
   AWARDS TAB
   ═══════════════════════════════════════════════════════════════ */

const AWARD_ICONS: Record<string, AppIcon> = {
  MVP:           Icons.Star,
  'Top Scorer':  Icons.Hot,
  'Best Goalie': Icons.Shield,
  'Top Rookie':  Icons.Sparkle,
  'Best Defender': Icons.Health,
  Champion:      Icons.Trophy,
}

function awardIcon(award: string): AppIcon {
  return AWARD_ICONS[award] ?? Icons.Award
}

function AwardsTab(props: { awards: AwardRecord[] }): JSX.Element {
  const { awards } = props

  if (awards.length === 0) {
    return (
      <Notice kind="info">No awards recorded yet. Complete a season to see award history.</Notice>
    )
  }

  // Group by award name, sorted by award name
  const byAward = new Map<string, AwardRecord[]>()
  for (const a of awards) {
    const list = byAward.get(a.award) ?? []
    list.push(a)
    byAward.set(a.award, list)
  }

  const awardNames = [...byAward.keys()].sort()

  return (
    <div className="stack">
      {awardNames.map((awardName) => {
        const entries = byAward.get(awardName)!
        // Newest first
        const sorted = [...entries].sort((a, b) => b.year - a.year)
        return <AwardBoard key={awardName} awardName={awardName} entries={sorted} />
      })}
    </div>
  )
}

function AwardBoard(props: { awardName: string; entries: AwardRecord[] }): JSX.Element {
  const { awardName, entries } = props
  const AwardIcon = awardIcon(awardName)
  const awardSort = useTableSort(entries, AWARD_COLS, { key: null })

  return (
    <Panel>
      {/* Trophy title */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--sp-3)',
          marginBottom: 'var(--sp-4)',
          paddingBottom: 'var(--sp-3)',
          borderBottom: `1px solid ${GOLD_BORDER}`,
        }}
      >
        <Icon size={20} color="var(--amber)"><AwardIcon /></Icon>
        <span
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: GOLD,
            letterSpacing: 0.5,
          }}
        >
          {awardName}
        </span>
        <span
          className="chip"
          style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--muted)' }}
        >
          {entries.length} {entries.length === 1 ? 'season' : 'seasons'}
        </span>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={AWARD_COLS} sortKey={awardSort.sortKey} dir={awardSort.dir} onSort={awardSort.sortBy} />
            </tr>
          </thead>
          <tbody>
            {awardSort.sorted.map((e) => (
              <tr key={`${e.year}-${e.playerId}`}>
                <td style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--muted)' }}>
                  {seasonLabel(e.year)}
                </td>
                <td>
                  <PlayerLink playerId={e.playerId} name={e.playerName} />
                </td>
                <td>
                  <span
                    className="chip chip-violet"
                    style={{ fontSize: 10 }}
                  >
                    {e.teamAbbr}
                  </span>
                </td>
                <td className="num" style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {e.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

/* ═══════════════════════════════════════════════════════════════
   LEGENDS TAB
   ═══════════════════════════════════════════════════════════════ */

const HALL_CATEGORY_LABEL: Record<HallMemberView['category'], string> = {
  player: 'Player', builder: 'Builder', official: 'On-ice official',
}

function hallDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

const HALL_MEMBER_COLS = sortColumns<HallMemberView>()([
  { key: 'year', label: 'Class', value: (m) => m.classYear, style: { width: 64 } },
  { key: 'name', label: 'Name', value: (m) => m.name },
  { key: 'category', label: 'Category', value: (m) => HALL_CATEGORY_LABEL[m.category] },
  { key: 'position', label: 'Pos', value: (m) => m.position ?? null },
  { key: 'line', label: 'Career' },
  { key: 'now', label: 'Today', value: (m) => m.nowWith ?? null },
])

function HallName(props: { playerId?: string | undefined; name: string }): JSX.Element {
  return props.playerId !== undefined
    ? <PlayerLink playerId={props.playerId} name={props.name} />
    : <span style={{ fontWeight: 600 }}>{props.name}</span>
}

function HallBallotTable(props: { rows: HallBallotRow[]; eligibleLabel: (r: HallBallotRow) => string }): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>{col('Name')}</th><th>{col('Pos')}</th><th>Last season</th><th>Career</th><th className="num">{col('Status')}</th></tr></thead>
        <tbody>
          {props.rows.map((r) => (
            <tr key={`${r.name}-${r.lastSeason}`}>
              <td><HallName playerId={r.playerId} name={r.name} /></td>
              <td className="small">{r.position}</td>
              <td className="small">{r.lastSeason}</td>
              <td className="small">{r.line}</td>
              <td className="num small">{props.eligibleLabel(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function HallTab(props: { hall: HallView }): JSX.Element {
  const { hall } = props
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'all' | HallMemberView['category']>('all')
  const q = query.trim().toLowerCase()
  const members = useMemo(
    () => hall.members.filter((m) => (category === 'all' || m.category === category) &&
      (q === '' || m.name.toLowerCase().includes(q) || String(m.classYear) === q)),
    [hall.members, category, q],
  )
  const { sorted, sortKey, dir, sortBy } = useTableSort(members, HALL_MEMBER_COLS, { key: 'year', dir: 'desc' })
  const pending = hall.pendingClass
  const counts = hall.members.reduce<Record<string, number>>((acc, m) => { acc[m.category] = (acc[m.category] ?? 0) + 1; return acc }, {})

  return (
    <div className="stack">
      <Panel title="The Calendar">
        <div className="small">
          {pending
            ? <>Class of {pending.year} elected on {hallDate(pending.voteISO)}. Induction on <strong>{hallDate(pending.inductionISO)}</strong>.</>
            : <>The selection committee next meets on <strong>{hallDate(hall.nextVoteISO)}</strong>. Induction follows on {hallDate(hall.nextInductionISO)}.</>}
        </div>
        <div className="muted small" style={{ marginTop: 4 }}>
          Three years out of the game before a player can be considered. Each class holds at most four players and two builders.
        </div>
      </Panel>

      {pending && (
        <Panel title={`Class of ${pending.year}`}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{col('Name')}</th><th>Category</th><th>Career</th><th className="num">Wait</th></tr></thead>
              <tbody>
                {pending.entries.map((e) => (
                  <tr key={e.name}>
                    <td><HallName playerId={e.playerId} name={e.name} /></td>
                    <td className="small">{HALL_CATEGORY_LABEL[e.category]}</td>
                    <td className="small">{e.line}</td>
                    <td className="num small">{e.yearsOnBallot === 0 ? 'First year' : `${e.yearsOnBallot} yr`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="grid grid-2" style={{ gap: 'var(--sp-3)', alignItems: 'start' }}>
        <Panel title="On the Ballot">
          {hall.ballot.length === 0
            ? <p className="muted small">Nobody on the ballot for the next vote.</p>
            : <HallBallotTable rows={hall.ballot} eligibleLabel={(r) => (r.yearsOnBallot === 0 ? 'First year' : `Since ${r.eligibleYear}`)} />}
        </Panel>
        <Panel title="Serving the Wait">
          {hall.waiting.length === 0
            ? <p className="muted small">No recent retiree has a Hall case yet.</p>
            : <HallBallotTable rows={hall.waiting} eligibleLabel={(r) => `Eligible ${r.eligibleYear}`} />}
        </Panel>
      </div>

      <Panel title={`Members (${hall.members.length})`}>
        <div className="row-between" style={{ gap: 'var(--sp-2)', marginBottom: 'var(--sp-2)' }}>
          <div className="muted small">
            {counts['player'] ?? 0} players · {counts['builder'] ?? 0} builders · {counts['official'] ?? 0} on-ice officials
          </div>
          <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
            <select className="input" style={{ fontSize: 12 }} value={category} aria-label="Category"
              onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="all">All categories</option>
              <option value="player">Players</option>
              <option value="builder">Builders</option>
              <option value="official">On-ice officials</option>
            </select>
            <input className="input" style={{ width: 200, fontSize: 12 }} placeholder="Name or class year…"
              value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        {hall.members.length === 0
          ? <p className="muted small">Nobody in the Hall yet.</p>
          : (
            <div className="table-wrap" style={{ maxHeight: 460, overflowY: 'auto' }}>
              <table className="table">
                <thead><tr><SortHeaders columns={HALL_MEMBER_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} /></tr></thead>
                <tbody>
                  {sorted.map((m) => (
                    <tr key={m.id}>
                      <td className="num">{m.classYear}</td>
                      <td><HallName playerId={m.playerId} name={m.name} /></td>
                      <td className="small">{HALL_CATEGORY_LABEL[m.category]}</td>
                      <td className="small">{m.position ?? ''}</td>
                      <td className="small">{m.line ?? ''}</td>
                      <td className="small muted">{m.nowWith ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Panel>
    </div>
  )
}

function LegendsTab(props: { legends: LegendRecord[] }): JSX.Element {
  const { legends } = props

  if (legends.length === 0) {
    return (
      <Notice kind="info">
        No legends yet — players must retire to be enshrined here.
      </Notice>
    )
  }

  // Hall of Famers first, then by career points desc
  const sorted = [...legends].sort((a, b) => {
    if (a.hallOfFame !== b.hallOfFame) return a.hallOfFame ? -1 : 1
    return b.careerPoints - a.careerPoints
  })

  const hofCount = sorted.filter((l) => l.hallOfFame).length

  return (
    <div className="stack">
      {hofCount > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--sp-2)',
            fontSize: 11,
            color: GOLD,
            opacity: 0.8,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: 0.8,
          }}
        >
          <Icon size={14}><Icons.Board /></Icon>
          <span>{hofCount} Hall of Fame inductee{hofCount !== 1 ? 's' : ''}</span>
        </div>
      )}

      <div className="grid grid-2" style={{ gap: 'var(--sp-3)' }}>
        {sorted.map((legend) => (
          <LegendCard key={legend.playerId} legend={legend} />
        ))}
      </div>
    </div>
  )
}

function LegendCard(props: { legend: LegendRecord }): JSX.Element {
  const { legend } = props

  return (
    <div
      className="panel"
      style={{
        padding: 'var(--sp-4)',
        border: legend.hallOfFame ? `1px solid ${GOLD_BORDER}` : '1px solid var(--line)',
        background: legend.hallOfFame
          ? `linear-gradient(135deg, ${GOLD_DIM} 0%, var(--bg1) 50%)`
          : 'var(--bg1)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* HoF shimmer accent */}
      {legend.hallOfFame && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: 60,
            height: 60,
            background: `radial-gradient(circle at top right, rgba(212,160,23,0.18) 0%, transparent 70%)`,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Header row: name + HoF badge */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 'var(--sp-3)',
          marginBottom: 'var(--sp-3)',
        }}
      >
        <div>
          {/* A name off the record book has no profile to open: PlayerLink
              renders it as plain text. */}
          <PlayerLink playerId={legend.playerId} name={legend.name} className="legend-name" />
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
            Retired {titleYear(legend.retiredYear)}
          </div>
        </div>
        {legend.hallOfFame && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              borderRadius: 999,
              background: GOLD_DIM,
              border: `1px solid ${GOLD_BORDER}`,
              fontSize: 10,
              fontWeight: 700,
              color: GOLD,
              letterSpacing: 0.5,
              flexShrink: 0,
            }}
          >
            <Icon size={14}><Icons.Board /></Icon> HoF
          </span>
        )}
      </div>

      {/* Career line stats */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 'var(--sp-2)',
        }}
      >
        <LegendStat label="Goals" value={legend.careerGoals} gold={legend.hallOfFame} />
        <LegendStat label="Points" value={legend.careerPoints} gold={legend.hallOfFame} />
        <LegendStat label="Games" value={legend.careerGames} gold={false} />
      </div>
    </div>
  )
}

function LegendStat(props: { label: string; value: number; gold: boolean }): JSX.Element {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: 'var(--sp-2)',
        background: 'rgba(0,0,0,0.2)',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <div
        style={{
          fontSize: 18,
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          color: props.gold ? GOLD : 'var(--text)',
          lineHeight: 1.1,
        }}
      >
        {props.value}
      </div>
      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        {props.label}
      </div>
    </div>
  )
}

/** Banner rafters: every club's championship pedigree, most titles first. */
/* ═══════════════════════════════════════════════════════════════
   DRAFT GRADES TAB
   ═══════════════════════════════════════════════════════════════ */

const PIECE_LABEL: Record<string, string> = { card: 'League report card', own: 'Your class', regrade: 'Regrade', review: 'Front-office review' }

function gradeColor(letter: string): string {
  if (letter === 'INC') return 'var(--muted)'
  if (letter.startsWith('A')) return 'var(--success)'
  if (letter.startsWith('B')) return 'var(--text)'
  if (letter.startsWith('C')) return 'var(--amber)'
  return 'var(--danger)'
}

function DraftGradesTab(props: { classes: DraftClassHistoryView[] }): JSX.Element {
  const { classes } = props
  const [year, setYear] = useState<number | null>(null)
  const [openPiece, setOpenPiece] = useState<number | null>(null)
  const cls = classes.find((c) => c.year === year) ?? classes[0]
  if (!cls) return <Notice kind="info">No draft has been graded yet. The first report card runs the morning after your first draft.</Notice>
  const horizons = cls.clubs[0]?.regrades.map((r) => r.years) ?? []
  const piece = openPiece !== null ? cls.pieces[openPiece] : undefined

  return (
    <div className="stack">
      {classes.length > 1 && (
        <div className="tabs">
          {classes.map((c) => (
            <button
              key={c.year}
              className={`tab${c.year === cls.year ? ' active' : ''}`}
              onClick={() => { setYear(c.year); setOpenPiece(null) }}
            >
              {c.year}
            </button>
          ))}
        </div>
      )}
      <Panel title={`${cls.year} draft report card`}>
        <div className="muted small" style={{ marginBottom: 8 }}>
          Graded by {cls.writer} the morning after{cls.ownList ? ', off his own list: this league publishes no consensus board' : ', against the consensus board'}.
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{col('Club')}</th>
                <th className="num">Grade</th>
                {horizons.map((y) => <th key={y} className="num">{y} yrs</th>)}
                <th className="num">Picks</th>
                <th>First pick</th>
                <th>Steal</th>
                <th>Reach</th>
              </tr>
            </thead>
            <tbody>
              {cls.clubs.map((c) => (
                <tr key={c.teamId} style={c.isUser ? { background: 'rgba(var(--accent-rgb),0.12)' } : undefined}>
                  <td><TeamLink teamId={c.teamId} name={c.name} /></td>
                  <td className="num" style={{ fontWeight: 700, color: gradeColor(c.letter) }}>{c.letter}</td>
                  {c.regrades.map((r) => (
                    <td key={r.years} className="num" style={{ fontWeight: 700, color: gradeColor(r.letter) }}>{r.letter}</td>
                  ))}
                  <td className="num">{c.picks}</td>
                  <td>{c.firstPick ? <>#{c.firstPick.overall} <PlayerLink playerId={c.firstPick.playerId} name={c.firstPick.name} /></> : <span className="muted">None</span>}</td>
                  <td>{c.steal ? <PlayerLink playerId={c.steal.playerId} name={c.steal.name} /> : <span className="muted">None</span>}</td>
                  <td>{c.reach ? <PlayerLink playerId={c.reach.playerId} name={c.reach.name} /> : <span className="muted">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="The pieces">
        <div className="stack" style={{ gap: 6 }}>
          {cls.pieces.map((p, i) => (
            <button
              key={`${p.kind}-${p.years}`}
              className={`btn${openPiece === i ? ' btn-primary' : ''}`}
              style={{ textAlign: 'left', justifyContent: 'flex-start' }}
              onClick={() => setOpenPiece(openPiece === i ? null : i)}
            >
              {p.years > 0 ? `${p.years} years on · ` : ''}{PIECE_LABEL[p.kind] ?? p.kind}: {p.headline}
            </button>
          ))}
        </div>
        {piece && (
          <div style={{ marginTop: 12, maxWidth: 760 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{piece.headline}</div>
            <div className="muted small" style={{ marginBottom: 10 }}>{piece.byline}</div>
            {piece.body.split('\n').filter((l) => l.trim().length > 0).map((line, i) => (
              <p key={i} style={{ margin: '0 0 8px', lineHeight: 1.5 }}>{line}</p>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

function FranchisesTab(props: { franchises: FranchiseHistoryView[] }): JSX.Element {
  const { franchises } = props
  if (franchises.length === 0) {
    return <Notice kind="info">No franchise history yet.</Notice>
  }
  const withTitles = franchises.filter((f) => f.championships > 0)
  const withoutTitles = franchises.filter((f) => f.championships === 0)
  const mostTitles = withTitles[0]?.championships ?? 0

  return (
    <div className="stack">
      <Panel title="Banner rafters">
        <div className="stack" style={{ gap: 6 }}>
          {withTitles.map((f) => (
            <div
              key={f.teamId}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 10px',
                borderRadius: 6,
                background: f.isUser ? 'rgba(var(--accent-rgb),0.12)' : 'var(--bg0)',
                border: f.isUser ? '1px solid rgba(var(--accent-rgb),0.5)' : '1px solid var(--line)',
              }}
            >
              <span style={{ width: 44, fontWeight: 700, fontSize: 13 }}>{f.abbreviation}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                {f.name}
                {f.isUser && <span className="chip" style={{ marginLeft: 8, fontSize: 10 }}>Your club</span>}
              </span>
              {/* one trophy per title, up to the leader */}
              <span title={`${f.championships} championship${f.championships !== 1 ? 's' : ''}`} style={{ display: 'inline-flex', gap: 1, alignItems: 'center' }}>
                {Array.from({ length: Math.min(f.championships, Math.max(1, mostTitles)) }).map((_, i) => (
                  <Icon key={i} size={14} color={GOLD}><Icons.Trophy /></Icon>
                ))}
              </span>
              <span style={{ width: 28, textAlign: 'right', fontWeight: 700, color: GOLD }}>{f.championships}</span>
              <span style={{ color: 'var(--muted)', fontSize: 11, width: 140, textAlign: 'right' }}>
                {f.championYears.slice(0, 4).map(titleYear).join(', ')}{f.championYears.length > 4 ? '…' : ''}
              </span>
            </div>
          ))}
        </div>
      </Panel>
      {withoutTitles.length > 0 && (
        <Panel title="Still chasing a first title">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {withoutTitles.map((f) => (
              <span
                key={f.teamId}
                className="chip"
                style={{
                  fontSize: 11,
                  ...(f.isUser ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : {}),
                }}
              >
                {f.name}
              </span>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   Chronicle: one story per season of your club
   ═══════════════════════════════════════════════════════════════ */

function ChronicleTab(props: { stories: SeasonStoryView[] }): JSX.Element {
  const { stories } = props
  const t = useT()
  const [year, setYear] = useState<number | null>(null)
  const story = stories.find((s) => s.year === year) ?? stories[0]
  if (!story) return <Notice kind="info">{t('history.chronicle.empty')}</Notice>
  return (
    <div className="stack">
      {stories.length > 1 && (
        <div className="tabs" data-testid="chronicle-seasons">
          {stories.map((s) => (
            <button key={s.year} className={`tab${s.year === story.year ? ' active' : ''}`} onClick={() => setYear(s.year)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <Panel title={story.live ? t('history.chronicle.liveTitle', { season: story.label }) : story.label}>
        <div data-testid="chronicle-story">
          <div style={{ fontWeight: 600, color: GOLD, marginBottom: 4 }}>{story.headline}</div>
          <div className="small" style={{ marginBottom: 10 }}>{story.summary}</div>
          {story.beats.length === 0
            ? <div className="muted small">{t('history.chronicle.noBeats')}</div>
            : (
              <table className="table">
                <tbody>
                  {story.beats.map((b, i) => (
                    <tr key={i} data-testid="chronicle-beat">
                      <td className="muted small" style={{ width: 80, whiteSpace: 'nowrap' }}>{b.when}</td>
                      <td className="small">
                        {b.playerId ? <PlayerLink playerId={b.playerId} name={b.text} /> : b.text}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </div>
      </Panel>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   Trade trees: what each asset became
   ═══════════════════════════════════════════════════════════════ */

function TreeNodeRow(props: { node: TradeTreeNodeView; depth: number }): JSX.Element {
  const { node, depth } = props
  return (
    <div style={{ marginLeft: depth * 16, borderLeft: depth > 0 ? `1px solid ${GOLD_BORDER}` : undefined, paddingLeft: depth > 0 ? 8 : 0, marginTop: 4 }}>
      <div className="small">
        <strong>{node.playerId ? <PlayerLink playerId={node.playerId} name={node.label} /> : node.label}</strong>
        <span className="muted"> {node.line}</span>
      </div>
      {node.via && <div className="muted small" style={{ marginLeft: 16, marginTop: 2 }}>{node.via}</div>}
      {(node.children ?? []).map((c, i) => <TreeNodeRow key={i} node={c} depth={depth + 1} />)}
    </div>
  )
}

function TradeTreesTab(props: { trees: TradeTreeView[] }): JSX.Element {
  const t = useT()
  const [open, setOpen] = useState<string | null>(null)
  const mine = props.trees.filter((x) => x.userInvolved)
  const league = props.trees.filter((x) => !x.userInvolved)
  if (props.trees.length === 0) return <Notice kind="info">{t('history.trades.empty')}</Notice>
  const list = (trees: TradeTreeView[]): JSX.Element => (
    <div className="stack" style={{ gap: 6 }}>
      {trees.map((tr) => {
        const isOpen = open === tr.eventId
        return (
          <div key={tr.eventId} data-testid="trade-tree" style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '6px 10px' }}>
            <button className="linkish" style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }} onClick={() => setOpen(isOpen ? null : tr.eventId)}>
              <div className="small"><strong>{tr.headline}</strong> <span className="muted">({tr.when})</span></div>
              <div className="muted small">{tr.verdict}</div>
            </button>
            {isOpen && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 8 }}>
                {tr.sides.map((sd) => (
                  <div key={sd.teamId}>
                    <div className="small" style={{ fontWeight: 600 }}><TeamLink teamId={sd.teamId} name={sd.name} /></div>
                    <div className="muted small" style={{ marginBottom: 4 }}>{sd.summary}</div>
                    {sd.nodes.length === 0
                      ? <div className="muted small">{t('history.trades.nothing')}</div>
                      : sd.nodes.map((n, i) => <TreeNodeRow key={i} node={n} depth={0} />)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
  return (
    <div className="stack">
      <Panel title={t('history.trades.mine')}>
        {mine.length > 0 ? list(mine) : <div className="muted small">{t('history.trades.noneMine')}</div>}
      </Panel>
      {league.length > 0 && <Panel title={t('history.trades.league')}>{list(league)}</Panel>}
    </div>
  )
}
