/**
 * The pre-draft war room — the scouting year's big meeting, a week before the draft.
 *
 * Distinct from the recurring scout meeting: the final board sits on the wall
 * (our rank against the public lists, who of ours saw each kid, what the
 * combine and our interviews turned up, whether he'll be there at our pick,
 * red flags), the head scout and the area scouts argue their guys, the AGM
 * sets our slots against the chart. The GM's calls (lock the top, move a
 * scout's man up, take a name off the board, the plan) become the plan draft
 * day reads. "Let the head scout run it" sets the staff's plan instead; so
 * does walking past the room. Engine: engine/career/preDraftMeeting.ts.
 *
 * 2026-12-22 (docs/DRAFT-PLAN-DESIGN.md): the room opens on ONE card, the head
 * scout's plan pick by pick, with "Go with the scouts' plan" or "Adjust the
 * plan" (choose a name per pick, or best available; strike a name). The board,
 * the draft-year class list and the room's discussion sit behind buttons.
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PreDraftMeetingView } from '../../worker/protocol'
import { planByPick, type ClassList, type PlanKid } from '../../engine/career/preDraftMeeting'
import { SourceChip, SpreadDots, ordinal } from './draftPlanParts'
import { Backdrop } from './BoardMeetingScreen'
import { PlayerFace } from '../components/PlayerFace'
import { PlayerLink } from '../components/NavContext'
import { Notice } from '../components/ui'
import { useNav } from '../components/NavContext'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast } from '../components/store'
import { col } from '../i18n/columns'

const AVAIL: Record<string, { label: string; color: string }> = {
  gone: { label: 'Likely gone', color: 'var(--muted)' },
  coinflip: { label: 'Coin flip', color: 'var(--warning, #d9a441)' },
  there: { label: 'Should be there', color: 'var(--success)' },
}
const FLAG: Record<string, string> = { character: 'Character', medical: 'Medical', unseen: 'Unseen' }

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const lastName = (n: string): string => n.split(' ').slice(-1)[0] ?? n

export function PreDraftMeetingScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [view, setView] = useState<PreDraftMeetingView | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<'card' | 'adjust'>('card')
  const [pickChoice, setPickChoice] = useState<Record<number, string>>({})
  const [struck, setStruck] = useState<Set<string>>(new Set())
  const [showBoard, setShowBoard] = useState(false)
  const [boardTab, setBoardTab] = useState<'board' | 'class'>('board')
  const [showRoom, setShowRoom] = useState(false)
  const [added, setAdded] = useState<Set<string>>(new Set())

  useEffect(() => {
    let alive = true
    void client.getPreDraftMeeting().then((r) => {
      if (!alive) return
      setLoading(false)
      if (r.type === 'preDraftMeeting' && r.preDraftMeeting) {
        setView(r.preDraftMeeting)
        setPicks(Object.fromEntries(r.preDraftMeeting.items.filter((i) => !i.info).map((i) => [i.id, i.defaultOptionId])))
      }
    })
    return () => { alive = false }
  }, [client])

  async function resolve(kind: 'submit' | 'delegate'): Promise<void> {
    if (busy) return
    setBusy(true)
    // The card's Adjust rides along with the room's calls: pick:<overall> and strike:<playerId>.
    const choices: Record<string, string> = { ...picks }
    if (mode === 'adjust') {
      for (const [o, v] of Object.entries(pickChoice)) choices[`pick:${o}`] = v
      for (const id of struck) choices[`strike:${id}`] = '1'
    }
    const r = kind === 'submit' ? await client.submitPreDraftMeeting(choices) : await client.delegatePreDraftMeeting()
    setBusy(false)
    if (r.type === 'preDraftMeetingResult') {
      toast(r.summary, 'success')
      bumpRefresh()
      nav.navigate('offseason')
    } else if (r.type === 'error') {
      toast(r.message ?? 'Could not close the war room.', 'error')
    }
  }

  // Names in the room's lines link to the kids' profiles.
  const named = view?.named ?? view?.board.map((r) => ({ playerId: r.playerId, name: r.name })) ?? []
  const linkNames = (text: string): ReactNode => {
    const hits = named.filter((k) => text.includes(k.name)).sort((a, b) => b.name.length - a.name.length)
    if (hits.length === 0) return text
    const re = new RegExp(`(${hits.map((k) => escapeRe(k.name)).join('|')})`)
    return text.split(re).map((part, i) => {
      const k = hits.find((h) => h.name === part)
      return k ? <PlayerLink key={i} playerId={k.playerId} name={k.name} /> : <Fragment key={i}>{part}</Fragment>
    })
  }

  const plan = view?.pickPlan ?? null
  const kidOf = useMemo(() => new Map<string, PlanKid>((plan?.kids ?? []).map((k) => [k.playerId, k])), [plan])
  // Adjust re-cuts the lines with the same rules the engine uses, so what he sees is what draft day runs.
  const recut = useMemo(() => {
    if (!plan || !view) return []
    const picksHeld = plan.lines.map((l) => ({ overall: l.overall, round: l.round }))
    return planByPick({
      kids: plan.kids, picks: picksHeld,
      plan: { draftYear: view.draftYear, locked: [], boosted: [], dnd: [...struck], plan: 'bpa', delegated: false },
      needGroup: plan.needLine?.group ?? null,
      overrides: pickChoice,
    })
  }, [plan, view, struck, pickChoice])
  const upMove = view?.moves?.find((m) => m.kind === 'up')
  // The top-of-board lock is the card's first line now; the rest of the room's agenda is detail.
  const roomItems = (view?.items ?? []).filter((i) => !(plan && i.title === 'The top of our board'))

  async function addToList(id: string): Promise<void> {
    const r = await client.toggleWatching(id)
    if (r.type === 'watching') {
      setAdded((prev) => new Set(prev).add(id))
      toast(r.message ?? 'On your Watching list.', 'success')
    } else if (r.type === 'error') toast(r.message ?? 'Could not add him.', 'error')
  }

  if (loading) return <Notice kind="info">The scouts are pinning up the board…</Notice>
  if (!view) {
    return (
      <section className="stack">
        <Notice kind="info">The war room isn’t sitting. It convenes the week of the draft.</Notice>
        <button className="btn btn-ghost" onClick={() => nav.navigate('offseason')}>← Back</button>
      </section>
    )
  }

  return (
    <Backdrop scene="draft-war-room">
      <div className="stack" style={{ gap: 'var(--sp-4)', maxWidth: 980 }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--muted)' }}>
            {view.draftYear} Entry Draft · War Room
          </div>
          <h2 style={{ margin: '2px 0 4px', fontSize: 26, fontWeight: 800 }}>The final board</h2>
          <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
            <PlayerFace faceId={view.host.faceId} name={view.host.name} size={40} />
            <div className="stack" style={{ gap: 2 }}>
              <div style={{ fontSize: 13.5, fontStyle: 'italic' }}>“{view.opening}”</div>
              <div className="muted small">{view.host.name} · {view.host.title}</div>
            </div>
          </div>
          <div className="muted small" style={{ marginTop: 6 }}>Our picks: {view.picksLine}</div>
          <div className="muted small">{view.needsLine}</div>
        </div>

        {plan && (
          <div className="dp-card" data-testid="dp-card">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start', marginBottom: 6 }}>
              <PlayerFace faceId={view.host.faceId} name={view.host.name} size={36} />
              <div style={{ fontSize: 15, fontWeight: 800, paddingTop: 6 }}>{plan.headline}</div>
            </div>
            {mode === 'card' ? (
              <>
                {plan.lines.length === 0 && <div className="muted">No picks to plan for this year.</div>}
                {plan.lines.map((l, i) => (
                  <div key={l.overall} className="dp-line" style={{ animationDelay: `${i * 50}ms` }} data-testid="dp-line">
                    <div className="dp-line-label">{ordinal(l.overall)} <span className="muted">(round {l.round})</span></div>
                    <div className="dp-line-text">{linkNames(l.text)}</div>
                  </div>
                ))}
                {(plan.flagLine ?? plan.needLine) && (
                  <div className="dp-extra">“{linkNames((plan.flagLine ?? plan.needLine)!.text)}”</div>
                )}
                {plan.tradeUp && (
                  <div className="dp-extra row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span>“{linkNames(plan.tradeUp.text)}”</span>
                    {upMove && (
                      <button className="btn btn-sm" style={{ fontStyle: 'normal' }} title={upMove.detail}
                        onClick={() => nav.navigate('trades', { teamId: upMove.teamId, givePicks: upMove.givePicks.join(','), receivePicks: upMove.receivePicks.join(',') })}>
                        Make the call
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="muted small" style={{ marginBottom: 4 }}>
                  Click a name to put him first for that pick, or take best available. The × takes a name off our list.
                </div>
                {recut.map((l, i) => (
                  <div key={l.overall} className="dp-line" style={{ animationDelay: `${i * 40}ms` }} data-testid="dp-adjust-line">
                    <div className="dp-line-label">{ordinal(l.overall)} <span className="muted">(round {l.round})</span></div>
                    <div>
                      <div className="dp-line-text">
                        {l.kind === 'bpa'
                          ? <>Best player left on our list{l.targets.length > 0 ? <span className="muted"> (right now {l.targets.map((id) => lastName(kidOf.get(id)?.name ?? '')).join(', ')})</span> : null}</>
                          : <>{l.targets.map((id) => kidOf.get(id)?.name ?? '').join(', else ')}{l.kind === 'sleeper' ? <span className="muted"> (we wait for him)</span> : null}</>}
                      </div>
                      <div className="dp-adjust-names">
                        {[...new Set([...l.options, ...(plan.lines.find((x) => x.overall === l.overall)?.options ?? [])])].map((id) => {
                          const k = kidOf.get(id)
                          if (!k) return null
                          const isStruck = struck.has(id)
                          return (
                            <span key={id} className={`dp-name-chip${l.kind !== 'bpa' && l.targets[0] === id ? ' is-first' : ''}${isStruck ? ' is-struck' : ''}`}
                              role="button" tabIndex={0} title={`${k.name}: ${k.why}`}
                              onClick={() => { if (!isStruck) setPickChoice((p) => ({ ...p, [l.overall]: id })) }}
                              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !isStruck) setPickChoice((p) => ({ ...p, [l.overall]: id })) }}>
                              {lastName(k.name)} <span className="muted" style={{ fontSize: 10.5 }}>{k.position}</span>
                              <SourceChip source={k.source} name={k.sourceName} />
                              <button className="dp-strike" aria-label={isStruck ? `Put ${k.name} back on our list` : `Take ${k.name} off our list`}
                                title={isStruck ? 'Put him back on our list' : 'Not on our list'}
                                onClick={(e) => { e.stopPropagation(); setStruck((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n }) }}>
                                {isStruck ? '↺' : '×'}
                              </button>
                            </span>
                          )
                        })}
                        <button className={`dp-name-chip${l.kind === 'bpa' ? ' is-first' : ''}`} onClick={() => setPickChoice((p) => ({ ...p, [l.overall]: 'bpa' }))}>
                          Best available
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {plan.tradeUp && upMove && (
                  <div className="dp-extra">
                    <button className="btn btn-sm" title={upMove.detail}
                      onClick={() => nav.navigate('trades', { teamId: upMove.teamId, givePicks: upMove.givePicks.join(','), receivePicks: upMove.receivePicks.join(',') })}>
                      Trade up for {plan.tradeUp.name}: {upMove.detail}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="row" style={{ gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
          {mode === 'card' ? (
            <>
              <button className="btn btn-primary" disabled={busy} data-testid="dp-go" onClick={() => void resolve('submit')}>
                {busy ? 'Working…' : 'Go with the scouts\' plan'}
              </button>
              {plan && plan.lines.length > 0 && (
                <button className="btn" disabled={busy} data-testid="dp-adjust" onClick={() => setMode('adjust')}>Adjust the plan</button>
              )}
            </>
          ) : (
            <>
              <button className="btn btn-primary" disabled={busy} data-testid="dp-set" onClick={() => void resolve('submit')}>
                {busy ? 'Working…' : 'Set the plan for draft day'}
              </button>
              <button className="btn" disabled={busy} onClick={() => { setMode('card'); setPickChoice({}); setStruck(new Set()) }}>Back to the scouts' plan</button>
            </>
          )}
          <button className="btn btn-ghost" disabled={busy} onClick={() => setShowBoard((v) => !v)} data-testid="dp-board-toggle">
            {showBoard ? 'Hide the full board' : 'See the full board'}
          </button>
          {roomItems.length > 0 && (
            <button className="btn btn-ghost" disabled={busy} onClick={() => setShowRoom((v) => !v)}>
              {showRoom ? 'Close the discussion' : `Hear the room out (${roomItems.length})`}
            </button>
          )}
          <button className="btn btn-ghost" disabled={busy} onClick={() => void resolve('delegate')}>
            Let the head scout run it
          </button>
        </div>

        {showBoard && (
          <>
            <div className="tabs" style={{ marginBottom: 0 }}>
              <button className={`tab${boardTab === 'board' ? ' active' : ''}`} onClick={() => setBoardTab('board')}>The final board</button>
              {view.classList && (
                <button className={`tab${boardTab === 'class' ? ' active' : ''}`} onClick={() => setBoardTab('class')} data-testid="dp-class-tab">
                  Our {view.draftYear} class
                </button>
              )}
            </div>
            {boardTab === 'board' && (
        <div className="panel" style={{ padding: 'var(--sp-3)', overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>Ours</th><th>Public</th><th>Prospect</th><th>At our pick</th><th>{col('Club')}</th><th>What we have</th><th title="Where each of our scouts has him">Scouts</th><th />
              </tr>
            </thead>
            <tbody>
              {view.board.map((r, i) => {
                // Where the board skips the names that will be gone by our pick, say so (Max, 2026-12-21).
                const prev = view.board[i - 1]
                const skipped = prev && r.ourRank - prev.ourRank > 1 && prev.availability === 'gone' && r.availability !== 'gone'
                return (<Fragment key={r.playerId}>
                {skipped && (
                  <tr data-testid="pdm-gone-gap">
                    <td colSpan={8} className="muted small" style={{ fontStyle: 'italic', padding: '4px 8px' }}>
                      Our {prev.ourRank + 1 === r.ourRank - 1 ? `${prev.ourRank + 1}` : `${prev.ourRank + 1}–${r.ourRank - 1}`}: the public has them all ahead of our pick, so they will be gone
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="mono">{r.ourRank}</td>
                  <td className="mono muted">{r.consensusRank}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <PlayerLink playerId={r.playerId} name={r.name} /> <span className="muted">{r.position} · {r.age}</span>
                    <SourceChip source={kidOf.get(r.playerId)?.source} name={kidOf.get(r.playerId)?.sourceName} />
                  </td>
                  <td style={{ color: AVAIL[r.availability]?.color, whiteSpace: 'nowrap' }}>{AVAIL[r.availability]?.label}</td>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{r.club}</td>
                  <td style={{ color: r.seen ? 'var(--text)' : 'var(--muted)' }}>{r.evidence}</td>
                  <td><SpreadDots ranks={kidOf.get(r.playerId)?.spread ?? []} ours={r.ourRank} /></td>
                  <td>
                    {r.flag && (
                      <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--danger, #d8584f)', border: '1px solid currentColor', borderRadius: 4, padding: '0 5px' }}>
                        {FLAG[r.flag]}
                      </span>
                    )}
                  </td>
                </tr>
                </Fragment>)
              })}
            </tbody>
          </table>
        </div>

            )}
            {boardTab === 'class' && view.classList && (
              <ClassListPanel list={view.classList} added={added} onAdd={(id) => void addToList(id)} />
            )}
          </>
        )}

        {showRoom && roomItems.map((p) => (
          <div key={p.id} className="panel" style={{ padding: 'var(--sp-4)' }}>
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <PlayerFace faceId={p.speaker.faceId} name={p.speaker.name} size={44} />
              <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                <div className="row" style={{ gap: 6, alignItems: 'baseline' }}>
                  <span style={{ fontWeight: 700 }}>{p.speaker.name}</span>
                  <span className="muted" style={{ fontSize: 11.5 }}> · {p.speaker.title}</span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{linkNames(p.title)}</div>
                {(() => {
                  // Every kid this item is about, one click from his profile (Max, 2026-12-21).
                  const text = [p.title, ...p.intro, ...(p.replies ?? []).map((r) => r.text), ...(p.facts ?? []), ...p.options.map((o) => o.label)].join(' ')
                  const kids = named.filter((k) => text.includes(k.name) || new RegExp(`\\b${escapeRe(lastName(k.name))}\\b`).test(text))
                  return kids.length > 0 ? (
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', fontSize: 12 }} data-testid="pdm-item-players">
                      <span className="muted">Profile:</span>
                      {kids.map((k) => <PlayerLink key={k.playerId} playerId={k.playerId} name={k.name} />)}
                    </div>
                  ) : null
                })()}
                {p.intro.map((line, i) => (
                  <div key={i} style={{ fontSize: 13, lineHeight: 1.55, fontStyle: 'italic' }}>“{line}”</div>
                ))}
                {p.replies?.map((r, i) => (
                  <div key={`r${i}`} className="row" style={{ gap: 8, alignItems: 'flex-start', marginLeft: 4 }}>
                    <PlayerFace faceId={r.speaker.faceId} name={r.speaker.name} size={26} />
                    <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                      <span style={{ fontWeight: 700 }}>{r.speaker.name}</span>
                      <span className="muted"> · {r.speaker.title}: </span>
                      <span style={{ fontStyle: 'italic' }}>“{r.text}”</span>
                    </div>
                  </div>
                ))}
                {p.facts && p.facts.length > 0 && (
                  <ul style={{ margin: '2px 0 0', paddingLeft: 18 }}>
                    {p.facts.map((f, i) => <li key={i} style={{ fontSize: 12.5, lineHeight: 1.5 }}>{linkNames(f)}</li>)}
                  </ul>
                )}
                {p.options.length > 0 && (
                  <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', marginTop: 4 }}>
                    {p.options.map((o) => (
                      <button
                        key={o.id}
                        className={`btn btn-sm${picks[p.id] === o.id ? ' btn-primary' : ''}`}
                        disabled={busy}
                        title={o.detail}
                        onClick={() => setPicks((prev) => ({ ...prev, [p.id]: o.id }))}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
                {(() => {
                  const chosen = p.options.find((o) => o.id === picks[p.id])
                  return chosen ? <div className="muted" style={{ fontSize: 11.5 }}>→ {chosen.detail}</div> : null
                })()}
                {/* The AGM's pick swaps: "make the call" opens the trade builder with it loaded. */}
                {p.info && p.title === 'If we move' && view.moves && view.moves.length > 0 && (
                  <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', marginTop: 4 }}>
                    {view.moves.map((m) => (
                      <button
                        key={m.kind}
                        className="btn btn-sm"
                        title={m.detail}
                        onClick={() => nav.navigate('trades', { teamId: m.teamId, givePicks: m.givePicks.join(','), receivePicks: m.receivePicks.join(',') })}
                      >
                        Make the call: {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

      </div>
    </Backdrop>
  )
}

/** "Our {year} class": his names first, then the staff's, grouped by the pick each should be there at. */
function ClassListPanel(props: { list: ClassList; added: Set<string>; onAdd: (id: string) => void }): JSX.Element {
  const { list } = props
  const [goneOpen, setGoneOpen] = useState(false)
  const row = (k: ClassList['groups'][number]['kids'][number]): JSX.Element => (
    <tr key={k.playerId}>
      <td className="mono">{k.ourRank ?? '—'}</td>
      <td className="mono muted">{k.consensusRank}</td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <PlayerLink playerId={k.playerId} name={k.name} /> <span className="muted">{k.position}</span>
        <SourceChip source={k.source} name={k.sourceName} />
        {k.unseen && <span className="dp-chip bad" title="On your list, but none of our scouts has seen him">Unseen</span>}
      </td>
      <td className="muted">{k.why}</td>
    </tr>
  )
  return (
    <div className="panel" style={{ padding: 'var(--sp-3)' }} data-testid="dp-class-list">
      <div className="muted small" style={{ marginBottom: 8 }}>
        Your names first, then the staff's. Each kid sits under the last of our picks that should still get him.
      </div>
      {list.suggestions.length > 0 && (
        <div className="stack" style={{ gap: 4, marginBottom: 10 }}>
          {list.suggestions.map((sg) => (
            <div key={sg.playerId} className="row" style={{ gap: 8, alignItems: 'center', fontSize: 12.5 }}>
              <span>{sg.by.split(' ').slice(-1)[0]} wants <PlayerLink playerId={sg.playerId} name={sg.name} /> on it <span className="muted">({sg.why})</span></span>
              {props.added.has(sg.playerId)
                ? <span className="muted small">On your list</span>
                : <button className="btn btn-sm" onClick={() => props.onAdd(sg.playerId)}>Add to Watching</button>}
            </div>
          ))}
        </div>
      )}
      <table className="table" style={{ width: '100%', fontSize: 12.5 }}>
        <thead><tr><th>Ours</th><th>Public</th><th>Prospect</th><th>Why he's on it</th></tr></thead>
        <tbody>
          {list.groups.map((g) => (
            <Fragment key={g.label}>
              <tr><td colSpan={4} style={{ fontWeight: 800, paddingTop: 10 }}>{g.label}</td></tr>
              {g.kids.map(row)}
            </Fragment>
          ))}
          {list.gone.length > 0 && (
            <tr>
              <td colSpan={4}>
                <button className="btn btn-ghost btn-sm" onClick={() => setGoneOpen((v) => !v)}>
                  {goneOpen ? 'Hide' : 'Show'} {list.gone.length} gone before our first pick
                </button>
              </td>
            </tr>
          )}
          {goneOpen && list.gone.map(row)}
        </tbody>
      </table>
    </div>
  )
}
