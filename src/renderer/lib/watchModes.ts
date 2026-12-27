/** The ways to watch a match, as the picker says them: on the loading screen (picked while it loads) and over the ice. */
import type { WatchMode } from '../../render2d/playbackDirector'

/**
 * How long each way of watching takes. Typical for any night, never this one: the real length of tonight's cut says
 * how many goals there are, or that it goes to overtime (measured over full games: 68-70, 15-16, 5-7, 1-2.4 min).
 */
export const WATCH_MODES: ReadonlyArray<{ mode: WatchMode; title: string; time: string; desc: string }> = [
  { mode: 'full', title: 'Full Game', time: '~70 min', desc: 'Every shift, drama at 1×' },
  { mode: 'extended', title: 'Extended', time: '~15 min', desc: 'Every chance, save, penalty and hit' },
  { mode: 'comprehensive', title: 'Comprehensive', time: '~6 min', desc: 'Goals, big saves, fights, posts, big hits' },
  { mode: 'key', title: 'Key Moments', time: '1 to 3 min', desc: 'Goals only' },
]
