/** Dev only: cards with made-up facts, side by side, for judging finishes and frames (scripts/dev/card-sheet.mjs). */
import { createRoot } from 'react-dom/client'
import '../../../src/renderer/index.css'
import '../../../src/renderer/components/rinkside.css'
import { GameCard } from '../../../src/renderer/components/cards/GameCard'
import type { CardView } from '../../../src/worker/protocol'

const q = new URLSearchParams(location.search)
const view = q.get('view') ?? 'finishes'
const W = Number(q.get('w') ?? 300)
const CLUBS = [
  { teamId: 'x0', team: 'Harbour Kings', teamAbbr: 'HBK', colors: { primary: 0x0b3d91, secondary: 0xf2b705 } },
  { teamId: 'x1', team: 'Ridge Foxes', teamAbbr: 'RDG', colors: { primary: 0xb3261e, secondary: 0xf5f5f5 } },
  { teamId: 'x2', team: 'Northern Pines', teamAbbr: 'NPN', colors: { primary: 0x0f5132, secondary: 0xd9c27a } },
  { teamId: 'x3', team: 'Iron City', teamAbbr: 'IRN', colors: { primary: 0x111111, secondary: 0xffb81c } },
  { teamId: 'x4', team: 'Lake Union', teamAbbr: 'LKU', colors: { primary: 0x5bb7d8, secondary: 0x0b1f33 } },
]
const FACES = ['sidney_crosby_7_8_1987', 'connor_mcdavid_13_1_1997', 'david_pastrnak_25_5_1996', 'nathan_mackinnon_1_9_1995', 'jeremy_swayman_24_11_1998']
let n = 0
const card = (o: Partial<CardView> = {}, club = 0): CardView => {
  const i = ++n
  return {
    id: `c${i}`, playerId: `pl${i}`, hasProfile: false, name: 'Anders Lindqvist', pos: 'C', age: 24, number: 10 + ((i * 7) % 80), ...CLUBS[club % CLUBS.length]!,
    year: 2027, seasonLabel: '2027–28', tier: 2, tierName: 'Gold', print: 'base', printLabel: '', setId: 's', setLabel: '2027–28 league set',
    note: 'Leads the club in scoring.', bio: [`6'1"`, '198 lb', 'Sweden'], shoots: i % 2 ? 'L' : 'R', lines: [{ label: '2027–28', gp: 61, g: 31, a: 40 }, { label: 'Career', gp: 402, g: 141, a: 190 }],
    fromLabel: 'Opening Night pack', value: 61, trend: 4, marks: [57], isNew: false, details: [['Born', 'Umea, Sweden'], ['Drafted', '2021, round 1, 9th overall'], ['Shoots', 'Left']], scout: 'Real speed, a clean first pass. Gets pushed off pucks.', ...o,
  }
}
const FIN = { holo: ['Holo', undefined], prism: ['Cracked ice', '41/99'], gold: ['Gold foil', '07/25'], one: ['One of one', '1/1'] } as const
const fin = (f: keyof typeof FIN): Partial<CardView> => ({ finish: f, finishName: FIN[f][0], ...(FIN[f][1] ? { serial: FIN[f][1] } : {}) })
const tier = (t: 0 | 1 | 2 | 3): Partial<CardView> => ({ tier: t, tierName: ['Bronze', 'Silver', 'Gold', 'Diamond'][t]! })
const rc: Partial<CardView> = { rc: true, name: 'Mattias Ek', age: 19, printLabel: 'Rookie card', setLabel: 'Rookie cards', draftLine: '2027 draft, round 1, 4th overall by the Harbour Kings', note: 'First season in the league.', rookieLine: { label: '2027–28', gp: 58, g: 19, a: 24 }, lines: [{ label: '2027–28', gp: 58, g: 19, a: 24 }], details: [['Born', 'Umea, Sweden'], ['Shoots', 'Left']] }
const lg: Partial<CardView> = {
  name: 'Pavel Reilly', print: 'legend', printLabel: 'Legend', seasonLabel: '1994–2011', number: 19, ...tier(3), setLabel: 'Legends', note: 'Number 19 hangs from the rafters. Hall of Fame, class of 2014.',
  lines: [{ label: 'With Harbour Kings', gp: 978, g: 388, a: 471 }, { label: 'Career', gp: 1161, g: 460, a: 597 }],
  legend: { years: '1994–2011', hall: 2014, inHall: true, rafters: 19, honours: ['Won the Continental Cup 2 times', 'Most Valuable Player', 'Captain for 7 seasons', 'Franchise leader: goals, points'] }, details: [['Born', 'Omsk, Russia'], ['Shoots', 'Left']], bio: [],
}
const kinds = ['holo', 'prism', 'gold', 'one'] as const
const sets: Record<string, () => JSX.Element[]> = {
  finishes: () => kinds.map((f, i) => <GameCard key={f} live card={card({ ...fin(f), faceId: FACES[i]!, name: ['Sid Crosling', 'Cole McDay', 'Dav Pastor', 'Nate McKin'][i]! }, i)} width={W} />),
  drawn: () => kinds.map((f, i) => <GameCard key={f} card={card({ ...fin(f), pos: i === 1 ? 'G' : 'C' }, i + 1)} width={W} />),
  plain: () => [0, 1, 2, 3].map((t) => <GameCard key={t} card={card({ ...tier(t as 0), faceId: FACES[t]! }, t)} width={W} />),
  // six cards of a season and three legends, side by side as in the binder; ?faces=1 gives them the first men of the face pack in use
  mixed: () => {
    const face = (id: string): Partial<CardView> => (q.has('faces') ? { faceId: id } : {})
    const old = (name: string, years: string, club: number, num: number, o: Partial<CardView>, l: Partial<NonNullable<CardView['legend']>>): JSX.Element => <GameCard key={name} card={card({ ...lg, name, seasonLabel: years, number: num, age: undefined as never, ...o, legend: { ...lg.legend!, years, rafters: num, ...l } }, club)} width={W} />
    return [
      <GameCard key="1" card={card({ name: 'Anders Lindqvist', number: 14, age: 28, ...tier(0), ...face('dhm-0009') }, 0)} width={W} />,
      <GameCard key="2" card={card({ ...rc, name: 'Mattias Ek', number: 86, age: 20, ...tier(1), print: 'rookie', ...face('dhm-0001') }, 4)} width={W} />,
      <GameCard key="3" card={card({ name: 'Teddy Marchetti-Vaughn', number: 27, age: 28, pos: 'LW', ...tier(2), ...face('dhm-0044') }, 1)} width={W} />,
      old('Pavel Reilly', '1994–2011', 2, 19, face('dhm-0005'), { hall: 2014 }),
      <GameCard key="4" card={card({ name: 'Olli Vanhala', number: 31, age: 36, pos: 'G', ...tier(3), ...face('dhm-0023') }, 3)} width={W} />,
      <GameCard key="5" card={card({ name: 'Cole Haverstock', number: 9, age: 28, pos: 'D', ...tier(2), ...fin('prism'), ...face('dhm-0014') }, 0)} width={W} />,
      old('Bartholomew Featherstonehaugh', '1971–1988', 1, 7, { pos: 'D', ...face('dhm-0066') }, { inHall: false, hall: undefined as never }),
      <GameCard key="6" card={card({ name: 'Jonas Berg', number: 61, age: 28, pos: 'RW', ...tier(1), ...fin('gold'), ...face('dhm-0072') }, 2)} width={W} />,
      old('Torsten Vale', '1982–1999', 0, 1, { pos: 'G', ...fin('gold'), print: 'auto', printLabel: 'Signed' }, { hall: 2003 }),
    ]
  },
  prints: () => [<GameCard key="a" card={card({ ...rc, ...tier(0), print: 'draft', printLabel: 'Draft day' })} width={W} />, <GameCard key="b" card={card({ ...tier(1), print: 'playoff', printLabel: 'Playoffs' }, 1)} width={W} />, <GameCard key="c" card={card({ ...tier(2), print: 'foil', printLabel: 'Award foil' }, 2)} width={W} />, <GameCard key="d" card={card({ ...rc, ...tier(3), ...fin('prism'), print: 'playoff', printLabel: 'Playoffs' }, 3)} width={W} />],
  names: () => ['Bo Li', 'Marek Dvorak-Hill', 'Sebastian Vatanen-Kowalczyk', 'Konstantin Aleksandrovich-Petrov'].map((name, i) => <GameCard key={name} card={card({ name, ...tier(i as 0), team: i > 1 ? 'Saskatchewan Wheat Barons' : 'Iron City' }, i)} width={W} />),
  rookie: () => [<GameCard key="a" card={card({ ...rc, faceId: FACES[1]!, ...tier(1) })} width={W} />, <GameCard key="b" back card={card({ ...rc, ...tier(1) })} width={W} />, <GameCard key="c" live card={card({ ...rc, ...fin('holo'), ...tier(1) }, 1)} width={W} />, <GameCard key="d" card={card({ ...rc, print: 'draft', printLabel: 'Draft day', note: '2027 draft, round 1, 4th overall by the Harbour Kings.', rookieLine: undefined as never, lines: [{ label: '2026–27', league: 'Ontario Hockey League', gp: 60, g: 41, a: 50 }], ...tier(0) }, 2)} width={W} back />],
  legend: () => [<GameCard key="a" card={card({ ...lg, faceId: FACES[0]! })} width={W} />, <GameCard key="b" back card={card(lg)} width={W} />, <GameCard key="c" live card={card({ ...lg, ...fin('gold'), print: 'auto', printLabel: 'Signed' }, 2)} width={W} />, <GameCard key="d" card={card({ ...lg, pos: 'G', name: 'Torsten Vale', number: 1 }, 1)} width={W} />],
  backs: () => [<GameCard key="a" back card={card()} width={W} />, <GameCard key="b" back card={card({ lines: [], bio: [], details: [['Shoots', 'Left']], note: 'Centre, 24.' })} width={W} />, <GameCard key="c" back card={card({ ...fin('holo'), note: 'A Bronze man.' }, 1)} width={W} />, <GameCard key="d" back card={card({ ...fin('one'), print: 'one', note: 'The goal that won the Continental Cup, in overtime. Game 6, 3–2 over the Ridge Foxes, Jun 10, 2028. One printed.' }, 1)} width={W} />],
  portraits: () => Array.from({ length: Number(q.get('n') ?? 24) }, (_, i) => <GameCard key={i} card={card({ ...tier((i % 4) as 0), name: ['Jonas Berg', 'Olli Vanhala', 'Rick Stanton', 'Marek Dvorak-Hill'][i % 4]!, pos: i % 4 === 3 ? 'G' : 'D', bio: [`${168 + ((i * 13) % 80)} lb`] }, i)} width={W} />),
  // men of the built-in face pack at an age, each with a name that fits him: ?view=pool&men=1@28,61@20@Olli Vanhala@G@Finland@Turku,5@28@Pavel Reilly@D@Canada@Regina@legend
  // (HOCKEY_FACES_ART points at the pack)
  pool: () => (q.get('men') ?? '1@28').split(',').map((m, i) => {
    const [no, age, name, pos, land, town, old] = m.split('@'), faceId = `dhm-${no!.padStart(4, '0')}`
    const who: Partial<CardView> = { faceId, ...(name ? { name } : {}), ...(pos ? { pos } : {}), ...(land ? { bio: [`6'1"`, '198 lb', land], details: [['Born', `${town}, ${land}`], ['Shoots', 'Left']] } : {}) }
    return <GameCard key={i} card={card(old ? { ...lg, ...who, age: undefined as never, bio: [], legend: { ...lg.legend!, rafters: 10 + i } } : { ...tier((i % 4) as 0), age: Number(age ?? 28), ...who }, i)} width={W} />
  }),
  legends: () => Array.from({ length: 12 }, (_, i) => <GameCard key={i} card={card({ ...lg, pos: i % 4 === 3 ? 'G' : 'D' }, i)} width={W} />),
  grid: () => Array.from({ length: 60 }, (_, i) => <GameCard key={i} live={q.has('live')} card={card({ ...fin(kinds[i % 4]!), pos: i % 5 === 3 ? 'G' : 'C' }, i)} width={W} />),
}
createRoot(document.getElementById('root')!).render(
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 26, padding: 26, background: '#0a0f18', minHeight: '100vh', boxSizing: 'border-box', alignContent: 'flex-start', overflowY: 'auto', height: '100vh' }}>{sets[view]!()}</div>,
)
