/**
 * Run by every build (electron.vite.config.ts): seals the made-up men's 3D heads (docs/FACES-AND-CRESTS.md), one small file a man,
 * so the game opens only the ones on the ice. They are measured on the bought skater's head, so they ship under his rule
 * (skaterPack.ts): in the game, never as files a player can lift out. Written to the git-ignored owner folder with a key of
 * their own; gives back the key the main process is built with, empty when the face pack has no heads.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sealPack } from '../../src/main/skaterPack'

export function sealHeads(pack: string, owner: string): string {
  const from = join(pack, 'heads'), index = join(pack, 'faces.json'), to = join(owner, 'sealed', 'heads'), keyFile = join(owner, 'sealed', 'heads.key')
  const men = new Map<string, string[]>()
  if (existsSync(from) && existsSync(index)) {
    const known = (JSON.parse(readFileSync(index, 'utf8')) as { faces?: Record<string, unknown> }).faces ?? {}
    for (const f of readdirSync(from)) { const id = f.split('.')[0]!; if (id in known) men.set(id, [...(men.get(id) ?? []), f]) }
    for (const [id, files] of men) if (!files.includes(`${id}.json`) || !files.includes(`${id}.shape.gz`)) men.delete(id)
  }
  // (a man taken out of the pack must not stay in the next installer)
  if (existsSync(to)) for (const f of readdirSync(to)) if (!men.has(f.replace(/\.head$/, ''))) rmSync(join(to, f))
  if (!men.size) return ''
  const old = existsSync(keyFile), key = old ? Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64') : randomBytes(32)
  mkdirSync(to, { recursive: true })
  let made = 0
  for (const [id, files] of men) {
    const out = join(to, `${id}.head`)
    if (old && existsSync(out) && files.every((f) => statSync(join(from, f)).mtimeMs <= statSync(out).mtimeMs)) continue
    writeFileSync(out, sealPack(Object.fromEntries(files.map((f) => [f.slice(id.length + 1), readFileSync(join(from, f))])), key))
    made++
  }
  if (!old) writeFileSync(keyFile, key.toString('base64'))
  if (made) console.log(`sealed ${made} of ${men.size} heads`)
  return key.toString('base64')
}
