import { contextBridge, ipcRenderer, webFrame } from 'electron'

/**
 * The window.hockey bridge. The renderer-side contract lives in
 * src/renderer/lib/saves.ts (HockeyBridge) and src/renderer/lib/press.ts
 * (PressApi) — keep this shape in sync with them.
 * All disk access happens in the main process behind validated IPC handlers.
 */
const api = {
  version: '0.0.1',
  /** DEV ONLY: true when the main process enabled the viewer-truth probe (never packaged). */
  devViewerProbe: ipcRenderer.sendSync('dev:viewerProbe') === true,
  saves: {
    write: (slot: string, json: string, keep?: number): Promise<void> =>
      ipcRenderer.invoke('saves:write', slot, json, keep),
    read: (slot: string): Promise<string> => ipcRenderer.invoke('saves:read', slot),
    list: (): Promise<
      Array<{
        slot: string
        mtimeMs: number
        sizeBytes: number
        header: {
          saveName?: string
          teamName?: string
          teamAbbr?: string
          teamColors?: { primary: number; secondary: number }
          year?: number
          phase?: string
          savedAt?: string
          gameDateISO?: string
          record?: { gp: number; w: number; l: number; otl: number; pts: number }
          headlines?: string[]
        }
        damaged?: boolean
      }>
    > => ipcRenderer.invoke('saves:list'),
    delete: (slot: string): Promise<void> => ipcRenderer.invoke('saves:delete', slot)
  },
  /** A list saved as a spreadsheet file (src/main/listExport.ts): a folder beside the saves. Answers the path. */
  lists: {
    exportCsv: (name: string, csv: string): Promise<string> => ipcRenderer.invoke('lists:exportCsv', name, csv),
  },
  /** "This line is off" (src/main/lineFlags.ts): answered by the test version only. */
  flags: {
    add: (f: { text: string; screen: string; note: string }): Promise<number> => ipcRenderer.invoke('flags:add', f),
  },
  /** The per-install achievement record (src/main/achievements.ts): beside the saves, never in them. */
  achievements: {
    read: (): Promise<{ version: 1; unlocked: Record<string, string> }> => ipcRenderer.invoke('achievements:read'),
    unlock: (ids: string[]): Promise<{ version: 1; unlocked: Record<string, string> }> => ipcRenderer.invoke('achievements:unlock', ids),
  },
  /** Text scaling (Settings → Accessibility, src/renderer/lib/accessibility.ts): the window's zoom, 0.9–1.4. */
  setZoom: (f: number): void => { if (typeof f === 'number' && f >= 0.9 && f <= 1.4) webFrame.setZoomFactor(f) },
  /** Local problem reports (src/main/bugReport.ts): a folder under userData/reports; nothing is sent anywhere. */
  reports: {
    create: (input: { note?: string | undefined; saveJson?: string | undefined; context?: Record<string, unknown> | undefined }): Promise<{ dir: string; files: string[] }> =>
      ipcRenderer.invoke('reports:create', input),
    open: (dir?: string): Promise<string | null> => ipcRenderer.invoke('reports:open', dir),
    list: (): Promise<string[]> => ipcRenderer.invoke('reports:list'),
  },
  /** The crash log (src/main/crashLog.ts): a file under userData/crash; nothing is sent anywhere. */
  crash: {
    record: (c: { where: 'window' | 'worker'; message: string; stack?: string | undefined }): void => ipcRenderer.send('crash:record', c),
    screen: (name: string): void => ipcRenderer.send('crash:screen', name),
    open: (): Promise<boolean> => ipcRenderer.invoke('crash:open'),
  },
  /** Steam Deck mode (src/main/index.ts deckMode): the device, or a screen of 1280x800 or less. */
  deck: (): boolean => ipcRenderer.sendSync('app:deck') === true,
  /** The All Careers card binder (src/main/cardCollection.ts): one file beside the saves, never in them. */
  cards: {
    read: (): Promise<unknown> => ipcRenderer.invoke('cards:read'),
    sync: (report: unknown): Promise<unknown> => ipcRenderer.invoke('cards:sync', report),
  },
  mods: {
    list: (): Promise<
      Array<{
        id: string
        name: string
        kind?: 'database' | 'era'
        version?: string
        season?: string
        teamCount: number
      }>
    > => ipcRenderer.invoke('mods:list'),
    read: (id: string): Promise<unknown> => ipcRenderer.invoke('mods:read', id),
    face: (faceId: string): Promise<string | null> => ipcRenderer.invoke('mods:face', faceId),
    /** The shirt mask beside a generated portrait, or null. */
    faceMask: (faceId: string): Promise<string | null> => ipcRenderer.invoke('mods:faceMask', faceId),
    /** Face image, shirt mask and whether it changes with his age, in one call; `large` for a card or a big portrait. */
    portrait: (faceId: string, age?: number, large?: boolean): Promise<{ url: string; mask: string | null; staged: boolean } | null> => ipcRenderer.invoke('mods:portrait', faceId, age, large),
    /** The built-in portraits' index, or null when the pack is not installed. */
    facePool: (): Promise<unknown> => ipcRenderer.invoke('mods:facePool'),
    /** A made-up man's 3D head at one of his ages (`dhm-0423`, 28): shape, colouring, traits. Null when the pack has none. */
    head: (id: string, stage: number): Promise<{ shape: Uint8Array; picture: Uint8Array; info: unknown } | null> => ipcRenderer.invoke('mods:head', id, stage),
    skinTones: (): Promise<Record<string, number>> => ipcRenderer.invoke('mods:skinTones'),
    /** Every running mod's looks.json: faceId to hair and beard in words. */
    looks: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('mods:looks'),
    scene: (name: string): Promise<string | null> => ipcRenderer.invoke('mods:scene', name),
    logo: (logoId: string): Promise<string | null> => ipcRenderer.invoke('mods:logo', logoId),
    /** The Mods screen (src/main/mods.ts catalogRows): every installed mod, its status and problems. */
    catalog: (refresh?: boolean): Promise<unknown> => ipcRenderer.invoke('mods:catalog', refresh === true),
    setState: (next: { disabled: string[]; order: string[] }): Promise<unknown> => ipcRenderer.invoke('mods:setState', next),
    preview: (id: string): Promise<string | null> => ipcRenderer.invoke('mods:preview', id),
    prepare: (id: string): Promise<unknown> => ipcRenderer.invoke('mods:prepare', id),
    openFolder: (which: 'mods' | 'staging', id?: string): Promise<string | null> => ipcRenderer.invoke('mods:openFolder', which, id),
  },
  /** Uniforms from kits mods and the uniform editor (src/main/uniforms.ts). Pictures are picked in the system dialog, by the main process. */
  uniforms: {
    all: (): Promise<unknown> => ipcRenderer.invoke('uniforms:all'),
    picture: (id: string): Promise<string | null> => ipcRenderer.invoke('uniforms:picture', id),
    mine: (): Promise<unknown> => ipcRenderer.invoke('uniforms:mine'),
    save: (req: { club: string; set: unknown; pictures: Record<string, string> }): Promise<unknown> => ipcRenderer.invoke('uniforms:save', req),
    pick: (kind: 'sheet' | 'patchImage'): Promise<{ name: string; url: string } | null> => ipcRenderer.invoke('uniforms:pick', kind),
    template: (url: string): Promise<string | null> => ipcRenderer.invoke('uniforms:template', url),
  },
  /** Leagues made in the roster editor (src/main/editedLeagues.ts). Files are picked in the system dialog, by the main process. */
  edited: {
    list: (): Promise<unknown> => ipcRenderer.invoke('edited:list'),
    save: (req: { id?: string; title: string; base: unknown; db: unknown }): Promise<unknown> => ipcRenderer.invoke('edited:save', req),
    remove: (id: string): Promise<void> => ipcRenderer.invoke('edited:delete', id),
    export: (name: string, db: unknown): Promise<string | null> => ipcRenderer.invoke('edited:export', name, db),
    import: (): Promise<unknown> => ipcRenderer.invoke('edited:import'),
  },
  /** The Office's baked art (read-only; see src/main/officeArt.ts). Absent art = normal UI. */
  office: {
    status: (): Promise<{ available: boolean; bytes?: number }> => ipcRenderer.invoke('office:status'),
    file: (name: string): Promise<Uint8Array | null> => ipcRenderer.invoke('office:file', name),
  },
  /** Saved replays (see src/main/replays.ts): their own files, not part of any career. */
  replays: {
    list: (): Promise<Array<Record<string, unknown>>> => ipcRenderer.invoke('replays:list'),
    read: (id: string): Promise<string> => ipcRenderer.invoke('replays:read', id),
    write: (id: string, json: string): Promise<void> => ipcRenderer.invoke('replays:write', id, json),
    rename: (id: string, name: string): Promise<void> => ipcRenderer.invoke('replays:rename', id, name),
    delete: (id: string): Promise<void> => ipcRenderer.invoke('replays:delete', id),
    export: (name: string, video: Uint8Array): Promise<string | null> => ipcRenderer.invoke('replays:export', name, video),
  },
  /** The arena art for watched games (read-only; see src/main/arenaArt.ts). Absent art = procedural arena. */
  arena: {
    file: (name: string): Promise<Uint8Array | null> => ipcRenderer.invoke('arena:file', name),
  },
  /** The bought skater's files, unsealed (read-only; see src/main/skaterArt.ts). Null = today's skater. */
  skater: {
    files: (): Promise<Record<string, Uint8Array> | null> => ipcRenderer.invoke('skater:files'),
  },
  /** The recorded match sounds (read-only; see src/main/sfxArt.ts). Absent = procedural sounds. */
  sfx: {
    file: (name: string): Promise<Uint8Array | null> => ipcRenderer.invoke('sfx:file', name),
  },
  /** The soundtrack's audio files (read-only; see src/main/musicArt.ts). None = no music player. */
  music: {
    list: (): Promise<string[]> => ipcRenderer.invoke('music:list'),
    file: (name: string): Promise<Uint8Array | null> => ipcRenderer.invoke('music:file', name),
  },
  press: {
    setKey: (key: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('press:setKey', key),
    keyStatus: (): Promise<{ present: boolean }> =>
      ipcRenderer.invoke('press:keyStatus'),
    generate: (args: {
      personaId: string
      kind: string
      factSheet: unknown
      model?: string
    }): Promise<
      | { ok: true; headline: string; body: string; byline: string }
      | { ok: false; code: string; message: string }
    > => ipcRenderer.invoke('press:generate', args),
    gradeAnswer: (args: {
      question: string
      answer: string
    }): Promise<
      | { ok: true; tone: string; reaction: string }
      | { ok: false; code: string; message: string }
    > => ipcRenderer.invoke('press:gradeAnswer', args),
  },
}

contextBridge.exposeInMainWorld('hockey', api)

export type HockeyApi = typeof api
