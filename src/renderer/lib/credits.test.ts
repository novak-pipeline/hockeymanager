import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CC_BY_MODELS, FONTS, FREESOUND_AUTHORS } from './credits'

const notices = readFileSync('scripts/release/notices.mjs', 'utf8')

describe('credits', () => {
  it('names every author of a sound that ships', () => {
    const sounds = JSON.parse(readFileSync('scripts/sfx/sources.json', 'utf8')).freesound as Array<{ user: string }>
    expect([...FREESOUND_AUTHORS].sort()).toEqual([...new Set(sounds.map((s) => s.user))].sort())
  })

  it('names the same CC BY models as the notices file, with their pages', () => {
    const listed = [...notices.matchAll(/^ {2}"([^"]+)" by (\S+).*?: https:\/\/(\S+)$/gm)].map(([, title, by, url]) => ({ title, by: by.replace(/:$/, ''), url }))
    expect(listed).toEqual([...CC_BY_MODELS])
  })

  it('names the fonts', () => {
    for (const f of FONTS) expect(notices).toContain(`${f} (font)`)
  })
})
