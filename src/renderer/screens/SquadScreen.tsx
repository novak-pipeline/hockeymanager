import { Fragment, useState, useMemo } from 'react'
import type { AhlSquadView, DashboardView, LowerFarmView, SquadView } from '../../worker/protocol'
import type { SquadRowView, ArchetypeInfo } from '../../engine/career/views'
import type { SquadStatus } from '../../domain/player'
import { PlayerLink, useNav } from '../components/NavContext'
import { OverallStars, PotentialStars, StarsLegend } from '../components/Stars'
import { fmtMoney, fmtToi, moraleWord, moraleColor, playerRoleLabel } from '../components/format'
import { lastSeasonLabel } from '../../engine/league/contractStructure'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { Dropdown, type DropdownOption } from '../components/Dropdown'
import { useClient, useScreenData } from '../hooks/useSim'
import { PlayerFace } from '../components/PlayerFace'
import { InTheSystemPanel } from '../components/InTheSystemPanel'
import { LowerFarmPanel, useLowerMove } from '../components/LowerFarmPanel'
import { ClubStatusBadge } from '../components/ClubStatusBadge'
import { askChoice } from '../components/ChoiceDialog'
import { useUiStore, toast } from '../components/store'
import { t } from '../i18n'
import { injuryOutText, injuryTimeText } from '../lib/injuryText'
import { col } from '../i18n/columns'

type ScreenTab = 'nhl' | 'ahl' | 'system'
type PosFilter = 'ALL' | 'F' | 'D' | 'G'
type SortKey =
  | 'name' | 'age' | 'pos' | 'overall' | 'potential' | 'line'
  | 'condition' | 'morale' | 'form'
  | 'salary' | 'years'
  | 'gp' | 'g' | 'a' | 'pts' | 'plusMinus' | 'pim' | 'toi'

type ColView = 'general' | 'contract' | 'stats'

const COL_VIEWS: DropdownOption<ColView>[] = [
  { value: 'general', label: 'General' },
  { value: 'contract', label: 'Contract' },
  { value: 'stats', label: 'Statistics' },
]

const POS_TABS: { label: string; value: PosFilter }[] = [
  { label: 'All', value: 'ALL' },
  { label: 'Forwards', value: 'F' },
  { label: 'Defence', value: 'D' },
  { label: 'Goalies', value: 'G' },
]

/** #188: compact squad-status chip styling (GM's declared role). */
const SQUAD_STATUS_UI: Record<SquadStatus, { short: string; hint: string; bg: string; fg: string }> = {
  keyPlayer:   { short: 'KEY',  hint: 'Key Player — franchise cornerstone', bg: 'var(--violet-dim)', fg: 'var(--violet-h)' },
  coreStarter: { short: 'CORE', hint: 'Core Starter — nightly regular',      bg: 'var(--violet-dim)', fg: 'var(--violet-h)' },
  rotation:    { short: 'DEPTH',hint: 'Rotation — depth role',               bg: 'var(--bg3)',        fg: 'var(--text-dim)' },
  topProspect: { short: 'HOT',  hint: 'Hot Prospect — protected future',      bg: 'var(--bg3)',        fg: 'var(--violet-h)' },
  prospect:    { short: 'PROSP',hint: 'Young Prospect — still developing',    bg: 'var(--bg3)',        fg: 'var(--text-dim)' },
  surplus:     { short: 'SURPL',hint: 'Surplus — expendable',                bg: 'var(--bg3)',        fg: 'var(--text-dim)' },
}

function posGroup(pos: string): PosFilter {
  if (pos === 'G') return 'G'
  if (pos === 'LD' || pos === 'RD' || pos === 'D') return 'D'
  return 'F'
}

function sortRows(rows: SquadRowView[], key: SortKey, asc: boolean): SquadRowView[] {
  const m = [...rows]
  m.sort((a, b) => {
    let av = 0
    let bv = 0
    switch (key) {
      case 'name':       return asc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
      case 'age':        av = a.age; bv = b.age; break
      case 'pos':        return asc ? a.position.localeCompare(b.position) : b.position.localeCompare(a.position)
      case 'overall':    av = a.overall; bv = b.overall; break
      case 'potential':  av = a.potentialStars ?? -1; bv = b.potentialStars ?? -1; break
      case 'line':       return asc ? a.lineLabel.localeCompare(b.lineLabel) : b.lineLabel.localeCompare(a.lineLabel)
      case 'condition':  av = a.condition; bv = b.condition; break
      case 'morale':     av = a.morale; bv = b.morale; break
      case 'form':       av = a.form; bv = b.form; break
      case 'salary':     av = a.contract.salary; bv = b.contract.salary; break
      case 'years':      av = a.contract.yearsRemaining; bv = b.contract.yearsRemaining; break
      case 'gp':         av = a.skater?.gamesPlayed ?? a.goalie?.gamesPlayed ?? 0; bv = b.skater?.gamesPlayed ?? b.goalie?.gamesPlayed ?? 0; break
      case 'g':          av = a.skater?.goals ?? 0; bv = b.skater?.goals ?? 0; break
      case 'a':          av = a.skater?.assists ?? 0; bv = b.skater?.assists ?? 0; break
      case 'pts':        av = a.skater?.points ?? 0; bv = b.skater?.points ?? 0; break
      case 'plusMinus':  av = a.skater?.plusMinus ?? 0; bv = b.skater?.plusMinus ?? 0; break
      case 'pim':        av = a.skater?.penaltyMinutes ?? 0; bv = b.skater?.penaltyMinutes ?? 0; break
      case 'toi':        av = a.skater?.toiPerGame ?? 0; bv = b.skater?.toiPerGame ?? 0; break
      default: break
    }
    return asc ? av - bv : bv - av
  })
  return m
}

function ArchetypeLabel({ archetype }: { archetype: ArchetypeInfo | undefined }): JSX.Element {
  if (!archetype) {
    return (
      <span className="muted small" style={{ fontStyle: 'italic', fontSize: 10 }}>
        Unknown
      </span>
    )
  }
  return (
    <span
      className="squad-arch"
      title={archetype.descriptors.length > 0 ? archetype.descriptors.join(' · ') : archetype.label}
    >
      {archetype.label}
    </span>
  )
}

function CondBar({ value }: { value: number }): JSX.Element {
  const pct = Math.max(0, Math.min(100, value))
  const cls = pct < 50 ? 'meter-fill over' : pct < 75 ? 'meter-fill warn' : 'meter-fill'
  return (
    <div className="squad-cond">
      <div className="meter">
        <div className={cls} style={{ width: `${pct}%` }} />
      </div>
      <span className="squad-cond-n">{pct}</span>
    </div>
  )
}

function FormArrow({ value }: { value: number }): JSX.Element {
  if (value > 1) return <span title="Form trending up — playing above their level lately"><Icon size={14} color="var(--success)"><Icons.Up /></Icon></span>
  if (value < -1) return <span title="Form trending down — in a slump"><Icon size={14} color="var(--danger)"><Icons.Down /></Icon></span>
  return <span style={{ color: 'var(--muted)' }} title="Steady form">—</span>
}

function InjuryBadge({ row }: { row: SquadRowView }): JSX.Element | null {
  if (!row.injury) return null
  return (
    <span
      className="chip chip-danger"
      style={{ fontSize: 10 }}
      title={t('injury.tip', { injury: row.injury.description, time: injuryOutText(row.injury) })}
    >
      {injuryTimeText(row.injury)}
    </span>
  )
}

function SortTh({
  label, sortKey, current, asc, onSort, align = 'left', title,
}: {
  label: string
  sortKey: SortKey
  current: SortKey
  asc: boolean
  onSort: (k: SortKey) => void
  align?: 'left' | 'right'
  title?: string
}): JSX.Element {
  const active = current === sortKey
  return (
    <th
      className={`sortable${align === 'right' ? ' num' : ''}`}
      style={{ whiteSpace: 'nowrap' }}
      onClick={() => onSort(sortKey)}
      title={title}
    >
      {col(label)}
      {active && <span style={{ marginLeft: 3, color: 'var(--accent)' }}>{asc ? '↑' : '↓'}</span>}
    </th>
  )
}

/** Lightweight sortable header for the AHL table (its own local sort keys). */
function AhlSortTh<K extends string>(
  { label, k, cur, asc, onSort, align = 'left' }:
  { label: string; k: K; cur: K | null; asc: boolean; onSort: (k: K) => void; align?: 'left' | 'right' },
): JSX.Element {
  const active = cur === k
  return (
    <th className={`sortable${align === 'right' ? ' num' : ''}`} style={{ whiteSpace: 'nowrap' }} onClick={() => onSort(k)}>
      {col(label)}
      {active && <span style={{ marginLeft: 3, color: 'var(--accent)' }}>{asc ? '↑' : '↓'}</span>}
    </th>
  )
}

function SkaterCols({ row }: { row: SquadRowView }): JSX.Element {
  const s = row.skater
  if (!s) return <td colSpan={7} className="muted">—</td>
  return (
    <>
      <td className="num">{s.gamesPlayed}</td>
      <td className="num">{s.goals}</td>
      <td className="num">{s.assists}</td>
      <td className="num"><strong>{s.points}</strong></td>
      <td className="num" style={{ color: s.plusMinus > 0 ? 'var(--success)' : s.plusMinus < 0 ? 'var(--danger)' : undefined }}>
        {s.plusMinus > 0 ? `+${s.plusMinus}` : s.plusMinus}
      </td>
      <td className="num">{s.penaltyMinutes}</td>
      <td className="num">{fmtToi(s.toiPerGame)}</td>
    </>
  )
}

function GoalieCols({ row }: { row: SquadRowView }): JSX.Element {
  const g = row.goalie
  if (!g) return <td colSpan={7} className="muted">—</td>
  return (
    <>
      <td className="num">{g.gamesPlayed}</td>
      <td className="num">{g.wins}</td>
      <td className="num">.{Math.round(g.savePct * 1000)}</td>
      <td className="num">{g.goalsAgainstAverage.toFixed(2)}</td>
      <td className="num">{g.shutouts}</td>
      <td className="num"></td>
      <td className="num"></td>
    </>
  )
}

export function SquadScreen(props: { teamId?: string } = {}): JSX.Element {
  const client = useClient()
  const bump = useUiStore((s) => s.bump)
  const { teamId } = props
  // When a specific (non-user) teamId is provided, hide write controls
  const isReadOnly = teamId !== undefined

  const nav = useNav()
  // Deep link: the Roster screen opens on In the system for { tab: 'system' }.
  const [screenTab, setScreenTab] = useState<ScreenTab>(nav.params.tab === 'system' && teamId === undefined ? 'system' : 'nhl')

  const { data, loading, error } = useScreenData<SquadView>(
    () => (teamId ? client.getTeamSquad(teamId) : client.getSquad()),
    (r) => (r.type === 'squad' ? r.squad : null)
  )
  // AHL tab only shown for the user's own team
  const { data: ahlData, loading: ahlLoading, error: ahlError, refetch: refetchAhl } = useScreenData<AhlSquadView>(
    () => client.getAhlSquad(),
    (r) => (r.type === 'ahlSquad' ? r.squad : null)
  )

  const [posFilter, setPosFilter] = useState<PosFilter>('ALL')
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('line')
  const [sortAsc, setSortAsc] = useState(true)
  const [colView, setColView] = useState<ColView>('general')

  const filtered = useMemo(() => {
    if (!data) return []
    let rows = data.rows
    if (posFilter !== 'ALL') rows = rows.filter((r) => posGroup(r.position) === posFilter)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      rows = rows.filter((r) => r.name.toLowerCase().includes(q))
    }
    return sortRows(rows, sortKey, sortAsc)
  }, [data, posFilter, search, sortKey, sortAsc])

  const isGoalieView = posFilter === 'G'
  const hasGoalies = filtered.some((r) => posGroup(r.position) === 'G')

  function onSort(k: SortKey): void {
    if (sortKey === k) setSortAsc((a) => !a)
    else { setSortKey(k); setSortAsc(false) }
  }

  const sharedSortProps = { current: sortKey, asc: sortAsc, onSort }

  async function handleSendDown(playerId: string, junior?: { name: string; club: string }): Promise<void> {
    // A junior-age signee can't go to the farm: say where he is going first.
    if (junior && !(await askChoice({
      title: `Return ${junior.name} to ${junior.club}?`,
      body: `Under twenty, a player signed out of major junior can't be assigned to the minors. He goes back to ${junior.club} and plays there for the rest of the season. His entry-level deal stays in place.`,
      confirmLabel: `Return him to ${junior.club}`, cancelLabel: 'Keep him up', danger: true,
    }))) return
    const res = await client.sendDown(playerId)
    if (res.type === 'error') {
      toast(res.message, 'error')
    } else {
      const man = data?.rows.find((r) => r.playerId === playerId)
      toast(res.type === 'ok' && res.note ? res.note : `${junior?.name ?? man?.name ?? 'He'} is on his way down.`)
      bump()
      refetchAhl()
    }
  }

  async function handleCallUp(playerId: string): Promise<void> {
    const res = await client.callUp(playerId)
    if (res.type === 'error') {
      toast(res.message, 'error')
    } else {
      const man = ahlData?.rows.find((r) => r.playerId === playerId)
      toast(man ? `${man.name} is up with the big club.` : 'He is up with the big club.', 'success')
      bump()
      refetchAhl()
    }
  }

  const [settingRoster, setSettingRoster] = useState(false)
  const [coachMoves, setCoachMoves] = useState<{ promoted: string[]; demoted: string[] } | null>(null)
  async function handleSetCoachRoster(): Promise<void> {
    if (settingRoster) return
    setSettingRoster(true)
    try {
      const res = await client.setCoachRoster()
      if (res.type === 'error') { toast(res.message, 'error'); return }
      if (res.type === 'coachRosterSet') {
        setCoachMoves({ promoted: res.promoted, demoted: res.demoted })
        toast(
          res.promoted.length + res.demoted.length === 0
            ? 'Coach is happy with the roster as set — no moves.'
            : `Coach set the roster: ${res.promoted.length} up, ${res.demoted.length} down.`,
          'success'
        )
      }
      bump()
      refetchAhl()
    } finally {
      setSettingRoster(false)
    }
  }
  /* ── Bar B2.2: the lineup gate's one-click way out. When the club cannot
     dress a legal team the sim is HELD, Continue names the hole and routes
     here — so the fix has to be on this screen, not in a thrown error. ── */
  const { data: dash, refetch: refetchDash } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null)
  )
  const [signingCover, setSigningCover] = useState(false)
  async function handleEmergencyCover(): Promise<void> {
    if (signingCover) return
    setSigningCover(true)
    try {
      const res = await client.signEmergencyCover()
      if (res.type === 'error') { toast(res.message, 'error'); return }
      if (res.type === 'emergencyCoverSigned') toast(`Emergency cover signed — ${res.signed.join(', ')}.`, 'success')
      bump()
      refetchAhl()
      refetchDash()
    } finally {
      setSigningCover(false)
    }
  }

  async function handleUndoCoachRoster(): Promise<void> {
    const res = await client.undoCoachRoster()
    if (res.type === 'error') { toast(res.message, 'error'); return }
    setCoachMoves(null)
    toast('Reverted the coach’s roster moves.', 'success')
    bump()
    refetchAhl()
  }

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.roster')}>
        <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
          {screenTab === 'nhl' && data && (
            <span className="muted small" style={{ whiteSpace: 'nowrap' }} title={data.salaryCap > 0 ? 'Roster size · cap used vs ceiling' : 'Roster size'}>
              {data.rosterCount} players
              {/* A junior or European club has no cap to measure against. */}
              {data.salaryCap > 0 && (
                <>
                  {' · '}
                  <span style={{ color: data.capUsed > data.salaryCap ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                    {fmtMoney(data.capUsed)}
                  </span>
                  {' / '}{fmtMoney(data.salaryCap)}
                </>
              )}
            </span>
          )}
          {screenTab === 'nhl' && (
            <input
              className="input"
              placeholder="Search player…"
              style={{ width: 200 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {!isReadOnly && (
            <button
              className="btn btn-sm"
              disabled={settingRoster}
              onClick={() => void handleSetCoachRoster()}
              title="Let the coach auto-set the big-club roster by ability — calls up the best options from the farm and sends down those they've bettered"
            >
              {settingRoster ? 'Setting…' : 'Ask coach to set roster'}
            </button>
          )}
        </div>
      </ScreenHeader>

      {!isReadOnly && (dash?.lineupShortfall ?? dash?.lineupWarning) && (
        <Notice kind="warn">
          <div style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 260 }}>{dash?.lineupShortfall ?? dash?.lineupWarning}</span>
            <button
              className="btn btn-sm btn-primary"
              disabled={signingCover}
              onClick={() => void handleEmergencyCover()}
              title="The AGM signs the best free body available at each missing position, one year at the league minimum"
            >
              {signingCover ? 'Signing…' : 'Let the AGM sign emergency cover'}
            </button>
          </div>
        </Notice>
      )}

      {/* What the coach just did — explicit report of the auto-set moves. */}
      {!isReadOnly && coachMoves && (
        <Panel title="Coach set the roster">
          {coachMoves.promoted.length + coachMoves.demoted.length === 0 ? (
            <div className="muted small">No changes — the coach was happy with the roster as it stood.</div>
          ) : (
            <div className="grid grid-2" style={{ gap: 'var(--sp-4)' }}>
              <div>
                <div className="field-label" style={{ color: 'var(--success)' }}>Called up ({coachMoves.promoted.length})</div>
                {coachMoves.promoted.length === 0
                  ? <div className="muted small" style={{ marginTop: 4 }}>None.</div>
                  : <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{coachMoves.promoted.map((n) => <li key={n} style={{ fontSize: 13 }}>{n}</li>)}</ul>}
              </div>
              <div>
                <div className="field-label" style={{ color: 'var(--accent2, #e0b341)' }}>Sent down ({coachMoves.demoted.length})</div>
                {coachMoves.demoted.length === 0
                  ? <div className="muted small" style={{ marginTop: 4 }}>None.</div>
                  : <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{coachMoves.demoted.map((n) => <li key={n} style={{ fontSize: 13 }}>{n}</li>)}</ul>}
              </div>
            </div>
          )}
          <div className="row" style={{ marginTop: 'var(--sp-2)', gap: 'var(--sp-2)' }}>
            {coachMoves.promoted.length + coachMoves.demoted.length > 0 && (
              <button
                className="btn btn-sm"
                onClick={() => void handleUndoCoachRoster()}
                title="Put the roster back exactly as it was before the coach's moves"
              >
                ↶ Undo
              </button>
            )}
            <button className="btn btn-ghost btn-sm" onClick={() => setCoachMoves(null)}>Dismiss</button>
          </div>
        </Panel>
      )}

      {/* Top-level NHL / AHL tab switcher — only shown for own team */}
      {!isReadOnly && (
        <div className="tabs" style={{ borderBottom: '1px solid var(--line)' }}>
          <button
            className={`tab${screenTab === 'nhl' ? ' active' : ''}`}
            onClick={() => setScreenTab('nhl')}
          >
            Big Club
          </button>
          <button
            className={`tab${screenTab === 'ahl' ? ' active' : ''}`}
            onClick={() => setScreenTab('ahl')}
          >
            Farm
            {ahlData && ahlData.hasAffiliate && (
              <span className="muted small" style={{ marginLeft: 4 }}>({ahlData.rosterCount})</span>
            )}
          </button>
          <button
            className={`tab${screenTab === 'system' ? ' active' : ''}`}
            onClick={() => setScreenTab('system')}
            title="Every prospect you hold who plays elsewhere: junior, college, Europe"
          >
            In the system
          </button>
        </div>
      )}

      {screenTab === 'nhl' && (
        <>
          {error && <Notice kind="warn">{error}</Notice>}
          {loading && !data && <Notice kind="info">Loading…</Notice>}

          {data && (
            <>
              <div className="tabs">
                {POS_TABS.map((t) => (
                  <button
                    key={t.value}
                    className={`tab${posFilter === t.value ? ' active' : ''}`}
                    onClick={() => setPosFilter(t.value)}
                  >
                    {t.label}
                    {t.value !== 'ALL' && (
                      <span className="muted small" style={{ marginLeft: 4 }}>
                        ({data.rows.filter((r) => posGroup(r.position) === t.value).length})
                      </span>
                    )}
                  </button>
                ))}
                <span className="muted small" style={{ marginLeft: 'auto', alignSelf: 'center', display: 'flex', alignItems: 'center', gap: 4 }}>
                  View:
                  <Dropdown
                    value={colView}
                    options={COL_VIEWS}
                    onChange={setColView}
                    ariaLabel="Column view"
                    title="Which set of columns the table shows"
                    align="end"
                  />
                </span>
                <span className="muted small" style={{ alignSelf: 'center', paddingRight: 8 }}>
                  {filtered.length} player{filtered.length !== 1 ? 's' : ''}
                </span>
              </div>

              <Panel>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <SortTh label="Name" sortKey="name" {...sharedSortProps} />
                        <SortTh label="Age" sortKey="age" {...sharedSortProps} align="right" />
                        <SortTh label="Pos" sortKey="pos" {...sharedSortProps} title="Position" />
                        <SortTh label="Role" sortKey="line" {...sharedSortProps} title="Depth role / assigned line" />
                        {colView === 'general' && (
                          <>
                            <SortTh label="OVR" sortKey="overall" {...sharedSortProps} align="right" title="Current ability, as your staff grade him (5 stars = elite)" />
                            <SortTh label="POT" sortKey="potential" {...sharedSortProps} align="right" title="Potential: how good your staff think he can become (5 stars = elite)" />
                            <SortTh label="Cond" sortKey="condition" {...sharedSortProps} title="Condition — how fresh he is right now" />
                            <SortTh label="Mor" sortKey="morale" {...sharedSortProps} title="Morale — how happy he is at the club" />
                            <th title="Recent form trend">{col('Form')}</th>
                            <th title="Injury status">{col('Inj')}</th>
                          </>
                        )}
                        {colView === 'contract' && (
                          <>
                            <SortTh label="Salary" sortKey="salary" {...sharedSortProps} align="right" title="Annual cap hit" />
                            {/* `years` was already a SortKey with a working case in
                              * sortRows() — it just had no header wired to it, so the
                              * sort shipped unreachable and the column read as an inert
                              * click target next to five sortable neighbours. */}
                            <SortTh label="Years" sortKey="years" {...sharedSortProps} align="right" title="Years remaining on the contract" />
                            <th className="num" title="The last season the contract pays">Through</th>
                            <th title="No-trade / no-movement clauses">{col('Clauses')}</th>
                          </>
                        )}
                        {colView === 'stats' && (
                          <>
                            <SortTh label="GP" sortKey="gp" {...sharedSortProps} align="right" title="Games played" />
                            {isGoalieView || hasGoalies ? (
                              <>
                                <th className="num" title="Wins (goalie) or Goals (skater)">{col('W/G')}</th>
                                <th className="num" title="Save % (goalie) or Assists (skater)">{col('SV%/A')}</th>
                                <th className="num" title="Goals-against average (goalie) or Points (skater)">{col('GAA/P')}</th>
                                <th className="num" title="Shutouts (goalie) or plus/minus (skater)">{col('SO/±')}</th>
                                <th className="num" title="Penalty minutes">{col('PIM')}</th>
                                <th className="num" title="Time on ice">{col('TOI')}</th>
                              </>
                            ) : (
                              <>
                                <SortTh label="G" sortKey="g" {...sharedSortProps} align="right" title="Goals" />
                                <SortTh label="A" sortKey="a" {...sharedSortProps} align="right" title="Assists" />
                                <SortTh label="P" sortKey="pts" {...sharedSortProps} align="right" title="Points (goals + assists)" />
                                <SortTh label="±" sortKey="plusMinus" {...sharedSortProps} align="right" title="Plus/minus" />
                                <SortTh label="PIM" sortKey="pim" {...sharedSortProps} align="right" title="Penalty minutes" />
                                <SortTh label="TOI/g" sortKey="toi" {...sharedSortProps} align="right" title="Time on ice per game" />
                              </>
                            )}
                          </>
                        )}
                        <th style={{ width: 80 }}>{col('Action')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((row) => {
                        const isGoalie = posGroup(row.position) === 'G'
                        return (
                          <tr key={row.playerId} className={row.injury ? 'is-out' : undefined}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <PlayerFace faceId={row.faceId} name={row.name} size={24} />
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                                    <PlayerLink playerId={row.playerId} name={row.name} />
                                    {row.clubStatus && <ClubStatusBadge tier={row.clubStatus} />}
                                    {row.squadStatus && (
                                      <span className="chip" title={SQUAD_STATUS_UI[row.squadStatus].hint}
                                        style={{ marginLeft: 2, fontSize: 9, background: SQUAD_STATUS_UI[row.squadStatus].bg, color: SQUAD_STATUS_UI[row.squadStatus].fg, borderColor: 'transparent' }}>
                                        {SQUAD_STATUS_UI[row.squadStatus].short}
                                      </span>
                                    )}
                                    {row.tradeStatus === 'listed' && (
                                      <span className="chip chip-warn" style={{ marginLeft: 2, fontSize: 9 }} title="On the trade block">BLOCK</span>
                                    )}
                                    {row.tradeStatus === 'untouchable' && (
                                      <span className="chip" style={{ marginLeft: 2, fontSize: 9, display: 'inline-flex', alignItems: 'center' }} title="Untouchable"><Icon size={14}><Icons.Lock /></Icon></span>
                                    )}
                                    {row.contract.noTradeClause && (
                                      <span className="chip chip-warn" style={{ marginLeft: 2, fontSize: 9 }}>NTC</span>
                                    )}
                                    {row.contract.twoWay && (
                                      <span className="chip" style={{ marginLeft: 2, fontSize: 9 }}>2W</span>
                                    )}
                                  </div>
                                  <ArchetypeLabel archetype={row.archetype} />
                                </div>
                              </div>
                            </td>
                            <td className="num muted">{row.age}</td>
                            <td className="muted">{row.position}</td>
                            <td>
                              <span className="chip" style={{ fontSize: 11 }}>{row.lineLabel}</span>
                              {row.role && (
                                <span className="muted small" style={{ marginLeft: 6 }}>{playerRoleLabel(row.role)}</span>
                              )}
                            </td>
                            {colView === 'general' && (
                              <>
                                <td className="num" style={{ whiteSpace: 'nowrap' }}><OverallStars value={row.overall} /></td>
                                <td className="num" style={{ whiteSpace: 'nowrap' }}>{row.potentialStars !== undefined ? <PotentialStars stars={row.potentialStars} /> : <span className="muted">—</span>}</td>
                                <td><CondBar value={row.condition} /></td>
                                <td style={{ color: moraleColor(row.morale), fontWeight: 600, fontSize: 12 }}>{moraleWord(row.morale)}</td>
                                <td style={{ textAlign: 'center' }}><FormArrow value={row.form} /></td>
                                <td><InjuryBadge row={row} /></td>
                              </>
                            )}
                            {colView === 'contract' && (
                              <>
                                <td className="num" style={{ whiteSpace: 'nowrap' }}>{fmtMoney(row.contract.salary)}</td>
                                <td className="num muted">{row.contract.yearsRemaining}</td>
                                <td className="num muted">{row.contract.yearsRemaining > 0 ? lastSeasonLabel(row.contract.expiryYear) : '–'}</td>
                                <td>
                                  {row.contract.noTradeClause && <span className="chip chip-warn" style={{ fontSize: 9 }}>NTC</span>}
                                  {row.contract.twoWay && <span className="chip" style={{ fontSize: 9, marginLeft: 2 }}>2-way</span>}
                                  {row.waiverRequired && (
                                    <span
                                      className="chip chip-danger"
                                      style={{ fontSize: 9, marginLeft: 2 }}
                                      title="Sending him to the farm requires clearing waivers — any club can claim him for nothing"
                                    >
                                      WV
                                    </span>
                                  )}
                                  {!row.contract.noTradeClause && !row.contract.twoWay && !row.waiverRequired && <span className="muted">—</span>}
                                </td>
                              </>
                            )}
                            {colView === 'stats' && (isGoalie ? <GoalieCols row={row} /> : <SkaterCols row={row} />)}
                            <td>
                              {!isReadOnly && (
                                <button
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11, padding: '2px 6px' }}
                                  title={row.juniorTicket
                                    ? `Too young for the minors: he goes back to ${row.juniorTicket} for the rest of the season`
                                    : row.contract.twoWay ? 'Send down to the farm' : 'Send down to the farm (one-way deal — counts against the cap in the minors)'}
                                  onClick={() => void handleSendDown(row.playerId, row.juniorTicket ? { name: row.name, club: row.juniorTicket } : undefined)}
                                >
                                  {row.juniorTicket ? 'Junior ↓' : 'Send ↓'}
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                      {filtered.length === 0 && (
                        <tr>
                          <td colSpan={19} className="muted" style={{ textAlign: 'center', padding: '24px 0' }}>
                            No players match.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <StarsLegend style={{ marginTop: 8 }} />
              </Panel>
            </>
          )}
        </>
      )}

      {!isReadOnly && screenTab === 'system' && <InTheSystemPanel />}

      {!isReadOnly && screenTab === 'ahl' && (
        <AhlSquadPanel
          data={ahlData}
          loading={ahlLoading}
          error={ahlError}
          onCallUp={handleCallUp}
        />
      )}
    </section>
  )
}

/* ────────────────────────── AHL Farm Panel ────────────────────────── */

function AhlSquadPanel({
  data,
  loading,
  error,
  onCallUp,
}: {
  data: AhlSquadView | null
  loading: boolean
  error: string | null
  onCallUp: (playerId: string) => Promise<void>
}): JSX.Element {
  // Playtest #21: the AHL table couldn't sort at all. Sort WITHIN each position
  // group (F/D/G) so the grouping stays but each section is orderable.
  type AhlSort = 'name' | 'age' | 'overall' | 'potential' | 'condition' | 'salary' | 'gp'
  const [sortKey, setSortKey] = useState<AhlSort | null>(null)
  const [sortAsc, setSortAsc] = useState(false)
  const onSort = (k: AhlSort): void => {
    if (sortKey === k) setSortAsc((a) => !a)
    else { setSortKey(k); setSortAsc(k === 'name' || k === 'age') } // text/age default ascending
  }
  const sortAhl = <T extends AhlSquadView['rows']>(rows: T): T => {
    if (!sortKey) return rows
    const val = (r: T[number]): number | string => {
      switch (sortKey) {
        case 'name': return r.name.toLowerCase()
        case 'age': return r.age
        case 'overall': return r.overall
        case 'potential': return r.potentialStars ?? -1
        case 'condition': return r.condition
        case 'salary': return r.contract.salary
        case 'gp': return r.skater?.gamesPlayed ?? r.goalie?.gamesPlayed ?? 0
      }
    }
    const dir = sortAsc ? 1 : -1
    return [...rows].sort((a, b) => {
      const va = val(a), vb = val(b)
      return (va < vb ? -1 : va > vb ? 1 : 0) * dir
    }) as T
  }

  const client = useClient()
  const { data: lower } = useScreenData<LowerFarmView>(() => client.getLowerFarm(), (r) => (r.type === 'lowerFarm' ? r.lowerFarm : null))
  const lowerMove = useLowerMove()
  const gates = new Map((lower?.farmGates ?? []).map((g) => [g.playerId, g]))

  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">Loading…</Notice>
  if (!data || !data.hasAffiliate) {
    return (
      <Notice kind="info">
        This team has no farm affiliate configured.
      </Notice>
    )
  }

  const forwards = data.rows.filter((r) => posGroup(r.position) === 'F')
  const defense = data.rows.filter((r) => posGroup(r.position) === 'D')
  const goalies = data.rows.filter((r) => posGroup(r.position) === 'G')

  return (
    <div className="stack">
      {lower && <LowerFarmPanel view={lower} />}
      <Panel title={`${data.teamName} — ${data.rosterCount} players`}>
        <p className="muted small" style={{ margin: '0 0 var(--sp-2)' }}>
          Use Recall to move a player up to the big club. Two-way contracts can be sent down from the Big Club tab.
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <AhlSortTh label="Name" k="name" cur={sortKey} asc={sortAsc} onSort={onSort} />
                <AhlSortTh label="Age" k="age" cur={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                <th>{col('Pos')}</th>
                <th>Type</th>
                <AhlSortTh label="OVR" k="overall" cur={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                <AhlSortTh label="POT" k="potential" cur={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                <AhlSortTh label="Cond" k="condition" cur={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                <th>{col('Inj')}</th>
                <AhlSortTh label="Contract" k="salary" cur={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                <AhlSortTh label="Farm GP" k="gp" cur={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                <th style={{ width: 130 }}>{col('Action')}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 && (
                <tr>
                  <td colSpan={11} className="muted" style={{ textAlign: 'center', padding: '24px 0' }}>
                    No players on the farm roster.
                  </td>
                </tr>
              )}
              {[
                { label: 'Forwards', rows: sortAhl(forwards) },
                { label: 'Defence', rows: sortAhl(defense) },
                { label: 'Goalies', rows: sortAhl(goalies) },
              ].map(({ label, rows }) =>
                rows.length === 0 ? null : (
                  <Fragment key={`grp-${label}`}>
                    <tr style={{ background: 'var(--bg2)' }}>
                      <td
                        colSpan={11}
                        style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', padding: '6px 8px' }}
                      >
                        {label}
                      </td>
                    </tr>
                    {rows.map((row) => (
                      <tr key={row.playerId} className={row.injury ? 'is-out' : undefined}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <PlayerFace faceId={row.faceId} name={row.name} size={24} />
                            <PlayerLink playerId={row.playerId} name={row.name} />
                          </div>
                        </td>
                        <td className="num muted">{row.age}</td>
                        <td className="muted">{row.position}</td>
                        <td><ArchetypeLabel archetype={row.archetype} /></td>
                        <td className="num" style={{ whiteSpace: 'nowrap' }}><OverallStars value={row.overall} /></td>
                        <td className="num" style={{ whiteSpace: 'nowrap' }}>{row.potentialStars !== undefined ? <PotentialStars stars={row.potentialStars} /> : <span className="muted">—</span>}</td>
                        <td><CondBar value={row.condition} /></td>
                        <td><InjuryBadge row={row} /></td>
                        <td className="num" style={{ whiteSpace: 'nowrap' }}>
                          <span>{fmtMoney(row.contract.salary)}</span>
                          <span className="muted small" style={{ marginLeft: 4 }}>×{row.contract.yearsRemaining}</span>
                        </td>
                        <td className="num muted">{row.skater?.gamesPlayed ?? row.goalie?.gamesPlayed ?? 0}</td>
                        <td>
                          <button
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: 11, padding: '2px 6px', color: 'var(--success)' }}
                            title="Recall to the big club"
                            onClick={() => void onCallUp(row.playerId)}
                          >
                            Recall ↑
                          </button>
                          {lower?.hasClub && (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '2px 6px' }}
                              disabled={lowerMove.busy || !gates.get(row.playerId)?.ok}
                              title={`${lower.name}: ${gates.get(row.playerId)?.why ?? ''}`}
                              onClick={() => void lowerMove.move(row.playerId, 'down')}
                            >
                              Send ↓
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                )
              )}
            </tbody>
          </table>
        </div>
        <StarsLegend style={{ marginTop: 8 }} />
      </Panel>
    </div>
  )
}
