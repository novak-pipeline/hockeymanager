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
 * plan" (choose a name per pick, or best available; strike a name).
 *
 * One screen, four pages of the same wall: the plan, the arguments (one kid at a
 * time, on the page every meeting uses), the final board and the class list.
 * Each scrolls inside itself; the page never does. Where he was, and what he has
 * answered, lives outside the component: a trip to a profile comes back to it.
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PreDraftMeetingView } from '../../worker/protocol'
import { planByPick, type ClassList, type PlanKid } from '../../engine/career/preDraftMeeting'
import { lastNameOf } from '../../engine/career/meetingTakes'
import { SourceChip, SpreadDots, ordinal } from './draftPlanParts'
import { PlayerFace } from '../components/PlayerFace'
import { PlayerLink } from '../components/NavContext'
import { Notice } from '../components/ui'
import { useNav } from '../components/NavContext'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast } from '../components/store'
import { col } from '../i18n/columns'
import { getScene } from '../lib/mods'
import { MeetingQuestion, PayoffCard, PlainItem, RankRuler } from '../components/meeting'

const AVAIL: Record<string, { label: string; color: string }> = {
  gone: { label: 'Likely gone', color: 'var(--muted)' },
  coinflip: { label: 'Coin flip', color: 'var(--warning, #d9a441)' },
  there: { label: 'Should be there', color: 'var(--success)' },
}
const FLAG: Record<string, string> = { character: 'Character', medical: 'Medical', unseen: 'Unseen' }

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const lastName = lastNameOf

type Page = 'plan' | 'room' | 'board' | 'class'
interface Moment { key: string; page: Page; at: number; picks: Record<string, string>; stake: Record<string, string>; pressed: Record<string, string>; adjust: boolean; pickChoice: Record<number, string>; struck: Set<string> }
const fresh = (key: string): Moment => ({ key, page: 'plan', at: 0, picks: {}, stake: {}, pressed: {}, adjust: false, pickChoice: {}, struck: new Set() })
let moment = fresh('')

export function PreDraftMeetingScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [view, setView] = useState<PreDraftMeetingView | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [, redraw] = useState(0)
  const [art, setArt] = useState<string | null>(null)
  const change = (part: Partial<Moment>): void => { Object.assign(moment, part); redraw((n) => n + 1) }
  const { pickChoice, struck } = moment
  const mode = moment.adjust ? 'adjust' : 'card'
  const [added, setAdded] = useState<Set<string>>(new Set())

  useEffect(() => {
    let alive = true
    void getScene('draft-war-room').then((url) => { if (alive) setArt(url) })
    void client.getPreDraftMeeting().then((r) => {
      if (!alive) return
      setLoading(false)
      if (r.type === 'preDraftMeeting' && r.preDraftMeeting) {
        const key = `${r.preDraftMeeting.draftYear}:${r.preDraftMeeting.items.map((i) => i.title).join('|')}`
        if (moment.key !== key) moment = fresh(key)
        setView(r.preDraftMeeting)
      }
    })
    return () => { alive = false }
  }, [client])

  async function resolve(kind: 'submit' | 'delegate'): Promise<void> {
    if (busy) return
    setBusy(true)
    // The card's Adjust rides along with the room's calls: pick:<overall> and strike:<playerId>.
    const choices: Record<string, string> = { ...moment.picks }
    if (mode === 'adjust') {
      for (const [o, v] of Object.entries(pickChoice)) choices[`pick:${o}`] = v
      for (const id of struck) choices[`strike:${id}`] = '1'
    }
    const r = kind === 'submit' ? await client.submitPreDraftMeeting(choices) : await client.delegatePreDraftMeeting()
    setBusy(false)
    if (r.type === 'preDraftMeetingResult') {
      toast(r.summary, 'success')
      moment = fresh('')
      bumpRefresh()
      nav.navigate('offseason')
    } else if (r.type === 'error') {
      toast(r.message ?? 'Could not close the war room.', 'error')
    }
  }

  // Names in the room's lines link to the kids' profiles.
  const named = view?.named ?? view?.board.map((r) => ({ playerId: r.playerId, name: r.name })) ?? []
  /** `short`: the kids this line is about, whose surnames alone are links too. */
  const linkNames = (text: string, short: ReadonlyArray<{ playerId: string; name: string }> = []): ReactNode => {
    const hits = [...named, ...short.map((k) => ({ playerId: k.playerId, name: lastName(k.name) }))].filter((k) => k.name && text.includes(k.name)).sort((a, b) => b.name.length - a.name.length)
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

  const arguedItems = roomItems.filter((i) => i.options.length > 1)
  const notes = roomItems.filter((i) => i.options.length <= 1)
  const roomPages = arguedItems.length + (notes.length > 0 ? 1 : 0)
  const at = Math.min(moment.at, Math.max(0, roomPages - 1))
  const item = arguedItems[at]
  const ask = item && view.asks?.find((a) => a.id === item.id)
  const settled = arguedItems.filter((i) => moment.picks[i.id]).length
  const picked = ask?.options.find((o) => o.id === moment.picks[ask.id])
  const pressed = ask && moment.pressed[ask.id]
  const nextIn = (): void => { if (at + 1 < roomPages) change({ at: at + 1 }); else change({ page: 'plan' }) }
  const page = (id: Page, label: string, testid?: string): JSX.Element => (
    <button key={id} role="tab" aria-selected={moment.page === id} className={`tab${moment.page === id ? ' active' : ''}`} {...(testid ? { 'data-testid': testid } : {})} onClick={() => change({ page: id })}>{label}</button>
  )

  return (
    <section className="sm" style={art ? { backgroundImage: `linear-gradient(180deg, rgba(8,11,18,0.8), rgba(8,11,18,0.93)), url(${art})` } : undefined}>
      <header className="sm-top">
        <div className="sm-title"><b>War room</b><span>{view.draftYear} entry draft</span></div>
        <div className="sm-open"><PlayerFace faceId={view.host.faceId} name={view.host.name} size={26} /><span>{view.opening}</span></div>
        <button className="btn btn-sm" disabled={busy} title={`${view.host.name} sets the plan the way he thinks best`} onClick={() => void resolve('delegate')}>Let the head scout run it</button>
      </header>
      <div className="wr-bar">
        <div className="tabs" role="tablist">
          {page('plan', 'The plan')}
          {roomPages > 0 && page('room', `The arguments (${settled} of ${arguedItems.length} settled)`, 'dp-room')}
          {page('board', 'The final board', 'dp-board-toggle')}
          {view.classList && page('class', `Our ${view.draftYear} class`, 'dp-class-tab')}
        </div>
        <span className="muted small">Our picks: {view.picksLine}</span>
        {mode === 'card' ? (
          <>
            {plan && plan.lines.length > 0 && <button className="btn" disabled={busy} data-testid="dp-adjust" onClick={() => change({ adjust: true, page: 'plan' })}>Adjust the plan</button>}
            <button className="btn btn-primary" disabled={busy} data-testid="dp-go" onClick={() => void resolve('submit')}>{busy ? 'Working…' : settled > 0 ? 'Go with this plan' : 'Go with the scouts\' plan'}</button>
          </>
        ) : (
          <>
            <button className="btn" disabled={busy} onClick={() => change({ adjust: false, pickChoice: {}, struck: new Set() })}>Back to the scouts' plan</button>
            <button className="btn btn-primary" disabled={busy} data-testid="dp-set" onClick={() => void resolve('submit')}>{busy ? 'Working…' : 'Set the plan for draft day'}</button>
          </>
        )}
      </div>

      {moment.page === 'plan' && (
        <div className="sm-panel wr-page wr-plan">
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
                    <div className="dp-line-text">{linkNames(l.text, [...new Set([...l.targets, ...l.options])].flatMap((id) => kidOf.get(id) ?? []))}</div>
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
                              onClick={() => { if (!isStruck) change({ pickChoice: { ...pickChoice, [l.overall]: id } }) }}
                              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !isStruck) change({ pickChoice: { ...pickChoice, [l.overall]: id } }) }}>
                              {lastName(k.name)} <span className="muted" style={{ fontSize: 10.5 }}>{k.position}</span>
                              <SourceChip source={k.source} name={k.sourceName} />
                              <button className="dp-strike" aria-label={isStruck ? `Put ${k.name} back on our list` : `Take ${k.name} off our list`}
                                title={isStruck ? 'Put him back on our list' : 'Not on our list'}
                                onClick={(e) => { e.stopPropagation(); const n = new Set(struck); if (!n.delete(id)) n.add(id); change({ struck: n }) }}>
                                {isStruck ? '↺' : '×'}
                              </button>
                            </span>
                          )
                        })}
                        <button className={`dp-name-chip${l.kind === 'bpa' ? ' is-first' : ''}`} onClick={() => change({ pickChoice: { ...pickChoice, [l.overall]: 'bpa' } })}>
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
          {plan && <PlanKids lines={mode === 'card' ? plan.lines : recut} kidOf={kidOf} />}
          {!plan && <div className="muted">No plan on the wall this year. The arguments and the board are on the other pages.</div>}
          <div className="muted small" style={{ marginTop: 10 }}>{view.needsLine}</div>
        </div>
      )}
      {moment.page === 'room' && (ask ? (
        <MeetingQuestion
          key={`${ask.id}${picked ? ':done' : ''}`}
          title={ask.title}
          why={ask.why}
          men={ask.men}
          {...(ask.ranks ? { graphic: <RankRuler ranks={ask.ranks} /> } : {})}
          sides={ask.sides}
          takes={ask.takes}
          options={ask.options}
          people={view.people ?? []}
          start={moment.stake[ask.id]}
          onSelect={(id) => { moment.stake[ask.id] = id }}
          done={picked ? { title: picked.label, text: `${picked.result}.` } : undefined}
          pressed={pressed ? { speakerId: pressed, text: ask.more[pressed] ?? '' } : undefined}
          reactions={picked ? ask.after[picked.id] : undefined}
          busy={busy}
          nextLabel={at + 1 < roomPages ? 'Next one' : 'Back to the plan'}
          onAnswer={(id) => change({ picks: { ...moment.picks, [ask.id]: id } })}
          onPress={(who) => change({ pressed: { ...moment.pressed, [ask.id]: who } })}
          onNext={nextIn}
          onUndo={() => { const n = { ...moment.picks }; delete n[ask.id]; change({ picks: n }) }}
        />
      ) : item ? (
        <PlainItem key={item.id} p={item} link={linkNames} busy={busy} start={moment.stake[item.id] ?? moment.picks[item.id]} onSelect={(id) => { moment.stake[item.id] = id }} onPick={(id) => { moment.picks[item.id] = id; nextIn() }} />
      ) : (
        <div className="sm-back">
          <div className="sm-back-cards">
            {notes.map((p) => (
              <PayoffCard key={p.id} title={p.title} said={p.intro.map((text) => ({ name: p.speaker.name, text }))}>
                {(p.facts ?? []).map((f, i) => <div key={i}>{linkNames(f)}</div>)}
                {p.title === 'If we move' && view.moves?.map((m) => (
                  <button key={m.kind} className="btn btn-sm" style={{ margin: '6px 6px 0 0' }} title={m.detail}
                    onClick={() => nav.navigate('trades', { teamId: m.teamId, givePicks: m.givePicks.join(','), receivePicks: m.receivePicks.join(',') })}>
                    {m.label}
                  </button>
                ))}
              </PayoffCard>
            ))}
          </div>
          <button className="btn btn-primary" onClick={() => change({ page: 'plan' })}>Back to the plan</button>
        </div>
      ))}
      {moment.page === 'room' && roomPages > 1 && (
        <div className="wr-steps" role="tablist" aria-label="Arguments">
          {[...arguedItems.map((i) => ({ id: i.id, label: view.asks?.find((a) => a.id === i.id)?.title ?? i.title })), ...(notes.length > 0 ? [{ id: 'notes', label: 'For your information' }] : [])].map((x, i) => (
            <button key={x.id} role="tab" aria-selected={i === at} className={`${i === at ? 'is-on' : ''}${moment.picks[x.id] ? ' is-done' : ''}`} onClick={() => change({ at: i })}>{x.label}</button>
          ))}
        </div>
      )}
      {moment.page === 'board' && (
        <div className="wr-page">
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
                  <td style={{ color: r.seen ? 'var(--text)' : 'var(--muted)', whiteSpace: 'normal', fontSize: 11.5, lineHeight: 1.3 }}>{r.evidence}</td>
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
        </div>
      )}
      {moment.page === 'class' && view.classList && <div className="wr-page"><ClassListPanel list={view.classList} added={added} onAdd={(id) => void addToList(id)} /></div>}
    </section>
  )
}

/** The kids behind the names on the card, under the pick each is expected at: where we and the public have him, and why. */
function PlanKids(props: { lines: ReadonlyArray<{ overall: number; targets: string[]; options: string[] }>; kidOf: ReadonlyMap<string, PlanKid> }): JSX.Element | null {
  const picks = props.lines.map((l) => ({ overall: l.overall, kids: (l.targets.length > 0 ? l.targets : l.options).slice(0, 3).flatMap((id) => props.kidOf.get(id) ?? []) })).filter((l) => l.kids.length > 0)
  if (picks.length === 0) return null
  return (
    <div className="dp-kids" data-testid="dp-kids">
      {picks.map((l) => (
        <div key={l.overall} className="dp-kids-pick">
          <h4>{ordinal(l.overall)}</h4>
          {l.kids.map((k) => (
            <div key={k.playerId} className="dp-kid">
              <div><PlayerLink playerId={k.playerId} name={k.name} /> <span className="muted">{k.position}</span></div>
              <div className="dp-kid-ranks">Ours {k.ourRank}, public {k.consensusRank}<SpreadDots ranks={k.spread ?? []} ours={k.ourRank} /></div>
              {(k.why || !k.seen) && <div className="dp-kid-why">{k.seen ? k.why.charAt(0).toUpperCase() + k.why.slice(1) : 'None of our scouts has seen him'}</div>}
            </div>
          ))}
        </div>
      ))}
    </div>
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
