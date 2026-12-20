import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MUSIC, Playlist, RESTART_AFTER_S, TRACKS, availableTracks, cleanMusicPrefs, fmtTrackTime, shuffled,
  type Track,
} from './soundtrack'

/** Deterministic rng (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

describe('shuffled', () => {
  it('keeps every item exactly once and leaves the input alone', () => {
    const src = IDS.slice()
    const out = shuffled(src, rng(1))
    expect(src).toEqual(IDS)
    expect(out.slice().sort()).toEqual(IDS)
  })
})

describe('Playlist', () => {
  it('plays every song once before any repeat', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const p = new Playlist(IDS, rng(seed))
      const pass = IDS.map(() => p.next())
      expect(pass.slice().sort(), `seed ${seed}`).toEqual(IDS)
    }
  })

  it('never plays the same song back to back, across reshuffles too', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const p = new Playlist(IDS, rng(seed))
      let last = p.next()
      for (let i = 0; i < IDS.length * 6; i++) {
        const id = p.next()
        expect(id, `seed ${seed} step ${i}`).not.toBe(last)
        last = id
      }
    }
  })

  it('shuffles: different seeds give different orders', () => {
    const orders = new Set<string>()
    for (let seed = 1; seed <= 10; seed++) {
      const p = new Playlist(IDS, rng(seed))
      orders.add(IDS.map(() => p.next()).join(''))
    }
    expect(orders.size).toBeGreaterThan(5)
  })

  it('previous walks back through what was heard, and next retraces it', () => {
    const p = new Playlist(IDS, rng(7))
    const heard = [p.next(), p.next(), p.next(), p.next()]
    expect(p.prev()).toBe(heard[2])
    expect(p.prev()).toBe(heard[1])
    expect(p.next()).toBe(heard[2])
    expect(p.next()).toBe(heard[3])
    // past the end of what was heard, the run carries on with a song not yet played
    const fresh = p.next()
    expect(heard).not.toContain(fresh)
  })

  it('previous at the first song stays on it', () => {
    const p = new Playlist(IDS, rng(3))
    const first = p.next()
    expect(p.prev()).toBe(first)
    expect(p.current()).toBe(first)
  })

  it('previous restarts a song that is under way and goes back when it has just begun', () => {
    const p = new Playlist(IDS, rng(5))
    const first = p.next()
    const second = p.next()
    expect(p.prevAt(RESTART_AFTER_S + 10)).toEqual({ id: second, restart: true })
    expect(p.current()).toBe(second)
    expect(p.prevAt(1)).toEqual({ id: first, restart: false })
    // nothing before the first song: restart it
    expect(p.prevAt(0.5)).toEqual({ id: first, restart: true })
  })

  it('an empty list plays nothing', () => {
    const p = new Playlist([], rng(1))
    expect(p.next()).toBeNull()
    expect(p.prev()).toBeNull()
    expect(p.current()).toBeNull()
    expect(p.size).toBe(0)
  })

  it('one song repeats; two songs alternate', () => {
    const one = new Playlist(['a'], rng(1))
    expect([one.next(), one.next(), one.next()]).toEqual(['a', 'a', 'a'])
    const two = new Playlist(['a', 'b'], rng(2))
    const first = two.next()
    const seq = [first, two.next(), two.next(), two.next(), two.next()]
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1])
  })

  it('duplicate ids count once', () => {
    expect(new Playlist(['a', 'a', 'b'], rng(1)).size).toBe(2)
  })

  it('a song that goes missing leaves the run; the current song stays', () => {
    const p = new Playlist(IDS, rng(11))
    const first = p.next()
    const second = p.next()
    const keep = IDS.filter((id) => id !== first)
    p.setIds(keep)
    expect(p.current()).toBe(second)
    expect(p.prev()).toBe(second) // the removed song is gone from history
    const rest = new Set<string | null>([second])
    for (let i = 0; i < keep.length - 1; i++) rest.add(p.next())
    expect([...rest].sort()).toEqual(keep.slice().sort())
    for (let i = 0; i < 20; i++) expect(p.next()).not.toBe(first)
  })

  it('losing the current song leaves no current until the next one starts', () => {
    const p = new Playlist(['a', 'b', 'c'], rng(4))
    const cur = p.next()!
    p.setIds(['a', 'b', 'c'].filter((id) => id !== cur))
    expect(p.current()).toBeNull()
    expect(p.next()).not.toBe(cur)
  })

  it('songs can arrive later (a pack is installed)', () => {
    const p = new Playlist([], rng(9))
    expect(p.next()).toBeNull()
    p.setIds(['x', 'y'])
    expect(['x', 'y']).toContain(p.next())
  })
})

describe('settings', () => {
  it('fills in and clamps bad stored values', () => {
    expect(cleanMusicPrefs(null)).toEqual(DEFAULT_MUSIC)
    expect(cleanMusicPrefs({ on: false, volume: 3 })).toEqual({ on: false, volume: 1 })
    expect(cleanMusicPrefs({ volume: -1 })).toEqual({ on: DEFAULT_MUSIC.on, volume: 0 })
    expect(cleanMusicPrefs({ on: 'yes' as unknown as boolean, volume: Number.NaN })).toEqual(DEFAULT_MUSIC)
  })
})

describe('track list', () => {
  const t = (id: string): Track => ({ id, title: id, file: `${id}.ogg`, seconds: 150, bpm: 170, mood: 'm' })

  it('only tracks whose file is present are playable', () => {
    const all = [t('a'), t('b'), t('c')]
    expect(availableTracks(all, ['b.ogg', 'stray.ogg']).map((x) => x.id)).toEqual(['b'])
    expect(availableTracks(all, [])).toEqual([])
  })

  it('the shipped manifest is well formed: unique ids, files named after them, sane numbers', () => {
    const ids = new Set(TRACKS.map((x) => x.id))
    expect(ids.size).toBe(TRACKS.length)
    expect(new Set(TRACKS.map((x) => x.title)).size).toBe(TRACKS.length)
    for (const x of TRACKS) {
      expect(x.file, x.id).toBe(`${x.id}.ogg`)
      expect(x.file).toMatch(/^[a-z0-9]{1,24}(?:-[a-z0-9]{1,24}){0,5}\.ogg$/)
      expect(x.title.trim().length, x.id).toBeGreaterThan(0)
      expect(x.seconds, x.id).toBeGreaterThan(60)
      expect(x.seconds, x.id).toBeLessThan(300)
      expect(x.bpm, x.id).toBeGreaterThan(60)
      expect(x.bpm, x.id).toBeLessThan(240)
    }
  })

  it('formats lengths as m:ss', () => {
    expect(fmtTrackTime(0)).toBe('0:00')
    expect(fmtTrackTime(65.4)).toBe('1:05')
    expect(fmtTrackTime(185)).toBe('3:05')
  })
})
