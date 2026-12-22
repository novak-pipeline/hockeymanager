/**
 * Watching: the stash-and-check list (docs/LISTS-DESIGN.md).
 *
 * Opens on what changed since the GM last looked: a short summary on top, then
 * every name with its changes highlighted in the row, changed names first
 * (the triage sort), quiet names below, and gone names folded into a collapsed
 * strip. "Mark all seen" makes today the new baseline.
 */
import { useMemo, useState } from 'react'
import type { WatchingView, WatchingRow, WorkerResponse } from '../../worker/protocol'
import { PotentialStars, StarRating } from '../components/Stars'
import { PlayerLink } from '../components/NavContext'
import { FlagIcon } from '../components/FlagIcon'
import { fmtDate, fmtMoney } from '../components/format'
import { Panel } from '../components/ui'
import { askChoice } from '../components/ChoiceDialog'
import { toast, bumpRefresh } from '../components/store'
import { useClient, useScreenData } from '../hooks/useSim'

type SortKey = 'triage' | 'name' | 'pos' | 'age' | 'club' | 'cur' | 'pot' | 'pts' | 'contract' | 'added'

const TONE_COLOR = { good: 'var(--success)', bad: 'var(--danger, #e05252)', neutral: 'var(--accent2, #e0b341)' } as const
const TRIAGE_LABEL: Record<WatchingRow['triage'], string> = { look: 'Worth a look', watch: 'Keep watching', drop: 'Probably drop' }
const TRIAGE_COLOR: Record<WatchingRow['triage'], string> = { look: 'var(--success)', watch: 'var(--muted)', drop: 'var(--accent2)' }
const PAGE = 120

function Read({ value, potential }: { value: number | null; potential?: boolean }): JSX.Element {
  if (value === null) return <StarRating value={0} unknown kind={potential ? 'potential' : 'ability'} title="No read on him yet" />
  return potential ? <PotentialStars stars={value} /> : <StarRating value={value} />
}

function sortRows(rows: readonly WatchingRow[], key: SortKey, desc: boolean): WatchingRow[] {
  if (key === 'triage') return [...rows]
  const dir = desc ? -1 : 1
  const by = (a: WatchingRow, b: WatchingRow): number => {
    switch (key) {
      case 'name': return a.name.localeCompare(b.name)
      case 'pos': return a.position.localeCompare(b.position)
      case 'age': return a.age - b.age
      case 'club': return a.teamAbbr.localeCompare(b.teamAbbr)
      case 'cur': return (a.currentStars ?? -1) - (b.currentStars ?? -1)
      case 'pot': return (a.potentialStars ?? -1) - (b.potentialStars ?? -1)
      case 'pts': return a.points - b.points
      case 'contract': return a.salary - b.salary
      case 'added': return a.addedDate.localeCompare(b.addedDate)
    }
  }
  return [...rows].sort((a, b) => dir * by(a, b) || a.name.localeCompare(b.name))
}

export function WatchingPanel(): JSX.Element {
  const client = useClient()
  const { data } = useScreenData<WatchingView>(
    () => client.getWatching(),
    (r) => (r.type === 'watching' ? r.watching : null),
  )
  const [sort, setSort] = useState<SortKey>('triage')
  const [desc, setDesc] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const v = data
  const rows = useMemo(() => (v ? sortRows(v.rows, sort, desc) : []), [v, sort, desc])

  async function act(p: Promise<WorkerResponse>, ok?: string): Promise<void> {
    const res = await p
    if (res.type === 'error') { toast(res.message, 'error'); return }
    if (ok) toast(ok, 'success')
    // The refresh bus refetches this list (and every screen that shows a watch eye).
    bumpRefresh()
  }

  if (!v) return <Panel title="Watching"><div className="muted small">Loading…</div></Panel>

  const header = (k: SortKey, label: string, num?: boolean): JSX.Element => (
    <th
      className={num ? 'num' : undefined}
      style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}
      onClick={() => {
        if (sort === k) setDesc(!desc)
        else { setSort(k); setDesc(k !== 'name' && k !== 'club' && k !== 'pos') }
      }}
      title={`Sort by ${label.toLowerCase()}`}
    >{label}{sort === k ? (desc ? ' ▾' : ' ▴') : ''}</th>
  )

  const drop = v.rows.filter((r) => r.triage === 'drop')
  const shown = showAll ? rows : rows.slice(0, PAGE)

  return (
    <Panel title={`Watching${v.rows.length ? ` (${v.rows.length})` : ''}`}>
      {v.rows.length === 0 && v.gone.length === 0 ? (
        <div className="muted" style={{ padding: '14px 8px', lineHeight: 1.6, maxWidth: 720 }}>
          <div style={{ color: 'var(--text)', fontWeight: 600, marginBottom: 4 }}>Nobody on your list yet.</div>
          Right-click any player and choose <b>Watch him</b>, or hit <b>Watch</b> on his profile. There is no limit and it
          costs your scouts nothing. Come back whenever you like: the list opens on what changed since you last looked.
        </div>
      ) : (
        <>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <div className="small" data-testid="watching-since">
              {v.changedCount > 0
                ? <><b>{v.changedCount}</b> {v.changedCount === 1 ? 'name has' : 'names have'} news since {v.lastLookedDate ? `you looked on ${fmtDate(v.lastLookedDate)}` : 'you added them'}.</>
                : <span className="muted">Nothing new since {v.lastLookedDate ? `you looked on ${fmtDate(v.lastLookedDate)}` : 'you added them'}.</span>}
              <span className="muted"> · {v.pinCount}/{v.pinCap} pinned for your scouts</span>
            </div>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                title="A line in your inbox when something big changes on this list (checked weekly)">
                <input type="checkbox" checked={v.weeklyMail} onChange={(e) => { void act(client.setWatchingMail(e.target.checked)) }} />
                Weekly inbox line
              </label>
              <button className="btn btn-sm btn-primary" disabled={v.changedCount === 0}
                onClick={() => { void act(client.markWatchingSeen(), 'Marked seen. The list measures from today.') }}>
                Mark all seen
              </button>
            </div>
          </div>

          {v.summary.length > 0 && (
            <div className="watching-summary" style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '8px 10px', marginBottom: 10, background: 'var(--bg1, rgba(255,255,255,0.02))' }}>
              <div className="muted small" style={{ fontWeight: 700, marginBottom: 4 }}>What changed</div>
              {v.summary.map((s) => (
                <div key={`${s.playerId}-${s.text}`} className="small" style={{ lineHeight: 1.6 }}>
                  <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: TONE_COLOR[s.tone], marginRight: 6 }} />
                  <PlayerLink playerId={s.playerId} name={s.name} />: {s.text}
                </div>
              ))}
            </div>
          )}

          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
            <div className="small muted">
              {sort === 'triage' ? 'Sorted for you: changed names first, the ones worth a look on top.' : <a className="link" style={{ cursor: 'pointer' }} onClick={() => setSort('triage')}>Back to the triage order</a>}
            </div>
            {drop.length > 0 && (
              <button className="btn btn-sm btn-ghost" onClick={() => { void (async () => {
                const ok = await askChoice({
                  title: `Clear ${drop.length} ${drop.length === 1 ? 'name' : 'names'}?`,
                  body: drop.slice(0, 6).map((r) => `${r.name}: ${r.triageWhy}`).join('\n') + (drop.length > 6 ? `\nand ${drop.length - 6} more` : ''),
                  confirmLabel: 'Clear them', cancelLabel: 'Keep them',
                })
                if (ok) await act(client.removeWatching(drop.map((r) => r.playerId)), `${drop.length} off your list.`)
              })() }}>Clear the “probably drop” pile ({drop.length})</button>
            )}
          </div>

          {v.rows.length > 0 && (
            <div className="table-wrap" style={{ maxHeight: 640, overflowY: 'auto' }}>
              <table className="table watching-table">
                <thead>
                  <tr>
                    {header('name', 'Player')}{header('pos', 'Pos', true)}{header('age', 'Age', true)}{header('club', 'Club')}
                    {header('cur', 'Now')}{header('pot', 'Ceiling')}{header('pts', 'Season', true)}{header('contract', 'Contract')}
                    {header('triage', 'Triage')}{header('added', 'Added')}<th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const changed = r.changes.length > 0
                    const lead = r.changes[0]
                    return (
                      <tr key={r.playerId} data-changed={changed ? '1' : undefined}
                        style={changed ? { background: 'rgba(224, 179, 65, 0.07)', boxShadow: `inset 3px 0 0 ${TONE_COLOR[lead!.tone]}` } : undefined}>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            {r.nationality && <FlagIcon nationality={r.nationality} size={15} />}
                            <PlayerLink playerId={r.playerId} name={r.name} />
                            {r.pinned && <span className="chip" style={{ fontSize: 9 }} title="Pinned: your scouts give him the front of their day">Pinned</span>}
                            {r.onBlock && <span className="chip chip-violet" style={{ fontSize: 9 }}>On the block</span>}
                          </span>
                          {changed && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', marginTop: 2 }}>
                              {r.changes.slice(0, 3).map((c) => (
                                <span key={c.kind + c.text} style={{ fontSize: 10.5, color: TONE_COLOR[c.tone] }}>{c.text}</span>
                              ))}
                              {r.changes.length > 3 && <span className="muted" style={{ fontSize: 10.5 }} title={r.changes.slice(3).map((c) => c.text).join('\n')}>+{r.changes.length - 3} more</span>}
                            </div>
                          )}
                          {r.injury && !r.changes.some((c) => c.kind === 'injury') && <div style={{ fontSize: 10.5, color: 'var(--danger, #e05252)' }}>{r.injury}</div>}
                        </td>
                        <td className="num muted">{r.position}</td>
                        <td className="num muted">{r.age}</td>
                        <td className="muted small">{r.teamAbbr}{r.leagueAbbr && r.leagueAbbr !== 'NHL' ? <span style={{ fontSize: 10 }}> · {r.leagueAbbr}</span> : null}</td>
                        <td><Read value={r.currentStars} /></td>
                        <td><Read value={r.potentialStars} potential /></td>
                        <td className="num small mono">
                          {r.position === 'G'
                            ? `${r.gp} GP${r.savePct != null ? ` · ${r.savePct.toFixed(3).replace(/^0/, '')}` : ''}`
                            : `${r.gp} GP · ${r.goals}-${r.assists}-${r.points}`}
                        </td>
                        <td className="small">{r.contractLabel}{r.salary > 0 && r.contractLabel !== 'Unsigned' && r.contractLabel !== 'Free agent' ? <span className="muted"> · {fmtMoney(r.salary)}</span> : null}</td>
                        <td className="small" style={{ color: TRIAGE_COLOR[r.triage] }} title={r.triageWhy}>{TRIAGE_LABEL[r.triage]}</td>
                        <td className="muted small">{fmtDate(r.addedDate)}</td>
                        <td className="num" style={{ whiteSpace: 'nowrap' }}>
                          {changed && <button className="btn btn-ghost btn-sm" title="Mark seen" onClick={() => { void act(client.markWatchingSeen([r.playerId])) }}>✓</button>}
                          <button className="btn btn-ghost btn-sm" title="Stop watching" onClick={() => { void act(client.removeWatching([r.playerId]), `${r.name} off your list.`) }}>✕</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {!showAll && rows.length > PAGE && (
                <div style={{ padding: 8, textAlign: 'center' }}>
                  <button className="btn btn-sm" onClick={() => setShowAll(true)}>Show all {rows.length}</button>
                </div>
              )}
            </div>
          )}

          {v.gone.length > 0 && (
            <details style={{ marginTop: 10 }} data-testid="watching-gone">
              <summary className="muted small" style={{ cursor: 'pointer', padding: '4px 2px' }}>
                Gone ({v.gone.length}){v.gone.some((g) => !g.folded) ? ` · ${v.gone.filter((g) => !g.folded).length} new` : ''}
              </summary>
              <table className="table" style={{ marginTop: 4 }}>
                <tbody>
                  {v.gone.map((g) => (
                    <tr key={g.playerId} style={{ opacity: g.folded ? 0.6 : 0.9 }}>
                      <td><PlayerLink playerId={g.playerId} name={g.name} /> <span className="muted small">{g.position} · {g.age}</span></td>
                      <td className="small">{g.why}</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>
                        {g.canRestore && g.folded && <button className="btn btn-ghost btn-sm" onClick={() => { void act(client.restoreWatching(g.playerId), `${g.name} back on your list.`) }}>Keep watching</button>}
                        <button className="btn btn-ghost btn-sm" title="Remove" onClick={() => { void act(client.removeWatching([g.playerId])) }}>✕</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {v.gone.length > 1 && (
                <button className="btn btn-sm btn-ghost" onClick={() => { void act(client.removeWatching(v.gone.map((g) => g.playerId)), 'Gone names cleared.') }}>Clear all gone</button>
              )}
            </details>
          )}
        </>
      )}
    </Panel>
  )
}
