/**
 * The curated sets in the binder (docs/CARD-PACKS.md): an album page per set with a pocket for every man. An empty
 * pocket says who belongs in it, why, and where his card can still come from. One set can be chased at a time.
 */
import type { CardMissionView, CardSlotView, CardView } from '../../../worker/protocol'
import { RsButton, RsPanel } from '../Rinkside'
import { useAlbumText } from '../../i18n/album'
import { GameCard } from './GameCard'

export function SetPages(props: { sets: CardMissionView[]; cards: Map<string, CardView>; busy: boolean; onOpen: (id: string, among: string[]) => void; onChase: (id: string | null) => void }): JSX.Element {
  if (props.sets.length === 0) {
    return <RsPanel className="bn-empty"><h3>No sets yet</h3><p>The first ones are drawn up when a season closes: the champions, the rookies, the award winners.</p></RsPanel>
  }
  const rank = (m: CardMissionView): number => (m.done ? 0 : m.chased ? 3 : 1 + m.have / m.need)
  const picked = props.sets.some((m) => m.chased)
  return (
    <div className="bn-sets">
      <p className="lead">Any card of a man fills his pocket. {picked ? 'Your packs lean to the set you are chasing.' : 'Chase a set and the packs you earn from then on lean to the men it still needs.'}</p>
      {[...props.sets].sort((a, b) => rank(b) - rank(a)).map((m) => <Page key={m.id} m={m} {...props} />)}
    </div>
  )
}

function Page({ m, cards, busy, onOpen, onChase }: { m: CardMissionView; cards: Map<string, CardView>; busy: boolean; onOpen: (id: string, among: string[]) => void; onChase: (id: string | null) => void }): JSX.Element {
  const t = useAlbumText()
  const kind = m.id.split(':')[0]!
  const table = ['forwards','defence','goalies'].includes(kind)
  const slots = m.slots ?? []
  const mine = slots.flatMap((s) => s.cardId ?? [])
  return (
    <RsPanel className={`bn-set${m.done ? ' done' : ''}${m.chased ? ' chased' : ''}`} {...(m.chased ? { goal: true } : {})}>
      <div className="head">
        <h3>{table ? t(kind === 'defence' ? 'backs' : kind) + m.name.slice(m.name.indexOf(' ·')) : m.name}</h3>
        <b>{m.done ? 'Finished' : `${m.have} of ${m.need}`}</b>
        <p>{table ? t(kind === 'goalies' ? 'wins' : 'points') : m.blurb}</p>
        <div className="track"><i style={{ width: `${Math.round((m.have / Math.max(1, m.need)) * 100)}%` }} /></div>
        <div className="prize">{m.done ? `Finished in ${m.doneLabel}.${m.owed ? ' Its pack comes next season.' : ''}` : m.reward}</div>
        {!m.done && <RsButton disabled={busy} {...(m.chased ? {} : { variant: 'primary' as const })} onClick={() => onChase(m.chased ? null : m.id)}>{m.chased ? 'Stop chasing' : 'Chase this set'}</RsButton>}
        {m.lean && <small>The nearest to done, so packs lean here a little.</small>}
      </div>
      <div className="pockets">{slots.map((s) => <Pocket key={s.playerId} s={s} card={s.cardId ? cards.get(s.cardId) : undefined} onOpen={() => onOpen(s.cardId!, mine)} />)}</div>
    </RsPanel>
  )
}

function Pocket({ s, card, onOpen }: { s: CardSlotView; card: CardView | undefined; onOpen: () => void }): JSX.Element {
  return (
    <div className={`pocket${card ? ' full' : ''}${s.gone ? ' gone' : ''}`}>
      {card ? <button onClick={onOpen} aria-label={`${s.name}, open the card`}><GameCard card={card} width={128} /></button>
        : <div className="hole"><span>{s.pos}</span><b>{s.name}</b><p>{s.hint}</p></div>}
      <small>{card && <b>{s.name}</b>}{s.why}</small>
    </div>
  )
}
