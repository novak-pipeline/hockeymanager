/**
 * Muted means silent. A stand-in AudioContext records which node feeds which and at what gain, so the test can
 * walk every way from a sound to the speakers. Nothing is played: there is no audio device in a test run.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MatchSfx } from './sfx'
import { SFX_KEYS, type SfxKey } from './sfxPlan'

class Param {
  v = 0
  constructor(v = 0) { this.v = v }
  get value(): number { return this.v }
  set value(x: number) { this.v = x }
  setValueAtTime(x: number): void { this.v = x }
  setTargetAtTime(x: number): void { this.v = x }
  linearRampToValueAtTime(x: number): void { this.v = Math.max(this.v, x) }
  exponentialRampToValueAtTime(): void { /* a tail */ }
  setValueCurveAtTime(c: Float32Array): void { this.v = Math.max(this.v, ...c) }
  cancelScheduledValues(): void { /* - */ }
  cancelAndHoldAtTime(): void { /* - */ }
}
class Node_ {
  out: Node_[] = []
  started = false
  gain = new Param(1)
  onended: (() => void) | null = null
  curve: Float32Array | null = null
  buffer: unknown = null
  loop = false
  type = ''
  params: Record<string, Param> = {}
  constructor(readonly kind: string) {
    for (const p of ['frequency', 'Q', 'detune', 'playbackRate', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release', 'delayTime', 'offset']) this.params[p] = new Param()
    Object.assign(this, this.params)
  }
  connect(n: Node_): Node_ { this.out.push(n); return n }
  disconnect(): void { this.out = [] }
  start(): void { this.started = true }
  stop(): void { /* - */ }
}
let made: FakeContext[] = []
class FakeContext {
  state = 'running'
  currentTime = 1
  sampleRate = 48000
  destination = new Node_('speakers')
  nodes: Node_[] = []
  constructor() {
    made.push(this)
    return new Proxy(this, {
      get: (t, k: string) => {
        if (k === 'createBuffer') return (ch: number, n: number, sr: number) => { const d = Array.from({ length: ch }, () => new Float32Array(n)); return { duration: n / sr, length: n, numberOfChannels: ch, sampleRate: sr, getChannelData: (c: number) => d[c]! } }
        if (typeof k === 'string' && k.startsWith('create')) return () => { const n = new Node_(k.slice(6)); t.nodes.push(n); return n }
        return (t as unknown as Record<string, unknown>)[k]
      },
      set: (t, k: string, v) => { (t as unknown as Record<string, unknown>)[k] = v; return true },
    })
  }
  resume(): Promise<void> { return Promise.resolve() }
  close(): Promise<void> { return Promise.resolve() }
  decodeAudioData(): Promise<unknown> { return Promise.resolve({ duration: 30, length: 1440000, numberOfChannels: 2, sampleRate: 48000 }) }
}

/** The loudest way from any started sound to the speakers (0 = nothing can be heard). */
function reach(ctx: FakeContext): number {
  const walk = (n: Node_, g: number, seen: Set<Node_>): number => {
    if (n.kind === 'speakers') return g
    if (seen.has(n)) return 0
    const next = new Set(seen).add(n), here = n.kind === 'Gain' ? g * n.gain.value : g
    return here === 0 ? 0 : Math.max(0, ...n.out.map((o) => walk(o, here, next)))
  }
  return Math.max(0, ...ctx.nodes.filter((n) => n.started).map((n) => walk(n, 1, new Set())))
}

const recorded = {
  file: async (n: string): Promise<Uint8Array | null> => n === 'manifest.json'
    ? new TextEncoder().encode(JSON.stringify({ sounds: Object.fromEntries(SFX_KEYS.map((k) => [k, { files: [{ file: `${k}_1.ogg` }] }])) }))
    : new Uint8Array([1]),
}
const everything = (sfx: MatchSfx): void => {
  sfx.startCrowd()
  for (const k of SFX_KEYS as readonly SfxKey[]) sfx.play(k, 1, 0, 0, k.startsWith('crowd') ? 'crowd' : 'fx', 0, 1)
  sfx.duck(1)
}

describe('muted is silent', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    made = []
    store.clear()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } })
    vi.stubGlobal('window', Object.assign(new EventTarget(), { AudioContext: FakeContext, hockey: { sfx: recorded }, setTimeout, clearTimeout }))
    vi.stubGlobal('AudioContext', FakeContext)
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  for (const set of ['recordings', 'built-in sounds'] as const) {
    it(`with the ${set}: heard at the usual volume, not at master zero, not when switched off`, async () => {
      const play = async (prep: (s: MatchSfx) => void): Promise<number> => {
        const sfx = new MatchSfx()
        prep(sfx)
        sfx.resume()
        if (set === 'recordings') expect(await sfx.loadRecorded()).toBe(true)
        everything(sfx)
        const loud = made.length ? reach(made[made.length - 1]!) : 0
        sfx.dispose()
        return loud
      }
      // (the walk does find a way to the speakers when the sound is on)
      expect(await play(() => { /* as it comes */ })).toBeGreaterThan(0.05)
      expect(await play((s) => s.setPrefs({ master: 0, effects: 1, crowd: 1 }))).toBe(0)
      expect(await play((s) => s.setEnabled(false))).toBe(0)
    })
  }

  it('turning the master down in the middle of a goal silences what is already sounding', async () => {
    const sfx = new MatchSfx()
    sfx.resume()
    await sfx.loadRecorded()
    everything(sfx)
    expect(reach(made[0]!)).toBeGreaterThan(0.05)
    sfx.setPrefs({ master: 0, effects: 1, crowd: 1 })
    expect(reach(made[0]!)).toBe(0)
    sfx.dispose()
  })

  it('the phone, the cards and the lottery start no audio at all at master zero', async () => {
    store.set('hockeyMatchAudio', JSON.stringify({ master: 0, effects: 1, crowd: 1 }))
    const m = await import('./momentSounds'), c = await import('./cardSounds')
    const stop = m.ringPhone()
    m.momentSound('reveal', 1)
    c.cardSoundsStart()
    for (const f of Object.values(c.cardSound)) (f as (n: number) => void)(1)
    await new Promise((r) => setTimeout(r, 30))
    stop()
    expect(made.length).toBe(0)
    // with the volume up they do, through the same player
    store.clear()
    m.momentSound('reveal', 1)
    await new Promise((r) => setTimeout(r, 30))
    expect(made.length).toBe(1)
    expect(reach(made[0]!)).toBeGreaterThan(0.01)
  })
})
