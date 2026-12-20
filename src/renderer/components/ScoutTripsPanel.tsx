/**
 * Scouting trips (scoutTrips.ts): send a scout to the World Juniors, the U18s,
 * the combine or a junior league's playoffs. Shows the season's travel money,
 * what can still be booked, and who is booked, away or back. Lives on
 * Recruitment → Scouts & Coverage.
 */
import { useState } from 'react'
import type { ScoutingView } from '../../worker/protocol'
import type { ScoutTripOptionView } from '../../engine/career/views'
import { Panel } from './ui'
import { fmtMoney } from './format'
import { t } from '../i18n'

const LEAGUES_SHOWN = 5

export function ScoutTripsPanel({ data, onBook, onCancel }: {
  data: ScoutingView
  onBook: (scoutId: string, opt: ScoutTripOptionView) => void
  onCancel: (scoutId: string) => void
}): JSX.Element | null {
  const trips = data.trips
  const [pick, setPick] = useState<Record<string, string>>({})
  const [allLeagues, setAllLeagues] = useState(false)
  if (!trips) return null
  const left = trips.budget - trips.spent
  const live = trips.trips.filter((x) => x.status !== 'done')
  const done = trips.trips.filter((x) => x.status === 'done').slice(-4).reverse()
  const busy = new Set(live.map((x) => x.scoutId))
  const free = data.scouts.filter((s) => !busy.has(s.scoutId))
  const keyOf = (o: ScoutTripOptionView): string => `${o.event}:${o.competitionId ?? ''}`
  const pct = Math.max(0, Math.min(100, Math.round((trips.spent / Math.max(1, trips.budget)) * 100)))
  // The tournaments first, then junior playoffs biggest field first; past the
  // first few leagues the list folds away.
  const tourneys = trips.options.filter((o) => o.event !== 'playoffs')
  const leagues = trips.options.filter((o) => o.event === 'playoffs').sort((a, b) => b.field - a.field)
  const shown = [...tourneys, ...(allLeagues ? leagues : leagues.slice(0, LEAGUES_SHOWN))]

  return (
    <Panel title={t('scoutTrips.title')}>
      <div className="muted small" style={{ marginBottom: 8, lineHeight: 1.55 }}>{t('scoutTrips.blurb')}</div>
      <div className="row" style={{ gap: 'var(--sp-3)', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <span className="small">{t('scoutTrips.budget')}: <b>{fmtMoney(left)}</b> {t('scoutTrips.leftOf', { total: fmtMoney(trips.budget) })}</span>
        <div style={{ flex: '1 1 160px', maxWidth: 260, height: 6, background: 'var(--line)', borderRadius: 3 }}>
          <div style={{ width: `${pct}%`, height: 6, borderRadius: 3, background: pct >= 85 ? 'var(--amber)' : 'var(--success)' }} />
        </div>
      </div>

      {live.length > 0 && (
        <div className="stack" style={{ gap: 4, marginBottom: 10 }}>
          {live.map((x) => (
            <div key={x.scoutId} className="row" data-testid="scout-trip-live" style={{ gap: 8, alignItems: 'center', fontSize: 12.5 }}>
              <span className="chip" style={{ fontSize: 10, color: x.status === 'away' ? 'var(--success)' : 'var(--accent)' }}>
                {x.status === 'away' ? t('scoutTrips.away') : t('scoutTrips.booked')}
              </span>
              <b>{x.scoutName}</b> <span>{x.label}</span> <span className="muted">· {fmtMoney(x.cost)}</span>
              {x.status === 'booked' && (
                <button type="button" className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => onCancel(x.scoutId)}>{t('scoutTrips.cancel')}</button>
              )}
            </div>
          ))}
        </div>
      )}

      {trips.options.length === 0 ? (
        <div className="muted small">{t('scoutTrips.none')}</div>
      ) : (
        <table className="data-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>{t('scoutTrips.event')}</th>
              <th style={{ textAlign: 'left' }}>{t('scoutTrips.when')}</th>
              <th>{t('scoutTrips.field')}</th>
              <th>{t('scoutTrips.cost')}</th>
              <th style={{ textAlign: 'left' }}>{t('scoutTrips.send')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => {
              const k = keyOf(o)
              const chosen = pick[k] ?? free[0]?.scoutId ?? ''
              const cant = free.length === 0 || o.cost > left
              return (
                <tr key={k} data-testid="scout-trip-option">
                  <td><b>{o.label}</b></td>
                  <td className="muted">{o.when}</td>
                  <td style={{ textAlign: 'center' }}>~{o.field}</td>
                  <td style={{ textAlign: 'center' }}>{fmtMoney(o.cost)}</td>
                  <td>
                    <span className="row" style={{ gap: 6, alignItems: 'center' }}>
                      <select value={chosen} disabled={free.length === 0} onChange={(e) => setPick({ ...pick, [k]: e.target.value })} style={{ maxWidth: 170 }}>
                        {free.map((s) => <option key={s.scoutId} value={s.scoutId}>{s.name}</option>)}
                      </select>
                      <button type="button" className="btn btn-sm btn-primary" disabled={cant || !chosen}
                        title={o.cost > left ? t('scoutTrips.noMoney') : free.length === 0 ? t('scoutTrips.allBusy') : ''}
                        onClick={() => onBook(chosen, o)}>
                        {t('scoutTrips.book')}
                      </button>
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {leagues.length > LEAGUES_SHOWN && (
        <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 6 }} onClick={() => setAllLeagues((v) => !v)}>
          {allLeagues ? t('scoutTrips.fewerLeagues') : t('scoutTrips.moreLeagues', { count: leagues.length - LEAGUES_SHOWN })}
        </button>
      )}

      {done.length > 0 && (
        <div className="muted small" style={{ marginTop: 8 }}>
          {t('scoutTrips.back')}: {done.map((x) => t('scoutTrips.backRow', { scout: x.scoutName, event: x.label, count: x.seen })).join(' · ')}
        </div>
      )}
    </Panel>
  )
}
