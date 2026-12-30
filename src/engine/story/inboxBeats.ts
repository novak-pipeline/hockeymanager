/**
 * Authored pools for the inbox's recurring beats — the lines the GM reads
 * dozens of times a season: the result mail, individual nights, injuries and
 * returns, delegated meetings, the scouting digest, report cards, ceiling
 * re-reads, anniversaries, ironman games.
 *
 * Written against a measured complaint (docs/WRITING-PASS-2026-09.md): one
 * headline per trigger, fired 10–60 times a season, read like a form letter.
 *
 * House rules, all of them learned the hard way (docs/WRITING-PASS-2026-08-26.md):
 *  - Every frequent trigger has 8+ variants at its BASE specificity, and every
 *    conditioned bucket that fires often is at least three deep (the dominance
 *    trap: under most-specific-wins, a lone conditioned line wins every time).
 *  - A headline carries its content. "Weekly scouting digest" tells the GM
 *    nothing; "Scouts flag Parekh and Cowan" tells him whether to open it.
 *  - Say what a beat writer would say. Numbers where a writer would use them,
 *    words where he would not. No stacked adjectives, no "the room" as a
 *    reflex, no sentence that only sounds like something.
 *
 * Selection goes through writeBeat (beatWriter.ts): most-specific, no-repeat
 * ledger, LRU when a pool runs dry. Pure data — no engine imports.
 */
import { DAY_TO_DAY_MAX } from './injuryTime'
import type { ContentVariant } from './contentEngine'
import { INJURY_NOUN_BY_DESCRIPTION } from '@engine/league/condition'

/* ═══════════════════════ the result mail: team stories ═══════════════════════
 * ctx:   kind ('comeback'|'blownLead'|'goalieRobbery'|'goalieShelled'),
 *        ot (bool — decided past regulation), playoff (bool), deficit, lead
 * slots: {us} {opp} {score} {deficit} {lead} {goalie} {saves} {shotsAgainst}. {us}/{opp} carry their article
 * ("the Boston Bruins", prose.theClub): never write "the {opp}".
 *        {goalsAgainst} {oppShots}
 * Headline only; the body is the scoreline plus the match write-up.
 */
export const GAME_STORY_POOL: ContentVariant[] = [
  /* ── comebacks ── */
  { id: 'gs.cb.a', conditions: { kind: 'comeback' }, text: `Down {deficit}, back to win it: {score} over {opp}` },
  { id: 'gs.cb.b', conditions: { kind: 'comeback' }, text: `Rally past {opp} after falling behind by {deficit}` },
  { id: 'gs.cb.c', conditions: { kind: 'comeback' }, text: `{us} climb out of a {deficit}-goal hole against {opp}` },
  { id: 'gs.cb.d', conditions: { kind: 'comeback' }, text: `From {deficit} down to a {score} win` },
  { id: 'gs.cb.e', conditions: { kind: 'comeback' }, text: `{opp} let a {deficit}-goal lead get away` },
  { id: 'gs.cb.f', conditions: { kind: 'comeback' }, text: `Comeback win over {opp}, {score}` },
  { id: 'gs.cb.g', conditions: { kind: 'comeback' }, text: `Nobody left early: {us} erase {deficit}-goal deficit` },
  { id: 'gs.cb.h', conditions: { kind: 'comeback' }, text: `Two points from nowhere against {opp}` },
  { id: 'gs.cb.i', conditions: { kind: 'comeback' }, text: `Trailing {opp} by {deficit}, then not` },
  { id: 'gs.cb.ot.a', conditions: { kind: 'comeback', ot: true }, text: `Down {deficit}, won in overtime: {score} over {opp}` },
  { id: 'gs.cb.ot.b', conditions: { kind: 'comeback', ot: true }, text: `Rally forces extra time, and {us} take the extra point` },
  { id: 'gs.cb.ot.c', conditions: { kind: 'comeback', ot: true }, text: `{deficit}-goal deficit, overtime winner, {score}` },
  { id: 'gs.cb.big.a', conditions: { kind: 'comeback', minDeficit: 3 }, text: `Three down against {opp} and still won it` },
  { id: 'gs.cb.big.b', conditions: { kind: 'comeback', minDeficit: 3 }, text: `The comeback of the season so far: {score} over {opp}` },
  { id: 'gs.cb.big.c', conditions: { kind: 'comeback', minDeficit: 3 }, text: `{us} spot {opp} a {deficit}-goal lead and win anyway` },
  { id: 'gs.cb.po.a', conditions: { kind: 'comeback', playoff: true }, text: `Playoff comeback: {us} recover from {deficit} down to beat {opp}` },
  { id: 'gs.cb.po.b', conditions: { kind: 'comeback', playoff: true }, text: `Down {deficit} in a playoff game, and they came back` },
  { id: 'gs.cb.po.c', conditions: { kind: 'comeback', playoff: true }, text: `Playoff rally stuns {opp}, {score}` },

  /* ── collapses ── */
  { id: 'gs.bl.a', conditions: { kind: 'blownLead' }, text: `{lead}-goal lead gone in {score} loss to {opp}` },
  { id: 'gs.bl.b', conditions: { kind: 'blownLead' }, text: `{opp} come back from {lead} down to win` },
  { id: 'gs.bl.c', conditions: { kind: 'blownLead' }, text: `Up {lead}, beaten {score}` },
  { id: 'gs.bl.d', conditions: { kind: 'blownLead' }, text: `The one that got away: {score} to {opp}` },
  { id: 'gs.bl.e', conditions: { kind: 'blownLead' }, text: `A {lead}-goal cushion wasn't enough against {opp}` },
  { id: 'gs.bl.f', conditions: { kind: 'blownLead' }, text: `{us} let {opp} off the hook` },
  { id: 'gs.bl.g', conditions: { kind: 'blownLead' }, text: `Lead squandered, points gone: {score} loss to {opp}` },
  { id: 'gs.bl.h', conditions: { kind: 'blownLead' }, text: `How did that get away? {opp} win {score}` },
  { id: 'gs.bl.i', conditions: { kind: 'blownLead' }, text: `{opp} rally from {lead} behind` },
  { id: 'gs.bl.ot.a', conditions: { kind: 'blownLead', ot: true }, text: `{lead}-goal lead gone, then the extra point with it` },
  { id: 'gs.bl.ot.b', conditions: { kind: 'blownLead', ot: true }, text: `A point salvaged from a game they led by {lead}` },
  { id: 'gs.bl.ot.c', conditions: { kind: 'blownLead', ot: true }, text: `Led by {lead}, lost in extra time to {opp}` },
  { id: 'gs.bl.big.a', conditions: { kind: 'blownLead', minLead: 3 }, text: `Lost after leading by {lead}` },
  { id: 'gs.bl.big.b', conditions: { kind: 'blownLead', minLead: 3 }, text: `{opp} erase a {lead}-goal deficit to stun {us}` },
  { id: 'gs.bl.big.c', conditions: { kind: 'blownLead', minLead: 3 }, text: `Up {lead} and lost: the night everything unravelled` },
  { id: 'gs.bl.po.a', conditions: { kind: 'blownLead', playoff: true }, text: `A {lead}-goal playoff lead gets away against {opp}` },
  { id: 'gs.bl.po.b', conditions: { kind: 'blownLead', playoff: true }, text: `{opp} steal a playoff game they trailed by {lead}` },
  { id: 'gs.bl.po.c', conditions: { kind: 'blownLead', playoff: true }, text: `{us} blow a {lead}-goal playoff lead` },

  /* ── the goalie steals one ── */
  { id: 'gs.gr.a', conditions: { kind: 'goalieRobbery' }, text: `{goalie} makes {saves} saves in {score} win over {opp}` },
  { id: 'gs.gr.b', conditions: { kind: 'goalieRobbery' }, text: `Outshot, not outscored: {goalie} holds off {opp}` },
  { id: 'gs.gr.c', conditions: { kind: 'goalieRobbery' }, text: `{goalie} steals two points from {opp}` },
  { id: 'gs.gr.d', conditions: { kind: 'goalieRobbery' }, text: `{saves} saves, and {goalie} gets the win` },
  { id: 'gs.gr.e', conditions: { kind: 'goalieRobbery' }, text: `{opp} pepper {goalie} and come up short` },
  { id: 'gs.gr.f', conditions: { kind: 'goalieRobbery' }, text: `A goalie's win: {goalie} stops {saves} of {shotsAgainst}` },
  { id: 'gs.gr.g', conditions: { kind: 'goalieRobbery' }, text: `{goalie} the difference in {score} win` },
  { id: 'gs.gr.h', conditions: { kind: 'goalieRobbery' }, text: `{oppShots} shots, not enough: {goalie} frustrates {opp}` },
  { id: 'gs.gr.po.a', conditions: { kind: 'goalieRobbery', playoff: true }, text: `{goalie} stands tall in playoff win over {opp}` },
  { id: 'gs.gr.po.b', conditions: { kind: 'goalieRobbery', playoff: true }, text: `{saves} playoff saves from {goalie}` },
  { id: 'gs.gr.po.c', conditions: { kind: 'goalieRobbery', playoff: true }, text: `{goalie} wins a playoff game nearly on his own` },

  /* ── a hard night in net ──
   * Mixes goalie-framed and team-framed lines on purpose: when a club gives up
   * six, a real writer blames the goalie about half the time. */
  { id: 'gs.gs.a', conditions: { kind: 'goalieShelled' }, text: `{opp} put {goalsAgainst} past {goalie}` },
  { id: 'gs.gs.b', conditions: { kind: 'goalieShelled' }, text: `Long night in net for {goalie} in {score} loss` },
  { id: 'gs.gs.c', conditions: { kind: 'goalieShelled' }, text: `{opp} run away with it, {score}` },
  { id: 'gs.gs.d', conditions: { kind: 'goalieShelled' }, text: `Blown out by {opp}: {score}` },
  { id: 'gs.gs.e', conditions: { kind: 'goalieShelled' }, text: `{goalsAgainst} goals against, and no answers` },
  { id: 'gs.gs.f', conditions: { kind: 'goalieShelled' }, text: `{goalie} left exposed as {opp} win {score}` },
  { id: 'gs.gs.g', conditions: { kind: 'goalieShelled' }, text: `{opp} score at will in {score} rout` },
  { id: 'gs.gs.h', conditions: { kind: 'goalieShelled' }, text: `One to forget: {score} to {opp}` },
  { id: 'gs.gs.i', conditions: { kind: 'goalieShelled' }, text: `Nothing stopped {opp} tonight — {goalsAgainst} goals on {shotsAgainst} shots` },
  { id: 'gs.gs.po.a', conditions: { kind: 'goalieShelled', playoff: true }, text: `{opp} rout {us} in playoff game, {score}` },
  { id: 'gs.gs.po.b', conditions: { kind: 'goalieShelled', playoff: true }, text: `A playoff beating: {goalsAgainst} past {goalie}` },
  { id: 'gs.gs.po.c', conditions: { kind: 'goalieShelled', playoff: true }, text: `Series pressure after a {score} hammering` },
]

/* ═══════════════════════ one man's night ═══════════════════════
 * ctx:   kind ('hatTrick'|'bigNight'|'shutout'), won, minGoals (via goals), playoff,
 *        setup (assists ≥ 3 and no goals)
 * slots: {name} {namePoss} {opp} {score} {goals} {assists} {pts} {saves} {shotsAgainst}
 */
export const PLAYER_NIGHT_POOL: ContentVariant[] = [
  /* ── hat tricks, in a win ── */
  { id: 'pn.ht.a', conditions: { kind: 'hatTrick', won: true }, text: `Hat trick for {name} in {score} win over {opp}`,
    text2: `Three goals for {name}, and {opp} spent the night trying to find him.` },
  { id: 'pn.ht.b', conditions: { kind: 'hatTrick', won: true }, text: `{name} scores three as {opp} fall {score}`,
    text2: `Three goals for {name}, and {opp} never found a way to take him out of the game.` },
  { id: 'pn.ht.c', conditions: { kind: 'hatTrick', won: true }, text: `{namePoss} three-goal night sinks {opp}`,
    text2: `{name} had a hat trick by the end of the night, and {opp} spent most of it trying to work out where he was going to be next.` },
  { id: 'pn.ht.d', conditions: { kind: 'hatTrick', won: true }, text: `Three for {name}`,
    text2: `{name} completed his hat trick against {opp}. Hard to ask for more from one player.` },
  { id: 'pn.ht.e', conditions: { kind: 'hatTrick', won: true }, text: `{name} does it all against {opp}`,
    text2: `A hat trick from {name} in a {score} win. He was the best player on the ice and it wasn't close.` },
  { id: 'pn.ht.f', conditions: { kind: 'hatTrick', won: true }, text: `{name} completes the hat trick`,
    text2: `{name} found the net three times against {opp}. The hats came down; the two points went in the bank.` },
  { id: 'pn.ht.g', conditions: { kind: 'hatTrick', won: true }, text: `{namePoss} hat trick carries {score} win`,
    text2: `Three goals from {name}, and {opp} had no answer for any of them.` },
  { id: 'pn.ht.h', conditions: { kind: 'hatTrick', won: true }, text: `{name} torches {opp} for three`,
    text2: `{name} scored three against {opp}. Their goalie will not enjoy the video session.` },
  /* ── hat tricks, wasted ── */
  { id: 'pn.htl.a', conditions: { kind: 'hatTrick', won: false }, text: `{name} scores three, and it still isn't enough`,
    text2: `A hat trick from {name}, and a loss anyway. {score} to {opp}.` },
  { id: 'pn.htl.b', conditions: { kind: 'hatTrick', won: false }, text: `Hat trick wasted as {opp} win {score}`,
    text2: `{name} scored three. It was not enough, and {opp} took the win.` },
  { id: 'pn.htl.c', conditions: { kind: 'hatTrick', won: false }, text: `{namePoss} three goals come in a losing effort`,
    text2: `It will be a strange hat trick for {name} to remember: three goals and a loss, {score} to {opp}.` },
  /* ── four or more ── */
  { id: 'pn.four.a', conditions: { kind: 'hatTrick', minGoals: 4, four: true }, text: `{name} fills the net`,
    text2: `{name} scored {goals} against {opp}.` },
  { id: 'pn.four.b', conditions: { kind: 'hatTrick', minGoals: 4, four: true }, text: `{name} scores {goals} against {opp}`,
    text2: `{goals} goals in one night for {name}. {opp} had no answer for him.` },
  { id: 'pn.four.c', conditions: { kind: 'hatTrick', minGoals: 4, four: true }, text: `{goals} goals, one night: {name} runs riot`,
    text2: `{goals} goals for {name} in one night. That does not happen often.` },

  /* ── big points nights ── */
  { id: 'pn.bn.a', conditions: { kind: 'bigNight' }, text: `{pts}-point night for {name}`,
    text2: `{name} had {goals} goals and {assists} assists against {opp}.` },
  { id: 'pn.bn.b', conditions: { kind: 'bigNight' }, text: `{name} in on {pts} goals against {opp}`,
    text2: `{name} finished {goals}G, {assists}A — involved in almost everything that went right.` },
  { id: 'pn.bn.c', conditions: { kind: 'bigNight' }, text: `{name} fills the scoresheet`,
    text2: `{pts} points for {name} against {opp}: {goals} goals, {assists} assists.` },
  { id: 'pn.bn.d', conditions: { kind: 'bigNight' }, text: `{namePoss} {pts} points lead the way`,
    text2: `A {pts}-point night from {name}, who was on the ice for most of the damage against {opp}.` },
  { id: 'pn.bn.e', conditions: { kind: 'bigNight' }, text: `{name} runs the show against {opp}`,
    text2: `{goals} goals and {assists} assists for {name}. {opp} could not find anyone to match up with him.` },
  { id: 'pn.bn.f', conditions: { kind: 'bigNight' }, text: `{name}: {goals}G, {assists}A`,
    text2: `The box score says {pts} points for {name}, and it undersells how much of the game went through him.` },
  { id: 'pn.bn.g', conditions: { kind: 'bigNight' }, text: `Big night for {name} as {opp} are handled`,
    text2: `{name} had {pts} points. When he plays like that the top of the lineup looks very different.` },
  { id: 'pn.bn.h', conditions: { kind: 'bigNight' }, text: `{name} has {pts} points in one game`,
    text2: `{name} was in on {pts} goals against {opp} — {goals} of his own, {assists} set up.` },
  { id: 'pn.bnl.a', conditions: { kind: 'bigNight', won: false }, text: `{pts} points for {name} in a loss`,
    text2: `{name} had {goals} goals and {assists} assists and still went home with a loss. {score} to {opp}.` },
  { id: 'pn.bnl.b', conditions: { kind: 'bigNight', won: false }, text: `{namePoss} big night ends in a loss`,
    text2: `{pts} points from {name} were not enough. {opp} won it {score}.` },
  { id: 'pn.bnl.c', conditions: { kind: 'bigNight', won: false }, text: `{name} does his part in {score} defeat`,
    text2: `{name} was in on {pts} goals. The problem was at the other end of the ice.` },
  { id: 'pn.set.a', conditions: { kind: 'bigNight', setup: true }, text: `{name} sets up {assists} goals against {opp}`,
    text2: `{name} finished with {assists} assists.` },
  { id: 'pn.set.b', conditions: { kind: 'bigNight', setup: true }, text: `{assists} assists for {name}`,
    text2: `{name} made {assists} goals against {opp} without scoring one himself.` },
  { id: 'pn.set.c', conditions: { kind: 'bigNight', setup: true }, text: `{name} the provider against {opp}`,
    text2: `{assists} assists from {name}, who kept finding the open man all night.` },

  /* ── shutouts ── */
  { id: 'pn.so.a', conditions: { kind: 'shutout' }, text: `{name} blanks {opp}`,
    text2: `{saves} saves, no goals against. {opp} never solved {name}.` },
  { id: 'pn.so.b', conditions: { kind: 'shutout' }, text: `Shutout for {name}: {saves} saves against {opp}`,
    text2: `{name} stopped all {saves} shots he faced for the shutout.` },
  { id: 'pn.so.c', conditions: { kind: 'shutout' }, text: `{name} stops all {saves}`,
    text2: `A shutout for {name}. {opp} had their looks and he had an answer for every one.` },
  { id: 'pn.so.d', conditions: { kind: 'shutout' }, text: `{name} perfect in {score} win`,
    text2: `{saves} shots, {saves} saves. {name} earned his zero against {opp}.` },
  { id: 'pn.so.e', conditions: { kind: 'shutout' }, text: `Zero for {opp}`,
    text2: `{name} made {saves} saves and {opp} never got on the board.` },
  { id: 'pn.so.f', conditions: { kind: 'shutout' }, text: `{name} shuts the door on {opp}`,
    text2: `{name} stopped every shot he faced. {saves} saves, shutout.` },
  { id: 'pn.so.g', conditions: { kind: 'shutout' }, text: `A {saves}-save shutout for {name}`,
    text2: `{name} kept {opp} off the board in a {score} win.` },
  { id: 'pn.so.h', conditions: { kind: 'shutout' }, text: `{name} earns the shutout`,
    text2: `No goals allowed on {saves} shots. {name} gets the zero against {opp}.` },
  { id: 'pn.sob.a', conditions: { kind: 'shutout', minSaves: 35 }, text: `{name} stops all {saves} in a shutout`,
    text2: `{saves} saves and a shutout for {name}. {opp} had plenty of the puck and nothing to show for it.` },
  { id: 'pn.sob.b', conditions: { kind: 'shutout', minSaves: 35 }, text: `{saves} saves, zero goals: {name} stonewalls {opp}`,
    text2: `{opp} threw {saves} shots at {name}. He had an answer for all of them.` },
  { id: 'pn.sob.c', conditions: { kind: 'shutout', minSaves: 35 }, text: `{name} withstands {saves} shots for the shutout`,
    text2: `A busy night, and a clean one. {name} stopped {saves} against {opp}.` },
]

/* ═══════════════════════ injuries ═══════════════════════
 * ctx:   band (days out: 'dtd' ≤3, 'short' ≤12, 'weeks' ≤28, 'long' beyond), inGame (bool)
 * slots: {name} {time} (injuryTime.ts: "about ten days") {injury} {area} ('upper-body'/'lower-body'/…) {opp}
 */
export const INJURY_POOL: ContentVariant[] = [
  { id: 'inj.dtd.a', conditions: { band: 'dtd' }, text: `{name} day-to-day`, text2: `{name} has {injury} and should miss {time}. Nothing the staff are worried about.` },
  { id: 'inj.dtd.b', conditions: { band: 'dtd' }, text: `{name} to miss {time}`, text2: `{name} is dealing with {injury}. Expect him back in {time}.` },
  { id: 'inj.dtd.c', conditions: { band: 'dtd' }, text: `{name} sits with {area}`, text2: `{name} is out {time} with {injury}. The trainers do not expect it to linger.` },
  { id: 'inj.dtd.d', conditions: { band: 'dtd' }, text: `Short absence for {name}`, text2: `{injury} will keep {name} out {time}.` },
  { id: 'inj.short.a', conditions: { band: 'short' }, text: `{name} out {time}`, text2: `{name} has {injury}. He will not dress until the medical staff clear him.` },
  { id: 'inj.short.b', conditions: { band: 'short' }, text: `{name} sidelined with {area}`, text2: `{name} is out with {injury} and is expected to miss {time}.` },
  { id: 'inj.short.c', conditions: { band: 'short' }, text: `{name} expected to miss {time}`, text2: `It is {injury}. The medical staff will look at {name} again before he skates with the group.` },
  { id: 'inj.short.d', conditions: { band: 'short' }, text: `{name} out with {area}`, text2: `{name} has {injury}; the estimate is {time}.` },
  { id: 'inj.weeks.a', conditions: { band: 'weeks' }, text: `{name} out {time}`, text2: `{name} has {injury}. The club has told the coaches to plan without him until then.` },
  { id: 'inj.weeks.b', conditions: { band: 'weeks' }, text: `Blow for the lineup: {name} out {time}`, text2: `{name} went down with {injury}. Somebody has to move up and take his spot.` },
  { id: 'inj.weeks.c', conditions: { band: 'weeks' }, text: `{name} faces {time} out`, text2: `{injury} for {name}. Someone else takes his minutes until he is back.` },
  { id: 'inj.weeks.d', conditions: { band: 'weeks' }, text: `{area} sidelines {name} for weeks`, text2: `{name} is out with {injury}. The timeline is {time}.` },
  { id: 'inj.long.a', conditions: { band: 'long' }, text: `{name} out long-term`, text2: `{name} has {injury} and is expected to miss {time}.` },
  { id: 'inj.long.b', conditions: { band: 'long' }, text: `Serious injury for {name}`, text2: `{name} will miss {time} with {injury}. The lineup has to be built without him for now.` },
  { id: 'inj.long.c', conditions: { band: 'long' }, text: `{name} faces a long road back`, text2: `{injury}, and {time} on the sidelines for {name}.` },
  { id: 'inj.long.d', conditions: { band: 'long' }, text: `{name} lost for {time}`, text2: `{name} has {injury}, and the medical staff will not rush it.` },
  /* went down during the game — the headline says so */
  { id: 'inj.ig.a', conditions: { inGame: true }, text: `{name} hurt against {opp}, out {time}`, text2: `{name} left the game and did not return. The diagnosis is {injury}.` },
  { id: 'inj.ig.b', conditions: { inGame: true }, text: `{name} leaves game with {area}`, text2: `{name} went down the tunnel and did not come back. It is {injury}; he is out {time}.` },
  { id: 'inj.ig.c', conditions: { inGame: true }, text: `{name} did not finish the game`, text2: `{name} came off hurt against {opp}. The diagnosis is {injury}, and the estimate is {time}.` },
]

/** Turn the engine's injury description into words that sit in a sentence.
 *  The raw strings are notes ("blocked a shot — bruised foot", "tweaked his
 *  back", "flu"): put straight after "a" they produced "suffered a flu" and
 *  "suffered a tweaked his back". */
const INJURY_NOUNS: Record<string, string> = {
  // Descriptions written before 2026-12-22 (still in older saves); the model's
  // current ones, graded where it matters, follow and win on a shared key.
  'blocked a shot — bruised foot': 'a bruised foot from a blocked shot',
  'knee-on-knee collision — sprained MCL': 'a sprained MCL from a knee-on-knee hit',
  'caught a rut — sprained ankle': 'a sprained ankle',
  'groin strain on a stretch save': 'a groin strain',
  'hip pointer after a hit': 'a hip pointer',
  'tweaked a knee on an awkward fall': 'a knee injury',
  'charley horse from a slash': 'a charley horse',
  'lower-body injury': 'a lower-body injury',
  'separated shoulder on a hit': 'a separated shoulder',
  'broken finger blocking a shot': 'a broken finger',
  'wrist injury after a slash': 'a wrist injury',
  'hand injury in a fight': 'a hand injury',
  'bruised ribs from a hit': 'bruised ribs',
  'tweaked his back': 'a back injury',
  'upper-body injury': 'an upper-body injury',
  flu: 'the flu',
  'a virus': 'a virus',
  'food poisoning': 'food poisoning',
  illness: 'an illness',
  'concussion after a blindside hit': 'a concussion',
  'concussion protocol following a fight': 'a concussion',
  'concussion from a hit to the head': 'a concussion',
  concussion: 'a concussion',
  ...INJURY_NOUN_BY_DESCRIPTION,
}

export function injuryNoun(description: string): string {
  const known = INJURY_NOUNS[description]
  if (known) return known
  const d = description.trim()
  if (/^(a|an|the)\s/i.test(d)) return d
  return /^[aeiou]/i.test(d) ? `an ${d}` : `a ${d}`
}

/** What a club says publicly: body region, not diagnosis. */
export function injuryArea(kind: string): string {
  return kind === 'upperBody' ? 'upper-body injury' : kind === 'lowerBody' ? 'lower-body injury' : kind === 'concussion' ? 'head injury' : 'illness'
}

/** Calendar days out → the pool's band. */
export function injuryBand(days: number): 'dtd' | 'short' | 'weeks' | 'long' {
  return days <= DAY_TO_DAY_MAX ? 'dtd' : days <= 12 ? 'short' : days <= 28 ? 'weeks' : 'long'
}

/** The Scouting screen's projection chip ("Top-six F", "#1 D", "1B / Tandem")
 *  in the words a scout would say out loud. A UI label is not prose. */
export function roleInWords(short: string): string {
  const MAP: Record<string, string> = {
    'Franchise G': 'a franchise goalie',
    Starter: 'a starting goalie',
    '1B / Tandem': 'a 1B goalie',
    Backup: 'a backup goalie',
    'AHL G': 'a farm goalie',
    'Farm G': 'a farm goalie',
    '#1 D': 'a No. 1 defenceman',
    'Top-pair D': 'a top-pair defenceman',
    '2nd-pair D': 'a second-pair defenceman',
    '3rd-pair D': 'a third-pair defenceman',
    'Depth D': 'a depth defenceman',
    'AHL D': 'a farm defenceman',
    'Farm D': 'a farm defenceman',
    'Franchise F': 'a franchise forward',
    'First-line F': 'a first-line forward',
    'Top-six F': 'a top-six forward',
    'Middle-six F': 'a middle-six forward',
    'Bottom-six F': 'a bottom-six forward',
    'AHL F': 'a farm forward',
    'Farm F': 'a farm forward',
  }
  return MAP[short] ?? `a ${short.toLowerCase()}`
}

/* ═══════════════════════ back from injury ═══════════════════════
 * ctx: rusty (bool — expect games to shake it off), long (bool — out 8+)
 * slots: {name} {rust}
 */
export const RETURN_POOL: ContentVariant[] = [
  { id: 'ret.a', text: `{name} cleared to play`, text2: `{name} has been cleared and is available again.` },
  { id: 'ret.b', text: `{name} back in the lineup`, text2: `{name} is healthy and ready to go.` },
  { id: 'ret.c', text: `{name} returns from injury`, text2: `The medical staff have signed off on {name}. He is available tonight.` },
  { id: 'ret.d', text: `{name} good to go`, text2: `{name} is off the injury report.` },
  { id: 'ret.r.a', conditions: { rusty: true }, text: `{name} back, and a little rusty`, text2: `{name} is cleared. After that much time off, expect about {rust} before he looks like himself.` },
  { id: 'ret.r.b', conditions: { rusty: true }, text: `{name} returns, rust and all`, text2: `{name} is available again. The staff think it will take {rust} to get his timing back.` },
  { id: 'ret.r.c', conditions: { rusty: true }, text: `{name} cleared to play`, text2: `{name} has been given the all-clear. He has not played in a while — give him {rust}.` },
  { id: 'ret.r.d', conditions: { rusty: true }, text: `Welcome back, {name}`, text2: `{name} is healthy. Match fitness is another matter: figure {rust} before he is at full speed.` },
]

/* ═══════════════════════ the AGM's call-up note ═══════════════════════
 * One short mail for a run of injury call-ups, built a sentence per move. Every
 * pool's conditions cover its whole population, so no sibling dominates.
 * CALLUP_UP_POOL   ctx: cover (bool: a named injured man)
 *                  slots: {up} {for} {forPoss} {farm} {pos} {agm}
 * CALLUP_DOWN_POOL ctx: back (bool: the man he covered for is healthy again)
 *                  slots: {down} {back} {farm}
 * CALLUP_STAYS_POOL slots: {name} {back} (he needs waivers, so it is the GM's call)
 * CALLUP_CAP_POOL  slots: {over} (the call-up left the club over the ceiling)
 * CALLUP_HEAD_POOL ctx: shape ('cover'|'up'|'down'|'many')
 *                  slots: {up} {for} {down} {farm} {summary} {agm}
 */
export const CALLUP_UP_POOL: ContentVariant[] = [
  { id: 'cu.up.c.a', conditions: { cover: true }, text: `{up} is up from {farm} to cover for {for}.` },
  { id: 'cu.up.c.b', conditions: { cover: true }, text: `{for} can't go, so {agm} brought {up} up from {farm}.` },
  { id: 'cu.up.c.c', conditions: { cover: true }, text: `Called up {up} from {farm} with {for} out.` },
  { id: 'cu.up.c.d', conditions: { cover: true }, text: `{up} got the call from {farm}. He takes {forPoss} spot.` },
  { id: 'cu.up.c.e', conditions: { cover: true }, text: `With {for} hurt, {up} comes up from {farm}.` },
  { id: 'cu.up.c.f', conditions: { cover: true }, text: `{farm} is sending us {up} for {forPoss} spot.` },
  { id: 'cu.up.n.a', conditions: { cover: false }, text: `We were a {pos} short, so {up} is up from {farm}.` },
  { id: 'cu.up.n.b', conditions: { cover: false }, text: `Called up {up} from {farm}. We needed a healthy {pos}.` },
  { id: 'cu.up.n.c', conditions: { cover: false }, text: `{up} got the call from {farm} to fill the hole at {pos}.` },
  { id: 'cu.up.n.d', conditions: { cover: false }, text: `Short a {pos} for the next game, so {agm} brought {up} up from {farm}.` },
]

export const CALLUP_DOWN_POOL: ContentVariant[] = [
  { id: 'cu.dn.b.a', conditions: { back: true }, text: `{down} went back to {farm} now that {back} is healthy.` },
  { id: 'cu.dn.b.b', conditions: { back: true }, text: `{back} is cleared, so {down} is back with {farm}.` },
  { id: 'cu.dn.b.c', conditions: { back: true }, text: `With {back} back, {down} returns to {farm}.` },
  { id: 'cu.dn.b.d', conditions: { back: true }, text: `{down} is headed back to {farm}. {back} is good to go.` },
  { id: 'cu.dn.n.a', conditions: { back: false }, text: `{down} is back with {farm}. We have the bodies again.` },
  { id: 'cu.dn.n.b', conditions: { back: false }, text: `{down} went down to {farm}. We're healthy enough without him.` },
  { id: 'cu.dn.n.c', conditions: { back: false }, text: `Sent {down} back to {farm}. We've got the numbers up here.` },
]

export const CALLUP_STAYS_POOL: ContentVariant[] = [
  { id: 'cu.st.a', text: `{back} is healthy, but {name} would need waivers to go down. He stays until you say otherwise.` },
  { id: 'cu.st.b', text: `{name} stays up for now. Sending him back with {back} healthy means waivers, and that's your call.` },
  { id: 'cu.st.c', text: `{back} is fit again. {name} has to clear waivers to go down, so he's yours to decide on.` },
]

export const CALLUP_CAP_POOL: ContentVariant[] = [
  { id: 'cu.cap.a', text: `We're {over} over the cap after the moves.` },
  { id: 'cu.cap.b', text: `We're {over} over the cap with him on the roster.` },
  { id: 'cu.cap.c', text: `The cap sheet takes a hit: {over} over the ceiling for now.` },
]

export const CALLUP_HEAD_POOL: ContentVariant[] = [
  { id: 'cu.h.c.a', conditions: { shape: 'cover' }, text: `{up} called up for {for}` },
  { id: 'cu.h.c.b', conditions: { shape: 'cover' }, text: `{for} out, {up} in` },
  { id: 'cu.h.c.c', conditions: { shape: 'cover' }, text: `Call-up: {up} for {for}` },
  { id: 'cu.h.u.a', conditions: { shape: 'up' }, text: `{up} called up from {farm}` },
  { id: 'cu.h.u.b', conditions: { shape: 'up' }, text: `{up} up from {farm}` },
  { id: 'cu.h.u.c', conditions: { shape: 'up' }, text: `Call-up: {up}` },
  { id: 'cu.h.d.a', conditions: { shape: 'down' }, text: `{down} back to {farm}` },
  { id: 'cu.h.d.b', conditions: { shape: 'down' }, text: `{down} sent down` },
  { id: 'cu.h.d.c', conditions: { shape: 'down' }, text: `{down} returns to {farm}` },
  { id: 'cu.h.s.a', conditions: { shape: 'stuck' }, text: `{agm} can't send a call-up back without waivers` },
  { id: 'cu.h.s.b', conditions: { shape: 'stuck' }, text: `{agm}: waivers stand in the way of a send-down` },
  { id: 'cu.h.s.c', conditions: { shape: 'stuck' }, text: `{agm} on a send-down: it takes waivers now` },
  { id: 'cu.h.m.a', conditions: { shape: 'many' }, text: `Roster moves: {summary}` },
  { id: 'cu.h.m.b', conditions: { shape: 'many' }, text: `{agm} on the shuttle: {summary}` },
  { id: 'cu.h.m.c', conditions: { shape: 'many' }, text: `Farm shuttle: {summary}` },
]

/* ═══════════════════════ out of bodies ═══════════════════════
 * Nobody healthy left in the whole organisation at a position: the one case a
 * man still takes two shifts, or a goalie dresses alone.
 * ctx: grp ('skater'|'G')
 * slots: {names} {pos} {farm} {agm} {verb}
 */
export const OUT_OF_BODIES_POOL: ContentVariant[] = [
  { id: 'ob.s.a', conditions: { grp: 'skater' }, text: `Short on {pos}: {names} double-shifting`, text2: `{farm} has no healthy {pos} to send us, so {names} {verb} two spots. Sign someone, make a trade, or wait for a man to heal. {agm} won't sign anyone without you.` },
  { id: 'ob.s.b', conditions: { grp: 'skater' }, text: `We have no {pos} left to call up`, text2: `{farm} has no healthy {pos} either, so {names} {verb} two spots. It stays that way until somebody heals or you add a body.` },
  { id: 'ob.s.c', conditions: { grp: 'skater' }, text: `Short on {pos}: {names} on two lines`, text2: `{agm} went through the whole organisation and {farm} has no healthy {pos} to send. If you want one before our own men heal, it takes a signing or a trade.` },
  { id: 'ob.g.a', conditions: { grp: 'G' }, text: `{farm} has no goalie left to send`, text2: `{farm} has nobody healthy in net either, so we dress short at the position until a goalie heals or you add one. {agm} won't sign anyone without you.` },
  { id: 'ob.g.b', conditions: { grp: 'G' }, text: `Short in net, and nothing at {farm}`, text2: `{agm} went through the whole organisation and there isn't a healthy goalie left at {farm}. If you want one now, it takes a signing or a trade.` },
  { id: 'ob.g.c', conditions: { grp: 'G' }, text: `Short a goalie, and none at {farm}`, text2: `There is no healthy goalie to bring up from {farm}. We play short in net until one heals or you find one.` },
]

/* ═══════════════════════ the delegated meeting ═══════════════════════
 * The headline is the first thing the staff actually did.
 * ctx: meeting ('staff'|'scout'), more (bool — more than one decision)
 * slots: {first} {n} {delegate}
 */
export const DELEGATED_MEETING_POOL: ContentVariant[] = [
  { id: 'dm.st.a', conditions: { meeting: 'staff' }, text: `Staff meeting: {first}` },
  { id: 'dm.st.b', conditions: { meeting: 'staff' }, text: `From the staff meeting — {first}` },
  { id: 'dm.st.c', conditions: { meeting: 'staff' }, text: `{delegate} ran the meeting: {first}` },
  { id: 'dm.st.d', conditions: { meeting: 'staff' }, text: `Handled in your absence: {first}` },
  { id: 'dm.st.m.a', conditions: { meeting: 'staff', more: true }, text: `Staff meeting: {first}, and {n} more` },
  { id: 'dm.st.m.b', conditions: { meeting: 'staff', more: true }, text: `{delegate} made {total} calls, starting with {first}` },
  { id: 'dm.st.m.c', conditions: { meeting: 'staff', more: true }, text: `Staff decisions: {first} (+{n})` },
  { id: 'dm.sc.a', conditions: { meeting: 'scout' }, text: `Scouting meeting: {first}` },
  { id: 'dm.sc.b', conditions: { meeting: 'scout' }, text: `{delegate} ran the scouts' meeting: {first}` },
  { id: 'dm.sc.c', conditions: { meeting: 'scout' }, text: `Recruitment call made for you: {first}` },
  { id: 'dm.sc.m.a', conditions: { meeting: 'scout', more: true }, text: `Scouting meeting: {first}, and {n} more` },
  { id: 'dm.sc.m.b', conditions: { meeting: 'scout', more: true }, text: `{delegate} settled {total} scouting items` },
  { id: 'dm.sc.m.c', conditions: { meeting: 'scout', more: true }, text: `Scouts' decisions: {first} (+{n})` },
]

/* ═══════════════════════ the weekly scouting digest ═══════════════════════
 * Only written when the week actually produced a name.
 * ctx: count (new names), star (bool — an A+ among them)
 * slots: {a} {b} {n} {rest} {total}
 */
export const SCOUT_DIGEST_POOL: ContentVariant[] = [
  { id: 'sd.one.a', conditions: { fresh: true, count: 1 }, text: `Scouts flag {a}` },
  { id: 'sd.one.b', conditions: { fresh: true, count: 1 }, text: `One new name this week: {a}` },
  { id: 'sd.one.c', conditions: { fresh: true, count: 1 }, text: `{a} added to the list` },
  { id: 'sd.one.d', conditions: { fresh: true, count: 1 }, text: `Scouting week: {a} gets a look` },
  { id: 'sd.two.a', conditions: { fresh: true, count: 2 }, text: `Scouts flag {a} and {b}` },
  { id: 'sd.two.b', conditions: { fresh: true, count: 2 }, text: `{a}, {b} added to the scouting list` },
  { id: 'sd.two.c', conditions: { fresh: true, count: 2 }, text: `Two new names: {a} and {b}` },
  { id: 'sd.many.a', conditions: { fresh: true, minCount: 3 }, text: `{a}, {b} and {rest} more flagged this week` },
  { id: 'sd.many.b', conditions: { fresh: true, minCount: 3 }, text: `Scouting week: {total} new names, led by {a}` },
  { id: 'sd.many.c', conditions: { fresh: true, minCount: 3 }, text: `{a} heads this week's {total} scouting finds` },
  { id: 'sd.many.d', conditions: { fresh: true, minCount: 3 }, text: `Busy week for the scouts: {a}, {b} and others` },
  { id: 'sd.star.a', conditions: { fresh: true, star: true }, text: `Scouts are excited about {a}` },
  { id: 'sd.star.b', conditions: { fresh: true, star: true }, text: `Top grade for {a} in this week's scouting` },
  { id: 'sd.star.c', conditions: { fresh: true, star: true }, text: `{a} is the name from the scouting trail this week` },
  // Nobody new: men already on the file whom the GM has not been told about.
  { id: 'sd.old.a', conditions: { fresh: false, count: 1 }, text: `Also worth a look: {a}` },
  { id: 'sd.old.b', conditions: { fresh: false, count: 1 }, text: `From the scouts' file: {a}` },
  { id: 'sd.old.c', conditions: { fresh: false, count: 1 }, text: `The scouts still like {a}` },
  { id: 'sd.old.d', conditions: { fresh: false, count: 2 }, text: `Also worth a look: {a} and {b}` },
  { id: 'sd.old.e', conditions: { fresh: false, count: 2 }, text: `From the scouts' file: {a} and {b}` },
  { id: 'sd.old.f', conditions: { fresh: false, count: 2 }, text: `The scouts still like {a} and {b}` },
  { id: 'sd.old.g', conditions: { fresh: false, minCount: 3 }, text: `Also worth a look: {a}, {b} and {rest} more` },
  { id: 'sd.old.h', conditions: { fresh: false, minCount: 3 }, text: `From the scouts' file: {total} names, {a} first` },
  { id: 'sd.old.i', conditions: { fresh: false, minCount: 3 }, text: `The scouts still like {a}, {b} and others` },
]

/* ═══════════════════════ a scout's full report on one player ═══════════════════════
 * ctx:   group ('F'|'D'|'G'), young (bool — 23 and under)
 * slots: {name} {pos} {age} {role} {club}
 * {role} is the scout's projection in words ("a top-six forward").
 */
/** The body's first line on a filed scout report (2026-12-20: one fixed
 *  sentence opened 118 of these in four seasons). Slots: {name} {age} {pos} {club} ("with TOR" / "unsigned"). */
export const SCOUT_FILED_OPENERS: ContentVariant[] = [
  { id: 'sfo.a', text: `Full report in on {name}, {age}, {pos}, {club}.` },
  { id: 'sfo.b', text: `Our people have seen enough of {name} to file: {pos}, {age}, {club}.` },
  { id: 'sfo.c', text: `{name} is now fully scouted: {pos}, {age}, {club}.` },
  { id: 'sfo.d', text: `Report filed on {name} ({pos}, {age}, {club}).` },
  { id: 'sfo.e', text: `The scouts have their read on {name}: {pos}, aged {age}, {club}.` },
  { id: 'sfo.f', text: `Enough viewings now to grade {name} ({age}, {pos}, {club}).` },
]

export const SCOUT_REPORT_POOL: ContentVariant[] = [
  { id: 'sr.a', text: `Scout report: {name}` },
  { id: 'sr.b', text: `Full report in on {name}` },
  { id: 'sr.c', text: `{name} ({pos}, {club}): the report` },
  { id: 'sr.d', text: `Our read on {name}: {role}` },
  { id: 'sr.e', text: `{name}, {age}, scouted in full` },
  { id: 'sr.f', text: `The scouts have seen enough of {name}` },
  { id: 'sr.g', text: `{name} projects as {role}, says the report` },
  { id: 'sr.h', text: `Report filed: {name}, {club}` },
  { id: 'sr.y.a', conditions: { young: true }, text: `{name}, {age}: the ceiling is {role}` },
  { id: 'sr.y.b', conditions: { young: true }, text: `Scouting {name}, {age}, of {club}` },
  { id: 'sr.y.c', conditions: { young: true }, text: `Young {pos} {name} gets the full report` },
  { id: 'sr.g.a', conditions: { group: 'G' }, text: `Goalie report: {name}, {club}` },
  { id: 'sr.g.b', conditions: { group: 'G' }, text: `The goalie scouts on {name}` },
  { id: 'sr.g.c', conditions: { group: 'G' }, text: `{name} in net: the full read` },
]

/* ═══════════════════════ the ceiling re-read ═══════════════════════
 * Only a young player has a ceiling to move; a 33-year-old's is his level.
 * ctx: dir ('up'|'down'), own (bool — our organisation)
 * slots: {name} {role} {age}
 */
export const CEILING_POOL: ContentVariant[] = [
  { id: 'cl.up.a', conditions: { dir: 'up' }, text: `Scouts raise their ceiling on {name}`,
    text2: `The read on {name} has moved up. The staff now see {role} in him.` },
  { id: 'cl.up.b', conditions: { dir: 'up' }, text: `{name} is better than we thought`,
    text2: `Another look at {name}, {age}, and the projection is higher: {role}.` },
  { id: 'cl.up.c', conditions: { dir: 'up' }, text: `Stock rising: {name}`,
    text2: `{name} has given the scouts reason to revise upward. They now have him as {role}.` },
  { id: 'cl.up.d', conditions: { dir: 'up' }, text: `New projection for {name}: {role}`,
    text2: `The scouts raised their projection for {name}.` },
  { id: 'cl.upo.a', conditions: { dir: 'up', own: true }, text: `{name} is outgrowing his projection`,
    text2: `The development staff have bumped their long-term read on {name}. They now see {role}.` },
  { id: 'cl.upo.b', conditions: { dir: 'up', own: true }, text: `Good news on {name}`,
    text2: `{name}, {age}, has moved his own ceiling. The staff's projection is now {role}.` },
  { id: 'cl.upo.c', conditions: { dir: 'up', own: true }, text: `Staff revise {name} upward`,
    text2: `The progress is real: {name} now projects as {role}.` },
  { id: 'cl.dn.a', conditions: { dir: 'down' }, text: `Doubts grow over {namePoss} ceiling`,
    text2: `The staff have tempered their long-term read on {name}. The projection is now {role}.` },
  { id: 'cl.dn.b', conditions: { dir: 'down' }, text: `Scouts cool on {name}`,
    text2: `A closer look at {name} has brought the projection down to {role}.` },
  { id: 'cl.dn.c', conditions: { dir: 'down' }, text: `{name} projection revised down`,
    text2: `The reports on {name} have been less encouraging. The staff now have him as {role}.` },
  { id: 'cl.dn.d', conditions: { dir: 'down' }, text: `Lower ceiling for {name}`,
    text2: `{name}, {age}, is not tracking the way the scouts hoped. Revised projection: {role}.` },
  { id: 'cl.dno.a', conditions: { dir: 'down', own: true }, text: `Scouts lower their projection for {name}`,
    text2: `The development staff have lowered their long-term read on {name}. They now see {role}.` },
  { id: 'cl.dno.b', conditions: { dir: 'down', own: true }, text: `Staff temper expectations for {name}`,
    text2: `{name} has not taken the step the staff expected. Projection: {role}.` },
  { id: 'cl.dno.c', conditions: { dir: 'down', own: true }, text: `Concern over {namePoss} development`,
    text2: `The staff have revised {name} down to {role}.` },
]

/* ═══════════════════════ back from load management ═══════════════════════
 * slots: {name} {gamesWord} ("one game", "3 games", or "a few days" when no game was missed)
 */
export const REST_RETURN_POOL: ContentVariant[] = [
  { id: 'rest.a', text: `{name} rested and ready`, text2: `{name} sat {gamesWord} to get his legs back. The training staff have cleared him for the lineup.` },
  { id: 'rest.b', text: `{name} back from load management`, text2: `After {gamesWord} off, {name} is fresh and available for selection.` },
  { id: 'rest.c', text: `Fresh legs for {name}`, text2: `{gamesWord} out of the lineup did the job. {name} is available again.` },
  { id: 'rest.d', text: `{name} available again`, text2: `The rest is over: {name} missed {gamesWord} and comes back at full strength.` },
  { id: 'rest.e', text: `{name} done resting`, text2: `{name} is back in the mix after sitting {gamesWord} to manage his workload.` },
]

/* ═══════════════════════ the code, settled ═══════════════════════
 * The rematch after a dirty hit on one of ours. ctx: fought (bool)
 * slots: {hitter} (their man who threw the hit) {opp} (their club) {pim} (our penalty minutes, ≥2 when not fought)
 */
export const CODE_SETTLED_POOL: ContentVariant[] = [
  { id: 'code.f.a', conditions: { fought: true }, text: `Rematch with {opp}: the code, honoured`,
    text2: `It took until the rematch, but it was answered. The gloves came off, the room stood up on the bench, and {hitter} knows exactly why.` },
  { id: 'code.f.b', conditions: { fought: true }, text: `Answered in the rematch with {opp}`,
    text2: `{hitter} got his answer tonight. The gloves came off and the bench was on its feet before the linesmen got in.` },
  { id: 'code.f.c', conditions: { fought: true }, text: `Settled the old way with {opp}`,
    text2: `Last meeting it was {hitter}'s hit. This time the gloves came off, and that is the end of it.` },
  { id: 'code.f.d', conditions: { fought: true }, text: `The bench stood up for that one against {opp}`,
    text2: `Nobody in the room forgot what {hitter} did last time. The gloves came off, and the whole building heard the bench.` },
  { id: 'code.f.e', conditions: { fought: true }, text: `{hitter} knew it was coming`,
    text2: `The rematch had a debt on it, and it got paid: gloves off, a full bench on its feet.` },
  { id: 'code.m.a', conditions: { fought: false }, text: `A message sent to {opp}`,
    text2: `No fight, but nobody on the other bench mistook it for a quiet night: {pim} penalty minutes, all of it rough stuff.` },
  { id: 'code.m.b', conditions: { fought: false }, text: `No fight with {opp}, but the point was made`,
    text2: `{pim} penalty minutes for rough stuff against the club that sent {hitter} after us last time.` },
  { id: 'code.m.c', conditions: { fought: false }, text: `Rough stuff with {hitter} back in front of us`,
    text2: `{hitter} dressed for all of it. {pim} penalty minutes, and the bench did not apologise for any of them.` },
  { id: 'code.m.d', conditions: { fought: false }, text: `A rough night against {opp}`,
    text2: `No fight. Just {pim} penalty minutes of reminders that the last meeting was not forgotten.` },
]

/* ═══════════════════════ the anniversary ═══════════════════════
 * The headline IS the memory. ctx: kind (chronicle kind), years (1, or more)
 * slots: {what} (the chronicle headline) {years}
 */
export const ANNIVERSARY_POOL: ContentVariant[] = [
  { id: 'an.a', text: `A year ago today: {what}`, text2: `{what}. It has been a year.` },
  { id: 'an.b', text: `On this day last season: {what}`, text2: `{what}. One year on.` },
  { id: 'an.c', text: `Remember this? {what}`, text2: `{what} — a year ago today.` },
  { id: 'an.d', text: `One year ago: {what}`, text2: `{what}. Twelve months later, it still comes up.` },
  { id: 'an.m.a', conditions: { minYears: 2 }, text: `{years} years ago today: {what}`, text2: `{what}. {years} years on.` },
  { id: 'an.m.b', conditions: { minYears: 2 }, text: `On this day, {years} years back: {what}`, text2: `{what}. {years} years, already.` },
  { id: 'an.m.c', conditions: { minYears: 2 }, text: `From the archive, {years} years ago: {what}`, text2: `{what}, {years} years ago today.` },
  { id: 'an.c.a', conditions: { kind: 'championship' }, text: `Cup anniversary: {what}`, text2: `{what}. The banner is still up there.` },
  { id: 'an.c.b', conditions: { kind: 'championship' }, text: `On this day: {what}`, text2: `{what}. Nobody in this building has forgotten.` },
  { id: 'an.c.c', conditions: { kind: 'championship' }, text: `Anniversary: {what}`, text2: `{what}. Some nights stay with a club.` },
]

/* ═══════════════════════ games-played milestones ═══════════════════════
 * ctx: n (500 / 1000 / 1500), own (bool)
 * slots: {name} {n} {pos} {team}
 */
export const GAMES_MILESTONE_POOL: ContentVariant[] = [
  { id: 'gm.a', text: `{name} plays his {nth} game in the league`, text2: `{name} ({pos}, {team}) reached {n} games in the league.` },
  { id: 'gm.b', text: `Game {n} for {name}`, text2: `{name} of the {team} has now played {n} games in the league.` },
  { id: 'gm.c', text: `{name} hits {n} games`, text2: `{n} big-league games for {name}. It takes durability and a coach who keeps putting you out there.` },
  { id: 'gm.d', text: `{n} and counting for {name}`, text2: `{name} ({team}) dressed for his {nth} career game.` },
  { id: 'gm.k.a', conditions: { minN: 1000 }, text: `{name} reaches {n} games`, text2: `{name} became the latest to reach {n} career games. It is a short list, and a long career.` },
  { id: 'gm.k.b', conditions: { minN: 1000 }, text: `{nth} game for {name}`, text2: `{n} games. {name} ({pos}, {team}) has been in the league long enough to see most of it change around him.` },
  { id: 'gm.k.c', conditions: { minN: 1000 }, text: `{name} joins the {n}-game club`, text2: `{name} played his {nth} career game. Not many get there.` },
  { id: 'gm.o.a', conditions: { own: true }, text: `{nth} career game for {name}`, text2: `{name} reached {n} games in the league tonight.` },
  { id: 'gm.o.b', conditions: { own: true }, text: `{name} marks game {n}`, text2: `{n} big-league games for {name}. He has earned every one.` },
  { id: 'gm.o.c', conditions: { own: true }, text: `Milestone night: {name} plays game {n}`, text2: `{name} played his {nth} career game, and the club made a point of noticing.` },
]

/* ═══════════════════════ a marquee free agent signs elsewhere ═══════════════════════
 * Avoid "signs with": the inbox curation reads it as depth-signing churn.
 * ctx: long (bool — 6+ years), big (bool — $9M+ a season)
 * slots: {team} {name} {pos} {age} {years} {aav} {total}  ({aav} like "$7.95 million"; {total}, the deal's
 *        whole value rounded the way a headline rounds it: "$56 million")
 */
export const UFA_SIGNING_POOL: ContentVariant[] = [
  { id: 'ufa.a', text: `{team} land {name}`, text2: `{team} have signed {name} ({pos}, {age}) for {term} at {aav} a season. One of the summer's bigger names is gone.` },
  { id: 'ufa.b', text: `{name} picks {team}`, text2: `{name} ({pos}, {age}) has chosen {team}: {term}, {aav} a season.` },
  { id: 'ufa.c', text: `Done deal: {name} to {team}`, text2: `{term} at {aav} per season for {name}, {age}. That is one fewer name on the market.` },
  { id: 'ufa.d', text: `{team} add {name} on a {years}-year deal`, text2: `{name} ({pos}, {age}) joins {team} at {aav} a season.` },
  { id: 'ufa.e', text: `{name} off the market`, text2: `{team} got him: {term}, {aav} a year for the {age}-year-old {pos}.` },
  { id: 'ufa.f', text: `{team} sign {name}`, text2: `{name} ({pos}, {age}) is going to {team} on a {years}-year contract worth {aav} a season.` },
  { id: 'ufa.g', text: `{name} to {team}: {term}, {total}`, text2: `{aav} a season.` },
  { id: 'ufa.h', text: `{team} make their summer splash with {name}`, text2: `{name}, {age}, signs on for {term} at {aav} a season.` },
  { id: 'ufa.long.a', conditions: { long: true }, text: `{team} commit {term} to {name}`, text2: `A long one: {term} at {aav} a season for {name}, who is {age}.` },
  { id: 'ufa.long.b', conditions: { long: true }, text: `{name} signs long-term with {team}`, text2: `{term}, {aav} a year. {team} are betting on {name} for a long time.` },
  { id: 'ufa.long.c', conditions: { long: true }, text: `{name} gets his term — {term} from {team}`, text2: `{name} ({pos}, {age}) signed for {term} at {aav} a season.` },
]

/* ═══════════════════════ the trade column: where the new man slots in ═══════════════════════
 * ctx: tier ('top' — top-six / top-pair or better; 'mid' — everyone else)
 * slots: {name} {caliber}  ({caliber} like "a top-six forward")
 */
export const TRADE_SLOT_POOL: ContentVariant[] = [
  { id: 'ts.top.a', conditions: { tier: 'top' }, text: `{name} projects as {caliber}.` },
  { id: 'ts.top.b', conditions: { tier: 'top' }, text: `{name} is {caliber}, and he will play like one here from his first shift.` },
  { id: 'ts.top.c', conditions: { tier: 'top' }, text: `They added {caliber} in {name}.` },
  { id: 'ts.mid.a', conditions: { tier: 'mid' }, text: `{name} is {caliber}: not a headline act, but a real piece of the lineup.` },
  { id: 'ts.mid.b', conditions: { tier: 'mid' }, text: `They picked up {caliber} in {name}.` },
  { id: 'ts.mid.c', conditions: { tier: 'mid' }, text: `{name} is {caliber}. Useful, dependable, and exactly the kind of player contenders go looking for.` },
]

/** Money the way a reporter prints it: "$7.95 million", "$850,000" — not a
 *  spreadsheet cell ("$7.95M × 7"). */
export function moneyWords(dollars: number): string {
  // One decimal: the owner has objected to two-decimal figures in prose more
  // than once ("a spreadsheet leaking"); the exact number is on the contract
  // screen, and "$8.97 million" reads as a cell, "$9 million" as a sentence.
  if (dollars >= 1_000_000) return `$${Number((dollars / 1e6).toFixed(1))} million`
  return `$${Math.round(dollars / 1000) * 1000 >= 1000 ? (Math.round(dollars / 1000) * 1000).toLocaleString('en-US') : Math.round(dollars)}`
}

/** A deal's headline number: total value, rounded the way a headline rounds
 *  it ("$56 million"). The exact per-season figure lives in the body. */
export function moneyTotal(dollars: number): string {
  if (dollars >= 1_000_000) return `$${Math.round(dollars / 1e6)} million`
  return moneyWords(dollars)
}

/* ═══════════════════════ your contract offer is out ═══════════════════════
 * slots: {name} {namePoss} {years} {aav} {total} {agent}   ({aav} like "$4.25 million", {total} "$13 million")
 */
export const OFFER_TABLED_POOL: ContentVariant[] = [
  { id: 'ot.a', text: `Offer tabled to {name}` },
  { id: 'ot.b', text: `{term}, {total} on the table for {name}` },
  { id: 'ot.c', text: `{agent} takes your offer to {name}` },
  { id: 'ot.d', text: `{namePoss} camp has your offer` },
  { id: 'ot.e', text: `Waiting on {name}: {term}, {total}` },
  { id: 'ot.f', text: `{name} weighing a {years}-year offer` },
  { id: 'ot.g', text: `The ball is in {namePoss} court` },
  { id: 'ot.h', text: `Your offer to {name} is in` },
]

/* ═══════════════════════ another club calls with a trade ═══════════════════════
 * ctx: swap (bool — they offer a named player), pickOnly (bool — they want a pick, no player)
 * slots: {club} {target} {theirs}
 */
export const INCOMING_OFFER_POOL: ContentVariant[] = [
  { id: 'io.a', text: `{club} call about {target}` },
  { id: 'io.b', text: `{club} want {target}` },
  { id: 'io.c', text: `Trade offer from {club} for {target}` },
  { id: 'io.d', text: `Interest in {target} from {club}` },
  { id: 'io.e', text: `{club} make a pitch for {target}` },
  { id: 'io.s.a', conditions: { swap: true }, text: `{club} offer {theirs} for {target}` },
  { id: 'io.s.b', conditions: { swap: true }, text: `{theirs} for {target}? {club} are asking` },
  { id: 'io.s.c', conditions: { swap: true }, text: `{club} dangle {theirs} in a call about {target}` },
  { id: 'io.p.a', conditions: { pickOnly: true }, text: `{club} ask about your {target}` },
  { id: 'io.p.b', conditions: { pickOnly: true }, text: `{club} want your {target}` },
  { id: 'io.p.c', conditions: { pickOnly: true }, text: `Trade offer from {club} for your {target}` },
]

/* ═══════════════════════ the AGM clears the trade desk ═══════════════════════
 * ctx: many (bool)
 * slots: {agm} {club} {clubPoss} {n} {clubs}
 */
export const AGM_PASS_POOL: ContentVariant[] = [
  { id: 'ap.a', text: `{agm} passes on {clubPoss} offer` },
  { id: 'ap.b', text: `{agm} turns down {club}` },
  { id: 'ap.c', text: `No deal with {club}, says {agm}` },
  { id: 'ap.d', text: `{club} offer declined` },
  { id: 'ap.m.a', conditions: { many: true }, text: `{agm} passes on {n} offers` },
  { id: 'ap.m.b', conditions: { many: true }, text: `{agm} clears the desk: {clubs} turned away` },
  { id: 'ap.m.c', conditions: { many: true }, text: `{n} offers, no deals — {agm} handled the phones` },
]

/* ═══════════════════════ a fight, told inside the result mail ═══════════════════════
 * slots: {ours} {theirs} {opp}
 */
export const FIGHT_LINE_POOL: ContentVariant[] = [
  { id: 'fl.a', text: `{ours} and {theirs} fought; five minutes each.` },
  { id: 'fl.b', text: `{ours} dropped the gloves with {theirs}.` },
  { id: 'fl.c', text: `There was a fight, too: {ours} against {theirs}.` },
  { id: 'fl.d', text: `{ours} and {theirs} went at it, and both sat for five.` },
  { id: 'fl.e', text: `{ours} took on {theirs} at one point; both got majors.` },
]

/**
 * A starter was taken out of the net (shared/goalieHook.ts): one line in the result mail.
 * ctx: ours (bool), busy (the man who came in faced shots)
 * slots: {out} {in} {ga} {sa} {inSaves} {inShots} {period} {opp}
 */
export const GOALIE_HOOK_LINE_POOL: ContentVariant[] = [
  { id: 'gh.o.a', conditions: { ours: true, busy: true }, text: `{out} gave up {ga} on {sa} shots and was done for the night. {in} stopped {inSaves} of {inShots} after that.` },
  { id: 'gh.o.b', conditions: { ours: true, busy: true }, text: `{in} took over in the {period} after {ga} got past {out}. He made {inSaves} saves on {inShots} shots.` },
  { id: 'gh.o.c', conditions: { ours: true, busy: true }, text: `The coach took {out} out in the {period}: {ga} goals on {sa} shots. {in} faced {inShots} and stopped {inSaves}.` },
  { id: 'gh.o.d', conditions: { ours: true, busy: false }, text: `{out} came out in the {period} after {ga} goals on {sa} shots. {in} finished and had next to nothing to do.` },
  { id: 'gh.o.e', conditions: { ours: true, busy: false }, text: `{ga} goals on {sa} shots, and the coach sent {in} in for {out}.` },
  { id: 'gh.o.f', conditions: { ours: true, busy: false }, text: `{out} was beaten {ga} times on {sa} shots before the coach made the change in the {period}. {in} finished.` },
  { id: 'gh.t.a', conditions: { ours: false }, text: `You chased {out} in the {period} with {ga} goals on {sa} shots. {in} played the rest for {opp}.` },
  { id: 'gh.t.b', conditions: { ours: false }, text: `{out} was gone in the {period} after {ga} goals on {sa} shots, and {in} came in for {opp}.` },
  { id: 'gh.t.c', conditions: { ours: false }, text: `{opp} took {out} out in the {period}. You'd put {ga} past him on {sa} shots.` },
]

/* ═══════════════════════ a scout's note on a flagged prospect ═══════════════════════
 * Stored on the recommendation and read back in digests and the Centre, so it
 * is chosen with pickStable (by player id), never the ledger.
 * ctx: band ('elite'|'high'|'solid'), draft (bool), group ('F'|'D'|'G')
 * slots: {role}
 */
export const SCOUT_NOTE_POOL: ContentVariant[] = [
  { id: 'sn.e.a', conditions: { band: 'elite' }, text: `Projects as {role}. One of the better ones we have seen this year.` },
  { id: 'sn.e.b', conditions: { band: 'elite' }, text: `Ceiling: {role}. Worth a lot of travel to see again.` },
  { id: 'sn.e.c', conditions: { band: 'elite' }, text: `The real thing: {role} if he stays on track.` },
  { id: 'sn.e.d', conditions: { band: 'elite' }, text: `{age}, with {club}. The ceiling is {role}, and we believe he can get there.` },
  { id: 'sn.e.e', conditions: { band: 'elite' }, text: `We have him as {role}. There are never many of those around.` },
  { id: 'sn.h.a', conditions: { band: 'high' }, text: `Projects as {role}. Worth following closely.` },
  { id: 'sn.h.b', conditions: { band: 'high' }, text: `We see {role} if the tools come together.` },
  { id: 'sn.h.d', conditions: { band: 'high' }, text: `{age}, with {club}. Has the tools for {role}.` },
  { id: 'sn.h.e', conditions: { band: 'high' }, text: `A fair projection at {age}: {role}. Keep watching.` },
  { id: 'sn.h.c', conditions: { band: 'high' }, text: `{club} have {role} in the making. Worth another look.` },
  { id: 'sn.s.a', conditions: { band: 'solid' }, text: `Projects as {role}. A useful player if not a star.` },
  { id: 'sn.s.b', conditions: { band: 'solid' }, text: `Likely {role}. Safe more than spectacular.` },
  { id: 'sn.s.c', conditions: { band: 'solid' }, text: `The realistic outcome is {role}, and that has value.` },
  { id: 'sn.s.d', conditions: { band: 'solid' }, text: `{age}-year-old with {club}. Ceiling of {role}.` },
  { id: 'sn.s.e', conditions: { band: 'solid' }, text: `Not flashy. Looks like {role} down the line.` },
  { id: 'sn.d.a', conditions: { band: 'elite', draft: true }, text: `Top of the draft conversation. Projects as {role}.` },
  { id: 'sn.d.b', conditions: { band: 'elite', draft: true }, text: `A first-round talent with the ceiling of {role}.` },
  { id: 'sn.d.c', conditions: { band: 'elite', draft: true }, text: `If he's there when we pick, we take him. Looks like {role} in the making.` },
  { id: 'sn.dh.a', conditions: { band: 'high', draft: true }, text: `Draft-eligible, projects as {role}.` },
  { id: 'sn.dh.b', conditions: { band: 'high', draft: true }, text: `One for the draft list: could be {role}.` },
  { id: 'sn.dh.c', conditions: { band: 'high', draft: true }, text: `Should go early. Reaching {role} is realistic.` },
]

/** What the staff see in your own man when the season is over. Slots: {name} {age} {pos} */
export const YEAR_CHANGE_POOL: ContentVariant[] = [
  { id: 'yc.breakout.a', conditions: { kind: 'breakout' }, text: `{name} took a step this year`, text2: `He's {age}, and the staff have marked him up after the season.` },
  { id: 'yc.breakout.b', conditions: { kind: 'breakout' }, text: `The staff have moved {name} up`, text2: `We think more of the {pos} than we did. He's {age}, and he goes into the summer higher on our list.` },
  { id: 'yc.breakout.c', conditions: { kind: 'breakout' }, text: `The staff have marked {name} up`, text2: `The coaches put it down to the work. He's {age}, so there may be more of it.` },
  { id: 'yc.breakout.d', conditions: { kind: 'breakout' }, text: `A big year for {name}, whatever the points say`, text2: `He took a step at {age}. That's from the people who have him every day.` },
  { id: 'yc.decline.a', conditions: { kind: 'decline' }, text: `{name} has lost a step`, text2: `He's {age}, and the coaches have marked him down.` },
  { id: 'yc.decline.b', conditions: { kind: 'decline' }, text: `The staff are worried about {name}`, text2: `The {pos} took a step back. At {age}, nobody expects that to turn around on its own.` },
  { id: 'yc.decline.c', conditions: { kind: 'decline' }, text: `The staff have marked {name} down`, text2: `The staff have marked him down after the season. He's {age}, and his ice time is a question for the fall.` },
  { id: 'yc.decline.d', conditions: { kind: 'decline' }, text: `A hard read on {name}`, text2: `We have him lower than we did. He's {age}, so that's the direction to plan for.` },
  { id: 'yc.confidenceBoost.a', conditions: { kind: 'confidenceBoost' }, text: `{name} goes home happy`, text2: `He did far more than anybody asked of him this season, and he knows it.` },
  { id: 'yc.confidenceBoost.b', conditions: { kind: 'confidenceBoost' }, text: `A year {name} will want to repeat`, text2: `The {pos} beat what was expected of him by a distance. He'll come to camp believing it.` },
  { id: 'yc.confidenceBoost.c', conditions: { kind: 'confidenceBoost' }, text: `{name} finishes the year sure of himself`, text2: `The season went better than anyone here planned. He'd like to start the next one tomorrow.` },
  { id: 'yc.crisisOfConfidence.a', conditions: { kind: 'crisisOfConfidence' }, text: `{name} takes a bad year home with him`, text2: `The season was well short of what was expected, and he's wearing it.` },
  { id: 'yc.crisisOfConfidence.b', conditions: { kind: 'crisisOfConfidence' }, text: `{name} is glad it's over`, text2: `He never got near what we expected from him. Somebody should call him before camp.` },
  { id: 'yc.crisisOfConfidence.c', conditions: { kind: 'crisisOfConfidence' }, text: `A long summer for {name}`, text2: `The {pos} finished far below what he was brought here to do. He doesn't need telling.` },
]

/** A depth man's goodbye. Slots: {name} {age} {pos} {line} */
export const RETIRE_SHORT_POOL: ContentVariant[] = [
  { id: 'rt.x.a', text: `{name} retires`, text2: `The {pos} is done at {age}, after {line}.` },
  { id: 'rt.x.b', text: `{name} calls it a career`, text2: `He's {age}. It comes to {line}.` },
  { id: 'rt.x.c', text: `{name}, {age}, is finished playing`, text2: `{line}, and that's the lot.` },
  { id: 'rt.x.d', text: `No more games for {name}`, text2: `The {pos} has told the league he's retiring at {age}. He leaves with {line}.` },
  { id: 'rt.x.e', text: `{name} won't be back in the fall`, text2: `He retires at {age} with {line}.` },
  { id: 'rt.x.f', text: `That's it for {name}`, text2: `{age} years old and {line}. He's going home.` },
  { id: 'rt.x.g', text: `{name} is retiring`, text2: `A {pos}, {age}, with {line} behind him.` },
]

/** An unsigned veteran finds work elsewhere. Slots: {name} {age} {club} {league} {term} */
export const OVERSEAS_POOL: ContentVariant[] = [
  { id: 'ov.x.a', text: `{name} heads to the {league}`, text2: `{name}, {age}, signed with {club} for {term}.` },
  { id: 'ov.x.b', text: `{name} finds a club: {club}`, text2: `At {age} he's off to the {league} for {term}.` },
  { id: 'ov.x.c', text: `{club} sign {name}`, text2: `He's {age} and went unsigned here. {club} gave him {term} in the {league}.` },
  { id: 'ov.x.d', text: `{name} signs in the {league}`, text2: `{club} signed him for {term}.` },
  { id: 'ov.x.e', text: `{name} takes the job at {club}`, text2: `{age}, unsigned and still wanting to play. The {league} gets him for {term}.` },
  { id: 'ov.x.f', text: `The {league} is next for {name}`, text2: `He signed with {club} for {term}.` },
]

/** A retired man takes a job with another club. Slots: {name} {team} {job} {season} */
export const RETIREE_JOB_POOL: ContentVariant[] = [
  { id: 'rj.backtrue.a', conditions: { back: true }, text: `{team} hire {name} as {job}`, text2: `He knows the building. He used to play there.` },
  { id: 'rj.backtrue.b', conditions: { back: true }, text: `{name} is back with the {team}`, text2: `He played for them. Now he's {job}.` },
  { id: 'rj.backtrue.c', conditions: { back: true }, text: `{name} goes back to an old club`, text2: `The {team} have made him {job}.` },
  { id: 'rj.backtrue.d', conditions: { back: true }, text: `The {team} bring {name} home`, text2: `He wore the sweater, and from now on he's {job}.` },
  { id: 'rj.backfalse.a', conditions: { back: false }, text: `{team} hire {name} as {job}`, text2: `He was still playing in {season}.` },
  { id: 'rj.backfalse.b', conditions: { back: false }, text: `{name} is {job} with the {team}`, text2: `{season} was his last season on the ice.` },
  { id: 'rj.backfalse.c', conditions: { back: false }, text: `{name} joins the {team} staff`, text2: `He'll be {job}. A first job on the other side for a man who last played in {season}.` },
  { id: 'rj.backfalse.d', conditions: { back: false }, text: `From the ice to the office: {name}`, text2: `He retired after {season} and starts with the {team} as {job}.` },
]

/** Another club's depth signing in July. Slots: {name} {team} {abbr} {pos} {age} {term} {aav} */
export const FA_DEPTH_POOL: ContentVariant[] = [
  { id: 'fd.x.a', text: `{name} signs with {abbr}`, text2: `The {team} get the {pos} for {term} at {aav} a season.` },
  { id: 'fd.x.b', text: `{abbr} add {name}`, text2: `{term} at {aav} a season for the {pos}, who is {age}.` },
  { id: 'fd.x.c', text: `{name} is off the market`, text2: `He goes to the {team}: {term}, {aav} a season.` },
  { id: 'fd.x.d', text: `{name} picks the {team}`, text2: `The {pos}, {age}, gets {aav} a season for {term}.` },
  { id: 'fd.x.e', text: `{team} sign {name}`, text2: `He's {age}. The deal is {term} at {aav} a season.` },
  { id: 'fd.x.f', text: `A deal for {name} in {abbr}`, text2: `{aav} a season, {term}.` },
  { id: 'fd.x.g', text: `{name} to the {team}`, text2: `{term} for the {age}-year-old {pos}, with a cap hit of {aav}.` },
  { id: 'fd.x.h', text: `The {team} have signed {name}`, text2: `A {pos}, {age}, on {term} worth {aav} a season.` },
]

/** A man on the wire who would make the GM's lineup. Slots: {name} {team} {abbr} {pos} {age} {hit} */
export const WAIVER_POOL: ContentVariant[] = [
  { id: 'wv.x.a', text: `{name} placed on waivers by {abbr}`, text2: `The {pos}, {age}, costs {hit} against the cap.` },
  { id: 'wv.x.b', text: `{abbr} put {name} on waivers`, text2: `He's {age}, a {pos}, and carries a {hit} cap hit.` },
  { id: 'wv.x.c', text: `{name} is on the wire`, text2: `The {team} are willing to lose the {pos} for nothing. He's {age} and counts {hit}.` },
  { id: 'wv.x.d', text: `Waivers: {name} ({abbr})`, text2: `A {age}-year-old {pos} at {hit}, there for a claim.` },
  { id: 'wv.x.e', text: `{team} waive {name}`, text2: `Any club can have the {pos} for his {hit} cap hit.` },
  { id: 'wv.x.f', text: `{name} can be had for a claim`, text2: `The {team} waived him today. He's a {pos}, {age}, and counts {hit}.` },
  { id: 'wv.x.g', text: `The {team} expose {name}`, text2: `He's {age} and he's on the wire, {hit} cap hit and all.` },
]

/** What a claim takes on. Slots: {n} {end} */
export const WAIVER_TERM_POOL: ContentVariant[] = [
  { id: 'wt.longtrue.a', conditions: { long: true }, text: `A claim takes on all {n} years of the deal.` },
  { id: 'wt.longtrue.b', conditions: { long: true }, text: `Whoever claims him has him for {n} years.` },
  { id: 'wt.longtrue.c', conditions: { long: true }, text: `He has {n} years left, and a claiming club inherits every one.` },
  { id: 'wt.longtrue.d', conditions: { long: true }, text: `The deal runs {n} more seasons.` },
  { id: 'wt.longtrue.e', conditions: { long: true }, text: `The catch is the contract: {n} years of it.` },
  { id: 'wt.longfalse.a', conditions: { long: false }, text: `His deal is up in the summer.` },
  { id: 'wt.longfalse.b', conditions: { long: false }, text: `It's a rental: the contract ends with the season.` },
  { id: 'wt.longfalse.c', conditions: { long: false }, text: `He's a free agent in July.` },
  { id: 'wt.longfalse.d', conditions: { long: false }, text: `Nothing on his contract goes past this season.` },
  { id: 'wt.longfalse.e', conditions: { long: false }, text: `The commitment is this season and no more.` },
  { id: 'wt.longfalse.f', conditions: { long: false }, text: `He's in the last year of his deal.` },
]

/** Whether the GM can take him today. Slots: {room} {over} */
export const WAIVER_FIT_POOL: ContentVariant[] = [
  { id: 'wf.fitstrue.a', conditions: { fits: true }, text: `You have {room} of cap room, so he fits.` },
  { id: 'wf.fitstrue.b', conditions: { fits: true }, text: `He fits under our cap with {room} to work with.` },
  { id: 'wf.fitstrue.c', conditions: { fits: true }, text: `There's {room} of cap space if you want him.` },
  { id: 'wf.fitstrue.d', conditions: { fits: true }, text: `Money isn't the obstacle. You have {room} free.` },
  { id: 'wf.fitstrue.e', conditions: { fits: true }, text: `The cap works, with {room} of space.` },
  { id: 'wf.fitsfalse.a', conditions: { fits: false }, text: `You'd have to clear {over} first.` },
  { id: 'wf.fitsfalse.b', conditions: { fits: false }, text: `We're {over} short of the room to claim him.` },
  { id: 'wf.fitsfalse.c', conditions: { fits: false }, text: `He doesn't fit as we stand. The gap is {over}.` },
  { id: 'wf.fitsfalse.d', conditions: { fits: false }, text: `Somebody would have to go: we need {over} more in cap room.` },
  { id: 'wf.fitsfalse.e', conditions: { fits: false }, text: `The cap says no unless you move {over}.` },
]

/** The first sentence of a tabled July offer. Slots: {name} {terms} ("2 years at $4 million a season"). */
export const OFFER_LEAD_POOL: ContentVariant[] = [
  { id: 'ol.a', text: `You've put {terms} on the table for {name}.` },
  { id: 'ol.b', text: `The offer to {name} is {terms}.` },
  { id: 'ol.c', text: `{name} has your number: {terms}.` },
  { id: 'ol.d', text: `{terms}. That's what {name} is looking at from us.` },
  { id: 'ol.e', text: `You offered {name} {terms}.` },
  { id: 'ol.f', text: `Your bid for {name} went over at {terms}.` },
  { id: 'ol.g', text: `It's {terms} for {name}, in writing.` },
  { id: 'ol.h', text: `{name} can sign for {terms} whenever he likes.` },
]

/** Where a fully scouted pro fits. Slots: {role} */
export const SCOUT_FIT_POOL: ContentVariant[] = [
  { id: 'sfit.a', text: `Best used as {aRole}.` },
  { id: 'sfit.b', text: `The scouts see {aRole}.` },
  { id: 'sfit.c', text: `Think of him as {aRole}.` },
  { id: 'sfit.d', text: `Put him down as {aRole}.` },
  { id: 'sfit.e', text: `He plays it like {aRole}.` },
  { id: 'sfit.f', text: `{role} is where he helps a team most.` },
]

/** The GM's own pick, called at the table. Slots: {name} {n} {round} {age} {pos} {club} {where} */
export const OWN_PICK_POOL: ContentVariant[] = [
  { id: 'op.a', text: `Drafted {name} at #{n}`, text2: `A {age}-year-old {pos} from {club}. His rights are ours.` },
  { id: 'op.b', text: `{name} is yours at #{n}`, text2: `The {pos} comes from {club}. He's {age}.` },
  { id: 'op.c', text: `With pick {n}, {name}`, text2: `You took the {pos} out of {club} in round {round}.` },
  { id: 'op.d', text: `Round {round}: {name}, #{n}`, text2: `{club} had him this year. He's a {pos}, {age}.` },
  { id: 'op.e', text: `{name} goes to you, {n} overall`, text2: `A {pos} from {club}, and one more name for the Development Center.` },
  { id: 'op.f', text: `Your pick at {n} is {name}`, text2: `He's {age}, he plays {posAt}, and he spent the year with {club}.` },
  { id: 'op.g', text: `{name}, a {pos}, at #{n}`, text2: `The scouts can stop following {club} around. You have his rights.` },
  { id: 'op.h', text: `You call {name}'s name at #{n}`, text2: `{club}'s {pos} is in the system now.` },
]

/** The week's new names. Slots: {names} ("Reid Nicol (B), Tyson Orr (C)") */
export const SCOUT_WEEK_POOL: ContentVariant[] = [
  { id: 'sw.a', text: `New this week: {names}.` },
  { id: 'sw.b', text: `The scouts put forward {names}.` },
  { id: 'sw.c', text: `Added to the list: {names}.` },
  { id: 'sw.d', text: `In from the road: {names}.` },
  { id: 'sw.e', text: `Reports came in on {names}.` },
  { id: 'sw.f', text: `Worth your time from this week's games: {names}.` },
  { id: 'sw.g', text: `The week's work: {names}.` },
]

/** A round number of career goals, points or shutouts. Slots: {name} {n} {unit} {pos} {team} {season} */
export const CAREER_NUMBER_POOL: ContentVariant[] = [
  { id: 'cn.a', text: `{name} reaches {n} career {unit}`, text2: `The {team} {pos} got there this week, with {season} on the season.` },
  { id: 'cn.b', text: `{n} for {name}`, text2: `That's {n} career {unit}, including {season} this year.` },
  { id: 'cn.c', text: `{name} has his {n}`, text2: `Count the {unit}: {n} of them now. He's {age}, and {season} have come this season.` },
  { id: 'cn.d', text: `Career {unit}: {name} is at {n}`, text2: `The {pos} is {age} and in the {team} lineup, with {season} this season.` },
  { id: 'cn.e', text: `{name} gets to {n} {unit}`, text2: `He's {age} and has {season} this season.` },
]

/** Our man hurt on a hit, somebody to blame. Slots: {hitter} {name} {opp} {last} */
export const CODE_HIT_POOL: ContentVariant[] = [
  { id: 'ch.a', text: `{name} down after a hit from {hitter}`, text2: `{hitter} finished his check and {name} did not get up quickly. The bench saw it, and the next meeting with the {opp} is now circled.` },
  { id: 'ch.b', text: `The room has a name: {hitter}`, text2: `He's the one who hit {name}. The players know when the {opp} are next on the schedule.` },
  { id: 'ch.c', text: `{hitter} is the man who hit {name}`, text2: `Your bench got the number. The {opp} will be seen again.` },
  { id: 'ch.d', text: `Your bench is talking about {hitter}`, text2: `His hit is what put {name} out. The next game against the {opp} has an edge to it now.` },
]

/** The league's answer to that hit. Slots: {hitter} {name} {fine} */
export const SAFETY_FINE_POOL: ContentVariant[] = [
  { id: 'sf.a', text: `Player Safety fines {hitter}`, text2: `The Department of Player Safety reviewed the hit on {name} and fined {hitter} {fine}. No suspension. Nobody in your room thinks that settles it.` },
  { id: 'sf.b', text: `A fine for the hit on {name}`, text2: `It comes to {fine}. That is the whole price. {hitter} keeps playing, and {name} doesn't.` },
  { id: 'sf.c', text: `No suspension for {hitter}`, text2: `Player Safety looked at the hit on {name} and settled on {fine}. He keeps his place in the lineup.` },
]

/** What a waived man has done this season. Slots: {pts} ("4 points") {gp} */
export const WAIVER_LINE_POOL: ContentVariant[] = [
  { id: 'wl.a', text: `He has {pts} in {gp} games.` },
  { id: 'wl.b', text: `{gp} games this season, {pts}.` },
  { id: 'wl.c', text: `He has {pts} in {gp} games this season.` },
  { id: 'wl.d', text: `His season so far: {pts} over {gp} games.` },
]

/* ═══════════════════════ a world league crowns its champion ═══════════════════════
 * One a day through the NHL playoffs, a dozen a season, so the headline varies.
 * slots: {champ} {trophy} {abbrev} (the league's short name, "USHL")
 */
export const WORLD_CHAMP_HEAD_POOL: ContentVariant[] = [
  { id: 'wch.a', text: `{champ} win the {trophy}` },
  { id: 'wch.b', text: `{trophy} goes to {champ}` },
  { id: 'wch.c', text: `{champ} are {abbrev} champions` },
  { id: 'wch.d', text: `{champ} take the {trophy}` },
  { id: 'wch.e', text: `{abbrev} final: {champ} lift the {trophy}` },
  { id: 'wch.f', text: `{champ} claim the {trophy}` },
]

/** The playoff MVP sentence in that post. slots: {name} {value} ("5 PTS", ".936 SV%"). */
export const WORLD_PLAYOFF_MVP_POOL: ContentVariant[] = [
  { id: 'wpm.a', text: `Playoff MVP: {name} ({value}).` },
  { id: 'wpm.b', text: `{name} ({value}) was named playoff MVP.` },
  { id: 'wpm.c', text: `The playoff MVP award went to {name} ({value}).` },
  { id: 'wpm.d', text: `{name} took playoff MVP honours ({value}).` },
  { id: 'wpm.e', text: `Their best player in the spring, and the playoff MVP, was {name} ({value}).` },
]

/* ═══════════════════════ a world league single-season record ═══════════════════════
 * slots: {name} {team} (club abbreviation) {v} {label} ('points'|'goals')
 *        {abbrev} {league} {prev} {pv} {season} ("2027–28")
 */
export const WORLD_RECORD_HEAD_POOL: ContentVariant[] = [
  { id: 'wrh.a', text: `{name} sets the {abbrev} {label} record` },
  { id: 'wrh.b', text: `New {abbrev} {label} record for {name}` },
  { id: 'wrh.c', text: `{name} breaks the {abbrev} {label} record` },
  { id: 'wrh.d', text: `{abbrev} {label} record falls to {name}` },
]
export const WORLD_RECORD_BODY_POOL: ContentVariant[] = [
  { id: 'wrb.a', text: `{name} ({team}) finishes with {v} {label}. That's a new {league} single-season mark, beating {prev}'s {pv} from {season}.` },
  { id: 'wrb.b', text: `{name} ({team}) ends the season on {v} {label}. The old {league} mark was {pv}, set by {prev} in {season}.` },
  { id: 'wrb.c', text: `{v} {label} for {name} ({team}) this season. {prev} had held the {league} record with {pv} in {season}.` },
  { id: 'wrb.d', text: `{name} ({team}) has {v} {label}. It beats the {league} record of {pv}, set by {prev} in {season}.` },
]

/* ═══════════════════════ your players at an international event, one night ═══════════════════════
 * ctx:   star (bool: one of yours had a point)
 * slots: {event} {n} (games) {w} {l} {score} (the lead game) {star} {pts} ("a goal and an assist") {nation}
 */
export const INTL_ROUNDUP_HEAD_POOL: ContentVariant[] = [
  { id: 'irh.a', conditions: { star: false }, text: `{event}: your players in {n} games` },
  { id: 'irh.b', conditions: { star: false }, text: `{event}: {w} beat {l} {score} on a {n}-game night` },
  { id: 'irh.c', conditions: { star: false }, text: `{n} {event} games with your men in them` },
  { id: 'irh.d', conditions: { star: true }, text: `{event}: {star} has {pts} for {nation}` },
  { id: 'irh.e', conditions: { star: true }, text: `{pts} for {star} as {nation} play at the {event}` },
  { id: 'irh.f', conditions: { star: true }, text: `{event} night: {star} leads your players with {pts}` },
  { id: 'irh.g', conditions: { star: true }, text: `{star} on the scoresheet for {nation} at the {event}` },
]
