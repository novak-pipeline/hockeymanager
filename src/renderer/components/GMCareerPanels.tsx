/**
 * GM Career, the consequences layer (docs/CONSEQUENCES.md): the GM's contract
 * and earnings, the labels his habits have earned, his legacy and the
 * journeyman track, job security (the firing toggle and Resign), offers from
 * other clubs, and the owner's interview + contract talk when taking a job.
 */
import { useEffect, useState } from 'react'
import type { GMInterviewView, GMLegacyView, GMProfileView, GMJobTerms } from '../../worker/protocol'
import { Notice, Panel } from './ui'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast } from './store'
import { askChoice } from './ChoiceDialog'
import { saveCareer } from '@renderer/lib/saves'
import { t } from '../i18n'
import { col } from '../i18n/columns'
import { PlayerLink } from './NavContext'
import { seasonLabel } from '@engine/shared/seasonLabel'

/** "$2.4M", "$850K". */
export function fmtM(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2).replace(/0$/, '')}M`
  return `$${Math.round(v / 1000)}K`
}

export function ContractPanel(props: { profile: GMProfileView }): JSX.Element | null {
  const p = props.profile
  if (!p.earnings) return null
  const c = p.contract
  return (
    <Panel title="Contract and earnings">
      <div className="row" style={{ gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 200 }}>
          {c ? (
            <>
              <div className="muted small">Current deal · {c.teamAbbr}</div>
              <div style={{ fontFamily: 'var(--display)', fontSize: 19, fontWeight: 700 }}>{fmtM(c.salary)} a season</div>
              <div className="small">{c.yearsLeft} of {c.years} year{c.years === 1 ? '' : 's'} left</div>
              <div className="muted small" style={{ marginTop: 6 }}>
                Bonuses: playoffs {fmtM(c.bonuses.playoffs)} · {fmtM(c.bonuses.perRound)} a round won · Cup {fmtM(c.bonuses.cup)} · mandate beaten {fmtM(c.bonuses.exceeded)}
              </div>
              <div className="small" style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {c.clauses.coachFinalSay && <span className="chip chip-accent">Final say on the coach</span>}
                {c.clauses.budgetFloor !== null && <span className="chip chip-accent">Budget floor {Math.round(c.clauses.budgetFloor * 100)}%</span>}
                {c.clauses.noMeddling && <span className="chip chip-accent">No owner meddling</span>}
                {!c.clauses.coachFinalSay && c.clauses.budgetFloor === null && !c.clauses.noMeddling && <span className="muted">No control clauses</span>}
              </div>
            </>
          ) : (
            <div className="muted small">No contract: you are between jobs.</div>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div className="muted small">Career earnings</div>
          <div style={{ fontFamily: 'var(--display)', fontSize: 19, fontWeight: 700 }}>{fmtM(p.earnings.total)}</div>
          {p.earnings.lines.length === 0 ? (
            <div className="muted small">Paid at each season review.</div>
          ) : p.earnings.lines.map((e, i) => (
            <div key={i} className="small" style={{ display: 'flex', gap: 8 }}>
              <span className="muted" style={{ width: 56 }}>{seasonLabel(e.year)}</span>
              <span style={{ width: 40 }}>{e.teamAbbr}</span>
              <span style={{ width: 70, textAlign: 'right' }}>{fmtM(e.amount)}</span>
              <span className="muted">{e.note}</span>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  )
}

/** The GM's legacy: the Hall, his picks who made it, his trades with hindsight. */
export function LegacyPanel(props: { legacy: GMLegacyView }): JSX.Element {
  const l = props.legacy
  const h = l.hall
  const hallText = h.inducted && h.classYear !== null
    ? t('gm.legacy.hallIn', { year: h.classYear, line: h.line })
    : h.classYear !== null
      ? t('gm.legacy.hallElected', { year: h.classYear, line: h.line })
      : h.score >= h.bar
        ? t('gm.legacy.hallReached', { score: h.score, bar: h.bar })
        : t('gm.legacy.hallBar', { count: h.seasonsToBar, score: h.score, bar: h.bar, perSeason: h.perSeason, perCup: h.perCup })
  return (
    <Panel title={t('gm.legacy.title')}>
      <div className="small" style={{ marginBottom: 10, lineHeight: 1.5 }}>
        <span className={`chip ${h.classYear !== null ? 'chip-success' : 'chip-accent'}`} style={{ marginRight: 6 }}>{l.legacy.label}</span>
        {hallText}
      </div>
      <div className="muted small" style={{ marginBottom: 4 }}>{t('gm.legacy.drafted')}</div>
      {l.draftees.length === 0 ? (
        <div className="muted small" style={{ marginBottom: 10 }}>{t('gm.legacy.noDraftees')}</div>
      ) : (
        <table className="table" style={{ width: '100%', marginBottom: 10 }}>
          <thead>
            <tr><th>{col('Player')}</th><th>{col('Club')}</th><th className="num">{col('Year')}</th><th className="num">{t('gm.legacy.pick')}</th><th className="num">{col('GP')}</th><th className="num">{col('PTS')}</th></tr>
          </thead>
          <tbody>
            {l.draftees.map((d) => (
              <tr key={d.playerId}>
                <td><PlayerLink playerId={d.playerId} name={d.name} /></td>
                <td>{d.teamAbbr}</td>
                <td className="num">{d.year}</td>
                <td className="num">#{d.pick}</td>
                <td className="num">{d.gp}</td>
                <td className="num">{d.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="muted small" style={{ marginBottom: 4 }}>{t('gm.legacy.trades')}</div>
      {l.trades.judged === 0 ? (
        <div className="muted small">{t('gm.legacy.noTrades')}</div>
      ) : (
        <div className="small" style={{ lineHeight: 1.6 }}>
          <div>{t('gm.legacy.tradeCount', { judged: l.trades.judged, won: l.trades.won, lost: l.trades.lost })}</div>
          {l.trades.best && <div>{t('gm.legacy.best', { name: l.trades.best.name, year: seasonLabel(l.trades.best.year), abbr: l.trades.best.partnerAbbr })}</div>}
          {l.trades.worst && <div>{t('gm.legacy.worst', { name: l.trades.worst.name, year: seasonLabel(l.trades.worst.year), abbr: l.trades.worst.partnerAbbr })}</div>}
        </div>
      )}
    </Panel>
  )
}

/** What the GM's career reputation buys, in the game's own numbers. */
export function NamePanel(props: { profile: GMProfileView }): JSX.Element | null {
  const p = props.profile
  const fx = p.nameEffects
  if (!fx) return null
  const none = t('gm.name.none')
  const rows: Array<[string, string]> = [
    [t('gm.name.rowInterview'), t('gm.name.interview', { rep: p.reputation })],
    [t('gm.name.rowBoard'), fx.patience > 0 ? t('gm.name.patience', { n: fx.patience }) : none],
    [t('gm.name.rowAgents'), fx.agentEdgePct > 0 ? t('gm.name.agents', { pct: fx.agentEdgePct }) : none],
    [t('gm.name.rowTrade'), fx.tradeTrust > 0 ? t('gm.name.trade', { n: fx.tradeTrust }) : none],
    [t('gm.name.rowCoaches'), (fx.staffAskPct ?? 0) > 0 ? t('gm.name.coaches', { n: fx.staffAskPct! }) : none],
    [t('gm.name.rowContract'), t('gm.name.contract', { ask: fx.askPoints, base: fx.askBase })],
  ]
  return (
    <Panel title={t('gm.name.title')}>
      <table className="table" style={{ width: '100%' }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="muted small" style={{ width: 130, verticalAlign: 'top', whiteSpace: 'nowrap' }}>{k}</td>
              <td className="small" style={{ opacity: v === none ? 0.6 : 1, whiteSpace: 'normal', lineHeight: 1.45 }}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted small" style={{ marginTop: 8, lineHeight: 1.5 }}>{t('gm.name.how')}</div>
    </Panel>
  )
}

export function IdentityPanel(props: { profile: GMProfileView }): JSX.Element | null {
  const p = props.profile
  if (!p.legacy) return null
  return (
    <Panel title="Your reputation in the game">
      <div className="row" style={{ gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="muted small" style={{ marginBottom: 4 }}>What the league calls you</div>
          {(p.identity ?? []).length === 0 ? (
            <div className="muted small">No label yet. Labels come from what you do: trade volume, drafting, the cap, promises, patience.</div>
          ) : (p.identity ?? []).map((l) => (
            <div key={l.id} className="small" style={{ padding: '2px 0' }}>
              <span className={`chip ${l.id === 'promiseBreaker' || l.id === 'hardBargainer' ? 'chip-warn' : 'chip-accent'}`}>{l.label}</span>{' '}
              <span className="muted">{l.why}</span>
            </div>
          ))}
        </div>
        <div style={{ minWidth: 180 }}>
          <div className="muted small">Legacy</div>
          <div style={{ fontFamily: 'var(--display)', fontSize: 19, fontWeight: 700 }}>{p.legacy.score}</div>
          <div className="small">{p.legacy.label}</div>
          <div className="muted small">{p.legacy.clubsManaged} club{p.legacy.clubsManaged === 1 ? '' : 's'} managed · {p.legacy.turnarounds} turnaround{p.legacy.turnarounds === 1 ? '' : 's'}</div>
        </div>
        <div style={{ minWidth: 240 }}>
          <div className="muted small" style={{ marginBottom: 4 }}>Journeyman track</div>
          {(p.journeyman ?? []).map((t) => (
            <div key={t.id} className="small" style={{ display: 'flex', gap: 8, opacity: t.done ? 1 : 0.85 }}>
              <span style={{ width: 14 }}>{t.done ? '✓' : ''}</span>
              <span style={{ flex: 1 }}>{t.label}</span>
              <span className="muted">{t.progress}</span>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  )
}

export function JobSecurityPanel(props: { profile: GMProfileView; onChanged: () => void }): JSX.Element {
  const client = useClient()
  const p = props.profile
  const [busy, setBusy] = useState(false)
  const toggle = async (): Promise<void> => {
    setBusy(true)
    const r = await client.setBoardCanFire(!(p.boardCanFire ?? true))
    setBusy(false)
    if (r.type === 'ok' && r.note) toast(r.note, 'success')
    props.onChanged()
  }
  const resign = async (): Promise<void> => {
    const rs = p.resign
    if (!rs?.allowed) return
    const cost = rs.yearsLeft > 0
      ? `You have ${rs.yearsLeft} year${rs.yearsLeft === 1 ? '' : 's'} left on your deal. Resigning forfeits ${fmtM(rs.forfeit)}. `
      : 'Your contract has run out, so you forfeit nothing. '
    const ok = await askChoice({
      title: 'Resign as general manager?',
      body: `${cost}You go to the job market and the calendar waits until you take a new seat. There will always be at least one club that will hire you.`,
      confirmLabel: 'Resign',
      cancelLabel: 'Stay',
    })
    if (!ok) return
    setBusy(true)
    const r = await client.resignGM()
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else if (r.type === 'ok' && r.note) toast(r.note, 'success')
    props.onChanged()
    bumpRefresh()
  }
  const retire = async (): Promise<void> => {
    if (!p.retire?.allowed) return
    const ok = await askChoice({
      title: t('gm.retire.confirmTitle'),
      body: t('gm.retire.confirmBody'),
      confirmLabel: t('gm.retire.confirm'),
      cancelLabel: t('gm.retire.cancel'),
    })
    if (!ok) return
    setBusy(true)
    const r = await client.retireGM()
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    props.onChanged()
    bumpRefresh()
  }
  const on = p.boardCanFire ?? true
  return (
    <Panel title="Job security">
      <div className="row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ fontWeight: 600 }}>Board can fire you: {on ? 'On' : 'Off'}</div>
          <div className="muted small">
            {on
              ? 'A board that runs out of patience can dismiss you after a sustained run of failed seasons (never in your first year).'
              : 'Job security: off. The board still sets mandates, warns you, loses patience and trims the budget, but it will never dismiss you.'}
          </div>
        </div>
        <button className="btn" disabled={busy} onClick={() => void toggle()}>{on ? 'Turn firing off' : 'Turn firing on'}</button>
        <button className="btn btn-danger" disabled={busy || !p.resign?.allowed} title={p.resign?.reason ?? ''} onClick={() => void resign()}>Resign</button>
        <button className="btn" disabled={busy || !p.retire?.allowed} title={p.retire?.reason ?? t('gm.retire.title')} onClick={() => void retire()}>{t('gm.retire.button')}</button>
      </div>
      {p.betweenJobs === 'resigned' && <Notice kind="info">You resigned. Pick your next club from the job market below.</Notice>}
    </Panel>
  )
}

/** The board's new contract for the GM himself: sign, bargain, or turn it down
 *  before the draft opens (Career.answerGMExtension). */
export function ExtensionPanel(props: { extension: NonNullable<GMProfileView['extension']>; onChanged: () => void }): JSX.Element {
  const x = props.extension
  const client = useClient()
  const [mult, setMult] = useState(1)
  const [years, setYears] = useState(x.years)
  const [coach, setCoach] = useState(x.clauses.coachFinalSay)
  const [floor, setFloor] = useState(x.clauses.budgetFloor !== null)
  const [meddle, setMeddle] = useState(x.clauses.noMeddling)
  const [busy, setBusy] = useState(false)
  const asWritten = mult === 1 && years === x.years && coach === x.clauses.coachFinalSay && floor === (x.clauses.budgetFloor !== null) && meddle === x.clauses.noMeddling
  const answer = async (action: 'sign' | 'ask' | 'decline' | 'rollover'): Promise<void> => {
    if (action === 'decline') {
      const ok = await askChoice({
        title: x.kind === 'final' ? t('gm.ex.leaveTitle') : t('gm.ex.declineTitle'),
        body: x.ifDeclined,
        confirmLabel: x.kind === 'final' ? t('gm.ex.leave') : t('gm.ex.decline'),
        cancelLabel: t('gm.ex.notYet'),
      })
      if (!ok) return
    }
    setBusy(true)
    const r = await client.answerGMExtension(action, action === 'ask' ? { salaryMult: mult, years, coachFinalSay: coach, budgetFloor: floor, noMeddling: meddle } : undefined)
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else if (r.type === 'ok' && r.note && action !== 'ask') toast(r.note, 'success')
    props.onChanged()
    bumpRefresh()
  }
  const open = x.asksLeft > 0
  return (
    <Panel title={t('gm.ex.title')}>
      <div data-testid="gm-extension">
        <div style={{ fontFamily: 'var(--display)', fontSize: 22, fontWeight: 700 }}>{t('gm.ex.offer', { term: t('gm.iv.termYears', { count: x.years }), money: fmtM(x.salary) })}</div>
        <div className="muted small" style={{ marginBottom: 8 }}>{t('gm.ex.now', { money: fmtM(x.currentSalary), date: x.deadline })}</div>
        <div className="small" style={{ marginBottom: 8 }}>{x.ifLeft}</div>
        {x.reply && <Notice kind="info">{x.reply}</Notice>}
        {open && (
          <div className="row" style={{ gap: 16, flexWrap: 'wrap', margin: '10px 0' }}>
            <label className="small">{t('gm.iv.salary')}{' '}
              <select value={mult} onChange={(e) => setMult(Number(e.target.value))}>
                {[0.9, 1, 1.1, 1.2, 1.3, 1.4].map((m) => <option key={m} value={m}>{fmtM(x.salary * m)}</option>)}
              </select>
            </label>
            <label className="small">{t('gm.iv.term')}{' '}
              <select value={years} onChange={(e) => setYears(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{t('gm.iv.termYears', { count: y })}</option>)}
              </select>
            </label>
            <label className="small"><input type="checkbox" checked={coach} onChange={(e) => setCoach(e.target.checked)} /> {t('gm.iv.coach')}</label>
            <label className="small"><input type="checkbox" checked={floor} onChange={(e) => setFloor(e.target.checked)} /> {t('gm.iv.floor')}</label>
            <label className="small"><input type="checkbox" checked={meddle} onChange={(e) => setMeddle(e.target.checked)} /> {t('gm.iv.meddle')}</label>
          </div>
        )}
        <div className="muted small">{open ? t('gm.ex.asks', { count: x.asksLeft }) : t('gm.ex.final')}</div>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 12 }}>
          <button className="btn" disabled={busy} onClick={() => void answer('decline')}>{x.kind === 'final' ? t('gm.ex.leave') : t('gm.ex.decline')}</button>
          {x.kind === 'final' && x.asksLeft > 0 && <button className="btn" disabled={busy} title={x.ifLeft} onClick={() => void answer('rollover')}>{t('gm.ex.rollover')}</button>}
          {open && <button className="btn" disabled={busy || asWritten} onClick={() => void answer('ask')}>{t('gm.ex.ask')}</button>}
          <button className="btn btn-primary" disabled={busy} onClick={() => void answer('sign')}>{t('gm.ex.sign')}</button>
        </div>
      </div>
    </Panel>
  )
}

export function ApproachesPanel(props: { profile: GMProfileView; onTake: (teamId: string) => void }): JSX.Element | null {
  const a = props.profile.approaches ?? []
  if (a.length === 0) return null
  return (
    <Panel title="Clubs that want you">
      <div className="muted small" style={{ marginBottom: 8 }}>
        These seats stay open for you until the draft opens. Leaving mid-contract forfeits what is left of your deal.
      </div>
      {a.map((x) => (
        <div key={x.teamId} className="row" style={{ gap: 12, alignItems: 'center', padding: '4px 0' }}>
          <strong>{x.teamAbbr}</strong>
          <span>{x.teamName}</span>
          <span className="muted small">roster projects #{x.projectedRank} · {x.years} years at {fmtM(x.salary)}</span>
          <span style={{ flex: 1 }} />
          <button className="btn btn-primary" onClick={() => props.onTake(x.teamId)}>Interview</button>
        </div>
      ))}
    </Panel>
  )
}

/** The owner's interview: his questions (the club's and the man's), the
 *  other candidates, the call on the spot; then the contract talk and the
 *  signature when he offers. */
export function InterviewDialog(props: { teamId: string; onClose: () => void; onHired: () => void }): JSX.Element {
  const client = useClient()
  const [view, setView] = useState<GMInterviewView | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [mult, setMult] = useState(1)
  const [years, setYears] = useState(3)
  const [coach, setCoach] = useState(false)
  const [floor, setFloor] = useState(false)
  const [meddle, setMeddle] = useState(false)
  const [reply, setReply] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void client.getGMInterview(props.teamId).then((r) => {
      if (r.type === 'gmInterview' && r.gmInterview) {
        setView(r.gmInterview)
        setYears(r.gmInterview.offer.years)
      }
    })
  }, [client, props.teamId])

  const makeCase = async (): Promise<void> => {
    if (!view) return
    setBusy(true)
    const r = await client.interviewGMJob(view.teamId, answers)
    setBusy(false)
    if (r.type === 'error') { setReply(r.message); return }
    if (r.type === 'gmInterview' && r.gmInterview) setView(r.gmInterview)
    bumpRefresh()
  }

  const sign = async (): Promise<void> => {
    if (!view) return
    setBusy(true)
    const terms: GMJobTerms = { answers: view.verdict?.answers ?? answers, ask: { salaryMult: mult, years, coachFinalSay: coach, budgetFloor: floor, noMeddling: meddle } }
    const r = await client.acceptGMJob(view.teamId, terms)
    setBusy(false)
    if (r.type === 'error') { setReply(r.message); return }
    if (r.type === 'ok' && r.note) toast(r.note, 'success')
    props.onHired()
    bumpRefresh()
  }

  const verdict = view?.verdict ?? null
  const allAnswered = view ? view.questions.every((q) => answers[q.id]) : false
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal gm-interview" style={{ maxWidth: 760, maxHeight: '88vh', overflowY: 'auto', display: 'block', padding: '18px 22px' }}>
        {!view ? <div className="muted">{t('gm.iv.loading')}</div> : (
          <>
            <h2 style={{ marginTop: 0 }}>{t('gm.iv.title', { club: view.teamName })}</h2>
            <div className="muted small" style={{ marginBottom: 6 }}>{view.situation.join(' ')}</div>
            {view.standing && <div className="small" style={{ marginBottom: 6 }}><strong>{t('gm.iv.yourName', { rep: view.reputation })}</strong> {view.standing}</div>}
            {(view.shortlist ?? []).length > 0 && (
              <div className="small" style={{ marginBottom: 10 }}>
                <span className="muted">{t('gm.iv.alsoInRoom')}:</span>{' '}
                {(view.shortlist ?? []).map((c, i) => <span key={c.name}>{i > 0 ? '; ' : ''}<strong>{c.name}</strong>, {c.line}</span>)}
              </div>
            )}
            {!verdict ? (
              <>
                {view.questions.map((q) => (
                  <div key={q.id} style={{ marginBottom: 10 }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{q.prompt}</div>
                    {q.options.map((o) => (
                      <label key={o.id} className="small" style={{ display: 'block', cursor: 'pointer' }}>
                        <input type="radio" name={q.id} checked={answers[q.id] === o.id} onChange={() => setAnswers({ ...answers, [q.id]: o.id })} /> {o.label}
                      </label>
                    ))}
                  </div>
                ))}
                <div className="muted small" style={{ margin: '8px 0' }}>{t('gm.iv.planNote')}</div>
                {reply && <Notice kind="info">{reply}</Notice>}
                <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                  <button className="btn" disabled={busy} onClick={props.onClose}>{t('gm.iv.walk')}</button>
                  <button className="btn btn-primary" disabled={busy || !allAnswered} title={allAnswered ? '' : t('gm.iv.answerAll')} onClick={() => void makeCase()}>{t('gm.iv.makeCase')}</button>
                </div>
              </>
            ) : (
              <>
                <div className="gm-iv-verdict" style={{ borderLeft: `3px solid ${verdict.offered ? 'var(--green)' : 'var(--red)'}`, paddingLeft: 10, margin: '6px 0 10px' }}>
                  {verdict.lines.map((l, i) => (
                    <div key={i} className="small" style={{ padding: '2px 0', fontWeight: i === verdict.lines.length - 1 ? 600 : 400 }}>
                      <span className="muted">{view.owner}:</span> {l.text}
                    </div>
                  ))}
                  <div className="small" style={{ marginTop: 6 }}><span className={`chip ${verdict.offered ? 'chip-success' : 'chip-danger'}`}>{verdict.offered ? t('gm.iv.offered') : t('gm.iv.lost')}</span> <span className="muted">{verdict.summary}</span></div>
                </div>
                {verdict.offered ? (
                  <>
                    <h3>{t('gm.iv.contract')}</h3>
                    <div className="small">{t('gm.iv.offerLine', { term: t('gm.iv.termYears', { count: view.offer.years }), money: fmtM(view.offer.salary), rep: view.reputation })}</div>
                    <div className="row" style={{ gap: 16, flexWrap: 'wrap', margin: '8px 0' }}>
                      <label className="small">{t('gm.iv.salary')}{' '}
                        <select value={mult} onChange={(e) => setMult(Number(e.target.value))}>
                          {[0.9, 1, 1.1, 1.2, 1.3, 1.4].map((m) => <option key={m} value={m}>{fmtM(view.offer.salary * m)}</option>)}
                        </select>
                      </label>
                      <label className="small">{t('gm.iv.term')}{' '}
                        <select value={years} onChange={(e) => setYears(Number(e.target.value))}>
                          {[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{t('gm.iv.termYears', { count: y })}</option>)}
                        </select>
                      </label>
                      <label className="small"><input type="checkbox" checked={coach} onChange={(e) => setCoach(e.target.checked)} /> {t('gm.iv.coach')}</label>
                      <label className="small"><input type="checkbox" checked={floor} onChange={(e) => setFloor(e.target.checked)} /> {t('gm.iv.floor')}</label>
                      <label className="small"><input type="checkbox" checked={meddle} onChange={(e) => setMeddle(e.target.checked)} /> {t('gm.iv.meddle')}</label>
                    </div>
                    {view.leavingCost && view.leavingCost.yearsLeft > 0 && (
                      <Notice kind="warn">{t('gm.iv.forfeit', { term: t('gm.iv.termYears', { count: view.leavingCost.yearsLeft }), money: fmtM(view.leavingCost.forfeit) })}</Notice>
                    )}
                    {reply && <Notice kind="info">{reply}</Notice>}
                    <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                      <button className="btn" disabled={busy} onClick={props.onClose}>{t('gm.iv.walk')}</button>
                      <button className="btn btn-primary" disabled={busy} onClick={() => void sign()}>{t('gm.iv.sign')}</button>
                    </div>
                  </>
                ) : (
                  <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                    <button className="btn btn-primary" onClick={props.onClose}>{t('gm.iv.leave')}</button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** The GM has retired (gmRetire.ts): his farewell, the clubs he ran, the trade
 *  and the pick they'll remember, and the Hall's verdict. The career is over;
 *  the save keeps all of it. */
export function FarewellPanel(props: { farewell: NonNullable<GMProfileView['retired']> }): JSX.Element {
  const client = useClient()
  const f = props.farewell
  const [busy, setBusy] = useState(false)
  const verdictChip = f.hall.verdict === 'member' || f.hall.verdict === 'firstBallot' ? 'chip-success' : f.hall.verdict === 'waits' ? 'chip-accent' : ''
  const toMenu = async (): Promise<void> => {
    setBusy(true)
    try {
      const res = await client.exportSave(`${f.name} retired`)
      if (res.type === 'save') await saveCareer('autosave', res.snapshot)
    } catch { /* the manual Save still works */ }
    location.reload()
  }
  return (
    <Panel title={t('gm.retire.farewellTitle', { season: f.lastSeason })}>
      <div className="farewell" data-testid="gm-farewell">
        <h3 style={{ margin: '0 0 6px' }}>{f.letter.headline}</h3>
        <p style={{ marginTop: 0, maxWidth: 760 }}>{f.letter.body}</p>
        <div className="row" style={{ gap: 24, flexWrap: 'wrap', margin: '10px 0' }}>
          <div><div className="muted small">{t('gm.retire.seasons')}</div><div style={{ fontWeight: 700 }}>{f.seasons}</div></div>
          <div><div className="muted small">{t('gm.retire.record')}</div><div style={{ fontWeight: 700 }}>{f.record}</div></div>
          <div><div className="muted small">{t('gm.retire.playoffs')}</div><div style={{ fontWeight: 700 }}>{f.playoffApps}</div></div>
          <div><div className="muted small">{t('gm.retire.cups')}</div><div style={{ fontWeight: 700 }}>{f.cupWins}</div></div>
          {f.bestTrade && <div><div className="muted small">{t('gm.retire.bestTrade')}</div><div style={{ fontWeight: 700 }}>{f.bestTrade.name} ({f.bestTrade.partnerAbbr}, {seasonLabel(f.bestTrade.year)})</div></div>}
          {f.bestDraftee && <div><div className="muted small">{t('gm.retire.bestPick')}</div><div style={{ fontWeight: 700 }}>{t('gm.retire.pickLine', { name: f.bestDraftee.name, gp: f.bestDraftee.gp })}</div></div>}
        </div>
        <table className="table compact" style={{ maxWidth: 640 }}>
          <thead><tr><th>{t('gm.retire.club')}</th><th>{t('gm.retire.years')}</th><th className="num">{t('gm.retire.seasons')}</th><th className="num">{t('gm.retire.record')}</th><th className="num">{t('gm.retire.cups')}</th></tr></thead>
          <tbody>
            {f.clubs.map((c, i) => (
              <tr key={`${c.teamAbbr}-${i}`}><td>{c.teamName}</td><td className="muted small">{c.fromYear}–{c.toYear ?? ''}</td><td className="num">{c.seasons}</td><td className="num">{c.record}</td><td className="num">{c.cupWins}</td></tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 12 }}>
          <span className={`chip ${verdictChip}`}>{t(`gm.retire.verdict.${f.hall.verdict}` as 'gm.retire.verdict.short')}</span>{' '}
          <span className="muted small">{t('gm.retire.hallScore', { score: f.hall.score, bar: f.hall.bar })}</span>
        </div>
        <Notice kind="info">{t('gm.retire.over')}</Notice>
        <button className="btn btn-primary" disabled={busy} onClick={() => void toMenu()}>{t('gm.retire.toMenu')}</button>
      </div>
    </Panel>
  )
}
