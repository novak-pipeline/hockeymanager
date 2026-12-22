/**
 * Next season's lineup board (work queue L): four lines, three pairs and two
 * goalies, filled from the big club less the men the GM pencils out plus the
 * farm and system men he pencils in. Each slot is a pick-list; the board fills
 * what he leaves open by ability. Planning only: nothing here signs, calls up
 * or sends down anyone (Career.getRosterPlan / setRosterPlan).
 */
import { useCallback, useEffect, useState } from 'react'
import type { RosterPlanChange, RosterPlanPlayer, RosterPlanView } from '../../engine/career/prospectSystem'
import { PlayerLink, useNav } from './NavContext'
import { StarRating } from './Stars'
import { Notice, Panel } from './ui'
import { useClient } from '../hooks/useSim'
import { useUiStore } from './store'

const groupOf = (pos: string): 'F' | 'D' | 'G' => (pos === 'G' ? 'G' : pos === 'D' || pos === 'LD' || pos === 'RD' ? 'D' : 'F')

function TypeChip({ p }: { p: RosterPlanPlayer }): JSX.Element | null {
  if (!p.archetype) return null
  return <span className="squad-arch" title={p.archetype.descriptors.join(' · ') || p.archetype.label}>{p.archetype.label}</span>
}

function Source({ p }: { p: RosterPlanPlayer }): JSX.Element | null {
  if (p.source === 'nhl') return null
  return <span className="chip" style={{ fontSize: 9 }} title={p.where}>{p.source === 'farm' ? 'Farm' : p.where ?? 'System'}</span>
}

export function LineupPlanBoard(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [view, setView] = useState<RosterPlanView | null>(null)
  const [busy, setBusy] = useState(false)
  const version = useUiStore((s) => s.version)

  const load = useCallback(async () => {
    const r = await client.getRosterPlan()
    if (r.type === 'rosterPlan') setView(r.rosterPlan)
  }, [client])
  useEffect(() => { void load() }, [load, version])

  async function change(c: RosterPlanChange): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const r = await client.setRosterPlan(c)
      if (r.type === 'rosterPlan') setView(r.rosterPlan)
    } finally { setBusy(false) }
  }

  if (!view) return <Notice kind="info">Loading the lineup board…</Notice>
  const byId = new Map(view.pool.map((p) => [p.playerId, p]))

  const Slot = ({ k }: { k: string }): JSX.Element => {
    const s = view.slots.find((x) => x.key === k)!
    const p = s.playerId ? byId.get(s.playerId) : undefined
    const options = view.pool.filter((o) => groupOf(o.position) === s.group)
    return (
      <div className="card" style={{ padding: 6, minWidth: 150, border: s.manual ? '1px solid var(--violet, #8b5cf6)' : undefined }}>
        <div className="muted" style={{ fontSize: 10, display: 'flex', justifyContent: 'space-between' }}>
          <span>{s.label}</span>
          {s.manual && <button className="btn btn-xs btn-ghost" style={{ fontSize: 9, padding: '0 4px' }} disabled={busy}
            title="Let the board fill this spot by ability" onClick={() => void change({ op: 'slot', slot: k, playerId: null })}>auto</button>}
        </div>
        <select className="select" style={{ fontSize: 12, width: '100%' }} disabled={busy} value={s.playerId ?? ''}
          aria-label={`${s.label} on the plan`}
          onChange={(e) => void change({ op: 'slot', slot: k, playerId: e.target.value === '' ? null : e.target.value })}>
          <option value="">— empty —</option>
          {options.map((o) => <option key={o.playerId} value={o.playerId}>{o.name} ({o.position}{o.archetype ? `, ${o.archetype.label}` : ''})</option>)}
        </select>
        {p && (
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 3, flexWrap: 'wrap' }}>
            <StarRating value={p.currentStars} />
            <TypeChip p={p} />
            <Source p={p} />
          </div>
        )}
        {p?.flag && <div style={{ fontSize: 10, color: 'var(--amber, #f59e0b)', marginTop: 2 }}>{p.flag}</div>}
      </div>
    )
  }

  const onBoard = new Set(view.slots.map((s) => s.playerId).filter((x): x is string => !!x))
  const extras = view.pool.filter((p) => !onBoard.has(p.playerId))

  return (
    <div className="stack">
      <Panel title={`Next season's lineup board · ${view.season}`}>
        <div className="muted small" style={{ marginBottom: 8 }}>
          Pencil prospects in from the Roster screen's In the system tab or the list below, pencil big-club men out, and set any spot
          yourself; the board fills the rest by ability. Planning only.
          <button className="btn btn-xs btn-ghost" style={{ marginLeft: 8 }} disabled={busy} onClick={() => nav.navigate('squad', { tab: 'system' })}>Open In the system</button>
          <button className="btn btn-xs btn-ghost" style={{ marginLeft: 4 }} disabled={busy} onClick={() => void change({ op: 'reset' })}
            title="Clear every pencil mark and placement">Start over</button>
        </div>
        <div className="row" style={{ gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
          <span className="small">Forwards <b>{view.counts.F}</b></span>
          <span className="small">Defence <b>{view.counts.D}</b></span>
          <span className="small">Goalies <b>{view.counts.G}</b></span>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          {[1, 2, 3, 4].map((n) => (
            <div key={`F${n}`} className="row" style={{ gap: 6, alignItems: 'stretch' }}>
              <span className="muted small" style={{ width: 54, alignSelf: 'center' }}>Line {n}</span>
              <Slot k={`F${n}LW`} /><Slot k={`F${n}C`} /><Slot k={`F${n}RW`} />
            </div>
          ))}
          {[1, 2, 3].map((n) => (
            <div key={`D${n}`} className="row" style={{ gap: 6, alignItems: 'stretch' }}>
              <span className="muted small" style={{ width: 54, alignSelf: 'center' }}>Pair {n}</span>
              <Slot k={`D${n}L`} /><Slot k={`D${n}R`} />
            </div>
          ))}
          <div className="row" style={{ gap: 6, alignItems: 'stretch' }}>
            <span className="muted small" style={{ width: 54, alignSelf: 'center' }}>Goal</span>
            <Slot k="G1" /><Slot k="G2" />
          </div>
        </div>
        <div style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 8 }}>
          {view.notes.map((n, i) => <div key={i} className="small muted" style={{ marginBottom: 3 }}>• {n}</div>)}
        </div>
      </Panel>

      <div className="grid-2">
        <Panel title={`On the plan, not dressed (${extras.length})`}>
          {extras.length === 0 && <div className="muted small">Everyone on the plan has a spot.</div>}
          {extras.map((p) => (
            <div key={p.playerId} className="row" style={{ gap: 6, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
              <PlayerLink playerId={p.playerId} name={p.name} />
              <span className="muted small">{p.position} · {p.age}</span>
              <TypeChip p={p} /><Source p={p} />
              {p.flag && <span className="small" style={{ color: 'var(--amber, #f59e0b)' }}>{p.flag}</span>}
              <button className="btn btn-xs btn-ghost" disabled={busy}
                onClick={() => void change(p.source === 'nhl' ? { op: 'pencilOut', playerId: p.playerId } : { op: 'restore', playerId: p.playerId })}>
                Pencil out
              </button>
            </div>
          ))}
          {view.out.length > 0 && (
            <>
              <div className="field-label" style={{ marginTop: 8 }}>Pencilled out ({view.out.length})</div>
              {view.out.map((p) => (
                <div key={p.playerId} className="row" style={{ gap: 6, alignItems: 'center', marginBottom: 4 }}>
                  <PlayerLink playerId={p.playerId} name={p.name} />
                  <span className="muted small">{p.position} · {p.age}</span>
                  <TypeChip p={p} />
                  <button className="btn btn-xs btn-ghost" disabled={busy} onClick={() => void change({ op: 'restore', playerId: p.playerId })}>Back on the plan</button>
                </div>
              ))}
            </>
          )}
        </Panel>
        <Panel title={`Farm and system (${view.candidates.length})`}>
          <div className="muted small" style={{ marginBottom: 6 }}>Best first. Pencil a man in and the board can use him.</div>
          {view.candidates.slice(0, 30).map((p) => (
            <div key={p.playerId} className="row" style={{ gap: 6, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
              <PlayerLink playerId={p.playerId} name={p.name} />
              <span className="muted small">{p.position} · {p.age}</span>
              <StarRating value={p.currentStars} />
              <TypeChip p={p} /><Source p={p} />
              <button className="btn btn-xs" disabled={busy} onClick={() => void change({ op: 'pencilIn', playerId: p.playerId })}>Pencil in</button>
            </div>
          ))}
        </Panel>
      </div>
    </div>
  )
}
