/**
 * The one unfinished draft (docs/LEAGUE-MODES.md §2, docs/handoff/EXPANSION-CLUB.md): a fantasy draft or a new club's
 * expansion draft, kept on this machine after every pick and taken away when its career opens. It holds what the draft was
 * started from and what the GM did in it: the engine plays the rest of it again from the seed. `pool` and `board` name
 * the board it was drafted from, so a database changed since is noticed.
 */
import type { CareerRules } from '@data/careerRules'
import type { ExpansionResume } from '@engine/league/expansion'
import { cleanFantasy, type FantasyDraftView, type FantasyResume, type FantasySettings } from '@engine/league/fantasyDraft'
import { readClubForm, type ClubForm } from './clubForm'

const KEY = 'dhm.openDraft'

interface KeptBase {
  v: 1
  seed: number
  modId: string
  team: { teamId: string; name: string; abbreviation: string; colors?: { primary: number; secondary: number } }
  rules: CareerRules
  opts?: { boardCanFire: boolean; ironman: boolean }
  mentor: boolean
}
export interface KeptFantasy extends KeptBase {
  kind?: 'fantasy'
  settings: FantasySettings
  resume: FantasyResume
}
export interface KeptExpansion extends KeptBase {
  kind: 'expansion'
  /** The new club as the GM made it. */
  form: ClubForm
  /** Clubs on the board. */
  clubs: number
  resume: ExpansionResume
}
export type KeptDraft = KeptFantasy | KeptExpansion

/** Where the draft stands, as the engine takes it back. */
export function resumeOf(v: FantasyDraftView, pool: string): FantasyResume {
  return { pool, made: v.picks.length, mine: v.picks.filter((p) => p.teamId === v.userTeamId).map((p) => p.id), queue: [...v.queue] }
}

const ids = (a: unknown): a is string[] => Array.isArray(a) && a.every((x) => typeof x === 'string')

function readExpansion(d: KeptExpansion): KeptExpansion | null {
  const form = readClubForm(d.form), r = d.resume
  if (!form || !Number.isSafeInteger(d.clubs) || !r || typeof r.board !== 'string' || !ids(r.picks) || !Array.isArray(r.offers)) return null
  if (!r.offers.every((o) => o && typeof o.id === 'string' && ['open', 'agreed', 'declined'].includes(o.state))) return null
  return { ...d, form }
}

export function readKeptDraft(store: Pick<Storage, 'getItem'> = localStorage): KeptDraft | null {
  try {
    const d = JSON.parse(store.getItem(KEY) ?? 'null') as KeptDraft | null
    if (!d || d.v !== 1 || !Number.isSafeInteger(d.seed) || typeof d.modId !== 'string' || typeof d.team?.teamId !== 'string' || typeof d.team.name !== 'string') return null
    const base = { rules: d.rules && typeof d.rules === 'object' ? d.rules : {}, mentor: d.mentor !== false }
    if (d.kind === 'expansion') { const x = readExpansion(d); return x && { ...x, ...base } }
    const r = d.resume
    if (!r || typeof r.pool !== 'string' || !Number.isSafeInteger(r.made) || r.made < 0 || !ids(r.mine) || !ids(r.queue)) return null
    return { ...d, settings: cleanFantasy(d.settings), ...base }
  } catch { return null }
}

/** Something is kept that can't be read any more: take it away, and say that it was there. */
export function dropBrokenDraft(store: Pick<Storage, 'getItem' | 'removeItem'> = localStorage): boolean {
  try {
    if (store.getItem(KEY) === null || readKeptDraft(store)) return false
    store.removeItem(KEY)
    return true
  } catch { return false }
}

export function keepDraft(d: KeptDraft, store: Pick<Storage, 'setItem'> = localStorage): void {
  try { store.setItem(KEY, JSON.stringify(d)) } catch { /* no room: the draft goes on, only the bookmark is missing */ }
}

export function dropKeptDraft(store: Pick<Storage, 'removeItem'> = localStorage): void {
  try { store.removeItem(KEY) } catch { /* nothing kept */ }
}
