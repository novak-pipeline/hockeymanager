/**
 * A prospect's summer choice in words: the note on each place he could play,
 * the mail that opens the summer, and the line that says where he went and why.
 * Every line is picked by the thing that decided it (prospectChoice.ts), so the
 * reason given is the reason he had.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'
import type { ChoiceReason, ProgramOffer } from '@engine/world/prospectChoice'

const v = (id: string, text: string): ContentVariant => ({ id, text })

/** Where he would play in the lineup, from his place at his position. */
export function iceWords(o: Pick<ProgramOffer, 'rank' | 'spots'>): string {
  if (o.spots === 2) return o.rank === 1 ? 'the starter' : 'the backup'
  if (o.rank > o.spots) return 'in and out of the lineup'
  if (o.spots === 6) return o.rank <= 2 ? 'top pair' : o.rank <= 4 ? 'second pair' : 'third pair'
  return o.rank <= 3 ? 'first line' : o.rank <= 6 ? 'second line' : o.rank <= 9 ? 'third line' : 'fourth line'
}

/** Went somewhere new. Slots {name} {last} {club} {from} {ice}. */
const WENT: Record<ChoiceReason, ContentVariant[]> = {
  level: [
    v('pc.w.l1', '{name} is going to {club}. He wants better hockey than he had with {from}.'),
    v('pc.w.l2', '{name} leaves {from} for {club}, a step up in league.'),
    v('pc.w.l3', '{name} plays for {club} this year, a league up from {from}.'),
    v('pc.w.l4', '{name} picked {club}. The better league decided it.'),
  ],
  ice: [
    v('pc.w.i1', '{name} is off to {club}, where they see him as {ice}.'),
    v('pc.w.i2', '{name} chose {club} over {from} for the ice time. He starts as {ice}.'),
    v('pc.w.i3', '{club} offered {name} a bigger job than {from} did, {ice}, and he took it.'),
  ],
  school: [
    v('pc.w.s1', '{name} is going to school. He plays for {club} this season.'),
    v('pc.w.s2', '{name} wanted a degree along with the hockey, so it is {club}.'),
    v('pc.w.s3', '{name} enrolled at {club}. College was always his plan.'),
  ],
  home: [
    v('pc.w.h1', '{name} picked {club} and stays close to home.'),
    v('pc.w.h2', '{name} goes to {club}. Being near his family counted.'),
    v('pc.w.h3', '{name} had other places to go and picked {club}, near home.'),
  ],
  settled: [
    v('pc.w.x1', '{name} joins {club}.'),
    v('pc.w.x2', '{name} plays for {club} this season.'),
  ],
}

/** Went back. Slots {name} {club} {ice}. */
const STAYED: Record<ChoiceReason, ContentVariant[]> = {
  level: [
    v('pc.s.l1', '{name} goes back to {club}. Nobody offered him better hockey.'),
    v('pc.s.l2', '{name} stays with {club}, the best league on his table.'),
  ],
  ice: [
    v('pc.s.i1', '{name} goes back to {club}, where he is {ice}.'),
    v('pc.s.i2', '{name} stays at {club}. He wanted the minutes.'),
    v('pc.s.i3', '{name} turned down a move. He plays more at {club}.'),
  ],
  school: [
    v('pc.s.s1', '{name} goes back to {club} and keeps up his classes.'),
  ],
  home: [
    v('pc.s.h1', '{name} stays with {club}, near home.'),
    v('pc.s.h2', '{name} could have left {club} and wanted to stay close to his family.'),
  ],
  settled: [
    v('pc.s.x1', '{name} goes back to {club}. He likes it there.'),
    v('pc.s.x2', '{name} stays with {club}. He knows the coach and the room.'),
    v('pc.s.x3', '{name} is happy at {club} and is going back.'),
  ],
}

/** What your view did. Slots {last} {club} (where you wanted him). */
const SWAYED = [
  v('pc.a.y1', 'You talked him into it.'),
  v('pc.a.y2', '{last} was leaning the other way until you called.'),
  v('pc.a.y3', 'That was your advice, and he took it over his own pick.'),
]
const AGREED = [
  v('pc.a.g1', 'You both saw it the same way.'),
  v('pc.a.g2', 'It was your pick and his.'),
]
const IGNORED = [
  v('pc.a.n1', 'You liked {club} for him. He thanked you and did it his way.'),
  v('pc.a.n2', 'He heard you out on {club}. The answer was still no.'),
  v('pc.a.n3', 'You wanted {club}. {last} had made up his mind.'),
]

export function choiceLine(args: {
  key: string; name: string; from: string; offer: ProgramOffer; reason: ChoiceReason
  advice?: { club: string; result: 'swayed' | 'agreed' | 'ignored' }
}): string {
  const last = args.name.split(' ').slice(1).join(' ') || args.name
  const slots = { name: args.name, last, club: args.offer.club, from: args.from, ice: iceWords(args.offer) }
  const main = renderStable((args.offer.stay ? STAYED : WENT)[args.reason], {}, `${args.key}#went`, slots)
  if (!args.advice) return main
  const pool = args.advice.result === 'swayed' ? SWAYED : args.advice.result === 'agreed' ? AGREED : IGNORED
  return `${main} ${renderStable(pool, {}, `${args.key}#advice`, { last, club: args.advice.club })}`
}

/** How he takes advice, for the panel. */
export function trustWords(trust: number): string {
  return trust >= 0.62 ? 'Listens to you' : trust >= 0.38 ? 'Will hear you out' : 'Makes up his own mind'
}

/** One option in a few words: the job, and what pulls him there. */
export function optionNote(o: ProgramOffer, reason: ChoiceReason): string {
  const pull: Record<ChoiceReason, string> = {
    level: o.stay ? 'best league he can get' : 'better hockey',
    ice: 'the ice time',
    school: 'the schooling',
    home: 'close to home',
    settled: 'knows the place',
  }
  const ice = iceWords(o)
  return `${ice.charAt(0).toUpperCase()}${ice.slice(1)}. Draw: ${pull[reason]}.`
}

/** Every template, for the tests. */
export function choicePools(): ContentVariant[] {
  return [...Object.values(WENT).flat(), ...Object.values(STAYED).flat(), ...SWAYED, ...AGREED, ...IGNORED]
}
