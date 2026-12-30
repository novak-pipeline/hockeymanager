/**
 * The album (docs/CARD-PACKS.md): what to chase next, on real pocket pages. The three pages nearest to done with the GM's own cards in
 * them, the stamp strip that fills toward a pack, the club missions, then a shelf of chapters. An empty pocket names a man who would fit;
 * it never tells what is inside a sealed pack.
 */
import { useEffect, useMemo, useState } from 'react'
import type { CardBinderView, CardView } from '../../../worker/protocol'
import { useLanguage } from '../../i18n/index'
import { useAlbumText } from '../../i18n/album'
import { GameCard } from './GameCard'

type Page = NonNullable<CardBinderView['album']>[number]
type Goal = NonNullable<CardBinderView['board']>['goals'][number]

const STAMPS = 24
/** Games a mission runs before a new one takes its place, and what it pays (cardGoals.ts). */
const RUNS = [7, 22, 65]
const PAYS = [3, 6, 24]
const FINISH: Record<string, string> = { holo: 'holo', prism: 'cracked ice', gold: 'gold foil', one: 'one of one' }
const PRINT: Record<string, string> = { RC: 'rookie cards', auto: 'signed cards', legend: 'legends', foil: 'award cards', draft: 'draft cards', playoff: 'playoff cards' }

/** What the page asks for, as a sentence. English only; other languages show the labels. */
function asks(p: Page, club: (abbr: string) => string): string | null {
  const n = p.need, men = n === 1 ? 'One man' : `${n} men`, x = p.chapter === 'clubs' || p.chapter === 'pairs' ? club(p.label) : p.label
  switch (p.chapter) {
    case 'numbers': return `${men} who ${n === 1 ? 'wears' : 'wear'} ${x}`
    case 'clubs': return `${men} of the ${x}`
    case 'pairs': return `Both goalies of the ${x}`
    case 'nations': return `${men} from ${/^united states$/i.test(x) ? 'the United States' : x}`
    case 'age': return `${men} ${x === '35+' ? 'aged 35 or more' : 'younger than 20'}`
    case 'size': return `${men} ${x.startsWith('≥') ? 'of 6 ft 5 or taller' : 'of 5 ft 9 or shorter'}`
    case 'rounds': return x === '#1' ? (n === 1 ? 'A first overall pick' : `${n} first overall picks`) : `${men} drafted in round ${x}`
    case 'games': return `${men} with ${x === '1000+' ? '1,000' : '500'} games`
    case 'season': return `${men} with ${x === '40 G' ? 'a 40-goal season' : 'a 100-point season'}`
    case 'finishes': return FINISH[x] ? `${n} ${FINISH[x]} ${n === 1 ? 'card' : 'cards'}` : null
    case 'prints': return PRINT[x] ? `${n} ${n === 1 ? PRINT[x]!.replace(/s$/, '') : PRINT[x]}` : null
    case 'years': return `${men} on cards from two seasons`
    case 'positions': return `${n} ${({ C: 'centres', W: 'wingers', LW: 'left wingers', RW: 'right wingers', D: 'defensemen', G: 'goalies' } as Record<string, string>)[x] ?? x}`
    default: return null
  }
}

function mission(g: Goal): string | null {
  const n = g.need.toLocaleString('en-US'), one = g.need === 1
  switch (g.stat) {
    case 'wins': return `Win ${n} ${one ? 'game' : 'games'}`
    case 'goals': return `Score ${n} goals`
    case 'points': return `Put up ${n} points as a team`
    case 'assists': return `Collect ${n} assists`
    case 'shots': return `Take ${n} shots`
    case 'saves': return `Make ${n} saves`
    case 'scorers': return `Have ${n} names on the scoresheet, night by night`
    case 'defence': return `Get ${n} points from the defense`
    case 'strong': return `Score three or more in ${n} ${one ? 'game' : 'games'}`
    case 'close': return `Hold them to two or less in ${n} ${one ? 'game' : 'games'}`
    case 'streak': return `Win ${n} in a row`
    case 'rival': return 'Beat a team from your division'
    case 'debut': return 'Give a prospect from your binder his first game'
    case 'hat': return 'A hat trick by a man in your binder'
    case 'shutout': return 'A shutout by a goalie in your binder'
    case 'owned': return `Get ${n} points from men in your binder`
    case 'ownedShots': return `Get ${n} shots from men in your binder`
    default: return null
  }
}

export function Album({ data, open, swap, busy }: { data: CardBinderView; open: (id: string) => void; swap: (slot: number) => void; busy: boolean }): JSX.Element {
  const t = useAlbumText()
  const english = useLanguage() === 'en'
  const [chapter, setChapter] = useState('')
  const [focus, setFocus] = useState('')
  const pages = data.album ?? []
  const cards = useMemo(() => new Map(data.cards.map((c) => [c.id, c])), [data.cards])
  const clubs = useMemo(() => new Map(data.cards.flatMap((c) => (c.teamAbbr && c.team ? [[c.teamAbbr, c.team] as const] : []))), [data.cards])
  const [narrow, setNarrow] = useState(window.innerWidth < 1500)
  useEffect(() => {
    const on = (): void => setNarrow(window.innerWidth < 1500)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const left = (p: Page): number => p.need - p.have
  const label = (s: string): string => ({ one: '1/1', holo: 'Holo', rookie: 'RC' }[s] ?? t(s))
  const title = (p: Page): string => (english ? asks(p, (a) => clubs.get(a) ?? a) : null) ?? `${t(p.chapter)} · ${label(p.label)}`
  /** One page a subject: the next size up once the small one is full. */
  const current = useMemo(() => {
    const by = new Map<string, Page>()
    for (const p of [...pages].sort((a, b) => a.need - b.need)) {
      const k = p.id.slice(0, p.id.lastIndexOf('/')), was = by.get(k)
      if (!was || was.have >= was.need) by.set(k, p)
    }
    return [...by.values()].sort((a, b) => Number(a.have >= a.need) - Number(b.have >= b.need) || b.have / b.need - a.have / a.need || (a.need - a.have) - (b.need - b.have) || a.label.localeCompare(b.label, undefined, { numeric: true }))
  }, [pages])
  // Three to chase, from three different chapters where there are that many.
  const chase = useMemo(() => {
    const todo = current.filter((p) => p.have < p.need), out: Page[] = []
    for (const p of todo) if (out.length < 3 && !out.some((x) => x.chapter === p.chapter)) out.push(p)
    for (const p of todo) if (out.length < 3 && !out.includes(p)) out.push(p)
    return out
  }, [current])
  const chapters = useMemo(() => [...new Set(pages.map((p) => p.chapter))].map((k) => {
    const all = pages.filter((p) => p.chapter === k), best = new Map<string, CardView>()
    for (const p of all) for (const s of p.slots) { const c = s.card ? cards.get(s.card) : undefined; if (c) best.set(c.id, c) }
    return { k, done: all.filter((p) => p.have >= p.need).length, of: all.length, fan: [...best.values()].sort((a, b) => b.value - a.value).slice(0, 3) }
  }), [pages, cards])

  const pockets = (p: Page, width: number, room: number): JSX.Element => {
    const all = [...p.slots].sort((a, b) => Number(!!b.card) - Number(!!a.card)), had = all.filter((s) => s.card).length
    const max = all.length > room ? room - 1 : room
    // (an unfinished page always shows a pocket to fill)
    const seen = all.length > max && had >= max && had < all.length ? [...all.slice(0, max - 1), all[had]!] : all.slice(0, max)
    return (
    <div className="ab-pockets" style={{ '--pw': `${width}px` } as React.CSSProperties}>
      {seen.map((s) => {
        const c = s.card ? cards.get(s.card) : undefined
        return c ? <button key={s.pid} className="full" onClick={() => open(c.id)} aria-label={`${c.name}, ${c.seasonLabel}`}><GameCard card={c} width={width} /></button>
          : <span key={s.pid} className="hole" title={t('example')}><i>?</i>{s.name}</span>
      })}
      {all.length > seen.length && <em>+{all.length - seen.length}</em>}
    </div>
    )
  }
  const track = (n: number, of: number): JSX.Element => <div className="ab-track"><i style={{ width: `${Math.min(100, Math.round((n / Math.max(1, of)) * 100))}%` }} /></div>

  if (chapter) {
    const list = current.filter((p) => p.chapter === chapter)
    const at = list.find((p) => p.id === focus) ?? list[0]
    return (
      <section className="ab">
        <header><button className="ab-back" onClick={() => setChapter('')}>‹ {t('album')}</button><h2>{t(chapter)}</h2></header>
        {at && (
          <div className={`ab-page big${left(at) ? '' : ' won'}`}>
            <h3>{title(at)}<b>{left(at) ? `${at.have}/${at.need}` : `★ ${at.need}/${at.need}`}</b></h3>
            {track(at.have, at.need)}
            {pockets(at, 112, 24)}
            <small>{left(at) ? `+${at.prize} ${t('stamps')}` : ''}</small>
          </div>
        )}
        <div className="ab-list">{list.map((p) => (
          <button key={p.id} className={`${left(p) ? '' : 'won'}${p === at ? ' on' : ''}`} onClick={() => setFocus(p.id)}>{title(p)}<b>{left(p) ? `${p.have}/${p.need}` : '★'}</b>{track(p.have, p.need)}</button>
        ))}</div>
      </section>
    )
  }
  const stamps = data.stamps ?? 0
  return (
    <section className="ab">
      <div className="ab-stamps" role="img" aria-label={`${t('stamps')} ${stamps}/${STAMPS}`}>
        <b>{t('stamps')}</b>{Array.from({ length: STAMPS }, (_, i) => <i key={i} className={i < stamps ? 'on' : ''}>★</i>)}<strong>{t('pack')}</strong>
      </div>
      <div className="ab-chase">{chase.map((p) => (
        <div key={p.id} className="ab-page">
          <button className="ab-title" onClick={() => { setFocus(p.id); setChapter(p.chapter) }}>{title(p)}<b>{p.have}/{p.need}</b></button>
          {pockets(p, narrow ? 62 : 84, narrow ? 4 : 5)}
          {track(p.have, p.need)}
        </div>
      ))}</div>
      <header><h2>{t('missions')}</h2><span>{t('weekly')}</span></header>
      <div className="ab-goals">{data.board?.goals.map((g, i) => (
        <article key={g.stat}>
          <h3>{(english ? mission(g) : null) ?? `${t(g.stat)}: ${g.need}`}</h3>
          {track(g.have, g.need)}
          <p><b>{g.have.toLocaleString('en-US')}/{g.need.toLocaleString('en-US')}</b>{english && ` · ${RUNS[i]! - g.games} ${RUNS[i]! - g.games === 1 ? 'game' : 'games'} left`}<span className="pay">+{PAYS[i]} ★</span></p>
          <button disabled={busy || !data.swapReady} onClick={() => swap(i)}>{t('swap')}</button>
        </article>
      ))}</div>
      <header><h2>{t('album')}</h2><span>{pages.filter((p) => !left(p)).length}/{pages.length}</span></header>
      <div className="ab-shelf">{chapters.map((c) => (
        <button key={c.k} className={c.done === c.of ? 'won' : ''} onClick={() => { setFocus(''); setChapter(c.k) }}>
          <div className="fan">{c.fan.map((x) => <GameCard key={x.id} card={x} width={66} />)}</div>
          <h3>{t(c.k)}<b>{c.done}/{c.of}</b></h3>
          {track(c.done, c.of)}
        </button>
      ))}</div>
    </section>
  )
}
