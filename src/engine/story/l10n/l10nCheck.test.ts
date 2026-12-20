/**
 * The prose translation gate: every translated variant in pools/<lang>.json names a real English variant, keeps exactly its {slots} (text and text2, plural blocks and callback blocks included), carries no conditions or other keys, and has a parseable plural block; stale sources are listed. Also writes the coverage report and, on request, the translator's worksheet.
 *
 *   npx vitest run src/engine/story/l10n/l10nCheck.test.ts            (the gate)
 *   node scripts/dev/l10n-check.mjs                                    (gate + report → docs/autopilot/l10n-coverage.md)
 *   L10N_EXPORT=<pool,pool…> node scripts/dev/l10n-check.mjs          (worksheet → build/l10n/worksheet.json)
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { englishIndex, englishPools } from './registry'
import { poolFile, sourceHash, type PoolEntry } from './localize'
import { findPluralBlocks, templateSlots } from './grammar'
import { PROSE_LANGS, type ProseLang } from './lang'

type Tr = Exclude<ProseLang, 'en'>
const LANGS = PROSE_LANGS.filter((l): l is Tr => l !== 'en')
const ALLOWED = new Set(['text', 'text2', 'src', 'review'])

/** The pools the first hour and the first weeks lean on hardest (l10n-first-hour harness), in priority order. */
export const PRIORITY_POOLS = [
  'career/frontOfficeMail.ts#FRONT_OFFICE_MAIL_POOL',
  'league/tentpoles.ts#RUMOR_SPAWN_POOL',
  'league/tentpoles.ts#RUMOR_HOT_POOL',
  'story/inboxBeats.ts#GAME_STORY_POOL',
  'story/inboxBeats.ts#PLAYER_NIGHT_POOL',
  'story/inboxBeats.ts#INJURY_POOL',
  'story/beatPools.ts#AI_EXTENSION_NEWS',
  'career/boardMail.ts#BOARD_DELEGATED_POOL',
  'career/boardMail.ts#BOARD_CONCLUDED_POOL',
]

function problems(lang: Tr): { errors: string[]; stale: string[]; review: string[] } {
  const idx = englishIndex()
  const file = poolFile(lang)
  const errors: string[] = []
  const stale: string[] = []
  const review: string[] = []
  if (file.lang !== lang) errors.push(`${lang}.json: "lang" is ${file.lang}`)
  for (const [id, e] of Object.entries(file.variants) as Array<[string, PoolEntry]>) {
    const src = idx.get(id)
    if (!src) { errors.push(`${lang} ${id}: no English variant has this id`); continue }
    const extra = Object.keys(e).filter((k) => !ALLOWED.has(k))
    if (extra.length) errors.push(`${lang} ${id}: keys not allowed in a translation (conditions stay in the English pool): ${extra.join(', ')}`)
    const distinct = new Set(src.pools.map((p) => {
      const v = englishPools().find((x) => x.name === p)!.variants.find((x) => x.id === id)!
      return `${v.text}\u0000${v.text2 ?? ''}`
    }))
    if (distinct.size > 1) errors.push(`${lang} ${id}: the id names different English lines in ${src.pools.join(', ')} — ambiguous`)
    const v = src.variant
    if (typeof e.text !== 'string' || !e.text.trim()) errors.push(`${lang} ${id}: empty text`)
    if ((v.text2 === undefined) !== (e.text2 === undefined)) errors.push(`${lang} ${id}: text2 ${v.text2 === undefined ? 'invented' : 'missing'}`)
    for (const [which, en, tr] of [['text', v.text, e.text], ['text2', v.text2, e.text2]] as const) {
      if (en === undefined || tr === undefined) continue
      const a = templateSlots(en).join(',')
      const b = templateSlots(tr).join(',')
      if (a !== b) errors.push(`${lang} ${id}.${which}: slots en{${a}} ${lang}{${b}}`)
      const opens = (tr.match(/\{/g) ?? []).length
      const closes = (tr.match(/\}/g) ?? []).length
      if (opens !== closes) errors.push(`${lang} ${id}.${which}: unbalanced braces`)
      if (/,\s*plural\s*,/.test(tr) && findPluralBlocks(tr).length === 0) errors.push(`${lang} ${id}.${which}: plural block does not parse (needs an "other" branch)`)
    }
    if (e.src !== sourceHash(v.text, v.text2)) stale.push(`${lang} ${id}`)
    if (e.review) review.push(`${lang} ${id}: ${e.review}`)
  }
  for (const slot of Object.keys(file.slotValues ?? {})) {
    if (![...idx.values()].some((x) => templateSlots(x.variant.text).includes(slot) || templateSlots(x.variant.text2).includes(slot))) {
      errors.push(`${lang} slotValues.${slot}: no English variant uses this slot`)
    }
  }
  return { errors, stale, review }
}

describe('prose translations (l10n/pools)', () => {
  for (const lang of LANGS) {
    it(`${lang}: every translated variant keeps its English slots, ids and nothing else`, () => {
      expect(problems(lang).errors).toEqual([])
    })
  }

  it('reports coverage (and writes the report / worksheet on request)', () => {
    const pools = englishPools()
    const allIds = new Set(pools.flatMap((p) => p.variants.map((v) => v.id)))
    const L: string[] = ['# Prose translation coverage', '', `English: ${pools.length} exported pools, ${allIds.size} variant ids.`, '']
    L.push('| lang | translated | of all | priority pools | stale | review |', '|---|---:|---:|---:|---:|---:|')
    const prio = pools.filter((p) => PRIORITY_POOLS.includes(p.name))
    const prioIds = new Set(prio.flatMap((p) => p.variants.map((v) => v.id)))
    const reviews: string[] = []
    for (const lang of LANGS) {
      const ids = Object.keys(poolFile(lang).variants)
      const { stale, review } = problems(lang)
      reviews.push(...review)
      const pc = ids.filter((id) => prioIds.has(id)).length
      L.push(`| ${lang} | ${ids.length} | ${((100 * ids.length) / allIds.size).toFixed(1)}% | ${pc}/${prioIds.size} (${((100 * pc) / Math.max(1, prioIds.size)).toFixed(0)}%) | ${stale.length} | ${review.length} |`)
    }
    L.push('', '## Priority pools', '', `| pool | variants | ${LANGS.join(' | ')} |`, `|---|---:|${LANGS.map(() => '---:').join('|')}|`)
    for (const p of prio) {
      const cells = LANGS.map((l) => String(p.variants.filter((v) => poolFile(l).variants[v.id]).length))
      L.push(`| ${p.name} | ${p.variants.length} | ${cells.join(' | ')} |`)
    }
    L.push('', '## Lines marked for native review', '')
    for (const r of reviews) L.push(`- ${r}`)
    if (process.env.L10N_REPORT) {
      mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
      writeFileSync(join(process.cwd(), 'docs', 'autopilot', 'l10n-coverage.md'), L.join('\n') + '\n')
    }
    console.log(L.slice(0, 12).join('\n'))
    if (process.env.L10N_EXPORT) {
      const want = process.env.L10N_EXPORT.split(',').map((s) => s.trim()).filter(Boolean)
      const sheet = pools.filter((p) => want.some((w) => p.name === w || p.name.endsWith(`#${w}`)))
        .flatMap((p) => p.variants.map((v) => ({
          pool: p.name, id: v.id, conditions: v.conditions ?? {}, text: v.text,
          ...(v.text2 !== undefined ? { text2: v.text2 } : {}),
          slots: [...new Set([...templateSlots(v.text), ...templateSlots(v.text2)])],
          src: sourceHash(v.text, v.text2),
        })))
      mkdirSync(join(process.cwd(), 'build', 'l10n'), { recursive: true })
      writeFileSync(join(process.cwd(), 'build', 'l10n', 'worksheet.json'), JSON.stringify(sheet, null, 1) + '\n')
      console.log(`worksheet: ${sheet.length} variants → build/l10n/worksheet.json`)
    }
    expect(allIds.size).toBeGreaterThan(0)
  })
})
