/**
 * Table column heads: the shared stat/column vocabulary, keyed by the English head a table declares (`col('GP')` → t('col.gp')), so every sortable table translates without touching each column list.
 *
 * Only unambiguous heads are mapped. A head that is not in the table (a team
 * name, a one-off label) renders exactly as given — English — until a later
 * slice gives it a key.
 */
import type { ReactNode } from 'react'
import { t, type MessageKey } from './index'

const COLUMN_KEYS: Record<string, MessageKey> = {
  '#': 'col.rank',
  Player: 'col.player',
  Name: 'col.name',
  Team: 'col.team',
  Tm: 'col.teamAbbr',
  Club: 'col.club',
  Pos: 'col.pos',
  Age: 'col.age',
  Nation: 'col.nation',
  League: 'col.league',
  Season: 'col.season',
  Year: 'col.year',
  Role: 'col.role',
  Status: 'col.status',
  Type: 'col.type',
  Value: 'col.value',
  Ability: 'col.ability',
  Potential: 'col.potential',
  OVR: 'col.ovr',
  Cond: 'col.condition',
  Mor: 'col.morale',
  Form: 'col.form',
  Inj: 'col.injury',
  Salary: 'col.salary',
  Contract: 'col.contract',
  Term: 'col.term',
  Years: 'col.years',
  Expires: 'col.expires',
  Expiry: 'col.expiry',
  Clauses: 'col.clauses',
  Action: 'col.action',
  Goalie: 'col.goalie',
  GP: 'col.gp',
  G: 'col.goals',
  A: 'col.assists',
  P: 'col.points',
  PTS: 'col.pts',
  '+/-': 'col.plusMinus',
  PIM: 'col.pim',
  SOG: 'col.sog',
  'S%': 'col.shootingPct',
  TOI: 'col.toi',
  'TOI/g': 'col.toiPerGame',
  ATOI: 'col.atoi',
  PPG: 'col.ppg',
  PPA: 'col.ppa',
  PPP: 'col.ppp',
  'PP TOI': 'col.ppToi',
  SHP: 'col.shp',
  SHG: 'col.shg',
  GWG: 'col.gwg',
  OTG: 'col.otg',
  'PK TOI': 'col.pkToi',
  'PP%': 'col.ppPct',
  'PK%': 'col.pkPct',
  HIT: 'col.hits',
  BLK: 'col.blocks',
  TKA: 'col.takeaways',
  GVA: 'col.giveaways',
  AvR: 'col.avgRating',
  W: 'col.wins',
  L: 'col.losses',
  OTL: 'col.otl',
  GF: 'col.gf',
  GA: 'col.ga',
  DIFF: 'col.diff',
  Streak: 'col.streak',
  L5: 'col.last5',
  'SV%': 'col.savePct',
  GAA: 'col.gaa',
  SO: 'col.shutouts',
  SV: 'col.saves',
  SA: 'col.shotsAgainst',
  Date: 'col.date',
  'H/A': 'col.homeAway',
  Opponent: 'col.opponent',
  Result: 'col.result',
  Committed: 'col.committed',
  Players: 'col.players',
  'Cap space': 'col.capSpace',
  'Farm GP': 'col.ahlGp',
  'W/G': 'col.winsGoals',
  'SV%/A': 'col.svA',
  'GAA/P': 'col.gaaP',
  'SO/±': 'col.soPm',
  Award: 'col.award',
  Sponsor: 'col.sponsor',
  Deal: 'col.deal',
  'Years left': 'col.yearsLeft',
  'Cap hit': 'col.capHit',
}

/** The key for an English column head, if the shared vocabulary has it. */
export function columnKey(label: string): MessageKey | undefined {
  return COLUMN_KEYS[label]
}

/** Translate a column head given in English; anything unmapped passes through. */
export function col<T extends ReactNode>(label: T): T | string {
  if (typeof label !== 'string') return label
  const key = COLUMN_KEYS[label]
  return key ? t(key) : label
}
