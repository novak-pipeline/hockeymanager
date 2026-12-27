/**
 * All Careers (docs/CARD-PACKS.md): every card pulled in any career on this machine, whether its save
 * still exists or not. Read from one file beside the saves; nothing here changes a career.
 */
import { useEffect, useMemo, useState } from 'react'
import type { CardCollection } from '@domain/cardCollection'
import type { CardView } from '../../../worker/protocol'
import { useClient } from '../../hooks/useSim'
import { syncCardCollection } from '../../lib/cardCollection'
import type { NavParams, ScreenId } from '../NavContext'
import { RsButton, RsPanel } from '../Rinkside'
import { COMPARE, CardDetail, FinishSelect, PAGE, SORTS, TIERS, hasFinish, type Sort } from './CardBinder'
import { fmtValue, GameCard, inkVars } from './GameCard'

/** A filed card as the card components draw it. `key` is unique across careers; `id` is not. */
interface Filed { key: string; careerId: string; club: string; peak: number; card: CardView }

const span = (a: number, b: number): string => `${a}-${String((b + 1) % 100).padStart(2, '0')}`

export function AllCareers(props: { currentId?: string; onNavigate: (screen: ScreenId, params?: NavParams) => void }): JSX.Element {
  const client = useClient()
  const [col, setCol] = useState<CardCollection | null | 'loading'>('loading')
  const [career, setCareer] = useState('')
  const [tier, setTier] = useState('')
  const [finish, setFinish] = useState('')
  const [sort, setSort] = useState<Exclude<Sort, 'trend'>>('value')
  const [limit, setLimit] = useState(PAGE)
  const [openKey, setOpenKey] = useState<string | null>(null)
  useEffect(() => { let live = true; void syncCardCollection(client).then((c) => { if (live) setCol(c) }); return () => { live = false } }, [client])
  useEffect(() => setLimit(PAGE), [career, tier, finish, sort])

  const filed = useMemo<Filed[]>(() => (col && col !== 'loading' ? col.cards : []).map((c) => ({
    key: `${c.career}|${c.key}`, careerId: c.career, club: c.club, peak: c.peak,
    card: { trend: 0, isNew: false, hasProfile: c.career === props.currentId, ...c.view, value: c.value } as unknown as CardView,
  })), [col, props.currentId])
  const shown = useMemo(() => filed
    .filter((f) => (!career || f.careerId === career) && (!tier || f.card.tier === Number(tier)) && hasFinish(f.card, finish))
    .sort((a, b) => COMPARE[sort](a.card, b.card) || (a.key < b.key ? -1 : 1)), [filed, career, tier, finish, sort])

  if (col === 'loading') return <RsPanel className="bn-empty"><h3>Getting the collection out</h3></RsPanel>
  if (!col) return <RsPanel className="bn-empty"><h3>The collection could not be opened</h3><p>Your cards are safe in their careers. They are filed here the next time you load one.</p></RsPanel>
  if (filed.length === 0) return <RsPanel className="bn-empty"><h3>Nothing filed yet</h3><p>Every card you pull, in any career, is kept here. Deleting a save leaves its cards.</p></RsPanel>

  const careers = [...col.careers].filter((c) => filed.some((f) => f.careerId === c.id)).sort((a, b) => Number(b.id === props.currentId) - Number(a.id === props.currentId) || (a.seen < b.seen ? 1 : -1))
  const label = (id: string): string => { const c = careers.find((x) => x.id === id); return c ? `${c.club}, ${span(c.firstYear, c.lastYear)}${c.gm ? `, ${c.gm}` : ''}` : 'An old career' }
  const total = filed.reduce((a, f) => a + f.card.value, 0)
  const top = filed.reduce((a, f) => (f.peak > a.peak ? f : a), filed[0]!)
  const rare = filed.filter((f) => f.card.finish).length
  const rookies = filed.filter((f) => f.card.rc).length
  const legends = filed.filter((f) => f.card.legend).length
  const at = openKey ? shown.findIndex((f) => f.key === openKey) : -1
  const open = at >= 0 ? shown[at] : openKey ? filed.find((f) => f.key === openKey) : undefined

  return (
    <div className="ac">
      <RsPanel className="ac-top">
        <button className="ac-best" onClick={() => setOpenKey(top.key)} aria-label={`Open ${top.card.name}`}>
          <GameCard card={top.card} width={132} live />
          <span><small>Most valuable card ever</small><b>{top.card.name}</b><i>{fmtValue(top.peak)}</i><em>{label(top.careerId)}</em></span>
        </button>
        <dl className="ac-figs">
          <div><dt>Cards</dt><dd>{fmtValue(filed.length)}</dd></div>
          <div><dt>Careers</dt><dd>{careers.length}</dd></div>
          <div><dt>Lifetime value</dt><dd>{fmtValue(total)}</dd></div>
          <div><dt>Rare finishes</dt><dd>{rare}</dd></div>
          <div><dt>Rookie Cards</dt><dd>{rookies}</dd></div>
          <div><dt>Legends</dt><dd>{legends}</dd></div>
        </dl>
      </RsPanel>
      <div className="ac-shelf" role="group" aria-label="Careers">
        <button className={career ? '' : 'on'} aria-pressed={!career} onClick={() => setCareer('')}><b>Every career</b><span>{filed.length} cards</span></button>
        {careers.map((c) => {
          const mine = filed.filter((f) => f.careerId === c.id)
          return (
            <button key={c.id} className={career === c.id ? 'on' : ''} aria-pressed={career === c.id} style={inkVars(c.colors)} onClick={() => setCareer(career === c.id ? '' : c.id)}>
              <b>{c.club}</b>
              <span>{span(c.firstYear, c.lastYear)}{c.gm ? `, ${c.gm}` : ''}</span>
              <span>{mine.length} {mine.length === 1 ? 'card' : 'cards'}, {fmtValue(mine.reduce((a, f) => a + f.card.value, 0))}{c.id === props.currentId ? ' · open now' : ''}</span>
            </button>
          )
        })}
      </div>
      <div className="bn-bar ac-bar">
        <select className="bn-sel" value={tier} onChange={(e) => setTier(e.target.value)} aria-label="Tier">
          <option value="">All tiers</option>
          {TIERS.map((t, i) => <option key={t} value={i}>{t}</option>)}
        </select>
        <FinishSelect cards={filed.map((f) => f.card)} value={finish} onChange={setFinish} />
        <select className="bn-sel" value={sort} onChange={(e) => setSort(e.target.value as Exclude<Sort, 'trend'>)} aria-label="Sort by">
          {SORTS.filter((s) => s.id !== 'trend' && s.id !== 'new' && s.id !== 'old').map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <span className="bn-count">{shown.length} shown</span>
      </div>
      {shown.length === 0 && <RsPanel className="bn-empty"><h3>Nothing in this corner of the collection</h3><p>No card matches all of these filters.</p></RsPanel>}
      <div className="bn-grid">
        {shown.slice(0, limit).map((f) => (
          <button key={f.key} className="bn-cell" onClick={() => setOpenKey(f.key)} aria-label={`${f.card.name}, ${f.card.seasonLabel}, ${label(f.careerId)}`}>
            <GameCard card={f.card} width={184} />
            <span className="row"><span>{fmtValue(f.card.value)}</span><small className="ac-from">{f.club}</small></span>
          </button>
        ))}
      </div>
      {shown.length > limit && <RsButton className="bn-more" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</RsButton>}
      {open && (
        <CardDetail card={open.card} career={{ label: label(open.careerId), loaded: open.careerId === props.currentId, peak: open.peak }} onClose={() => setOpenKey(null)} onNavigate={props.onNavigate}
          {...(at > 0 ? { onPrev: () => setOpenKey(shown[at - 1]!.key) } : {})} {...(at >= 0 && at < shown.length - 1 ? { onNext: () => setOpenKey(shown[at + 1]!.key) } : {})} />
      )}
    </div>
  )
}
