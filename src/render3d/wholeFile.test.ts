/** Checks on the bought skater's own file, where it is there (it is never in the repo): what a bake must not lose. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const FILE = join(__dirname, 'assets/owner/whole_skater.bin')

describe.skipIf(!existsSync(FILE))('the whole skater\'s file', () => {
  it('lets no shoulder pull the middle of his sweater, or a reaching arm kinks the crest (trunk.py still)', () => {
    const b = readFileSync(FILE), n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n).toString()) as { unique: number; count: number; bones: string[]; groups: { count: number }[]; levels: { count: number }[][] }
    const u = h.unique, at = 4 + n, less = h.levels.flat().reduce((a, g) => a + g.count, 0)
    const shoulders = [h.bones.indexOf('LeftShoulder'), h.bones.indexOf('RightShoulder')]
    let seen = 0, most = 0, off = 0
    for (let c = 0; c < h.groups[0]!.count; c++) {
      const i = b.readUInt32LE(at + u * 56 + c * 4), x = b.readFloatLE(at + i * 12), y = b.readFloatLE(at + i * 12 + 4)
      let sum = 0
      for (let k = 0; k < 4; k++) sum += b.readFloatLE(at + u * 40 + i * 16 + k * 4)
      off = Math.max(off, Math.abs(sum - 1))
      if (Math.abs(x) > 0.05 || y < 3.4 || y > 4.9) continue
      seen++
      for (let k = 0; k < 4; k++) if (shoulders.includes(b[at + u * 56 + (h.count + less) * 4 + i * 4 + k]!)) most = Math.max(most, b.readFloatLE(at + u * 40 + i * 16 + k * 4))
    }
    expect(seen).toBeGreaterThan(50)
    expect(most).toBeLessThan(0.02)
    expect(off).toBeLessThan(1e-3)
  })
})
