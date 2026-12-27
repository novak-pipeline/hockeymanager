/**
 * The bought skater as he ships (docs/SKATER-REWORK.md): his licence lets him into a game, but not as files a player can
 * lift out, so his mesh and pictures travel in one sealed file. Compressed, then locked with AES-256-GCM: what does not
 * open with the build's own key, or was tampered with, is refused. The key has to be in the program, so this stops
 * copying, not a determined person. Sealed by scripts/release/sealSkater.ts, opened by skaterArt.ts, never written back.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'

const MARK = Buffer.from('DHMS1\0\0\0')

export function sealPack(files: Record<string, Uint8Array>, key: Buffer): Buffer {
  const head = Buffer.from(JSON.stringify(Object.entries(files).map(([name, b]) => [name, b.byteLength]))), size = Buffer.alloc(4)
  size.writeUInt32LE(head.length)
  const plain = brotliCompressSync(Buffer.concat([size, head, ...Object.values(files)]), { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 } })
  const iv = randomBytes(12), lock = createCipheriv('aes-256-gcm', key, iv).setAAD(MARK)
  const body = Buffer.concat([lock.update(plain), lock.final()])
  return Buffer.concat([MARK, iv, lock.getAuthTag(), body])
}

export function openPack(pack: Uint8Array, key: Buffer): Record<string, Uint8Array> {
  const b = Buffer.from(pack.buffer, pack.byteOffset, pack.byteLength)
  if (!b.subarray(0, 8).equals(MARK)) throw new Error('not a sealed skater')
  const lock = createDecipheriv('aes-256-gcm', key, b.subarray(8, 20)).setAAD(MARK).setAuthTag(b.subarray(20, 36))
  const plain = brotliDecompressSync(Buffer.concat([lock.update(b.subarray(36)), lock.final()]))
  const n = plain.readUInt32LE(0), out: Record<string, Uint8Array> = {}
  let at = 4 + n
  for (const [name, size] of JSON.parse(plain.toString('utf8', 4, 4 + n)) as Array<[string, number]>) {
    out[name] = new Uint8Array(plain.subarray(at, at + size)) // (its own copy: the renderer reads floats from the start of it)
    at += size
  }
  return out
}
