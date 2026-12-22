/**
 * THE BOOTH'S LINE LIBRARY — name-agnostic lines, keyed by moment + intensity.
 *
 * Two fixed seats: Graham Whitlock on play-by-play, Dale Brennan on colour. The
 * director picks these lines as TEXT commentary cues (the viewer-truth probe
 * records them). They are no longer voiced: the pre-rendered booth audio and
 * every synthesised voice were removed from the game 2026-12-13.
 *
 * NAME SLOT RULES (enforced by commentaryLibrary.test.ts):
 *  - at most one `{name}` per line, and only at the very START ("lead") or the
 *    very END ("tail");
 *  - a line with a name slot MUST carry `bare`: the same call without the name,
 *    used when no player is attached to the cue.
 *  - `nameForm`: 'surname' by default (the way real booths talk); 'full' only
 *    for introductions and the biggest moments.
 *  - `nameStyle`: kept for the cue shape (it described the name's inflection
 *    when the booth was voiced).
 */

export type BoothMoment =
  // pregame
  | 'open.welcome'
  | 'open.debut'
  | 'open.homecoming'
  | 'open.milestone'
  | 'open.banner'
  | 'moment.rookieLap'
  | 'moment.tribute'
  | 'moment.ovation'
  | 'moment.banner'
  // play
  | 'puckDrop'
  | 'goal'
  | 'goal.tie'
  | 'goal.goAhead'
  | 'goal.lateTie'
  | 'goal.overtime'
  | 'goal.hatTrick'
  | 'goal.powerPlay'
  | 'goal.shortHanded'
  | 'goal.emptyNet'
  | 'goal.revenge'
  | 'goal.milestone'
  | 'goal.first'
  | 'goal.color'
  | 'goal.color.topShelf'
  | 'goal.color.fiveHole'
  | 'goal.color.low'
  | 'save.big'
  | 'save.robbery'
  | 'save.color'
  | 'penalty'
  | 'fight'
  | 'hit.big'
  | 'injury.down'
  | 'injury.off'
  | 'periodEnd'
  | 'gameEnd'
  | 'gameEnd.close'

export interface BoothLine {
  id: string
  speaker: 'pbp' | 'color'
  moment: BoothMoment
  /** 1 routine · 2 notable · 3 huge. Stems are recorded at this energy. */
  intensity: 1 | 2 | 3
  /** Spoken text. `{name}` only at the very start or very end. */
  text: string
  /** The same call without a name — required when `text` has a slot. */
  bare?: string
  nameForm?: 'surname' | 'full'
  nameStyle?: 'neutral' | 'excited' | 'rising'
}

export const BOOTH_LINES: readonly BoothLine[] = [
  // ── pregame ──────────────────────────────────────────────────────────────
  { id: 'open.welcome.1', speaker: 'pbp', moment: 'open.welcome', intensity: 2,
    text: 'Good evening, and welcome in. The building is full, and we are just about ready for hockey.' },
  { id: 'open.welcome.2', speaker: 'pbp', moment: 'open.welcome', intensity: 2,
    text: 'Hello again, everyone. A big crowd in tonight, and a big one on the ice.' },
  { id: 'open.welcome.3', speaker: 'pbp', moment: 'open.welcome', intensity: 2,
    text: 'Welcome along. The anthem is done, the lines are set, and here we go.' },

  { id: 'open.debut.1', speaker: 'color', moment: 'open.debut', intensity: 2,
    text: 'A night he will never forget. First game in the National Hockey League for {name}.',
    bare: 'A night he will never forget. A first game in the National Hockey League.', nameForm: 'full', nameStyle: 'neutral' },
  { id: 'open.debut.2', speaker: 'color', moment: 'open.debut', intensity: 2,
    text: 'You only get one debut. Tonight it belongs to {name}.',
    bare: 'You only get one debut, and a young man gets his tonight.', nameForm: 'full', nameStyle: 'neutral' },

  { id: 'open.homecoming.1', speaker: 'color', moment: 'open.homecoming', intensity: 2,
    text: 'This building knows him well. Welcome back, {name}.',
    bare: 'This building knows him well. A homecoming tonight.', nameForm: 'full', nameStyle: 'neutral' },
  { id: 'open.homecoming.2', speaker: 'color', moment: 'open.homecoming', intensity: 2,
    text: 'Plenty of history in this rink for {name}.',
    bare: 'Plenty of history in this rink for one man in particular.', nameForm: 'full', nameStyle: 'neutral' },

  { id: 'open.milestone.1', speaker: 'color', moment: 'open.milestone', intensity: 2,
    text: 'Keep an eye on the milestone watch tonight. It is right there for {name}.',
    bare: 'Keep an eye on the milestone watch tonight. It is right there.', nameForm: 'surname', nameStyle: 'neutral' },
  { id: 'open.milestone.2', speaker: 'color', moment: 'open.milestone', intensity: 2,
    text: 'The whole building knows what could happen tonight for {name}.',
    bare: 'The whole building knows what could happen tonight.', nameForm: 'surname', nameStyle: 'neutral' },

  { id: 'open.banner.1', speaker: 'pbp', moment: 'open.banner', intensity: 3,
    text: 'The champions are home, and tonight the banner goes up.' },

  { id: 'moment.rookieLap.1', speaker: 'pbp', moment: 'moment.rookieLap', intensity: 2,
    text: 'The veterans hang back, and out he goes alone. The rookie lap for {name}.',
    bare: 'The veterans hang back, and out he goes alone. The rookie lap.', nameForm: 'full', nameStyle: 'neutral' },
  { id: 'moment.rookieLap.2', speaker: 'pbp', moment: 'moment.rookieLap', intensity: 2,
    text: 'An empty sheet, one lap, and a whole career ahead. Enjoy it, {name}.',
    bare: 'An empty sheet, one lap, and a whole career ahead.', nameForm: 'surname', nameStyle: 'neutral' },

  { id: 'moment.tribute.1', speaker: 'pbp', moment: 'moment.tribute', intensity: 2,
    text: 'Up on the video board, a tribute for {name}.',
    bare: 'Up on the video board, a tribute for an old friend.', nameForm: 'full', nameStyle: 'neutral' },
  { id: 'moment.ovation.1', speaker: 'color', moment: 'moment.ovation', intensity: 2,
    text: 'Listen to this building. They are on their feet.' },
  { id: 'moment.ovation.2', speaker: 'color', moment: 'moment.ovation', intensity: 2,
    text: 'That is a standing ovation, and he has earned every second of it.' },
  { id: 'moment.banner.1', speaker: 'pbp', moment: 'moment.banner', intensity: 3,
    text: 'And up it goes. Champions, forever, in the rafters.' },

  // ── play ─────────────────────────────────────────────────────────────────
  { id: 'puckDrop.1', speaker: 'pbp', moment: 'puckDrop', intensity: 1,
    text: 'The puck is down, and we are underway.' },
  { id: 'puckDrop.2', speaker: 'pbp', moment: 'puckDrop', intensity: 1,
    text: 'And we are away.' },

  { id: 'goal.1', speaker: 'pbp', moment: 'goal', intensity: 2,
    text: '{name}! He shoots, and scores!', bare: 'He shoots, and scores!', nameStyle: 'excited' },
  { id: 'goal.2', speaker: 'pbp', moment: 'goal', intensity: 2,
    text: 'In the back of the net! Goal, {name}!', bare: 'In the back of the net! Goal!', nameStyle: 'excited' },
  { id: 'goal.3', speaker: 'pbp', moment: 'goal', intensity: 2,
    text: 'He buries it! {name}!', bare: 'He buries it!', nameStyle: 'excited' },
  { id: 'goal.4', speaker: 'pbp', moment: 'goal', intensity: 2,
    text: '{name}! And it is in!', bare: 'And it is in!', nameStyle: 'excited' },

  { id: 'goal.tie.1', speaker: 'pbp', moment: 'goal.tie', intensity: 2,
    text: 'And we are all square! {name}!', bare: 'And we are all square!', nameStyle: 'excited' },
  { id: 'goal.tie.2', speaker: 'pbp', moment: 'goal.tie', intensity: 2,
    text: '{name}! He ties it up!', bare: 'All tied up!', nameStyle: 'excited' },
  { id: 'goal.goAhead.1', speaker: 'pbp', moment: 'goal.goAhead', intensity: 2,
    text: '{name}! He puts them in front!', bare: 'And they are in front!', nameStyle: 'excited' },
  { id: 'goal.goAhead.2', speaker: 'pbp', moment: 'goal.goAhead', intensity: 2,
    text: 'He scores, and the lead belongs to them! {name}!', bare: 'He scores, and the lead belongs to them!', nameStyle: 'excited' },

  { id: 'goal.lateTie.1', speaker: 'pbp', moment: 'goal.lateTie', intensity: 3,
    text: 'Scores! Scores! Tied up late, by {name}!', bare: 'Scores! Scores! Tied up late!', nameStyle: 'excited' },
  { id: 'goal.lateTie.2', speaker: 'pbp', moment: 'goal.lateTie', intensity: 3,
    text: 'With time running out! {name}!', bare: 'With time running out, they have tied it!', nameStyle: 'excited' },

  { id: 'goal.overtime.1', speaker: 'pbp', moment: 'goal.overtime', intensity: 3,
    text: 'Overtime winner! It is over, and it is {name}!', bare: 'Overtime winner! It is over!', nameStyle: 'excited' },
  { id: 'goal.overtime.2', speaker: 'pbp', moment: 'goal.overtime', intensity: 3,
    text: 'He scores, and they win it! {name}!', bare: 'He scores, and they win it!', nameStyle: 'excited' },

  { id: 'goal.hatTrick.1', speaker: 'pbp', moment: 'goal.hatTrick', intensity: 3,
    text: 'Here come the hats! A hat trick for {name}!', bare: 'Here come the hats! A hat trick!', nameStyle: 'excited' },

  { id: 'goal.powerPlay.1', speaker: 'pbp', moment: 'goal.powerPlay', intensity: 2,
    text: 'The power play cashes in! {name}!', bare: 'The power play cashes in!', nameStyle: 'excited' },
  { id: 'goal.powerPlay.2', speaker: 'pbp', moment: 'goal.powerPlay', intensity: 2,
    text: '{name}! On the power play, and it is in!', bare: 'On the power play, and it is in!', nameStyle: 'excited' },

  { id: 'goal.shortHanded.1', speaker: 'pbp', moment: 'goal.shortHanded', intensity: 3,
    text: 'Shorthanded, and he scores! {name}!', bare: 'Shorthanded, and he scores!', nameStyle: 'excited' },

  { id: 'goal.emptyNet.1', speaker: 'pbp', moment: 'goal.emptyNet', intensity: 2,
    text: 'Into the empty net, and that one goes to {name}.', bare: 'Into the empty net, and that should seal it.', nameStyle: 'neutral' },
  { id: 'goal.emptyNet.2', speaker: 'pbp', moment: 'goal.emptyNet', intensity: 2,
    text: 'That is the empty netter, from {name}.', bare: 'That is the empty netter.', nameStyle: 'neutral' },

  { id: 'goal.revenge.1', speaker: 'pbp', moment: 'goal.revenge', intensity: 3,
    text: 'Against his old team! {name}!', bare: 'Against his old team! Of course it is him!', nameStyle: 'excited' },

  { id: 'goal.milestone.1', speaker: 'pbp', moment: 'goal.milestone', intensity: 3,
    text: 'There it is! A milestone night for {name}!', bare: 'There it is! A milestone night!', nameForm: 'full', nameStyle: 'excited' },

  { id: 'goal.first.1', speaker: 'pbp', moment: 'goal.first', intensity: 3,
    text: 'His first in the National Hockey League! {name}!', bare: 'His first in the National Hockey League!', nameForm: 'full', nameStyle: 'excited' },

  { id: 'goal.color.1', speaker: 'color', moment: 'goal.color', intensity: 2,
    text: 'What a finish. The goalie had no chance on that one.' },
  { id: 'goal.color.2', speaker: 'color', moment: 'goal.color', intensity: 2,
    text: 'Watch the pass that sets it up. That is the whole play.' },
  { id: 'goal.color.3', speaker: 'color', moment: 'goal.color', intensity: 2,
    text: 'They have been knocking on the door, and it finally opens.' },
  { id: 'goal.color.4', speaker: 'color', moment: 'goal.color', intensity: 2,
    text: 'You leave a man that open in the slot, and this is what happens.' },
  // (WORK-QUEUE W: the engine says where it went in; the analyst calls it over the replay)
  { id: 'goal.color.topShelf.1', speaker: 'color', moment: 'goal.color.topShelf', intensity: 2,
    text: 'Look where that one goes. Top corner, right under the bar.' },
  { id: 'goal.color.topShelf.2', speaker: 'color', moment: 'goal.color.topShelf', intensity: 2,
    text: 'He went upstairs with it, just under the crossbar.' },
  { id: 'goal.color.fiveHole.1', speaker: 'color', moment: 'goal.color.fiveHole', intensity: 2,
    text: 'Five-hole. Right between the pads.' },
  { id: 'goal.color.fiveHole.2', speaker: 'color', moment: 'goal.color.fiveHole', intensity: 2,
    text: 'Watch his legs. He opens up, and it goes straight through.' },
  { id: 'goal.color.low.1', speaker: 'color', moment: 'goal.color.low', intensity: 2,
    text: 'He keeps it low, and it beats the pad.' },
  { id: 'goal.color.low.2', speaker: 'color', moment: 'goal.color.low', intensity: 2,
    text: 'Nothing fancy. Low shot, and it finds a way in.' },

  { id: 'save.big.1', speaker: 'pbp', moment: 'save.big', intensity: 2,
    text: 'Big save, {name}!', bare: 'Big save!', nameStyle: 'excited' },
  { id: 'save.big.2', speaker: 'pbp', moment: 'save.big', intensity: 2,
    text: '{name}! And he says no!', bare: 'And the goalie says no!', nameStyle: 'excited' },
  { id: 'save.robbery.1', speaker: 'pbp', moment: 'save.robbery', intensity: 3,
    text: 'Oh, what a save by {name}!', bare: 'Oh, what a save!', nameStyle: 'excited' },
  { id: 'save.robbery.2', speaker: 'pbp', moment: 'save.robbery', intensity: 3,
    text: 'Robbed! Absolutely robbed by {name}!', bare: 'Robbed! Absolutely robbed!', nameStyle: 'excited' },
  { id: 'save.color.1', speaker: 'color', moment: 'save.color', intensity: 2,
    text: 'He had no business getting across for that one.' },
  { id: 'save.color.2', speaker: 'color', moment: 'save.color', intensity: 2,
    text: 'That is a goal ninety nine times out of a hundred.' },

  { id: 'penalty.1', speaker: 'pbp', moment: 'penalty', intensity: 1,
    text: '{name}. He heads to the box.', bare: 'And he heads to the box.', nameStyle: 'neutral' },
  { id: 'penalty.2', speaker: 'pbp', moment: 'penalty', intensity: 1,
    text: 'The arm goes up, and that is a penalty on {name}.', bare: 'The arm goes up, and that is a penalty.', nameStyle: 'neutral' },

  { id: 'fight.1', speaker: 'pbp', moment: 'fight', intensity: 3,
    text: 'And the gloves are off!' },
  { id: 'fight.2', speaker: 'pbp', moment: 'fight', intensity: 3,
    text: 'They drop them, and here we go!' },

  // a man hurt: quiet, what can be seen and nothing about how bad it is
  { id: 'injury.down.1', speaker: 'pbp', moment: 'injury.down', intensity: 1,
    text: 'Play is stopped. Down on the ice is {name}.', bare: 'Play is stopped, and there is a man down.', nameStyle: 'neutral' },
  { id: 'injury.down.2', speaker: 'pbp', moment: 'injury.down', intensity: 1,
    text: '{name} is down, and the whistle goes.', bare: 'He is down, and the whistle goes.', nameStyle: 'neutral' },
  { id: 'injury.off.1', speaker: 'pbp', moment: 'injury.off', intensity: 1,
    text: 'He is up, and the players tap their sticks.' },
  { id: 'injury.off.2', speaker: 'color', moment: 'injury.off', intensity: 1,
    text: 'Good to see him on his skates.' },

  { id: 'hit.big.1', speaker: 'color', moment: 'hit.big', intensity: 1,
    text: 'Oh, he felt that one.' },
  { id: 'hit.big.2', speaker: 'pbp', moment: 'hit.big', intensity: 1,
    text: 'Big hit along the wall!' },

  { id: 'periodEnd.1', speaker: 'pbp', moment: 'periodEnd', intensity: 1,
    text: 'And there is the horn to end the period.' },
  { id: 'periodEnd.2', speaker: 'pbp', moment: 'periodEnd', intensity: 1,
    text: 'That will do it for the period.' },

  { id: 'gameEnd.1', speaker: 'pbp', moment: 'gameEnd', intensity: 2,
    text: 'And that is the final horn.' },
  { id: 'gameEnd.2', speaker: 'pbp', moment: 'gameEnd', intensity: 2,
    text: 'It is over. Handshakes at the benches.' },
  { id: 'gameEnd.close.1', speaker: 'pbp', moment: 'gameEnd.close', intensity: 3,
    text: 'They hang on! That is the final horn!' },
]

/** Lines for a moment, in authored order. */
export function linesFor(moment: BoothMoment): BoothLine[] {
  return BOOTH_LINES.filter((l) => l.moment === moment)
}

/** Where the name sits in a line ('lead' | 'tail'), or null when there's none. */
export function nameSlotPosition(text: string): 'lead' | 'tail' | null {
  if (!text.includes('{name}')) return null
  if (text.startsWith('{name}')) return 'lead'
  // tail: '{name}' followed only by terminal punctuation.
  if (/\{name\}[.!?]*$/.test(text)) return 'tail'
  return null
}

/**
 * The stem that is stitched to the name clip — the line with the slot (and the
 * punctuation that belonged to the name) removed. "{name} shoots, and scores!"
 * → "shoots, and scores!"; "Big save, {name}!" → "Big save,".
 */
export function stemText(line: BoothLine): string {
  const pos = nameSlotPosition(line.text)
  if (pos === 'lead') return line.text.replace(/^\{name\}[,.!?]?\s*/, '').trim()
  if (pos === 'tail') return line.text.replace(/\s*\{name\}[.!?]*$/, '').trim()
  return line.text
}
