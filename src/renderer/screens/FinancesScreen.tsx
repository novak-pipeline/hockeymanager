import { useMemo } from 'react'
import type { FinanceView, FanbaseView, SponsorsView, PayrollRowView } from '../../worker/protocol'
import { PlayerLink } from '../components/NavContext'
import { fmtMoney } from '../components/format'
import { useNav } from '../components/NavContext'
import { lastSeasonLabel } from '../../engine/league/contractStructure'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'
import { col } from '../i18n/columns'
import { seasonLabel } from '@engine/shared/seasonLabel'

type SponsorDealRow = SponsorsView['deals'][number]

const SPONSOR_COLS = sortColumns<SponsorDealRow>()([
  { key: 'kindLabel', label: 'Type', value: (d) => d.kindLabel },
  { key: 'sponsor', label: 'Sponsor', value: (d) => d.sponsor },
  { key: 'value', label: 'Value/yr', value: (d) => d.value, align: 'right' },
  { key: 'yearsLeft', label: 'Years left', value: (d) => d.yearsLeft, align: 'right' },
])

/** Stable identity so the sort hook is not handed a new array every render. */
const NO_DEALS: SponsorDealRow[] = []

/** Cap bar header, payroll table by salary desc, expiring contracts panel. */
export function FinancesScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData<FinanceView>(
    () => client.getFinances(),
    (r) => (r.type === 'finances' ? r.finances : null)
  )
  const fans = useScreenData<FanbaseView>(
    () => client.getFanbase(),
    (r) => (r.type === 'fanbase' ? r.fanbase : null)
  )
  const sponsors = useScreenData<SponsorsView>(
    () => client.getSponsors(),
    (r) => (r.type === 'sponsors' ? r.sponsors : null)
  )
  const sponsorSort = useTableSort(sponsors.data?.deals ?? NO_DEALS, SPONSOR_COLS, { key: null })

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.finances')} help="cap" />
      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No finance data yet."
      />
      {fans.data && (
        <Panel title="Fanbase">
          <div className="row" style={{ gap: 24, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <div>
              <div className="muted small">Fan interest</div>
              <div style={{ fontFamily: 'var(--display)', fontSize: 21.5, fontWeight: 700 }}>{fans.data.interest}<span className="muted small"> / 100</span></div>
            </div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 600 }}>{fans.data.label}</div>
              <div className="muted small">
                Owner budget is running at <strong>{fans.data.budgetFactorPct}%</strong> of baseline — win and fill the building to grow it; a long rebuild erodes it.
              </div>
            </div>
          </div>
        </Panel>
      )}
      {sponsors.data && (
        <Panel title={`Sponsorships — ${fmtMoney(sponsors.data.total)}/yr`}>
          <div className="muted small" style={{ marginBottom: 8 }}>
            Commercial deals scale with the club's stature and fan engagement — winning and a full barn are worth more at the negotiating table.
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><SortHeaders columns={SPONSOR_COLS} sortKey={sponsorSort.sortKey} dir={sponsorSort.dir} onSort={sponsorSort.sortBy} /></tr>
              </thead>
              <tbody>
                {sponsorSort.sorted.map((d) => (
                  <tr key={d.kind}>
                    <td>{d.kindLabel}</td>
                    <td>{d.sponsor}</td>
                    <td className="num">{fmtMoney(d.value)}</td>
                    <td className="num">{d.yearsLeft}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {data && <FinancesBody data={data} onRefetch={refetch} />}
    </section>
  )
}

/* ── internal ── */

const PRICE_TIERS: Array<{ id: 'value' | 'standard' | 'premium'; label: string; hint: string }> = [
  { id: 'value', label: 'Value', hint: 'Cheaper seats — fills the barn and grows the fanbase, less per seat' },
  { id: 'standard', label: 'Standard', hint: 'Market-rate pricing' },
  { id: 'premium', label: 'Premium', hint: 'Higher per seat — more gate now, but goodwill erodes over time' },
]

function FinancesBody(props: { data: FinanceView; onRefetch: () => void }): JSX.Element {
  const d = props.data
  const client = useClient()
  const nav = useNav()
  const sorted = [...d.payroll].sort((a, b) => b.salary - a.salary)

  async function setPricing(tier: 'value' | 'standard' | 'premium'): Promise<void> {
    const res = await client.setTicketPricing(tier)
    if (res.type === 'finances') props.onRefetch()
  }

  return (
    <div className="stack">
      {/* ── cap summary ── */}
      <Panel title="Salary cap">
        <CapHeader
          capUsed={d.capUsed}
          salaryCap={d.salaryCap}
          capSpace={d.capSpace}
          leagueAvg={d.leagueAvgPayroll}
        />
        {d.deadCap !== undefined && d.deadCap > 0 && (
          <div className="small" style={{ marginTop: 8, color: 'var(--danger)' }}>
            Buyout dead cap: {fmtMoney(d.deadCap)} — counted in the cap figure above; clears at season's end.
          </div>
        )}
        {d.salaryFloor !== undefined && (
          <div className="small" style={{ marginTop: 8, color: d.underFloor ? 'var(--danger)' : 'var(--muted)' }}>
            Salary floor: {fmtMoney(d.salaryFloor)}
            {d.underFloor ? ' — your payroll is BELOW the floor; you must add salary before the season.' : ' ✓ above the floor.'}
          </div>
        )}
      </Panel>

      {/* ── salary by position + revenue ── */}
      {(d.byPosition || d.revenue) && (
        <div className="grid-2">
          {d.byPosition && (
            <Panel title="Salary by position">
              <BySegment rows={d.byPosition.map((b) => ({ label: `${b.group} (${b.count})`, amount: b.total }))} total={d.capUsed} />
            </Panel>
          )}
          {d.revenue && (
            <Panel title={`Revenue · ${d.revenue.marketSizeLabel}`}>
              <BySegment rows={d.revenue.lines.map((l) => ({ label: l.source, amount: l.amount }))} total={d.revenue.estimatedRevenue} />
              <div className="row-between small" style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                <span className="muted">Estimated total</span>
                <strong>{fmtMoney(d.revenue.estimatedRevenue)}</strong>
              </div>
              {d.staff && (
                <div className="row-between small" style={{ marginTop: 4 }}>
                  <span className="muted">Staff pay{d.staff.owed > 0 ? `, ${fmtMoney(d.staff.owed)} of it to men who left` : ''}</span>
                  <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <button className="btn btn-ghost small" onClick={() => nav.navigate('staffDeals')}>{d.staff.waiting > 0 ? `${d.staff.waiting} without a deal` : 'Staff deals'}</button>
                    <strong>{fmtMoney(d.staff.total)}</strong>
                  </span>
                </div>
              )}
              {d.revenue.operatingResult !== undefined && (
                <div className="row-between small" style={{ marginTop: 4 }}>
                  <span className="muted">Operating result{d.staff ? ' (after payroll and staff)' : ' (vs payroll)'}</span>
                  <strong style={{ color: d.revenue.operatingResult >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                    {d.revenue.operatingResult >= 0 ? '+' : ''}{fmtMoney(d.revenue.operatingResult)}
                  </strong>
                </div>
              )}
              {d.revenue.attendancePct !== undefined && (
                <div className="small muted" style={{ marginTop: 6 }}>
                  Gate + merch move with the building: <strong style={{ color: 'var(--text)' }}>{d.revenue.attendancePct}%</strong> attendance
                  {d.revenue.fanInterestLabel ? ` · ${d.revenue.fanInterestLabel} fanbase` : ''}. Broadcast + sponsorship are fixed contracts.
                </div>
              )}
              {d.revenue.ticketPricing && (
                <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                  <div className="field-label" style={{ marginBottom: 6 }}>Ticket pricing</div>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {PRICE_TIERS.map((t) => (
                      <button
                        key={t.id}
                        className={`btn btn-sm ${d.revenue!.ticketPricing === t.id ? 'btn-primary' : 'btn-ghost'}`}
                        title={t.hint}
                        onClick={() => void setPricing(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="small muted" style={{ marginTop: 6 }}>
                    {PRICE_TIERS.find((t) => t.id === d.revenue!.ticketPricing)?.hint}
                  </div>
                </div>
              )}
            </Panel>
          )}
        </div>
      )}

      {/* ── multi-year wage commitments ── */}
      {d.commitments && (
        <Panel title="Wage commitments">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>{col('Season')}</th><th className="num">{col('Committed')}</th><th className="num">{col('Players')}</th><th className="num">{col('Cap space')}</th></tr>
              </thead>
              <tbody>
                {d.commitments.map((c) => (
                  <tr key={c.year}>
                    <td>{seasonLabel(c.year)}</td>
                    <td className="num"><strong>{fmtMoney(c.committed)}</strong></td>
                    <td className="num muted">{c.players}</td>
                    <td className="num" style={{ color: d.salaryCap - c.committed < 0 ? 'var(--danger)' : 'var(--success)' }}>
                      {fmtMoney(d.salaryCap - c.committed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted" style={{ marginTop: 6 }}>
            Committed = salary still on the books that season (assumes a flat cap). Excludes future re-signings and entry-level deals.
          </p>
        </Panel>
      )}

      {/* ── payroll table ── */}
      <Panel title="Payroll">
        <PayrollTable rows={sorted} />
      </Panel>

      {/* ── expiring panel ── */}
      {d.expiring.length > 0 && (
        <Panel title="Expiring contracts">
          <ExpiringTable rows={d.expiring} />
        </Panel>
      )}
    </div>
  )
}

function CapHeader(props: {
  capUsed: number
  salaryCap: number
  capSpace: number
  leagueAvg: number
}): JSX.Element {
  const { capUsed, salaryCap, capSpace, leagueAvg } = props
  const pct = salaryCap > 0 ? (capUsed / salaryCap) * 100 : 0
  const avgPct = salaryCap > 0 ? (leagueAvg / salaryCap) * 100 : 0
  const fillClass =
    pct > 100 ? 'meter-fill over' : pct > 92 ? 'meter-fill warn' : 'meter-fill'

  return (
    <div className="stack" style={{ gap: 'var(--sp-3)' }}>
      {/* dollar labels */}
      <div className="row-between">
        <div>
          <span style={{ fontFamily: 'var(--display)', fontSize: 21.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            {fmtMoney(capUsed)}
          </span>{' '}
          <span className="muted">used</span>
        </div>
        <div className="muted small" style={{ textAlign: 'right' }}>
          <div>Cap {fmtMoney(salaryCap)}</div>
          <div>Space <strong style={{ color: capSpace < 0 ? 'var(--danger)' : 'var(--success)' }}>{fmtMoney(capSpace)}</strong></div>
        </div>
      </div>

      {/* bar with league-avg marker */}
      <div style={{ position: 'relative' }}>
        <div className="meter">
          <div className={fillClass} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
        </div>
        {/* league-avg tick */}
        <div
          title={`League avg ${fmtMoney(leagueAvg)}`}
          style={{
            position: 'absolute',
            top: -3,
            left: `${Math.min(100, Math.max(0, avgPct))}%`,
            width: 2,
            height: 14,
            background: 'var(--muted)',
            borderRadius: 1,
          }}
        />
      </div>

      <div className="row muted small" style={{ gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
        <span>Cap: {fmtMoney(salaryCap)}</span>
        <span>Used: {pct.toFixed(1)}%</span>
        <span>League avg: {fmtMoney(leagueAvg)}</span>
      </div>
    </div>
  )
}

/** A simple labelled bar breakdown summing to `total`. */
function BySegment(props: { rows: Array<{ label: string; amount: number }>; total: number }): JSX.Element {
  const max = Math.max(1, ...props.rows.map((r) => r.amount))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 'var(--sp-1)' }}>
      {props.rows.map((r) => {
        const pct = props.total > 0 ? (r.amount / props.total) * 100 : 0
        return (
          <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="small" style={{ width: 110 }}>{r.label}</span>
            <span className="meter" style={{ flex: 1, height: 10 }}>
              <span className="meter-fill" style={{ width: `${(r.amount / max) * 100}%`, background: 'var(--violet, #8b5cf6)' }} />
            </span>
            <span className="small" style={{ width: 86, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(r.amount)}</span>
            <span className="small muted" style={{ width: 36, textAlign: 'right' }}>{pct.toFixed(0)}%</span>
          </div>
        )
      })}
    </div>
  )
}

/** Payroll place travels with the row so "#" survives a re-sort. */
type RankedPayrollRow = PayrollRowView & { rank: number }

const PAYROLL_COLS = sortColumns<RankedPayrollRow>()([
  { key: 'rank', label: '#', value: (r) => r.rank, initialDir: 'asc', title: 'Place on the payroll' },
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'position', label: 'Pos', value: (r) => r.position },
  { key: 'salary', label: 'Salary', value: (r) => r.salary, align: 'right' },
  { key: 'yearsRemaining', label: 'Yrs', value: (r) => r.yearsRemaining, align: 'right' },
  { key: 'expiryYear', label: 'Through', value: (r) => r.expiryYear, align: 'right' },
  {
    key: 'clauses',
    label: 'Clauses',
    value: (r) => (r.noTradeClause ? 2 : 0) + (r.twoWay ? 1 : 0),
    title: 'Movement clauses — sorts the protected contracts to the top',
  },
])

function PayrollTable(props: { rows: PayrollRowView[] }): JSX.Element {
  const ranked = useMemo<RankedPayrollRow[]>(
    () => props.rows.map((r, i) => ({ ...r, rank: i + 1 })),
    [props.rows],
  )
  const { sorted, sortKey, dir, sortBy } = useTableSort(ranked, PAYROLL_COLS, { key: null })
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <SortHeaders columns={PAYROLL_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.playerId}>
              <td className="muted">{row.rank}</td>
              <td>
                <PlayerLink playerId={row.playerId} name={row.name} />
              </td>
              <td className="muted">{row.position}</td>
              <td className="num">
                <strong>{fmtMoney(row.salary)}</strong>
              </td>
              <td className="num">{row.yearsRemaining}</td>
              <td className="num muted">{row.yearsRemaining > 0 ? lastSeasonLabel(row.expiryYear) : '–'}</td>
              <td>
                <ContractClauses ntc={row.noTradeClause} twoWay={row.twoWay} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ContractClauses(props: { ntc: boolean; twoWay: boolean }): JSX.Element {
  if (!props.ntc && !props.twoWay) return <span className="muted">—</span>
  return (
    <span className="row" style={{ gap: 'var(--sp-1)' }}>
      {props.ntc && <span className="chip chip-warn">NTC</span>}
      {props.twoWay && <span className="chip">2-way</span>}
    </span>
  )
}

const EXPIRING_COLS = sortColumns<PayrollRowView>()([
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'position', label: 'Pos', value: (r) => r.position },
  { key: 'salary', label: 'Salary', value: (r) => r.salary, align: 'right' },
  { key: 'expiryYear', label: 'Through', value: (r) => r.expiryYear, align: 'right' },
  { key: 'clauses', label: 'Clauses', value: (r) => (r.noTradeClause ? 2 : 0) + (r.twoWay ? 1 : 0) },
])

function ExpiringTable(props: { rows: PayrollRowView[] }): JSX.Element {
  const { sorted, sortKey, dir, sortBy } = useTableSort(props.rows, EXPIRING_COLS, { key: 'salary' })
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <SortHeaders columns={EXPIRING_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.playerId}>
              <td>
                <PlayerLink playerId={row.playerId} name={row.name} />
              </td>
              <td className="muted">{row.position}</td>
              <td className="num">
                <strong>{fmtMoney(row.salary)}</strong>
              </td>
              <td className="num muted">{row.yearsRemaining > 0 ? lastSeasonLabel(row.expiryYear) : '–'}</td>
              <td>
                <ContractClauses ntc={row.noTradeClause} twoWay={row.twoWay} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
