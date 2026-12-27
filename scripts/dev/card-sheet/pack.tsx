/** Dev only: the wrappers side by side (?view=wraps), the binder with a small made-up collection (?view=binder), or one pack on the opening stage with made-up cards (scripts/dev/pack-film.mjs). */
import { createRoot } from 'react-dom/client'
import '../../../src/renderer/index.css'
import '../../../src/renderer/components/rinkside.css'
import { SimContext } from '../../../src/renderer/hooks/useSim'
import { PackWrapper } from '../../../src/renderer/components/cards/PackWrapper'
import { PackOpeningHost, useCardUi } from '../../../src/renderer/components/cards/PackOpening'
import type { SimClient } from '../../../src/worker/client'
import { CardBinder } from '../../../src/renderer/components/cards/CardBinder'
import type { CardBinderView, CardMissionView, CardPackView, CardView } from '../../../src/worker/protocol'

const q = new URLSearchParams(location.search)
const colors = { primary: Number(q.get('p') ?? 0x0b3d91), secondary: Number(q.get('s') ?? 0xf2b705) }
const NAMES: Record<string, string> = {
  opening: 'Opening Night', draft: 'Draft Class', playoff: 'Playoff', cup: 'Champions', milestone: 'Milestone', challenge: 'Office Challenge',
  awards: 'Awards Night', wrapped: 'Year in Review', legends: 'Legends', mission: 'Collector', set: 'Reserve',
}
const pack = (theme: string): CardPackView => ({
  id: `p-${theme}`, theme, name: NAMES[theme]!, blurb: '', date: 'Jun 10, 2028', seasonLabel: '2027-28', reason: 'Continental Cup champions. 4–2 over the Ridge Foxes.', colors, teamId: 'x0', teamAbbr: 'HBK',
})
const T = ['Bronze', 'Silver', 'Gold', 'Diamond'] as const
const FIN = { holo: ['Holo', undefined], prism: ['Cracked ice', '41/99'], gold: ['Gold foil', '07/25'], one: ['One of one', '1/1'] } as const
const men = ['Anders Lindqvist', 'Mattias Ek', 'Rick Stanton', 'Olli Vanhala', 'Marek Dvorak']
const best = (q.get('best') ?? '3') as '0' | '1' | '2' | '3' | keyof typeof FIN | 'cup'
const cards: CardView[] = men.map((name, i): CardView => {
  const last = i === 4
  const fin = last && best in FIN ? (best as keyof typeof FIN) : undefined
  const tier = (last ? (/^\d$/.test(best) ? Number(best) : 2) : [0, 0, 1, 2][i]!) as 0 | 1 | 2 | 3
  return {
    id: `c${i}`, playerId: `pl${i}`, hasProfile: false, name, pos: i === 2 ? 'G' : 'C', age: 24, number: 11 + i * 9, teamId: 'x0', team: 'Harbour Kings', teamAbbr: 'HBK', colors: i % 2 ? { primary: 0xb3261e, secondary: 0xf5f5f5 } : colors,
    year: 2027, seasonLabel: '2027-28', tier, tierName: T[tier], print: last && best === 'cup' ? 'one' : 'base', printLabel: last && best === 'cup' ? 'One of one' : '', setId: 's', setLabel: '2027-28 league set',
    note: last && best === 'cup' ? 'The goal that won the Continental Cup, in overtime. Game 6, 3–2 over the Ridge Foxes, Jun 10, 2028. One printed.' : 'Leads the club in scoring.', bio: ['6\'1"', '198 lb'], shoots: 'L',
    lines: [{ label: '2027-28', gp: 61, g: 31, a: 40 }], fromLabel: 'Champions pack', value: [4, 5, 13, 54, best === 'cup' ? 2140 : fin ? 420 : 226][i]!, trend: 0, marks: [4], isNew: true,
    ...(fin ? { finish: fin, finishName: FIN[fin][0], ...(FIN[fin][1] ? { serial: FIN[fin][1] } : {}) } : {}), ...(last && best === 'cup' ? { finish: 'one', finishName: 'One of one', serial: '1/1' } : {}),
  }
})
const theme = q.get('theme') ?? 'opening'
const slot = (i: number, why: string): NonNullable<CardMissionView['slots']>[number] => ({ playerId: `pl${i}`, name: men[i]!, pos: i === 2 ? 'G' : 'C', why, cardId: `c${i}` })
const hole = (name: string, pos: string, why: string, hint: string): NonNullable<CardMissionView['slots']>[number] => ({ playerId: name, name, pos, why, hint })
const missions: CardMissionView[] = [
  { id: 'champs:2026', name: 'The 2027 Ridge Foxes', blurb: 'The eight men at the top of the Ridge Foxes\u2019 scoring and in their net the year they won the Continental Cup.', reward: 'A Reserve pack: one rare finish for certain', have: 4, need: 7, missing: [], done: false, curated: true, chased: true, slots: [
    slot(0, '31 goals, 71 points'), hole('Jonas Aaltonen', 'C', '28 goals, 66 points', 'In the league. Any pack can have him.'), slot(1, '22 goals, 60 points'), slot(3, '25 goals, 52 points'),
    hole('Pavel Hruska', 'LW', '19 goals, 44 points', 'On a farm club. He turns up less often than a regular.'), hole('Teppo Kinnunen', 'D', '8 goals, 41 points', 'No longer in the league. Chase this set and he can come as a late printing from 2026-27.'), { ...hole('Ed Marsh', 'D', '4 goals, 30 points', 'No card of him can be printed any more. The set does not need him.'), gone: true }, slot(2, '44 wins in 61 games') ] },
  { id: 'awards:2026', name: 'Awards night 2027', blurb: 'Every man who went home with an award for 2026-27.', reward: 'A Collector pack', have: 3, need: 3, missing: [], done: true, doneLabel: '2027-28', owed: true, curated: true, slots: [slot(4, 'Most Valuable Player'), slot(0, 'Leading scorer'), slot(2, 'Best goaltender')] },
  { id: 'tiers', name: 'One of each', blurb: 'A Bronze, a Silver, a Gold and a Diamond card.', reward: 'A Collector pack', have: 3, need: 4, missing: ['Diamond'], done: false },
]
cards[4]!.since = [['Age', '24', '27'], ['Club', 'Harbour Kings', 'Ridge Foxes'], ['Games', '204', '441'], ['Goals', '88', '205'], ['Points', '190', '467']]
if (best === 'one' || best === 'cup') cards[4]!.story = ['One card in 1,500 comes off the press like this. Yours was in a Champions pack, 2027-28.', '237 games and 277 points since it was printed.', 'He plays for the Ridge Foxes now.']
const old = { ...cards[4]!, id: 'c9', year: 2025, seasonLabel: '2025-26', tier: 1 as const, tierName: 'Silver', value: 61, since: [] }
const binder: CardBinderView = { packs: q.get('view') === 'binder' ? [pack('set'), pack('draft')] : [pack(theme), pack('draft'), pack('set')], cards: [...cards, old], sets: [{ id: 's', label: '2027-28', count: 6 }], byTier: [2, 2, 1, 1], totalValue: 700, totalTrend: 31, bestId: 'c4', missions, clubName: 'Harbour Kings', colors, teamId: 'x0', teamAbbr: 'HBK', packsThisSeason: 4, showcase: ['c4', 'c3', 'c2'] } as unknown as CardBinderView
const client = {
  openCardPack: () => new Promise((r) => setTimeout(() => r({ type: 'cardPack', pack: pack(theme), opened: cards, cards: binder }), 60)),
  markCardsSeen: () => Promise.resolve({ type: 'cards' }), getCardReport: () => Promise.resolve({ type: 'error', message: '' }), getCards: () => Promise.resolve({ type: 'cards', cards: binder }), getOffice: () => Promise.resolve({ type: 'error', message: '' }), onUpdate: () => () => {}, subscribe: () => () => {},
  chaseCardSet: () => Promise.resolve({ type: 'cards', cards: binder }), setCardShowcase: () => Promise.resolve({ type: 'cards', cards: binder }),
} as unknown as SimClient

const wraps = q.get('view') === 'wraps', book = q.get('view') === 'binder'
if (!wraps && !book) useCardUi.getState().openPack(pack(theme))
createRoot(document.getElementById('root')!).render(
  <SimContext.Provider value={client}>
    {book ? <div style={{ background: '#0a0f18', minHeight: '100vh', padding: 28 }}><CardBinder onNavigate={() => {}} /></div> : wraps
      ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 34, padding: 30, background: '#0a0f18', minHeight: '100vh', boxSizing: 'border-box' }}>{Object.keys(NAMES).map((t) => <PackWrapper key={t} pack={pack(t)} width={Number(q.get('w') ?? 210)} />)}</div>
      : <PackOpeningHost />}
  </SimContext.Provider>,
)
