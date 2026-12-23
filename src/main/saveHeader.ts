/**
 * The display header of a save (club, season, record, newest headlines) lifted out of its snapshot. Pure and free of
 * Electron, so it runs in the save-header worker (saveHeaderWorker.ts): a career is ~60 MB of JSON, and parsing one
 * on the main process froze the whole window.
 */
/** Optional header fields surfaced in the save list (pulled from the snapshot). */
export interface SaveHeader {
  saveName?: string
  teamName?: string
  /** Display-only: the user club's abbreviation and colours (title-screen crest). */
  teamAbbr?: string
  teamColors?: { primary: number; secondary: number }
  year?: number
  phase?: string
  savedAt?: string
  /** Display-only: the in-game date the save was written on (YYYY-MM-DD). */
  gameDateISO?: string
  /** Display-only: the user club's record this season (title-screen card). */
  record?: SaveRecord
  /** Display-only: the newest headlines, newest first (title-screen ticker). */
  headlines?: string[]
  /** Display-only: the game version and rules edition the career was started on, and the version the file was
   *  saved with (docs/YEARLY-UPDATES.md §4, item 4). Absent on saves from before stamps. */
  /** Display-only: an Ironman career, the only save it has. */
  ironman?: true
  startedOn?: { gameVersion: string; rulesEdition: string }
  savedWith?: { gameVersion: string; rulesEdition: string }
}

export interface SaveRecord {
  gp: number
  w: number
  l: number
  otl: number
  pts: number
}

/** How many headlines the title ticker carries. */
const HEADLINE_COUNT = 6

/** Pull the display header out of a parsed snapshot, tolerating any shape. */
export function extractHeader(parsed: unknown): SaveHeader {
  const header: SaveHeader = {}
  if (typeof parsed !== 'object' || parsed === null) return header
  const s = parsed as Record<string, unknown>
  if (typeof s['saveName'] === 'string') header.saveName = s['saveName']
  if (typeof s['savedAt'] === 'string') header.savedAt = s['savedAt']
  if (typeof s['gameDateISO'] === 'string') header.gameDateISO = s['gameDateISO']
  if (typeof s['phase'] === 'string') header.phase = s['phase']
  if (typeof s['year'] === 'number') header.year = s['year']
  const stamp = (v: unknown): { gameVersion: string; rulesEdition: string } | null => {
    const o = v as Record<string, unknown> | null | undefined
    return o && typeof o === 'object' && typeof o['gameVersion'] === 'string' && typeof o['rulesEdition'] === 'string'
      ? { gameVersion: o['gameVersion'], rulesEdition: o['rulesEdition'] }
      : null
  }
  const started = stamp(s['startedOn'])
  if (started) header.startedOn = started
  if (s['ironman'] && typeof s['ironman'] === 'object') header.ironman = true
  const saved = stamp(s['savedWith'])
  if (saved) header.savedWith = saved
  // Team name lives inside the serialized league data, keyed by userTeamId.
  try {
    const leagueData = s['leagueData'] as { teams?: Array<[string, unknown]> } | undefined
    const entry = leagueData?.teams?.find(([id]) => id === s['userTeamId'])
    const team = entry?.[1] as { name?: unknown; abbreviation?: unknown; colors?: { primary?: unknown; secondary?: unknown } } | undefined
    const name = team?.name
    if (typeof name === 'string') header.teamName = name
    if (typeof team?.abbreviation === 'string') header.teamAbbr = team.abbreviation
    const c = team?.colors
    if (c && typeof c.primary === 'number' && typeof c.secondary === 'number') {
      header.teamColors = { primary: c.primary, secondary: c.secondary }
    }
  } catch {
    /* header stays partial — listing must never fail on one odd save */
  }
  try {
    const rows = s['standings'] as Array<[string, unknown]> | undefined
    const row = rows?.find(([id]) => id === s['userTeamId'])?.[1] as Record<string, unknown> | undefined
    const n = (k: string): number | null => (typeof row?.[k] === 'number' ? (row[k] as number) : null)
    const gp = n('gamesPlayed'), w = n('wins'), l = n('losses'), otl = n('overtimeLosses'), pts = n('points')
    if (gp !== null && w !== null && l !== null && otl !== null && pts !== null) header.record = { gp, w, l, otl, pts }
  } catch {
    /* no record on the card */
  }
  try {
    const news = s['news'] as Array<Record<string, unknown>> | undefined
    if (Array.isArray(news)) {
      const seen = new Set<string>()
      const picked: string[] = []
      // The career unshifts news, so the array is already newest first.
      for (let i = 0; i < news.length && picked.length < HEADLINE_COUNT; i++) {
        const item = news[i]
        const h = item?.['headline']
        if (typeof h !== 'string' || !h.trim() || item?.['digest'] || item?.['channel'] === 'feed') continue
        const line = h.trim()
        if (seen.has(line)) continue
        seen.add(line)
        picked.push(line)
      }
      if (picked.length > 0) header.headlines = picked
    }
  } catch {
    /* no ticker lines */
  }
  return header
}
