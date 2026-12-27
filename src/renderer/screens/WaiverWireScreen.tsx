import { useState } from 'react'
import type { WaiverWireRowView } from '../../engine/career/views'
import { PlayerLink } from '../components/NavContext'
import { Notice, Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { fmtMoney } from '../components/format'
import { OverallStars } from '../components/Stars'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'

const WAIVER_COLS = sortColumns<WaiverWireRowView>()([
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'overall', label: 'OVR', value: (r) => r.overall, align: 'right' },
  { key: 'from', label: 'From', value: (r) => r.fromTeamName },
  { key: 'salary', label: 'Salary', value: (r) => r.salary, align: 'right' },
  { key: 'term', label: 'Term', value: (r) => r.yearsRemaining, align: 'right' },
  { key: 'window', label: 'Window', value: (r) => r.claimDeadlineInDays, initialDir: 'asc', title: 'Days left to claim — closing first' },
  { key: 'claim', label: '' },
])

/** Stable identity for the sort hook while the wire is still loading. */
const NO_WAIVERS: WaiverWireRowView[] = []

function deadlineLabel(days: number): string {
  if (days <= 0) return 'Clears on next sim'
  return `${days} day${days === 1 ? '' : 's'} to claim`
}

function WaiverRow(props: { row: WaiverWireRowView; onRefetch: () => void }): JSX.Element {
  const client = useClient()
  const { row } = props
  const [busy, setBusy] = useState(false)

  const claim = async (): Promise<void> => {
    setBusy(true)
    const r = await client.claimWaiver(row.playerId)
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else {
      if (r.type === 'ok' && r.note) toast(r.note, 'success')
      props.onRefetch()
    }
  }

  return (
    <tr>
      <td>
        <PlayerLink playerId={row.playerId} name={row.name} />
        <span className="muted small" style={{ marginLeft: 8 }}>{row.position} · {row.age}</span>
      </td>
      <td className="num"><OverallStars value={row.overall} /></td>
      <td>{row.fromTeamAbbr}</td>
      <td className="num">{fmtMoney(row.salary)}</td>
      <td className="num">{row.yearsRemaining}yr{row.twoWay ? ' · 2-way' : ''}</td>
      <td>
        <span className={row.claimDeadlineInDays <= 0 ? 'chip chip-warn' : 'muted small'}>
          {deadlineLabel(row.claimDeadlineInDays)}
        </span>
      </td>
      <td style={{ textAlign: 'right' }}>
        {row.canClaim ? (
          <button className="btn btn-primary" disabled={busy} onClick={claim}>Claim</button>
        ) : (
          <span className="muted small" title={row.blockReason}>{row.blockReason}</span>
        )}
      </td>
    </tr>
  )
}

export function WaiverWireScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData<WaiverWireRowView[]>(
    () => client.getWaiverWire(),
    (r) => (r.type === 'waiverWire' ? r.waiverWire : null)
  )
  const { sorted, sortKey, dir, sortBy } = useTableSort(data ?? NO_WAIVERS, WAIVER_COLS, { key: null })

  return (
    <section>
      <ScreenHeader title={t('screen.waiverWire')} help="waivers" />
      <ScreenStateNotices loading={loading} error={error} empty={false} emptyText="" />
      {data && (
        <Panel title="Players on waivers">
          <div className="muted small" style={{ marginBottom: 8 }}>
            Rival clubs have exposed these players on waivers. Claim one to add him and his
            contract to your roster — you must have the cap space and a roster spot. If no
            one claims him before the window closes, he clears to his club's farm affiliate.
          </div>
          {data.length === 0 ? (
            <Notice kind="info">No players are on the waiver wire right now. Check back as the season rolls on.</Notice>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <SortHeaders columns={WAIVER_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((row) => (
                    <WaiverRow key={row.playerId} row={row} onRefetch={refetch} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </section>
  )
}
