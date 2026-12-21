# Club names (reviewed 2026-12-21)

Max, 2026-12-21: "ensure the teams are all interesting named with cool unique logos for each". Every one of the 32
default clubs and their 32 affiliates was reviewed against these rules:

- Never a real NHL, AHL, ECHL, WHA or junior team name, a variant or pun on one, or a famous defunct pro name
  (`src/data/clubs.test.ts` holds the list and checks it).
- True to the city's history, industry, landscape or folklore.
- Distinct from every other club: no two animals of the same kind, no two clubs on one theme (gold rush, wind, trees),
  at most a few "-men" names.
- Short, chantable, good on a sweater.

The data lives in `src/data/clubs.ts` (name, note, crest brief, colours, kits). Abbreviations did not change except two
affiliates whose town changed. Old saves keep the names they were started with (a save carries its own teams;
`src/main/clubRename.oldSave.test.ts`).

## The 32 clubs

| Club | Was | Why |
|---|---|---|
| Boston Ironsides | (kept) | The oak-hulled frigate in the harbour that never lost a fight; old, proud, distinctive. |
| Buffalo Canalers | (kept) | The lock crews where the canal ended; true industrial history, unique. |
| Detroit Motormen | (kept) | The assembly-line crews of Motor City; one of the few "-men" kept because it is the city. |
| Florida Tarpons | (kept) | The silver king of the flats; a real local game fish, the only fish name left in the league but one. |
| Montreal Coureurs | (kept) | The coureurs des bois, the fur runners out of the island city; French, storied, nobody else's. |
| Ottawa Shiners | Ottawa Lumbermen | Bytown's brawling Irish raftsmen of the 1830s, and a black eye; replaces a third lumber name and a "-men". |
| Tampa Bay Manatees | (kept) | The gentle giants of the warm bay, worn ironically by a ruthless club; memorable and unique. |
| Toronto Grenadiers | (kept) | The city's old grenadier regiment on the parade square; fits the oldest-market swagger. |
| Carolina Wreckers | Carolina Hammerheads | The Outer Banks wreckers who salvaged the Graveyard of the Atlantic; history instead of a generic shark, and a third fish name gone. |
| Columbus Archers | Columbus Navigators | Arch City: the lit iron arches over High Street; a strong crest (a drawn bow) instead of a borrowed explorer. |
| New Jersey Riptide | New Jersey Shoremen | The pull under the Jersey surf; punchy, singular, and one "-men" fewer. |
| New York Sandhogs | New York Empire | The tunnel crews who dug the subways and the bridge caissons; New York's own legend, where "Empire" was a slogan. |
| New York Baymen | (kept) | The clam and fish crews of the island's sound; the island club's own working name. |
| Philadelphia Liberty | (kept) | The bell and the declaration; the city's identity in one word, with an iconic crest. |
| Pittsburgh Forgemen | (kept) | The furnace crews of the three-rivers mill city; the "-men" that is the city. |
| Washington Envoys | Washington Statesmen | A city of embassies; "Statesmen" sat too close to the Senators and was a generic "-men". |
| Chicago Reapers | Chicago Gales | The reaper works that made the city's first fortune; "Gales" doubled Calgary's wind name and was bland. |
| Colorado Bighorns | Colorado Prospectors | The state's bighorn ram, head-on on steep ground; the gold rush already belongs to Edmonton. |
| Dallas Roughnecks | (kept) | The oil-rig crews; heavy hockey, true to the place. |
| Minnesota Woodsmen | (kept) | The north-woods loggers; the one lumber name the league keeps. |
| Nashville Pickers | (kept) | The session guitarists of Music City; fun and specific. |
| St. Louis Pilots | (kept) | The steamboat pilots of the big river (Mark Twain was one); the affiliate that shared the name moved off it. |
| Utah Canyoneers | (kept) | Red-rock slot canyons on a rope; modern, young, nobody else's. |
| Winnipeg Brigade | Winnipeg Northmen | The fur brigades that wintered at the Forks; "Northmen" was close to Norsemen and another "-men". |
| Anaheim Vaqueros | Anaheim Groves | The vaqueros of the old ranchos before the groves and the freeways; a tree name was bland. |
| Calgary Chinooks | (kept) | The warm wind over the mountains; now the league's only weather name. |
| Edmonton Klondikers | (kept) | The gold-seekers who set out from here on the trail north. |
| Los Angeles Moguls | Los Angeles Palms | The studio moguls who built the picture capital; glamour with a bite, where "Palms" was scenery. |
| San Jose Quicksilvers | (kept) | The valley's first fortune, the quicksilver mines; quick and a little mercurial. |
| Seattle Sockeyes | (kept) | The red salmon running up the rivers; true and local. |
| Vancouver Rainmakers | Vancouver Cedars | Rain City, and the scorer who makes it rain; a third tree name gone. |
| Vegas Neon | (kept) | The lights of the strip; short, modern, showbiz. |

Utah's colours (`0x0b0b0b`, `0x6cace4`, `0xffffff` in `clubs.ts`) have no source in this repo and are not yet checked against
the club's published palette; every other club's were (docs/FACES-AND-CRESTS.md).

"-men" names left: Motormen, Forgemen, Woodsmen, Baymen (each one is its city's defining trade).

## The affiliates

Each has its own crest and sweaters: `src/data/affiliates.ts`, emblems in `src/render2d/clubArt/farmEmblems.ts`.

| Affiliate | Was | Why |
|---|---|---|
| Granite Hills Cutters (BOS) | Granite Hills Miners | Granite cutters fit a quarry town; "Miners" doubled the Pittsburgh farm's pit theme. |
| Lockport Junction Bargemen (BUF) | (kept) | The canal barges; pairs with the Canalers. |
| Rouge River Stampers (DET) | Ironside Steel | "Steel" is a real junior name, and Ironside sat next to Boston's Ironsides; stamping-plant crews instead. Abbreviation RRS (was IRS). |
| Crystal Cove Snappers (FLA) | Crystal Cove Rays | "Rays" is Tampa Bay's baseball club; the snapper is a Gulf fish of its own. |
| Riverside Valley Rapids (MTL) | (kept) | River rapids below the island; fine for a farm club. |
| Cedarwood Loggers (OTT) | (kept) | Timber country; pairs with the raftsmen. |
| Harborview Mullets (TBY) | Harborview Seals | The (California Golden) Seals were an NHL club; the mullet is the bay's fish and hockey's haircut. |
| Port Haven Fusiliers (TOR) | Port Haven Clippers | "Clippers" is a junior name; fusiliers pair with the Grenadiers. |
| Outer Banks Surfmen (CAR) | (kept) | The life-saving crews of the Banks; the other side of the wreckers' trade. |
| Scioto Falls Fletchers (CLB) | Scioto Falls Pilots | Arrow-makers for the Archers; "Pilots" doubled St. Louis. |
| Palisade Bluffs Ferrymen (NJE) | (kept) | The Hudson ferries under the Palisades. |
| Hudson Heights Brownstones (NYE) | (kept) | The city's row houses; a neighbourhood name. |
| Gullwing Cove Skippers (NYB) | (kept) | Small-boat skippers of the sound. |
| Brandywine Powdermen (PHI) | Brandywine Millers | The powder mills on the Brandywine; "Millers" was an old Minneapolis pro name. Abbreviation BWP (was BWM). |
| Slate Hollow Pitmen (PIT) | (kept) | Coal-pit crews in the hollows. |
| Potomac Pines Couriers (WAS) | Capitol Pines Guards | Couriers carry the Envoys' dispatches; "Capitol" leaned on the Capitals. Abbreviation PPC (was CPG). |
| Lake Calumet Stokers (CHI) | (kept) | The boiler stokers of the lake mills. |
| Silver Creek Foxes (COL) | (kept) | Mountain foxes; the only fox. |
| Red Mesa Rustlers (DAL) | (kept) | Cattle country. |
| Loon Narrows Paddlers (MIN) | (kept) | Canoe country. |
| Harpeth Bend Fiddlers (NAS) | (kept) | Music City's farm club. |
| Lower Ferry Deckhands (STL) | (kept) | The riverboat crews under the pilots. |
| Salt Flats Hotrods (UTA) | Salt Flats Racers | The Racers were a WHA club; the salt-flat speed runs are hot rods. Abbreviation SFH (was SFR). |
| Hailstone Haymakers (WIN) | Hailstone Thunderheads | "Thunder" names are ECHL clubs; prairie haying, and a punch. |
| Santa Ana Flats Smudgers (ANA) | Santa Ana Flats Packers | "Packers" is Green Bay's; the smudge-pot crews who saved the groves from frost. |
| Foothills Drovers (CAL) | (kept) | Cattle drives in the foothills. |
| Taconite Bay Drillers (EDM) | (kept) | Northern drill crews. |
| Bayshore Terns (LOS) | (kept) | Shore birds. |
| Almaden Ridge Assayers (SJO) | (kept) | The men who tested the quicksilver ore. |
| Fernglen Sawyers (SEA) | (kept) | Coast sawmills. |
| Kingfir Timberjacks (VAN) | (kept) | Coast loggers. |
| Dry Wash Gilas (VEG) | (kept) | The desert's gila monster. |
