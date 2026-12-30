/**
 * The negotiation room — a stateful, multi-round contract table.
 *
 * Left: the conversation — the agent's opening position, then every round of
 * offer → response. Middle: the offer, year by year, with every term the rules
 * allow on this kind of deal and nothing else. Right: where the offer lands
 * (his demand, the agent's read, the live read in words), what it does to your
 * books for five seasons, and real comparable deals in this save.
 *
 * The screen never decides anything. The live read and the rule checks come from
 * the engine (`readNegotiationOffer`), so what it says is what the table does.
 *
 * Artwork slot: assets/scenes/negotiation-room.png (CSS fallback otherwise).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ContractOffer, NegotiationOfferRead, NegotiationView } from '../../worker/protocol'
import type { ContractPayYear } from '../../domain/player'
import { Backdrop } from './BoardMeetingScreen'
import { PlayerFace } from '../components/PlayerFace'
import { MindBody } from '../components/MindPanel'
import { t } from '../i18n'
import { useNav } from '../components/NavContext'
import { Notice } from '../components/ui'
import { fmtMoney } from '../components/format'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast, useUiStore } from '../components/store'
import { aavOf, openingOffer, shapedStructure, shapeOf, type StructureShape } from '../../engine/league/contractStructure'
import { col } from '../i18n/columns'

const CARD: React.CSSProperties = {
  background: 'linear-gradient(135deg, rgba(233,242,248,0.06), rgba(159,196,221,0.015)), rgba(9,14,23,0.92)',
  border: '1px solid rgba(233,242,248,0.17)',
  borderRadius: 8,
  padding: '10px 14px',
}

const LABEL: React.CSSProperties = { fontFamily: 'var(--display)', fontSize: 11, fontWeight: 600, lineHeight: 1.2, letterSpacing: 0, textTransform: 'uppercase', color: 'var(--rs-frost)' }

const TEMP_META: Record<NegotiationView['temperature'], { label: string; color: string }> = {
  warm: { label: 'Warm: talks are constructive', color: 'var(--success, #4caf7d)' },
  guarded: { label: 'Guarded: he is listening', color: 'var(--accent2, #d8b34c)' },
  testy: { label: 'Testy: patience is thinning', color: '#e08a3c' },
  hostile: { label: 'Hostile: one bad number from done', color: 'var(--danger, #e05555)' },
}

/** Colour for the persistent GM↔agent standing badge. */
const STANDING_COLOR: Record<string, string> = {
  Trusted: 'var(--success, #4caf7d)',
  Cordial: '#6fae5f',
  Neutral: 'var(--muted)',
  Wary: '#e08a3c',
  Burned: 'var(--danger, #e05555)',
}

const VERDICT_CHIP: Record<string, { label: string; color: string }> = {
  accept: { label: 'DEAL', color: 'var(--success, #4caf7d)' },
  close: { label: 'COUNTERED', color: 'var(--accent2, #d8b34c)' },
  reject: { label: 'REJECTED', color: 'var(--danger, #e05555)' },
  walk: { label: 'TALKS OFF', color: 'var(--danger, #e05555)' },
}

const BAND_COLOR: Record<NegotiationOfferRead['band'], string> = {
  yes: 'var(--success, #4caf7d)',
  close: 'var(--accent2, #d8b34c)',
  short: '#e08a3c',
  far: 'var(--danger, #e05555)',
}

const KIND_LABEL: Record<NegotiationView['kind'], string> = {
  resign: 're-signing', extension: 'extension', freeAgent: 'free agent', entryLevel: 'entry-level',
}

/** A dollar field shown in millions, because nobody reads seven digits. */
function MoneyField(props: { value: number; onChange: (dollars: number) => void; step?: number; width?: number; disabled?: boolean; label?: string }): JSX.Element {
  const { value, onChange, step = 0.05, width = 86, disabled, label } = props
  return (
    <input
      className="input" type="number" step={step} min={0} disabled={disabled} aria-label={label}
      value={Number((value / 1e6).toFixed(3))}
      onChange={(e) => onChange(Math.round((parseFloat(e.target.value) || 0) * 40) * 25_000)}
      style={{ width, padding: '3px 6px', fontSize: 12.5, textAlign: 'right' }}
    />
  )
}

export function NegotiationScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const playerId = nav.params.playerId

  const [view, setView] = useState<NegotiationView | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  // The offer on the table (builder state).
  const [pay, setPay] = useState<ContractPayYear[]>([])
  const [salary, setSalary] = useState(0) // entry-level cap hit
  const [years, setYears] = useState(3)
  const [bonusPct, setBonusPct] = useState(0)
  const [clause, setClause] = useState<'none' | 'modified' | 'full'>('none')
  const [listSize, setListSize] = useState(10)
  const [twoWay, setTwoWay] = useState(false)
  const [minorSalary, setMinorSalary] = useState(0)
  const [perfBonus, setPerfBonus] = useState(0)
  const [read, setRead] = useState<NegotiationOfferRead | null>(null)

  const elc = view?.kind === 'entryLevel'
  const aav = elc ? salary : aavOf(pay)

  const seedBuilder = useCallback((v: NegotiationView) => {
    // Open ~8% under the ask: a starting position, not a surrender. A first
    // contract opens at his ask; the range is too small to haggle.
    const entry = v.kind === 'entryLevel'
    const open = openingOffer(v.askSalary, v.limits?.minSalary ?? 0, entry)
    // Everything but the money starts where his camp asked: the clause he wants
    // (when he can have one) and the signing bonus. Until 2026-12-20 the
    // builder opened with no clause and no bonus, so tabling his full asking
    // salary and term was refused for terms the GM never chose to drop
    // (docs/CONTRACTS-AUDIT.md). Take them out yourself if you won't give them.
    const clauseOk = !entry && (v.limits?.clauseAllowed ?? false)
    const bonus = v.askBonusPct
    setYears(v.askYears)
    setBonusPct(bonus)
    setClause(clauseOk ? v.askClause : 'none')
    setListSize(10)
    setTwoWay(v.askTwoWay ?? false)
    setMinorSalary(v.askMinorSalary ?? Math.round((open * 0.2) / 5_000) * 5_000)
    setPerfBonus(v.askPerfBonus ?? 0)
    setSalary(open)
    setPay(shapedStructure(open, v.askYears, 'flat', entry ? 0 : bonus))
  }, [])

  useEffect(() => {
    let alive = true
    if (!playerId) { setLoading(false); return }
    void client.startNegotiation(playerId).then((r) => {
      if (!alive) return
      setLoading(false)
      if (r.type === 'negotiation' && r.negotiation) {
        setView(r.negotiation)
        seedBuilder(r.negotiation)
      } else if (r.type === 'error') {
        setNote(r.message)
      }
    })
    return () => { alive = false }
  }, [client, playerId, seedBuilder])

  // A day went by with the talks open: read the table again, or it goes on saying the offer is with a man who has
  // already signed. The builder keeps the numbers he was working on.
  const version = useUiStore((s) => s.version)
  const seenVersion = useRef(version)
  useEffect(() => {
    if (!playerId || seenVersion.current === version) return
    seenVersion.current = version
    let alive = true
    void client.getNegotiation(playerId).then((r) => {
      if (alive && r.type === 'negotiation' && r.negotiation) setView(r.negotiation)
    })
    return () => { alive = false }
  }, [client, playerId, version])

  const offer = useMemo<ContractOffer | null>(() => {
    if (!view) return null
    if (elc) {
      return { salary, years, signingBonusPct: bonusPct, clause: 'none', twoWay: true, perfBonus, minorSalary }
    }
    return {
      salary: aav, years: pay.length, signingBonusPct: bonusPct, clause, twoWay,
      payYears: pay,
      ...(clause === 'modified' ? { noTradeListSize: listSize } : {}),
      ...(twoWay ? { minorSalary } : {}),
    }
  }, [view, elc, salary, years, bonusPct, perfBonus, minorSalary, aav, pay, clause, twoWay, listSize])

  // The live read: the engine's word on this offer, a beat after the last edit.
  const open = view?.status === 'open'
  useEffect(() => {
    if (!playerId || !offer || !open) return
    let alive = true
    const t = setTimeout(() => {
      void client.readNegotiationOffer(playerId, offer).then((r) => {
        if (alive && r.type === 'negotiationOfferRead') setRead(r.read)
      })
    }, 160)
    return () => { alive = false; clearTimeout(t) }
  }, [client, playerId, offer, open, view?.rounds.length, view?.rolePitch])

  /** Reshape from the top-level dials. Editing a cell by hand is the other way in. */
  function reshape(nextAav: number, nextYears: number, shape: StructureShape, nextBonus: number): void {
    setYears(nextYears)
    setBonusPct(nextBonus)
    setPay(shapedStructure(nextAav, nextYears, shape, nextBonus))
  }

  function editYear(i: number, part: keyof ContractPayYear, dollars: number): void {
    setPay((rows) => rows.map((r, k) => (k === i ? { ...r, [part]: dollars } : r)))
  }

  async function tableOffer(): Promise<void> {
    if (!playerId || !view || busy || !offer) return
    setBusy(true)
    const r = await client.submitNegotiationOffer(playerId, offer)
    setBusy(false)
    if (r.type === 'error') { toast(r.message, 'error'); return }
    if (r.type === 'negotiation') {
      if (r.negotiation) setView(r.negotiation)
      if (r.message) setNote(r.message)
      if (r.signed) {
        toast(r.message ?? 'Signed.', 'success')
        bumpRefresh()
      }
    }
  }

  /** Pull an offer that is out with a free agent: the cap room comes back and the talks stay open. */
  async function pullOffer(): Promise<void> {
    if (!playerId || !view || busy) return
    setBusy(true)
    const r = await client.withdrawFaOffer(playerId)
    const again = await client.startNegotiation(playerId)
    setBusy(false)
    if (r.type === 'error') { toast(r.message, 'error'); return }
    if (r.type === 'faOfferResult') { setNote(r.message); toast(r.message, r.ok ? 'success' : 'error') }
    if (again.type === 'negotiation' && again.negotiation) setView(again.negotiation)
    bumpRefresh()
  }

  /** Meet the salary his agent named after a rival's offer: same term, his number. */
  async function meetPrice(price: number, term: number): Promise<void> {
    if (!playerId || !view || busy) return
    setBusy(true)
    const r = await client.submitNegotiationOffer(playerId, {
      salary: price, years: term, signingBonusPct: bonusPct, clause, twoWay,
      ...(clause === 'modified' ? { noTradeListSize: listSize } : {}),
      ...(twoWay ? { minorSalary } : {}),
    })
    setBusy(false)
    if (r.type === 'error') { toast(r.message, 'error'); return }
    if (r.type === 'negotiation') {
      if (r.negotiation) setView(r.negotiation)
      if (r.message) setNote(r.message)
      if (r.signed) {
        toast(r.message ?? 'Signed.', 'success')
        bumpRefresh()
      }
    }
  }

  /** The routine ones are the AGM's if you want them to be. */
  async function delegate(): Promise<void> {
    if (!playerId || !view || busy) return
    setBusy(true)
    const r = await client.delegateNegotiation(playerId)
    setBusy(false)
    if (r.type === 'error') { toast(r.message, 'error'); return }
    if (r.type === 'negotiation') {
      if (r.negotiation) setView(r.negotiation)
      if (r.message) setNote(r.message)
      if (r.signed) {
        toast(r.message ?? 'Signed.', 'success')
        bumpRefresh()
      }
    }
  }

  /** E1: tell his camp what he is here to do — before he signs, not after. */
  async function promiseRole(pitch: NonNullable<NegotiationView['rolePitch']>): Promise<void> {
    if (!playerId || !view || busy) return
    setBusy(true)
    const r = await client.setNegotiationRole(playerId, pitch)
    setBusy(false)
    if (r.type === 'error') { toast(r.message, 'error'); return }
    if (r.type === 'negotiation') {
      if (r.negotiation) setView(r.negotiation)
      if (r.message) setNote(r.message)
    }
  }

  /** Tell his camp the club will add a real player. */
  async function promiseHelp(on: boolean): Promise<void> {
    if (!playerId || !view || busy) return
    setBusy(true)
    const r = await client.setNegotiationHelp(playerId, on)
    setBusy(false)
    if (r.type === 'error') { toast(r.message, 'error'); return }
    if (r.type === 'negotiation') {
      if (r.negotiation) setView(r.negotiation)
      if (r.message) setNote(r.message)
    }
  }

  if (loading) return <Notice kind="info">Setting up the meeting…</Notice>
  if (!playerId || !view) {
    return (
      <section className="stack">
        <Notice kind="info">{note ?? 'No contract talks are open here. Open one from the re-sign list or the free-agent market.'}</Notice>
        <button className="btn btn-ghost" onClick={() => nav.goBack()}>← Back</button>
      </section>
    )
  }

  const temp = TEMP_META[view.temperature]
  const done = view.status !== 'open'
  const limits = view.limits
  const shape = shapeOf(pay)
  const replacing = view.kind === 'resign' ? view.currentSalary : 0
  const problems = read?.problems ?? []
  const startsAt = view.capStartsAt ?? 0
  const dealYears = elc ? years : pay.length

  return (
    <section style={{ height: '100%' }}>
      <Backdrop scene="negotiation-room">
        {/* header: who's across the table */}
        <div className="row-between" style={{ alignItems: 'flex-start', marginBottom: 'var(--sp-3)' }}>
          <div className="row" style={{ gap: 12, alignItems: 'center' }}>
            <PlayerFace faceId={view.player.faceId} name={view.player.name} size={54} />
            <div>
              <div style={LABEL}>
                Contract talks · {KIND_LABEL[view.kind]}{view.statusLine ? ` · ${view.statusLine}` : ` · ${view.rightsLabel}`}
              </div>
              <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--display)', fontSize: 21.5, fontWeight: 800 }}>{view.player.name}</h2>
              <div className="muted" style={{ fontSize: 12 }}>
                {view.player.position} · {view.player.age}{view.kind !== 'entryLevel' ? ` · currently ${view.currentSalary > 0 ? fmtMoney(view.currentSalary) : 'unsigned'}` : ''} · rep&apos;d by <b>{view.agentName}</b> <span style={{ fontStyle: 'italic' }}>({view.agentStyle})</span>
              </div>
              {view.agentStanding && (view.agentStanding !== 'Neutral' || (view.agentDeals ?? 0) > 0) && (
                <div style={{ fontSize: 11.5, marginTop: 4, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      padding: '1px 7px',
                      borderRadius: 999,
                      border: `1px solid ${STANDING_COLOR[view.agentStanding]}`,
                      color: STANDING_COLOR[view.agentStanding],
                    }}
                  >
                    {view.agentStanding}
                  </span>
                  {view.agentRapportNote && <span className="muted">{view.agentRapportNote}</span>}
                </div>
              )}
            </div>
          </div>
          <button className="btn btn-ghost" onClick={() => nav.goBack()}>← Leave the room</button>
        </div>

        {/* his status and what he values, stated plainly */}
        {(view.statusDetail || view.values || view.mind) && (
          <div style={{ ...CARD, marginBottom: 'var(--sp-3)', display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '1 1 340px', minWidth: 0 }}>
              <div style={LABEL}>His status</div>
              <div style={{ fontSize: 13, marginTop: 3, lineHeight: 1.45 }}><b>{view.statusLine}.</b> {view.statusDetail}</div>
            </div>
            {view.mind && <div style={{ flex: '2 1 620px', minWidth: 0 }}><MindBody mind={view.mind} playerId={playerId} /></div>}
            {!view.mind && view.values && (
              <div style={{ flex: '1 1 340px', minWidth: 0 }}>
                <div style={LABEL}>What he values</div>
                <div className="row" style={{ gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                  {view.values.map((v) => (
                    <span key={v.key} className={`chip${v.weight === 'Comes first' ? ' chip-accent' : ''}`} style={{ fontSize: 11 }} title={v.weight}>
                      {v.label}{v.weight === 'Comes first' ? ' · first' : v.weight === 'Least' ? ' · least' : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* E2: an extension spends NEXT season's cap, so say so before he offers. */}
        {view.kind === 'extension' && view.extensionNote && (
          <div className="notice notice-info" style={{ marginBottom: 'var(--sp-3)' }}>
            {view.extensionNote}
            {view.nextSeasonCapRoom !== undefined && (
              <> <b>{fmtMoney(view.nextSeasonCapRoom)}</b> of room is uncommitted next season.</>
            )}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 'var(--sp-3)', alignItems: 'start' }}>
          {/* ── the conversation ── */}
          <div className="stack" style={{ gap: 'var(--sp-2)', minWidth: 0, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <div style={{ ...CARD }}>
              <div style={{ ...LABEL, marginBottom: 6 }}>{view.agentName} opens</div>
              {view.openingLines.map((l, i) => (
                <p key={i} style={{ margin: '4px 0', fontSize: 13.5, lineHeight: 1.55 }}>{l}</p>
              ))}
            </div>

            {view.rounds.map((r, i) => {
              const waiting = !r.aside && i === view.rounds.map((x) => !x.aside).lastIndexOf(true) && !!view.awaiting && view.status === 'open'
              const chip = waiting
                ? { label: view.awaiting?.price ? 'HIS AGENT CAME BACK' : 'WITH THE PLAYER', color: 'var(--accent2, #d8b34c)' }
                : VERDICT_CHIP[r.verdict] ?? VERDICT_CHIP.reject
              const round = view.rounds.slice(0, i + 1).filter((x) => !x.aside).length
              return (
                <div key={i} style={{ ...CARD }}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <div style={LABEL}>
                      {r.aside ? 'You told him his role here' : (
                        <>
                          Round {round}: you offered {fmtMoney(r.offerSalary)} × {r.offerYears}
                          {r.offerBonusPct > 0 ? `, ${r.offerBonusPct}% signing bonus` : ''}
                          {r.offerClause !== 'none' ? `, ${r.offerClause === 'full' ? 'no-move' : 'limited no-trade'}` : ''}
                        </>
                      )}
                    </div>
                    {!r.aside && <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, color: chip.color }}>{chip.label}</span>}
                  </div>
                  {r.agentLines.map((l, j) => (
                    <p key={j} style={{ margin: '4px 0', fontSize: 13.5, lineHeight: 1.55, ...(l.startsWith('(') ? { color: 'var(--muted)', fontStyle: 'italic', fontSize: 12.5 } : {}) }}>{l}</p>
                  ))}
                </div>
              )
            })}

            {!done && view.awaiting && (
              <div style={{ ...CARD, borderColor: 'var(--accent2, #d8b34c)' }}>
                <div style={{ ...LABEL, marginBottom: 6 }}>{view.awaiting.price ? 'His agent came back' : 'Your offer is with the player'}</div>
                <p style={{ margin: '4px 0', fontSize: 13.5, lineHeight: 1.55 }}>
                  {view.awaiting.price
                    ? `${view.awaiting.rivalAbbr ?? 'A rival'} is ahead of your ${fmtMoney(view.awaiting.salary)} × ${view.awaiting.years}. ${fmtMoney(view.awaiting.price)} a season on the same term signs him. That holds until ${view.awaiting.answerBy}.`
                    : `${fmtMoney(view.awaiting.salary)} × ${view.awaiting.years} is in front of ${view.player.name}. ${
                        view.awaiting.rivals === 0
                          ? 'No other club has made him an offer yet.'
                          : view.awaiting.rivals === 1
                            ? 'One other club has an offer in.'
                            : `${view.awaiting.rivals} other clubs have offers in.`
                      } His answer is due by ${view.awaiting.answerBy}.`}
                </p>
                <div className="muted" style={{ fontSize: 11.5, marginBottom: 8, lineHeight: 1.5 }}>
                  Raise it with the offer builder, or pull it. Its cap hit stays reserved until he answers.
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {view.awaiting.price ? (
                    <button
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void meetPrice(view.awaiting!.price!, view.awaiting!.years)}
                    >
                      Offer {fmtMoney(view.awaiting.price)} × {view.awaiting.years}
                    </button>
                  ) : null}
                  <button className="btn btn-ghost" disabled={busy} onClick={() => void pullOffer()}>Pull the offer</button>
                </div>
              </div>
            )}

            {done && (
              <div style={{ ...CARD, borderColor: view.status === 'signed' ? 'var(--success, #4caf7d)' : 'var(--danger, #e05555)' }}>
                <b>
                  {view.status === 'signed'
                    ? `Deal. ${view.player.name} signs.`
                    : view.status === 'paused'
                      ? view.pausedNote ?? 'Talks are paused.'
                      : `${view.player.name}'s camp has walked away.`}
                </b>
              </div>
            )}

            {/* ── E1: the role conversation, held BEFORE he signs ── */}
            {!done && view.roleOptions && view.roleOptions.length > 0 && (
              <div style={{ ...CARD }}>
                <div style={{ ...LABEL, marginBottom: 6 }}>What is he here to do?</div>
                <div className="muted" style={{ fontSize: 11.5, marginBottom: 8, lineHeight: 1.5 }}>
                  {elc
                    ? 'Kids sign for a road to the big club. Say it and his camp will hold you to it.'
                    : 'Players sign for less to be the guy. Say it and it is priced into every round, and it becomes a promise the lineup card has to keep.'}
                </div>
                <div className="stack" style={{ gap: 4 }}>
                  {view.roleOptions.map((o) => (
                    <button
                      key={o.key}
                      className={`btn ${view.rolePitch === o.key ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'normal', fontSize: 12, padding: '6px 10px', lineHeight: 1.4 }}
                      disabled={busy}
                      title={o.effect}
                      onClick={() => void promiseRole(o.key)}
                    >
                      <b>{o.label}</b>
                      <div style={{ fontFamily: 'var(--rs-font-body)', fontSize: 11, fontWeight: 400, letterSpacing: 0, opacity: 0.85 }}>{o.effect}</div>
                    </button>
                  ))}
                </div>
                {view.helpPromised !== undefined && (
                  <button
                    className={`btn ${view.helpPromised ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'normal', fontSize: 12, padding: '6px 10px', lineHeight: 1.4, marginTop: 8 }}
                    disabled={busy}
                    onClick={() => void promiseHelp(!view.helpPromised)}
                  >
                    <b>{t('mind.help')}</b>
                    <div style={{ fontFamily: 'var(--rs-font-body)', fontSize: 11, fontWeight: 400, letterSpacing: 0, opacity: 0.85 }}>{t('mind.helpWhy')}</div>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ── the offer ── */}
          <div className="stack" style={{ gap: 'var(--sp-2)', minWidth: 0, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            {!done && (
              <div style={{ ...CARD }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span style={LABEL}>Your offer</span>
                  <span style={{ fontSize: 15, fontWeight: 800 }}>
                    {fmtMoney(aav)} <span className="muted" style={{ fontSize: 11, fontWeight: 500 }}>cap hit × {dealYears}</span>
                  </span>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {elc && view.entryLevel ? (
                    <>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Cap hit <span className="muted">(tops out at {fmtMoney(view.entryLevel.ceiling)})</span></span>
                        <MoneyField value={salary} onChange={setSalary} step={0.025} label="Cap hit" />
                      </label>
                      <div className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Term</span>
                        <b>{years === 1 ? '1 year' : `${years} years`}</b>
                      </div>
                      {/* Max 2026-12-21: "I don't know if this would be a 1-way or 2-way contract". Every first
                          contract is two-way: he earns the minor-league pay below while he plays in the minors. */}
                      <div className="row-between" style={{ fontSize: 12.5, gap: 8 }} data-testid="elc-deal-type"
                        title="Every entry-level contract is two-way: full pay while he's with the big club, the minor-league pay below while he's on the farm.">
                        <span>Deal type</span>
                        <span><span className="chip chip-accent" style={{ fontSize: 10.5 }}>Two-way</span> <span className="muted" style={{ fontSize: 11 }}>every first contract is</span></span>
                      </div>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Signing bonus</span>
                        <select className="input" value={bonusPct} onChange={(e) => setBonusPct(parseInt(e.target.value, 10))} style={{ width: 90, padding: '3px 6px', fontSize: 12.5 }}>
                          {[0, 5, limits?.maxBonusPct ?? 10].map((b) => <option key={b} value={b}>{b}%</option>)}
                        </select>
                      </label>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Performance bonuses <span className="muted">(up to {fmtMoney(view.entryLevel.perfCeiling)})</span></span>
                        <MoneyField value={perfBonus} onChange={setPerfBonus} label="Performance bonuses" />
                      </label>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Minor-league pay <span className="muted">({fmtMoney(view.entryLevel.minorFloor)} to {fmtMoney(view.entryLevel.minorCeiling)})</span></span>
                        <MoneyField value={minorSalary} onChange={setMinorSalary} step={0.005} label="Minor-league pay" />
                      </label>
                      <div className="muted" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
                        {view.entryLevel.termNote} {view.entryLevel.slideNote} {view.entryLevel.burnNote ?? ''} {view.entryLevel.reportsTo} {view.entryLevel.rightsNote}
                      </div>
                    </>
                  ) : (
                    <>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Cap hit (AAV)</span>
                        <MoneyField value={aav} onChange={(v) => reshape(v, pay.length, shape, bonusPct)} label="Cap hit" />
                      </label>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Years</span>
                        <input
                          className="input" type="number" min={1} max={limits?.maxYears ?? 8} value={pay.length}
                          onChange={(e) => reshape(aav, Math.min(limits?.maxYears ?? 8, Math.max(1, parseInt(e.target.value, 10) || 1)), shape, bonusPct)}
                          style={{ width: 70, padding: '3px 6px', fontSize: 12.5 }}
                        />
                      </label>
                      <div className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Structure</span>
                        <div className="row" style={{ gap: 4 }}>
                          {(['flat', 'front', 'back'] as const).map((sh) => (
                            <button
                              key={sh}
                              className={`chip${shape === sh ? ' chip-accent' : ''}`}
                              style={{ cursor: 'pointer', border: 'none', fontSize: 10.5 }}
                              disabled={pay.length < 2}
                              onClick={() => reshape(aav, pay.length, sh, bonusPct)}
                            >
                              {sh === 'flat' ? 'Flat' : sh === 'front' ? 'Front-loaded' : 'Back-loaded'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                        <span>Signing bonus</span>
                        <select
                          className="input" value={[0, 10, 20, 30].includes(bonusPct) ? bonusPct : 0}
                          onChange={(e) => reshape(aav, pay.length, shape, parseInt(e.target.value, 10))}
                          style={{ width: 90, padding: '3px 6px', fontSize: 12.5 }}
                        >
                          {[0, 10, 20, 30].map((b) => <option key={b} value={b}>{b}%</option>)}
                        </select>
                      </label>

                      <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                        <thead>
                          <tr className="muted" style={{ fontSize: 10.5, textAlign: 'right' }}>
                            <th style={{ textAlign: 'left', fontWeight: 500 }}>{col('Season')}</th>
                            <th style={{ fontWeight: 500 }}>Base $M</th>
                            <th style={{ fontWeight: 500 }}>Bonus $M</th>
                            <th style={{ fontWeight: 500 }}>Paid</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pay.map((y, i) => (
                            <tr key={i}>
                              <td style={{ padding: '2px 0' }}>{view.capOutlook?.[i + startsAt]?.season ?? `Year ${i + 1}`}</td>
                              <td><div style={{ display: 'flex', justifyContent: 'flex-end' }}><MoneyField value={y.salary} onChange={(v) => editYear(i, 'salary', v)} width={74} label={`Year ${i + 1} base`} /></div></td>
                              <td><div style={{ display: 'flex', justifyContent: 'flex-end' }}><MoneyField value={y.bonus} onChange={(v) => editYear(i, 'bonus', v)} width={74} label={`Year ${i + 1} bonus`} /></div></td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(y.salary + y.bonus)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {aav < (limits?.twoWayCeiling ?? 0) && (
                        <div className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                          <span title="A two-way deal pays less in the minors and keeps him off waivers.">Deal type</span>
                          <div className="row" style={{ gap: 4, alignItems: 'center' }}>
                            {([false, true] as const).map((tw) => (
                              <button
                                key={String(tw)}
                                className={`chip${twoWay === tw ? ' chip-accent' : ''}`}
                                style={{ cursor: 'pointer', border: 'none', fontSize: 10.5 }}
                                onClick={() => setTwoWay(tw)}
                              >
                                {tw ? 'Two-way' : 'One-way'}
                              </button>
                            ))}
                            {twoWay && <MoneyField value={minorSalary} onChange={setMinorSalary} step={0.025} width={70} label="Minor-league pay" />}
                          </div>
                        </div>
                      )}

                      {limits?.clauseAllowed ? (
                        <div className="row-between" style={{ fontSize: 12.5, gap: 8 }}>
                          <span>Trade clause{view.askClause !== 'none' && <span className="muted"> (he wants {view.askClause === 'full' ? 'a no-move' : 'a list'})</span>}</span>
                          <div className="row" style={{ gap: 4, alignItems: 'center' }}>
                            {(['none', 'modified', 'full'] as const).map((c) => (
                              <button
                                key={c}
                                className={`chip${clause === c ? ' chip-accent' : ''}`}
                                style={{ cursor: 'pointer', border: 'none', fontSize: 10.5 }}
                                title={c === 'full' ? 'No trade and no send-down without his say-so' : c === 'modified' ? 'He can refuse a move to the clubs on his list' : undefined}
                                onClick={() => setClause(c)}
                              >
                                {c === 'none' ? 'None' : c === 'modified' ? 'Limited list' : 'No-move'}
                              </button>
                            ))}
                            {clause === 'modified' && (
                              <select className="input" aria-label="Clubs on his list" value={listSize} onChange={(e) => setListSize(parseInt(e.target.value, 10))} style={{ width: 62, padding: '2px 4px', fontSize: 12 }}>
                                {[5, 10, 15].map((n) => <option key={n} value={n}>{n}</option>)}
                              </select>
                            )}
                          </div>
                        </div>
                      ) : (
                        limits?.clauseReason && <div className="muted" style={{ fontSize: 11.5 }}>{limits.clauseReason}</div>
                      )}
                    </>
                  )}

                  {problems.map((p) => (
                    <div key={p} style={{ fontSize: 11.5, color: 'var(--danger, #e05555)' }}>{p}</div>
                  ))}
                  {read?.veteranRule && (
                    <div role="note" style={{ fontSize: 11.5, lineHeight: 1.5, padding: '6px 8px', borderRadius: 6, border: '1px solid #e08a3c', color: '#f0c08a' }}>
                      <b>Before you sign.</b> {read.veteranRule}
                    </div>
                  )}
                  <button className="btn btn-primary" disabled={busy || aav <= 0 || problems.length > 0} onClick={() => void tableOffer()}>
                    {busy ? 'They are talking it over…' : 'Table the offer'}
                  </button>
                  {view.delegate && (
                    <button
                      className="btn btn-ghost" style={{ fontSize: 12 }}
                      disabled={busy || !view.delegate.available}
                      title={view.delegate.note}
                      onClick={() => void delegate()}
                    >
                      Let the AGM handle it
                    </button>
                  )}
                  {view.delegate && <div className="muted" style={{ fontSize: 11 }}>{view.delegate.note}</div>}
                  {note && !done && <div className="muted" style={{ fontSize: 11.5 }}>{note}</div>}
                </div>
              </div>
            )}

            {view.revealedHints.length > 0 && (
              <div style={{ ...CARD }}>
                <div style={{ ...LABEL, marginBottom: 6 }}>What you&apos;ve learned</div>
                {view.revealedHints.map((h, i) => (
                  <p key={i} style={{ margin: '3px 0', fontSize: 12, lineHeight: 1.45 }}>• {h}</p>
                ))}
              </div>
            )}
          </div>

          {/* ── where it lands ── */}
          <div className="stack" style={{ gap: 'var(--sp-2)', minWidth: 0, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <div style={{ ...CARD }}>
              <div className="row-between" style={{ marginBottom: 4 }}>
                <span style={LABEL}>His demand</span>
                <span style={{ fontSize: 11, color: temp.color, fontWeight: 700 }}>{temp.label}</span>
              </div>
              <div style={{ fontFamily: 'var(--display)', fontSize: 17, fontWeight: 800 }}>
                {fmtMoney(view.askSalary)} × {view.askYears} {view.askYears === 1 ? 'yr' : 'yrs'}
              </div>
              <div className="muted" style={{ fontSize: 11.5 }}>
                {view.askBonusPct > 0 ? `${view.askBonusPct}% as signing bonus · ` : ''}
                {view.askPerfBonus ? `${fmtMoney(view.askPerfBonus)} in performance bonuses · ` : ''}
                {view.askClause === 'full' ? 'wants full no-move protection' : view.askClause === 'modified' ? 'wants a no-trade list' : 'no clause demands'}
              </div>
              {view.entryLevel && <div style={{ fontSize: 12, marginTop: 6 }}>{view.entryLevel.stanceNote}</div>}
              {view.agentRead && <p style={{ fontSize: 12.5, lineHeight: 1.5, margin: '8px 0 0' }}>{view.agentRead}</p>}
              {!done && read && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                  <div style={{ ...LABEL, marginBottom: 2 }}>On this offer</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: BAND_COLOR[read.band] }}>{read.read}</div>
                </div>
              )}
            </div>

            {view.capOutlook && (
              <div style={{ ...CARD }}>
                <div style={{ ...LABEL, marginBottom: 6 }}>Your books with this deal</div>
                <table style={{ width: '100%', fontSize: 11.5, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr className="muted" style={{ fontSize: 10.5, textAlign: 'right' }}>
                      <th style={{ textAlign: 'left', fontWeight: 500 }}>{col('Season')}</th>
                      <th style={{ fontWeight: 500 }}>Ceiling</th>
                      <th style={{ fontWeight: 500 }}>{col('Committed')}</th>
                      <th style={{ fontWeight: 500 }}>This deal</th>
                      <th style={{ fontWeight: 500 }}>Room</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.capOutlook.map((r, i) => {
                      const onThis = !elc && i >= startsAt && i < startsAt + dealYears
                      const hit = onThis ? aav : 0
                      const committed = r.committed + r.deadCap
                      const room = r.ceiling - committed - hit
                      return (
                        <tr key={r.season}>
                          <td style={{ padding: '2px 0' }}>{r.season}</td>
                          <td style={{ textAlign: 'right' }}>{fmtMoney(r.ceiling)}</td>
                          <td style={{ textAlign: 'right' }} title={r.deadCap > 0 ? `Includes ${fmtMoney(r.deadCap)} of dead cap` : undefined}>{fmtMoney(committed)}</td>
                          <td style={{ textAlign: 'right' }}>{hit > 0 ? fmtMoney(hit) : '–'}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: room < 0 ? 'var(--danger, #e05555)' : 'inherit' }}>{fmtMoney(room)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                  {elc
                    ? 'A first contract only reaches the cap when he reaches the big roster.'
                    : `Later ceilings are projections. ${replacing > 0 ? `His ${fmtMoney(replacing)} comes off this season's books.` : ''}`}
                </div>
              </div>
            )}

            {(view.market?.length ?? 0) > 0 ? (
              <div style={{ ...CARD }}>
                <div style={{ ...LABEL, marginBottom: 6 }}>Comparable deals</div>
                {view.market!.map((c, i) => (
                  <div key={c.playerId} style={{ fontSize: 12, padding: '3px 0', borderBottom: i < view.market!.length - 1 ? '1px solid rgba(255,255,255,0.08)' : 'none' }}>
                    <div className="row-between">
                      <span>{c.name} <span className="muted">({c.position}, {c.age}, {c.teamAbbr})</span></span>
                      <span style={{ fontWeight: 700 }}>{fmtMoney(c.capHit)} × {c.years}</span>
                    </div>
                    <div className="muted" style={{ fontSize: 11 }}>
                      {c.line} · {c.vsAsk === 'above' ? 'earns more than the ask' : c.vsAsk === 'below' ? 'earns less than the ask' : 'in line with the ask'}
                    </div>
                  </div>
                ))}
              </div>
            ) : !elc && view.comparables.length > 0 && (
              <div style={{ ...CARD }}>
                <div style={{ ...LABEL, marginBottom: 6 }}>Comparable deals</div>
                {view.comparables.map((c, i) => (
                  <div key={i} className="row-between" style={{ fontSize: 12, padding: '3px 0' }}>
                    <span>{c.name} <span className="muted">({c.teamAbbr}, {c.age})</span></span>
                    <span style={{ fontWeight: 700 }}>{fmtMoney(c.salary)} × {c.years}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Backdrop>
    </section>
  )
}
