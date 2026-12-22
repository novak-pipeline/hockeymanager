/**
 * Words for where a shot went on the net (WORK-QUEUE W, 2026-12-22): the agent engine names the spot of every
 * shot on goal (`ShotSpot`, from the goalie's side) and what the goalie stopped it with (`SaveWith`). Terse
 * labels for the play-by-play list, short spoken-style pieces for the commentary ticker. Every line is true for
 * every state that can pick it: a spot line only for that spot; a save line keyed by the save AND by whether
 * he held on (a frozen save never "kicks it out").
 */
import type { SaveWith, ShotSpot } from '@domain'

/** Terse, for lists and tags: "top shelf, glove". */
export const SPOT_LABEL: Record<ShotSpot, string> = {
  topGlove: 'top shelf, glove',
  topBlocker: 'top shelf, blocker',
  midGlove: 'glove side',
  midBlocker: 'blocker side',
  lowGlove: 'low glove',
  fiveHole: 'five-hole',
  lowPad: 'low blocker',
  ice: 'along the ice',
}

/** Terse save labels: "Glove save". */
export const SAVE_LABEL: Record<SaveWith, string> = {
  glove: 'Glove save',
  blocker: 'Blocker save',
  chest: 'Chest save',
  pad: 'Pad save',
  stick: 'Stick save',
}

/** Where a goal went in, as the play-by-play man says it after the name. */
export const GOAL_SPOT_CALL: Record<ShotSpot, readonly string[]> = {
  topGlove: ['Top shelf, glove side.', 'Over the glove.', 'Picks the top corner over the glove.'],
  topBlocker: ['Top shelf, blocker side.', 'Over the blocker.', 'Up under the bar, blocker side.'],
  midGlove: ['Past the glove.', 'Glove side, and in.'],
  midBlocker: ['Past the blocker.', 'Blocker side, and in.'],
  lowGlove: ['Low, glove side.', 'Under the glove.'],
  fiveHole: ['Five-hole.', 'Right between the pads.', 'Through the legs.'],
  lowPad: ['Low, blocker side.', 'Low, past the pad.'],
  ice: ['Along the ice.', 'Kept it on the ice, and it slides in.'],
}

/** A save he HELD (no rebound), by what he made it with. */
export const SAVE_HELD: Record<SaveWith, readonly string[]> = {
  glove: ['{goalie} gloves it.', 'Glove save, {goalie}. He holds on.', 'Right into the glove of {goalie}.', '{goalie} snags it.'],
  blocker: ['{goalie} knocks it down with the blocker and covers.', 'Blocker save by {goalie}, and he smothers it.'],
  chest: ['{goalie} takes it in the chest and holds it.', 'Hits {goalie} in the crest. He covers.'],
  pad: ['Pad save, {goalie}, and he covers up.', '{goalie} gets a pad on it and freezes it.'],
  stick: ['{goalie} gets his stick on it and covers.', '{goalie} stops it with the paddle and smothers it.'],
}

/** A save that left a rebound, by what he made it with. */
export const SAVE_LOOSE: Record<SaveWith, readonly string[]> = {
  glove: ['{goalie} gets a glove on it, but it drops loose!', 'Glove save by {goalie}, and he can\'t hold it!'],
  blocker: ['{goalie} steers it wide with the blocker!', 'Blocker save, {goalie}. Puck goes wide.'],
  chest: ['Off the chest of {goalie}, and it drops in front!', '{goalie} takes it off the chest. Loose puck!'],
  pad: ['Pad save, {goalie}, and the rebound is out there!', '{goalie} kicks it out with the pad!'],
  stick: ['{goalie} gets a stick on it. Puck\'s loose!', 'Stick save by {goalie}, and it\'s still loose!'],
}
