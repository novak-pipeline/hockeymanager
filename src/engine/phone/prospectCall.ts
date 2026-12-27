/**
 * You ring a drafted kid in the summer to make your case for where he plays next
 * (docs/PHONE.md, "You ring a prospect"). You may ask what he is weighing, you name a
 * place and one true reason for it, he answers, and a promise can tip it. He decides:
 * the host judges with the same scores the summer settles on. What was said lives in
 * `interaction.talk`, like every other call. Pure over the interaction plus a narrow host.
 */
import type { ContentUse } from '@engine/story/contentEngine'
import type { PlayerInteraction } from '@engine/league/interactions'
import type { CaseReason, WhyHis } from '@engine/world/prospectChoice'
import { line, mixed, put, talkOf } from './playerCall'
import { P_ASK, P_CLOSE, P_GIVE, P_GO, P_NO, P_SAY, P_TOLD, P_WANTS, P_WHY, P_WHYTHERE } from './prospectCallLines'
import type { PhoneFacts, PhoneOption } from './types'

export type ProspectWord = 'elc' | 'visit' | 'camp'
export interface ProspectPlace {
  id: string
  club: string
  league: string
  stay: boolean
  /** Where he would go today with nobody asking. */
  lean: boolean
  ice: string
  /** The reasons that are true of this place against the one he likes best. */
  why: CaseReason[]
}
export interface ProspectRead {
  /** `club` and `other` are the place he leans to and his next choice. */
  f: PhoneFacts & { manner: string }
  places: ProspectPlace[]
  /** What you may ask, with the state the answer is told in. */
  asks: Partial<Record<'weigh' | 'worry' | 'deal', Record<string, string>>>
  patience: number
  /** What you can put behind it today. */
  words: ProspectWord[]
}
export interface ProspectCallHost {
  today: string
  day: number
  ledger: ContentUse[]
  read: () => ProspectRead
  /** Would he go there on this case? `wants`: he would, for this. `because`: why he likes his own pick better. */
  judge: (place: string, why: CaseReason, word?: ProspectWord) => { yes: boolean; wants?: ProspectWord; because: WhyHis }
  /** The call is over: what it came to, in small print. */
  settle: (r: { place?: string; why?: CaseReason; yes: boolean; word?: ProspectWord }) => string
}

/** Reasons only he can put in your hand: they open when he tells you what worries him. */
const PERSONAL: ReadonlySet<CaseReason> = new Set<CaseReason>(['home', 'body'])

const slotsFor = (r: ProspectRead, x: ProspectPlace | undefined): PhoneFacts => {
  const lean = r.places.find((o) => o.lean)
  return { ...r.f, ...(x ? { club: x.club, league: x.league, ice: x.ice } : {}), ...(lean ? { lean: lean.club, leanIce: lean.ice } : {}) }
}

function first(i: PlayerInteraction, h: ProspectCallHost, r: ProspectRead): PhoneOption[] {
  const t = talkOf(i)
  const asks: PhoneOption[] = t.asked.length >= r.patience ? [] : (Object.keys(r.asks) as Array<keyof ProspectRead['asks']>).filter((k) => !t.asked.includes(k))
    .map((k) => ({ id: `ask:${k}`, text: line(i, h, P_ASK, { ask: k }, r.f, `ask|${k}`), tone: 'straight', ask: true }))
  const x = (o: ProspectPlace): PhoneOption => ({ id: `go:${o.id}`, text: line(i, h, P_GO, { stay: o.stay ? 'yes' : 'no' }, slotsFor(r, o), `go|${o.id}`), tone: 'straight' })
  // Four places at most fit a call; his own pick is always one of them.
  return [...asks, ...r.places.slice(0, 4).map(x), { id: 'say:leave', text: line(i, h, P_SAY, { say: 'leave' }, r.f, 'say|leave'), tone: 'straight' }]
}

export function takeProspectCall(i: PlayerInteraction, h: ProspectCallHost): void {
  const t = talkOf(i)
  if (i.status !== 'open' || t.live) return
  t.live = true
  put(i, h, '', '', { call: 'taken' })
  put(i, h, '', i.message)
  t.options = first(i, h, h.read())
}

export function answerProspectCall(i: PlayerInteraction, h: ProspectCallHost, optionId: string): boolean {
  const t = i.talk
  const shown = t?.options.find((o) => o.id === optionId)
  if (!t || !t.live || i.status !== 'open' || !shown) return false
  const r = h.read()
  const at = optionId.indexOf(':')
  const kind = optionId.slice(0, at), id = optionId.slice(at + 1)
  const place = r.places.find((x) => x.id === t.pick)
  const f = slotsFor(r, place)
  const end = (close: string, res: Parameters<ProspectCallHost['settle']>[0], ctx: Record<string, string> = {}): true => {
    const note = h.settle(res)
    put(i, h, '', line(i, h, P_CLOSE, { close, ...ctx }, f, 'close'))
    if (note) put(i, h, '', note, { note: true })
    t.step = 'over'
    t.options = []
    delete t.live
    return true
  }
  put(i, h, 'me', shown.text)

  if (kind === 'ask') {
    t.asked.push(id)
    put(i, h, '', line(i, h, P_TOLD, { ask: id, ...(r.asks[id as 'weigh'] ?? {}) }, slotsFor(r, undefined), `told|${id}`))
    t.options = first(i, h, r)
    return true
  }
  if (kind === 'say') return end('left', { yes: false })
  if (kind === 'go') {
    const x = r.places.find((o) => o.id === id)
    // A door that shut while you were talking.
    if (!x) { t.options = first(i, h, r); return true }
    t.pick = id
    if (x.lean) {
      const note = h.settle({ place: id, yes: true })
      put(i, h, '', line(i, h, P_CLOSE, { close: 'same' }, slotsFor(r, x), 'close'))
      if (note) put(i, h, '', note, { note: true })
      t.step = 'over'; t.options = []; delete t.live
      return true
    }
    t.step = 'why'
    const g = slotsFor(r, x)
    put(i, h, '', line(i, h, P_WHYTHERE, { step: 'why' }, g, 'why'))
    const open = x.why.filter((k) => !PERSONAL.has(k) || t.asked.includes('worry'))
    t.options = mixed(i, [...open.slice(0, 4), 'gut' as const].map((k) => ({ id: `why:${k}`, text: line(i, h, P_WHY, { why: k, same: g.ice === g.leanIce ? 'yes' : 'no' }, g, `why|${k}`), tone: 'straight' as const })))
    t.options.push({ id: 'end:yours', text: line(i, h, P_SAY, { say: 'yours' }, g, 'yours'), tone: 'straight' })
    return true
  }
  if (kind === 'end' && t.step === 'why') return end('yours', { yes: false })
  if (!place) return end('left', { yes: false })
  const give = (): PhoneOption[] => r.words.map((k) => ({ id: `give:${k}`, text: line(i, h, P_GIVE, { word: k }, f, `give|${k}`), tone: 'straight' as const }))
  if (kind === 'why') {
    const why = id as CaseReason
    t.why = why
    const v = h.judge(place.id, why)
    if (v.yes) return end('yes', { place: place.id, why, yes: true }, why === 'gut' ? { gut: 'yes' } : {})
    t.step = 'offer'
    if (v.wants) {
      put(i, h, '', line(i, h, P_WANTS, { word: v.wants }, f, 'wants'))
      t.options = [...mixed(i, give()).slice(0, 2), { id: 'end:cannot', text: line(i, h, P_SAY, { say: 'cannot' }, f, 'cannot'), tone: 'straight' }]
    } else {
      put(i, h, '', line(i, h, P_NO, { because: v.because }, f, 'no'))
      t.options = [...mixed(i, give()).slice(0, 2), { id: 'end:yours', text: line(i, h, P_SAY, { say: 'yours' }, f, 'yours'), tone: 'straight' }]
    }
    return true
  }
  const why = (t.why ?? 'gut') as CaseReason
  if (kind === 'give') {
    const word = id as ProspectWord
    const v = h.judge(place.id, why, word)
    return v.yes ? end('deal', { place: place.id, why, yes: true, word }, { word }) : end('still', { place: place.id, why, yes: false })
  }
  return end(id === 'cannot' ? 'cannot' : 'yours', { place: place.id, why, yes: false })
}
