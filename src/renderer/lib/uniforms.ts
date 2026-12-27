/**
 * Made uniforms, renderer side: brings what the running mods hold (src/main/uniforms.ts) to the registry every sweater is
 * drawn from (render2d/clubArt/customUniforms.ts), and the uniform editor's bridge.
 */
import { useSyncExternalStore } from 'react'
import type { UniformSet } from '@domain/uniform'
import { onUniforms, setMadeUniforms, uniformsVersion, type MadeUniform } from '@render2d/clubArt/customUniforms'

export interface AllUniforms { made: MadeUniform[]; pictures: Record<string, string> }
export interface MyUniforms { id: string; clubs: Array<{ club: string; set: UniformSet }>; pictures: Record<string, string> }
interface UniformsBridge {
  all(): Promise<unknown>
  picture(id: string): Promise<string | null>
  mine(): Promise<unknown>
  save(req: { club: string; set: UniformSet | null; pictures: Record<string, string> }): Promise<unknown>
  pick(kind: 'sheet' | 'patchImage'): Promise<{ name: string; url: string } | null>
  template(url: string): Promise<string | null>
}
/** Null outside the app. */
export const uniformsBridge = (): UniformsBridge | null => (window as unknown as { hockey?: { uniforms?: UniformsBridge } }).hockey?.uniforms ?? null

const wear = (v: unknown): void => { const a = v as AllUniforms | null; if (a) setMadeUniforms(a.made, a.pictures, (id) => uniformsBridge()?.picture(id) ?? Promise.resolve(null)) }

/** At start, and whenever the mods change. A fault here never stops the game: the clubs wear their own. */
export async function loadUniforms(): Promise<void> {
  try { wear(await uniformsBridge()?.all()) } catch (e) { console.warn('[uniforms] not read', e) }
}
export async function myUniforms(): Promise<MyUniforms> {
  return ((await uniformsBridge()?.mine()) as MyUniforms | undefined) ?? { id: 'my-uniforms', clubs: [], pictures: {} }
}
export async function saveUniform(club: string, set: UniformSet | null, pictures: Record<string, string>): Promise<void> {
  const b = uniformsBridge()
  if (!b) throw new Error('Uniforms can only be saved in the app')
  wear(await b.save({ club, set, pictures }))
}

/** Draws again when a uniform or one of its pictures changes. */
export const useUniformsVersion = (): number => useSyncExternalStore(onUniforms, uniformsVersion)
