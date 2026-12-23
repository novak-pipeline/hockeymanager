/**
 * MY GUY, WHO ELSE WANTS HIM, AND HOW IT TURNED OUT (docs/SCOUTING-FUN.md §2-4).
 *
 *  - BACKING. The GM can put his own name beside a kid, twice a draft class at
 *    most. Each scout who has a rank on him says where he stands, from that
 *    rank. The backing lives on the same ledger as the scouts' own calls
 *    (scoutFinds.ts), so it is judged by the same rule, years later.
 *  - RIVALS. Before our pick: which clubs picking ahead of us may take him. A
 *    need is a head count anyone can make. What a club thinks of him is only
 *    what our scouts hear, and they hear it wrong a fair part of the time.
 *  - THE PAYOFF. When a kid we backed, passed on or found has his verdict, one
 *    mail, from the scout who was in it. At most two a season.
 *
 * PURE. The career gathers the facts; this decides and writes.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { ordinalOf } from '@engine/story/officeCopy'
import { capSentences, fillable, pickStable, stableSeed } from '@engine/story/prose'

/** Kids a GM may back in one draft class. */
export const BACK_LIMIT = 2

export type BackSide = 'for' | 'against' | 'even' | 'unseen'

/** A scout's answer when the GM backs a kid. */
export interface BackTake {
  scoutId?: string
  name: string
  side: BackSide
  text: string
}

const v = (id: string, text: string, conditions?: ContentVariant['conditions'], text2?: string): ContentVariant =>
  ({ id, text, ...(conditions ? { conditions } : {}), ...(text2 !== undefined ? { text2 } : {}) })

/* ─────────────────────────── backing him ─────────────────────────── */

/** Where a scout stands on a kid the GM has just backed: his rank against the book's. */
export function sideOf(his: number, book: number): 'for' | 'against' | 'even' {
  const gap = Math.max(4, Math.round(book * 0.2))
  return his <= book - gap ? 'for' : his >= book + gap ? 'against' : 'even'
}

/** Slots {last} {his} {book} */
export const BACK_POOL: ContentVariant[] = [
  v('bk.for.0', 'I\'ve had {last} {his} on my list for a while. You\'ll get no argument here.', { side: 'for' }),
  v('bk.for.1', 'Good. I have him {his} and I was getting tired of saying it alone.', { side: 'for' }),
  v('bk.for.2', 'The book has {last} {book}. I have him {his}. I\'m with you.', { side: 'for' }),
  v('bk.for.3', 'If he\'s there when we pick, I\'ll carry the sweater down myself.', { side: 'for' }),
  v('bk.for.4', 'That\'s my {his}. I\'d have brought him up if you hadn\'t.', { side: 'for' }),
  v('bk.against.0', 'I have {last} {his}. You\'re the boss, but I want it written down.', { side: 'against' }),
  v('bk.against.1', 'The book has him {book} and I think the book is high. I\'m {his} on him.', { side: 'against' }),
  v('bk.against.2', 'I\'ve watched him, and I don\'t see it. {His} for me.', { side: 'against' }),
  v('bk.against.3', 'I\'ll go see him again because you asked. Right now he\'s {his} on my list.', { side: 'against' }),
  v('bk.against.4', 'There are a lot of kids I\'d take first. I have him {his}.', { side: 'against' }),
  v('bk.even.0', 'I\'m about where everybody is on {last}, {his}. I can live with it.', { side: 'even' }),
  v('bk.even.1', '{His} for me. Take him around there and nobody will blink.', { side: 'even' }),
  v('bk.even.2', 'I like him fine at {his}. I wouldn\'t move up for him.', { side: 'even' }),
  v('bk.even.3', 'No fight from me. No parade either. I have him {his}.', { side: 'even' }),
  v('bk.unseen.0', 'None of us has a rank on {last} yet. I\'ll get somebody to a game.', { side: 'unseen' }),
  v('bk.unseen.1', 'You\'re ahead of us on this one. Nobody here has done the work on {last}.', { side: 'unseen' }),
  v('bk.unseen.2', 'Where did you see him? We don\'t have him on a list. Give me a few weeks.', { side: 'unseen' }),
]

/** Up to two answers: the man most for him and the man most against, or the closest to the book. */
export function backTakes(a: {
  key: string
  last: string
  book: number
  scouts: ReadonlyArray<{ id: string; name: string; rank: number }>
  headScout: { id?: string; name: string }
}): BackTake[] {
  const line = (side: BackSide, k: string, his?: number): string => {
    const h = his !== undefined ? ordinalOf(his) : ''
    const got = pickStable(BACK_POOL, { side }, `${a.key}|${k}`)
    return got ? renderTemplate(got.text, { last: a.last, his: h, His: h, book: ordinalOf(a.book) }) : ''
  }
  if (a.scouts.length === 0) {
    return [{ ...(a.headScout.id !== undefined ? { scoutId: a.headScout.id } : {}), name: a.headScout.name, side: 'unseen', text: line('unseen', 'hs') }]
  }
  const by = [...a.scouts].sort((x, y) => x.rank - y.rank || (x.id < y.id ? -1 : 1))
  const hi = by[0]!, lo = by[by.length - 1]!
  const chosen = lo !== hi && sideOf(hi.rank, a.book) !== sideOf(lo.rank, a.book) ? [hi, lo] : [hi]
  return chosen.map((s) => {
    const side = sideOf(s.rank, a.book)
    return { scoutId: s.id, name: s.name, side, text: line(side, s.id, s.rank) }
  })
}

/* ─────────────────────────── draft night ─────────────────────────── */

/** He went to somebody else. Slots {name} {last} {club} {at} {when} */
export const GUY_GONE_POOL: ContentVariant[] = [
  v('gg.0', '{club} take {name} at {at}', undefined, 'That was your man. {when} He\'s theirs now, and we\'ll be playing against him if you were right.'),
  v('gg.1', '{name} is off the board at {at}', undefined, 'You put your name beside {last}, and {club} got to him first. {when}'),
  v('gg.2', 'Your man goes to {club}', undefined, 'They called {name} {at} overall. {when} It stays on file that you wanted him.'),
  v('gg.3', '{club} beat you to {name}', undefined, '{At} overall. {when} The room knew you liked him, so it was quiet for a minute.'),
  v('gg.4', '{name}, {at}, to {club}', undefined, 'You backed him and he\'s gone. {when} We\'ll see in a few years who was right.'),
]

/* ─────────────────────────── who else wants him ─────────────────────────── */

/** What a club thinks of him, as one of our scouts hears it. */
export type RivalHeat = 'high' | 'some'

export interface RivalWord {
  teamId: string
  club: string
  abbr: string
  /** The overall pick they hold before ours. */
  at: number
  heat: RivalHeat
  /** Counted off their rosters: short at his position. */
  need: boolean
  text: string
}

/** Standard deviation of what a scout hears, in log places (0.55 ≈ a third heard as a seventh or a second). */
export const HEARD_NOISE = 0.55
/** Places on a club's board that sound like "high" and like "some interest". */
export const HEARD_HIGH = 3
export const HEARD_SOME = 7

/** What our man hears of where a club has him. `place` is the kid's true place among the men still on that club's board. */
export function heardHeat(place: number, key: string): RivalHeat | null {
  // Neighbouring keys hash to neighbouring numbers, so scramble before reading one as a draw.
  const u = (s: string): number => {
    let h = stableSeed(`${key}|${s}`) | 0
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16
    return ((h >>> 0) + 0.5) / 4294967296
  }
  const z = Math.sqrt(-2 * Math.log(u('r'))) * Math.cos(2 * Math.PI * u('t'))
  const heard = place * Math.exp(z * HEARD_NOISE)
  return heard <= HEARD_HIGH ? 'high' : heard <= HEARD_SOME ? 'some' : null
}

/** Slots {club} {at} {last} {scout} {have} {group} */
export const RIVAL_POOL: ContentVariant[] = [
  v('rv.high.need.0', '{club} pick {at} and carry {have} {group} between the big club and the farm. {scout} hears {last} is near the top of their list.', { heat: 'high', need: true }),
  v('rv.high.need.1', '{club} need {group}. They have {have}, farm included. {scout} was told they like {last} a lot.', { heat: 'high', need: true }),
  v('rv.high.need.2', '{scout} would worry about {club} at {at}. They\'re down to {have} {group} and, from what he hears, high on {last}.', { heat: 'high', need: true }),
  v('rv.high.0', '{scout} hears {club} have {last} near the top of what\'s left. They pick {at}.', { heat: 'high', need: false }),
  v('rv.high.1', 'If {scout} has it right, {club} take him at {at}.', { heat: 'high', need: false }),
  v('rv.high.2', '{club}, {at}. {scout} got the same story from two people: they want {last}.', { heat: 'high', need: false }),
  v('rv.high.3', 'The talk {scout} picked up is that {club} would be glad to see {last} at {at}.', { heat: 'high', need: false }),
  v('rv.some.need.0', '{club} have {have} {group} in the whole organization and pick {at}. {scout} hears {last} is one of a few names there.', { heat: 'some', need: true }),
  v('rv.some.need.1', '{club} are short of {group}, {have} with the farm counted. {scout} thinks {last} is in their mix at {at}.', { heat: 'some', need: true }),
  v('rv.some.0', '{scout} hears {last}\'s name around {club}, who pick {at}. Not first on the list, though.', { heat: 'some', need: false }),
  v('rv.some.1', '{club} at {at} are a maybe. {scout} says they\'ve asked about {last}, and about other kids too.', { heat: 'some', need: false }),
  v('rv.some.2', '{scout} puts {club} down as interested. They pick {at}.', { heat: 'some', need: false }),
  v('rv.some.3', 'Somebody at {club} likes {last}, says {scout}. Whether it\'s the man who makes the call, he doesn\'t know.', { heat: 'some', need: false }),
]

export function rivalText(a: { key: string; heat: RivalHeat; need: boolean; slots: Record<string, string>; used: Set<string> }): string {
  const pool = RIVAL_POOL.filter((x) => x.conditions?.['heat'] === a.heat && x.conditions?.['need'] === a.need && fillable(x, a.slots))
  const fresh = pool.filter((x) => !a.used.has(x.id))
  const got = pickStable(fresh.length > 0 ? fresh : pool, { heat: a.heat, need: a.need }, a.key)
  if (!got) return ''
  a.used.add(got.id)
  return capSentences(renderTemplate(got.text, a.slots))
}

/* ─────────────────────────── the payoff ─────────────────────────── */

/** Payoff mails a season at most, and days between two. */
export const PAYOFF_PER_SEASON = 2
export const PAYOFF_GAP_DAYS = 45

/** Slots {name} {last} {scout} {year} {now} {his} {at} {ours} {oursAt} {round}.
 *  `here`: the scout still works for us and is the one writing. */
export const PAYOFF_POOL: ContentVariant[] = [
  // We backed him, he made it, he's ours.
  v('po.bm.of.0', 'Your man made it', { kind: 'backedMade', ours: true, side: 'for', here: true }, 'You backed {name} in {year}, and so did I. {now} I thought you\'d want to hear it from somebody who was there.'),
  v('po.bm.of.1', 'We were right about {last}', { kind: 'backedMade', ours: true, side: 'for', here: true }, 'I went back to the {year} file this morning. Your name was on {name}, and mine was under it. {now}'),
  v('po.bm.of.2', '{name}, {year}', { kind: 'backedMade', ours: true, side: 'for', here: true }, 'Two of us had him higher than the book that spring, you and me. {now} I\'m keeping that page.'),
  v('po.bm.oa.0', 'I had {last} wrong', { kind: 'backedMade', ours: true, side: 'against', here: true }, 'When you backed {name} in {year} I told you I had him {his}. {now} You saw something I didn\'t. I\'d like to know what it was.'),
  v('po.bm.oa.1', 'About {last}', { kind: 'backedMade', ours: true, side: 'against', here: true }, 'I said {his} in {year} and asked for it to be written down. It was. {now} That one is yours.'),
  v('po.bm.oa.2', 'You can say it', { kind: 'backedMade', ours: true, side: 'against', here: true }, '{name}. I argued with you in {year}, and I had him {his}. {now} Next time I\'ll go see him twice before I open my mouth.'),
  // We backed him, he made it, for somebody else.
  v('po.bm.tf.0', '{last} made it, just not here', { kind: 'backedMade', ours: false, side: 'for', here: true }, 'You and I both wanted {name} in {year}. {now} I still think about that night.'),
  v('po.bm.tf.1', 'We had the right kid', { kind: 'backedMade', ours: false, side: 'for', here: true }, 'It was {name}, {year}. You backed him, I backed you, and he went to somebody else. {now}'),
  v('po.bm.tf.2', 'The {year} file on {last}', { kind: 'backedMade', ours: false, side: 'for', here: true }, 'I took it out again. We both had {name} ahead of the book, and we didn\'t come home with him. {now}'),
  v('po.bm.ta.0', 'You liked {last}. I didn\'t.', { kind: 'backedMade', ours: false, side: 'against', here: true }, 'I had {name} {his} in {year} and I was glad when he went somewhere else. {now} You were right about the player.'),
  v('po.bm.ta.1', 'I owe you one on {last}', { kind: 'backedMade', ours: false, side: 'against', here: true }, 'You put your name on {name} in {year}. I told you he was {his} on my list. {now} He could have been ours.'),
  v('po.bm.oe.0', '{last} is a player', { kind: 'backedMade', ours: true, side: 'even', here: true }, 'When you backed {name} in {year}, I said I could live with it. {now} I should have said it louder.'),
  v('po.bm.oe.1', 'You were surer than I was', { kind: 'backedMade', ours: true, side: 'even', here: true }, 'I had {name} about where the book did in {year}. You put your name on him. {now}'),
  v('po.bm.te.0', 'Your man from {year}', { kind: 'backedMade', ours: false, side: 'even', here: true }, 'I had {name} right where the book did, and you put your name on him. {now} I went back and checked my notes. They\'re no help.'),
  v('po.bm.te.1', '{last}, the one you backed', { kind: 'backedMade', ours: false, side: 'even', here: true }, 'You liked {name} more than any of us did in {year}, and we didn\'t get him. {now}'),
  v('po.bm.o.0', '{last} turned out', { kind: 'backedMade', ours: true }, 'You backed {name} in {year}. {now} The file has your name on it.'),
  v('po.bm.o.1', 'Your call from {year}', { kind: 'backedMade', ours: true }, 'It was {name}. {now} Nobody else gets credit for that one.'),
  v('po.bm.t.0', 'The one you wanted in {year}', { kind: 'backedMade', ours: false }, '{name} was your man at that draft, and he went to another club. {now} You had him right.'),
  v('po.bm.t.1', 'You had {last} right', { kind: 'backedMade', ours: false }, 'He was the kid you backed in {year}. We didn\'t get him. {now}'),
  // We backed him and he didn't.
  v('po.bb.f.0', 'It didn\'t happen for {last}', { kind: 'backedBust', side: 'for', here: true }, 'You backed {name} in {year} and I told you to. {now} I\'ve been through my notes, and I\'d have written the same thing again. That bothers me more.'),
  v('po.bb.f.1', '{last}, and what we missed', { kind: 'backedBust', side: 'for', here: true }, 'We both had {name} higher than the book in {year}. {now} The book had that one.'),
  v('po.bb.f.2', 'Closing the file on {last}', { kind: 'backedBust', side: 'for', here: true }, '{now} You and I liked him in {year}, and we liked him too much. I\'ll take my half.'),
  v('po.bb.a.0', 'About {last}', { kind: 'backedBust', side: 'against', here: true }, 'I had {name} {his} the year you backed him. {now} I\'m not writing to gloat. I missed plenty that spring too.'),
  v('po.bb.a.1', '{name}, for the record', { kind: 'backedBust', side: 'against', here: true }, 'You asked me to keep track. {now} I was {his} on him in {year}, and you went the other way.'),
  v('po.bb.a.2', 'One for my side', { kind: 'backedBust', side: 'against', here: true }, 'We argued over {name} in {year}. {now} I\'d still rather work for a GM who has an opinion.'),
  v('po.bb.e.0', 'About {last}', { kind: 'backedBust', side: 'even', here: true }, 'You backed {name} in {year} and I didn\'t say much either way. {now} I should have said more, one way or the other.'),
  v('po.bb.e.1', '{name}, {year}', { kind: 'backedBust', side: 'even', here: true }, 'I had him where the book had him, and you went with your gut. {now} It happens to everybody who picks.'),
  v('po.bb.0', 'It didn\'t happen for {last}', { kind: 'backedBust' }, '{name} was your man in {year}. {now} Most of them don\'t make it. This one had your name beside him.'),
  v('po.bb.1', 'The kid you backed in {year}', { kind: 'backedBust' }, 'That was {name}. {now} We\'re closing the file.'),
  // A scout wanted him, we took somebody else, he made it.
  v('po.pa.h.0', 'The other kid in {year}', { kind: 'passed', here: true }, 'We took {ours} at {oursAt}. I had {name} on my list, higher than the book did, and he went {at}. {now} I\'m not blaming anybody. I should have been louder.'),
  v('po.pa.h.1', 'Do you remember {name}?', { kind: 'passed', here: true }, 'I pushed him in {year}. We called {ours} at {oursAt}, and {last} went {at}. {now}'),
  v('po.pa.h.2', '{last} was on my list', { kind: 'passed', here: true }, '{year}, our pick at {oursAt}. We went with {ours}. I had {name} up high and he lasted until {at}. {now} I think about that one on long drives.'),
  v('po.pa.h.3', 'One that got by us', { kind: 'passed', here: true }, '{name} was still there when we picked {oursAt} in {year}, and I liked him more than the book did. We took {ours}. {now}'),
  v('po.pa.0', '{scout} had {last}', { kind: 'passed', here: false }, 'It\'s in the {year} file: {scout} had {name} well above the book. We took {ours} at {oursAt}, and {last} went {at}. {now}'),
  v('po.pa.1', 'A note {scout} left behind', { kind: 'passed', here: false }, '{scout} doesn\'t work here any more. The {year} notes do. They say {name}, who went {at} after we took {ours} at {oursAt}. {now}'),
  // A scout found him, we drafted him, he made it.
  v('po.fi.h.0', 'The kid from {year}', { kind: 'find', here: true }, 'I filed the first report we had on {name}, and you took him in {round}. {now} That\'s why I do the driving.'),
  v('po.fi.h.1', '{last} is a regular', { kind: 'find', here: true }, '{now} I still have my first page on him. I asked for a pick in {round} and you gave me one.'),
  v('po.fi.h.2', 'My find, your pick', { kind: 'find', here: true }, 'It was {name}, {round}, {year}. {now} There are more like him out there. I just don\'t know where yet.'),
  v('po.fi.h.3', 'You listened on {last}', { kind: 'find', here: true }, 'I was the first one here to write him up, and in {year} you took him in {round}. {now} I haven\'t forgotten that.'),
  v('po.fi.0', '{scout} found this one', { kind: 'find', here: false }, '{name}, {round}, {year}. The first report in his file is {scout}\'s. {now} Somebody should call and say so.'),
  v('po.fi.1', 'Credit where it\'s due', { kind: 'find', here: false }, '{scout} has moved on, but {scout} filed on {name} before anybody here did. You took him in {round}. {now}'),
]

export type PayoffKind = 'backedMade' | 'backedBust' | 'passed' | 'find'
