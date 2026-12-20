/** Barrel for the 2D renderer. Import from '@render2d'. */
export { MatchTimeline, absTime } from './timeline'
export type { PosSnapshot, ClockLabel } from './timeline'
export { RinkRenderer } from './rinkRenderer'
export type { MatchRenderer, RinkColors, MatchView, PlayerLabels, TeamKitArt } from './rendererContract'
export { generateCommentary } from './commentary'
export type { CommentaryLine } from './commentary'
export { buildHighlights, selectMode } from './highlights'
export type { HighlightSegment } from './highlights'
