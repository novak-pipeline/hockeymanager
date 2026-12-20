/**
 * Leadership — name your captain, hand out the A's, set sweater numbers.
 *
 * Pulled OUT of the Dynamics screen (where it buried the hierarchy pyramid) into
 * its own room, and wired as a preseason GATE: the season can't open until a
 * captain is named (the dashboard's `captainsPending` routes Continue here). The
 * editor itself is unchanged — the same getLeadership / setCaptain /
 * toggleAlternate / setJerseyNumber calls.
 */
import { useCallback, useEffect, useState } from 'react'
import type { LeadershipView } from '../../worker/protocol'
import type { LeadershipRowView } from '../../engine/career/views'
import { PlayerLink } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { useClient } from '../hooks/useSim'
import { toast, bumpRefresh } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'

const LEADERSHIP_COLS = sortColumns<LeadershipRowView>()([
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'position', label: 'Pos', value: (r) => r.position, align: 'right' },
  { key: 'leadership', label: 'Leadership', value: (r) => r.leadership },
  { key: 'influence', label: 'Influence', value: (r) => r.influence },
  {
    key: 'letter',
    label: 'Letter',
    // C first, then the A's, then the rest of the room.
    value: (r) => (r.letter === 'C' ? 2 : r.letter === 'A' ? 1 : 0),
    style: { textAlign: 'center' },
  },
  { key: 'jerseyNumber', label: '#', value: (r) => r.jerseyNumber ?? null, initialDir: 'asc', align: 'right' },
])

/** Stable identity for the sort hook while the room is still loading. */
const NO_LEADERSHIP_ROWS: LeadershipRowView[] = []

function LeadershipBar({ value, max, color }: { value: number; max: number; color: string }): JSX.Element {
  return (
    <div className="meter" style={{ height: 5, width: 54 }} title={`${value}`}>
      <div className="meter-fill" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
    </div>
  )
}

export function LeadershipScreen(): JSX.Element {
  const client = useClient()
  const [lead, setLead] = useState<LeadershipView | null>(null)
  const [busy, setBusy] = useState(false)
  // The engine's preseason gate (dashboard.captainsPending) reads the GM's own
  // pick; getLeadership's captainId is the ROOM's captain — the man the locker
  // room follows, official or not. Before the GM names anyone they differ, and
  // showing the room's man as "C" made it look done (QA: the C showed, Continue
  // still said "Name your captain", and clicking that C stripped it instead).
  const [gatePending, setGatePending] = useState<boolean | null>(null)
  const { sorted, sortKey, dir, sortBy } = useTableSort(lead?.rows ?? NO_LEADERSHIP_ROWS, LEADERSHIP_COLS, { key: null })

  const readGate = useCallback(async () => {
    const d = await client.getDashboard()
    if (d.type === 'dashboard') setGatePending(!!d.dashboard.captainsPending)
  }, [client])
  const load = useCallback(async () => {
    const res = await client.getLeadership()
    if (res.type === 'leadership') setLead(res.leadership)
    await readGate()
  }, [client, readGate])
  useEffect(() => { void load() }, [load])

  const apply = useCallback((res: { type: string; leadership?: LeadershipView; ok?: boolean; message?: string }) => {
    if (res.type === 'leadership' && res.leadership) setLead(res.leadership)
    if (res.ok === false && res.message) toast(res.message, 'error')
    // Naming the captain clears the preseason gate — bump the refresh bus so the
    // shell's dashboard (which drives `captainsPending` and the Continue routing)
    // re-fetches. Without this the "name a captain" nag and the block persist
    // even after the C is set, because the shell never re-reads the dashboard.
    else if (res.type === 'leadership') { bumpRefresh(); void readGate() }
  }, [readGate])

  async function setCaptain(playerId: string | null): Promise<void> {
    if (busy) return; setBusy(true)
    try { apply(await client.setCaptain(playerId)) } finally { setBusy(false) }
  }
  /** Beat-gate escape (B2.2): the captaincy is a BLOCKING beat, so it needs a
   *  one-click way out for a GM who'd rather the coach decide. */
  async function letCoachDecide(): Promise<void> {
    if (busy) return; setBusy(true)
    try {
      const res = await client.nameCaptainByCoach()
      apply(res)
      if (res.type === 'leadership' && res.ok !== false && res.message) toast(res.message, 'success')
    } finally { setBusy(false) }
  }
  async function toggleAlt(playerId: string): Promise<void> {
    if (busy) return; setBusy(true)
    try { apply(await client.toggleAlternate(playerId)) } finally { setBusy(false) }
  }
  async function setNumber(playerId: string, raw: string): Promise<void> {
    const n = raw.trim() === '' ? null : Number(raw)
    if (n !== null && !Number.isInteger(n)) return
    if (busy) return; setBusy(true)
    try { apply(await client.setJerseyNumber(playerId, n)) } finally { setBusy(false) }
  }

  const altCount = lead?.alternateIds.length ?? 0
  const roomCap = lead && lead.captainId && lead.rows.some((r) => r.playerId === lead.captainId) ? lead.captainId : null
  // While the gate is open the room's captain is only a suggestion: no C is official yet.
  const officialCap = gatePending ? null : roomCap
  const roomPick = gatePending ? roomCap : null
  const roomPickName = roomPick ? lead?.rows.find((r) => r.playerId === roomPick)?.name ?? null : null
  const noCaptain = lead !== null && (gatePending ?? roomCap === null)

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.leadership')} />
      {noCaptain && (
        <Notice kind="warn">
          <div>
            Name a captain before camp opens. His mood goes through the whole room after every game, good
            nights and bad. Alternates and numbers are up to you; the C is the one call you have to make.
            {roomPickName && <> The room already looks to <b>{roomPickName}</b>: press his C to make it official, or pick another man.</>}
          </div>
          <button className="btn btn-sm" style={{ marginTop: 8 }} disabled={busy}
            onClick={() => void letCoachDecide()}
            title="The coach gives the C to the eligible skater the room already follows">
            Let the coach name him
          </button>
        </Notice>
      )}
      {!lead ? (
        <Notice kind="info">Loading the room…</Notice>
      ) : (
        <Panel title="Leadership Group & Sweater Numbers">
          <div className="muted small" style={{ marginBottom: 8 }}>
            Name your captain (C) and up to {lead.maxAlternates} alternates (A){' '}
            <span style={{ opacity: 0.8 }}>— {altCount}/{lead.maxAlternates} A's assigned</span>.
            A well-chosen leadership group steadies the room. Numbers default from the roster; change them freely.
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <SortHeaders columns={LEADERSHIP_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const isCap = officialCap === r.playerId
                  const isRoomPick = roomPick === r.playerId
                  const isAlt = lead.alternateIds.includes(r.playerId)
                  const isGoalie = r.position === 'G'
                  return (
                    <tr key={r.playerId}>
                      <td>
                        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                          <PlayerFace faceId={r.faceId} name={r.name} size={24} />
                          <PlayerLink playerId={r.playerId} name={r.name} />
                          {!r.captainEligible && !isGoalie && (
                            <span className="muted" style={{ fontSize: 9 }} title="Lacks the standing to wear the C">(not C-eligible)</span>
                          )}
                        </div>
                      </td>
                      <td className="num muted">{r.position}</td>
                      <td>
                        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                          <LeadershipBar value={r.leadership} max={99} color="var(--violet-h)" />
                          <span className="small muted">{r.leadership}</span>
                        </div>
                      </td>
                      <td>
                        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                          <LeadershipBar value={r.influence} max={100} color="var(--accent, var(--violet-h))" />
                          <span className="small muted">{r.influence}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {isGoalie ? (
                          <span className="muted small">—</span>
                        ) : (
                          <div className="row" style={{ gap: 4, justifyContent: 'center' }}>
                            <button
                              className={`btn btn-xs ${isCap ? 'btn-primary' : 'btn-ghost'}${isRoomPick ? ' lead-room-pick' : ''}`}
                              disabled={busy || (!r.captainEligible && !isCap && !isRoomPick)}
                              title={isCap ? 'Strip the C' : isRoomPick ? 'The room already follows him — name him captain' : 'Name captain'}
                              aria-pressed={isCap}
                              onClick={() => void setCaptain(isCap ? null : r.playerId)}
                            >C</button>
                            <button
                              className={`btn btn-xs ${isAlt ? 'btn-primary' : 'btn-ghost'}`}
                              disabled={busy || isCap || (!isAlt && altCount >= lead.maxAlternates)}
                              title={isAlt ? 'Remove the A' : 'Name alternate'}
                              onClick={() => void toggleAlt(r.playerId)}
                            >A</button>
                          </div>
                        )}
                      </td>
                      <td className="num">
                        <input
                          className="input lead-number"
                          style={{ width: 58, fontSize: 12, textAlign: 'center' }}
                          type="number" min={1} max={98}
                          defaultValue={r.jerseyNumber ?? ''}
                          disabled={busy}
                          onBlur={(e) => void setNumber(r.playerId, e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {lead.retiredNumbers.length > 0 && (
            <div className="muted small" style={{ marginTop: 6 }}>
              Retired at the club: {lead.retiredNumbers.map((n) => `#${n}`).join(', ')}
            </div>
          )}
        </Panel>
      )}
    </section>
  )
}
