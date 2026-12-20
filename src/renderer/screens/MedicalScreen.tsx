/**
 * MedicalScreen — FM/FBM-style Medical Centre. The injured players are shown
 * with a body diagram that highlights the hurt region in red, plus the injury,
 * games remaining and an estimated return. A risk-assessment table for the full
 * roster sits below. Read-only.
 */
import { useState } from 'react'
import type { MedicalView, MedicalRow } from '../../worker/protocol'
import { PlayerLink } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'

const MEDICAL_COLS = sortColumns<MedicalRow>()([
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'position', label: 'Pos', value: (r) => r.position, align: 'right' },
  { key: 'condition', label: 'Condition', value: (r) => r.condition, initialDir: 'asc', title: 'Freshness — sorts the worn-down to the top' },
  {
    key: 'status',
    label: 'Status',
    // Hurt first, then resting, then fit: the order a GM triages in.
    value: (r) => (r.injuryDescription ? 2 : r.resting ? 1 : 0),
  },
  { key: 'risk', label: 'Injury Risk', value: (r) => r.risk },
  { key: 'manage', label: 'Manage' },
])

/** Stable identity for the sort hook before the medical view loads. */
const NO_MEDICAL_ROWS: MedicalRow[] = []

function riskColor(label: MedicalRow['riskLabel']): string {
  if (label === 'High') return 'var(--danger)'
  if (label === 'Increased') return 'var(--amber, #f59e0b)'
  return 'var(--success)'
}

function condColor(c: number): string {
  if (c >= 75) return 'var(--success)'
  if (c >= 50) return 'var(--amber, #f59e0b)'
  return 'var(--danger)'
}

/** #171: severity chip colours. */
function severityBg(s: NonNullable<MedicalRow['severity']>): string {
  return s === 'day-to-day' ? 'var(--amber-dim, rgba(245,158,11,0.18))' : s === 'weeks' ? 'rgba(var(--bad-rgb),0.16)' : 'rgba(var(--bad-rgb),0.28)'
}
function severityFg(s: NonNullable<MedicalRow['severity']>): string {
  return s === 'day-to-day' ? 'var(--amber, #f59e0b)' : 'var(--danger)'
}

/** ISO date → "12 Nov". */
function fmtDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d} ${months[(m ?? 1) - 1]}`
}

type Region = 'head' | 'upper' | 'lower' | 'illness' | null

function regionOf(kind: MedicalRow['injuryKind']): Region {
  switch (kind) {
    case 'concussion': return 'head'
    case 'upperBody': return 'upper'
    case 'lowerBody': return 'lower'
    case 'illness': return 'illness'
    default: return null
  }
}

const HURT = 'var(--danger)'
const BODY = 'var(--surface-3, #3a3a4a)'
const ILL = 'var(--amber, #f59e0b)'

/** Minimal front-facing humanoid silhouette; the injured region glows red. */
function BodyDiagram(props: { region: Region; size?: number }): JSX.Element {
  const { region } = props
  const w = props.size ?? 96
  const h = w * 1.9
  const fill = (r: Exclude<Region, null>): string => {
    if (region === 'illness') return ILL
    return region === r ? HURT : BODY
  }
  const glow = (r: Exclude<Region, null>): { filter?: string } =>
    region === r ? { filter: 'drop-shadow(0 0 4px rgba(var(--bad-rgb),0.9))' } : {}

  return (
    <svg viewBox="0 0 100 190" width={w} height={h} aria-hidden>
      {/* head */}
      <circle cx="50" cy="18" r="14" fill={fill('head')} style={glow('head')} />
      {/* torso (upper) */}
      <rect x="33" y="34" width="34" height="52" rx="10" fill={fill('upper')} style={glow('upper')} />
      {/* arms (upper) */}
      <rect x="20" y="38" width="11" height="46" rx="5.5" fill={fill('upper')} style={glow('upper')} />
      <rect x="69" y="38" width="11" height="46" rx="5.5" fill={fill('upper')} style={glow('upper')} />
      {/* hips/legs (lower) */}
      <rect x="35" y="88" width="13" height="64" rx="6.5" fill={fill('lower')} style={glow('lower')} />
      <rect x="52" y="88" width="13" height="64" rx="6.5" fill={fill('lower')} style={glow('lower')} />
      {/* feet */}
      <rect x="34" y="152" width="15" height="9" rx="3" fill={fill('lower')} style={glow('lower')} />
      <rect x="51" y="152" width="15" height="9" rx="3" fill={fill('lower')} style={glow('lower')} />
    </svg>
  )
}

const fmtM = (v: number): string => `$${(v / 1e6).toFixed(2)}M`

function InjuryCard(props: {
  row: MedicalRow
  busy: boolean
  onPlaceLtir: (id: string) => void
  onActivateLtir: (id: string) => void
}): JSX.Element {
  const r = props.row
  const region = regionOf(r.injuryKind)
  const weeks = r.injuryGamesRemaining !== undefined ? Math.max(1, Math.round(r.injuryGamesRemaining / 3)) : null
  return (
    <div
      style={{
        display: 'flex', gap: 14, alignItems: 'center',
        padding: 'var(--sp-3)', border: '1px solid var(--line)', borderRadius: 'var(--radius)',
        background: 'var(--bg1)',
      }}
    >
      <BodyDiagram region={region} size={70} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <PlayerFace faceId={r.faceId} name={r.name} size={24} />
          <PlayerLink playerId={r.playerId} name={r.name} />
          <span className="muted small">· {r.position}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ color: HURT, fontWeight: 700, fontSize: 13 }}>{r.injuryDescription ?? 'Injured'}</span>
          {r.severity && (
            <span className="chip" style={{ fontSize: 9, fontWeight: 700, background: severityBg(r.severity), color: severityFg(r.severity), borderColor: 'transparent' }}>
              {r.severity === 'day-to-day' ? 'DAY-TO-DAY' : r.severity === 'weeks' ? 'WEEKS' : 'LONG-TERM'}
            </span>
          )}
        </div>
        <div className="small muted" style={{ marginTop: 2 }}>
          {r.estReturn
            ? <>Est. return <strong style={{ color: 'var(--text)' }}>{fmtDate(r.estReturn)}</strong> · {r.injuryGamesRemaining ?? '?'} game{r.injuryGamesRemaining === 1 ? '' : 's'} out</>
            : <>{r.injuryGamesRemaining ?? '?'} games remaining{weeks ? ` · ~${weeks} wk${weeks === 1 ? '' : 's'}` : ''}</>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
          <span className="meter" style={{ flex: 1, height: 6, maxWidth: 120 }}>
            <span className="meter-fill" style={{ width: `${r.condition}%`, background: condColor(r.condition) }} />
          </span>
          <span className="small muted">{r.condition}% fit</span>
        </div>
        {/* #157: LTIR lever — place a long-term injury on IR for cap relief. */}
        {(r.ltir || r.ltirEligible) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            {r.ltir ? (
              <>
                <span className="chip" style={{ fontSize: 9, fontWeight: 700, color: 'var(--cyan, #38bdf8)', borderColor: 'var(--cyan, #38bdf8)' }}>
                  ON LTIR{r.capHit ? ` · ${fmtM(r.capHit)} relief` : ''}
                </span>
                <button className="btn btn-xs" disabled={props.busy} onClick={() => props.onActivateLtir(r.playerId)}>
                  Activate
                </button>
              </>
            ) : (
              <button
                className="btn btn-xs"
                disabled={props.busy}
                title={`Free his ${r.capHit ? fmtM(r.capHit) : 'cap'} hit while he's out so you can sign a replacement over the ceiling`}
                onClick={() => props.onPlaceLtir(r.playerId)}
              >
                Place on LTIR{r.capHit ? ` (+${fmtM(r.capHit)})` : ''}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function MedicalScreen(props: { teamId?: string } = {}): JSX.Element {
  const client = useClient()
  void props.teamId
  const { data, loading, error, refetch } = useScreenData<MedicalView>(
    () => client.getMedical(),
    (r) => (r.type === 'medical' ? r.medical : null)
  )
  const [busy, setBusy] = useState(false)
  const riskSort = useTableSort(data?.rows ?? NO_MEDICAL_ROWS, MEDICAL_COLS, { key: null })

  async function toggleRest(playerId: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.restPlayer(playerId)
      if (res.type === 'medical') {
        if (res.ok === false && res.message) toast(res.message, 'error')
        refetch()
      }
    } finally { setBusy(false) }
  }

  async function placeLtir(playerId: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.placeOnLtir(playerId)
      if (res.type === 'medical') {
        if (res.ok === false && res.message) toast(res.message, 'error')
        else if (res.message) toast(res.message, 'success')
        refetch()
      }
    } finally { setBusy(false) }
  }

  async function activateLtir(playerId: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.activateFromLtir(playerId)
      if (res.type === 'medical') {
        if (res.ok === false && res.message) toast(res.message, 'error')
        refetch()
      }
    } finally { setBusy(false) }
  }

  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">Loading medical centre…</Notice>
  if (!data) return <Notice kind="info">No medical data.</Notice>
  const d = data
  const injured = d.rows.filter((r) => r.injuryDescription)

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.medical')} help="ltir">
        <span className="muted small">
          {d.injuredCount} injured · {d.rows.filter((r) => r.riskLabel === 'High').length} high-risk
        </span>
      </ScreenHeader>

      {/* #171: physio + injury-bill summary strip */}
      <div className="row" style={{ gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
        {d.physioName !== undefined && (
          <div className="panel" style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div>
              <div className="field-label">Head Physio</div>
              <div style={{ fontWeight: 700 }}>{d.physioName}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="field-label">Rating</div>
              <div style={{ fontWeight: 800, color: d.physioRating != null && d.physioRating >= 65 ? 'var(--success)' : d.physioRating != null && d.physioRating >= 45 ? 'var(--amber, #f59e0b)' : 'var(--danger)' }}>
                {d.physioRating ?? '–'}
              </div>
            </div>
          </div>
        )}
        <div className="panel" style={{ padding: '8px 14px' }}>
          <div className="field-label">Injury bill</div>
          <div style={{ fontWeight: 700 }}>{d.injuredCount} out · {d.gamesToReturnTotal} club-game{d.gamesToReturnTotal === 1 ? '' : 's'} to be missed</div>
        </div>
        {d.ltirRelief !== undefined && d.ltirRelief > 0 && (
          <div className="panel" style={{ padding: '8px 14px' }}>
            <div className="field-label">LTIR relief</div>
            <div style={{ fontWeight: 800, color: 'var(--cyan, #38bdf8)' }}>{fmtM(d.ltirRelief)} freed</div>
          </div>
        )}
      </div>

      <Panel title="Treatment Room">
        {injured.length === 0 ? (
          <p className="muted small" style={{ padding: 'var(--sp-2)' }}>
            No players currently injured. A clean bill of health.
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 'var(--sp-3)',
            }}
          >
            {injured.map((r) => (
              <InjuryCard key={r.playerId} row={r} busy={busy} onPlaceLtir={placeLtir} onActivateLtir={activateLtir} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Risk Assessment">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <SortHeaders columns={MEDICAL_COLS} sortKey={riskSort.sortKey} dir={riskSort.dir} onSort={riskSort.sortBy} />
              </tr>
            </thead>
            <tbody>
              {riskSort.sorted.map((r) => (
                <tr key={r.playerId}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <PlayerFace faceId={r.faceId} name={r.name} size={22} />
                      <PlayerLink playerId={r.playerId} name={r.name} />
                    </span>
                  </td>
                  <td className="num muted">{r.position}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 120 }}>
                      <span className="meter" style={{ flex: 1, height: 6, maxWidth: 90 }}>
                        <span className="meter-fill" style={{ width: `${r.condition}%`, background: condColor(r.condition) }} />
                      </span>
                      <span className="small muted">{r.condition}%</span>
                    </span>
                  </td>
                  <td className="small">
                    {r.injuryDescription
                      ? <span style={{ color: 'var(--danger)' }}>{r.injuryDescription} ({r.injuryGamesRemaining}g)</span>
                      : r.resting
                        ? <span style={{ color: 'var(--accent, var(--violet-h))', fontWeight: 700 }}>Resting</span>
                        : <span className="muted">Fit</span>}
                  </td>
                  <td style={{ color: riskColor(r.riskLabel), fontWeight: 700, fontSize: 13 }}>{r.riskLabel}</td>
                  <td>
                    {r.injuryDescription
                      ? <span className="muted small">—</span>
                      : (
                        <button
                          className={`btn btn-xs ${r.resting ? 'btn-primary' : 'btn-ghost'}`}
                          disabled={busy}
                          title={r.resting ? 'Return to the lineup' : 'Rest to recover condition (held out of the lineup)'}
                          onClick={() => void toggleRest(r.playerId)}
                        >
                          {r.resting ? 'Recall' : 'Rest'}
                        </button>
                      )}
                  </td>
                </tr>
              ))}
              {d.rows.length === 0 && (
                <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 'var(--sp-4)' }}>No players.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </section>
  )
}
