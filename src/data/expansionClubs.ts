/**
 * Ready-made clubs for a career that starts as an expansion club (engine/league/expansion.ts): a place without a team in
 * the game's league, a name that echoes no real club, colours, an emblem and a farm town. The player changes any of it.
 */
export interface ExpansionIdea {
  city: string
  nickname: string
  abbreviation: string
  colours: readonly [number, number, number]
  /** Emblem key (render2d/clubArt/emblems.ts) and crest shape. */
  emblem: string
  shape: 'shield' | 'roundel' | 'diamond' | 'pennant' | 'hexagon' | 'oval' | 'triangle' | 'banner'
  /** Sweater design (render2d/clubArt/jerseyDesigns.ts). */
  design: string
  farm: { city: string; nickname: string; abbreviation: string }
}

export const EXPANSION_IDEAS: readonly ExpansionIdea[] = [
  { city: 'Halifax', nickname: 'Keepers', abbreviation: 'HFX', colours: [0x12355b, 0xf4c542, 0xffffff], emblem: 'lighthouse', shape: 'roundel', design: 'wave', farm: { city: 'Lunenburg', nickname: 'Dorymen', abbreviation: 'LUN' } },
  { city: 'Quebec', nickname: 'Toboggans', abbreviation: 'QUE', colours: [0x1f5fa8, 0xe8eef4, 0xb3262e], emblem: 'sled', shape: 'shield', design: 'hoops', farm: { city: 'Chaudière', nickname: 'Lumbermen', abbreviation: 'CHD' } },
  { city: 'Houston', nickname: 'Stevedores', abbreviation: 'HOU', colours: [0x0f3b3a, 0xf08a24, 0xe9e4d6], emblem: 'anchor', shape: 'hexagon', design: 'bold', farm: { city: 'Brazos Bend', nickname: 'Haulers', abbreviation: 'BZB' } },
  { city: 'Kansas City', nickname: 'Stockmen', abbreviation: 'KCS', colours: [0x7a1f2b, 0xe3c9a0, 0x1c1c1c], emblem: 'lariat', shape: 'oval', design: 'yoke', farm: { city: 'Flint Hills', nickname: 'Plainsmen', abbreviation: 'FLH' } },
  { city: 'Milwaukee', nickname: 'Coopers', abbreviation: 'MKE', colours: [0x5b3a1e, 0xf0b429, 0xf5efe2], emblem: 'gear', shape: 'roundel', design: 'barber', farm: { city: 'Kettle Moraine', nickname: 'Millers', abbreviation: 'KTM' } },
  { city: 'Atlanta', nickname: 'Switchmen', abbreviation: 'ATL', colours: [0x2a2438, 0xe4572e, 0xd9d9e0], emblem: 'bell', shape: 'diamond', design: 'chest', farm: { city: 'Stone Ridge', nickname: 'Signalmen', abbreviation: 'STR' } },
  { city: 'Portland', nickname: 'Evergreens', abbreviation: 'PDX', colours: [0x1e4d3a, 0xc9d6c3, 0xd98e32], emblem: 'cedar', shape: 'triangle', design: 'cape', farm: { city: 'Columbia Gorge', nickname: 'Windjammers', abbreviation: 'CGW' } },
  { city: 'Saskatoon', nickname: 'Harvesters', abbreviation: 'SKN', colours: [0xd9a21b, 0x20344f, 0xffffff], emblem: 'scythe', shape: 'banner', design: 'sash', farm: { city: "Qu'Appelle", nickname: 'Threshers', abbreviation: 'QUA' } },
]
