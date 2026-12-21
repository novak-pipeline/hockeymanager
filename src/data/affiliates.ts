/**
 * The 32 farm clubs' own identities: a crest motif (drawn in code, render2d/clubArt/farmEmblems.ts), a founding year
 * and a note, keyed by the abbreviation in clubs.ts. Names and their reasons: docs/CLUB-NAMES.md. Pure data.
 */
import type { CrestShape } from '@domain'

export interface AffiliateArt {
  shape: CrestShape
  motif: string
  description: string
  founded: number
  note: string
}

const a = (shape: CrestShape, founded: number, motif: string, description: string, note: string): AffiliateArt => ({ shape, founded, motif, description, note })

export const AFFILIATE_ART: Readonly<Record<string, AffiliateArt>> = {
  GRH: a('shield', 1936, 'mason hammer and chisel over a cut block', 'A mason’s hammer and chisel crossed over a squared block of granite.',
    'Named for the quarry cutters who squared the stone the harbour city was built from. A small rink cut into a hillside.'),
  LPJ: a('oval', 1956, 'canal barge with a tow pole', 'A flat canal barge under way with its tow pole raised.',
    'The barges tied up here to wait their turn at the locks. The farm club’s players know the feeling.'),
  RRS: a('hexagon', 1957, 'stamping press', 'A stamping press coming down on its die, sparks at the edge.',
    'Named for the crews on the presses in the river plants, three shifts a day.'),
  CYC: a('roundel', 1999, 'red snapper with a raised fin', 'A snapper with its spined fin up and its mouth open.',
    'The Gulf boats land their snapper at the pier behind the rink.'),
  RVA: a('pennant', 1969, 'river rapids between rocks', 'White water running between two rocks.',
    'The rapids below the island stopped the canoes, and everyone had to get out and carry.'),
  CDW: a('triangle', 1992, 'stacked timber ends', 'Three sawn logs stacked, their rings showing.',
    'Timber country upriver. The mill whistle sounds when the home side scores.'),
  HBV: a('oval', 1998, 'pair of mullet jumping', 'Two mullet jumping clear of the bay, crossing.',
    'Named for the fish that jumps all day in the bay, and for the haircut.'),
  PHC: a('shield', 1949, 'crossed muskets and a flame', 'Two crossed muskets under a flame.',
    'The fusiliers drilled at the harbour fort while the grenadiers paraded in the city.'),
  OBS: a('pennant', 2001, 'surfboat oars over a breaker', 'Three surfboat oars standing over a breaking wave.',
    'The surfmen of the life-saving stations rowed out when everyone else rowed in. One of their boats stands in the lobby.'),
  SCF: a('roundel', 2000, 'three fletched arrows', 'Three arrows tied in a sheaf, feathers up.',
    'Somebody has to make the arrows for the archers.'),
  PBF: a('banner', 1984, 'harbour ferry head-on', 'A double-deck ferry head-on, a band round its funnel.',
    'The ferries crossed under the bluffs every quarter hour for a century.'),
  HHB: a('banner', 1938, 'brownstone row and stoop', 'A brownstone front with its tall windows and stoop.',
    'Row houses, stoops and street hockey until the lights come on. The neighbourhood club of the big city.'),
  GWC: a('hexagon', 1974, 'skipper’s wheel', 'A skipper’s wheel with eight spokes.',
    'Every second house in the cove has a boat in the yard. The rink closes for the first week of the clam season.'),
  BWP: a('diamond', 1971, 'powder keg with a lit fuse', 'A banded powder keg with a lit fuse.',
    'Black-powder mills stood along this creek, each with one wall left weak on purpose. Short fuses run in the town.'),
  SHP: a('shield', 1968, 'loaded pit cart', 'A pit cart heaped with coal on its rails.',
    'The seams under the hollow fed the furnaces down the valley. The farm club still sends its best up the line.'),
  PPC: a('diamond', 1979, 'winged letter', 'A sealed letter with a pair of wings.',
    'The couriers rode the pines road with the capital’s letters and never stayed long.'),
  LKC: a('hexagon', 1937, 'coal shovel and firebox flame', 'A stoker’s shovel in front of a firebox flame.',
    'Stokers fed the boilers of the lake mills through the winter. The same plant used to heat the rink.'),
  SLC: a('triangle', 1995, 'mountain fox head', 'A mountain fox, ears up, looking straight at you.',
    'Foxes den above the old silver workings. Quick and thin, like most of the roster.'),
  RMR: a('roundel', 1993, 'horseshoe with a hot iron', 'A horseshoe with a branding iron laid through it.',
    'Red-rock cattle country, where a loose calf was fair game. So is a loose puck.'),
  LNP: a('diamond', 2000, 'crossed canoe paddles', 'Two canoe paddles crossed over still water.',
    'The narrows join two lakes, and the town crosses by canoe until the ice comes. Then it skates.'),
  HBF: a('oval', 1998, 'fiddle and bow', 'A fiddle with its bow across it.',
    'The fiddlers of the river bend were playing before there was a music city to play in.'),
  LFD: a('banner', 1967, 'mooring bollard and hawser', 'An iron bollard with a hawser thrown round it.',
    'The deckhands caught the lines when the riverboats came in. First to work, last off the boat.'),
  SFH: a('wordmark', 2024, 'hot rod on the salt', 'A hot rod flat out with flames down its side.',
    'Every summer the speed runs come to the salt. In winter the noise comes from the rink.'),
  HST: a('pennant', 1974, 'hay bale and pitchfork', 'A round hay bale with a pitchfork standing by it.',
    'Prairie haying ends the week camp opens. A haymaker is also a punch.'),
  SAF: a('triangle', 1995, 'smudge pot and smoke', 'A smudge pot smoking under the grove.',
    'On frost nights the smudgers lit pots between the rows to save the oranges.'),
  FTH: a('shield', 1976, 'cowbell on a strap', 'A drover’s cowbell on its strap.',
    'The drovers brought the herds down out of the hills each fall. The crowd brings the bells.'),
  TCB: a('hexagon', 1973, 'rock drill bit', 'A rock drill going straight down into the ore.',
    'Taconite is hard rock, and the crews went through it one hole at a time.'),
  BYS: a('oval', 1970, 'tern in a dive', 'A tern banking over the shore, its tail forked.',
    'Terns nest on the bar all summer and will take on anything that comes near.'),
  ALR: a('roundel', 1996, 'assay balance', 'An assayer’s balance, its pans level.',
    'The assayers on the ridge tested the ore and told the truth about it.'),
  FGS: a('roundel', 2022, 'circular saw blade', 'A circular saw blade, teeth to the rim.',
    'The coast sawmills cut what the hills sent down. A new farm club in the oldest building in town.'),
  KFR: a('shield', 1973, 'two-man saw across a fir', 'A tall fir with a two-man saw through its trunk.',
    'The timberjacks worked the big firs in pairs, one on each end of the saw.'),
  DWG: a('diamond', 2017, 'gila lizard', 'A banded gila seen from above.',
    'The gila comes out of the wash after rain. Slow until it bites, and slower to let go.')
}
