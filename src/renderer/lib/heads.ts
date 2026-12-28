/** The 3D heads of made-up men, from the built-in face pack to the renderer (render3d/manFace.ts). Without a pack every man has the general head in his tone. */
import { setHeadSource, type FaceInfo } from '../../render3d/manFace'

interface Bridge { head?(id: string, stage: number): Promise<{ shape: Uint8Array; picture: Uint8Array; info: unknown } | null> }

const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x))

export function readHeadsFromPack(): void {
  setHeadSource(async (key) => {
    const [id, stage] = key.split('@'), got = await (window as unknown as { hockey?: { mods?: Bridge } }).hockey?.mods?.head?.(id!, Number(stage))
    const info = got?.info as FaceInfo | undefined
    if (!got || !numbers(info?.skin, 3) || !numbers(info?.iris, 3)) return null
    // (a copy of just its own bytes: what comes over the bridge may sit inside a bigger buffer)
    return { shape: got.shape.slice().buffer as ArrayBuffer, info: info!, picture: new Blob([got.picture.slice().buffer as ArrayBuffer], { type: 'image/webp' }) }
  })
}
