/**
 * Every exported English variant pool in the engine (any exported array of `{ id, text }` objects), found by import glob — the source side of the translation check and the coverage report. Test/harness use only; it eagerly imports the whole engine.
 */
import type { ContentVariant } from '../contentEngine'

export interface EnglishPool {
  /** `story/inboxBeats.ts#GAME_STORY_POOL` */
  name: string
  variants: ContentVariant[]
}

function isVariantArray(v: unknown): v is ContentVariant[] {
  return Array.isArray(v) && v.length > 0 && v.every((x) => x !== null && typeof x === 'object'
    && typeof (x as { id?: unknown }).id === 'string' && typeof (x as { text?: unknown }).text === 'string')
}

let cached: EnglishPool[] | null = null

export function englishPools(): EnglishPool[] {
  if (cached) return cached
  // @ts-ignore -- vite/vitest transform; the engine tsconfig carries no vite/client types
  const modules = import.meta.glob(['../../**/*.ts', '!../../**/*.test.ts', '!../../**/*.harness.ts'], { eager: true }) as Record<string, Record<string, unknown>>
  const out: EnglishPool[] = []
  const seen = new Set<unknown>()
  for (const [file, mod] of Object.entries(modules).sort((a, b) => a[0].localeCompare(b[0]))) {
    for (const [name, val] of Object.entries(mod)) {
      if (!isVariantArray(val) || seen.has(val)) continue
      seen.add(val)
      // glob keys are relative to this folder ("../beatPools.ts", "../../career/x.ts"): name them from src/engine
      const rel = new URL(file, 'file:///src/engine/story/l10n/').pathname.replace(/^\/src\/engine\//, '')
      out.push({ name: `${rel}#${name}`, variants: val })
    }
  }
  cached = out
  return out
}

/** id → its English variant (first pool wins) and every pool that carries the id. */
export function englishIndex(): Map<string, { variant: ContentVariant; pools: string[] }> {
  const idx = new Map<string, { variant: ContentVariant; pools: string[] }>()
  for (const p of englishPools()) {
    for (const v of p.variants) {
      const hit = idx.get(v.id)
      if (hit) { if (!hit.pools.includes(p.name)) hit.pools.push(p.name) }
      else idx.set(v.id, { variant: v, pools: [p.name] })
    }
  }
  return idx
}
