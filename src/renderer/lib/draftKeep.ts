/**
 * The one unfinished fantasy draft (docs/LEAGUE-MODES.md §2), kept on this machine after every pick and taken away when
 * its career opens. It holds what the draft was started from and the picks the GM made: the engine plays the rest of it
 * again from the seed. `pool` names the board it was drafted from, so a database changed since is noticed.
 */
import type { CareerRules } from '@data/careerRules'
import { cleanFantasy, type FantasyDraftView, type FantasyResume, type FantasySettings } from '@engine/league/fantasyDraft'

const KEY = 'dhm.openDraft'

export interface KeptDraft {
  v: 1
  seed: number
  modId: string
  team: { teamId: string; name: string; abbreviation: string; colors?: { primary: number; secondary: number } }
  settings: FantasySettings
  rules: CareerRules
  opts?: { boardCanFire: boolean; ironman: boolean }
  mentor: boolean
  resume: FantasyResume
}

/** Where the draft stands, as the engine takes it back. */
export function resumeOf(v: FantasyDraftView, pool: string): FantasyResume {
  return { pool, made: v.picks.length, mine: v.picks.filter((p) => p.teamId === v.userTeamId).map((p) => p.id), queue: [...v.queue] }
}

export function readKeptDraft(store: Pick<Storage, 'getItem'> = localStorage): KeptDraft | null {
  try {
    const d = JSON.parse(store.getItem(KEY) ?? 'null') as KeptDraft | null
    if (!d || d.v !== 1 || !Number.isSafeInteger(d.seed) || typeof d.modId !== 'string' || typeof d.team?.teamId !== 'string' || typeof d.team.name !== 'string') return null
    const r = d.resume
    const ids = (a: unknown): a is string[] => Array.isArray(a) && a.every((x) => typeof x === 'string')
    if (!r || typeof r.pool !== 'string' || !Number.isSafeInteger(r.made) || r.made < 0 || !ids(r.mine) || !ids(r.queue)) return null
    return { ...d, settings: cleanFantasy(d.settings), rules: d.rules && typeof d.rules === 'object' ? d.rules : {}, mentor: d.mentor !== false }
  } catch { return null }
}

export function keepDraft(d: KeptDraft, store: Pick<Storage, 'setItem'> = localStorage): void {
  try { store.setItem(KEY, JSON.stringify(d)) } catch { /* no room: the draft goes on, only the bookmark is missing */ }
}

export function dropKeptDraft(store: Pick<Storage, 'removeItem'> = localStorage): void {
  try { store.removeItem(KEY) } catch { /* nothing kept */ }
}
