/**
 * The binder (docs/CARD-PACKS.md): sealed packs waiting on top, then every card by season, tier and club with
 * the GM's own front page above them, the curated sets as album pages with a pocket for every man (CardSets.tsx),
 * All Careers (AllCareers.tsx: every card from every career), the collection missions, and the
 * Office's archive (what no longer fits on the wall). It is a screen
 * of its own, so it works with the Office off, and the same component opens as a sheet over the Office.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CardBinderView, CardMissionView, CardView, OfficeView } from '../../../worker/protocol'
import { useClient, useScreenData } from '../../hooks/useSim'
import { ScreenStateNotices } from '../ui'
import { RsButton, RsHeading, RsPanel } from '../Rinkside'
import type { NavParams, ScreenId } from '../NavContext'
import { fmtValue, GameCard } from './GameCard'
import { PackWrapper } from './PackWrapper'
import { useCardUi } from './PackOpening'
import { AllCareers } from './AllCareers'
import { Album } from './Album'
import { useAlbumText } from '../../i18n/album'
import { SetPages } from './CardSets'
import './binder.css'

type Tab = 'album' | 'cards' | 'sets' | 'all' | 'missions' | 'archive'
export type Sort = 'value' | 'trend' | 'new' | 'old' | 'tier' | 'club' | 'name'

export const SORTS: Array<{ id: Sort; label: string }> = [
  { id: 'value', label: 'Highest value' },
  { id: 'trend', label: 'Biggest rise' },
  { id: 'new', label: 'Newest first' },
  { id: 'old', label: 'Oldest first' },
  { id: 'tier', label: 'Best tier' },
  { id: 'club', label: 'Club' },
  { id: 'name', label: 'Name' },
]
export const TIERS = ['Bronze', 'Silver', 'Gold', 'Diamond'] as const
export const FINISHES = [['holo', 'Holo'], ['prism', 'Cracked ice'], ['gold', 'Gold foil'], ['one', 'One of one']] as const
export const PAGE = 60
/** Cards on the front page (SHOWCASE_SIZE in cardDesk.ts). */
const FRONT = 6
/** any: every finished card · a finish · none: plain stock */
export const hasFinish = (c: CardView, want: string): boolean => !want || (want === 'any' ? !!c.finish : c.finish === want)

const order = (c: CardView): number => Number(c.id.slice(1)) || 0
export const COMPARE: Record<Sort, (a: CardView, b: CardView) => number> = {
  value: (a, b) => b.value - a.value || order(a) - order(b),
  trend: (a, b) => b.trend - a.trend || b.value - a.value,
  new: (a, b) => order(b) - order(a),
  old: (a, b) => order(a) - order(b),
  club: (a, b) => (a.team ?? '~').localeCompare(b.team ?? '~') || b.value - a.value,
  tier: (a, b) => b.tier - a.tier || b.value - a.value,
  name: (a, b) => a.name.localeCompare(b.name) || a.year - b.year,
}

export function Trend({ n }: { n: number }): JSX.Element {
  return <span className={n > 0 ? 'up' : n < 0 ? 'down' : 'flat'}>{n > 0 ? `▲ ${fmtValue(n)}` : n < 0 ? `▼ ${fmtValue(-n)}` : 'steady'}</span>
}

export function CardBinder(props: { onNavigate: (screen: ScreenId, params?: NavParams) => void; onClose?: () => void }): JSX.Element {
  const client = useClient()
  const openPack = useCardUi((s) => s.openPack)
  const { data: read, loading, error } = useScreenData<CardBinderView>(() => client.getCards(), (r) => (r.type === 'cards' ? r.cards : null))
  const { data: office } = useScreenData<OfficeView>(() => client.getOffice(), (r) => (r.type === 'office' ? r.office : null))
  const [tab, setTab] = useState<Tab>('album')
  const albumText = useAlbumText()
  const [set, setSet] = useState('')
  const [tier, setTier] = useState('')
  const [club, setClub] = useState('')
  const [finish, setFinish] = useState('')
  const [sort, setSort] = useState<Sort>('value')
  const [limit, setLimit] = useState(PAGE)
  const [find, setFind] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  /** what the arrows in the close-up walk through, when it is not the grid */
  const [walk, setWalk] = useState<string[] | null>(null)
  const [later, setLater] = useState<CardBinderView | null>(null)
  const [busy, setBusy] = useState(false)

  // a chase or a front page change answers with the whole binder; it holds until the career moves on
  useEffect(() => setLater(null), [read])
  const data = later ?? read
  const cards = data?.cards
  const clubs = useMemo(() => [...new Map((cards ?? []).filter((c) => c.teamId).map((c) => [c.teamId!, c.team ?? ''])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [cards])
  const shown = useMemo(
    () => (cards ?? []).filter((c) => (!set || c.setId === set) && (!tier || c.tier === Number(tier)) && (!club || c.teamId === club) && hasFinish(c, finish) && (!find.trim() || c.name.toLowerCase().includes(find.trim().toLowerCase()))).sort(COMPARE[sort]),
    [cards, set, tier, club, finish, sort, find],
  )
  useEffect(() => setLimit(PAGE), [set, tier, club, finish, sort, find])

  if (!data) return <ScreenStateNotices loading={loading} error={error} empty={false} emptyText="" />
  const best = data.cards.find((c) => c.id === data.bestId)
  const byId = new Map(data.cards.map((c) => [c.id, c]))
  const list = walk ? walk.flatMap((id) => byId.get(id) ?? []) : shown
  const at = openId ? list.findIndex((c) => c.id === openId) : -1
  const open = (id: string, among: string[] | null = null): void => { setWalk(among); setOpenId(id) }
  const front = (data.showcase ?? []).flatMap((id) => byId.get(id) ?? [])
  const ask = (p: ReturnType<typeof client.getCards>): void => {
    setBusy(true)
    void p.then((r) => { if (r.type === 'cards') setLater(r.cards) }).catch(() => { /* the page stays as it was */ }).finally(() => setBusy(false))
  }
  const onFront = (id: string): void => {
    const was = front.map((c) => c.id)
    ask(client.setCardShowcase(was.includes(id) ? was.filter((x) => x !== id) : [...was, id].slice(-FRONT)))
  }
  const archive = office ? office.binder.map((id) => office.items.find((i) => i.id === id)).filter((i) => i !== undefined) : []
  const filtered = !!(set || tier || club || finish || find.trim())
  const pages = data.missions.filter((m) => m.slots), missions = data.missions.filter((m) => !m.slots)
  const done = (l: CardMissionView[]): string => `${l.filter((m) => m.done).length} of ${l.length}`

  return (
    <div className={tab === 'album' ? 'bn bn-home' : 'bn'}>
      <div className="bn-top">
        <div>
          <RsHeading level={1}>Card binder</RsHeading>
          <p>{data.cards.length === 0 ? 'Cards come from packs, and packs come from what the club does.'
            : `${data.cards.length} cards: ${TIERS.map((t, i) => `${data.byTier[i]!} ${t}`).join(', ')}.`}</p>
        </div>
        <div className="bn-figs">
          {best && <div className="bn-fig"><span>Most valuable</span><button onClick={() => open(best.id, [best.id])}>{best.name}</button></div>}
          {best && <div className="bn-fig"><span>Collection value</span><b>{fmtValue(data.totalValue)}<small><Trend n={data.totalTrend} /></small></b></div>}
          {props.onClose && <RsButton variant="ghost" onClick={props.onClose}>Back to the office</RsButton>}
        </div>
      </div>

      {data.packs.length > 0 && (
        <RsPanel goal className="bn-packs">
          <div className="lead">
            <RsHeading level={2}>{data.packs.length === 1 ? 'A sealed pack' : `${data.packs.length} sealed packs`}</RsHeading>
            <p>The cards inside were printed the day you earned them. They will keep.</p>
          </div>
          {[...data.packs].reverse().map((p) => (
            <button key={p.id} className="bn-pack" onClick={() => openPack(p)} aria-label={`Open the ${p.name} pack`}>
              <PackWrapper pack={p} width={104} />
              <span className="why"><b>{p.name}</b>{p.reason}<i>Open it</i></span>
            </button>
          ))}
        </RsPanel>
      )}

      <div className="bn-bar">
        <div className="bn-tabs" role="tablist">
          {([['album',albumText('album')],['cards', `Cards (${data.cards.length})`], ['sets', `Sets (${done(pages)})`], ['missions', `Missions (${done(missions)})`], ['all', 'All Careers'], ['archive', `Office archive (${archive.length})`]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`bn-tab${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        {tab === 'cards' && data.cards.length > 0 && (
          <>
            <input className="bn-sel bn-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a player" aria-label="Find a player" />
            <select className="bn-sel" value={set} onChange={(e) => setSet(e.target.value)} aria-label="Season">
              <option value="">All seasons</option>
              {data.sets.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.count})</option>)}
            </select>
            <select className="bn-sel" value={tier} onChange={(e) => setTier(e.target.value)} aria-label="Tier">
              <option value="">All tiers</option>
              {TIERS.map((t, i) => <option key={t} value={i}>{t} ({data.byTier[i]})</option>)}
            </select>
            <FinishSelect cards={data.cards} value={finish} onChange={setFinish} />
            <select className="bn-sel" value={club} onChange={(e) => setClub(e.target.value)} aria-label="Club">
              <option value="">All clubs</option>
              {clubs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <select className="bn-sel" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
              {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            {filtered && <span className="bn-count">{shown.length} shown</span>}
          </>
        )}
      </div>

      {tab === 'cards' && data.cards.length === 0 && (
        <RsPanel className="bn-empty">
          <h3>No cards yet</h3>
          <p>{data.packs.length > 0
            ? 'Your first pack is sitting above this. Open it and the five cards land here.'
            : 'Your first pack comes with your first game. After that you earn them: a series won, a career milestone, an Office challenge, the draft, a finished season.'}</p>
        </RsPanel>
      )}
      {tab === 'cards' && data.cards.length > 0 && shown.length === 0 && (
        <RsPanel className="bn-empty"><h3>Nothing in this corner of the binder</h3><p>No card matches all of these filters.</p></RsPanel>
      )}
      {tab === 'cards' && !filtered && front.length > 0 && (
        <RsPanel className="bn-front">
          <RsHeading level={2}>Front page</RsHeading>
          <div>{front.map((c) => (
            <button key={c.id} className="bn-cell" onClick={() => open(c.id, front.map((x) => x.id))} aria-label={`${c.name}, ${c.seasonLabel}, ${c.tierName}`}><GameCard card={c} width={150} /></button>
          ))}</div>
        </RsPanel>
      )}
      {tab === 'cards' && shown.length > 0 && (
        <>
          <div className="bn-grid">
            {shown.slice(0, limit).map((c) => (
              <button key={c.id} className="bn-cell" onClick={() => open(c.id)} aria-label={`${c.name}, ${c.seasonLabel}, ${c.tierName}`}>
                {c.isNew && <span className="bn-new">New</span>}
                <GameCard card={c} width={184} />
                <span className="row"><span>{fmtValue(c.value)}</span><small><Trend n={c.trend} /></small></span>
              </button>
            ))}
          </div>
          {shown.length > limit && <RsButton className="bn-more" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</RsButton>}
        </>
      )}

      {tab === 'all' && <AllCareers {...(data.careerId ? { currentId: data.careerId } : {})} onNavigate={props.onNavigate} />}

      {tab === 'album' && <Album data={data} open={open} swap={slot => ask(client.swapCardGoal(slot))} busy={busy} />}
      {tab === 'sets' && <SetPages sets={pages} cards={byId} busy={busy} onOpen={open} onChase={(id) => ask(client.chaseCardSet(id))} />}

      {tab === 'missions' && <div className="bn-missions">{[...missions].sort((a, b) => Number(a.done) - Number(b.done) || b.have / b.need - a.have / a.need).map((m) => <Mission key={m.id} m={m} />)}</div>}

      {tab === 'archive' && <Archive items={archive} onPlayer={(id) => props.onNavigate('player', { playerId: id })} />}

      {at >= 0 && (
        <CardDetail card={list[at]!} onClose={() => setOpenId(null)} onNavigate={props.onNavigate}
          others={data.cards.filter((c) => c.playerId === list[at]!.playerId && c.id !== list[at]!.id)} onOther={(id) => open(id, data.cards.filter((c) => c.playerId === list[at]!.playerId).map((c) => c.id))}
          front={{ on: front.some((c) => c.id === list[at]!.id), full: front.length >= FRONT, busy, toggle: () => onFront(list[at]!.id) }}
          {...(at > 0 ? { onPrev: () => setOpenId(list[at - 1]!.id) } : {})} {...(at < list.length - 1 ? { onNext: () => setOpenId(list[at + 1]!.id) } : {})} />
      )}
    </div>
  )
}

export function FinishSelect(props: { cards: readonly CardView[]; value: string; onChange: (v: string) => void }): JSX.Element {
  const n = (f: string): number => props.cards.filter((c) => c.finish === f).length
  return (
    <select className="bn-sel" value={props.value} onChange={(e) => props.onChange(e.target.value)} aria-label="Finish">
      <option value="">Any finish</option>
      <option value="any">Every rare finish ({props.cards.filter((c) => c.finish).length})</option>
      {FINISHES.map(([id, label]) => <option key={id} value={id}>{label} ({n(id)})</option>)}
    </select>
  )
}

function Mission({ m }: { m: CardMissionView }): JSX.Element {
  return (
    <RsPanel className={`bn-ms${m.done ? ' done' : ''}`}>
      <h3>{m.name}<span>{m.done ? 'Done' : `${m.have} of ${m.need}`}</span></h3>
      <p>{m.blurb}</p>
      <div className="track"><i style={{ width: `${Math.round((m.have / Math.max(1, m.need)) * 100)}%` }} /></div>
      {m.missing.length > 0 && <div className="miss">Still needed: {m.missing.join(', ')}{m.need - m.have > m.missing.length && m.missing.length >= 8 ? ' and more' : ''}</div>}
      <div className="prize">{m.done ? `Finished in ${m.doneLabel}` : `Reward: ${m.reward}`}</div>
    </RsPanel>
  )
}

function Archive(props: { items: OfficeView['items']; onPlayer: (id: string) => void }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  if (props.items.length === 0) {
    return <RsPanel className="bn-empty"><h3>The archive is empty</h3><p>Everything you have earned is up on the office walls. Pucks, plaques and photos that no longer fit come here.</p></RsPanel>
  }
  return (
    <RsPanel className="bn-arch">
      {props.items.map((i) => (
        <div key={i.id}>
          <button onClick={() => setOpen(open === i.id ? null : i.id)} aria-expanded={open === i.id}>
            {i.plaque}<span>{i.seasonLabel}</span>
            {open === i.id && <p>{i.card}</p>}
          </button>
          {open === i.id && i.playerIds[0] && <RsButton variant="ghost" style={{ marginBottom: 12 }} onClick={() => props.onPlayer(i.playerIds[0]!)}>Player profile</RsButton>}
        </div>
      ))}
    </RsPanel>
  )
}

/** One card up close: both sides, what it is worth and how that moved. `career`: it is off the All Careers shelf. */
export function CardDetail(props: { card: CardView; others?: CardView[]; onOther?: (id: string) => void; front?: { on: boolean; full: boolean; busy: boolean; toggle: () => void }; career?: { label: string; loaded: boolean; peak: number }; onClose: () => void; onPrev?: () => void; onNext?: () => void; onNavigate: (screen: ScreenId, params?: NavParams) => void }): JSX.Element {
  const { card: c, onClose, onPrev, onNext } = props
  const client = useClient()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  useEffect(() => { if (c.isNew) void client.markCardsSeen([c.id]).catch(() => { /* stays new */ }) }, [client, c.id, c.isNew])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Tab' || ((e.key === ' ' || e.key === 'Enter') && (e.target as HTMLElement | null)?.tagName === 'BUTTON')) { e.stopImmediatePropagation(); return }
      e.stopImmediatePropagation()
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') onPrev?.()
      else if (e.key === 'ArrowRight' || e.key === ' ') onNext?.()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, onPrev, onNext])

  const printed = c.marks[0] ?? c.value
  const line = [...c.marks, c.value]
  const full = props.front && !props.front.on && props.front.full
  const w = Math.round(Math.min(330, window.innerHeight * 0.48, (window.innerWidth - 600) / 2.1))
  return (
    <div ref={ref} className="cd" role="dialog" aria-modal="true" aria-label={c.name} tabIndex={-1} onClick={onClose}>
      <div className="cd-in" onClick={(e) => e.stopPropagation()}>
        <GameCard card={c} width={w} live />
        <GameCard card={c} width={w} back />
        <div className="cd-side">
          <div>
            <h2>{c.name}</h2>
            <p className="kind">{[c.setLabel, c.print === 'one' ? 'the only one printed' : `${c.tierName} tier`, c.finishName && c.print !== 'one' ? `${c.finishName}${c.serial ? ` ${c.serial}` : ''}` : ''].filter(Boolean).join(', ')}</p>
          </div>
          <div>
            <div className="cd-val"><b>{fmtValue(c.value)}</b>{!props.career && <Trend n={c.trend} />}</div>
            <p className="kind">{props.career ? `Book value${props.career.loaded ? '' : ' when you last had this career open'}. It has been worth ${fmtValue(props.career.peak)} at most.` : c.value === printed ? 'Book value, the same as the day it was printed.' : `Book value. It was ${fmtValue(printed)} the day it was printed.`}</p>
          </div>
          {line.length > 2 && <Spark values={line} />}
          {c.story && <div className="cd-story">{c.story.map((l) => <p key={l}>{l}</p>)}</div>}
          {!props.career && c.since && (
            <table className="cd-since">
              <thead><tr><th /><th>Printed</th><th>Now</th></tr></thead>
              <tbody>{c.since.map(([what, then, now]) => <tr key={what}><th>{what}</th><td>{then}</td><td className={then === now ? '' : 'moved'}>{now}</td></tr>)}</tbody>
            </table>
          )}
          <dl>
            {c.today && <><dt>Today</dt><dd>{c.today}</dd></>}
            {props.career && <><dt>Career</dt><dd>{props.career.label}</dd></>}
            <dt>Pulled from</dt><dd>{c.fromLabel}</dd>
          </dl>
          {(props.others?.length ?? 0) > 0 && (
            <div className="cd-others">
              <span>{props.others!.length === 1 ? 'Your other card of him' : `Your ${props.others!.length} other cards of him`}</span>
              <div>{props.others!.slice(0, 5).map((o) => <button key={o.id} onClick={() => props.onOther?.(o.id)} aria-label={`${o.seasonLabel}, ${o.tierName}`}><GameCard card={o} width={56} /><small>{o.seasonLabel}</small></button>)}</div>
            </div>
          )}
          <div className="cd-acts">
            {props.front && <RsButton disabled={props.front.busy} onClick={props.front.toggle}>{props.front.on ? 'Take off the front page' : 'Put on the front page'}</RsButton>}
            {c.hasProfile && <RsButton onClick={() => { onClose(); props.onNavigate('player', { playerId: c.playerId }) }}>Player profile</RsButton>}
            <RsButton variant="ghost" style={{ height: 46 }} onClick={onClose}>Close</RsButton>
          </div>
          {full && <p className="kind">The front page holds six. This one would take the place of the first.</p>}
        </div>
      </div>
      {onPrev && <RsButton className="cd-nav prev" onClick={(e) => { e.stopPropagation(); onPrev() }} aria-label="Previous card">‹</RsButton>}
      {onNext && <RsButton className="cd-nav next" onClick={(e) => { e.stopPropagation(); onNext() }} aria-label="Next card">›</RsButton>}
    </div>
  )
}

function Spark({ values }: { values: number[] }): JSX.Element {
  const max = Math.max(...values), min = Math.min(...values)
  const span = Math.max(1, max - min)
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 296 + 2).toFixed(1)},${(72 - ((v - min) / span) * 62).toFixed(1)}`)
  return (
    <div>
      <svg className="cd-spark" viewBox="0 0 300 78" preserveAspectRatio="none" aria-label={`Value from ${values[0]} to ${values[values.length - 1]}`}><path d={`M${pts.join(' L')}`} /></svg>
      <div className="cd-axis"><span>Printed</span><span>Now</span></div>
    </div>
  )
}
