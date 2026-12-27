import { describe, expect, it } from 'vitest'
import { readFirstLook } from './firstLook'

const pack = (head: unknown, body: number[]): Uint8Array => {
  const h = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(4 + h.length + body.length)
  new DataView(out.buffer).setUint32(0, h.length, true)
  out.set(h, 4); out.set(body, 4 + h.length)
  return out
}

describe('the small copies the office lights up in', () => {
  const head = { room: { bytes: 100, images: [[0, 2], null, [2, 1]] }, items: { bytes: 7, images: [[3, 1]] } }
  it('hands out each picture by its number, nothing for one that is small already', () => {
    const l = readFirstLook(pack(head, [1, 2, 3, 4]), { room: 100, items: 7 })
    expect(l.room?.map((x) => x && [...x])).toEqual([[1, 2], null, [3]])
    expect(l.items?.map((x) => x && [...x])).toEqual([[4]])
  })
  it('does not put the copies of another build of the room on this one', () => {
    const l = readFirstLook(pack(head, [1, 2, 3, 4]), { room: 101, items: 7 })
    expect(l.room).toBeUndefined()
    expect(l.items).toBeDefined()
  })
  it('a missing or broken file only costs the shortcut', () => {
    expect(readFirstLook(null, { room: 100, items: 7 })).toEqual({})
    expect(readFirstLook(new Uint8Array([9, 9, 9, 9, 9]), { room: 100, items: 7 })).toEqual({})
    expect(readFirstLook(pack(head, [1, 2]), { room: 100, items: 7 })).toEqual({})
  })
})
