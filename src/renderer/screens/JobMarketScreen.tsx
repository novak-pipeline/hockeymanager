/**
 * Job Market — hire staff from the open market: head coaches (with roster-fit
 * preview) and scouts. Firing the head coach installs an interim until you hire.
 */
import { useState } from 'react'
import type { ScoutingView, CoachMarketView } from '../../worker/protocol'
import type { CoachMarketCandidateView, RetireeMarketRow, RetireeMarketView, ScoutMarketRow } from '../../engine/career/views'
import { fmtMoney, rosterFitWord } from '../components/format'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'

const COACH_MARKET_COLS = sortColumns<CoachMarketCandidateView>()([
  { key: 'name', label: 'Coach', value: (c) => c.name },
  { key: 'system', label: 'System', value: (c) => c.systemLabel },
  { key: 'rating', label: 'Reputation', value: (c) => c.stars ?? 0, align: 'right' },
  { key: 'rosterFit', label: 'Roster fit', value: (c) => c.rosterFit, align: 'right', title: 'How well his system suits the men you already have' },
  { key: 'salary', label: 'Asks', value: (c) => c.salary ?? 0, align: 'right' },
  { key: 'hire', label: '' },
])

const SCOUT_MARKET_COLS = sortColumns<ScoutMarketRow>()([
  { key: 'name', label: 'Scout', value: (c) => c.name },
  { key: 'specialty', label: 'Specialty', value: (c) => c.specialtyNation ?? 'Generalist' },
  { key: 'rating', label: 'Reputation', value: (c) => c.stars ?? 0, align: 'right' },
  { key: 'judgment', label: 'Judgment', value: (c) => c.judgment, align: 'right' },
  { key: 'salary', label: 'Salary', value: (c) => c.salary, align: 'right' },
  { key: 'hire', label: '' },
])
import { StaffStars, judgmentWord } from '../components/StaffStars'
import { FlagIcon } from '../components/FlagIcon'
import { PlayerFace } from '../components/PlayerFace'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast, bumpRefresh } from '../components/store'
import { askChoice } from '../components/ChoiceDialog'
import { PlayerLink } from '../components/NavContext'
import { t } from '../i18n'

function fitColor(fit: number): string {
  if (fit >= 78) return 'var(--success)'
  if (fit >= 66) return 'var(--accent, #f5b301)'
  if (fit >= 55) return 'var(--amber, #f59e0b)'
  return 'var(--danger)'
}

function CoachMarketPanel({
  market, busy, onFire, onHire,
}: {
  market: CoachMarketView
  busy: boolean
  onFire: () => void
  onHire: (coachId: string) => void
}): JSX.Element {
  const coachSort = useTableSort(market.entries, COACH_MARKET_COLS, { key: null })
  return (
    <Panel title="Head Coaches for Hire">
      <div
        className="row-between"
        style={{
          gap: 'var(--sp-3)', alignItems: 'center', marginBottom: 'var(--sp-3)',
          padding: 'var(--sp-2) var(--sp-3)', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div className="muted" style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>Current head coach</div>
          <div style={{ fontWeight: 700 }}>{market.currentCoachName}</div>
          <div className="small">
            <span style={{ color: 'var(--accent)' }}>{market.currentSystemLabel}</span>
            <span className="muted"> · roster fit </span>
            <span
              style={{ color: fitColor(market.currentRosterFit), fontWeight: 700 }}
            >
              {rosterFitWord(market.currentRosterFit)}
            </span>
          </div>
        </div>
        <button className="btn btn-sm" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={busy} onClick={onFire}>
          Fire coach
        </button>
      </div>

      <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={COACH_MARKET_COLS} sortKey={coachSort.sortKey} dir={coachSort.dir} onSort={coachSort.sortBy} />
            </tr>
          </thead>
          <tbody>
            {coachSort.sorted.map((c) => (
              <tr key={c.coachId}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <PlayerFace faceId={c.faceId} name={c.name} size={24} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div className="muted small" style={{ textTransform: 'capitalize' }}>{c.demeanor}</div>
                    </div>
                  </div>
                </td>
                <td className="small">
                  <div style={{ fontWeight: 600 }}>{c.systemLabel}</div>
                  <div className="muted" style={{ fontSize: 11 }}>{c.fitBlurb}</div>
                </td>
                <td className="num"><StaffStars rating={c.rating} stars={c.stars} market /></td>
                <td className="num" style={{ color: fitColor(c.rosterFit), fontWeight: 700 }}>
                  {c.fitLabel}
                </td>
                <td className="num small">{c.salary !== undefined ? `${fmtMoney(c.salary)}/yr` : ''}</td>
                <td className="num">
                  <button className="btn btn-ghost small" disabled={busy} onClick={() => onHire(c.coachId)}>Hire</button>
                </td>
              </tr>
            ))}
            {market.entries.length === 0 && (
              <tr><td colSpan={6} className="muted small">No coaches available right now.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function ScoutMarketTable({ rows, full, onHire }: {
  rows: ScoutMarketRow[]
  full: boolean
  onHire: (candidateId: string) => void
}): JSX.Element {
  const { sorted, sortKey, dir, sortBy } = useTableSort(rows, SCOUT_MARKET_COLS, { key: null })
  if (rows.length === 0) {
    return <p className="muted small">No scouts available to hire right now.</p>
  }
  return (
    <div className="table-wrap" style={{ maxHeight: 480, overflowY: 'auto' }}>
      <table className="table">
        <thead>
          <tr>
            <SortHeaders columns={SCOUT_MARKET_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => (
            <tr key={c.id}>
              <td style={{ fontWeight: 600 }}>{c.name}</td>
              <td className="small">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {c.specialtyNation && <FlagIcon nationality={c.specialtyNation} size={13} />}
                  {c.specialtyNation ?? 'Generalist'}
                </span>
              </td>
              <td className="num"><StaffStars rating={c.rating} stars={c.stars} market /></td>
              <td className="muted small" style={{ textAlign: 'right' }}>{judgmentWord(c.judgment)}</td>
              <td className="num small">{fmtMoney(c.salary)}/yr</td>
              <td className="num">
                <button className="btn btn-ghost small" disabled={full} onClick={() => onHire(c.id)}>Hire</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const RETIREE_COLS = sortColumns<RetireeMarketRow>()([
  { key: 'name', label: 'Former player', value: (r) => r.name },
  { key: 'wants', label: 'Wants', value: (r) => r.wants },
  { key: 'last', label: 'Last season', value: (r) => r.lastSeason, align: 'right' },
  { key: 'gp', label: 'Games', value: (r) => r.careerGames, align: 'right' },
  { key: 'hire', label: '' },
])

function RetireeMarketPanel({ market, busy, onHire }: {
  market: RetireeMarketView
  busy: boolean
  onHire: (row: RetireeMarketRow, role: RetireeMarketRow['roles'][number]) => void
}): JSX.Element {
  const { sorted, sortKey, dir, sortBy } = useTableSort(market.rows, RETIREE_COLS, { key: null })
  return (
    <Panel title="Former Players Looking for Work">
      {market.rows.length === 0
        ? <p className="muted small">No former players are looking for a job right now.</p>
        : (
          <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
            <table className="table">
              <thead><tr><SortHeaders columns={RETIREE_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} /></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.playerId}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <PlayerFace faceId={r.faceId} name={r.name} size={24} />
                        <div style={{ minWidth: 0 }}>
                          <PlayerLink playerId={r.playerId} name={r.name} />
                          <div className="muted small">{r.position} · {r.age}{r.lastClub ? ` · ${r.lastClub}` : ''}{r.playedForYou ? ' · played for you' : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="small">
                      <div style={{ fontWeight: 600 }}>{r.wants}</div>
                      <div className="muted" style={{ fontSize: 11 }}>{r.reason}</div>
                    </td>
                    <td className="num small">{r.lastSeason}</td>
                    <td className="num">{r.careerGames}</td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      {r.roles.map((role) => (
                        <button
                          key={role.role}
                          className="btn btn-ghost small"
                          disabled={busy || role.shutReason !== undefined}
                          title={role.shutReason ?? (role.replaces !== undefined ? `Replaces ${role.replaces}` : undefined)}
                          onClick={() => onHire(r, role)}
                        >{role.label}</button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Panel>
  )
}

export function JobMarketScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData<ScoutingView>(
    () => client.getScouting(),
    (r) => (r.type === 'scouting' ? r.scouting : null)
  )
  const { data: coachMarket, loading: coachLoading, refetch: refetchCoaches } = useScreenData<CoachMarketView>(
    () => client.getCoachMarket(),
    (r) => (r.type === 'coachMarket' ? r.market : null)
  )

  const { data: retirees, loading: retireesLoading, refetch: refetchRetirees } = useScreenData<RetireeMarketView>(
    () => client.getRetireeMarket(),
    (r) => (r.type === 'retireeMarket' ? r.market : null)
  )

  const handleHireRetiree = async (row: RetireeMarketRow, role: RetireeMarketRow['roles'][number]): Promise<void> => {
    if (role.replaces !== undefined) {
      const ok = await askChoice({
        title: `Hire ${row.name} as ${role.label.toLowerCase()}?`,
        body: `${role.replaces} loses the job.`,
        confirmLabel: 'Hire him', cancelLabel: 'Keep the staff as it is',
      })
      if (!ok) return
    }
    const res = await client.hireRetiree(row.playerId, role.role)
    if (res.type === 'coachHireResult') {
      toast(res.message, res.ok ? 'success' : 'error')
      if (res.ok) { bumpRefresh(); refetchRetirees(); refetchCoaches(); refetch() }
    } else if (res.type === 'error') toast(res.message, 'error')
  }

  const handleHire = async (candidateId: string): Promise<void> => {
    const res = await client.hireScout(candidateId)
    if (res.type === 'error') { toast(res.message, 'error') } else { toast('Scout hired', 'success'); bumpRefresh(); refetch() }
  }

  const handleFireCoach = async (): Promise<void> => {
    const ok = await askChoice({
      title: `Let ${coachMarket?.currentCoachName ?? 'the head coach'} go?`,
      body: 'A caretaker runs the bench until you hire. If his deal has seasons left, the owner pays it until it ends or another club hires him.',
      confirmLabel: 'Let him go', cancelLabel: 'Keep him', danger: true,
    })
    if (!ok) return
    const res = await client.fireCoach()
    if (res.type === 'coachHireResult') { toast(res.message, res.ok ? 'info' : 'error'); bumpRefresh(); refetchCoaches() }
    else if (res.type === 'error') toast(res.message, 'error')
  }

  const handleHireCoach = async (coachId: string): Promise<void> => {
    const res = await client.hireCoach(coachId)
    if (res.type === 'coachHireResult') { toast(res.message, res.ok ? 'success' : 'error'); bumpRefresh(); refetchCoaches() }
    else if (res.type === 'error') toast(res.message, 'error')
  }

  const full = !!data && data.scouts.length >= data.maxScouts
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const matchCoach = (c: CoachMarketView['entries'][number]): boolean =>
    q === '' || c.name.toLowerCase().includes(q) || c.systemLabel.toLowerCase().includes(q) || (c.demeanor ?? '').toLowerCase().includes(q)
  const matchScout = (c: ScoutMarketRow): boolean =>
    q === '' || c.name.toLowerCase().includes(q) || (c.specialtyNation ?? 'generalist').toLowerCase().includes(q)
  const filteredCoaches: CoachMarketView | null = coachMarket ? { ...coachMarket, entries: coachMarket.entries.filter(matchCoach) } : null
  const filteredScouts = data ? data.scoutMarket.filter(matchScout) : []

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.jobMarket')}>
        <input
          className="input"
          placeholder="Search by name, system or nation…"
          style={{ width: 260, fontSize: 12 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </ScreenHeader>

      {filteredCoaches && (
        <CoachMarketPanel
          market={filteredCoaches}
          busy={coachLoading}
          onFire={() => { void handleFireCoach() }}
          onHire={(id) => { void handleHireCoach(id) }}
        />
      )}

      {retirees && (
        <RetireeMarketPanel
          market={q === '' ? retirees : { rows: retirees.rows.filter((r) => r.name.toLowerCase().includes(q) || r.wants.toLowerCase().includes(q)) }}
          busy={retireesLoading}
          onHire={(row, role) => { void handleHireRetiree(row, role) }}
        />
      )}

      <ScreenStateNotices loading={loading} error={error} empty={!data} emptyText="No market data." />
      {data && (
        <Panel title={`Scouts for Hire (${data.scouts.length}/${data.maxScouts} employed)`}>
          {full && <p className="muted small" style={{ marginBottom: 8 }}>Your scouting department is full — release a scout (from the Scouting screen) to hire another.</p>}
          <ScoutMarketTable rows={filteredScouts} full={full} onHire={(id) => { void handleHire(id) }} />
        </Panel>
      )}
    </section>
  )
}
