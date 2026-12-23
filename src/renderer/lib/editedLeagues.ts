/**
 * The renderer's side of the roster editor's storage (src/main/editedLeagues.ts): list, save, delete, export and import
 * edited leagues. Without the desktop bridge (browser dev) there is nowhere to keep them, and every call says so.
 */
import type { ModDatabase } from '@data/modSchema'

export type EditedBase = { kind: 'fictional'; seed: number } | { kind: 'mod'; id: string; title: string } | { kind: 'file' }
export interface EditedLeague { id: string; title: string; base: EditedBase; savedAt: string }

interface EditedBridge {
  list(): Promise<EditedLeague[]>
  save(req: { id?: string; title: string; base: EditedBase; db: ModDatabase }): Promise<EditedLeague>
  remove(id: string): Promise<void>
  export(name: string, db: ModDatabase): Promise<string | null>
  import(): Promise<EditedLeague | null>
}

export function editedLeagues(): EditedBridge | null {
  return (window as unknown as { hockey?: { edited?: EditedBridge } }).hockey?.edited ?? null
}

/** An IPC error without Electron's "Error invoking remote method" wrapping. */
export function plainError(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']*': /, '').replace(/^(Error: )+/, '')
}
