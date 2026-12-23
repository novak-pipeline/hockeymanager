/**
 * How a man takes what the GM did to the people and the job around him.
 *
 * moraleMemory.ts keeps the dated entry; this module decides who reacts, how
 * hard (his personality and his circumstances), what he says when he comes to
 * talk about it, and what the GM can answer. Causes are always an explicit act
 * of the GM: a trade, a letter, a coaching change, his own line board, a word
 * to the press. The coach's lineup calls and the other clubs' business write
 * nothing, so a GM who lets his staff run the room is never charged for it.
 *
 * Pure and deterministic. career/moodDesk.ts holds the timing.
 */
import type { MoraleMemoryKind, Player } from '@domain'
import type { ContentVariant } from '@engine/story/contentEngine'
import type { InteractionKind, InteractionOption } from './interactions'
import type { CoachSystemId } from './coachProfile'

/* ───────────────────────── who he is ───────────────────────── */

/** How he brings it to you: a short fuse, a pro who books a time, or neither. */
export type Manner = 'hot' | 'pro' | 'plain'

export function mannerOf(p: Player): Manner {
  if (p.personality.temperament <= 7) return 'hot'
  if (p.personality.professionalism >= 14) return 'pro'
  return 'plain'
}

/** Some men knock on the door. Others keep it to themselves and it shows. */
export function speaksUp(p: Player): boolean {
  return p.personality.temperament <= 7 || p.personality.professionalism >= 14 || p.personality.ambition >= 11
}

/** A blow from upstairs costs these men a little form as well as mood. */
export function losesFocus(p: Player): boolean {
  return p.personality.temperament <= 6 || p.personality.professionalism <= 5
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
/** 1 at an ordinary 10.5, ± `per` for each point of the trait away from it. */
const lean = (trait: number, per: number): number => 1 + (trait - 10.5) * per

/* ───────────────────────── how hard ───────────────────────── */

/** Losing a friend: the closer they were and the more loyal he is, the harder.
 *  A friend who had asked out is a different thing: he got what he wanted. */
export function friendLeftScale(p: Player, strength: number, friendWantedOut: boolean): number {
  const bond = clamp(strength / 55, 0.5, 1.4)
  const pro = p.personality.professionalism >= 15 ? 0.8 : 1
  return clamp(bond * lean(p.personality.loyalty, 0.05) * pro * (friendWantedOut ? 0.35 : 1), 0.2, 1.8)
}

/** The C went to another man. Only someone with a claim to it minds. */
export function passedOverScale(p: Player): number {
  return clamp(lean(p.personality.ambition, 0.06) * (p.personality.professionalism >= 15 ? 0.7 : 1), 0.4, 1.6)
}

/** Sent down a line by the GM. Ambition stings; a cold spell makes it easier to
 *  accept, more so for a professional. */
export function movedDownScale(p: Player): number {
  const cold = p.form <= -2 ? (p.personality.professionalism >= 12 ? 0.4 : 0.7) : 1
  return clamp(lean(p.personality.ambition, 0.05) * cold, 0.3, 1.6)
}

/** A settled line broken up. Nobody mourns a line that had gone cold. */
export function splitScale(p: Player, mate: Player): number {
  const going = p.form + mate.form
  if (going <= -3) return 0
  return clamp(lean(p.personality.loyalty, 0.03) * (going >= 3 ? 1.3 : 1), 0.5, 1.6)
}

/** His name in trade talk. A man who asked out has no complaint. */
export function outInMediaScale(p: Player, wantsOut: boolean): number {
  if (wantsOut) return 0
  return clamp(lean(p.personality.loyalty, 0.05) * (p.personality.professionalism >= 14 ? 0.75 : 1), 0.4, 1.6)
}

/** A win or a loss: the driven take both harder, the calm take both easier. */
export function resultScale(p: Player): number {
  const { ambition, determination, temperament } = p.personality
  return clamp(1 + (ambition + determination - 20) * 0.02 + (10 - temperament) * 0.02, 0.7, 1.35)
}

/* ───────────────────────── coach systems, in words ───────────────────────── */

export const SYSTEM_PHRASE: Record<CoachSystemId, string> = {
  aggressiveForecheck: 'a hard forecheck',
  speedTransition: 'a speed game',
  cyclePossession: 'a heavy cycle game',
  lowEventTrap: 'a trap',
  defensiveShell: 'a tight defensive game',
  runAndGun: 'run-and-gun hockey',
  structuredTwoWay: 'a structured two-way game',
}

/* ───────────────────────── what he says ───────────────────────── */

/** The reactions a man will come and talk to you about by himself. */
export type TalkCause =
  | 'friendTraded' | 'passedOver' | 'letterTaken' | 'coachGone'
  | 'movedDown' | 'splitLine' | 'outInMedia' | 'calledOut'

export const TALK_CAUSES: readonly TalkCause[] = [
  'friendTraded', 'passedOver', 'letterTaken', 'coachGone', 'movedDown', 'splitLine', 'outInMedia', 'calledOut',
]

export function isTalkCause(k: MoraleMemoryKind): k is TalkCause {
  return (TALK_CAUSES as readonly string[]).includes(k)
}

/**
 * First person, to the GM's face. Conditions: cause × manner, so every man has
 * the same number of lines open to him. Slots: {friend} {captain} {letter}
 * {coach} {line} {mate} {date}.
 */
export const MOOD_TALK_POOL: ContentVariant[] = [
  /* friendTraded */
  { id: 'mt.ft.h1', conditions: { cause: 'friendTraded', manner: 'hot' }, text: `You moved {friend}. He's one of my best friends and I heard it with everybody else. You could have given me five minutes.` },
  { id: 'mt.ft.h2', conditions: { cause: 'friendTraded', manner: 'hot' }, text: `{friend}'s stall is empty and I'm supposed to go out there and play like nothing happened? Explain it to me.` },
  { id: 'mt.ft.h3', conditions: { cause: 'friendTraded', manner: 'hot' }, text: `I'm angry about {friend}. I'd rather say it in here than in front of the guys. Why him?` },
  { id: 'mt.ft.p1', conditions: { cause: 'friendTraded', manner: 'pro' }, text: `I know how this business works. {friend} was a good friend to me here, though, and I'd like to hear your thinking.` },
  { id: 'mt.ft.p2', conditions: { cause: 'friendTraded', manner: 'pro' }, text: `I'll do my job, that won't change. I just didn't want to sit on it. Losing {friend} hurt, and I'm not the only one asking what comes next.` },
  { id: 'mt.ft.p3', conditions: { cause: 'friendTraded', manner: 'pro' }, text: `Can I ask you about {friend}? Off the record. I want to understand where the club is going without him.` },
  { id: 'mt.ft.n1', conditions: { cause: 'friendTraded', manner: 'plain' }, text: `{friend} was the guy I talked to in there. It's been strange since {date}. Am I next?` },
  { id: 'mt.ft.n2', conditions: { cause: 'friendTraded', manner: 'plain' }, text: `I called {friend} last night. He's fine. I'm not sure I am. What was the reason?` },
  { id: 'mt.ft.n3', conditions: { cause: 'friendTraded', manner: 'plain' }, text: `I get that players move. {friend} was a tough one for me. I wanted you to know that.` },
  /* passedOver */
  { id: 'mt.po.h1', conditions: { cause: 'passedOver', manner: 'hot' }, text: `I thought the C was mine. You gave it to {captain} and nobody said a word to me first. That's what I'm mad about.` },
  { id: 'mt.po.h2', conditions: { cause: 'passedOver', manner: 'hot' }, text: `So it's {captain}. Fine. Tell me what he does in that room that I don't.` },
  { id: 'mt.po.h3', conditions: { cause: 'passedOver', manner: 'hot' }, text: `I found out about {captain} at the same time as the equipment guys. I expected better than that.` },
  { id: 'mt.po.p1', conditions: { cause: 'passedOver', manner: 'pro' }, text: `{captain} will be good at it and he'll have me behind him. I did think it might be me, and I'd like to know how close it was.` },
  { id: 'mt.po.p2', conditions: { cause: 'passedOver', manner: 'pro' }, text: `I wanted the C. I won't pretend I didn't. If there's something you need to see from me, I'd rather hear it now.` },
  { id: 'mt.po.p3', conditions: { cause: 'passedOver', manner: 'pro' }, text: `I've told {captain} he has my support. I'm telling you I was disappointed. Both are true.` },
  { id: 'mt.po.n1', conditions: { cause: 'passedOver', manner: 'plain' }, text: `I'll be honest, I thought I'd get the letter. What made you go with {captain}?` },
  { id: 'mt.po.n2', conditions: { cause: 'passedOver', manner: 'plain' }, text: `People at home keep asking me why {captain} got it and I didn't. I don't have an answer for them. Do you?` },
  { id: 'mt.po.n3', conditions: { cause: 'passedOver', manner: 'plain' }, text: `I've been trying to act like one of the leaders in there. Did I read that wrong?` },
  /* letterTaken */
  { id: 'mt.lt.h1', conditions: { cause: 'letterTaken', manner: 'hot' }, text: `You took the {letter} off me. Do you know what that looks like in a room full of hockey players?` },
  { id: 'mt.lt.h2', conditions: { cause: 'letterTaken', manner: 'hot' }, text: `I came in and the sweater had no {letter} on it. What did I do?` },
  { id: 'mt.lt.h3', conditions: { cause: 'letterTaken', manner: 'hot' }, text: `Say it to me straight. You don't think I can lead this team. That's what taking the {letter} says.` },
  { id: 'mt.lt.p1', conditions: { cause: 'letterTaken', manner: 'pro' }, text: `It's your call who wears a letter. I'd like to know why the {letter} came off mine, so I can answer the guys who ask.` },
  { id: 'mt.lt.p2', conditions: { cause: 'letterTaken', manner: 'pro' }, text: `I'll go about it the same way without the {letter}. It stung, though. I won't lie to you about that.` },
  { id: 'mt.lt.p3', conditions: { cause: 'letterTaken', manner: 'pro' }, text: `I took the {letter} seriously. If I fell short somewhere, tell me where.` },
  { id: 'mt.lt.n1', conditions: { cause: 'letterTaken', manner: 'plain' }, text: `I was proud of that {letter}. I'd like to know why it's gone.` },
  { id: 'mt.lt.n2', conditions: { cause: 'letterTaken', manner: 'plain' }, text: `Guys keep looking at the front of my sweater. Can we talk about the {letter}?` },
  { id: 'mt.lt.n3', conditions: { cause: 'letterTaken', manner: 'plain' }, text: `Is this about how I'm playing or about how I am in the room? Because you took the {letter} and left me guessing.` },
  /* coachGone */
  { id: 'mt.cg.h1', conditions: { cause: 'coachGone', manner: 'hot' }, text: `{coach} trusted me when it mattered. You fired him and now I start from zero with somebody new. I don't like it.` },
  { id: 'mt.cg.h2', conditions: { cause: 'coachGone', manner: 'hot' }, text: `{coach} didn't miss the net. We did. He's the one who's out of a job.` },
  { id: 'mt.cg.h3', conditions: { cause: 'coachGone', manner: 'hot' }, text: `I'd have gone through a wall for {coach}. So yeah, I'm upset about it.` },
  { id: 'mt.cg.p1', conditions: { cause: 'coachGone', manner: 'pro' }, text: `I owe {coach} a lot. He put me out there in the big minutes. I'd like to know what you want from me under the next guy.` },
  { id: 'mt.cg.p2', conditions: { cause: 'coachGone', manner: 'pro' }, text: `Letting {coach} go is your decision and I respect it. I feel some of it is on us, and I wanted to say so.` },
  { id: 'mt.cg.p3', conditions: { cause: 'coachGone', manner: 'pro' }, text: `I called {coach} to thank him. Now I'm asking you what changes for me.` },
  { id: 'mt.cg.n1', conditions: { cause: 'coachGone', manner: 'plain' }, text: `I knew where I stood with {coach}. Now I don't. Can you help me with that?` },
  { id: 'mt.cg.n2', conditions: { cause: 'coachGone', manner: 'plain' }, text: `{coach} gave me my minutes. I'm worried about what happens to them now.` },
  { id: 'mt.cg.n3', conditions: { cause: 'coachGone', manner: 'plain' }, text: `It's been quiet in there since {coach} went. I liked playing for him. I wanted you to know.` },
  /* movedDown */
  { id: 'mt.md.h1', conditions: { cause: 'movedDown', manner: 'hot' }, text: `The {line}? I'm better than that and you know it. What am I doing down there?` },
  { id: 'mt.md.h2', conditions: { cause: 'movedDown', manner: 'hot' }, text: `I looked at the board and I was on the {line}. Nobody talked to me. That's not right.` },
  { id: 'mt.md.h3', conditions: { cause: 'movedDown', manner: 'hot' }, text: `You want me on the {line}, tell me to my face why. I'll take it better than reading it off a whiteboard.` },
  { id: 'mt.md.h4', conditions: { cause: 'movedDown', manner: 'hot' }, text: `I don't sulk and I don't sandbag. I'm still telling you the {line} is wrong for me.` },
  { id: 'mt.md.h5', conditions: { cause: 'movedDown', manner: 'hot' }, text: `Every shift I sit there on the {line} I'm thinking about how I got there. So tell me how I got there.` },
  { id: 'mt.md.p1', conditions: { cause: 'movedDown', manner: 'pro' }, text: `I'll play the {line} if that's what you need. I'd like to know what gets me back up.` },
  { id: 'mt.md.p2', conditions: { cause: 'movedDown', manner: 'pro' }, text: `No drama from me about the {line}. I do think I can give you more than that, and I wanted you to hear it from me.` },
  { id: 'mt.md.p3', conditions: { cause: 'movedDown', manner: 'pro' }, text: `Is the {line} a message, or are you trying something? Either is fine. I'd just like to know which.` },
  { id: 'mt.md.p4', conditions: { cause: 'movedDown', manner: 'pro' }, text: `The {line} has a job and I'll do it. I'd like a couple of things to work on, so it's not a permanent address.` },
  { id: 'mt.md.p5', conditions: { cause: 'movedDown', manner: 'pro' }, text: `I went over my shifts before I came up here. I can see some of it. Is it the same thing you're seeing, on the {line}?` },
  { id: 'mt.md.n1', conditions: { cause: 'movedDown', manner: 'plain' }, text: `I've been on the {line} since {date}. Did I do something?` },
  { id: 'mt.md.n2', conditions: { cause: 'movedDown', manner: 'plain' }, text: `I don't love it on the {line}. I feel like I'm watching the game go by. What do I need to do?` },
  { id: 'mt.md.n3', conditions: { cause: 'movedDown', manner: 'plain' }, text: `I thought I was playing all right, and then I'm on the {line}. Can you walk me through it?` },
  { id: 'mt.md.n4', conditions: { cause: 'movedDown', manner: 'plain' }, text: `I know somebody has to play on the {line}. I didn't think it would be me. I want more than that.` },
  { id: 'mt.md.n5', conditions: { cause: 'movedDown', manner: 'plain' }, text: `Is the {line} where you see me now? If it is, I'd like to know. If it isn't, when do I get another look?` },
  /* splitLine */
  { id: 'mt.sl.h1', conditions: { cause: 'splitLine', manner: 'hot' }, text: `Me and {mate} had something going and you broke it up. Why?` },
  { id: 'mt.sl.h2', conditions: { cause: 'splitLine', manner: 'hot' }, text: `I know where {mate} is without looking. You don't get that back in a week with somebody else. Put us together again.` },
  { id: 'mt.sl.h3', conditions: { cause: 'splitLine', manner: 'hot' }, text: `Whose idea was it to split me and {mate}? Because it's a bad one.` },
  { id: 'mt.sl.p1', conditions: { cause: 'splitLine', manner: 'pro' }, text: `I can play with anybody. {mate} and I read each other well, though, and I'd ask you to keep it in mind.` },
  { id: 'mt.sl.p2', conditions: { cause: 'splitLine', manner: 'pro' }, text: `I understand spreading it around. I also think {mate} and I are worth more to you together.` },
  { id: 'mt.sl.p3', conditions: { cause: 'splitLine', manner: 'pro' }, text: `If you're splitting me and {mate} for a reason, tell me what you want to see from the new look and I'll work on it.` },
  { id: 'mt.sl.n1', conditions: { cause: 'splitLine', manner: 'plain' }, text: `I miss playing with {mate}. Is that for good?` },
  { id: 'mt.sl.n2', conditions: { cause: 'splitLine', manner: 'plain' }, text: `It took me and {mate} a while to get it right. I'm back to guessing out there.` },
  { id: 'mt.sl.n3', conditions: { cause: 'splitLine', manner: 'plain' }, text: `{mate} asked me what I thought about us being split up. I said I'd ask you.` },
  /* outInMedia */
  { id: 'mt.om.h1', conditions: { cause: 'outInMedia', manner: 'hot' }, text: `My phone blew up. Apparently you're trading me. You want to tell me about it or should I keep reading?` },
  { id: 'mt.om.h2', conditions: { cause: 'outInMedia', manner: 'hot' }, text: `If you don't want me here, say it in this room. Don't let me find out from a reporter.` },
  { id: 'mt.om.h3', conditions: { cause: 'outInMedia', manner: 'hot' }, text: `I had to walk past six cameras this morning with my own name in the headline. You did that.` },
  { id: 'mt.om.p1', conditions: { cause: 'outInMedia', manner: 'pro' }, text: `I've seen the reports. I'm not going to comment on them out there. I'd like to know in here whether they're true.` },
  { id: 'mt.om.p2', conditions: { cause: 'outInMedia', manner: 'pro' }, text: `Teams talk. I know my name can come up. I'd have liked a call before it was public.` },
  { id: 'mt.om.p3', conditions: { cause: 'outInMedia', manner: 'pro' }, text: `I have a lease and a life here. If you're moving me, a straight answer would help me plan.` },
  { id: 'mt.om.n1', conditions: { cause: 'outInMedia', manner: 'plain' }, text: `So, am I getting traded? I've had that question from everybody I know since {date}.` },
  { id: 'mt.om.n2', conditions: { cause: 'outInMedia', manner: 'plain' }, text: `I read I'm on the block. I like it here. I'd like to stay. That's all I came to say.` },
  { id: 'mt.om.n3', conditions: { cause: 'outInMedia', manner: 'plain' }, text: `It's hard to think about hockey with my name out there. Can you tell me what's going on?` },
  /* calledOut */
  { id: 'mt.co.h1', conditions: { cause: 'calledOut', manner: 'hot' }, text: `They asked you about me and you ducked it. I saw the clip. So did everybody in the room.` },
  { id: 'mt.co.h2', conditions: { cause: 'calledOut', manner: 'hot' }, text: `You've got a problem with me, you bring it to me. You don't give it to the cameras.` },
  { id: 'mt.co.h3', conditions: { cause: 'calledOut', manner: 'hot' }, text: `One sentence. That's all you had to say for me, and you wouldn't.` },
  { id: 'mt.co.p1', conditions: { cause: 'calledOut', manner: 'pro' }, text: `I watched your scrum. If you have doubts about me, I'd like to hear them from you first.` },
  { id: 'mt.co.p2', conditions: { cause: 'calledOut', manner: 'pro' }, text: `I'm not asking you to lie to reporters. I am asking where I stand after what you said on {date}.` },
  { id: 'mt.co.p3', conditions: { cause: 'calledOut', manner: 'pro' }, text: `I've had to answer for what you said about me on {date}. I'll handle it. I'd like it not to happen twice.` },
  { id: 'mt.co.n1', conditions: { cause: 'calledOut', manner: 'plain' }, text: `I heard what you said about me. Or what you didn't say. Is there a problem?` },
  { id: 'mt.co.n2', conditions: { cause: 'calledOut', manner: 'plain' }, text: `The guys are telling me not to read into it. I'm reading into it. What did you mean on {date}?` },
  { id: 'mt.co.n3', conditions: { cause: 'calledOut', manner: 'plain' }, text: `I figured you'd stick up for me out there. You didn't, and I've been thinking about it.` },
]

/**
 * When YOU ask HIM in (the Dynamics screen's "Have a word"). The causes above
 * reuse their own lines; these are the rest of what a man can be carrying.
 */
export const WORD_POOL: ContentVariant[] = [
  { id: 'mw.sc.1', conditions: { cause: 'scratched' }, text: `Thanks for asking. I'm a hockey player and you sat me out. What do you want me to say?` },
  { id: 'mw.sc.2', conditions: { cause: 'scratched' }, text: `I want to play. That's the whole thing. Tell me what gets me back in.` },
  { id: 'mw.sc.3', conditions: { cause: 'scratched' }, text: `I've done the bag skates and the extra work. I just want to know I'm in the lineup.` },
  { id: 'mw.bu.1', conditions: { cause: 'buried' }, text: `I'm not getting enough ice to find out if I'm any good right now. That's how it feels.` },
  { id: 'mw.bu.2', conditions: { cause: 'buried' }, text: `You know what I can do higher up. I don't know what I'm for down there.` },
  { id: 'mw.bu.3', conditions: { cause: 'buried' }, text: `I'm trying to stay positive about it. It's hard when you play a few shifts and sit.` },
  { id: 'mw.bp.1', conditions: { cause: 'brokenPromise' }, text: `You told me something and it didn't happen. I haven't forgotten.` },
  { id: 'mw.bp.2', conditions: { cause: 'brokenPromise' }, text: `I took you at your word. Next time I'll wait and see.` },
  { id: 'mw.bp.3', conditions: { cause: 'brokenPromise' }, text: `It's simple. Say what you mean and then do it. That's all I ask from anybody.` },
  { id: 'mw.cs.1', conditions: { cause: 'contractSnub' }, text: `Talks fell apart and it feels like nobody up here minded. Do you want me or not?` },
  { id: 'mw.cs.2', conditions: { cause: 'contractSnub' }, text: `My agent handles the numbers. I just know I'm playing without a deal I thought we'd have by now.` },
  { id: 'mw.cs.3', conditions: { cause: 'contractSnub' }, text: `I'd still sign here. I'd need to believe you want it done.` },
  { id: 'mw.ig.1', conditions: { cause: 'ignored' }, text: `I asked to see you a while ago. You're seeing me now, I guess. It would have meant more then.` },
  { id: 'mw.ig.2', conditions: { cause: 'ignored' }, text: `I figured you'd call. When you didn't, I took that as the answer.` },
  { id: 'mw.ig.3', conditions: { cause: 'ignored' }, text: `Better late than never. I don't like chasing people for a conversation.` },
  { id: 'mw.di.1', conditions: { cause: 'dismissed' }, text: `Last time I came in here you waved me off. So I'm not sure what I'm supposed to tell you.` },
  { id: 'mw.di.2', conditions: { cause: 'dismissed' }, text: `I brought you something that mattered to me and you didn't want to hear it.` },
  { id: 'mw.di.3', conditions: { cause: 'dismissed' }, text: `You want to know what's wrong? I tried that already.` },
  { id: 'mw.tr.1', conditions: { cause: 'tradeRequestIgnored' }, text: `Nothing's changed. I asked for a trade and I'm still here.` },
  { id: 'mw.tr.2', conditions: { cause: 'tradeRequestIgnored' }, text: `I'm playing hard for these guys. I still want a move.` },
  { id: 'mw.tr.3', conditions: { cause: 'tradeRequestIgnored' }, text: `If you've got news about a trade, I'll sit down. If not, you know what I want.` },
  { id: 'mw.gr.1', conditions: { cause: 'grievance' }, text: `You picked his side. I have to share a room with him and with that.` },
  { id: 'mw.gr.2', conditions: { cause: 'grievance' }, text: `I'm over the argument. I'm not over you deciding it was my fault.` },
  { id: 'mw.gr.3', conditions: { cause: 'grievance' }, text: `You heard his version first. I noticed that.` },
  { id: 'mw.rf.1', conditions: { cause: 'roleForced' }, text: `I told you I didn't see myself in that role. I'm doing it. Don't ask me to love it.` },
  { id: 'mw.rf.2', conditions: { cause: 'roleForced' }, text: `I said no and got it anyway. I'd like to go back to playing my game.` },
  { id: 'mw.rf.3', conditions: { cause: 'roleForced' }, text: `I'm learning it. It still isn't me.` },
  { id: 'mw.sy.1', conditions: { cause: 'systemClash' }, text: `I'm thinking out there when I should be playing. The new way of doing things doesn't come naturally to me.` },
  { id: 'mw.sy.2', conditions: { cause: 'systemClash' }, text: `The things I do well, this coach doesn't ask for. I'm trying to find where I fit.` },
  { id: 'mw.sy.3', conditions: { cause: 'systemClash' }, text: `It's a big change from how we played. I'll get there. I'm not there yet.` },
]

/* ───────────────────────── what you can answer ───────────────────────── */

/** The concern it is filed as, which decides what a promise would mean. */
export function talkKindOf(cause: MoraleMemoryKind): InteractionKind {
  switch (cause) {
    case 'movedDown': case 'scratched': case 'buried': return 'iceTime'
    case 'contractSnub': return 'future'
    case 'tradeRequestIgnored': return 'tradeRequest'
    default: return 'unhappy'
  }
}

/** Answers written for the cause. `canStay`: a no-trade word is worth something
 *  today (before the deadline). `canLetter`: there is an A to give and he may wear it. */
export function talkOptionsFor(
  cause: TalkCause,
  slots: Record<string, string>,
  can: { stay: boolean; letter: boolean },
): InteractionOption[] {
  const s = (k: string): string => slots[k] ?? 'him'
  switch (cause) {
    case 'friendTraded':
      return [
        ...(can.stay ? [{ id: 'promise', label: 'Give him your word he is staying', tone: 'promise' as const }] : []),
        { id: 'supportive', label: `Say you know what ${s('friend')} meant to him`, tone: 'supportive' },
        { id: 'firm', label: 'Walk him through why you made the move', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him trades are not his business', tone: 'dismissive' },
      ]
    case 'passedOver':
      return [
        ...(can.letter ? [{ id: 'letter', label: 'Give him an A', tone: 'promise' as const }] : []),
        { id: 'supportive', label: 'Tell him the room still listens to him', tone: 'supportive' },
        { id: 'firm', label: `Tell him why it went to ${s('captain')}`, tone: 'firm' },
        { id: 'dismissive', label: 'Tell him it is decided', tone: 'dismissive' },
      ]
    case 'letterTaken':
      return [
        ...(can.letter ? [{ id: 'letter', label: 'Give him an A', tone: 'promise' as const }] : []),
        { id: 'supportive', label: 'Thank him for how he wore it', tone: 'supportive' },
        { id: 'firm', label: 'Tell him what you want to see from him', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him it is only a letter', tone: 'dismissive' },
      ]
    case 'coachGone':
      return [
        { id: 'supportive', label: 'Ask him what he needs from the new man', tone: 'supportive' },
        { id: 'firm', label: 'Tell him his place is earned again from here', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him coaches come and go', tone: 'dismissive' },
      ]
    case 'movedDown':
      return [
        { id: 'promise', label: 'Promise him more ice time', tone: 'promise' },
        { id: 'supportive', label: 'Tell him you have not given up on him', tone: 'supportive' },
        { id: 'firm', label: 'Tell him what he has to show to move back up', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him to play where he is put', tone: 'dismissive' },
      ]
    case 'splitLine':
      return [
        { id: 'supportive', label: `Tell him you know what he and ${s('mate')} had`, tone: 'supportive' },
        { id: 'firm', label: 'Tell him the balance of the lines comes first', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him he does not pick his linemates', tone: 'dismissive' },
      ]
    case 'outInMedia':
      return [
        ...(can.stay ? [{ id: 'promise', label: 'Give him your word he is staying', tone: 'promise' as const }] : []),
        { id: 'supportive', label: 'Say you should have called him first', tone: 'supportive' },
        { id: 'firm', label: 'Tell him every name comes up, and his play decides it', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him to stop reading the papers', tone: 'dismissive' },
      ]
    case 'calledOut':
      return [
        { id: 'supportive', label: 'Say you should have backed him', tone: 'supportive' },
        { id: 'firm', label: 'Tell him you meant it, and why', tone: 'firm' },
        { id: 'dismissive', label: 'Tell him it was only a press question', tone: 'dismissive' },
      ]
  }
}

/** How far one good conversation takes the edge off the thing itself. */
export function easeAfterTalk(moraleDelta: number): number {
  return moraleDelta >= 8 ? 0.4 : moraleDelta > 0 ? 0.65 : 1
}

/* ───────────────────────── a word in the room ───────────────────────── */

/** The room as a whole losing faith (roomTrust.ts), once a season. {one} and {two} are the sorest men. */
export const ROOM_TRUST_POOL: ContentVariant[] = [
  { id: 'rt.1', conditions: {}, text: `{teller} asks for five minutes`, text2: `"{one}'s upset. So is {two}. So are a few more," {teller} said. "Guys talk. The rest of the room is starting to wonder who's next."` },
  { id: 'rt.2', conditions: {}, text: `The room is losing faith in you`, text2: `{one} and {two} are the loudest, {teller} says, but the list is longer than that now. Even the players with no complaint of their own have gone quiet.` },
  { id: 'rt.3', conditions: {}, text: `Too many unhappy players at once`, text2: `"I can handle one or two," {teller} said. "I can't handle {one}, {two} and half a row of stalls. Leave the lineup alone for a couple of weeks and let them breathe."` },
  { id: 'rt.4', conditions: {}, text: `{teller} is worried about the room`, text2: `It started with players like {one} and {two}. Now the others have noticed how they were treated. {teller} thinks a quiet month would fix most of it.` },
]

/**
 * Mail for the men who will not knock. Told by a named man in the room, and it
 * claims only what the game knows: he was close to him, he lost the letter,
 * his name got out. {who} the player, {teller} the captain or coach.
 * text = headline, text2 = body.
 */
export const ROOM_WORD_POOL: ContentVariant[] = [
  { id: 'rw.ft.1', conditions: { cause: 'friendTraded' }, text: `{who} is taking the {friend} move hard`, text2: `{teller} stopped by. {who} and {friend} were close, and {who} is down about it. He won't come to you himself.` },
  { id: 'rw.ft.2', conditions: { cause: 'friendTraded' }, text: `A word about {who}`, text2: `"He and {friend} were tight," {teller} said. "He's not going to say anything to you. I figured you'd want to know."` },
  { id: 'rw.ft.3', conditions: { cause: 'friendTraded' }, text: `{friend} is gone, and {who} feels it`, text2: `{teller} says {who} lost a close friend when {friend} left. Give it a few weeks, or give him five minutes.` },
  { id: 'rw.ft.4', conditions: { cause: 'friendTraded' }, text: `{teller} asks you to look in on {who}`, text2: `{friend} leaving hit {who} harder than he lets on. {teller} thought it was worth a mention.` },
  { id: 'rw.po.1', conditions: { cause: 'passedOver' }, text: `{who} wanted the C`, text2: `He hasn't complained. {teller} says {who} had his heart set on it before you named {captain}.` },
  { id: 'rw.po.2', conditions: { cause: 'passedOver' }, text: `The one who didn't get the letter`, text2: `"{who} shook {captain}'s hand and went home," {teller} said. "He thought it was going to be him."` },
  { id: 'rw.po.3', conditions: { cause: 'passedOver' }, text: `{who}, and the letter that went to {captain}`, text2: `{teller} says {who} is hurt about the captaincy and too proud to bring it up.` },
  { id: 'rw.lt.1', conditions: { cause: 'letterTaken' }, text: `{who} hasn't said much about the {letter}`, text2: `{teller} did. "He was proud of it. If there's a reason, he should hear it from you."` },
  { id: 'rw.lt.2', conditions: { cause: 'letterTaken' }, text: `The {letter} came off {who}'s sweater`, text2: `{who} said nothing about it. {teller} says don't mistake that for being fine with it.` },
  { id: 'rw.lt.3', conditions: { cause: 'letterTaken' }, text: `{who} wants to know why he lost the {letter}`, text2: `"He hasn't complained," {teller} said, "but he's asking himself what he did. Somebody should tell him."` },
  { id: 'rw.md.1', conditions: { cause: 'movedDown' }, text: `{who} is not happy on the {line}`, text2: `He hasn't asked to see you. {teller} says he thinks he belongs higher, and that it's on his mind.` },
  { id: 'rw.md.2', conditions: { cause: 'movedDown' }, text: `{who} doesn't like playing on the {line}`, text2: `"He'll do it," {teller} told you. "He just thinks he should be higher in the lineup."` },
  { id: 'rw.md.3', conditions: { cause: 'movedDown' }, text: `{who} is unhappy about his ice time`, text2: `{teller} told you {who} is upset about being moved to the {line}. {who} won't bring it up himself, but he wants to know how he can earn his old spot back.` },
  { id: 'rw.md.4', conditions: { cause: 'movedDown' }, text: `{who} wants more than the {line}`, text2: `"Ask him and he'll say he's fine," {teller} said. "He's not. He thinks he can help higher up."` },
  { id: 'rw.md.5', conditions: { cause: 'movedDown' }, text: `The {line} is weighing on {who}`, text2: `{teller} told you about it. {who} thinks he should be playing higher, and nobody has told him why he isn't.` },
  { id: 'rw.md.6', conditions: { cause: 'movedDown' }, text: `{who} is unhappy on the {line}`, text2: `{teller} says {who} isn't one to complain, but he took the move down badly. He won't tell you himself.` },
  { id: 'rw.sl.1', conditions: { cause: 'splitLine' }, text: `{who} misses {mate}`, text2: `{teller} mentioned it. The two of them played well together, and {who} hasn't settled in with his new linemates.` },
  { id: 'rw.sl.2', conditions: { cause: 'splitLine' }, text: `About splitting up {who} and {mate}`, text2: `"They liked playing together," {teller} said. "I know why you did it. {who} doesn't."` },
  { id: 'rw.sl.3', conditions: { cause: 'splitLine' }, text: `{who} without {mate}`, text2: `He hasn't said a word to you about it. He told {teller}. He'd like to be back with {mate}.` },
  { id: 'rw.om.1', conditions: { cause: 'outInMedia' }, text: `{who} has seen the reports`, text2: `"He's reading every word of it," {teller} said. "He won't ask you. He's waiting to be told."` },
  { id: 'rw.om.2', conditions: { cause: 'outInMedia' }, text: `The trade talk has reached {who}`, text2: `{teller} says {who} is trying to ignore it and not managing. A straight answer would settle him, whichever way it goes.` },
  { id: 'rw.om.3', conditions: { cause: 'outInMedia' }, text: `{who}'s name is out there`, text2: `He's kept quiet about it. {teller} says that is how you can tell it bothers him.` },
  { id: 'rw.co.1', conditions: { cause: 'calledOut' }, text: `{who} saw your press conference`, text2: `"He noticed you didn't back him," {teller} said. "He's not going to bring it up. I am."` },
  { id: 'rw.co.2', conditions: { cause: 'calledOut' }, text: `What you said about {who}`, text2: `{teller} says it landed badly with him. {who} would sooner hear it in your office than off a phone.` },
  { id: 'rw.co.3', conditions: { cause: 'calledOut' }, text: `{who} heard you`, text2: `He was asked about it and said nothing. {teller} says he had plenty to say once the reporters left.` },
]

/** The room after a coaching change. Slots: {coach} new, {old}, {up}, {down}. */
export const COACH_ROOM_POOL: ContentVariant[] = [
  { id: 'cr.b.1', conditions: { has: 'both' }, text: `The room after {old}`, text2: `{down} played top minutes for {old} and is sorry to see him go. {up} gets a clean slate under {coach} and knows it.` },
  { id: 'cr.b.2', conditions: { has: 'both' }, text: `Two ways to read the coaching change`, text2: `{up} was out of favour and is glad of a new start. {down} was {old}'s kind of player and isn't.` },
  { id: 'cr.b.3', conditions: { has: 'both' }, text: `How the players took it`, text2: `Ask {down} and it's a bad day: {old} trusted him. Ask {up} and it's a chance: nobody's place is settled with {coach} yet.` },
  { id: 'cr.d.1', conditions: { has: 'down' }, text: `{old} had friends in that room`, text2: `{down} played top minutes for {old} and is taking it hard. {coach} will have to win him over.` },
  { id: 'cr.d.2', conditions: { has: 'down' }, text: `Losing {old} hurts {down}`, text2: `He was one of {old}'s most trusted men. He starts again with {coach}.` },
  { id: 'cr.d.3', conditions: { has: 'down' }, text: `The players who will miss {old}`, text2: `{down}, first of all. {old} leaned on him, and he knows a new coach has no reason to.` },
  { id: 'cr.u.1', conditions: { has: 'up' }, text: `A fresh start for {up}`, text2: `He had fallen out of favour. {coach} has no history with him, and he is happy about it.` },
  { id: 'cr.u.2', conditions: { has: 'up' }, text: `{up} isn't sorry about the change`, text2: `He wasn't getting what he wanted under {old}. With {coach} he starts level with everyone else.` },
  { id: 'cr.u.3', conditions: { has: 'up' }, text: `Clean slate for {up}`, text2: `Whatever {old} thought of him left with {old}. {coach} gets to make up his own mind.` },
]
