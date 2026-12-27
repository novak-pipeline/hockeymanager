/**
 * office_first.bin (scripts/blender/office/first_look.py): small copies of the office's pictures, by their number in the
 * model file. A GM who opens the door before the room is ready sees it in these; the full ones follow a moment later.
 */
export interface FirstLook { room?: Array<Uint8Array | null>; items?: Array<Uint8Array | null> }

/** sizes: the model files these copies must have been made from (another build numbers its pictures differently). */
export function readFirstLook(file: Uint8Array | null, sizes: { room: number; items: number }): FirstLook {
  if (!file) return {}
  try {
    const n = new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(0, true)
    const head = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + n))) as Record<string, { bytes: number; images: Array<[number, number] | null> } | undefined>
    const out: FirstLook = {}
    for (const k of ['room', 'items'] as const) {
      const h = head[k]
      if (h?.bytes !== sizes[k]) continue
      out[k] = h.images.map((at) => {
        if (!at) return null
        if (4 + n + at[0] + at[1] > file.byteLength) throw new Error('cut short')
        return file.subarray(4 + n + at[0], 4 + n + at[0] + at[1])
      })
    }
    return out
  } catch { return {} }
}
