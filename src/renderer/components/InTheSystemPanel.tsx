/**
 * In the system (work queue L): every prospect the club holds outside its own
 * two rosters, wherever he plays (junior, college, Europe, no club), with his
 * player type, his season, his contract, and whether he can come up today. A
 * blocked move says why in plain words; the rules live in
 * engine/league/prospectMoves.ts. "Pencil in" puts him on next season's lineup
 * board on the Roster Planner (planning only).
 */
import { useMemo, useState } from 'react'
import type { ProspectSystemView, SystemProspectRow } from '../../engine/career/prospectSystem'
import { PlayerLink, useNav } from './NavContext'
import { PlayerFace } from './PlayerFace'
import { PotentialStars, StarRating } from './Stars'
import { CollegeChip } from './CollegeChip'
import { Notice, Panel } from './ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast, useUiStore } from './store'

type PosFilter = 'ALL' | 'F' | 'D' | 'G'
const groupOf = (pos: string): PosFilter => (pos === 'G' ? 'G' : pos === 'D' || pos === 'LD' || pos === 'RD' ? 'D' : 'F')

function statLine(r: SystemProspectRow): string {
  if (r.gp === 0) return '—'
  if (r.position === 'G') return r.savePct !== undefined ? `${r.gp} GP · ${r.savePct.toFixed(3).replace(/^0/, '')}` : `${r.gp} GP`
  return `${r.gp} GP · ${r.goals}-${r.assists}-${r.points}`
}

export function InTheSystemPanel(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const bump = useUiStore((s) => s.bump)
  const { data, loading, error, refetch } = useScreenData<ProspectSystemView>(
    () => client.getProspectSystem(),
    (r) => (r.type === 'prospectSystem' ? r.prospectSystem : null),
  )
  const [pos, setPos] = useState<PosFilter>('ALL')
  const [readyOnly, setReadyOnly] = useState(false)
  const [busy, setBusy] = useState(false)

  const rows = useMemo(() => {
    let out = data?.rows ?? []
    if (pos !== 'ALL') out = out.filter((r) => groupOf(r.position) === pos)
    if (readyOnly) out = out.filter((r) => r.nhl.ok || r.ahl.ok)
    return out
  }, [data, pos, readyOnly])

  async function move(r: SystemProspectRow, to: 'nhl' | 'ahl'): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.moveProspect(r.playerId, to)
      if (res.type === 'error') { toast(res.message, 'error'); return }
      toast(res.type === 'ok' && res.note ? res.note : `${r.name} is on his way.`, 'success')
      bump()
      refetch()
    } finally { setBusy(false) }
  }
  async function advise(r: SystemProspectRow, teamId: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.adviseProspect(r.playerId, r.summer?.advised === teamId ? null : teamId)
      if (res.type === 'error') { toast(res.message, 'error'); return }
      if (res.type === 'ok' && res.note) toast(res.note, 'success')
      refetch()
    } finally { setBusy(false) }
  }
  async function ring(r: SystemProspectRow): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.callProspect(r.playerId)
      if (res.type === 'error') { toast(res.message, 'error'); return }
      if (res.type === 'phoneThread' && res.thread) { bump(); nav.navigate('phone', { threadId: res.thread.threadId }) }
    } finally { setBusy(false) }
  }
  async function pencil(r: SystemProspectRow): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      await client.setRosterPlan(r.pencilled ? { op: 'restore', playerId: r.playerId } : { op: 'pencilIn', playerId: r.playerId })
      refetch()
    } finally { setBusy(false) }
  }

  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">Loading the system…</Notice>
  if (!data) return <Notice kind="info">No prospects.</Notice>
  const canCome = data.rows.filter((r) => r.nhl.ok || r.ahl.ok).length

  const deciding = data.rows.filter((r) => r.summer)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--sp-4)', width: 0, minWidth: '100%' }}>
    {deciding.length > 0 && (
      <Panel title={`Where they play next season: ${deciding.length} deciding`}>
        <div className="muted small" style={{ marginBottom: 8 }}>
          Click a club to tell him it is the one you would pick, or ring him and make your case. He makes the choice before opening night.
        </div>
        <div style={{ display: 'grid', gap: 8 }} data-testid="prospect-choices">
          {deciding.map((r) => (
            <div key={r.playerId} style={{ display: 'grid', gridTemplateColumns: '170px minmax(0, 1fr)', gap: 10, alignItems: 'center' }}>
              <div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <PlayerFace faceId={r.faceId} name={r.name} size={22} />
                  <PlayerLink playerId={r.playerId} name={r.name} />
                </span>
                <div className="muted" style={{ fontSize: 10 }}>{r.position} · {r.age} · {r.summer!.trust}</div>
                <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 3 }} disabled={busy} onClick={() => void ring(r)}>
                  {r.summer!.call === 'done' ? 'Read your call' : 'Call him'}
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
                {r.summer!.options.map((o) => {
                  const on = r.summer!.advised === o.teamId
                  return (
                    <button key={o.teamId} type="button" disabled={busy} aria-pressed={on}
                      className={`btn btn-sm${on ? ' btn-primary' : ''}`}
                      style={{ height: 'auto', padding: '5px 9px', textAlign: 'left', display: 'block', whiteSpace: 'normal' }}
                      onClick={() => void advise(r, o.teamId)}>
                      <span style={{ display: 'block' }}>
                        {o.stay ? 'Stay: ' : ''}{o.club} <span style={{ opacity: 0.7 }}>{o.league}</span>
                      </span>
                      <span style={{ display: 'block', fontSize: 10, fontWeight: 400, opacity: 0.8, whiteSpace: 'normal' }}>
                        {o.note}{o.lean ? ' His favourite today.' : ''}{on ? ' Your advice.' : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    )}
    <Panel title={`In the system: ${data.rows.length} prospect${data.rows.length === 1 ? '' : 's'} playing elsewhere`}>
      <div className="muted small" style={{ marginBottom: 8 }}>
        {data.windowNote}
        {data.teenSlot.rule && (
          <span style={{ marginLeft: 6 }}>
            {data.teenSlot.heldBy
              ? `Your one farm spot for a 19-year-old from major junior this season: ${data.teenSlot.heldBy}.`
              : 'One 19-year-old from major junior may play on the farm this season; your spot is open.'}
          </span>
        )}
      </div>
      <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {(['ALL', 'F', 'D', 'G'] as const).map((p) => (
          <button key={p} type="button" className={`btn btn-sm${pos === p ? ' btn-primary' : ''}`} onClick={() => setPos(p)}>
            {p === 'ALL' ? 'All' : p === 'F' ? 'Forwards' : p === 'D' ? 'Defence' : 'Goalies'}
          </button>
        ))}
        <button type="button" className={`btn btn-sm${readyOnly ? ' btn-primary' : ' btn-ghost'}`} onClick={() => setReadyOnly((v) => !v)}
          title="Only the men who can join the big club or the farm today">
          Can come up now ({canCome})
        </button>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Player</th>
              <th>Pos</th>
              <th className="num">Age</th>
              <th>Type</th>
              <th>Plays for</th>
              <th className="num" title="Games, goals-assists-points (goalies: save percentage) this season">Season</th>
              <th title="Now (solid) and ceiling (outline), our staff's read">Now / ceiling</th>
              <th>Contract</th>
              <th>Can he come up?</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.playerId}>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <PlayerFace faceId={r.faceId} name={r.name} size={22} />
                    <PlayerLink playerId={r.playerId} name={r.name} />
                    {r.pencilled && <span className="chip" style={{ fontSize: 9 }} title="On next season's lineup board (Roster Planner)">Pencilled in</span>}
                  </span>
                </td>
                <td className="muted">{r.position}</td>
                <td className="num muted">{r.age}</td>
                <td>
                  {r.archetype
                    ? <span className="squad-arch" title={r.archetype.descriptors.join(' · ') || r.archetype.label}>{r.archetype.label}</span>
                    : <span className="muted small">Unknown</span>}
                </td>
                <td className="small">
                  <span className="muted">{r.league}</span> · {r.club}<CollegeChip cls={r.collegeClass} />
                  <div className="muted" style={{ fontSize: 10 }}>{r.seasonLabel}</div>
                </td>
                <td className="num small">{statLine(r)}</td>
                <td>
                  <StarRating value={r.currentStars} />
                  <div><PotentialStars stars={r.potentialStars} /></div>
                  <div className="muted" style={{ fontSize: 10 }}>{r.projection}</div>
                </td>
                <td className="small" style={{ whiteSpace: 'normal', minWidth: 120, maxWidth: 150, ...(r.signed ? {} : { color: 'var(--amber, #f59e0b)' }) }}>{r.contractLine}</td>
                <td className="small" style={{ whiteSpace: 'normal', minWidth: 240, maxWidth: 320 }}>
                  {r.nhl.ok
                    ? <span style={{ color: 'var(--success)' }}>{r.nhl.why}</span>
                    : <span className="muted">{r.nhl.why}</span>}
                  {!r.nhl.ok && r.ahl.ok && <div style={{ color: 'var(--success)', marginTop: 2 }}>{r.ahl.why}</div>}
                  {r.slideNote && <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>{r.slideNote}</div>}
                </td>
                <td>
                  <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 3, minWidth: 92 }}>
                    {r.needsElc ? (
                      <button type="button" className="btn btn-sm" disabled={r.signable === false}
                        title={r.signable === false ? r.signReason : 'Open contract talks on an entry-level deal'}
                        onClick={() => nav.navigate('negotiation', { playerId: r.playerId })}>
                        Offer deal
                      </button>
                    ) : (
                      <>
                        <button type="button" className="btn btn-sm" disabled={busy || !r.nhl.ok} title={r.nhl.why}
                          onClick={() => void move(r, 'nhl')}>
                          Call up
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={busy || !r.ahl.ok} title={r.ahl.why}
                          onClick={() => void move(r, 'ahl')}>
                          {r.ahl.via === 'ato' ? 'Farm (tryout)' : 'To farm'}
                        </button>
                      </>
                    )}
                    <button type="button" className={`btn btn-sm${r.pencilled ? ' btn-primary' : ' btn-ghost'}`} disabled={busy}
                      title={r.pencilled ? 'Take him off next season\'s lineup board' : 'Put him on next season\'s lineup board on the Roster Planner. Planning only: nothing is signed or moved.'}
                      onClick={() => void pencil(r)}>
                      {r.pencilled ? 'Pencilled' : 'Pencil in'}
                    </button>
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', padding: 'var(--sp-4)' }}>
                {data.rows.length === 0 ? 'Nobody in the system outside your two rosters yet. Draft picks show here.' : 'Nobody matches.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
    </div>
  )
}
