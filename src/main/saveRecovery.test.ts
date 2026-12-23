/**
 * Save safety (docs/STEAM-DECK.md §3): autosave rotation, damaged files detected and recovered from, and saves written by
 * older builds of the game still loading and playing on.
 *
 * The old-save fixtures in __fixtures__/old-saves are real snapshots exported by the game's own code at four past
 * commits (fictional default league, seed 7, 25 days in), gzip like a save on disk. File names carry the commit
 * date and hash. To add one: check the commit out in a scratch worktree, run Career.exportSnapshot there and gzip it.
 */
import { copyFileSync, mkdtempSync, promises as fsp, readdirSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const dataDir = mkdtempSync(join(tmpdir(), 'hm-recovery-test-'))
vi.mock('electron', () => ({ app: { getPath: () => dataDir } }))

import { DAMAGED_PREFIX, listSaves, readSave, rotateAutosaves, savesDir, writeSave } from './saves'
import { findRecovery, isDamagedError } from '../renderer/lib/saveRecovery'
import { validateSnapshot } from '../engine/career/serialize'
import { Career } from '../engine/career/career'
import type { CareerSnapshot } from '../engine/career/views'

const FIXTURES = join(__dirname, '__fixtures__', 'old-saves')
const fixtureFiles = readdirSync(FIXTURES).filter((f) => f.endsWith('.json.gz')).sort()
const fixtureJson = (f: string): string => gunzipSync(readFileSync(join(FIXTURES, f))).toString('utf8')

/** What the renderer's loadCareer does with a slot: read (unpack), parse, check the snapshot. */
async function openSlot(slot: string): Promise<CareerSnapshot> {
  const json = await readSave(slot)
  let parsed: unknown
  try { parsed = JSON.parse(json) } catch { throw new Error(`${DAMAGED_PREFIX} not JSON`) }
  return validateSnapshot(parsed)
}

const clearSaves = (): void => {
  for (const f of readdirSync(savesDir())) unlinkSync(join(savesDir(), f))
}

const tag = (n: number): string => JSON.stringify({ saveName: `auto ${n}`, n })
const nOf = async (slot: string): Promise<number> => (JSON.parse(await readSave(slot)) as { n: number }).n
const slotsOnDisk = (): string[] => readdirSync(savesDir()).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()

beforeEach(() => clearSaves())

describe('autosave rotation', () => {
  it('keeps the last N autosaves, newest in "autosave", older ones moving down the line', async () => {
    for (let n = 1; n <= 6; n++) await writeSave('autosave', tag(n), { keep: 3, gapMs: 0 })
    expect(slotsOnDisk()).toEqual(['autosave', 'autosave-1', 'autosave-2'])
    expect(await nOf('autosave')).toBe(6)
    expect(await nOf('autosave-1')).toBe(5)
    expect(await nOf('autosave-2')).toBe(4)
  })

  it('spaces copies out: autosaves seconds apart overwrite the newest without pushing older copies out', async () => {
    await writeSave('autosave', tag(1), { keep: 5 })
    await writeSave('autosave', tag(2), { keep: 5 }) // rotates (no copy yet)
    await writeSave('autosave', tag(3), { keep: 5 }) // within five minutes of autosave-1: no rotation
    await writeSave('autosave', tag(4), { keep: 5 })
    expect(slotsOnDisk()).toEqual(['autosave', 'autosave-1'])
    expect(await nOf('autosave-1')).toBe(1)
    // Five minutes later on the file clock, the next autosave rotates again.
    const old = (Date.now() - 6 * 60 * 1000) / 1000
    utimesSync(join(savesDir(), 'autosave-1.json'), old, old)
    await writeSave('autosave', tag(5), { keep: 5 })
    expect(slotsOnDisk()).toEqual(['autosave', 'autosave-1', 'autosave-2'])
    expect(await nOf('autosave-1')).toBe(4)
    expect(await nOf('autosave-2')).toBe(1)
  })

  it('a copy something else is holding is never written over, and one held for a moment still moves', async () => {
    for (let n = 1; n <= 3; n++) await writeSave('autosave', tag(n), { keep: 4, gapMs: 0 })
    const real = fsp.rename.bind(fsp)
    const held = (times: number) => {
      let left = times
      return vi.spyOn(fsp, 'rename').mockImplementation(async (a, b) => {
        if (String(a).endsWith('autosave-1.json') && left-- > 0) throw Object.assign(new Error('held'), { code: 'EBUSY' })
        return real(a, b)
      })
    }
    const moment = held(2)
    await writeSave('autosave', tag(4), { keep: 4, gapMs: 0 })
    moment.mockRestore()
    expect([await nOf('autosave'), await nOf('autosave-1'), await nOf('autosave-2'), await nOf('autosave-3')]).toEqual([4, 3, 2, 1])
    const forGood = held(Infinity)
    await writeSave('autosave', tag(5), { keep: 4, gapMs: 0 })
    forGood.mockRestore()
    expect(await nOf('autosave')).toBe(5)
    expect(await nOf('autosave-1')).toBe(3) // still there: 4 did not land on top of it
  })

  it('an autosave that cannot be read for a moment is not taken for a damaged one', async () => {
    await writeSave('autosave', tag(1), { keep: 3, gapMs: 0 })
    const real = fsp.readFile.bind(fsp) as (...a: unknown[]) => Promise<never>
    let left = 2
    const spy = vi.spyOn(fsp, 'readFile').mockImplementation((async (...a: unknown[]) => {
      if (String(a[0]).endsWith('autosave.json') && left-- > 0) throw Object.assign(new Error('held'), { code: 'EBUSY' })
      return real(...a)
    }) as never)
    await writeSave('autosave', tag(2), { keep: 3, gapMs: 0 })
    spy.mockRestore()
    expect(await nOf('autosave-1')).toBe(1)
  })

  it('keeps rotating after the computer clock is set back', async () => {
    await writeSave('autosave', tag(1), { keep: 3 })
    await writeSave('autosave', tag(2), { keep: 3 })
    const ahead = (Date.now() + 24 * 3600 * 1000) / 1000
    utimesSync(join(savesDir(), 'autosave-1.json'), ahead, ahead)
    await writeSave('autosave', tag(3), { keep: 3 })
    expect(await nOf('autosave-1')).toBe(2)
    expect(await nOf('autosave-2')).toBe(1)
  })

  it('turning the number down removes the copies past it; keep 1 is a single autosave', async () => {
    for (let n = 1; n <= 5; n++) await writeSave('autosave', tag(n), { keep: 5, gapMs: 0 })
    expect(slotsOnDisk()).toHaveLength(5)
    await rotateAutosaves(2, 0)
    expect(slotsOnDisk()).toEqual(['autosave', 'autosave-1'])
    await writeSave('autosave', tag(9), { keep: 1, gapMs: 0 })
    expect(slotsOnDisk()).toEqual(['autosave'])
  })

  it('never rotates a damaged autosave in over the good copies', async () => {
    await writeSave('autosave', tag(1), { keep: 3, gapMs: 0 })
    await writeSave('autosave', tag(2), { keep: 3, gapMs: 0 })
    writeFileSync(join(savesDir(), 'autosave.json'), Buffer.alloc(4096)) // a power cut left zeros
    await writeSave('autosave', tag(3), { keep: 3, gapMs: 0 })
    expect(await nOf('autosave-1')).toBe(1)
    expect(slotsOnDisk()).toEqual(['autosave', 'autosave-1'])
  })

  it('named saves never rotate', async () => {
    for (let n = 1; n <= 3; n++) await writeSave('leafs-2031', tag(n), { keep: 5, gapMs: 0 })
    expect(slotsOnDisk()).toEqual(['leafs-2031'])
  })
})

describe('damaged saves', () => {
  /** A good career autosave history: three real snapshots, oldest to newest a minute apart. */
  async function threeAutosaves(): Promise<string> {
    const json = fixtureJson(fixtureFiles[fixtureFiles.length - 1]!)
    for (let n = 0; n < 3; n++) {
      await writeSave('autosave', json.replace('"saveName":"Old build"', `"saveName":"Autosave ${n}"`), { keep: 5, gapMs: 0 })
    }
    return json
  }

  it('a save cut off mid-write is reported as damaged, listed as damaged, and the newest good autosave is found', async () => {
    await threeAutosaves()
    const path = join(savesDir(), 'autosave.json')
    const bytes = readFileSync(path)
    writeFileSync(path, bytes.subarray(0, Math.floor(bytes.length / 2))) // cut off halfway
    await expect(readSave('autosave')).rejects.toThrow(DAMAGED_PREFIX)
    const err = await openSlot('autosave').catch((e: unknown) => e)
    expect(isDamagedError(err)).toBe(true)

    const list = await listSaves()
    expect(list.find((e) => e.slot === 'autosave')?.damaged).toBe(true)
    expect(list.filter((e) => !e.damaged).map((e) => e.slot).sort()).toEqual(['autosave-1', 'autosave-2'])

    const rec = await findRecovery('autosave', list, openSlot)
    expect(rec?.slot).toBe('autosave-1')
    expect(rec?.snapshot.saveName).toBe('Autosave 1')
    // And it plays on.
    const career = Career.fromSnapshot(rec!.snapshot)
    career.advance(2)
    expect(validateSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('after', '2026-12-20T00:00:00.000Z'))))).toBeTruthy()
  })

  it('garbled bytes, a zero-filled file, plain junk and a JSON file that is not a career are all damage', async () => {
    await threeAutosaves()
    const dir = savesDir()
    const good = readFileSync(join(dir, 'autosave.json'))
    const garbled = Buffer.from(good)
    for (let i = 20; i < garbled.length; i += 97) garbled[i] = garbled[i]! ^ 0xff
    writeFileSync(join(dir, 'garbled.json'), garbled)
    writeFileSync(join(dir, 'zeros.json'), Buffer.alloc(8192))
    writeFileSync(join(dir, 'junk.json'), 'this is not a save at all')
    writeFileSync(join(dir, 'notacareer.json'), JSON.stringify({ saveName: 'Header only', version: 1 }))
    for (const slot of ['garbled', 'zeros', 'junk', 'notacareer']) {
      const err = await openSlot(slot).then(() => null, (e: unknown) => e)
      expect(err, slot).not.toBeNull()
      expect(isDamagedError(err) || /invalid snapshot/.test(String(err)), slot).toBe(true)
    }
    const list = await listSaves()
    for (const slot of ['garbled', 'zeros', 'junk']) expect(list.find((e) => e.slot === slot)?.damaged, slot).toBe(true)
    const rec = await findRecovery('garbled', list, openSlot)
    expect(rec?.slot).toBe('autosave')
  })

  it('a damaged newest copy is passed over for the next one that opens; with none, there is no offer', async () => {
    await threeAutosaves()
    const dir = savesDir()
    writeFileSync(join(dir, 'autosave.json'), 'x')
    writeFileSync(join(dir, 'autosave-1.json'), JSON.stringify({ version: 1 })) // reads, but is no career
    const rec = await findRecovery('leafs', await listSaves(), openSlot)
    expect(rec?.slot).toBe('autosave-2')
    writeFileSync(join(dir, 'autosave-2.json'), '')
    expect(await findRecovery('leafs', await listSaves(), openSlot)).toBeNull()
  })

  it('a missing file is not damage', async () => {
    const err = await openSlot('nothing-here').catch((e: unknown) => e)
    expect(isDamagedError(err)).toBe(false)
  })
})

describe('saves from older builds', () => {
  it('has fixtures from at least four builds, oldest June 2026', () => {
    expect(fixtureFiles.length).toBeGreaterThanOrEqual(4)
    expect(fixtureFiles[0]!.startsWith('2026-06')).toBe(true)
  })

  for (const f of fixtureFiles) {
    it(`${f} lists, loads, plays a week and saves again`, async () => {
      copyFileSync(join(FIXTURES, f), join(savesDir(), 'old-build.json'))
      const entry = (await listSaves()).find((e) => e.slot === 'old-build')
      expect(entry?.damaged).toBeUndefined()
      expect(entry?.header.teamName).toBeTruthy()
      const snap = await openSlot('old-build')
      const career = Career.fromSnapshot(snap)
      // Where the career stands: the day in season, the stage and its day in summer (an offseason save's currentDay
      // stands still while the re-sign and free-agency days run; saveFixture.capture.test.ts can write one).
      const progress = (x: CareerSnapshot): string =>
        `${x.year}|${x.phase}|${x.currentDay}|${x.offseason ? JSON.stringify([x.offseason.stage, x.offseason.resignDay, x.offseason.faDay]) : ''}`
      const before = progress(snap)
      career.advance(7)
      const again = career.exportSnapshot('Old build, played on', '2026-12-20T00:00:00.000Z')
      if (snap.phase === 'offseason') expect(progress(again)).not.toBe(before)
      else expect(again.currentDay).toBeGreaterThan(snap.currentDay)
      await writeSave('old-build', JSON.stringify(again))
      const reread = await openSlot('old-build')
      expect(reread.saveName).toBe('Old build, played on')
      expect(Career.fromSnapshot(reread).getStandings().overall.length).toBeGreaterThan(0)
      expect(statSync(join(savesDir(), 'old-build.json')).size).toBeGreaterThan(1000)
    }, 120_000)
  }
})
