/**
 * Whose work ships in the game: the names the Credits panel in Settings shows. The CC BY models must be named in the
 * game itself; the rest is thanks. Full licence texts are in THIRD-PARTY-NOTICES.txt (scripts/release/notices.mjs).
 * credits.test.ts holds these lists to scripts/sfx/sources.json and to that script.
 */
export const CC_BY = 'creativecommons.org/licenses/by/4.0'

export const CC_BY_MODELS: ReadonlyArray<{ title: string; by: string; url: string }> = [
  { title: 'Hockey Goalie Mask', by: 'matýsek', url: 'sketchfab.com/3d-models/12fe01ffe0d4443b96292815bb79958a' },
  { title: 'Golden Trophy', by: 'Incg5764', url: 'sketchfab.com/3d-models/79389eecca164e27a75d362fbbecfe3b' },
  { title: 'Antique Trophy Goblets', by: 'Mad_Lobster_Workshop', url: 'sketchfab.com/3d-models/07b46238d3d34842af48ad817f38f341' },
]

export const FREESOUND_AUTHORS: readonly string[] = [
  '13FPanska_Marval_Lukas',
  'Anthousai',
  'craigsmith',
  'Danjocross',
  'Ev-Dawg',
  'fi2lcallpeace',
  'G40X',
  'Garuda1982',
  'icmusic',
  'JadeW40',
  'jpkweli',
  'KALeigh0218',
  'keus92',
  'Kinoton',
  'kyles',
  'Luisa_Sanchez',
  'lukiacostello',
  'magnuswaker',
  'martinimeniscus',
  'mglennsound',
  'mikeonfire99',
  'mrrap4food',
  'newagesoup',
  'noah0189',
  'nyseagull',
  'producerdan',
  'reconsider59',
  'Rehanjo',
  'Robson220pl',
  'Rosa-Orenes256',
  'Santi171',
  'SeanPorio',
  'ShangusBurger',
  'Sheyvan',
  'simonlabelle',
  'SpliceSound',
  'splodge123',
  'strongbot',
  'TheGreenEyedGhost',
  'yfjesse',
]

export const FURNITURE = ['Poly Haven', 'ambientCG'] as const
export const SOFTWARE = ['Electron', 'React', 'three.js', 'PixiJS', 'Rapier', 'Framer Motion', 'Zustand', 'Phosphor Icons', 'GNM (Google)'] as const
export const FONTS = ['Inter', 'Barlow Condensed'] as const
