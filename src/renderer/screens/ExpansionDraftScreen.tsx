/**
 * EXPANSION DRAFT — a new club takes one man from every other club (engine/league/expansion.ts).
 *
 * Left: the clubs, each with the man chosen from it. Middle: who a club left open, or everybody. Right: the rules still to
 * meet, the money, the offers on the phone and the club's protected list. The worker holds the draft; one act goes at a
 * time and the list goes in when every rule is met.
 */
import { useMemo, useRef, useState } from 'react'
import type { ExpansionAct, ExpansionDraftView, ExpansionOffer, ExpansionRow } from '@engine/league/expansion'
import type { TeamInfo } from '../../worker/protocol'
import type { SimClient } from '../../worker/client'
import { askChoice } from '../components/ChoiceDialog'
import { fmtMoney } from '../components/format'
import { Icons } from '../components/icons'
import { ClubCrest, MenuBackdrop, useMenuNav } from '../components/MenuKit'
import { Icon } from '../components/primitives'
import { PotentialStars, StarRating } from '../components/Stars'
import { toast } from '../components/store'
import { localeOf, t, useT, type MessageKey } from '../i18n'
import './fantasyDraft.css'
import './expansion.css'

type Show = 'all' | 'C' | 'W' | 'D' | 'G'
type SortKey = 'rank' | 'name' | 'age' | 'stars' | 'ceiling' | 'salary' | 'years'
const PAGE = 120

function lastLine(r: ExpansionRow): string {
  const l = r.last
  if (!l || l.gp === 0) return ''
  return `${l.w !== undefined ? t('fd.goalieLine', { gp: l.gp, w: l.w, gaa: ((l.ga ?? 0) / l.gp).toFixed(2) }) : t('fd.skaterLine', { gp: l.gp, g: l.g, a: l.a })} ${l.league}`
}

export function ExpansionDraftScreen(props: {
  client: SimClient
  team: TeamInfo
  first: ExpansionDraftView
  /** The other clubs, for their crests. */
  clubs: TeamInfo[]
  busy: boolean
  onDone: () => void
  /** Called with the draft after every act, so it can be kept. */
  onStep: (v: ExpansionDraftView) => void
  /** `kept`: something was done, and the draft waits on the main menu. Otherwise back to the club. */
  onBack: (kept: boolean) => void
}): JSX.Element {
  useT()
  const rootRef = useRef<HTMLDivElement>(null)
  const [v, setV] = useState(props.first)
  const [working, setWorking] = useState(false)
  const board = props.first.board ?? [], lists = props.first.lists ?? []
  const [clubId, setClubId] = useState(lists[0]?.teamId ?? '')
  const [everyone, setEveryone] = useState(false)
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; up: boolean }>({ key: 'rank', up: true })
  const [limit, setLimit] = useState(PAGE)
  const rowOf = useMemo(() => new Map(board.map((r) => [r.id, r])), [board])
  const listOf = useMemo(() => new Map(lists.map((l) => [l.teamId, l])), [lists])
  const infoOf = useMemo(() => new Map(props.clubs.map((c) => [c.teamId, c])), [props.clubs])
  const locked = working || props.busy
  const made = Object.keys(v.picks).length

  const leave = async (): Promise<void> => {
    const kept = made > 0 || v.offers.some((o) => o.asked || o.state !== 'open')
    if (kept && !(await askChoice({ title: t('xd.leaveTitle'), body: t('xd.leaveBody'), confirmLabel: t('xd.leave'), cancelLabel: t('common.cancel') }))) return
    props.onBack(kept)
  }
  useMenuNav(rootRef, { onBack: locked ? undefined : () => void leave(), enabled: !locked })

  const act = async (a: ExpansionAct): Promise<void> => {
    if (locked) return
    setWorking(true)
    try {
      const res = await props.client.expansionAct(a)
      if (res.type === 'error') toast(res.message, 'error')
      else if (res.type === 'expansionDraft') {
        setV(res.draft)
        props.onStep(res.draft)
        if (res.refused) toast(t(`xd.no.${res.refused}` as MessageKey), 'error')
      }
    } finally { setWorking(false) }
  }
  const handIn = async (): Promise<void> => {
    if (await askChoice({ title: t('xd.doneTitle'), body: t('xd.doneBody', { team: props.team.name }), confirmLabel: t('xd.done'), cancelLabel: t('common.cancel') })) props.onDone()
  }
  const look = (teamId: string): void => { setClubId(teamId); setEveryone(false); setQuery(''); setShow('all') }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const val = (r: ExpansionRow): number | string => (sort.key === 'name' ? r.name : r[sort.key] ?? -1)
    const list = board.filter((r) => (everyone || r.teamId === clubId) && (show === 'all' || r.position === show)
      && (!q || r.name.toLowerCase().includes(q) || listOf.get(r.teamId)?.abbr.toLowerCase() === q))
    if (sort.key === 'rank' && sort.up) return list
    return list.sort((a, b) => {
      const x = val(a), y = val(b)
      const d = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)
      return (sort.up ? d : -d) || a.rank - b.rank
    })
  }, [board, everyone, clubId, show, query, sort, listOf])

  const head = (key: SortKey, label: string, cls = ''): JSX.Element => (
    <button className={`fd-h ${cls}${sort.key === key ? ' on' : ''}`} aria-label={label}
      onClick={() => setSort((s) => s.key === key ? { key, up: !s.up } : { key, up: key === 'rank' || key === 'name' || key === 'age' })}>
      {label}{sort.key === key ? (sort.up ? ' ▴' : ' ▾') : ''}
    </button>
  )
  const club = listOf.get(clubId)
  const advised = v.advice[clubId] ? rowOf.get(v.advice[clubId]!) : undefined
  const offerRow = (o: ExpansionOffer): JSX.Element => {
    const line = t(`xd.offer.${o.kind}` as MessageKey, {
      club: listOf.get(o.teamId)?.name ?? '', name: rowOf.get(o.playerId)?.name ?? '',
      picks: new Intl.ListFormat(localeOf(), { type: 'conjunction' }).format(o.picks.map((p) => t('xd.pick', { year: p.year, round: p.round }))),
    })
    return (
      <li key={o.id} className={o.state} data-testid={`xd-offer-${o.id}`}>
        <button className="xd-line" onClick={() => look(o.teamId)}>{line}</button>
        {o.state === 'open' && o.asked && <small>{t(`xd.${o.asked}` as MessageKey)}</small>}
        {o.state !== 'open' && <small>{t(`xd.${o.state}` as MessageKey)}</small>}
        <div className="xd-do">
          {o.state === 'open' ? (
            <>
              <button className="mk-chip on" disabled={locked} onClick={() => void act({ kind: 'offer', id: o.id, answer: 'accept' })} data-nav>{t('xd.accept')}</button>
              {!o.asked && <button className="mk-chip" disabled={locked} onClick={() => void act({ kind: 'offer', id: o.id, answer: 'more' })} data-nav>{t('xd.more')}</button>}
              <button className="mk-chip" disabled={locked} onClick={() => void act({ kind: 'offer', id: o.id, answer: 'decline' })} data-nav>{t('xd.decline')}</button>
            </>
          ) : <button className="mk-chip" disabled={locked} onClick={() => void act({ kind: 'offer', id: o.id, answer: 'undo' })} data-nav>{t('xd.undo')}</button>}
        </div>
      </li>
    )
  }
  const rule = (label: string, have: number, need: number): JSX.Element => (
    <div className={have >= need ? 'ok' : ''}><span>{label}</span><b>{t('xd.count', { have, need })}</b></div>
  )

  return (
    <div className="menu-root fd-root" ref={rootRef} data-testid="expansion-draft">
      <MenuBackdrop scene="fe-board" tone="work" />
      <header className="fd-top">
        <button className="mk-back" onClick={() => void leave()} disabled={locked} data-nav><Icon size={16}><Icons.Back /></Icon> {t('common.back')}</button>
        <h1 className="ms-title">{t('xd.title')}</h1>
        <div className="fd-clock"><strong>{props.team.name}</strong><span>{t('xd.lede')}</span></div>
        <span className="fd-gap" />
        <button className="mk-ghost" onClick={() => void act({ kind: 'reset' })} disabled={locked || made === 0} data-nav>{t('xd.reset')}</button>
        <button className="mk-ghost" onClick={() => void act({ kind: 'rest' })} disabled={locked} data-nav data-testid="xd-rest">{t('xd.rest')}</button>
        <button className="mk-cta" onClick={() => void handIn()} disabled={locked || v.open.length > 0} data-nav data-testid="xd-done">{t('xd.done')}</button>
      </header>
      <main className="fd-body xd-body">
        <nav className="fd-side xd-clubs" aria-label={t('xd.clubs')}>
          {lists.map((l) => {
            const p = v.picks[l.teamId] ? rowOf.get(v.picks[l.teamId]!) : undefined
            const c = infoOf.get(l.teamId)
            const ringing = v.offers.some((o) => o.teamId === l.teamId && o.state === 'open')
            return (
              <button key={l.teamId} className={`xd-club${l.teamId === clubId && !everyone ? ' on' : ''}`} onClick={() => look(l.teamId)} aria-label={l.name} data-nav>
                <ClubCrest abbr={l.abbr} name={l.name} colors={c?.colors} identity={c?.identity} size={22} />
                <b>{l.abbr}</b>
                <span className={p ? '' : 'dim'}>{p ? <>{p.name} <small>{p.position}</small></> : t('xd.open')}</span>
                {ringing && <i title={t('xd.calls')}><Icon size={14}><Icons.Phone /></Icon></i>}
              </button>
            )
          })}
        </nav>
        <section className="fd-board">
          <div className="fd-filters">
            <div className="mk-chips" role="radiogroup" aria-label={t('fd.show')}>
              <button className={`mk-chip${!everyone ? ' on' : ''}`} role="radio" aria-checked={!everyone} onClick={() => setEveryone(false)} data-nav>{club?.abbr ?? t('xd.this')}</button>
              <button className={`mk-chip${everyone ? ' on' : ''}`} role="radio" aria-checked={everyone} onClick={() => { setEveryone(true); setLimit(PAGE) }} data-nav data-testid="xd-everyone">{t('xd.everyone')}</button>
            </div>
            <div className="mk-chips" role="radiogroup" aria-label={t('fd.show')}>
              {(['all', 'C', 'W', 'D', 'G'] as Show[]).map((k) => <button key={k} className={`mk-chip${show === k ? ' on' : ''}`} role="radio" aria-checked={show === k} onClick={() => { setShow(k); setLimit(PAGE) }} data-nav>{t(`fd.show.${k}` as MessageKey)}</button>)}
            </div>
            <input className="input fd-search" value={query} placeholder={t('fd.search')} aria-label={t('fd.search')} onChange={(e) => { setQuery(e.target.value); if (e.target.value) setEveryone(true); setLimit(PAGE) }} />
          </div>
          {advised && !everyone && <p className="fd-advice xd-advice">{t('xd.advice', { name: advised.name, club: club?.name ?? '' })}</p>}
          <div className="fd-row fd-head xd-row">
            {head('rank', '#', 'num')}{head('name', t('fd.col.name'))}{head('age', t('fd.col.age'), 'num')}{head('stars', t('fd.col.now'))}{head('ceiling', t('fd.col.ceiling'))}
            {head('salary', t('fd.col.salary'), 'num')}{head('years', t('fd.col.years'), 'num')}<span />
          </div>
          <div className="fd-list" data-testid="xd-board">
            {rows.slice(0, limit).map((r) => {
              const mine = v.picks[r.teamId] === r.id
              return (
                <div className={`fd-row xd-row${mine ? ' mine' : ''}`} key={r.id}>
                  <span className="num dim">{r.rank}</span>
                  <span className="fd-name"><b>{r.name}</b><small>{[r.position, listOf.get(r.teamId)?.abbr, lastLine(r)].filter(Boolean).join(' · ')}</small></span>
                  <span className="num">{r.age}</span>
                  <span><StarRating value={r.stars} size={12} /></span>
                  <span>{r.ceiling !== undefined && <PotentialStars stars={r.ceiling} />}</span>
                  <span className="num">{fmtMoney(r.salary)}</span>
                  <span className="num">{r.years}</span>
                  <span className="fd-do">
                    <button className={`mk-chip${mine ? ' on' : ' fd-take'}`} aria-pressed={mine} disabled={locked} onClick={() => void act(mine ? { kind: 'clear', teamId: r.teamId } : { kind: 'take', id: r.id })} data-nav>{t(mine ? 'xd.taken' : 'xd.take')}</button>
                  </span>
                </div>
              )
            })}
            {rows.length === 0 && <p className="fd-none">{t('fd.none')}</p>}
            {rows.length > limit && <button className="mk-ghost fd-more" onClick={() => setLimit(limit + PAGE * 2)}>{t('fd.more', { count: rows.length - limit })}</button>}
          </div>
        </section>
        <aside className="fd-side">
          <section className="fd-club">
            <ClubCrest name={props.team.name} abbr={props.team.abbreviation} colors={props.team.colors} identity={props.team.identity} size={44} />
            <div><h2>{props.team.name}</h2><div className="dim">{t('xd.whole', { used: fmtMoney(v.capUsed), cap: fmtMoney(v.cap) })}</div></div>
          </section>
          <div className="fd-money xd-money"><i style={{ width: `${Math.min(100, (100 * v.capUsed) / v.cap)}%` }} /><u style={{ left: `${(100 * v.floor) / v.cap}%` }} /></div>
          {made > 0 && (
            <div className="xd-morning" data-testid="xd-morning">
              <h3>{t('xd.morning')}</h3>
              <div><span>{t('xd.big')}</span><b>{t('xd.menFor', { count: v.morning.big, amount: fmtMoney(v.morning.used) })}</b></div>
              <div><span>{t('xd.farm')}</span><b>{v.morning.farm}</b></div>
              <div><span>{t('xd.room')}</span><b>{fmtMoney(v.morning.room)}</b></div>
            </div>
          )}
          <div className="xd-rules">
            {rule(t('xd.men'), made, lists.length)}{rule(t('xd.F'), v.count.F, v.min.F)}{rule(t('xd.D'), v.count.D, v.min.D)}{rule(t('xd.G'), v.count.G, v.min.G)}
          </div>
          {v.open.includes('over') && <p className="fd-legend bad">{t('xd.over', { amount: fmtMoney(v.capUsed - v.cap) })}</p>}
          {v.open.includes('floor') && <p className="fd-legend">{t('xd.floor', { amount: fmtMoney(v.floor) })}</p>}
          {v.open.length === 0 && <p className="fd-legend xd-ready">{t('xd.ready')}</p>}
          {v.offers.length > 0 && <><h3>{t('xd.offers')}</h3><ul className="xd-offers">{v.offers.map(offerRow)}</ul></>}
          {club && (
            <>
              <h3>{t('xd.kept', { club: club.name })}</h3>
              <ul className="xd-kept">{club.kept.map((k) => <li key={k.id}><b>{k.position}</b> {k.name}{k.must && <small> {t('xd.must')}</small>}</li>)}</ul>
              {club.waived && <p className="fd-legend">{t('xd.waived', { names: club.waived.join(', ') })}</p>}
            </>
          )}
          <p className="fd-legend xd-how">{t('xd.how')}</p>
        </aside>
      </main>
    </div>
  )
}
