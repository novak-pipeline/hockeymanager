/**
 * Run by every build (electron.vite.config.ts): seals the bought skater's files (whole.py's) into one pack, in the
 * git-ignored owner folder, and gives back the key the main process is built with. It also keeps the loose files out of
 * the renderer: vite would copy every file the owner folder's glob names into out/. Without the files the key is empty.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sealPack } from '../../src/main/skaterPack'

export const SKATER_FILES = ['skater.bin', 'cloth.avif', 'cloth_n.avif', 'gear_d.avif', 'gear_n.avif', 'gear_r.avif', 'gear_m.avif', 'sleeves.bin'].map((f) => `whole_${f}`)
/** Anything cut from the bought model, whichever of its three bodies. */
export const RAW_SKATER = /(^|[\\/])(whole|cgt|new)_[a-z_]+\.(bin|png|avif|jpg|webp|glb)$/

export function sealSkater(owner: string): string {
  const to = join(owner, 'sealed'), pak = join(to, 'skater.pak'), keyFile = join(to, 'skater.key')
  const raw = SKATER_FILES.map((f) => join(owner, f)), sealed = existsSync(pak) && existsSync(keyFile)
  if (raw.every((f) => existsSync(f)) && !(sealed && raw.every((f) => statSync(f).mtimeMs <= statSync(pak).mtimeMs))) {
    const key = randomBytes(32)
    mkdirSync(to, { recursive: true })
    writeFileSync(pak, sealPack(Object.fromEntries(raw.map((f, i) => [SKATER_FILES[i]!, readFileSync(f)])), key))
    writeFileSync(keyFile, key.toString('base64'))
    console.log(`sealed the new skater: ${(statSync(pak).size / 1e6).toFixed(1)} MB`)
    return key.toString('base64')
  }
  return sealed ? readFileSync(keyFile, 'utf8').trim() : ''
}

/** In a build the loose files read as missing (the renderer then asks the main process); `serve` leaves them alone. */
export const keepRawSkaterOut = () => ({
  name: 'keep-raw-skater-out',
  enforce: 'pre' as const,
  apply: 'build' as const,
  load: (id: string): string | null => (RAW_SKATER.test(id.split('?')[0]!) ? 'export default null' : null),
})
