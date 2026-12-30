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
  { id: 'sd.g.kw.2', conditions: { call: 'keep', why: 'work' }, text: `He knows what he's doing. Sign him.` },
  { id: 'sd.g.kw.3', conditions: { call: 'keep', why: 'work' }, text: `No complaints here. Get it done.` },
  { id: 'sd.g.kw.4', conditions: { call: 'keep', why: 'work' }, text: `He's good at this. Keep him.` },
  { id: 'sd.g.kw.5', conditions: { call: 'keep', why: 'work' }, text: `I'd have him signed this week.` },
  { id: 'sd.g.kw.6', conditions: { call: 'keep', why: 'work' }, text: `One of the good ones. Don't let this drag.` },
  { id: 'sd.g.kw.7', conditions: { call: 'keep', why: 'work' }, text: `Good man, good work. Keep him.` },
  { id: 'sd.g.e.1', conditions: { call: 'either' }, text: `He's all right. If he gets greedy, let him walk.` },
  { id: 'sd.g.e.2', conditions: { call: 'either' }, text: `I could go either way. Depends on the price.` },
  { id: 'sd.g.e.3', conditions: { call: 'either' }, text: `Does his work, no more than that. I wouldn't overpay.` },
  { id: 'sd.g.e.4', conditions: { call: 'either' }, text: `Average for the job. A short deal, if you keep him.` },
  { id: 'sd.g.e.5', conditions: { call: 'either' }, text: `Look at the list before you answer him. Then decide.` },
  { id: 'sd.g.e.6', conditions: { call: 'either' }, text: `No strong feelings on this one. One year would do.` },
  { id: 'sd.g.e.7', conditions: { call: 'either' }, text: `He'd be fine for another year. I wouldn't go longer.` },
  { id: 'sd.g.l.1', conditions: { call: 'look' }, text: `I'd see who else is out there.` },
  { id: 'sd.g.l.2', conditions: { call: 'look' }, text: `Shake his hand and move on.` },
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

/* The other clubs on the staff market (staffClubMarket.ts). text: the headline; text2: the line about this man. */

/** A man the GM is talking to has another offer. Slots: name, club, job, by, ask, years. */
export const SM_RIVAL_POOL: ContentVariant[] = [
  { id: 'sm.r.1', text: `{club} wants {name} too`, text2: `{club} has made {name} an offer. He'll wait for you until {by}. His number with us is still {ask} for {years}.` },
  { id: 'sm.r.2', text: `{name} has a second offer`, text2: `{name} rang. {club} wants him as {job}, and he owes them an answer. You have until {by}. He asks {ask} for {years}.` },
  { id: 'sm.r.3', text: `{name}: {club} has called`, text2: `We're not the only ones after {name}. {club} has a job for him. Sign him by {by} or he takes it. The ask is {ask} for {years}.` },
  { id: 'sm.r.4', text: `Other club in on {name}`, text2: `{club} offered {name} work as {job}. He told them he's talking to us and will decide on {by}. {ask} for {years} gets it done.` },
  { id: 'sm.r.5', text: `{name} needs an answer`, text2: `{name} would like to know where he stands. {club} wants him, and he has put them off until {by}. He's at {ask} for {years}.` },
]

/** The same thing from him, across the table. Slots: club, by. */
export const SM_RIVAL_LINE_POOL: ContentVariant[] = [
  { id: 'sm.l.1', text: `{club} has offered me a job. I told them they'd hear by {by}.` },
  { id: 'sm.l.2', text: `I've got {club} on the other line. I can hold them until {by}.` },
  { id: 'sm.l.3', text: `You should know {club} wants me. I'll wait for you until {by}.` },
  { id: 'sm.l.4', text: `{club} called. I have to tell them something by {by}.` },
  { id: 'sm.l.5', text: `There's an offer from {club}. It's good until {by}, and so am I.` },
]

/** He signed with another club. ctx.talked: the GM had made him an offer; otherwise he only had a star. Slots: name, club, job. */
export const SM_GONE_POOL: ContentVariant[] = [
  { id: 'sm.g.t.1', conditions: { talked: true }, text: `{name} signs with {club}`, text2: `{name} took the job with {club}. Our talks are over.` },
  { id: 'sm.g.t.2', conditions: { talked: true }, text: `We lost {name} to {club}`, text2: `{club} got {name} signed before we did.` },
  { id: 'sm.g.t.3', conditions: { talked: true }, text: `{name} is off the market`, text2: `{name} called to say thanks. He's going to {club}.` },
  { id: 'sm.g.t.4', conditions: { talked: true }, text: `{name} picks {club}`, text2: `{name} had our offer in his hand and signed with {club}.` },
  { id: 'sm.g.s.1', conditions: { talked: false }, text: `{name} signs with {club}`, text2: `{name} was on your short list. He starts with {club} as {job}.` },
  { id: 'sm.g.s.2', conditions: { talked: false }, text: `{name} is off the market`, text2: `You had a star next to {name}. {club} hired him as {job}.` },
  { id: 'sm.g.s.3', conditions: { talked: false }, text: `{club} hires {name}`, text2: `One less on your short list: {name} goes to {club} as {job}.` },
  { id: 'sm.g.s.4', conditions: { talked: false }, text: `Short list: {name} is gone`, text2: `{club} signed {name} as {job}. I took him off your list.` },
]

/** The assistant GM filled an empty chair. The lines say who. Slots: name. */
export const SM_FILLED_POOL: ContentVariant[] = [
  { id: 'sm.f.1', text: `I hired {name}` },
  { id: 'sm.f.2', text: `The empty chair is filled: {name}` },
  { id: 'sm.f.3', text: `{name} joins the staff` },
  { id: 'sm.f.4', text: `Staff: {name} starts with us` },
]

/** July: who went where, for the league digest. Slots: n, lines. */
export const SM_ROUND_UP_POOL: ContentVariant[] = [
  { id: 'sm.u.1', text: `Staff moves around the league`, text2: `{n} staff moves around the league since the middle of April. The big ones:\n\n{lines}` },
  { id: 'sm.u.2', text: `New faces behind the benches`, text2: `The clubs have made {n} staff moves since the middle of April. Among them:\n\n{lines}` },
  { id: 'sm.u.3', text: `Who hired whom this summer`, text2: `{n} staff moves since the middle of April. Some of them:\n\n{lines}` },
  { id: 'sm.u.4', text: `The staff market so far`, text2: `{n} moves since the middle of April. The names to know:\n\n{lines}` },
]

/** The same digest: men who are done. Slots: names. */
export const SM_RETIRED_POOL: ContentVariant[] = [
  { id: 'sm.rt.1', text: `Retired: {names}.` },
  { id: 'sm.rt.2', text: `Done with the job for good: {names}.` },
  { id: 'sm.rt.3', text: `Calling it a career: {names}.` },
  { id: 'sm.rt.4', text: `Hanging it up: {names}.` },
]

export const STAFF_DEAL_POOLS = {
  SD_ANSWER_POOL, SD_AGM_POOL, SD_OPEN_POOL, SD_CLOSE_POOL, SD_AGM_DONE_POOL, SM_RIVAL_POOL, SM_RIVAL_LINE_POOL, SM_GONE_POOL, SM_FILLED_POOL, SM_ROUND_UP_POOL, SM_RETIRED_POOL,
}
