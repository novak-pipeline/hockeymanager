/** How the action clips sit on the skating core (docs/handoff/skating.md, "How an action plugs in"). Pure data. */
import { CLIPS } from '../animCatalog'

/** What an action asks of the body under it. Ft and rad; sides are the BLADE's side (authored left-handed). Every field is scaled by the clip's fade. */
export interface BodyAsk {
  /** Hips lower. */
  drop?: number
  /** Weight moved: + the way he faces, + to his blade side. */
  ahead?: number
  side?: number
  /** Added to the trunk: pitch forward, turn toward the blade side. */
  lean?: number
  turn?: number
  /** The pelvis turned toward the blade side, apart from `turn` (a load winds the two by different amounts). */
  hips?: number
  /** Skates further apart; which one leads (-1 the far one .. +1 the blade-side one). */
  width?: number
  lead?: number
  /** A skate off the ice behind him: +1 the blade-side one, -1 the far one. */
  kick?: number
}
/** Set when the action starts and fixed through it (`layer.play(name, { args })`). */
export interface ActionArgs { strength: number; variant: number; aim: number }
export const NO_ARGS: ActionArgs = { strength: 0.5, variant: 0, aim: 0 }
export interface ActionPlug {
  /** `skate`: he keeps striding. `set`: he finishes the push he is in and glides on two edges. `clip`: the clip has the whole man. */
  legs: 'skate' | 'set' | 'clip'
  /** The clip's share of his trunk and head (1 = as authored). */
  trunk?: number
  /** How far he is bent over stays this much his own (0..1). */
  bend?: number
  ask?: (t: number, contact: number, args: ActionArgs) => BodyAsk
}
/** Clips that are only skating: the core does these itself. */
export const SKATED = new Set(['skate_start', 'hockey_stop', 'skate_stride', 'skate_glide', 'skate_crossover_L', 'skate_crossover_R', 'skate_back', 'skate_idle'])

export const ACTION_PLUGS: Record<string, ActionPlug> = {
  stickhandle: { legs: 'skate', trunk: 0.35 },
  pass: { legs: 'set', trunk: 0.8, bend: 0.7 },
  shot_wrist: { legs: 'set' }, shot_wrist_b: { legs: 'set' }, shot_snap: { legs: 'set' }, shot_snap_b: { legs: 'set' },
  shot_onetimer: { legs: 'set' }, shot_backhand: { legs: 'set' }, shot_tip: { legs: 'set' },
  shot_slap: { legs: 'set' }, shot_slap_b: { legs: 'set' },
  poke: { legs: 'set', bend: 0.7 },
  deke_toedrag: { legs: 'skate', bend: 0.7 }, deke_wide: { legs: 'skate', bend: 0.7 }, deke_fb: { legs: 'skate', bend: 0.7 }, deke_fake: { legs: 'skate', bend: 0.7 },
}
export function plugFor(clip: string): ActionPlug | null {
  if (SKATED.has(clip) || CLIPS[clip]?.base) return null
  return ACTION_PLUGS[clip] ?? { legs: CLIPS[clip]?.mask === 'full' || CLIPS[clip]?.mask === 'lower' ? 'clip' : 'skate' }
}
export function addAsk(into: Required<BodyAsk>, a: BodyAsk, w: number): void {
  for (const k of Object.keys(a) as (keyof BodyAsk)[]) into[k] += (a[k] ?? 0) * w
}
export const noAsk = (): Required<BodyAsk> => ({ drop: 0, ahead: 0, side: 0, lean: 0, turn: 0, hips: 0, width: 0, lead: 0, kick: 0 })
