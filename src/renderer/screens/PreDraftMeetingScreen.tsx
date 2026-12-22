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
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import type { PreDraftMeetingView } from '../../worker/protocol'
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
    const r = kind === 'submit' ? await client.submitPreDraftMeeting(picks) : await client.delegatePreDraftMeeting()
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

        <div className="panel" style={{ padding: 'var(--sp-3)', overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>Ours</th><th>Public</th><th>Prospect</th><th>At our pick</th><th>{col('Club')}</th><th>What we have</th><th />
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
                    <td colSpan={7} className="muted small" style={{ fontStyle: 'italic', padding: '4px 8px' }}>
                      Our {prev.ourRank + 1 === r.ourRank - 1 ? `${prev.ourRank + 1}` : `${prev.ourRank + 1}–${r.ourRank - 1}`}: the public has them all ahead of our pick, so they will be gone
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="mono">{r.ourRank}</td>
                  <td className="mono muted">{r.consensusRank}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <PlayerLink playerId={r.playerId} name={r.name} /> <span className="muted">{r.position} · {r.age}</span>
                  </td>
                  <td style={{ color: AVAIL[r.availability]?.color, whiteSpace: 'nowrap' }}>{AVAIL[r.availability]?.label}</td>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{r.club}</td>
                  <td style={{ color: r.seen ? 'var(--text)' : 'var(--muted)' }}>{r.evidence}</td>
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

        {view.items.map((p) => (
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

        <div className="row" style={{ gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" disabled={busy} onClick={() => void resolve('submit')}>
            {busy ? 'Working…' : 'Set the plan for draft day'}
          </button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => void resolve('delegate')}>
            Let the head scout run it
          </button>
        </div>
      </div>
    </Backdrop>
  )
}
