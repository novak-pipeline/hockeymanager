/**
 * Job Market (queue 11b): everybody looking for a staff job, on one list like the Free Agents page. A tag for the job,
 * filters and sorting on the left; the man picked on the right with his 1 to 20 sheet, who he would replace, and the offer.
 */
import { useEffect, useMemo, useState } from 'react'
import type { StaffDealRole, StaffMarketRowView, StaffMarketView } from '../../engine/career/views'
import type { WorkerResponse } from '../../worker/protocol'
import { askChoice } from '../components/ChoiceDialog'
import { FlagIcon } from '../components/FlagIcon'
import { fmtMoney, rosterFitWord } from '../components/format'
import { PlayerLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { StarRating } from '../components/Stars'
import { bumpRefresh, toast } from '../components/store'
import { ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { t } from '../i18n'
import { DEFAULT_STAFF_FILTERS, activeStaffFilters, filterStaff, knowsOf, type StaffFilters } from '../lib/staffMarketFilters'
import { STAFF_ATTR_GROUPS, staffAttrColor } from './TeamScreen'
import './staffDeals.css'
import './jobMarket.css'

const JOBS: Array<[StaffFilters['role'], string]> = [
  ['all', 'Everybody'], ['headCoach', 'Head coaches'], ['assistantCoach', 'Assistant coaches'], ['scout', 'Scouts'],
  ['assistantGM', 'Assistant GMs'], ['physio', 'Physios'], ['dataAnalyst', 'Analysts'], ['former', 'Former players'],
]
const ONE: Record<StaffDealRole, string> = {
  headCoach: 'head coach', assistantCoach: 'assistant coaches', scout: 'scouts', assistantGM: 'assistant GM', physio: 'physios', dataAnalyst: 'analyst',
}
const ATTRS = STAFF_ATTR_GROUPS.flatMap((g) => g.attrs) as Array<[string, string]>
const attrName = (k: string): string => ATTRS.find(([key]) => key === k)?.[1] ?? k
const NATIONS = new Set(['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia'])
const years = (n: number): string => `${n} ${n === 1 ? 'year' : 'years'}`
const pay = (n: number): string => (n < 1_000_000 ? `$${n.toLocaleString('en-US')}` : fmtMoney(n))
const fitColor = (n: number): string => (n >= 78 ? 'var(--success)' : n >= 66 ? 'var(--accent)' : n >= 55 ? 'var(--warning)' : 'var(--danger)')
/** The two lines that matter most for his job, for the list. */
const best = (r: StaffMarketRowView): Array<[string, number]> => Object.entries(r.attributes).sort((a, b) => b[1] - a[1]).slice(0, 2)

const COLS = sortColumns<StaffMarketRowView>()([
  { key: 'name', label: 'Name', value: (r) => r.name },
  { key: 'job', label: 'Job', value: (r) => r.job },
  { key: 'stars', label: 'Reputation', value: (r) => r.stars, title: 'What the league says about him. It can be a step off.' },
  { key: 'knows', label: 'Knows', value: (r) => (r.system ? r.fit : knowsOf(r) || null), title: 'A coach: his system and how it suits your roster. A scout: the country he knows.' },
  { key: 'best', label: 'Best at', value: (r) => best(r)[0]?.[1] },
  { key: 'seasons', label: 'Seasons', value: (r) => r.seasons, align: 'right', title: 'How long a scout has been in the game. It sets his pay.' },
  { key: 'ask', label: 'Asks', value: (r) => r.ask, align: 'right' },
])

/** Only scouts are paid by their seasons, so only their list has the column. */
const NO_SEASONS = COLS.filter((c) => c.key !== 'seasons')

const shortDate = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function JobMarketScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error } = useScreenData<StaffMarketView>(() => client.getStaffMarket(), (r) => (r.type === 'staffMarket' ? r.market : null))
  const [f, setF] = useState<StaffFilters>(DEFAULT_STAFF_FILTERS)
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<StaffFilters>): void => setF((x) => ({ ...x, ...p }))

  const rows = data?.rows ?? []
  const list = useMemo(() => (data ? filterStaff(data.rows, f, { left: data.left, coachCeiling: data.coachCeiling }) : []), [data, f])
  const cols = f.role === 'scout' ? COLS : NO_SEASONS
  const { sorted, sortKey, dir, sortBy } = useTableSort(list, cols, { key: 'stars' })
  const man = rows.find((r) => r.id === picked) ?? sorted[0]
  const inJob = rows.filter((r) => f.role === 'all' || f.role === 'former' || r.role === f.role)
  const knows = [...new Set(inJob.map(knowsOf).filter(Boolean))].sort()
  const attrs = ATTRS.filter(([k]) => inJob.some((r) => r.attributes[k] !== undefined) && !f.attrs.some((a) => a.key === k))
  const on = activeStaffFilters(f)

  const act = async (run: () => Promise<WorkerResponse>): Promise<boolean> => {
    setBusy(true)
    try {
      const r = await run()
      if (r.type === 'staffMarket') {
        // What he says back is on the card; only news and refusals are worth a toast.
        if (r.message && (r.signed || !r.ok)) toast(r.message, r.ok ? 'success' : 'error')
        bumpRefresh()
        return !!r.signed
      }
      if (r.type === 'coachHireResult') { toast(r.message, r.ok ? 'info' : 'error'); bumpRefresh(); return r.ok }
      if (r.type === 'error') toast(r.message, 'error')
      return false
    } finally { setBusy(false) }
  }

  const fireCoach = async (name: string, owed?: string): Promise<void> => {
    const ok = await askChoice({
      title: `Let ${name} go?`, body: `${owed ? `${owed} ` : ''}A caretaker runs the bench until you hire.`,
      confirmLabel: 'Let him go', cancelLabel: 'Keep him', danger: true,
    })
    if (ok) await act(() => client.fireCoach())
  }

  return (
    <section className="sd jm">
      <ScreenStateNotices loading={loading && !data} error={error} empty={!data} emptyText="Nobody to show." />
      {data && (
        <>
          <header className="sd-top">
            <div className="sd-title">
              <h2>{t('screen.jobMarket')}</h2>
              <span>{rows.length} looking for work</span>
            </div>
            <div className="jm-money">
              {(data.askPct ?? 0) > 0 && <span title={t('gm.name.coaches', { n: data.askPct! })}>{t('jobMarket.yourName', { n: data.askPct! })}</span>}
              <span title="Everybody but the head coach is paid out of this">Staff budget left <b>{pay(Math.max(0, data.left))}</b></span>
              <span title="The owner pays the head coach himself">Head coach, up to <b>{pay(data.coachCeiling)}</b></span>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={() => nav.navigate('staffDeals')}>Your staff's deals</button>
          </header>

          <div className="jm-body">
            <main className="sd-panel jm-main">
              {(data.taken?.length ?? 0) > 0 && (
                <div className="jm-taken">
                  <b>{t('jobMarket.taken')}</b>
                  <ul>
                    {data.taken!.map((x) => (
                      <li key={`${x.id}|${x.on}`} className={x.ours ? 'is-ours' : ''}>
                        {x.retired ? t('jobMarket.retired', { name: x.name }) : t('jobMarket.signed', { name: x.name, club: x.club })}
                        <small>{shortDate(x.on)}{x.ours ? `, ${t('jobMarket.wasOurs')}` : x.was ? `, ${t('jobMarket.was', { club: x.was })}` : ''}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="jm-tabs" role="group" aria-label="Job">
                {JOBS.map(([k, label]) => {
                  const n = k === 'all' ? rows.length : k === 'former' ? rows.filter((r) => r.former).length : rows.filter((r) => r.role === k).length
                  return n === 0 && k !== 'all' ? null : (
                    <button key={k} className={`chip${f.role === k ? ' chip-accent' : ''}`} aria-pressed={f.role === k} onClick={() => set({ role: k, knows: '', attrs: [] })}>{label} {n}</button>
                  )
                })}
              </div>
              <div className="jm-filters">
                <input className="input" placeholder="Search…" aria-label="Search" value={f.text} onChange={(e) => set({ text: e.target.value })} />
                <select className="select" aria-label="Stars" value={f.stars} onChange={(e) => set({ stars: Number(e.target.value) })}>
                  <option value={0}>Any stars</option>{[2, 2.5, 3, 3.5, 4, 4.5].map((n) => <option key={n} value={n}>{n} stars and up</option>)}
                </select>
                <select className="select" aria-label="Price" value={String(f.price)} onChange={(e) => set({ price: e.target.value === 'budget' ? 'budget' : Number(e.target.value) })}>
                  <option value="0">Any price</option><option value="budget">Fits the budget</option>
                  {[100_000, 150_000, 200_000, 400_000, 750_000, 1_500_000, 3_000_000].map((n) => <option key={n} value={n}>Up to {pay(n)}</option>)}
                </select>
                {knows.length > 0 && (
                  <select className="select" aria-label="Knows" value={f.knows} onChange={(e) => set({ knows: e.target.value })}>
                    <option value="">{f.role === 'scout' ? 'Any region' : 'Any specialty'}</option>{knows.map((k) => <option key={k}>{k}</option>)}
                  </select>
                )}
                {f.role === 'scout' && (
                  <select className="select" aria-label="Seasons in the game" value={f.seasons} onChange={(e) => set({ seasons: Number(e.target.value) })}>
                    <option value={0}>Any experience</option>{[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n} seasons and up</option>)}
                  </select>
                )}
                {f.attrs.map((a) => (
                  <span key={a.key} className="chip jm-attr">
                    {attrName(a.key)}
                    <input type="number" min={1} max={20} value={a.min} aria-label={`${attrName(a.key)}, at least`}
                      onChange={(e) => set({ attrs: f.attrs.map((x) => (x.key === a.key ? { ...x, min: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } : x)) })} />
                    <button aria-label={`Remove ${attrName(a.key)}`} onClick={() => set({ attrs: f.attrs.filter((x) => x.key !== a.key) })}>×</button>
                  </span>
                ))}
                {f.attrs.length < 4 && attrs.length > 0 && (
                  <select className="select" aria-label="Add an attribute" value="" onChange={(e) => { if (e.target.value) set({ attrs: [...f.attrs, { key: e.target.value, min: 12 }] }) }}>
                    <option value="">Add an attribute</option>{attrs.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                )}
                {on + Number(f.text !== '') > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setF({ ...DEFAULT_STAFF_FILTERS, role: f.role })}>Clear</button>}
              </div>
              <div className="jm-table">
                <table className="table">
                  <thead><tr><SortHeaders columns={cols} sortKey={sortKey} dir={dir} onSort={sortBy} /></tr></thead>
                  <tbody>
                    {sorted.map((r) => (
                      <tr key={r.id} className={man?.id === r.id ? 'is-on' : ''} onClick={() => setPicked(r.id)}>
                        <td>
                          <button className="jm-who" aria-pressed={man?.id === r.id} onClick={() => setPicked(r.id)}>
                            <PlayerFace faceId={r.faceId} name={r.name} size={26} />
                            <span><b>{r.name}{r.starred && <span className="jm-star" title={t('jobMarket.short')}> ★</span>}</b><small>{r.former ? `${r.former.playedForYou ? 'Played for you' : 'Former player'}, ${r.former.games} games` : r.was ? `Was with ${r.was}` : r.demeanor}</small></span>
                          </button>
                        </td>
                        <td><span className={`chip jm-tag is-${r.role}`}>{r.job}</span></td>
                        <td><StarRating value={r.stars} size={12} title={`By reputation: ${r.stars} of 5 stars`} /></td>
                        <td>{r.system ? <>{r.system}<small className="jm-fit" style={{ color: fitColor(r.fit ?? 0) }}>{rosterFitWord(r.fit ?? 0)} fit</small></>
                          : <span className="jm-knows">{NATIONS.has(knowsOf(r)) && <FlagIcon nationality={knowsOf(r)} size={13} />}{knowsOf(r) || 'All round'}</span>}</td>
                        <td>{best(r).map(([k, v]) => <span key={k} className="jm-best">{attrName(k)} <b style={{ color: staffAttrColor(v) }}>{v}</b></span>)}</td>
                        {f.role === 'scout' && <td className="num">{r.seasons ?? ''}</td>}
                        <td className="num">{pay(r.ask)}{r.talk && <small {...(r.talk.rival ? { className: 'jm-rival', title: t('jobMarket.rival', { club: r.talk.rival.club, date: shortDate(r.talk.rival.by) }) } : {})}>in talks</small>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {sorted.length === 0 && <p className="muted jm-none">Nobody on the market fits all of that.</p>}
              </div>
            </main>
            {man && (
              <Man key={man.id} man={man} view={data} busy={busy}
                onOffer={(s, y, out) => act(() => client.offerStaffJob(man.id, s, y, out))}
                onStar={() => { void act(() => client.starStaffMan(man.id)) }}
                onFireCoach={(name, owed) => { void fireCoach(name, owed) }} />
            )}
          </div>
        </>
      )}
    </section>
  )
}

function Man({ man, view, busy, onOffer, onStar, onFireCoach }: {
  man: StaffMarketRowView
  view: StaffMarketView
  busy: boolean
  onOffer: (salary: number, years: number, replacesId?: string) => Promise<boolean>
  onStar: () => void
  onFireCoach: (name: string, owed?: string) => void
}): JSX.Element {
  const nav = useNav()
  const mine = view.mine.filter((m) => m.role === man.role)
  const single = view.max[man.role] === 1
  const full = mine.length >= view.max[man.role]
  const weakest = [...mine].sort((a, b) => a.stars - b.stars)[0]
  // A chair with one man in it is his to lose; a department with room takes the new man on top.
  const [out, setOut] = useState<string>(full ? weakest?.id ?? '' : '')
  const [salary, setSalary] = useState(man.ask)
  const [term, setTerm] = useState(man.years)
  useEffect(() => setSalary((s) => Math.min(s, man.ask)), [man.ask])
  const going = mine.find((m) => m.id === out)
  const asks = salary === man.ask && term === man.years

  const offer = async (s: number, y: number): Promise<void> => {
    if (going) {
      const ok = await askChoice({
        title: `Give ${going.name}'s job to ${man.name}?`,
        body: `${years(y)} at ${pay(s)} a year. If he says yes, ${going.name} leaves today. ${going.owed ?? 'Nothing is owed to him.'}`,
        confirmLabel: 'Make the offer', cancelLabel: 'Not now', danger: true,
      })
      if (!ok) return
    }
    await onOffer(s, y, single ? undefined : going?.id)
  }

  return (
    <aside className="jm-man">
      <div className="sd-panel jm-card">
        <div className="sd-head">
          <PlayerFace faceId={man.faceId} name={man.name} size={52} />
          <div className="sd-head-who">
            <h3>{man.former ? <PlayerLink playerId={man.former.playerId} name={man.name} /> : man.name}</h3>
            <div className="muted small">{[man.job, man.system ?? knowsOf(man), man.demeanor].filter(Boolean).join(', ')}</div>
            <StarRating value={man.stars} size={14} title={`By reputation: ${man.stars} of 5 stars`} />
          </div>
          <button className="btn btn-sm btn-ghost jm-short" aria-pressed={!!man.starred} disabled={busy} onClick={onStar}
            title={t(man.starred ? 'jobMarket.unstar' : 'jobMarket.star')} aria-label={t(man.starred ? 'jobMarket.unstar' : 'jobMarket.star')}>{man.starred ? '★' : '☆'}</button>
        </div>
        <p className="muted small">
          {man.former ? `Last played in ${man.former.lastSeason}${man.was ? ` for ${man.was}` : ''}. ${man.former.reason}`
            : [man.was && `Was with ${man.was}.`, man.seasons !== undefined && (man.seasons === 0 ? 'New to scouting.' : `${man.seasons} ${man.seasons === 1 ? 'season' : 'seasons'} in the game.`)].filter(Boolean).join(' ')}
        </p>
        <div className="jm-sheet">
          {ATTRS.filter(([k]) => man.attributes[k] !== undefined).map(([k, label]) => (
            <div key={k}><span>{label}</span><b style={{ color: staffAttrColor(man.attributes[k]!) }}>{man.attributes[k]}</b></div>
          ))}
        </div>
        <small className="muted">What the league says about him. You find out the rest once he works for you.</small>
      </div>

      <div className="sd-panel jm-card">
        <h4>{single ? `Your ${ONE[man.role]}` : `Your ${ONE[man.role]}, ${mine.length} of ${view.max[man.role]}`}</h4>
        <div className="jm-mine">
          {mine.length === 0 && <span className="muted">{single ? 'Nobody has the job.' : 'Nobody yet.'}</span>}
          {!single && !full && mine.length > 0 && (
            <label><input type="radio" name="out" checked={out === ''} onChange={() => setOut('')} /><span>He joins them</span></label>
          )}
          {mine.map((m) => (
            <label key={m.id} title={m.owed}>
              {!single && <input type="radio" name="out" checked={out === m.id} onChange={() => setOut(m.id)} />}
              <button className="sd-name" onClick={() => (m.role === 'scout' ? nav.navigate('scoutProfile', { scoutId: m.id }) : nav.navigate('staffProfile', { staffId: m.id }))}>{m.name}</button>
              <StarRating value={m.stars} size={11} />
              <span className="jm-pay">{pay(m.pay)}</span>
            </label>
          ))}
          {mine[0]?.system && <small className="muted">{mine[0].system}, <span style={{ color: fitColor(mine[0].fit ?? 0) }}>{rosterFitWord(mine[0].fit ?? 0)} fit</span>. {mine[0].term}.</small>}
          {man.role === 'headCoach' && mine[0] && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onFireCoach(mine[0]!.name, mine[0]!.owed)}>Let him go now</button>}
        </div>
      </div>

      <div className="sd-panel sd-offer">
        <p className="sd-ask">He asks <b>{pay(man.ask)}</b> for <b>{years(man.years)}</b>.</p>
        {man.talk?.said && <p className="sd-said" role="status">“{man.talk.said}”</p>}
        {man.talk?.rival && <p className="sd-said jm-said-rival" role="status" title={t('jobMarket.rival', { club: man.talk.rival.club, date: shortDate(man.talk.rival.by) })}>“{man.talk.rival.line}”</p>}
        <div className="sd-controls">
          <div className="sd-step" role="group" aria-label="Salary">
            <button className="btn btn-sm" aria-label="Offer less" disabled={busy || salary <= man.step} onClick={() => setSalary((s) => Math.max(man.step, s - man.step))}>-</button>
            <output>{pay(salary)}</output>
            <button className="btn btn-sm" aria-label="Offer more" disabled={busy || salary >= man.ask * 1.2} onClick={() => setSalary((s) => s + man.step)}>+</button>
          </div>
          <div className="sd-step" role="group" aria-label="Term">
            {[1, 2, 3, 4].map((y) => <button key={y} className={`btn btn-sm${term === y ? ' btn-primary' : ' btn-ghost'}`} aria-pressed={term === y} disabled={busy} onClick={() => setTerm(y)}>{y}</button>)}
            <span className="muted small">{term === 1 ? 'year' : 'years'}</span>
          </div>
        </div>
        <div className="sd-actions">
          <button className="btn btn-primary" disabled={busy} onClick={() => { void offer(salary, term) }}>{asks ? 'Give him what he asks' : 'Make the offer'}</button>
          {!asks && <button className="btn btn-ghost" disabled={busy} onClick={() => { void offer(man.ask, man.years) }}>Give him what he asks</button>}
        </div>
      </div>
    </aside>
  )
}
