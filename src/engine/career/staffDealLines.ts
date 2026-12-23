/**
 * What gets said about a staff deal (staffDeals.ts): the man across the table, the assistant GM's view of him, and the
 * two mails a summer. Facts come from the caller; every line follows the game-writing skill.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

/** He answers an offer. ctx.kind: signed | close | far | term | final. Slots: ask, years, offered. */
export const SD_ANSWER_POOL: ContentVariant[] = [
  { id: 'sd.a.s.1', conditions: { kind: 'signed' }, text: `Good. Send me the papers.` },
  { id: 'sd.a.s.2', conditions: { kind: 'signed' }, text: `That works for me. I'm in.` },
  { id: 'sd.a.s.3', conditions: { kind: 'signed' }, text: `Done. I wasn't looking to go anywhere.` },
  { id: 'sd.a.s.4', conditions: { kind: 'signed' }, text: `Fair enough. Where do I sign?` },
  { id: 'sd.a.s.5', conditions: { kind: 'signed' }, text: `I'll take that. Back to work, then.` },
  { id: 'sd.a.c.1', conditions: { kind: 'close' }, text: `You're not far off. Make it {ask} and we're done.` },
  { id: 'sd.a.c.2', conditions: { kind: 'close' }, text: `Come up a little. {ask} and I sign.` },
  { id: 'sd.a.c.3', conditions: { kind: 'close' }, text: `I can't take that one home. {ask} I can.` },
  { id: 'sd.a.c.4', conditions: { kind: 'close' }, text: `Close. I was hoping for {ask}.` },
  { id: 'sd.a.c.5', conditions: { kind: 'close' }, text: `A bit more and you've got me. Say {ask}.` },
  { id: 'sd.a.f.1', conditions: { kind: 'far' }, text: `I know what this job pays. It's still {ask}.` },
  { id: 'sd.a.f.2', conditions: { kind: 'far' }, text: `Come on. I said {ask}.` },
  { id: 'sd.a.f.3', conditions: { kind: 'far' }, text: `That's a long way under. I'm at {ask}.` },
  { id: 'sd.a.f.4', conditions: { kind: 'far' }, text: `I'll pretend I didn't hear that. {ask}.` },
  { id: 'sd.a.t.1', conditions: { kind: 'term' }, text: `The money's all right. I want {years}, not {offered}.` },
  { id: 'sd.a.t.2', conditions: { kind: 'term' }, text: `It's the term I don't like. {Years} and I sign.` },
  { id: 'sd.a.t.3', conditions: { kind: 'term' }, text: `Fine on the pay. Make it {years}.` },
  { id: 'sd.a.x.1', conditions: { kind: 'final' }, text: `{ask}, {years}. That's my last number.` },
  { id: 'sd.a.x.2', conditions: { kind: 'final' }, text: `We've been round this enough. {ask} for {years}, take it or leave it.` },
  { id: 'sd.a.x.3', conditions: { kind: 'final' }, text: `I'm not coming off {ask} for {years}. You know where I am.` },
  { id: 'sd.a.x.4', conditions: { kind: 'final' }, text: `{ask}, {years}. Yes or no, no hard feelings.` },
]

/** The assistant GM on a man. ctx.call: keep | look | either; ctx.why: finds | work. */
export const SD_AGM_POOL: ContentVariant[] = [
  { id: 'sd.g.kf.1', conditions: { call: 'keep', why: 'finds' }, text: `He finds players. Pay him before somebody else does.` },
  { id: 'sd.g.kf.2', conditions: { call: 'keep', why: 'finds' }, text: `Look at the names he brought in. I'd keep him.` },
  { id: 'sd.g.kf.3', conditions: { call: 'keep', why: 'finds' }, text: `Kids he liked are playing in this league. That's the job. Keep him.` },
  { id: 'sd.g.kf.4', conditions: { call: 'keep', why: 'finds' }, text: `I'd sign this one first. His names have held up.` },
  { id: 'sd.g.kw.1', conditions: { call: 'keep', why: 'work' }, text: `Good at the job. I'd keep him.` },
  { id: 'sd.g.kw.2', conditions: { call: 'keep', why: 'work' }, text: `We'd have a hard time finding a better one in June. Sign him.` },
  { id: 'sd.g.kw.3', conditions: { call: 'keep', why: 'work' }, text: `No complaints here. Get it done.` },
  { id: 'sd.g.kw.4', conditions: { call: 'keep', why: 'work' }, text: `He's good at this. Keep him.` },
  { id: 'sd.g.kw.5', conditions: { call: 'keep', why: 'work' }, text: `I'd have him signed this week.` },
  { id: 'sd.g.kw.6', conditions: { call: 'keep', why: 'work' }, text: `I'd pay him what he asks and move on to the next one.` },
  { id: 'sd.g.kw.7', conditions: { call: 'keep', why: 'work' }, text: `Good man, good work. Keep him.` },
  { id: 'sd.g.e.1', conditions: { call: 'either' }, text: `He's all right. If he gets greedy there are others.` },
  { id: 'sd.g.e.2', conditions: { call: 'either' }, text: `I could go either way. Depends on the price.` },
  { id: 'sd.g.e.3', conditions: { call: 'either' }, text: `Does his work, no more than that. I wouldn't overpay.` },
  { id: 'sd.g.e.4', conditions: { call: 'either' }, text: `Average for the job. A short deal, if you keep him.` },
  { id: 'sd.g.e.5', conditions: { call: 'either' }, text: `Look at the list before you answer him. Then decide.` },
  { id: 'sd.g.e.6', conditions: { call: 'either' }, text: `No strong feelings on this one. One year would do.` },
  { id: 'sd.g.e.7', conditions: { call: 'either' }, text: `He'd be fine for another year. So would two or three others.` },
  { id: 'sd.g.l.1', conditions: { call: 'look' }, text: `I'd see who else is out there.` },
  { id: 'sd.g.l.2', conditions: { call: 'look' }, text: `Shake his hand and move on. We can do better.` },
  { id: 'sd.g.l.3', conditions: { call: 'look' }, text: `If it were me, I'd have somebody new in that chair.` },
  { id: 'sd.g.l.4', conditions: { call: 'look' }, text: `I like him. I still wouldn't sign him again.` },
]

/** May: whose deals are up. The assistant GM writes. ctx.many. Slots: N, names, wanted, own. */
export const SD_OPEN_POOL: ContentVariant[] = [
  { id: 'sd.o.m.1', conditions: { many: true }, text: `{N} staff deals end June 30`, text2: `These are up: {names}.{own}{wanted} You can pay them, haggle or go and find somebody else. Tell me to do it and I will.` },
  { id: 'sd.o.m.2', conditions: { many: true }, text: `Staff: {n} men without a deal after June 30`, text2: `The list is {names}.{own}{wanted} Their numbers are in, and so is the list of men looking for work.` },
  { id: 'sd.o.m.3', conditions: { many: true }, text: `Who on the staff are we keeping?`, text2: `{N} deals run out on June 30: {names}.{own}{wanted} Their asks are on your desk, with what each of them has done here.` },
  { id: 'sd.o.o.1', conditions: { many: false }, text: `One staff deal ends June 30`, text2: `It's {names}.{own}{wanted} You can pay him, haggle or find somebody else. Tell me to do it and I will.` },
  { id: 'sd.o.o.2', conditions: { many: false }, text: `{names} is up on June 30`, text2: `He's the only man on the staff without a deal for next season.{own}{wanted} His number is on your desk.` },
]

/** What happens to the ones left alone. Always the last line of the May mail. */
export const SD_IF_LEFT = `Anyone you leave alone works next season on this year's pay, without a deal.`
export const SD_IF_LEFT_WANTED = `Anyone you leave alone works next season on this year's pay, without a deal. A man another club has called about goes there.`

/** July 1: what happened to the ones nobody settled. Slots: lines. */
export const SD_CLOSE_POOL: ContentVariant[] = [
  { id: 'sd.c.g.1', conditions: { gone: true }, text: `{left} signed elsewhere`, text2: `{lines}` },
  { id: 'sd.c.g.2', conditions: { gone: true }, text: `July 1: we lost {left}`, text2: `{lines}` },
  { id: 'sd.c.g.3', conditions: { gone: true }, text: `{left} won't be back`, text2: `{lines}` },
  { id: 'sd.c.s.1', conditions: { gone: false }, text: `Staff working without a deal`, text2: `{lines}` },
  { id: 'sd.c.s.2', conditions: { gone: false }, text: `July 1 came and went: the unsigned staff`, text2: `{lines}` },
  { id: 'sd.c.s.3', conditions: { gone: false }, text: `Where the staff stands on July 1`, text2: `{lines}` },
]

/** The assistant GM did the deals. Slots: lines. */
export const SD_AGM_DONE_POOL: ContentVariant[] = [
  { id: 'sd.d.1', text: `The staff deals are done`, text2: `You asked me to look after these.\n\n{lines}` },
  { id: 'sd.d.2', text: `Staff for next season: settled`, text2: `Here's what I did with the deals that were up.\n\n{lines}` },
  { id: 'sd.d.3', text: `Staff deals, all signed off`, text2: `Nothing for you to do here. For the record:\n\n{lines}` },
]

export const STAFF_DEAL_POOLS = { SD_ANSWER_POOL, SD_AGM_POOL, SD_OPEN_POOL, SD_CLOSE_POOL, SD_AGM_DONE_POOL }
