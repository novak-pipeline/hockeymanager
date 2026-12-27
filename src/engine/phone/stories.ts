/**
 * The talks on the phone (docs/PHONE.md): who opens, what you can say, what comes back
 * and what it changes. Data only; desk.ts runs them, scan.ts says when they happen,
 * the career applies the effects. Every choice moves a real value or opens a real act.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import * as L from './lines'
import type { PhoneEffect, PhoneFacts, PhoneLink, PhoneTone } from './types'

type Fx = (f: PhoneFacts) => PhoneEffect[]
export interface StoryOption {
  id: string
  tone: PhoneTone
  /** What you type. */
  say: ContentVariant[]
  reply: ContentVariant[] | ((f: PhoneFacts) => ContentVariant[])
  fx?: Fx
  /** Days before the answer comes (0 = the same evening). */
  wait?: number
  next?: string
  /** The words are worth quoting later (memory). */
  keep?: true
  link?: (f: PhoneFacts) => PhoneLink | undefined
  /** Small print under the reply: what was done. */
  note?: (f: PhoneFacts) => string | undefined
  when?: (f: PhoneFacts) => boolean
  /** In the group: who answers (a fact key holding the name). */
  by?: string
}
export interface StoryStep { say?: Array<{ by?: string; pool: ContentVariant[] | ((f: PhoneFacts) => ContentVariant[]) }>; options: StoryOption[] }
export interface Story {
  id: string
  medium: 'text' | 'call'
  /** answer: somebody needs a decision. work: worth reading. home: family and friends. */
  weight: 'answer' | 'work' | 'home'
  /** Days he waits for you. */
  lapse: number
  /** Days before this story may come from anybody again; from the same man again. */
  every: number
  everyMan: number
  /** `every` while something big is on (deadline week, July 1, a streak, the playoffs). */
  hotEvery?: number
  /** You open it: your first message, and how long the answer takes. */
  mine?: { label: string; say: ContentVariant[]; wait: number; fx?: Fx }
  /** A call you let ring out: what he texts, and what he writes when you never call back. */
  letGo?: { say: ContentVariant[]; gone: ContentVariant[]; fx?: Fx }
  steps: Record<string, StoryStep>
}

const id = (f: PhoneFacts): string => String(f.playerId ?? '')
const team = (f: PhoneFacts): string => String(f.teamId ?? '')
const agent = (f: PhoneFacts): string => String(f.agent ?? '')
const morale = (d: number): Fx => (f) => [{ k: 'morale', playerId: id(f), d }]

const HURT_OPTIONS: StoryOption[] = [
  { id: 'rest', tone: 'warm', say: L.HURT_ME_REST, reply: L.HURT_RE_REST, fx: morale(3) },
  // Trips and games only while there are any.
  // A driven man feeds on it; the other one hears that he is late.
  { id: 'need', tone: 'push', when: (f) => !!f.playing, say: L.HURT_ME_NEED, reply: L.HURT_RE_NEED, fx: (f) => (f.determined ? [{ k: 'form', playerId: id(f), d: 0.6 }] : [{ k: 'morale', playerId: id(f), d: -2 }]) },
  { id: 'road', tone: 'warm', when: (f) => !!f.playing, say: L.HURT_ME_ROAD, reply: L.HURT_RE_ROAD, fx: (f) => [{ k: 'morale', playerId: id(f), d: 2 }, { k: 'room', d: 1 }] },
]
const KID_OPTIONS: StoryOption[] = [
  { id: 'follow', tone: 'warm', say: L.KID_ME_FOLLOW, reply: (f) => (f.full ? L.KID_RE_FULL : L.KID_RE_FOLLOW), fx: (f) => [{ k: 'watch', playerId: id(f) }] },
  { id: 'why', tone: 'straight', say: L.KID_ME_WHY, reply: L.KID_RE_WHY, next: 'after', when: (f) => !!f.doubt },
  { id: 'pass', tone: 'cold', say: L.KID_ME_PASS, reply: L.KID_RE_PASS },
]

export const STORIES: Story[] = [
  /* ── your own men ── */
  { id: 'hurt', medium: 'text', weight: 'work', lapse: 8, every: 16, everyMan: 40, steps: { start: { say: [{ pool: L.HURT_OPEN }], options: HURT_OPTIONS } } },
  { id: 'askHurt', medium: 'text', weight: 'work', lapse: 8, every: 0, everyMan: 18, mine: { label: 'Ask how he is holding up', say: L.ASKHURT_ME, wait: 0, fx: morale(1) }, steps: { start: { say: [{ pool: L.ASKHURT_RE }], options: HURT_OPTIONS } } },
  // The first word lands; the fourth in a month is wallpaper.
  { id: 'praise', medium: 'text', weight: 'work', lapse: 3, every: 0, everyMan: 7, mine: { label: 'Tell him you liked his last game', say: L.PRAISE_ME, wait: 0, fx: (f) => (f.again ? [] : [{ k: 'morale', playerId: id(f), d: 2 }]) }, steps: { start: { say: [{ pool: (f) => (f.again ? L.PRAISE_RE_AGAIN : L.PRAISE_RE) }], options: [] } } },
  { id: 'slump', medium: 'text', weight: 'work', lapse: 3, every: 0, everyMan: 14, mine: { label: 'Tell him you are not worried', say: L.SLUMP_ME, wait: 0, fx: morale(2) }, steps: { start: { say: [{ pool: L.SLUMP_RE }], options: [] } } },
  { id: 'slumpPush', medium: 'text', weight: 'work', lapse: 3, every: 0, everyMan: 14, mine: { label: 'Tell him you need more', say: L.SLUMP_ME_PUSH, wait: 0, fx: (f) => (f.determined ? [{ k: 'form', playerId: id(f), d: 0.8 }] : [{ k: 'morale', playerId: id(f), d: -3 }]) }, steps: { start: { say: [{ pool: L.SLUMP_RE_PUSH }], options: [] } } },
  { id: 'kept', medium: 'text', weight: 'work', lapse: 8, every: 20, everyMan: 60, steps: { start: { say: [{ pool: L.KEPT_OPEN }], options: [
    { id: 'you', tone: 'warm', say: L.KEPT_ME_YOU, reply: L.KEPT_RE, fx: morale(2) },
    { id: 'more', tone: 'push', say: L.KEPT_ME_MORE, reply: L.KEPT_RE, fx: (f) => [{ k: 'form', playerId: id(f), d: 0.5 }] },
  ] } } },
  { id: 'bye', medium: 'text', weight: 'work', lapse: 10, every: 0, everyMan: 300, steps: { start: { say: [{ pool: (f) => (f.playing ? L.BYE_OPEN : L.BYE_SUMMER) }], options: [
    { id: 'thanks', tone: 'warm', say: L.BYE_ME_THANKS, reply: L.BYE_RE_THANKS, keep: true, fx: (f) => [{ k: 'friendsOf', playerId: id(f), d: 2 }] },
    { id: 'door', tone: 'warm', say: L.BYE_ME_DOOR, reply: L.BYE_RE_DOOR, keep: true, fx: (f) => [{ k: 'backed', playerId: id(f) }, { k: 'agent', name: agent(f), d: 2 }] },
    { id: 'cold', tone: 'cold', say: L.BYE_ME_COLD, reply: L.BYE_RE_COLD, keep: true, fx: (f) => [{ k: 'friendsOf', playerId: id(f), d: -2 }] },
  ] } } },
  { id: 'face', medium: 'text', weight: 'work', lapse: 2, every: 0, everyMan: 300, steps: { start: { say: [{ pool: L.FACE_OPEN }], options: [
    { id: 'fun', tone: 'joke', say: L.FACE_ME_FUN, reply: L.FACE_RE_FUN, fx: () => [{ k: 'room', d: 1 }] },
    { id: 'warm', tone: 'warm', say: L.FACE_ME_WARM, reply: L.FACE_RE_WARM, fx: (f) => [{ k: 'friendsOf', playerId: id(f), d: 1 }, { k: 'agent', name: agent(f), d: 1 }] },
  ] } } },
  { id: 'hi', medium: 'text', weight: 'work', lapse: 3, every: 0, everyMan: 45, mine: { label: 'Ask how he is doing over there', say: L.HI_ME, wait: 1, fx: (f) => [{ k: 'agent', name: agent(f), d: 1 }] }, steps: { start: { say: [{ pool: L.HI_RE }], options: [] } } },

  /* ── agents ── */
  { id: 'ask', medium: 'text', weight: 'work', lapse: 8, every: 0, everyMan: 21, mine: { label: 'Ask what it would take', say: L.ASK_ME, wait: 1 }, steps: { start: { say: [{ pool: L.ASK_RE }], options: [
    { id: 'fair', tone: 'warm', say: L.ASK_ME_FAIR, reply: L.ASK_RE_FAIR, fx: (f) => [{ k: 'agent', name: agent(f), d: 3 }, { k: 'morale', playerId: id(f), d: 2 }], link: (f) => ({ label: 'Open his profile', screen: 'player', playerId: id(f) }) },
    { id: 'high', tone: 'push', say: L.ASK_ME_HIGH, reply: L.ASK_RE_HIGH, fx: (f) => [{ k: 'agent', name: agent(f), d: f.combative ? -3 : -1 }, ...(f.leaker ? [{ k: 'press' as const, playerId: id(f), agent: agent(f) }] : [])] },
    { id: 'wait', tone: 'straight', say: L.ASK_ME_WAIT, reply: L.ASK_RE_WAIT },
  ] } } },
  { id: 'fa', medium: 'call', weight: 'answer', lapse: 3, every: 40, hotEvery: 4, everyMan: 60,
    letGo: { say: L.LETGO_AGENT, gone: L.GONE_AGENT, fx: (f) => [{ k: 'agent', name: agent(f), d: -2 }] },
    steps: {
      start: { say: [{ pool: L.FA_CALL }], options: [
        { id: 'number', tone: 'straight', say: L.FA_ME_NUMBER, reply: L.FA_RE_NUMBER, next: 'price' },
        { id: 'why', tone: 'push', say: L.FA_ME_WHY, reply: L.FA_RE_WHY, next: 'price' },
        { id: 'no', tone: 'cold', say: L.FA_ME_NO, reply: L.FA_RE_NO, fx: (f) => [{ k: 'agent', name: agent(f), d: 1 }] },
      ] },
      price: { options: [
        { id: 'yes', tone: 'warm', say: L.FA_ME_YES, reply: L.FA_RE_YES, fx: (f) => [{ k: 'agent', name: agent(f), d: 3 }], link: () => ({ label: 'Open the free agents', screen: 'faMarket' }) },
        { id: 'later', tone: 'cold', say: L.FA_ME_LATER, reply: L.FA_RE_LATER, fx: (f) => [{ k: 'agent', name: agent(f), d: -1 }] },
      ] },
    } },

  /* ── rival general managers ── */
  { id: 'feeler', medium: 'call', weight: 'answer', lapse: 3, every: 24, hotEvery: 4, everyMan: 50,
    letGo: { say: L.LETGO_GM, gone: L.GONE_GM, fx: (f) => [{ k: 'gm', teamId: team(f), d: -1 }] },
    steps: {
      start: { say: [{ pool: L.FEEL_CALL }], options: FEEL(true) },
      again: { options: FEEL(false) },
    } },
  { id: 'rib', medium: 'text', weight: 'work', lapse: 5, every: 30, everyMan: 120, steps: { start: { say: [{ pool: L.RIB_OPEN }], options: [
    { id: 'joke', tone: 'joke', say: L.RIB_ME_JOKE, reply: L.RIB_RE_JOKE, fx: (f) => [{ k: 'gm', teamId: team(f), d: 2 }] },
    { id: 'class', tone: 'warm', say: L.RIB_ME_CLASS, reply: L.RIB_RE_CLASS, fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }] },
    { id: 'cold', tone: 'cold', say: L.RIB_ME_COLD, reply: L.RIB_RE_COLD, fx: (f) => [{ k: 'gm', teamId: team(f), d: -2 }] },
  ] } } },
  { id: 'look', medium: 'text', weight: 'work', lapse: 8, every: 40, everyMan: 100, steps: { start: { say: [{ pool: L.LOOK_OPEN }], options: [
    { id: 'happy', tone: 'warm', say: L.LOOK_ME_HAPPY, reply: L.LOOK_RE_HAPPY, fx: (f) => [{ k: 'gm', teamId: team(f), d: 2 }] },
    { id: 'won', tone: 'joke', say: L.LOOK_ME_WON, reply: L.LOOK_RE_WON, fx: (f) => [{ k: 'gm', teamId: team(f), d: f.warm ? 1 : -2 }] },
    { id: 'miss', tone: 'straight', say: L.LOOK_ME_MISS, reply: L.LOOK_RE_MISS, fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }] },
  ] } } },
  { id: 'dlGm', medium: 'text', weight: 'work', lapse: 4, every: 3, everyMan: 200, steps: { start: { say: [{ pool: L.DLGM_OPEN }], options: [
    { id: 'buy', tone: 'straight', say: L.DLGM_ME_BUY, reply: (f) => (f.mover ? L.DLGM_RE_BUY : L.DLGM_RE_BUY_NONE), fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }], link: (f) => ({ label: 'Open the trade desk', screen: 'trades', teamId: team(f) }) },
    { id: 'listen', tone: 'warm', say: L.DLGM_ME_LISTEN, reply: L.DLGM_RE_LISTEN, fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }] },
    { id: 'quiet', tone: 'cold', say: L.DLGM_ME_QUIET, reply: L.DLGM_RE_QUIET },
  ] } } },
  { id: 'poGm', medium: 'text', weight: 'work', lapse: 5, every: 20, everyMan: 300, steps: { start: { say: [{ pool: L.POGM_OPEN }], options: [
    { id: 'thanks', tone: 'warm', say: L.POGM_ME_THANKS, reply: L.POGM_RE_THANKS, fx: (f) => [{ k: 'gm', teamId: team(f), d: 2 }] },
    { id: 'joke', tone: 'joke', say: L.POGM_ME_JOKE, reply: L.POGM_RE_JOKE, fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }] },
    { id: 'cold', tone: 'cold', say: L.POGM_ME_COLD, reply: L.POGM_RE_COLD, fx: (f) => [{ k: 'gm', teamId: team(f), d: -1 }] },
  ] } } },
  { id: 'sound', medium: 'text', weight: 'work', lapse: 8, every: 0, everyMan: 14, mine: { label: 'Sound him out', say: L.SOUND_ME, wait: 1, fx: (f) => [{ k: 'contact', teamId: team(f) }] }, steps: {
    start: { say: [{ pool: (f) => (f.cold || !f.need ? L.SOUND_RE_COLD : f.mover ? L.SOUND_RE_MOVE : L.SOUND_RE) }], options: [
      { id: 'thanks', tone: 'straight', say: L.SOUND_ME_THANKS, reply: L.SOUND_RE_THANKS, when: (f) => !f.cold && !!f.need, fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }] },
      { id: 'give', tone: 'warm', say: L.SOUND_ME_GIVE, reply: L.SOUND_RE_THANKS, when: (f) => !f.cold && !!f.need, fx: (f) => [{ k: 'gm', teamId: team(f), d: 1 }], link: (f) => ({ label: 'Open the trade desk', screen: 'trades', teamId: team(f) }) },
    ] },
  } },

  /* ── the coach, the scouts, the owner, the staff ── */
  { id: 'tired', medium: 'text', weight: 'answer', lapse: 2, every: 25, everyMan: 40, steps: { start: { say: [{ pool: L.TIRED_OPEN }], options: [
    { id: 'sit', tone: 'warm', say: L.TIRED_ME_SIT, reply: L.TIRED_RE_SIT, fx: (f) => [{ k: 'sit', playerId: id(f) }] },
    { id: 'play', tone: 'push', say: L.TIRED_ME_PLAY, reply: L.TIRED_RE_PLAY, fx: (f) => [{ k: 'morale', playerId: id(f), d: 1 }] },
    { id: 'yours', tone: 'straight', say: L.TIRED_ME_YOURS, reply: L.TIRED_RE_YOURS },
  ] } } },
  { id: 'dlCoach', medium: 'text', weight: 'work', lapse: 5, every: 60, everyMan: 60, steps: { start: { say: [{ pool: L.DLC_OPEN }], options: [
    { id: 'look', tone: 'warm', say: L.DLC_ME_LOOK, reply: L.DLC_RE_LOOK, link: () => ({ label: 'Open the trade desk', screen: 'trades' }) },
    { id: 'group', tone: 'straight', say: L.DLC_ME_GROUP, reply: L.DLC_RE_GROUP, fx: () => [{ k: 'room', d: 2 }] },
    { id: 'cost', tone: 'push', say: L.DLC_ME_COST, reply: L.DLC_RE_COST },
  ] } } },
  { id: 'capt', medium: 'text', weight: 'work', lapse: 4, every: 25, everyMan: 25, steps: { start: { say: [{ pool: L.CAPT_OPEN }], options: [
    { id: 'easy', tone: 'warm', say: L.CAPT_ME_EASY, reply: L.CAPT_RE_EASY, fx: () => [{ k: 'room', d: 2 }] },
    { id: 'push', tone: 'push', say: L.CAPT_ME_PUSH, reply: L.CAPT_RE_PUSH, fx: (f) => [{ k: 'form', playerId: id(f), d: 0.6 }, { k: 'room', d: -1 }] },
  ] } } },
  { id: 'poCapt', medium: 'text', weight: 'work', lapse: 3, every: 5, everyMan: 5, steps: { start: { say: [{ pool: L.POCAPT_OPEN }], options: [
    { id: 'calm', tone: 'warm', say: L.POCAPT_ME_CALM, reply: L.POCAPT_RE_CALM, fx: () => [{ k: 'room', d: 1 }] },
    { id: 'push', tone: 'push', say: L.POCAPT_ME_PUSH, reply: L.POCAPT_RE_PUSH, fx: (f) => [{ k: 'form', playerId: id(f), d: 0.5 }] },
  ] } } },
  { id: 'poOwn', medium: 'text', weight: 'work', lapse: 4, every: 5, everyMan: 5, steps: { start: { say: [{ pool: L.POOWN_OPEN }], options: [
    { id: 'room', tone: 'warm', say: L.POOWN_ME_ROOM, reply: L.POOWN_RE_ROOM, fx: () => [{ k: 'room', d: 2 }] },
    { id: 'calm', tone: 'straight', say: L.POOWN_ME_CALM, reply: L.POOWN_RE_CALM, fx: () => [{ k: 'board', patience: 2 }] },
    { id: 'big', tone: 'joke', say: L.POOWN_ME_BIG, reply: L.POOWN_RE_BIG, fx: () => [{ k: 'board', confidence: 2 }] },
  ] } } },
  { id: 'room', medium: 'text', weight: 'work', lapse: 5, every: 0, everyMan: 12, mine: { label: 'Ask how the room is', say: L.ROOM_ME, wait: 0 }, steps: { start: { say: [{ pool: L.ROOM_RE }], options: [
    { id: 'dinner', tone: 'warm', say: L.ROOM_ME_DINNER, reply: L.ROOM_RE_DINNER, when: (f) => !f.fed, fx: () => [{ k: 'room', d: 2 }], note: () => 'The team eats out on the club this week.', keep: true },
    { id: 'thanks', tone: 'straight', say: L.ROOM_ME_THANKS, reply: L.ROOM_RE_THANKS },
  ] } } },
  { id: 'kid', medium: 'text', weight: 'work', lapse: 8, every: 25, everyMan: 40, steps: { start: { say: [{ pool: L.KID_OPEN }], options: KID_OPTIONS }, after: { options: KID_OPTIONS.filter((o) => o.id !== 'why') } } },
  { id: 'kidAsk', medium: 'text', weight: 'work', lapse: 8, every: 0, everyMan: 21, mine: { label: 'Ask for a name', say: L.KID_ASK, wait: 1 }, steps: { start: { say: [{ pool: (f) => L.KID_OPEN.filter((x) => !/You want to hear/.test(x.text) && (!!f.playing || !/rink|tomorrow/.test(x.text))) }], options: KID_OPTIONS }, after: { options: KID_OPTIONS.filter((o) => o.id !== 'why') } } },
  { id: 'ownWin', medium: 'text', weight: 'work', lapse: 5, every: 45, everyMan: 45, steps: { start: { say: [{ pool: L.OWNWIN_OPEN }], options: [
    { id: 'share', tone: 'warm', say: L.OWNWIN_ME_SHARE, reply: L.OWNWIN_RE_SHARE, fx: () => [{ k: 'room', d: 2 }] },
    { id: 'calm', tone: 'straight', say: L.OWNWIN_ME_HUMBLE, reply: L.OWNWIN_RE_HUMBLE, fx: () => [{ k: 'board', patience: 1 }] },
    { id: 'big', tone: 'joke', say: L.OWNWIN_ME_BIG, reply: L.OWNWIN_RE_BIG, fx: () => [{ k: 'board', confidence: 2, patience: -1 }] },
  ] } } },
  { id: 'ownLoss', medium: 'text', weight: 'answer', lapse: 4, every: 45, everyMan: 45, steps: { start: { say: [{ pool: L.OWNLOSS_OPEN }], options: [
    { id: 'plan', tone: 'straight', say: L.OWNLOSS_ME_PLAN, reply: L.OWNLOSS_RE_PLAN, fx: () => [{ k: 'board', confidence: 1 }] },
    { id: 'own', tone: 'warm', say: L.OWNLOSS_ME_OWN, reply: L.OWNLOSS_RE_OWN, fx: () => [{ k: 'board', patience: 1 }, { k: 'room', d: 1 }] },
    { id: 'blame', tone: 'cold', say: L.OWNLOSS_ME_BLAME, reply: L.OWNLOSS_RE_BLAME, fx: () => [{ k: 'board', confidence: -1 }] },
  ] } } },
  { id: 'how', medium: 'text', weight: 'work', lapse: 3, every: 0, everyMan: 30, mine: { label: 'Ask about the state of the club', say: L.HOW_ME, wait: 1, fx: () => [{ k: 'board', patience: 1 }] }, steps: { start: { say: [{ pool: L.HOW_RE }], options: [] } } },
  { id: 'skid', medium: 'text', weight: 'answer', lapse: 4, every: 21, everyMan: 21, steps: { start: { say: [{ by: 'coach', pool: L.SKID_COACH }, { by: 'agm', pool: L.SKID_AGM }, { by: 'coach', pool: L.SKID_COACH2 }], options: [
    { id: 'rest', tone: 'warm', by: 'coach', say: L.SKID_ME_REST, reply: L.SKID_RE_REST, fx: () => [{ k: 'practice', focus: 'recovery' }, { k: 'room', d: 1 }] },
    { id: 'work', tone: 'push', by: 'coach', say: L.SKID_ME_WORK, reply: L.SKID_RE_WORK, fx: () => [{ k: 'practice', focus: 'defense' }, { k: 'room', d: -1 }] },
    { id: 'calm', tone: 'straight', by: 'coach', say: L.SKID_ME_CALM, reply: L.SKID_RE_CALM, fx: () => [{ k: 'room', d: 1 }] },
  ] } } },
  { id: 'down', medium: 'text', weight: 'work', lapse: 4, every: 12, everyMan: 12, steps: { start: { say: [{ by: 'agm', pool: L.DOWN_AGM }, { by: 'coach', pool: L.DOWN_COACH }], options: [
    { id: 'him', tone: 'warm', by: 'coach', say: L.DOWN_ME_HIM, reply: L.DOWN_RE_HIM, fx: morale(3) },
    { id: 'next', tone: 'push', by: 'coach', say: L.DOWN_ME_NEXT, reply: L.DOWN_RE_NEXT, fx: () => [{ k: 'room', d: 1 }] },
    { id: 'market', tone: 'straight', by: 'agm', say: L.DOWN_ME_MARKET, reply: L.DOWN_RE_MARKET, link: () => ({ label: 'Open the trade desk', screen: 'trades' }) },
  ] } } },

  /* ── home ── */
  { id: 'neph', medium: 'text', weight: 'home', lapse: 5, every: 45, everyMan: 45, steps: { start: { say: [{ pool: L.NEPH_OPEN }], options: [
    { id: 'sign', tone: 'warm', say: L.NEPH_ME_SIGN, reply: L.NEPH_RE_SIGN, fx: (f) => [{ k: 'family', d: 8 }, { k: 'morale', playerId: id(f), d: 1 }] },
    { id: 'school', tone: 'joke', say: L.NEPH_ME_SCHOOL, reply: L.NEPH_RE_SCHOOL, fx: () => [{ k: 'family', d: 3 }] },
    { id: 'busy', tone: 'cold', say: L.NEPH_ME_BUSY, reply: L.NEPH_RE_BUSY, fx: () => [{ k: 'family', d: -4 }] },
  ] } } },
  { id: 'favGone', medium: 'text', weight: 'home', lapse: 6, every: 0, everyMan: 0, steps: { start: { say: [{ pool: L.FAVGONE_OPEN }], options: [
    { id: 'true', tone: 'warm', say: L.FAVGONE_ME_TRUE, reply: L.FAVGONE_RE_TRUE, fx: () => [{ k: 'family', d: 6 }] },
    { id: 'new', tone: 'joke', say: L.FAVGONE_ME_NEW, reply: L.FAVGONE_RE_NEW, when: (f) => !!f.newFav, fx: () => [{ k: 'family', d: 4 }] },
    { id: 'biz', tone: 'cold', say: L.FAVGONE_ME_BIZ, reply: L.FAVGONE_RE_BIZ, fx: () => [{ k: 'family', d: -6 }] },
  ] } } },
  { id: 'mom', medium: 'text', weight: 'home', lapse: 6, every: 60, everyMan: 60, steps: { start: { say: [{ pool: L.MOM_OPEN }], options: [
    { id: 'call', tone: 'warm', say: L.MOM_ME_CALL, reply: L.MOM_RE_CALL, wait: 1, fx: () => [{ k: 'family', d: 6 }] },
    { id: 'come', tone: 'warm', say: L.MOM_ME_COME, reply: L.MOM_RE_COME, fx: () => [{ k: 'family', d: 9 }] },
    { id: 'work', tone: 'cold', say: L.MOM_ME_WORK, reply: L.MOM_RE_WORK, fx: () => [{ k: 'family', d: -5 }] },
  ] } } },
  { id: 'home', medium: 'text', weight: 'home', lapse: 3, every: 0, everyMan: 14, mine: { label: 'Text home', say: L.HOME_ME, wait: 0, fx: () => [{ k: 'family', d: 5 }] }, steps: { start: { say: [{ pool: L.HOME_RE }], options: [] } } },
  { id: 'old', medium: 'text', weight: 'home', lapse: 8, every: 60, everyMan: 120, steps: { start: { say: [{ pool: L.OLD_OPEN }], options: [
    { id: 'come', tone: 'warm', say: L.OLD_ME_COME, reply: L.OLD_RE_COME, fx: (f) => [{ k: 'room', d: 1 }, { k: 'friendsOf', playerId: id(f), d: 2 }] },
    { id: 'joke', tone: 'joke', say: L.OLD_ME_JOKE, reply: L.OLD_RE_JOKE, fx: (f) => [{ k: 'friendsOf', playerId: id(f), d: 1 }] },
    { id: 'short', tone: 'cold', say: L.OLD_ME_SHORT, reply: L.OLD_RE_SHORT },
  ] } } },
]

/** The feeler's answers. "Who else knows" only the first time round. */
function FEEL(first: boolean): StoryOption[] {
  const loose = (f: PhoneFacts): PhoneEffect[] => (f.tight || f.asked ? [] : [{ k: 'leak', playerId: id(f) }])
  return [
    { id: 'paper', tone: 'straight', say: L.FEEL_ME_PAPER, reply: (f) => (f.offered ? L.FEEL_RE_PAPER_YES : L.FEEL_RE_PAPER_NO),
      fx: (f) => [{ k: 'offer', playerId: id(f), teamId: team(f) }, ...loose(f)],
      link: (f) => (f.offered ? { label: 'Read the offer', screen: 'trades', teamId: team(f) } : undefined) },
    ...(first ? [{ id: 'who', tone: 'push' as const, say: L.FEEL_ME_WHO, reply: L.FEEL_RE_WHO, next: 'again' }] : []),
    // Word of a flat no gets back to the man.
    { id: 'no', tone: 'cold', say: L.FEEL_ME_NO, reply: L.FEEL_RE_NO, fx: (f) => [{ k: 'morale', playerId: id(f), d: 1 }, { k: 'gm', teamId: team(f), d: f.persona === 'straight' ? 1 : 0 }] },
  ]
}

const BY_ID = new Map(STORIES.map((s) => [s.id, s]))
export function storyOf(sid: string): Story | undefined { return BY_ID.get(sid) }
