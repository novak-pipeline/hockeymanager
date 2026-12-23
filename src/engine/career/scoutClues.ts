/**
 * CLUES, NOT VERDICTS — what one of our scouts saw of a kid, and what he has
 * not seen yet (docs/SCOUTING-FUN.md §1).
 *
 * Two parts. The VIEWING LOG is the record: each working scout is in one rink
 * a night, at a real game off the junior schedule, and what the kid did there
 * (the score, his points, his ice) goes on file. The CLUE is what the scout
 * makes of it: the night, two things he noticed, something about the kid's
 * circumstances, and the hole in the file. It never says what the kid will be.
 *
 * What he noticed is the kid's real shape through this man's eye, with his own
 * misread on top (bigger for a weaker judge), so two scouts can send back
 * opposite notes and either can be wrong. Everything else in a clue (dates,
 * scores, counts, the holes) is counted from the log and is simply true.
 *
 * PURE and deterministic. The career keeps the log; this file reads and writes it.
 */
import type { Player } from '@domain'
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickStable, plural, stableSeed } from '@engine/story/prose'
import { EYE_LENSES, traitShape, type EyeLens, type ScoutEye } from './scoutEye'

/* ─────────────────────────── the log ─────────────────────────── */

/** One night: the game was played, the scout was in the building. */
export interface ScoutNight {
  /** ISO date. */
  d: string
  /** The other club, by name. */
  opp: string
  home: boolean
  gf: number
  ga: number
  /** Decided in overtime, or in the shootout. */
  ot?: true
  so?: true
  g: number
  a: number
  /** Minutes played, whole. */
  min: number
  /** Goalies: shots faced and goals let in. */
  sa?: number
  gaG?: number
}

/** One scout's file on one kid. The counters cover every night he saw; only three nights are kept. */
export interface ScoutViewLog {
  sid: string
  n: number
  /** Nights at the kid's own rink. */
  home: number
  won: number
  /** Nights against a club in the top half of its league. */
  strong: number
  /** Nights with a point (a goalie: nights won). */
  pts: number
  first: string
  last: string
  /** The loudest night, the quietest, the latest (deduplicated, oldest first). */
  nights: ScoutNight[]
}

const loud = (x: ScoutNight): number =>
  x.sa !== undefined ? (x.sa > 0 ? (x.sa - (x.gaG ?? 0)) / x.sa : 0.9) * 10 : x.g * 1.2 + x.a

/** Put one night on a scout's file. Returns the logs for the kid, that scout's updated. */
export function logNight(logs: readonly ScoutViewLog[], sid: string, night: ScoutNight, strong: boolean): ScoutViewLog[] {
  const had = logs.find((l) => l.sid === sid)
  if (had && had.last === night.d) return [...logs]
  const all = [...(had?.nights ?? []), night]
  let best = all[0]!, worst = all[0]!
  for (const x of all) { if (loud(x) > loud(best)) best = x; if (loud(x) < loud(worst)) worst = x }
  const point = night.sa !== undefined ? night.gf > night.ga : night.g + night.a > 0
  const next: ScoutViewLog = {
    sid,
    n: (had?.n ?? 0) + 1,
    home: (had?.home ?? 0) + (night.home ? 1 : 0),
    won: (had?.won ?? 0) + (night.gf > night.ga ? 1 : 0),
    strong: (had?.strong ?? 0) + (strong ? 1 : 0),
    pts: (had?.pts ?? 0) + (point ? 1 : 0),
    first: had?.first ?? night.d,
    last: night.d,
    nights: all.filter((x) => x === best || x === worst || x === night),
  }
  return [...logs.filter((l) => l.sid !== sid), next]
}

/** A game on tonight's junior schedule, as the assignment desk sees it. */
export interface TonightGame {
  key: string
  /** Draft-eligible kids dressed for it. */
  kids: readonly string[]
}

/** Seats a scout fills in a season of nights: a man drives to a game, he is not at three. */
export function pickGameFor(
  sid: string,
  games: readonly TonightGame[],
  /** How much he wants a look at this kid tonight (0 = not on his list). */
  want: (playerId: string) => number,
): TonightGame | null {
  let best: TonightGame | null = null
  let top = 0
  for (const g of games) {
    let s = 0
    for (const id of g.kids) s += want(id)
    if (s <= 0) continue
    s += (stableSeed(`${sid}|${g.key}`) % 1000) / 1000
    if (s > top) { top = s; best = g }
  }
  return best
}

/* ─────────────────────────── the words ─────────────────────────── */

const v = (id: string, text: string, conditions?: ContentVariant['conditions']): ContentVariant =>
  conditions ? { id, text, conditions } : { id, text }

/** What he noticed: habits seen on the ice, never what the kid will become.
 *  Habits, not incidents: the night's real events are the night line's job, and
 *  a line here must not invent a play the box score could contradict. */
const SAW_SKATER: Record<EyeLens, Record<'up' | 'down', string[]>> = {
  skating: {
    up: [
      'He beats his man to the outside and never has to look down at the puck.',
      'Two steps and he\'s gone. Defencemen give him room and still lose him.',
      'He gets caught up ice sometimes and still makes it back to break up the play.',
      'He comes out of his turns faster than he went in, with the puck.',
      'Late in a shift, when the others are gliding, he\'s still skating.',
      'He\'s on the puck carrier before the pass is an option.',
    ],
    down: [
      'He\'s a stride behind on the races that matter.',
      'He goes fine in a straight line. Make him turn and he takes the long way round.',
      'His first three steps are heavy. By the fourth the puck is gone.',
      'They get in behind him off the rush when he has to pivot.',
      'He coasts on the backcheck because his legs won\'t give him another push.',
      'He can see the lane open. He just doesn\'t get there while it is.',
    ],
  },
  compete: {
    up: [
      'He gets knocked down in front, gets up, and goes back to the same spot.',
      'He finishes his checks in the third the same as he does in the first.',
      'When he loses a puck on the wall, he\'s the one who goes and gets it back.',
      'He gets in front of shots, and he doesn\'t turn sideways when he does it.',
      'Watch him without the puck. He never stands and looks at the play.',
      'The other bench yells at him. I took that as a good sign.',
    ],
    down: [
      'He turns away from the big hit and gives up the puck to do it.',
      'When his line is hemmed in, he\'s at the blue line waiting for a pass.',
      'He gets to the battle on the wall about when it\'s over.',
      'Once the hitting starts, he plays on the outside.',
      'He turns it over, slams his stick, and watches it go the other way.',
      'He has a good shift in him, then you wait three for the next one.',
    ],
  },
  sense: {
    up: [
      'He knows where his pass is going before the puck gets to him.',
      'He keeps turning up alone in good ice, and nobody on the other bench can tell you how.',
      'He\'ll hold it an extra second to let the lane open. Kids don\'t wait.',
      'He moves on the pass before it\'s thrown.',
      'Nothing he does looks rushed. He slows the play down and picks his man.',
      'His partners look better with him. I started writing down their names by mistake.',
    ],
    down: [
      'He skates himself into corners with help open behind him.',
      'He chases the puck and leaves his man alone.',
      'He throws it up the middle without looking.',
      'He makes the play he decided on, even after it closes.',
      'He stands where the pass can\'t reach him.',
      'He watches the puck. You could walk a truck in behind him.',
    ],
  },
  size: {
    up: [
      'Once he has his spot in front, it takes two of them to move him.',
      'He covers a lot of ice with that stick. Open passes aren\'t open with him there.',
      'He leans on older kids along the boards and comes out with it.',
      'He protects the puck with his whole body and makes you go through him.',
      'At {ht}, he looks like he wandered over from the pro rink.',
    ],
    down: [
      'He gets moved off the puck by kids he\'ll never see again. The next ones are bigger.',
      'He goes into the corner first and comes out second.',
      'There isn\'t much of him yet at {ht}.',
      'He can\'t hold his spot in front. He gets there and gets pushed out.',
      'He loses the leaning part of the battle and has to win it back with his stick.',
    ],
  },
  skill: {
    up: [
      'He takes a bad pass off his skate and has it on his forehand in one motion.',
      'The puck is off his stick before the goalie is set.',
      'He\'ll put a saucer pass over two sticks and land it flat.',
      'He pulls it through a defenceman\'s feet at full speed.',
      'The puck never bounces for him. It lands and it stops.',
      'Give him the half wall and he makes three men look at him.',
    ],
    down: [
      'He fights the puck. It takes him two touches to do what the others do in one.',
      'Give him half the net and he finds the goalie\'s chest.',
      'Too many passes end up in his skates, and they were good passes.',
      'He shoots it hard. I haven\'t seen him pick a spot with it.',
      'He gets to the good ice and doesn\'t have a move once he\'s there.',
      'The play dies on his stick more than it should.',
    ],
  },
}

const SAW_GOALIE: Record<EyeLens, Record<'up' | 'down', string[]>> = {
  skating: {
    up: ['He\'s set on the far post before the pass gets there.', 'He pushes once and he\'s square. No extra steps.', 'He goes down, gets back up, and has the rebound shot covered.', 'Side to side he\'s as quick as anybody I\'ve watched this year.'],
    down: ['He\'s still sliding when the second shot comes.', 'He needs two pushes to get across, and shooters have time to look.', 'Once he\'s down he stays down.', 'He\'s slow off the post, and good shooters go there on purpose.'],
  },
  compete: {
    up: ['A soft goal doesn\'t bother him. The next shot looks the same to him as the first.', 'He fights through screens for pucks he has no business finding.', 'He\'s talking to his defence the whole night, up a goal or down one.', 'They run him and he doesn\'t back up an inch.'],
    down: ['One bad goal goes in and the next two shots look bigger than they are.', 'He gives up on loose pucks in the crease.', 'He\'s still arguing about the last one while they line up the draw.', 'You can tell the score from how he stands.'],
  },
  sense: {
    up: ['He\'s out at the top of his crease before the shooter has made up his mind.', 'Pucks hit him in the crest all night. That\'s not luck.', 'He puts rebounds in the corner like he\'s aiming them.', 'He reads the backdoor pass and waits for it.'],
    down: ['He guesses on two-on-ones, and he guesses early.', 'He\'s deep in his net on shots he should come out for.', 'His rebounds come straight back out to the hash marks.', 'He loses his angle on the rush and leaves the short side open.'],
  },
  size: {
    up: ['On his knees he still covers the top of the net.', 'He fills the net without having to move much.', 'Long legs. He takes the whole bottom of the net away.', 'At {ht}, shooters aim for corners and miss them.'],
    down: ['They go high on him, and there\'s room there.', 'He has to challenge because he can\'t cover it from the paint.', 'He\'s {ht}. In warm-up you see a lot of twine.', 'Put traffic in front and he can\'t see over it.'],
  },
  skill: {
    up: ['He gloves them from the slot like somebody tossed them to him.', 'Clean hands. He holds on to almost everything.', 'He gets a piece of shots he sees late.', 'Shooters try his blocker side once and stop.'],
    down: ['He fights it with his glove from the warm-up on.', 'Shots go off his glove and he has to look for them.', 'Clean shots from the circle beat him. No screen, no tip.', 'He bats at pucks on his blocker side instead of steering them.'],
  },
}

function sawPool(src: Record<EyeLens, Record<'up' | 'down', string[]>>, tag: string): ContentVariant[] {
  const out: ContentVariant[] = []
  for (const lens of EYE_LENSES) for (const way of ['up', 'down'] as const)
    src[lens][way].forEach((t, i) => out.push(v(`clue.${tag}.${lens}.${way}.${i}`, t, { lens, way })))
  return out
}
export const CLUE_SAW_SKATER: ContentVariant[] = sawPool(SAW_SKATER, 's')
export const CLUE_SAW_GOALIE: ContentVariant[] = sawPool(SAW_GOALIE, 'g')

/** The kid's circumstances: public facts that cut both ways. Slots {ht} {wt} {age} {league} */
export const CLUE_SETTING: ContentVariant[] = [
  v('clue.set.light.0', 'He\'s {ht} and {wt} pounds. There\'s a lot of room on that frame.', { set: 'light' }),
  v('clue.set.light.1', '{ht}, {wt} pounds. He hasn\'t started to fill out.', { set: 'light' }),
  v('clue.set.light.2', 'At {ht} he weighs {wt}. I\'d like to see him after two summers of eating.', { set: 'light' }),
  v('clue.set.grown.0', '{ht}, {wt}, and built like a man already. Everybody he plays is still a boy.', { set: 'grown' }),
  v('clue.set.grown.1', 'He\'s {wt} pounds now. I can\'t tell how much of this is hockey and how much is weight.', { set: 'grown' }),
  v('clue.set.grown.2', 'He\'s {wt} pounds in a league of kids. He won\'t have that edge for long.', { set: 'grown' }),
  v('clue.set.men.0', 'Keep in mind he\'s {age} and playing against grown men in the {league}.', { set: 'men' }),
  v('clue.set.men.1', 'This is the {league}. The man checking him has a mortgage.', { set: 'men' }),
  v('clue.set.men.2', 'He\'s {age} and every man he lines up against does this for a living.', { set: 'men' }),
  v('clue.set.older.0', 'He\'s {age}. A lot of these kids are giving him a year or two.', { set: 'older' }),
  v('clue.set.older.1', 'At {age} he\'s older than most of this class. I\'d hold that against him a little.', { set: 'older' }),
  v('clue.set.older.2', 'Remember he\'s {age}. He should look better than the ones around him.', { set: 'older' }),
]

/** The hole in the file. Every condition is counted from the log. Slots {n} {N} {month} */
export const CLUE_UNSEEN: ContentVariant[] = [
  v('clue.un.tape.0', 'That\'s all off video. I haven\'t been in the rink with him yet.', { gap: 'tape' }),
  v('clue.un.tape.1', 'I\'ve only had him on tape. Tape doesn\'t show you what he does away from the puck.', { gap: 'tape' }),
  v('clue.un.tape.2', 'Nobody has me down for one of his games yet, so this is video.', { gap: 'tape' }),
  v('clue.un.one.0', 'One night. I\'ve been wrong off one night before.', { gap: 'one' }),
  v('clue.un.one.1', 'I\'ve had one live look at him. That\'s a first impression, no more.', { gap: 'one' }),
  v('clue.un.one.2', 'That\'s one game. I want another before I argue with anybody about him.', { gap: 'one' }),
  v('clue.un.home.0', 'Every time I\'ve seen him it was in his own rink. I don\'t know what he is on the road.', { gap: 'home' }),
  v('clue.un.home.1', 'I haven\'t caught him on the road. Home ice hides things.', { gap: 'home' }),
  v('clue.un.home.2', 'All {n} looks were home games. Somebody should see him after a bus ride.', { gap: 'home' }),
  v('clue.un.strong.0', 'I haven\'t seen him against a good club. All {n} nights were against the bottom half of the league.', { gap: 'strong' }),
  v('clue.un.strong.1', 'The teams I saw him play were poor ones. I can\'t tell you how he does when it gets hard.', { gap: 'strong' }),
  v('clue.un.strong.2', '{N} looks, none of them against a top-half team. That\'s the one I\'m missing.', { gap: 'strong' }),
  v('clue.un.won.0', 'They won every night I was there. I\'ve never seen him chase a game.', { gap: 'won' }),
  v('clue.un.won.1', 'I\'ve only watched him win. I\'d like to see his face when it goes the other way.', { gap: 'won' }),
  v('clue.un.lost.0', 'They lost every night I went. He may look different on a better night.', { gap: 'lost' }),
  v('clue.un.lost.1', 'I keep catching his team on bad nights. {N} trips, no wins.', { gap: 'lost' }),
  v('clue.un.stale.0', 'I haven\'t been back since {month}. Kids change in that time.', { gap: 'stale' }),
  v('clue.un.stale.1', 'My last live look was in {month}. Somebody needs to go again.', { gap: 'stale' }),
  v('clue.un.none.0', 'What I can\'t tell you from the stands is what he\'s like in the room.', { gap: 'none' }),
  v('clue.un.none.1', '{N} live looks. I know the player. I don\'t know the kid.', { gap: 'none' }),
  v('clue.un.none.2', '{N} looks at him, and I still couldn\'t tell you how he takes coaching.', { gap: 'none' }),
  v('clue.un.none.3', 'I\'ve got all I\'m going to get from up there. Somebody has to sit down with him.', { gap: 'none' }),
  v('clue.un.none.4', 'The hockey I can describe for you. What he\'s like in a bad week, I can\'t.', { gap: 'none' }),
]

/* ─────────────────────────── the read ─────────────────────────── */

export interface ScoutClue {
  scoutId: string
  scoutName: string
  faceId?: string
  /** Live looks he has had (0 = tape only). */
  looks: number
  /** The nights, plain: "Nov 14, 5–2 over Sudbury at home: 1 goal, 2 assists, 19 minutes". */
  nights: string[]
  /** What he noticed, in his words. */
  saw: string[]
  /** What he hasn't seen. */
  unseen: string
}

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const h01 = (k: string): number => (stableSeed(k) % 10000) / 10000

/** Points of misperception a trait can carry, for a man with no judgment at all. */
export const CLUE_MISREAD = 16

function sizeNote(p: Player): { way: 'up' | 'down'; w: number } {
  const cm = p.heightCm
  if (cm === undefined) return { way: 'up', w: 0 }
  const [big, small] = p.position === 'G' ? [191, 184] : [190, 178]
  return cm >= big ? { way: 'up', w: 5 + (cm - big) } : cm <= small ? { way: 'down', w: 5 + (small - cm) } : { way: 'up', w: 0 }
}

/** The two things in his game this scout came home talking about, right or wrong. */
export function noticed(eye: ScoutEye, p: Player): Array<{ lens: EyeLens; way: 'up' | 'down' }> {
  const shape = traitShape(p)
  return EYE_LENSES
    .map((lens) => {
      // His size is on the program; nobody misreads it, and an ordinary frame is not a note.
      if (lens === 'size') return { lens, ...sizeNote(p) }
      const off = (h01(`${eye.scoutId}|${p.id as string}|clue|${lens}`) * 2 - 1) * CLUE_MISREAD * eye.misread
      const seen = shape[lens] + off
      // His own hobby horse gets noticed first, for or against.
      return { lens, way: seen >= 0 ? 'up' as const : 'down' as const, w: Math.abs(seen) * (1 + 0.6 * Math.abs(eye.weights[lens])) }
    })
    .sort((a, b) => b.w - a.w || (a.lens < b.lens ? -1 : 1))
    .slice(0, 2)
    .map(({ lens, way }) => ({ lens, way }))
}

export interface ClueContext {
  /** Set when he plays in a men's league. */
  menLeague?: string
  /** Today, for how old the last look is. */
  todayISO: string
}

/** The one fact about his circumstances worth knowing, when there is one. */
export function settingOf(p: Player, ctx: ClueContext): 'light' | 'grown' | 'men' | 'older' | null {
  if (ctx.menLeague && p.age <= 18) return 'men'
  if (p.heightCm !== undefined && p.weightKg !== undefined && p.position !== 'G') {
    const bmi = p.weightKg / (p.heightCm / 100) ** 2
    if (p.heightCm >= 183 && bmi < 23.3) return 'light'
    if (p.age <= 18 && p.weightKg >= 93 && bmi >= 26) return 'grown'
  }
  return p.age >= 19 ? 'older' : null
}

export type ClueGap = 'tape' | 'one' | 'home' | 'strong' | 'won' | 'lost' | 'stale' | 'none'

/** What is missing from his file, counted from the log. */
export function gapOf(log: ScoutViewLog | undefined, todayISO: string): ClueGap {
  if (!log || log.n === 0) return 'tape'
  const days = (Date.parse(`${todayISO.slice(0, 10)}T00:00:00Z`) - Date.parse(`${log.last}T00:00:00Z`)) / 86_400_000
  if (log.n === 1) return 'one'
  if (log.strong === 0) return 'strong'
  if (log.home === log.n) return 'home'
  if (days > 75) return 'stale'
  if (log.won === log.n) return 'won'
  if (log.won === 0) return 'lost'
  return 'none'
}

export function nightLine(x: ScoutNight): string {
  const [, m, d] = x.d.split('-').map(Number)
  const when = `${MON[(m ?? 1) - 1]!.slice(0, 3)} ${d}`
  const res = `${x.gf}–${x.ga} ${x.gf > x.ga ? 'over' : 'loss to'} ${x.opp}${x.so ? ' in a shootout' : x.ot ? ' in overtime' : ''} ${x.home ? 'at home' : 'on the road'}`
  if (x.sa !== undefined) return `${when}, ${res}: ${plural(x.sa - (x.gaG ?? 0), 'save')} on ${plural(x.sa, 'shot')}`
  const did = x.g + x.a === 0 ? 'no points' : [x.g > 0 ? plural(x.g, 'goal') : '', x.a > 0 ? plural(x.a, 'assist') : ''].filter(Boolean).join(', ')
  return `${when}, ${res}: ${did}, ${plural(x.min, 'minute')}`
}

const inches = (cm: number): string => { const n = Math.round(cm / 2.54); return `${Math.floor(n / 12)}'${n % 12}"` }

const count = (n: number): string => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n)

/** One scout's clue on one kid. */
export function buildClue(a: {
  scout: { id: string; name: string; faceId?: string }
  eye: ScoutEye
  player: Player
  log?: ScoutViewLog
  ctx: ClueContext
  /** Lines already used on this kid by the other scouts, so a room of five doesn't repeat itself. */
  used?: Set<string>
}): ScoutClue {
  const { player: p, eye, log, ctx } = a
  const key = `${a.scout.id}|${p.id as string}`
  const pool = p.position === 'G' ? CLUE_SAW_GOALIE : CLUE_SAW_SKATER
  const slots: Record<string, string> = {
    age: String(p.age), league: ctx.menLeague ?? '',
    ht: p.heightCm !== undefined ? inches(p.heightCm) : '', wt: p.weightKg !== undefined ? String(Math.round(p.weightKg * 2.205)) : '',
    n: count(log?.n ?? 0), N: count(log?.n ?? 0).replace(/^./, (c) => c.toUpperCase()), month: log ? MON[Number(log.last.slice(5, 7)) - 1] ?? '' : '',
  }
  const used = a.used ?? new Set<string>()
  const say = (from: ContentVariant[], c: Record<string, string>, k: string): string => {
    const match = from.filter((x) => Object.entries(c).every(([q, w]) => x.conditions?.[q] === w))
    const fresh = match.filter((x) => !used.has(x.id))
    const got = pickStable(fresh.length > 0 ? fresh : match, c, `${key}|${k}`)
    if (!got) return ''
    used.add(got.id)
    return renderTemplate(got.text, slots)
  }
  const saw = noticed(eye, p).map((x, i) => say(pool, x, `saw${i}`)).filter(Boolean)
  // The circumstances are the same for everyone; the first man to file on him brings them up.
  const set = settingOf(p, ctx)
  if (set && !used.has('setting')) { used.add('setting'); saw.push(say(CLUE_SETTING, { set }, 'set')) }
  return {
    scoutId: a.scout.id,
    scoutName: a.scout.name,
    ...(a.scout.faceId !== undefined ? { faceId: a.scout.faceId } : {}),
    looks: log?.n ?? 0,
    nights: (log?.nights ?? []).slice(-2).reverse().map(nightLine),
    saw,
    unseen: say(CLUE_UNSEEN, { gap: gapOf(log, ctx.todayISO) }, 'gap'),
  }
}

/** The clue squeezed into a report's note: the night, one thing seen, the hole. */
export function clueNote(c: ScoutClue): string {
  return [c.nights[0] ? `${c.nights[0]}.` : '', c.saw[0] ?? '', c.unseen].filter(Boolean).join(' ')
}
