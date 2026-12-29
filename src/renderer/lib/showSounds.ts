/**
 * The sounds of the shows around a game (pure): the pregame show and what follows a series.
 * The parts and their seconds are the picture's own (render2d/broadcast/pregameScript, render3d/cup), so
 * the lights go out with the lamps and the building falls silent when the anthem starts.
 */
import { SHOW_SECS, callAt, numberTimes, type PartTime } from '../../render2d/broadcast/pregameScript'
import type { Mood } from './crowdModel'
import type { SfxBus, SfxKey } from './sfxPlan'

export interface ShowCue { at: number; key: SfxKey; gain: number; x: number; y: number; bus: SfxBus; duck?: number }
export interface ShowSound {
  cues: ShowCue[]
  /** The moods of the building `s` seconds in. */
  mood: (s: number) => Partial<Record<Mood, number>>
}

const smooth = (a: number, b: number, s: number): number => { const k = Math.max(0, Math.min(1, (s - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Up over `rise` s from `a`, down over `fall` s to `b`. */
const hump = (s: number, a: number, b: number, rise: number, fall: number): number => smooth(a, a + rise, s) * (1 - smooth(b - fall, b, s))

/** Repeatable 0..1. */
function dice(seed: number): () => number {
  let a = (seed | 0) || 1
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** Men called out one by one: the crowd's shout per name. */
const STARTERS = 6

export function planShowSound(order: readonly PartTime[], seed: number): ShowSound {
  const r = dice(seed)
  const cues: ShowCue[] = []
  const add = (at: number, key: SfxKey, gain: number, x = 0, y = 0, bus: SfxBus = 'fx', duck?: number): void => { cues.push({ at, key, gain, x, y, bus, ...(duck ? { duck } : {}) }) }
  for (const p of order) {
    const secs = p.to - p.from
    if (p.name === 'warmup' || p.name === 'rookie') {
      // two ends of men shooting and passing (one lap alone for the rookie: only his skates)
      const per = p.name === 'warmup' ? 2.6 : 0
      for (let t = 0.4; t < secs - 0.3; t += (0.5 + r()) / Math.max(0.5, per)) {
        const x = (r() < 0.5 ? -1 : 1) * (0.35 + 0.55 * r()), y = r() * 1.6 - 0.8, k = r()
        if (!per) { add(p.from + t, 'skate_stride', 0.55, x * 0.5, y); continue }
        if (k < 0.3) add(p.from + t, 'shot_wrist', 0.5 + 0.25 * r(), x, y)
        else if (k < 0.5) { add(p.from + t, 'stick_pass', 0.55, x, y); add(p.from + t + 0.35, 'stick_receive', 0.45, x * 0.8, -y) }
        else if (k < 0.65) add(p.from + t, 'boards_puck', 0.4 + 0.3 * r(), Math.sign(x) * 0.98, y)
        else if (k < 0.72) add(p.from + t, 'post', 0.45, Math.sign(x) * 0.94, 0)
        else add(p.from + t, k < 0.85 ? 'skate_stop' : 'skate_stride', 0.5, x, y)
      }
    }
    if (p.name === 'lights') {
      add(p.from + 0.05, 'lights_out', 1, 0, 0.6)
      add(p.from + 0.55, 'lights_out', 0.7, -0.5, 0.6)
      add(p.from + 0.5, 'crowd_cheer', 0.8, 0, 0, 'crowd')
      if (secs > 6) add(p.from + secs * 0.55, 'crowd_clap', 0.9, 0, 0, 'crowd')
    }
    if (p.name === 'banner') {
      add(p.from + 0.8, 'crowd_roar', 0.85, 0, 0, 'crowd')
      add(p.from + 0.9, 'reveal', 0.8, 0, 0.6, 'crowd')
      if (secs > 10) add(p.from + secs * 0.6, 'crowd_cheer', 0.8, 0, 0, 'crowd')
    }
    if (p.name === 'number') {
      const T = numberTimes(secs), sticks = (a: number, b: number): void => { for (let t = a; t < b; t += 0.13 + 0.16 * r()) add(p.from + t, 'stick_pass', 0.22 + 0.16 * r(), (r() < 0.5 ? -1 : 1) * (0.25 + 0.05 * r()), r() * 0.9 - 0.45) }
      if (T.stop > 0) { add(p.from + T.stop * 0.35, 'crowd_cheer', 0.7, 0, 0, 'crowd'); add(p.from + T.stop, 'crowd_roar', 0.85, 0, 0, 'crowd'); sticks(T.stop - 2, T.stop + 1.4) }
      add(p.from + T.board + 0.5, 'crowd_clap', 0.8, 0, 0, 'crowd')
      add(p.from + T.rise + 0.4, 'reveal', 0.7, 0, 0.6, 'crowd')
      add(p.from + T.rise + 0.6, 'crowd_roar', 0.8, 0, 0, 'crowd')
      sticks(T.rise + 0.8, T.home - 0.3)
    }
    if (p.name === 'ceremony') {
      const [intros, anthem] = SHOW_SECS.full.ceremony!
      for (let i = 0; i < STARTERS; i++) add(p.from + callAt(i, STARTERS, intros) + 0.35, i === STARTERS - 1 ? 'crowd_roar' : 'crowd_cheer', i === STARTERS - 1 ? 0.7 : 0.55 + 0.06 * i, 0, 0, 'crowd')
      add(p.from + intros + anthem - 0.1, 'crowd_roar', 0.8, 0, 0, 'crowd')
      // sticks on the ice on the way to the dot
      for (let i = 0; i < 6; i++) add(p.from + intros + anthem + 2.6 + i * 0.27 + r() * 0.06, 'stick_pass', 0.35, r() * 0.3 - 0.15, r() * 0.4 - 0.2)
    }
  }
  cues.sort((a, b) => a.at - b.at)
  return {
    cues,
    mood: (s) => {
      const p = order.find((q) => s >= q.from && s < q.to)
      if (!p) return {}
      const t = s - p.from, secs = p.to - p.from
      switch (p.name) {
        case 'rookie': return { up: 0.3 * hump(t, 0.5, secs, 1.5, 2) }
        case 'warmup': return {}
        case 'lights': return { up: 0.55 * smooth(0.2, 1.2, t) * (1 - 0.45 * smooth(2.5, 5, t)), lift: 0.6 * smooth(0, 1.5, t), clap: secs > 6 ? 0.7 * hump(t, secs * 0.5, secs, 1, 0.8) : 0 }
        case 'banner': return { up: 0.45 + 0.4 * hump(t, 0.6, secs, 2, 3), lift: 0.4 }
        case 'number': { const T = numberTimes(secs); return { up: 0.3 + 0.35 * hump(t, Math.max(0, T.stop - 2), T.board + 0.5, 1.5, 1) + 0.35 * hump(t, T.rise, secs, 1.5, 2), clap: 0.6 * hump(t, T.board, secs, 1, 2), lift: 0.3 } }
        case 'ceremony': {
          const [intros, anthem] = SHOW_SECS.full.ceremony!
          return {
            up: 0.45 * (1 - smooth(intros - 0.6, intros + 0.6, t)) + 0.7 * smooth(intros + anthem - 0.3, intros + anthem + 0.4, t) * (1 - 0.7 * smooth(secs - 3, secs, t)),
            hush: hump(t, intros - 0.6, intros + anthem, 1.2, 0.4),
          }
        }
      }
    },
  }
}

export interface AfterSoundInput {
  parts: ReadonlyArray<{ name: string; from: number; to: number }>
  homeWon: boolean
  /** The GM's club in a Cup final; absent after any other series. */
  cup?: 'won' | 'lost'
}

/** The handshake line, and the Cup. */
export function planAfterSound(o: AfterSoundInput, seed: number): ShowSound {
  const r = dice(seed), cues: ShowCue[] = [], last = o.parts[o.parts.length - 1]
  const add = (at: number, key: SfxKey, gain: number, bus: SfxBus = 'crowd', duck?: number): void => { cues.push({ at, key, gain, x: 0, y: 0.6, bus, ...(duck ? { duck } : {}) }) }
  // whose night it is in this building: the home crowd's, or the few who travelled
  const theirs: SfxKey = o.homeWon ? 'crowd_cheer' : 'crowd_away'
  const big = !!o.cup && o.homeWon
  for (const p of o.parts) {
    const mid = p.from + Math.min(1.2, (p.to - p.from) / 2)
    if (p.name.startsWith('shake')) {
      for (let i = 0; i < Math.floor((p.to - p.from) / 0.9); i++) cues.push({ at: p.from + 0.4 + i * 0.9 + r() * 0.4, key: r() < 0.5 ? 'stick_receive' : 'hat_land', gain: 0.3, x: r() * 0.3 - 0.15, y: 0, bus: 'fx' })
      if (p.name === 'shake-captains') add(mid, theirs, 0.5)
    } else if (/lift|mob|best|^captain/.test(p.name)) add(mid, big ? 'crowd_roar' : theirs, 0.9)
    else if (/^(lap|pass)-/.test(p.name)) add(mid, theirs, 0.6 + 0.2 * r())
    else if (p.name === 'picture') add(mid, big ? 'crowd_roar' : theirs, 0.8)
  }
  if (big && o.parts[0]) {
    cues.push({ at: o.parts[0].from + 0.3, key: 'horn_goal', gain: 0.85, x: 0, y: 0.9, bus: 'fx', duck: 4.5 })
    add(o.parts[0].from + 0.3, 'crowd_roar', 1)
  }
  cues.sort((a, b) => a.at - b.at)
  const end = last?.to ?? 0
  const up = o.homeWon ? (o.cup ? 0.72 : 0.42) : 0.04
  return {
    cues,
    mood: (s) => {
      const p = o.parts.find((q) => s >= q.from && s < q.to)
      const shake = p?.name.startsWith('shake') ?? false
      // respect while they shake hands; a beaten building stays to clap, quietly
      const soft = shake ? 0.55 : 1
      return {
        up: up * soft * (o.cup ? 1 : 1 - 0.5 * Math.min(1, s / 20)) * (1 - 0.4 * smooth(end - 3, end, s)),
        clap: shake ? 0.55 : o.homeWon ? 0.35 : 0.15,
        hush: o.homeWon ? 0 : 0.45,
      }
    },
  }
}
