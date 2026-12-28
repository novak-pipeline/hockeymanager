/**
 * MatchSfx — the watched game's soundscape (Web Audio).
 *
 * Two sources, one mix:
 *   - RECORDED (when `npm run build:sfx` has been run, or an audio pack is installed): CC0
 *     recordings, levelled and encoded by scripts/sfx, read through window.hockey.sfx
 *     (src/main/sfxArt.ts). Each sound has 3–6 variants, picked without an immediate repeat and
 *     jittered in pitch and level per hit; the crowd's beds lie under everything, each played as
 *     overlapping stretches from anywhere in its recording, so nothing ever comes round again.
 *   - PROCEDURAL (the fallback, no files): every sound synthesised from oscillators, filtered
 *     noise and envelopes — the methods pass()/shot()/save()/goalHorn()/whistle()/puckDrop()/crowd().
 *
 * The mix: effects bus (per-hit stereo pan + distance level/brightness, how hard it was, an arena
 * reverb send that grows with distance) and crowd bus (beds through a duck gain, one-offs on top)
 * → master → a fast compressor → a ceiling no sample can pass → speakers. Master / effects / crowd volumes come from Settings (matchAudio.ts).
 *
 * One AudioContext per watched game; it is created lazily and kept SUSPENDED until resume()
 * is called from a user gesture (browser autoplay policy). Pure helpers are exported for tests.
 */
import { SFX_KEYS, VariantPicker, hardness, jitter, spatial, type SfxBus, type SfxKey } from './sfxPlan'
import { BED_LAYERS, GRAIN_FADE_S, crowdMix, nextGrain, type BedLayer, type CrowdMix } from './crowdModel'
import { DEFAULT_MATCH_AUDIO, type MatchAudioPrefs } from './matchAudio'

// ── Pure helpers (no AudioContext — safe in Node / Vitest) ─────────────────

/**
 * Build a simple linear ADSR envelope value at time `t` (seconds).
 * Returns a gain multiplier in [0, 1].
 */
export function adsrValue(
  t: number,
  attack: number,
  decay: number,
  sustain: number,
  release: number,
  totalDuration: number,
): number {
  const releaseStart = totalDuration - release
  if (t < 0) return 0
  if (t < attack) return t / attack
  if (t < attack + decay) return 1 - ((t - attack) / decay) * (1 - sustain)
  if (t < releaseStart) return sustain
  if (t < totalDuration) return sustain * (1 - (t - releaseStart) / release)
  return 0
}

/**
 * Clamp a value to [lo, hi].
 */
export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Map a danger level (0..1) to a shot snap gain multiplier (0.4..1.0).
 * Pure — no AudioContext dependency.
 */
export function dangerToSnapGain(danger: number): number {
  return 0.4 + clamp(danger, 0, 1) * 0.6
}

/**
 * Map a danger level (0..1) to a shot whoosh gain (0..0.35).
 * Pure — no AudioContext dependency.
 */
export function dangerToWhooshGain(danger: number): number {
  return clamp(danger, 0, 1) * 0.35
}

/**
 * Map a crowd excitement level (0..1) to a bandpass centre frequency (Hz).
 * At level 0 → 300 Hz; at level 1 → 1200 Hz.
 * Pure.
 */
export function crowdFrequency(level: number): number {
  return 300 + clamp(level, 0, 1) * 900
}

// ── AudioContext guard ──────────────────────────────────────────────────────

/** Returns true when running in a browser with AudioContext available. */
function hasAudioContext(): boolean {
  return (
    typeof window !== 'undefined' &&
    (typeof AudioContext !== 'undefined' || typeof (window as unknown as Record<string, unknown>)['webkitAudioContext'] !== 'undefined')
  )
}

// ── MatchSfx ───────────────────────────────────────────────────────────────

/** Matches src/main/sfxArt.ts SFX_FILE (minus the manifest): `<sound>_<n>.ogg`. */
const SAMPLE_FILE = /^[a-z]{1,16}(?:_[a-z]{1,16}){0,3}_\d{1,2}\.ogg$/

interface SfxBridge { file(name: string): Promise<Uint8Array | null> }
function sfxBridge(): SfxBridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { hockey?: { sfx?: SfxBridge } }).hockey?.sfx ?? null
}

/** Decoded recordings, shared by every player this session (AudioBuffers outlive contexts). */
const SAMPLES = new Map<SfxKey, AudioBuffer[]>()
const LOADING = new Map<SfxKey, Promise<void>>()
let MANIFEST: Promise<Record<string, { files?: Array<{ file?: unknown }> }> | null> | null = null

/**
 * Read + decode recorded sounds (once per session each; all of them, or only `keys`). Null when there
 * is no build/pack or no bridge: the game keeps the procedural sounds. A sound with no decodable
 * variant is left out and falls back on its own.
 */
export async function loadRecordedSfx(ctx: BaseAudioContext, keys: readonly SfxKey[] = SFX_KEYS): Promise<Map<SfxKey, AudioBuffer[]> | null> {
  const b = sfxBridge()
  if (!b) return null
  MANIFEST ??= (async () => {
    try {
      const raw = await b.file('manifest.json')
      return raw ? (JSON.parse(new TextDecoder().decode(raw)) as { sounds?: Record<string, { files?: Array<{ file?: unknown }> }> }).sounds ?? null : null
    } catch { return null }
  })()
  const sounds = await MANIFEST
  if (!sounds) { MANIFEST = null; return null } // (asked again next time: a pack may be installed while the game runs)
  await Promise.all(keys.map((key) => {
    let p = LOADING.get(key)
    if (!p) {
      p = (async () => {
        const files = (sounds[key]?.files ?? []).map((f) => f.file).filter((f): f is string => typeof f === 'string' && SAMPLE_FILE.test(f))
        const bufs = await Promise.all(files.map(async (f) => {
          try {
            const bytes = await b.file(f)
            return bytes ? await ctx.decodeAudioData(bytes.slice().buffer as ArrayBuffer) : null
          } catch { return null }
        }))
        const ok = bufs.filter((x): x is AudioBuffer => x !== null)
        if (ok.length) SAMPLES.set(key, ok)
      })()
      LOADING.set(key, p)
    }
    return p
  }))
  return SAMPLES.size ? SAMPLES : null
}

/** Recorded mix levels per sound (linear, before the cue's own gain): the broadcast balance. */
export const SOUND_LEVEL: Partial<Record<SfxKey, number>> = {
  // skates and stick taps sit a step hotter than a broadcast's "texture" level: at 0.6 the
  // quiet strides fell under the crowd beds and read as wash, not as a man skating (owner reel
  // review 2026-11-04; demo: stride median 5.1 -> 7.8 LU over the crowd, goal jump 13.0 -> 11.8 LU)
  skate_stride: 0.72, skate_stop: 0.85, skate_cross: 0.75,
  stick_handle: 0.75, stick_pass: 0.85, stick_receive: 0.78,
  shot_wrist: 0.85, shot_slap: 1.0,
  save_pad: 0.85, save_glove: 0.8, save_blocker: 0.85,
  post: 0.95, boards_puck: 0.9, glass_puck: 0.8, boards_body: 1.0, glass_body: 1.0,
  check: 0.9, fight_punch: 0.75, fight_scuffle: 0.6,
  whistle: 0.6, puck_drop: 0.75, horn_period: 0.9, horn_goal: 1.2, organ: 0.55,
  crowd_roar: 1.1, crowd_cheer: 0.7, crowd_swell: 0.65, crowd_groan: 0.75, crowd_boo: 0.75, crowd_away: 0.5, crowd_clap: 0.6,
  bed_calm: 1, bed_murmur: 1, bed_hot: 1, bed_room: 1, bed_chant: 1, bed_roar: 1, bed_boo: 1,
  phone_ring: 0.7, phone_text: 0.7, lights_out: 0.9, drum_air: 0.7, ball_pop: 0.8, reveal: 0.7, pack_tear: 0.8, card_flip: 0.8, hat_land: 0.6,
}

/**
 * The bus-level constants of the mix: gain into the limiter, the beds' level under the one-shots,
 * the arena reverb send, the limiter, and the ceiling (linear) no sample gets past. Tuned from the
 * offline renders (npm run build:sfx -- --demo), which play these very classes into a file.
 */
export const MIX = { makeup: 2.05, bedLevel: 0.76, reverbSend: 0.22, limiterThresholdDb: -9, limiterRatio: 6, ceiling: 0.84 } as const

/** The ceiling's curve: straight up to 0.6 of it, then bending over, never past it. */
export function ceilingCurve(ceiling = MIX.ceiling, n = 4097): Float32Array<ArrayBuffer> {
  const out = new Float32Array(n), knee = 0.6 * ceiling, room = ceiling - knee
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x)
    out[i] = Math.sign(x) * (a <= knee ? a : knee + room * Math.tanh((a - knee) / room))
  }
  return out
}

/** Max simultaneous one-shot voices; skate/stick taps give way first. */
const VOICE_CAP = 28
const MINOR = (k: SfxKey): boolean => k.startsWith('skate') || k === 'stick_handle' || k === 'stick_receive' || k === 'puck_drop'

/** Time constants of a bed's level (s): a roar is there in under half a second. */
export const BED_UP_S = 0.13
export const BED_DOWN_S = 0.55

const QUIET_HOUSE: CrowdMix = crowdMix(0.2, 0, { up: 0, lift: 0, boo: 0, hush: 0, clap: 0 }, { playoff: false, size: 0.85 })

/** Equal-power fade in or out, for stretches that cross into each other. */
function fadeCurve(up: boolean): Float32Array<ArrayBuffer> {
  const n = 33, c = new Float32Array(n)
  for (let i = 0; i < n; i++) c[i] = Math.sin(((up ? i : n - 1 - i) / (n - 1)) * Math.PI / 2)
  return c
}

/** One layer of the crowd: its level, where the next stretch starts (context time) and what is sounding. */
interface Bed { gain: GainNode; next: number; last: number | null; live: Set<AudioBufferSourceNode> }

export class MatchSfx {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private fxBus: GainNode | null = null
  private crowdBus: GainNode | null = null
  private bedDuck: GainNode | null = null
  private reverbSend: GainNode | null = null
  private enabled: boolean = true
  private volume: number = 0.7
  private prefs: MatchAudioPrefs = { ...DEFAULT_MATCH_AUDIO }

  // Recorded set (null = procedural fallback)
  private samples: Map<SfxKey, AudioBuffer[]> | null = null
  private picker = new VariantPicker()
  private voices = 0
  private beds = new Map<BedLayer, Bed>()
  private crowdWanted = false
  private lastHum = -1
  private lastMix: CrowdMix = QUIET_HOUSE
  /** The level each bed was last sent to. */
  private bedAt = new Map<BedLayer, number>()

  // Crowd ambient state (procedural)
  private crowdSource: AudioBufferSourceNode | null = null
  private crowdGain: GainNode | null = null
  private crowdFilter: BiquadFilterNode | null = null
  private crowdBuffer: AudioBuffer | null = null

  constructor() {
    // Lazily created — no AudioContext until resume()
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /** True once the recorded set is loaded (otherwise every cue is procedural). */
  get recorded(): boolean {
    return this.samples !== null
  }

  setEnabled(b: boolean): void {
    this.enabled = b
    if (!b) {
      this.masterGain?.gain.setValueAtTime(0, this._ctx()?.currentTime ?? 0)
      this._stopCrowd()
      this._stopBeds()
      this.lastHum = -1
    } else {
      this._applyMaster()
      if (this.crowdWanted) this.setCrowd(this.lastMix)
    }
  }

  /** Overall level multiplier (0.7 = unity) — the booth's duck used it; kept for that API. */
  setVolume(v: number): void {
    this.volume = clamp(v, 0, 1)
    this._applyMaster()
  }

  /** Master / effects / crowd from Settings (matchAudio.ts); applies live. */
  setPrefs(p: MatchAudioPrefs): void {
    this.prefs = { master: clamp(p.master, 0, 1), effects: clamp(p.effects, 0, 1), crowd: clamp(p.crowd, 0, 1) }
    const ctx = this.ctx
    if (!ctx) return
    this._applyMaster()
    this.fxBus?.gain.setTargetAtTime(this.prefs.effects, ctx.currentTime, 0.05)
    this.crowdBus?.gain.setTargetAtTime(this.prefs.crowd, ctx.currentTime, 0.05)
  }

  /** Load the recorded set (if built), or only some of its sounds; resolves true when it is in use. */
  async loadRecorded(keys?: readonly SfxKey[]): Promise<boolean> {
    const ctx = this._ctx()
    if (!ctx) return false
    this.samples = await loadRecordedSfx(ctx, keys)
    return this.samples !== null
  }

  /**
   * Play one planned cue. `x`,`y` = rink position; `listenerX` = where the broadcast is looking;
   * `hard` = how hard it really was (0..1; left out, as recorded).
   * Without the recorded set the cue falls back to today's procedural sound (or silence).
   */
  play(key: SfxKey, gain: number, x: number, y: number, bus: SfxBus, listenerX: number, hard?: number): void {
    const ctx = this._ready()
    if (!ctx) return
    const bufs = this.samples?.get(key)
    if (!bufs) { this._procedural(key, gain); return }
    if (this.voices >= VOICE_CAP && MINOR(key)) return
    const buf = bufs[this.picker.pick(key, bufs.length)]!
    const j = jitter(key)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const hit = hard === undefined ? null : hardness(key, hard)
    src.playbackRate.value = j.rate * (hit?.rate ?? 1)
    const g = ctx.createGain()
    g.gain.value = clamp(gain, 0, 1.5) * (SOUND_LEVEL[key] ?? 0.7) * Math.pow(10, j.gainDb / 20)
    let tail: AudioNode = g
    src.connect(g)
    if (bus === 'fx') {
      const sp = spatial(x, y, listenerX)
      g.gain.value *= sp.gain
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = Math.min(sp.lowpassHz, hit?.lowpassHz ?? 20000)
      const pan = ctx.createStereoPanner()
      pan.pan.value = sp.pan
      g.connect(lp)
      lp.connect(pan)
      tail = pan
      if (this.reverbSend) {
        const wet = ctx.createGain()
        wet.gain.value = sp.wet
        tail.connect(wet)
        wet.connect(this.reverbSend)
      }
      tail.connect(this.fxBus!)
    } else {
      // crowd one-offs come from the stands all round: a gentle spread, no distance cue
      const pan = ctx.createStereoPanner()
      pan.pan.value = (Math.random() * 2 - 1) * 0.15
      g.connect(pan)
      pan.connect(this.crowdBus!)
    }
    this.voices++
    src.onended = () => { this.voices--; try { src.disconnect(); g.disconnect() } catch { /* gone */ } }
    src.start()
  }

  /**
   * Start the crowd (recorded beds, or the procedural hum). Safe to call before the context
   * has resumed or the recordings have loaded: the crowd is WANTED from here on, and setCrowd()
   * (the soundscape calls it several times a second) brings the beds up once it can.
   */
  startCrowd(mix: CrowdMix = QUIET_HOUSE): void {
    this.crowdWanted = true
    this.setCrowd(mix)
  }

  private _startBeds(ctx: AudioContext): void {
    if (!this.samples) return
    this._stopCrowd() // the procedural hum gives way to the recordings
    for (const key of BED_LAYERS) {
      if (this.beds.has(key) || !this.samples.get(key)) continue
      const gain = ctx.createGain()
      gain.gain.value = 0
      gain.connect(this.bedDuck!)
      const bed: Bed = { gain, next: ctx.currentTime, last: null, live: new Set() }
      this.beds.set(key, bed)
      // two ahead: when one ends, the one after the next is laid down
      this._grain(ctx, key, bed)
      this._grain(ctx, key, bed)
    }
  }

  /** Lay the next stretch of a bed over the end of the last (crowdModel.ts nextGrain). */
  private _grain(ctx: AudioContext, key: BedLayer, bed: Bed): void {
    const bufs = this.samples?.get(key)
    if (!bufs || this.beds.get(key) !== bed) return
    const buf = bufs[this.picker.pick(key, bufs.length)]!
    const g = nextGrain(buf.duration, bed.last, Math.random)
    const first = bed.last === null
    // (the page slept past the seam: start again from now)
    const at = Math.max(bed.next, ctx.currentTime)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true // the recording is seamless; a stretch may run over its end
    src.playbackRate.value = g.rate
    const env = ctx.createGain()
    env.gain.setValueAtTime(0, 0)
    env.gain.setValueCurveAtTime(fadeCurve(true), at, first ? 0.3 : GRAIN_FADE_S)
    env.gain.setValueCurveAtTime(fadeCurve(false), at + g.seconds - GRAIN_FADE_S, GRAIN_FADE_S)
    const pan = ctx.createStereoPanner()
    pan.pan.value = g.pan
    src.connect(env)
    env.connect(pan)
    pan.connect(bed.gain)
    src.start(at, g.offset)
    src.stop(at + g.seconds)
    bed.live.add(src)
    bed.last = g.offset
    bed.next = at + g.seconds - GRAIN_FADE_S
    src.onended = () => {
      bed.live.delete(src)
      try { src.disconnect(); env.disconnect(); pan.disconnect() } catch { /* gone */ }
      if (this.ctx === ctx) this._grain(ctx, key, bed)
    }
  }

  /** The crowd's layers (crowdModel.ts). A layer comes up fast and goes down slowly, the way people do. */
  setCrowd(mix: CrowdMix): void {
    this.lastMix = mix
    if (!this.crowdWanted) return
    const ctx = this._ready()
    if (!ctx) return
    if (!this.samples) {
      // procedural: one hum, moved only when the level really changes
      const q = Math.round(Math.min(1, 0.45 * mix.bed_hot + 0.3 * mix.bed_roar + 0.15 * (mix.bed_calm + mix.bed_murmur)) * 20) / 20
      if (q !== this.lastHum) { this.lastHum = q; this.crowd(0.12 + 0.6 * q) }
      return
    }
    if (this.beds.size === 0) this._startBeds(ctx)
    for (const [key, b] of this.beds) {
      const v = mix[key] * MIX.bedLevel * (SOUND_LEVEL[key] ?? 1)
      const was = this.bedAt.get(key) ?? 0
      if (Math.abs(v - was) < 0.002) continue
      this.bedAt.set(key, v)
      b.gain.gain.setTargetAtTime(v, ctx.currentTime, v > was ? BED_UP_S : BED_DOWN_S)
    }
  }

  /** Duck the crowd beds under a whistle/horn for `seconds` (-4.5 dB, quick in, eased out). */
  duck(seconds: number): void {
    const ctx = this.ctx
    if (!ctx || !this.bedDuck) return
    const g = this.bedDuck.gain
    const t = ctx.currentTime
    g.cancelScheduledValues(t)
    g.setTargetAtTime(0.6, t, 0.03)
    g.setTargetAtTime(1, t + seconds, 0.4)
  }

  /** Silence the crowd (leaving the game); startCrowd() brings it back. */
  stopCrowd(): void {
    this.crowdWanted = false
    this.lastHum = -1
    this._stopBeds()
    this._stopCrowd()
  }

  /**
   * Must be called from a user-gesture handler (click, keydown, etc.) to
   * unlock the AudioContext for playback.
   */
  resume(): void {
    const ctx = this._ctx()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume()
    }
  }

  /** Short wood-click puck pass: filtered noise burst ~30 ms. */
  pass(): void {
    const ctx = this._ready()
    if (!ctx) return

    const dur = 0.03
    const buf = this._whiteNoise(ctx, dur)

    const src = ctx.createBufferSource()
    src.buffer = buf

    // High-pass to give a woody click character
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 2400
    hp.Q.value = 1.2

    const env = ctx.createGain()
    const t = ctx.currentTime
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.6, t + 0.002)
    env.gain.exponentialRampToValueAtTime(0.001, t + dur)

    src.connect(hp)
    hp.connect(env)
    env.connect(this.fxBus!)
    src.start(t)
    src.stop(t + dur + 0.01)
  }

  /** Puck shot: sharp crack + brief whoosh scaled by danger (0..1). */
  shot(danger: number): void {
    const ctx = this._ready()
    if (!ctx) return

    const snapDur = 0.04
    const whooshDur = 0.18
    const t = ctx.currentTime

    // ── snap (transient click) ──
    const snapBuf = this._whiteNoise(ctx, snapDur)
    const snapSrc = ctx.createBufferSource()
    snapSrc.buffer = snapBuf

    const snapFilter = ctx.createBiquadFilter()
    snapFilter.type = 'bandpass'
    snapFilter.frequency.value = 3500
    snapFilter.Q.value = 0.8

    const snapEnv = ctx.createGain()
    const snapGain = dangerToSnapGain(danger)
    snapEnv.gain.setValueAtTime(0, t)
    snapEnv.gain.linearRampToValueAtTime(snapGain, t + 0.003)
    snapEnv.gain.exponentialRampToValueAtTime(0.001, t + snapDur)

    snapSrc.connect(snapFilter)
    snapFilter.connect(snapEnv)
    snapEnv.connect(this.fxBus!)
    snapSrc.start(t)
    snapSrc.stop(t + snapDur + 0.01)

    // ── whoosh (falling noise sweep) ──
    const whooshGainVal = dangerToWhooshGain(danger)
    if (whooshGainVal > 0.01) {
      const whooshBuf = this._whiteNoise(ctx, whooshDur)
      const whooshSrc = ctx.createBufferSource()
      whooshSrc.buffer = whooshBuf

      const whooshFilter = ctx.createBiquadFilter()
      whooshFilter.type = 'bandpass'
      whooshFilter.frequency.setValueAtTime(4000, t)
      whooshFilter.frequency.exponentialRampToValueAtTime(400, t + whooshDur)
      whooshFilter.Q.value = 2

      const whooshEnv = ctx.createGain()
      whooshEnv.gain.setValueAtTime(whooshGainVal, t + 0.005)
      whooshEnv.gain.exponentialRampToValueAtTime(0.001, t + whooshDur)

      whooshSrc.connect(whooshFilter)
      whooshFilter.connect(whooshEnv)
      whooshEnv.connect(this.fxBus!)
      whooshSrc.start(t + 0.005)
      whooshSrc.stop(t + whooshDur + 0.01)
    }
  }

  /** Goalie pad save: low thud. */
  save(): void {
    const ctx = this._ready()
    if (!ctx) return

    const dur = 0.08
    const t = ctx.currentTime

    const buf = this._whiteNoise(ctx, dur)
    const src = ctx.createBufferSource()
    src.buffer = buf

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 350
    lp.Q.value = 0.7

    const env = ctx.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.55, t + 0.008)
    env.gain.exponentialRampToValueAtTime(0.001, t + dur)

    src.connect(lp)
    lp.connect(env)
    env.connect(this.fxBus!)
    src.start(t)
    src.stop(t + dur + 0.01)
  }

  /**
   * Classic arena goal horn: two-tone sawtooth stack, ~1.5 s with decay,
   * followed by a crowd swell.
   */
  goalHorn(): void {
    const ctx = this._ready()
    if (!ctx) return

    const t = ctx.currentTime
    const hornDur = 1.5

    // Classic two-tone: Bb3 (~233 Hz) + F4 (~349 Hz) — a minor sixth interval
    const freqs = [233, 349]
    for (const freq of freqs) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = freq

      // Layer in a slightly-detuned second oscillator for fatness
      const osc2 = ctx.createOscillator()
      osc2.type = 'sawtooth'
      osc2.frequency.value = freq * 1.008

      const env = ctx.createGain()
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(0.28, t + 0.06)
      env.gain.setValueAtTime(0.28, t + hornDur - 0.5)
      env.gain.exponentialRampToValueAtTime(0.001, t + hornDur)

      // Slight lowpass to round off the harsh sawtooth
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 1800

      osc.connect(lp)
      osc2.connect(lp)
      lp.connect(env)
      env.connect(this.fxBus!)

      osc.start(t)
      osc2.start(t)
      osc.stop(t + hornDur + 0.05)
      osc2.stop(t + hornDur + 0.05)
    }

    // Crowd swell after horn
    this.crowd(1.0)
    if (this.crowdGain) {
      const cg = this.crowdGain
      const ct = ctx.currentTime + hornDur
      cg.gain.setValueAtTime(cg.gain.value, ct)
      cg.gain.linearRampToValueAtTime(0.18, ct + 0.4)
      cg.gain.linearRampToValueAtTime(0.08, ct + 3.0)
    }
  }

  /**
   * Referee whistle: shrill dual-tone at ~2.2 kHz, ~400 ms.
   */
  whistle(): void {
    const ctx = this._ready()
    if (!ctx) return

    const t = ctx.currentTime
    const dur = 0.4

    // Two close frequencies for that characteristic whistle warble
    for (const freq of [2180, 2260]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq

      const env = ctx.createGain()
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(0.22, t + 0.015)
      env.gain.setValueAtTime(0.22, t + dur - 0.06)
      env.gain.linearRampToValueAtTime(0, t + dur)

      osc.connect(env)
      env.connect(this.fxBus!)
      osc.start(t)
      osc.stop(t + dur + 0.01)
    }
  }

  /** Puck drop: tiny hard tick. */
  puckDrop(): void {
    const ctx = this._ready()
    if (!ctx) return

    const dur = 0.015
    const t = ctx.currentTime

    const buf = this._whiteNoise(ctx, dur)
    const src = ctx.createBufferSource()
    src.buffer = buf

    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 5000
    bp.Q.value = 3

    const env = ctx.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.45, t + 0.002)
    env.gain.exponentialRampToValueAtTime(0.001, t + dur)

    src.connect(bp)
    bp.connect(env)
    env.connect(this.fxBus!)
    src.start(t)
    src.stop(t + dur + 0.01)
  }

  /**
   * Ambient crowd loop: looped brown-noise bed through bandpass.
   * `level` 0..1 controls gain and bandpass centre frequency.
   * Calling again updates the existing loop smoothly.
   */
  crowd(level: number): void {
    const ctx = this._ready()
    if (!ctx) return

    const targetGain = clamp(level, 0, 1) * 0.12
    const targetFreq = crowdFrequency(level)

    if (!this.crowdSource) {
      // Start the crowd loop for the first time
      this.crowdBuffer ??= this._brownNoise(ctx, 4.0)

      const src = ctx.createBufferSource()
      src.buffer = this.crowdBuffer
      src.loop = true

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = targetFreq
      filter.Q.value = 0.5

      const gainNode = ctx.createGain()
      gainNode.gain.setValueAtTime(0, ctx.currentTime)
      gainNode.gain.linearRampToValueAtTime(targetGain, ctx.currentTime + 0.5)

      src.connect(filter)
      filter.connect(gainNode)
      gainNode.connect(this.crowdBus!)
      src.start()

      this.crowdSource = src
      this.crowdGain = gainNode
      this.crowdFilter = filter
    } else {
      // Smooth-transition existing loop
      const now = ctx.currentTime
      this.crowdGain!.gain.linearRampToValueAtTime(targetGain, now + 0.8)
      this.crowdFilter!.frequency.linearRampToValueAtTime(targetFreq, now + 0.8)
    }
  }

  dispose(): void {
    this._stopCrowd()
    this._stopBeds()
    this.lastHum = -1
    if (this.ctx) {
      void this.ctx.close()
      this.ctx = null
      this.masterGain = null
      this.fxBus = null
      this.crowdBus = null
      this.bedDuck = null
      this.reverbSend = null
      this.voices = 0
    }
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  /** Lazily create (or return) the AudioContext and the mix graph. */
  private _ctx(): AudioContext | null {
    if (!hasAudioContext()) return null
    if (!this.ctx) {
      const Ctor =
        (typeof AudioContext !== 'undefined'
          ? AudioContext
          : (window as unknown as Record<string, unknown>)['webkitAudioContext']) as typeof AudioContext
      const ctx = new Ctor()
      this.ctx = ctx

      // master → limiter (a fast compressor; the browser adds make-up gain of its own, which the
      // trim behind it takes back) → the ceiling → speakers
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = MIX.limiterThresholdDb
      limiter.knee.value = 3
      limiter.ratio.value = MIX.limiterRatio
      limiter.attack.value = 0.002
      limiter.release.value = 0.18
      const trim = ctx.createGain()
      trim.gain.value = Math.pow(10, (MIX.limiterThresholdDb * (1 - 1 / MIX.limiterRatio) * 0.6) / 20)
      const ceiling = ctx.createWaveShaper()
      ceiling.curve = ceilingCurve()
      limiter.connect(trim)
      trim.connect(ceiling)
      ceiling.connect(ctx.destination)
      const master = ctx.createGain()
      master.connect(limiter)
      this.masterGain = master

      const fx = ctx.createGain()
      fx.gain.value = this.prefs.effects
      fx.connect(master)
      this.fxBus = fx
      const crowd = ctx.createGain()
      crowd.gain.value = this.prefs.crowd
      crowd.connect(master)
      this.crowdBus = crowd
      const duck = ctx.createGain()
      duck.connect(crowd)
      this.bedDuck = duck

      // the arena: a short synthetic hall on an effects send
      const verb = ctx.createConvolver()
      verb.buffer = arenaImpulse(ctx)
      const send = ctx.createGain()
      send.gain.value = MIX.reverbSend
      send.connect(verb)
      verb.connect(fx)
      this.reverbSend = send
      this._applyMaster()
    }
    return this.ctx
  }

  private _applyMaster(): void {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    const v = this.enabled ? this.prefs.master * (this.volume / 0.7) * MIX.makeup : 0
    this.masterGain.gain.setTargetAtTime(v, ctx.currentTime, 0.03)
  }

  private _stopBeds(): void {
    for (const b of this.beds.values()) {
      for (const src of b.live) { src.onended = null; try { src.stop() } catch { /* already stopped */ } try { src.disconnect() } catch { /* gone */ } }
      try { b.gain.disconnect() } catch { /* gone */ }
    }
    this.beds.clear()
    this.bedAt.clear()
  }

  /** No recorded set: today's procedural sound for the cue (or nothing). */
  private _procedural(key: SfxKey, gain: number): void {
    switch (key) {
      case 'stick_pass': this.pass(); break
      case 'shot_wrist': case 'shot_slap': this.shot(clamp((gain - 0.75) / 0.35, 0, 1)); break
      case 'save_pad': case 'save_glove': case 'save_blocker': this.save(); break
      case 'puck_drop': this.puckDrop(); break
      case 'whistle': case 'horn_period': this.whistle(); break
      case 'horn_goal': this.goalHorn(); break
      case 'crowd_roar': this.crowd(1.0); break
      case 'crowd_swell': case 'crowd_cheer': this.crowd(0.55); break
      case 'phone_ring': this._bell([[0, 660], [0.16, 520]]); break
      case 'phone_text': this._bell([[0, 880]]); break
      default: break
    }
  }

  /** Soft notes (second, Hz): the phone without recordings. */
  private _bell(notes: ReadonlyArray<readonly [number, number]>): void {
    const ctx = this._ready()
    if (!ctx) return
    for (const [at, freq] of notes) {
      const osc = ctx.createOscillator(), env = ctx.createGain(), t = ctx.currentTime + 0.01 + at
      osc.frequency.value = freq
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(0.1, t + 0.02)
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
      osc.connect(env)
      env.connect(this.fxBus!)
      osc.start(t)
      osc.stop(t + 0.25)
    }
  }

  /**
   * Return the AudioContext if it is running (not suspended), or null.
   * Silently skips playback when the context is suspended (pre-gesture).
   */
  private _ready(): AudioContext | null {
    if (!this.enabled) return null
    const ctx = this._ctx()
    if (!ctx) return null
    if (ctx.state === 'suspended') return null
    return ctx
  }

  /** Create a short white-noise buffer of the given duration (seconds). */
  private _whiteNoise(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sr = ctx.sampleRate
    const len = Math.ceil(sr * durationSec)
    const buf = ctx.createBuffer(1, len, sr)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1
    }
    return buf
  }

  /**
   * Create a loopable brown-noise buffer.
   * Brown noise = integrated white noise, good for crowd rumble.
   */
  private _brownNoise(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sr = ctx.sampleRate
    const len = Math.ceil(sr * durationSec)
    const buf = ctx.createBuffer(1, len, sr)
    const data = buf.getChannelData(0)
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.5 // normalise amplitude
    }
    return buf
  }

  private _stopCrowd(): void {
    try { this.crowdSource?.stop() } catch { /* already stopped */ }
    this.crowdSource = null
    this.crowdGain = null
    this.crowdFilter = null
  }
}

/**
 * A stereo arena impulse response: 25 ms pre-delay, ~1.9 s RT60, decorrelated noise that
 * darkens as it decays (the high end dies first in a big room). Values are pure maths.
 */
export function arenaImpulseData(sampleRate: number, seconds = 2.2, rt60 = 1.9, seed = 11): [Float32Array, Float32Array] {
  const n = Math.floor(sampleRate * seconds)
  const pre = Math.floor(sampleRate * 0.025)
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)]
  let s = seed
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (const ch of out) {
    let lp = 0
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sampleRate
      const env = Math.exp((-6.91 * t) / rt60)
      const a = Math.min(0.92, 0.25 + t * 0.6) // one-pole lowpass closing over time
      lp = lp * a + rnd() * (1 - a)
      ch[i] = (lp / Math.sqrt(1 - a)) * env * 0.5
    }
  }
  return out
}

function arenaImpulse(ctx: BaseAudioContext): AudioBuffer {
  const [l, r] = arenaImpulseData(ctx.sampleRate)
  const buf = ctx.createBuffer(2, l.length, ctx.sampleRate)
  buf.getChannelData(0).set(l)
  buf.getChannelData(1).set(r)
  return buf
}
