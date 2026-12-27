/**
 * FANTASY DRAFT — the draft room a career opens with when every club is built from one pool (docs/LEAGUE-MODES.md §2).
 *
 * Left: the big board, filtered and sorted. Right: who is up, the money, his club so far, his queue and the last
 * picks. The worker holds the draft; this screen sends one act at a time and shows what comes back. When the rounds on
 * the clock are done, the staff fills out the club and the career opens.
 */
import { useMemo, useRef, useState } from 'react'
import type { FantasyAct, FantasyDraftView, FantasyRefusal, FantasyRow } from '@engine/league/fantasyDraft'
import type { TeamInfo } from '../../worker/protocol'
import type { SimClient } from '../../worker/client'
import { askChoice } from '../components/ChoiceDialog'
import { fmtMoney } from '../components/format'
import { Icons } from '../components/icons'
import { ClubCrest, MenuBackdrop, useMenuNav } from '../components/MenuKit'
import { Icon } from '../components/primitives'
import { PotentialStars, StarRating } from '../components/Stars'
import { toast } from '../components/store'
import { t, useT, type MessageKey } from '../i18n'
import './fantasyDraft.css'

type Show = 'all' | 'C' | 'W' | 'D' | 'G' | 'prospect' | 'pick'
type SortKey = 'rank' | 'name' | 'age' | 'stars' | 'ceiling' | 'salary' | 'years' | 'last'
const PAGE = 120

const lastPoints = (r: FantasyRow): number => (!r.last ? -1 : r.last.w !== undefined ? r.last.w : r.last.g + r.last.a)
function lastLine(r: FantasyRow): string {
  const l = r.last
  if (!l || l.gp === 0) return ''
  const line = l.w !== undefined ? t('fd.goalieLine', { gp: l.gp, w: l.w, gaa: ((l.ga ?? 0) / l.gp).toFixed(2) }) : t('fd.skaterLine', { gp: l.gp, g: l.g, a: l.a })
  return `${line} ${l.league}`
}

export function FantasyDraftScreen(props: {
  client: SimClient
  team: TeamInfo
  first: FantasyDraftView
  busy: boolean
  /** Called with the draft after every act, so it can be kept. */
  onStep: (v: FantasyDraftView) => void
  onDone: () => void
  /** `kept`: picks were made, and the draft waits on the main menu. */
  onBack: (kept: boolean) => void
}): JSX.Element {
  useT()
  const rootRef = useRef<HTMLDivElement>(null)
  const [v, setV] = useState(props.first)
  const [working, setWorking] = useState(false)
  const [show, setShow] = useState<Show>('all')
  const [query, setQuery] = useState('')
  const [fits, setFits] = useState(false)
  const [runOn, setRunOn] = useState(true)
  const [sort, setSort] = useState<{ key: SortKey; up: boolean }>({ key: 'rank', up: true })
  const [limit, setLimit] = useState(PAGE)
  const board = props.first.board ?? []
  const rowOf = useMemo(() => new Map(board.map((r) => [r.id, r])), [board])
  const clubOf = useMemo(() => new Map(v.clubs.map((c) => [c.teamId, c])), [v.clubs])
  const taken = useMemo(() => new Set(v.picks.map((p) => p.id)), [v.picks])
  const mine = v.onClock?.teamId === v.userTeamId
  const locked = working || props.busy

  const leave = (): void => props.onBack(v.picks.length > 0 || v.queue.length > 0)
  useMenuNav(rootRef, { onBack: locked ? undefined : leave, enabled: !locked })

  const act = async (...acts: FantasyAct[]): Promise<void> => {
    if (locked) return
    setWorking(true)
    try {
      for (const a of acts) {
        const res = await props.client.fantasyAct(a)
        if (res.type === 'error') { toast(res.message, 'error'); return }
        if (res.type !== 'fantasyDraft') return
        setV(res.draft)
        props.onStep(res.draft)
        if (res.refused) { toast(t(`fd.no.${res.refused satisfies FantasyRefusal}` as MessageKey), 'error'); return }
      }
    } finally { setWorking(false) }
  }
  const thenRun: FantasyAct[] = runOn ? [{ kind: 'toMe' }] : []
  const draft = (id: string): void => void act({ kind: 'pick', id }, ...thenRun)
  const queue = (ids: string[]): void => void act({ kind: 'queue', ids })
  const move = (id: string, by: number): void => {
    const q = [...v.queue]
    const i = q.indexOf(id)
    const j = i + by
    if (i < 0 || j < 0 || j >= q.length) return
    ;[q[i], q[j]] = [q[j]!, q[i]!]
    queue(q)
  }
  const rest = async (): Promise<void> => {
    if (await askChoice({ title: t('fd.restTitle'), body: t('fd.restBody'), confirmLabel: t('fd.rest'), cancelLabel: t('common.cancel') })) void act({ kind: 'rest' })
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const val = (r: FantasyRow): number | string => sort.key === 'name' ? r.name : sort.key === 'last' ? lastPoints(r) : r[sort.key] ?? -1
    const list = board.filter((r) => !taken.has(r.id)
      && (show === 'all' || (show === 'prospect' || show === 'pick' ? r.kind === show : r.kind === 'pro' && r.position === show))
      && (!fits || r.kind !== 'pro' || (r.salary ?? 0) <= v.mine.mostForOne)
      && (!q || r.name.toLowerCase().includes(q) || r.from.toLowerCase() === q))
    if (sort.key === 'rank' && sort.up) return list
    return list.sort((a, b) => {
      const x = val(a), y = val(b)
      const d = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)
      return (sort.up ? d : -d) || a.rank - b.rank
    })
  }, [board, taken, show, query, fits, sort, v.mine.mostForOne])

  const head = (key: SortKey, label: string, cls = ''): JSX.Element => (
    <button className={`fd-h ${cls}${sort.key === key ? ' on' : ''}`} aria-label={label}
      onClick={() => setSort((s) => s.key === key ? { key, up: !s.up } : { key, up: key === 'rank' || key === 'name' || key === 'age' })}>
      {label}{sort.key === key ? (sort.up ? ' ▴' : ' ▾') : ''}
    </button>
  )
  const what = (r: FantasyRow): string => r.kind === 'pick' ? t('fd.pick') : `${r.position} · ${r.age}`
  const myMen = v.mine.ids.map((id) => rowOf.get(id)!).filter(Boolean)
  const needs = (['F', 'D', 'G'] as const).filter((g) => v.mine.needs[g] > 0).map((g) => t(`fd.need.${g}`, { count: v.mine.needs[g] }))
  const adv = v.advice ? rowOf.get(v.advice.id) : undefined
  const total = v.settings.rounds * v.order.length
  const now = v.onClock ? clubOf.get(v.onClock.teamId) : undefined

  return (
    <div className="menu-root fd-root" ref={rootRef}>
      <MenuBackdrop scene="fe-board" tone="work" />
      <header className="fd-top">
        <button className="mk-back" onClick={leave} disabled={locked} data-nav><Icon size={16}><Icons.Back /></Icon> {t('common.back')}</button>
        <h1 className="ms-title">{t('fd.title')}</h1>
        <div className="fd-clock" aria-live="polite">
          {v.onClock && now ? (
            <>
              <strong className={mine ? 'me' : ''}>{mine ? t('fd.youAreUp') : t('fd.up', { club: now.name })}</strong>
              <span>{t('fd.where', { round: v.onClock.round, rounds: v.settings.rounds, overall: v.onClock.overall, total })}</span>
            </>
          ) : <strong>{t('fd.over')}</strong>}
        </div>
        <span className="fd-gap" />
        {v.done ? (
          <button className="mk-cta" onClick={props.onDone} disabled={locked} data-nav data-nav-default data-testid="fd-open">{t('fd.open')}</button>
        ) : (
          <>
            <button className="mk-ghost" onClick={() => void rest()} disabled={locked} data-nav data-testid="fd-rest">{t('fd.rest')}</button>
            {mine
              ? <button className="mk-ghost" onClick={() => void act({ kind: 'auto' }, ...thenRun)} disabled={locked} data-nav data-testid="fd-auto">{t('fd.auto')}</button>
              : <button className="mk-ghost" onClick={() => void act({ kind: 'one' })} disabled={locked} data-nav data-testid="fd-one">{t('fd.one')}</button>}
            <button className="mk-cta" onClick={() => void act({ kind: 'toMe' })} disabled={locked || mine} data-nav data-testid="fd-tome">
              {v.untilMine === null ? t('fd.toEnd') : t('fd.toMe')}
            </button>
          </>
        )}
      </header>

      <main className="fd-body">
        <section className={`fd-board${board.some((r) => lastLine(r) !== '') ? '' : ' fd-nolast'}`}>
          <div className="fd-filters">
            <div className="mk-chips" role="radiogroup" aria-label={t('fd.show')}>
              {(['all', 'C', 'W', 'D', 'G', ...(v.settings.prospects === 'pool' ? ['prospect'] : []), ...(v.settings.picks === 'pool' ? ['pick'] : [])] as Show[]).map((k) => (
                <button key={k} className={`mk-chip${show === k ? ' on' : ''}`} role="radio" aria-checked={show === k} onClick={() => { setShow(k); setLimit(PAGE) }} data-nav>{t(`fd.show.${k}` as MessageKey)}</button>
              ))}
            </div>
            <input className="input fd-search" value={query} placeholder={t('fd.search')} aria-label={t('fd.search')} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }} />
            <label className="fd-check"><input type="checkbox" checked={fits} onChange={(e) => setFits(e.target.checked)} />{t('fd.fits')}</label>
            <label className="fd-check"><input type="checkbox" checked={runOn} onChange={(e) => setRunOn(e.target.checked)} />{t('fd.runOn')}</label>
          </div>
          <div className="fd-row fd-head">
            {head('rank', '#', 'num')}{head('name', t('fd.col.name'))}{head('age', t('fd.col.age'), 'num')}{head('stars', t('fd.col.now'))}
            {head('ceiling', t('fd.col.ceiling'))}{head('salary', t('fd.col.salary'), 'num')}{head('years', t('fd.col.years'), 'num')}{head('last', t('fd.col.last'))}<span />
          </div>
          <div className="fd-list" data-testid="fd-board">
            {rows.slice(0, limit).map((r) => {
              const dear = r.kind === 'pro' && (r.salary ?? 0) > v.mine.mostForOne
              const queued = v.queue.includes(r.id)
              return (
                <div className="fd-row" key={r.id}>
                  <span className="num dim">{r.rank}</span>
                  <span className="fd-name"><b>{r.name}</b><small>{r.kind === 'pick' ? t('fd.pick') : `${r.position} · ${r.from}${r.kind === 'prospect' ? ` · ${t('fd.unsigned')}` : ''}`}</small></span>
                  <span className="num">{r.age ?? ''}</span>
                  <span>{r.stars !== undefined && <StarRating value={r.stars} size={12} />}</span>
                  <span>{r.ceiling !== undefined && <PotentialStars stars={r.ceiling} />}</span>
                  <span className={`num${dear ? ' bad' : ''}`} title={dear ? t('fd.no.money') : undefined}>{r.salary !== undefined ? fmtMoney(r.salary) : ''}</span>
                  <span className="num">{r.years ?? ''}</span>
                  <span className="dim fd-last">{lastLine(r)}</span>
                  <span className="fd-do">
                    <button className={`mk-chip${queued ? ' on' : ''}`} aria-pressed={queued} disabled={locked || v.done} onClick={() => queue(queued ? v.queue.filter((q) => q !== r.id) : [...v.queue, r.id])}>{queued ? t('fd.queued') : t('fd.queue')}</button>
                    <button className="mk-chip fd-take" disabled={locked || !mine || dear} onClick={() => draft(r.id)} data-nav>{t('fd.draft')}</button>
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
            <div>
              <h2>{props.team.name}</h2>
              <div className="dim">{v.done ? t('fd.staffNext') : v.untilMine === null ? t('fd.noMore') : v.untilMine === 0 ? t('fd.youAreUp') : t('fd.until', { count: v.untilMine })}</div>
            </div>
          </section>
          <div className="fd-money"><i style={{ width: `${Math.min(100, (100 * v.mine.capUsed) / v.mine.cap)}%` }} /></div>
          <div className="fd-legend"><span>{t('fd.spent', { used: fmtMoney(v.mine.capUsed), cap: fmtMoney(v.mine.cap) })}</span><span>{t('fd.most', { amount: fmtMoney(v.mine.mostForOne) })}</span></div>
          {needs.length > 0 && !v.done && <p className="fd-legend">{t('fd.needs', { list: needs.join(', ') })}</p>}
          {adv && v.advice && (
            <p className="fd-advice"><b>{t('fd.advice', { name: adv.name, what: what(adv) })}</b> {t(`fd.why.${v.advice.why}` as MessageKey)}</p>
          )}

          <h3>{t('fd.myClub', { count: myMen.length })}</h3>
          <div className="fd-mine">
            {(['C', 'W', 'D', 'G'] as const).map((p) => (
              <div key={p}><b>{t(`fd.show.${p}`)}</b><span>{myMen.filter((r) => r.kind === 'pro' && r.position === p).map((r) => r.name).join(', ') || '—'}</span></div>
            ))}
            {myMen.some((r) => r.kind !== 'pro') && <div><b>{t('fd.later')}</b><span>{myMen.filter((r) => r.kind !== 'pro').map((r) => r.kind === 'pick' ? t('fd.pickOf', { club: r.from }) : r.name).join(', ')}</span></div>}
          </div>

          {!v.done && (
            <>
              <h3>{t('fd.queueTitle')}</h3>
              {v.queue.length === 0 ? <p className="fd-legend">{t('fd.queueEmpty')}</p> : (
                <ol className="fd-queue">
                  {v.queue.map((id, i) => {
                    const r = rowOf.get(id)!
                    return (
                      <li key={id}>
                        <span>{r.name} <small>{what(r)}</small></span>
                        <button className="mk-chip" aria-label={t('fd.sooner')} disabled={locked || i === 0} onClick={() => move(id, -1)}>▴</button>
                        <button className="mk-chip" aria-label={t('fd.laterMove')} disabled={locked || i === v.queue.length - 1} onClick={() => move(id, 1)}>▾</button>
                        <button className="mk-chip" aria-label={t('fd.unqueue')} disabled={locked} onClick={() => queue(v.queue.filter((q) => q !== id))}>×</button>
                      </li>
                    )
                  })}
                </ol>
              )}
            </>
          )}

          <h3>{t('fd.recent')}</h3>
          <ol className="fd-picks">
            {[...v.picks].reverse().slice(0, 40).map((p) => {
              const r = rowOf.get(p.id)!
              return <li key={p.overall} className={p.teamId === v.userTeamId ? 'me' : ''}><span className="num dim">{p.overall}</span><b>{clubOf.get(p.teamId)?.abbr}</b><span>{r.name} <small>{what(r)}</small></span></li>
            })}
          </ol>
        </aside>
      </main>
    </div>
  )
}
