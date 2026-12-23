/**
 * Staff Deals: pay and term for everyone on the staff (docs/STAFF-CONTRACTS.md). One screen: the men on the left, the
 * one being decided in the middle with his record and the offer, and who else could do his job on the right.
 */
import { useEffect, useState } from 'react'
import type { StaffDealRole, StaffDealRowView, StaffDealsView, StaffHireView } from '../../engine/career/views'
import type { WorkerResponse } from '../../worker/protocol'
import { askChoice } from '../components/ChoiceDialog'
import { fmtMoney } from '../components/format'
import { useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { StarRating } from '../components/Stars'
import { bumpRefresh, toast } from '../components/store'
import { ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { t } from '../i18n'
import './staffDeals.css'

const PLURAL: Record<StaffDealRole, string> = {
  headCoach: 'Head coaches', assistantGM: 'Assistant GMs', assistantCoach: 'Assistant coaches', scout: 'Scouts', physio: 'Physios', dataAnalyst: 'Data analysts',
}
const years = (n: number): string => `${n} ${n === 1 ? 'year' : 'years'}`
/** "$185,000" under a million, the short form over it: staff pay moves in five-thousands. */
const pay = (n: number): string => (n < 1_000_000 ? `$${n.toLocaleString('en-US')}` : fmtMoney(n))

export function StaffDealsScreen({ staffId }: { staffId?: string }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error } = useScreenData<StaffDealsView>(() => client.getStaffDeals(), (r) => (r.type === 'staffDeals' ? r.deals : null))
  const [picked, setPicked] = useState<string | null>(staffId ?? null)
  const [busy, setBusy] = useState(false)

  const act = async (run: () => Promise<WorkerResponse>, quiet = false): Promise<boolean> => {
    setBusy(true)
    try {
      const r = await run()
      if (r.type === 'staffDeals') {
        if (r.message && !(quiet && r.ok)) toast(r.message, r.ok ? 'success' : 'error')
        bumpRefresh()
        return r.ok !== false
      }
      if (r.type === 'error') toast(r.message, 'error')
      return false
    } finally { setBusy(false) }
  }

  const emptyDesk = picked?.startsWith('desk:') ? data?.emptyDesks.find((d, i) => `desk:${i}:${d.role}` === picked) : undefined
  const row = emptyDesk ? undefined : data?.rows.find((r) => r.id === picked) ?? data?.rows[0]
  const role = emptyDesk?.role ?? row?.role

  const letGo = async (r: StaffDealRowView): Promise<void> => {
    const ok = await askChoice({
      title: `Let ${r.name} go?`,
      body: r.role === 'headCoach' ? `${r.owedIfLetGo ? `${r.owedIfLetGo} ` : ''}A caretaker runs the bench until you hire.` : r.owedIfLetGo ?? 'He leaves the club today. Nothing is owed.',
      confirmLabel: 'Let him go', cancelLabel: 'Keep him', danger: true,
    })
    if (ok) await act(() => client.letStaffGo(r.id))
  }
  const hire = async (h: StaffHireView, into: StaffDealRole, out?: StaffDealRowView): Promise<void> => {
    const ok = await askChoice({
      title: out ? `Replace ${out.name} with ${h.name}?` : `Hire ${h.name}?`,
      body: `${years(h.years)} at ${pay(h.pay)} a year.${out ? ` ${out.name} leaves today. ${out.owedIfLetGo ?? 'Nothing is owed to him.'}` : ''}`,
      confirmLabel: 'Hire him', cancelLabel: 'Not now', ...(out ? { danger: true } : {}),
    })
    if (ok && await act(() => client.hireStaff(into, h.id, out?.id))) setPicked(h.id)
  }

  return (
    <section className="sd">
      <ScreenStateNotices loading={loading} error={error} empty={!data} emptyText="No staff to show." />
      {data && (
        <>
          <header className="sd-top">
            <div className="sd-title">
              <h2>{t('screen.staffDeals')}</h2>
              <span>{data.waiting > 0
                ? data.open ? `${data.waiting} to settle by ${data.deadline}` : `${data.waiting} without a deal`
                : data.open ? 'Everyone is settled' : 'New deals are done in May and June'}</span>
            </div>
            <Budget money={data.money} owed={data.owed} />
            <label className="sd-switch" title="He signs the men worth keeping at a fair price and tells you what he did">
              <input
                type="checkbox" checked={data.mode === 'agm'} disabled={busy}
                onChange={(e) => { void act(() => client.setStaffDealsMode(e.target.checked ? 'agm' : 'gm')) }}
              />
              <span>{data.agmName} does the staff deals</span>
            </label>
            {data.mode === 'gm' && data.waiting > 1 && (
              <button className="btn btn-sm" disabled={busy} onClick={() => { void act(() => client.agmStaffDeals()) }}>Leave these {data.waiting} to him</button>
            )}
          </header>

          <div className="sd-body">
            <nav className="sd-list" aria-label="Staff">
              {data.emptyDesks.map((d, i) => (
                <button key={`${d.role}${i}`} className={`sd-row is-empty${picked === `desk:${i}:${d.role}` ? ' is-on' : ''}`} onClick={() => setPicked(`desk:${i}:${d.role}`)}>
                  <span className="sd-chair" aria-hidden />
                  <span className="sd-who"><b>Empty chair</b><small>{d.job}. {d.who} left</small></span>
                </button>
              ))}
              {data.rows.map((r) => (
                <button key={r.id} className={`sd-row is-${r.status}${!emptyDesk && row?.id === r.id ? ' is-on' : ''}`} aria-current={!emptyDesk && row?.id === r.id} onClick={() => setPicked(r.id)}>
                  <PlayerFace faceId={r.faceId} name={r.name} size={30} />
                  <span className="sd-who"><b>{r.name}</b><small>{r.job}</small></span>
                  <span className="sd-terms"><b>{pay(r.pay)}</b><small>{r.talk?.suitor ? `${r.talk.suitor} called` : r.status === 'open' ? 'Deal is up' : r.term}</small></span>
                </button>
              ))}
            </nav>

            <main className="sd-man">
              {emptyDesk && (
                <div className="sd-panel sd-offer">
                  <h3>{emptyDesk.job}: empty chair</h3>
                  <p>{emptyDesk.who} left on July 1. Hire from the list, or leave it: {data.agmName} finds somebody to cover the season by opening night.</p>
                  <div className="sd-actions"><button className="btn btn-ghost small" disabled={busy} onClick={() => { void act(() => client.closeStaffDesk(emptyDesk.role)); setPicked(null) }}>Do without the job</button></div>
                </div>
              )}
              {row && (
                <ManCase
                  key={row.id} row={row} view={data} busy={busy}
                  onOpen={() => (row.role === 'scout' ? nav.navigate('scoutProfile', { scoutId: row.id }) : nav.navigate('staffProfile', { staffId: row.id }))}
                  onOffer={(s, y) => act(() => client.offerStaffDeal(row.id, s, y), true)}
                  onAgm={() => act(() => client.agmStaffDeals(row.id))}
                  onLetGo={() => { void letGo(row) }}
                />
              )}
            </main>

            <aside className="sd-side">
              {role && (
                <div className="sd-panel sd-market">
                  <h4>{PLURAL[role]} looking for work</h4>
                  <ul>
                    {(data.market[role] ?? []).map((h) => (
                      <li key={h.id}>
                        <div className="sd-hire-head"><b>{h.name}</b><StarRating value={h.stars} size={12} title={`By reputation: ${h.stars} of 5 stars`} /></div>
                        <small>{[h.note ?? h.specialty, h.was ? `was with ${h.was}` : undefined].filter(Boolean).join(', ') || h.demeanor}</small>
                        <div className="sd-hire-foot">
                          <span>{pay(h.pay)}, {years(h.years)}</span>
                          <button className="btn btn-ghost small" disabled={busy} onClick={() => { void hire(h, role, row) }}>{row ? 'Hire instead' : 'Hire'}</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.done.length > 0 && (
                <div className="sd-panel sd-done">
                  <h4>Done for {data.season}</h4>
                  <ul>{data.done.map((l, i) => <li key={i}>{l}</li>)}</ul>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </section>
  )
}

function Budget({ money, owed }: { money: StaffDealsView['money']; owed: StaffDealsView['owed'] }): JSX.Element {
  const used = money.staff + money.owed
  const pct = (n: number): string => `${Math.min(100, (n / Math.max(1, money.budget)) * 100)}%`
  const tip = [
    `The owner's budget for the staff is ${pay(money.budget)}. He pays the head coach himself.`,
    ...owed.map((o) => `${o.name}: ${pay(o.pay)} a year until ${o.until}, or until he is hired.`),
  ].join('\n')
  return (
    <div className="sd-budget" title={tip}>
      <div className="sd-budget-words">
        <span>Staff budget <b>{pay(money.budget)}</b></span>
        <span><b>{pay(Math.max(0, money.budget - used))}</b> left{money.owed > 0 ? `, ${pay(money.owed)} to men who left` : ''}</span>
      </div>
      <div className="sd-bar"><i style={{ width: pct(money.staff) }} /><i className="is-owed" style={{ width: pct(money.owed) }} /></div>
      <small>Head coach {pay(money.coach)}{money.owedCoach > 0 ? `, and ${pay(money.owedCoach)} to the last one` : ''}, paid by the owner</small>
    </div>
  )
}

function ManCase(props: {
  row: StaffDealRowView
  view: StaffDealsView
  busy: boolean
  onOpen: () => void
  onOffer: (salary: number, years: number) => Promise<boolean>
  onAgm: () => Promise<boolean>
  onLetGo: () => void
}): JSX.Element {
  const { row, view, busy } = props
  const talk = row.talk
  const [salary, setSalary] = useState(talk?.ask ?? row.pay)
  const [term, setTerm] = useState(talk?.years ?? 2)
  // When he names a new number the offer follows it down.
  useEffect(() => { if (talk) setSalary((s) => Math.min(s, talk.ask)) }, [talk?.ask]) // eslint-disable-line react-hooks/exhaustive-deps
  const step = talk?.step ?? 5000
  const isAgm = row.role === 'assistantGM'
  return (
    <>
      <div className="sd-panel sd-head">
        <PlayerFace faceId={row.faceId} name={row.name} size={60} />
        <div className="sd-head-who">
          <h3><button className="sd-name" onClick={props.onOpen}>{row.name}</button></h3>
          <div className="muted">{[row.job, row.specialty, row.demeanor].filter(Boolean).join(', ')}</div>
          <StarRating value={row.stars} size={15} />
        </div>
        <dl>
          <div><dt>Pay</dt><dd>{pay(row.pay)}</dd></div>
          <div><dt>Deal</dt><dd>{row.status === 'open' ? `Ends ${view.deadline}` : row.term}</dd></div>
          {row.since && <div><dt>Here since</dt><dd>{row.since}</dd></div>}
        </dl>
      </div>

      <div className="sd-panel sd-case">
        {row.record && <p className="sd-record">{row.record}</p>}
        {(row.forHim.length > 0 || row.against.length > 0) && (
          <div className="sd-cols">
            {row.forHim.length > 0 && <div><h4>For him</h4><ul className="is-for">{row.forHim.map((l) => <li key={l}>{l}</li>)}</ul></div>}
            {row.against.length > 0 && <div><h4>Against him</h4><ul className="is-against">{row.against.map((l) => <li key={l}>{l}</li>)}</ul></div>}
          </div>
        )}
        {row.leans.length > 0 && <div><h4>How he sees it</h4>{row.leans.map((l) => <p key={l}>{l}</p>)}</div>}
        {row.agm && <blockquote><p>{row.agm}</p><cite>{view.agmName}, assistant GM</cite></blockquote>}
        {!row.record && row.forHim.length + row.against.length + row.leans.length === 0 && !row.agm && (
          <p className="muted">No record on him yet. It builds from the calls he makes in meetings{row.role === 'scout' ? ' and the kids he puts forward' : ''}.</p>
        )}
      </div>

      {talk ? (
        <div className="sd-panel sd-offer">
          {talk.suitor && <p className="sd-suitor">{talk.suitor} called about him. Without a deal by {view.deadline} he goes there.</p>}
          <p className="sd-ask">He asks <b>{pay(talk.ask)}</b> for <b>{years(talk.years)}</b>.{talk.final ? ' That is his last number.' : ''}</p>
          {talk.said && <p className="sd-said" role="status">“{talk.said}”</p>}
          <div className="sd-controls">
            <div className="sd-step" role="group" aria-label="Salary">
              <button className="btn btn-sm" aria-label="Offer less" disabled={busy || salary <= step} onClick={() => setSalary((s) => Math.max(step, s - step))}>-</button>
              <output>{pay(salary)}</output>
              <button className="btn btn-sm" aria-label="Offer more" disabled={busy || salary >= talk.ask * 1.2} onClick={() => setSalary((s) => s + step)}>+</button>
            </div>
            <div className="sd-step" role="group" aria-label="Term">
              {[1, 2, 3, 4].map((y) => (
                <button key={y} className={`btn btn-sm${term === y ? ' btn-primary' : ' btn-ghost'}`} aria-pressed={term === y} disabled={busy} onClick={() => setTerm(y)}>{y}</button>
              ))}
              <span className="muted small">{term === 1 ? 'year' : 'years'}</span>
            </div>
            <button className="btn btn-primary" disabled={busy} onClick={() => { void props.onOffer(salary, term) }}>
              {salary === talk.ask && term === talk.years ? 'Give him what he asks' : 'Make the offer'}
            </button>
            {(salary !== talk.ask || term !== talk.years) && (
              <button className="btn btn-ghost" disabled={busy} onClick={() => { void props.onOffer(talk.ask, talk.years) }}>Give him what he asks</button>
            )}
          </div>
          <div className="sd-actions">
            {!isAgm && <button className="btn btn-ghost small" disabled={busy} onClick={() => { void props.onAgm() }}>Let {view.agmName} handle him</button>}
            {row.canLetGo
              ? <button className="btn btn-ghost small" disabled={busy} onClick={props.onLetGo}>Let him go</button>
              : <span className="muted small">You need somebody in this job. To move on, hire his replacement.</span>}
          </div>
          <small className="muted">{talk.suitor ? '' : !view.open ? 'He works this season on his old pay. Sign him any day.'
            : `Leave it and he works next season on ${pay(row.pay)}, without a deal.`}</small>
        </div>
      ) : (
        <div className="sd-panel sd-offer">
          <p>{row.status === 'cover' ? 'He covers this season only. Hire somebody for the job any day.' : row.owedIfLetGo ? `Under contract. If you let him go, ${row.owedIfLetGo.charAt(0).toLowerCase()}${row.owedIfLetGo.slice(1)}` : 'Under contract.'}</p>
          {row.canLetGo && row.status === 'set' && <div className="sd-actions"><button className="btn btn-ghost small" disabled={busy} onClick={props.onLetGo}>Let him go</button></div>}
        </div>
      )}
    </>
  )
}
