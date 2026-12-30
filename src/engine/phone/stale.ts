/**
 * When a question dies (docs/PHONE.md): he plays again, he was traded, he signed, the
 * streak is over, the game is played. One rule per story, and every story has one: either
 * the reason can not go away, or this says when it did and what the man says last.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { closeTalk, type PhoneHost } from './desk'
import * as L from './lines'
import { COACH_STORY_IDS } from './coachCalls'
import { MAN_STORY_IDS } from './manCalls'
import { TIRED_AT, type PhoneMan, type PhoneWorld } from './scan'
import { dayGap, type PhoneFacts, type PhoneState } from './types'

/** Still a question; over without a word; or over, with one. */
type Verdict = 'open' | 'quiet' | { pool: ContentVariant[]; by?: string; f?: PhoneFacts }
type Rule = (f: PhoneFacts, w: PhoneWorld) => Verdict

const over = (gone: boolean): Verdict => (gone ? 'quiet' : 'open')
const man = (f: PhoneFacts, w: PhoneWorld): PhoneMan | undefined => w.men.find((m) => m.id === f.playerId)
const pid = (f: PhoneFacts): string => String(f.playerId ?? '')
/** The run it was about is still going. `won`: a win ended it. */
const run = (f: PhoneFacts, w: PhoneWorld): 'on' | 'over' | 'none' => (!w.run || f.from === undefined ? 'none' : w.run.from === f.from ? 'on' : 'over')

/** About a man of ours who is hurt: he left, or he is fit again and says so. */
const hurt: Rule = (f, w) => { const m = man(f, w); return !m ? 'quiet' : m.hurt ? 'open' : { pool: L.OVER_HURT } }
const kid: Rule = (f, w) => { const k = w.kidIs(pid(f)); return k === 'gone' ? { pool: L.OVER_KID } : over(k === 'watched') }
const mine: Rule = (f, w) => over(!man(f, w))
const never: Rule = () => 'open'

export const STALE: Record<string, Rule> = {
  hurt, askHurt: hurt,
  praise: mine, slump: mine, slumpPush: mine, kept: mine,
  near: (f, w) => over(!w.near.some((n) => n.id === f.ref)),
  bye: (f, w) => over(w.own(pid(f)) || !!w.whereIs(pid(f))?.retired),
  face: (f, w) => over(dayGap(String(f.gameOn ?? w.today), w.today) > 0),
  hi: (f, w) => over(w.own(pid(f)) || w.whereIs(pid(f))?.club !== f.club),
  ask: (f, w) => { const m = man(f, w); return !m ? 'quiet' : m.signed ? { pool: L.OVER_ASK } : over(!m.ask?.()) },
  fa: (f, w) => {
    if (w.own(pid(f))) return 'quiet'
    const at = w.whereIs(pid(f))
    return at?.club ? { pool: L.OVER_FA, f: { newClub: at.club } } : over(!!at?.retired)
  },
  feeler: (f, w) => { const m = man(f, w); return !m ? 'quiet' : !w.trading ? { pool: L.OVER_SHUT } : m.hurt ? { pool: L.OVER_FEELHURT } : 'open' },
  // They have met again since: the old score is old.
  rib: (f, w) => over(!w.playing || (w.lastGame?.teamId === f.teamId && w.lastGame?.date !== f.gameOn)),
  look: (f, w) => over((!!f.oursId && !w.own(String(f.oursId))) || (!!f.theirsId && w.whereIs(String(f.theirsId))?.teamId !== f.teamId)),
  sound: (_f, w) => (w.trading ? 'open' : { pool: L.OVER_SHUT }),
  dlGm: (_f, w) => (w.trading ? 'open' : { pool: L.OVER_SHUT }),
  dlCoach: (_f, w) => (w.trading ? 'open' : { pool: L.OVER_DLC }),
  poGm: (f, w) => over(w.series?.state !== 'live' || w.series.id !== f.series),
  tired: (f, w) => { const m = man(f, w); return !m || m.hurt || !w.playing ? 'quiet' : m.fatigue < TIRED_AT / 2 ? { pool: L.OVER_TIRED } : 'open' },
  room: (_f, w) => over(!w.playing),
  kid, kidAsk: kid,
  ownWin: (f, w) => { const r = run(f, w); return r === 'over' ? { pool: L.OVER_OWNWIN } : over(r === 'none') },
  ownLoss: (f, w) => { const r = run(f, w); return r === 'over' ? { pool: L.OVER_OWNLOSS } : over(r === 'none') },
  skid: (f, w) => { const r = run(f, w); return r === 'over' ? { pool: L.OVER_SKID, by: 'coach' } : over(r === 'none') },
  capt: (f, w) => over(!man(f, w) || run(f, w) !== 'on'),
  // The next game has been played, or the series is over: the score in his text is old.
  poCapt: (f, w) => over(!man(f, w) || w.series?.state !== 'live' || w.series.us !== f.us || w.series.them !== f.them),
  poOwn: (f, w) => over(!!w.series && w.series.opp !== f.opp && w.series.us + w.series.them > 0),
  how: never,
  down: (f, w) => { const m = man(f, w); return over(!m || !m.hurt) },
  // Calls you make: over when he is no longer yours.
  ...Object.fromEntries([...MAN_STORY_IDS].map((s): [string, Rule] => [s, (f, w) => over(!w.own(pid(f)))])),
  // A reminder is only a reminder: it lapses by itself.
  remind: () => over(false),
  // What he told you about a man who has left since is over; the rest stands until it lapses.
  ...Object.fromEntries([...COACH_STORY_IDS].map((s): [string, Rule] => [s, (f, w) => over(f.manId !== undefined && !w.own(String(f.manId)))])),
  old: (f, w) => over(!w.whereIs(pid(f))?.retired),
}

/** Every open talk whose reason is gone ends now. An answer you already gave still gets its reply. */
export function closeStale(st: PhoneState, host: PhoneHost, w: PhoneWorld): boolean {
  let any = false
  for (const t of st.talks) {
    if (t.state === 'done' || (t.state === 'theirs' && t.pending?.option !== '@start')) continue
    const v = STALE[t.story]?.(t.f, w) ?? 'open'
    if (v === 'open') continue
    closeTalk(st, host, t, v === 'quiet' ? undefined : v)
    any = true
  }
  return any
}
