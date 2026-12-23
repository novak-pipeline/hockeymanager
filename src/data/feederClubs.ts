/**
 * The junior, college and European leagues of the FICTIONAL world (what ships): every
 * league, club, town and trophy name is invented. `key` names the league model each one
 * plays by (youth intake, transfer rules, formats, strength); the engine resolves the
 * abbreviation to it through FICTIONAL_LEAGUE_KEYS in engine/league/leagueStrength.ts.
 * Sizes and nation mixes mirror the imported world, because the youth intake's talent
 * curve is calibrated against that many junior clubs (engine/world/youthIntake.ts).
 */

export interface FeederLeague {
  /** League model it plays by (canonicalLeagueKey). */
  key: string
  name: string
  abbrev: string
  nation: string
  level: number
  reputation: number
  upperAgeLimit?: number
  /** Men's leagues: what a club's regulars rate, on the fictional big league's scale. */
  men?: { mean: number; sd: number; mix: ReadonlyArray<readonly [string, number]>; ages: readonly [number, number, number, number]; kids: number }
  /** "Town/Nickname" per club. A junior loop whose clubs are the men's clubs' own
   *  U20 sides lists only its extra clubs and names the parent league. */
  clubs: readonly string[]
  sidesOf?: string
}

const list = (s: string): string[] => s.split(',').map((x) => x.trim()).filter(Boolean)

const EURO_AGES = [27.5, 4.2, 23, 38] as const

export const FEEDER_LEAGUES: readonly FeederLeague[] = [
  /* ── major junior ── */
  {
    key: 'OHL', name: 'Upper Lakes Major Junior League', abbrev: 'ULJL', nation: 'Canada', level: 1, reputation: 13, upperAgeLimit: 21,
    clubs: list(`Port Sable/Lanterns, Kettle Narrows/Herons, Tamarack Bay/Anglers, Stonewick/Quarrymen, Harrow Mills/Millers,
      Elderbank/Constables, Birchmount Falls/Voyagers, Queensferry/Lamplighters, Marlow Junction/Switchmen, Copperhead Lake/Muskies,
      Saint Alban/Pipers, Dunmore Harbour/Schooners, Larkfield/Kestrels, Grand Portage Bay/Trappers, Thornbury Locks/Lockkeepers,
      Ashgrove/Orchardmen, Cedar Point/Beacons, Wexcombe/Wardens`),
  },
  {
    key: 'WHL', name: 'Prairie and Mountain Major Junior League', abbrev: 'PMJL', nation: 'Canada', level: 1, reputation: 13, upperAgeLimit: 21,
    clubs: list(`Coldwater Flats/Threshers, Bitterroot Crossing/Mule Skinners, Elkhorn Ridge/Elks, Saddle Lake/Ranch Hands, Fort Merrow/Sentries,
      Wheatland/Harvesters, Sundance Coulee/Coulee Dogs, Granite Pass/Avalanchers, Kootenai Bend/Ospreys, Marten River/Martens,
      Blackfoot Plain/Plainsmen, Cutbank Creek/Kingfishers, Spruce Hollow/Lumberkings, Larch Valley/Goshawks, Halfmoon Butte/Night Riders,
      Pine Harbour/Breakers, Whitehorn/Ptarmigans, Redwillow/Magpies, Antler Hills/Pronghorns, Rimrock/Goats`),
  },
  {
    key: 'QMJHL', name: 'Ligue junior du Fleuve', abbrev: 'LJF', nation: 'Canada', level: 1, reputation: 13, upperAgeLimit: 21,
    clubs: list(`Sainte-Mirande/Corsaires, Val-des-Pins/Pinsons, Baie-Corbeau/Corbeaux, Rivière-aux-Loutres/Loutres, Pointe-Marin/Marins,
      Mont-Clairval/Alpinistes, Saint-Orval/Forgerons, Lac-Tonnerre/Tonnerre, Cap-Rosier Sud/Goélands, Belle-Anse-Nord/Phares,
      Saint-Ludovic/Chevaliers, Grande-Pinède/Bûcherons, Anse-au-Héron/Échassiers, Port-Lavigne/Navigateurs, Chute-Dorée/Caribous, Les Érables-du-Roi/Sucriers`),
  },
  /* ── US junior ── */
  {
    key: 'USHL', name: 'Heartland Junior League', abbrev: 'HLJL', nation: 'United States', level: 1, reputation: 12, upperAgeLimit: 21,
    clubs: list(`Prairie Junction/Barnstormers, Cornell Bluffs/Grain Kings, Silver Prairie/Meadowlarks, Mapleton Falls/Sawbills, Two Forks/Ferrets,
      Cedar Marsh/Bullfrogs, Waconda/Thunderheads, Fort Dearing/Dragoons, Millbrook Station/Conductors, Lincoln Heights/Railsplitters,
      Oxbow/Oxen, Red Barn/Weathervanes, Buckeye Ferry/Boatmen, Tallgrass/Twisters, Harvest City/Scarecrows, Blue Mound/Moundbuilders`),
  },
  {
    key: 'NAHL', name: 'Frontier Junior League', abbrev: 'FRJL', nation: 'United States', level: 2, reputation: 10, upperAgeLimit: 21,
    clubs: list(`Juniper Springs/Jackrabbits, Dry Fork/Diggers, Caribou Notch/Moosemen, Kodiak Sound/Halibuts, Frostburg Landing/Snowshoers,
      Timber Lake/Mudpuppies, Sweetwater Gap/Sidewinders, Cactus Wells/Prickly Pears, Iron Valley/Smelters, Lone Star Crossing/Trail Bosses,
      Hatchet Creek/Hatchets, Walleye Point/Trawlers, Birch Run Township/Porcupines, Painted Rock/Mustangers, Bear Hollow/Cubs,
      Glacier Forks/Icebreakers, Mesa Blanca/Matadors, North Ferry/Tugmen, Stillmeadow/Crickets, Pickerel Lake/Pickerels, Wolf Prairie/Howlers,
      Shale City/Shalemen, Tundra Gate/Sled Dogs, Sawtooth/Buzzsaws, Elm Harbor/Keelmen, Cinder Falls/Cinders`),
  },
  /* ── US college ── */
  {
    key: 'NCAA', name: 'Collegiate Hockey Union', abbrev: 'CHU', nation: 'United States', level: 1, reputation: 14, upperAgeLimit: 25,
    clubs: list(`Fairhaven State/Lighthouses, Merriam Valley/Marmots, Eastlake Tech/Gearmen, Northfield Pines/Woodpeckers, Ashby/Scholars,
      Whitcombe/Whitecaps, Great Marsh State/Marsh Hawks, Calder/Curlews, Thaxter/Tritons, Penhallow/Pilgrims,
      Lake Winslow/Loons, Superior Shore/Agates, Iron Range Tech/Taconites, Harlan State/Hornets, Beaumont Hill/Bishops,
      Saint Crispin/Cobblers, Saint Leander/Swimmers, Old Harbor/Harbormasters, Winterbourne/Snow Geese, Kingsley Falls/Kingfishers,
      Dorrance/Deacons, Mount Severn/Mountaineers, Holloway/Nighthawks, Tilden State/Tillers, Brightwater/Blue Herons, Crossfield/Crossbills,
      Grafton Tech/Granites, Hollins Point/Privateers, Wellesmere/Wasps, Redfern/Foxhounds, Lakota Plains State/Prairie Dogs, Denholm/Dalesmen,
      Rockridge State/Rockhounds, Pinnacle/Peregrines, Sierra Norte/Sierras, Cold Spring State/Springers, Marquand/Marauders, Hampstead Tech/Hammers,
      Greenbrook/Gremlins, Westerly State/Westerlies, Eastbrook/Ermines, Bayfield Lakes/Bitterns, Clearwater State/Cormorants, Ridgemont/Ridgebacks,
      Fort Laurel/Laurels, Stratham/Stags, Whitmarsh/Wolfhounds, Danbridge/Drummers, Hawthorne State/Hedgehogs, Averill/Arrows,
      Montclair Heights/Mockingbirds, Silver Bay State/Silversides`),
  },
  /* ── minor pro ── */
  {
    key: 'ECHL', name: 'Interstate Hockey League', abbrev: 'ISHL', nation: 'United States', level: 3, reputation: 13,
    men: { mean: 37, sd: 3.6, mix: [['United States', 52], ['Canada', 42], ['Sweden', 2], ['Finland', 1], ['Russia', 1], ['Czechia', 1], ['Slovakia', 1]], ages: [25.5, 2.6, 21, 34], kids: 0 },
    clubs: list(`Magnolia City/Ragtimers, Piedmont Falls/Peddlers, Palmetto Bay/Spoonbills, Copper Basin/Prospectors, Boxcar Junction/Hobos,
      Gulf Haven/Shrimpers, Tidewater/Oystermen, Bluegrass Station/Thoroughbreds, Derby Hill/Jockeys, Sagebrush/Tumbleweeds,
      Canal Fulton Heights/Mules, Steelton Ridge/Riveters, Cypress Landing/Snapping Turtles, Orchard Park Falls/Cidermen, Marble Hill/Stonecutters,
      Desert Junction/Scorpions, Saltbox Harbor/Lobstermen, Rivergate/Riverboats, High Mesa/Hoodoos, Cotton Crossing/Boll Weevils`),
  },
  /* ── Europe: men ── */
  {
    key: 'KHL', name: 'Great Eastern League', abbrev: 'GEHL', nation: 'Russia', level: 1, reputation: 17,
    men: { mean: 46.5, sd: 4.2, mix: [['Russia', 80], ['Belarus', 5], ['Kazakhstan', 4], ['Canada', 4], ['Czechia', 2], ['United States', 2], ['Sweden', 1], ['Finland', 1], ['Latvia', 1]], ages: EURO_AGES, kids: 4 },
    clubs: list(`Severogorsk-na-Volge/Burany, Belorechensk/Belka, Zarechnaya/Granit, Krasny Mys/Mayak, Novy Kedrovsk/Kedr, Ozernograd/Osetry,
      Stalnaya Gora/Molot-Stal, Verkhny Bor/Glukhari, Tikhaya Gavan/Gavan, Snezhnaya/Vyuga, Zolotoy Bereg/Yantar, Chernolesye/Volki, Ust-Kamyshin/Kamysh,
      Medvezhy Ruchey/Ruchey, Uralgorod/Samotsvety, Sibirskoye/Tayga, Volgorechye/Burlaki, Dalny Port/Kapitany, Solnechny Yar/Yar, Ryabinovka/Ryabina,
      Kamenny Brod/Kamen, Polyarnaya Zvezda/Siyanie`),
  },
  {
    key: 'SHL', name: 'Norrskensligan', abbrev: 'NSL', nation: 'Sweden', level: 1, reputation: 17,
    men: { mean: 45.5, sd: 4, mix: [['Sweden', 76], ['Finland', 9], ['Canada', 6], ['United States', 4], ['Norway', 2], ['Denmark', 2], ['Czechia', 1]], ages: EURO_AGES, kids: 4 },
    clubs: list(`Norrvik/Järv, Tallhamra/HK, Storbäcken/IF, Älvshamn/Älgar, Granköping/Stål, Lövsund/BK, Sälboda/Sälar, Björkviken/IK,
      Vinterås/Frost, Kronholmen/Kronor, Fjällnäset/HF, Östergruvan/Gruvan, Hammarsjö/Hammare, Silverforsen/Silver`),
  },
  {
    key: 'LIIGA', name: 'Kaamossarja', abbrev: 'KAAS', nation: 'Finland', level: 1, reputation: 15,
    men: { mean: 43, sd: 4.2, mix: [['Finland', 84], ['Sweden', 6], ['Canada', 5], ['Czechia', 2], ['United States', 2], ['Latvia', 1]], ages: EURO_AGES, kids: 4 },
    clubs: list(`Koskiranta/Kosket, Hallasaari/Halla, Karhuniemi/Karhut, Rautalinna/Rauta, Pohjanlampi/Pohja, Satamakylä/Satama, Hiidenvuori/Hiidet, Susijoki/Sudet,
      Kuusiharju/Kuuset, Talvilahti/Talvi, Honkasalmi/Hongat, Merikallio/Myrsky, Ilveskoski/Ilvekset, Routamäki/Routa, Kultasuo/Kulta, Jääperä/Jää`),
  },
  {
    key: 'NL', name: 'Helvetia Hockey League', abbrev: 'HVL', nation: 'Switzerland', level: 1, reputation: 17,
    men: { mean: 45, sd: 4, mix: [['Switzerland', 70], ['Finland', 8], ['Sweden', 8], ['Canada', 8], ['Czechia', 3], ['United States', 3]], ages: EURO_AGES, kids: 3 },
    clubs: list(`Oberalpstadt/Steinböcke, Seewalden/HC, Gletschertal/Gletscher, Montfleury/Aiglons, Rothornen/EHC, Lac-Vallorbe Sud/Brochets, Sankt Beaten/Wächter,
      Hohenfluhen/Falken, Valdoro/Leoni, Tannegg/SC, Belmont-sur-Lac/HC, Steinerbrugg/Brücken, Murmelen/Murmeltiere, Schwarzsee-Dorf/Raben`),
  },
  {
    key: 'EXTRALIGA', name: 'Koruna Liga', abbrev: 'KORL', nation: 'Czechia', level: 1, reputation: 15,
    men: { mean: 43, sd: 4.2, mix: [['Czechia', 76], ['Slovakia', 13], ['Canada', 6], ['Finland', 2], ['Latvia', 2], ['Sweden', 1]], ages: EURO_AGES, kids: 4 },
    clubs: list(`Hradec nad Orlou/Orli, Kamenná Lhota/Kameník, Stříbrnice/Stříbro, Vlčí Hora/Vlci, Lesná Skála/Rysové, Dubové Pole/Dubáci, Říčany pod Horou/HC,
      Černý Důl/Havíři, Zlatá Studna/Zlaťáci, Jelení Potok/Jeleni, Bystré Údolí/Bystřina, Sokolí Vrch/Sokolové, Mlýnské Brody/Mlynáři, Sklárna/Skláři`),
  },
  {
    key: 'DEL', name: 'Rhein-Elbe-Liga', abbrev: 'REL', nation: 'Germany', level: 1, reputation: 15,
    men: { mean: 43, sd: 4.2, mix: [['Germany', 56], ['Canada', 21], ['United States', 12], ['Austria', 4], ['Sweden', 3], ['Finland', 2], ['Czechia', 2]], ages: EURO_AGES, kids: 3 },
    clubs: list(`Eisenwalde/Hämmer, Hafenburg/Seebären, Königsfurt/Könige, Schwarztal/Wildkatzen, Neu-Rheinau/Flößer, Birkenried/Reiher, Falkenrode/Greifen,
      Grubenstadt/Bergleute, Luchsbrück/Luchse, Hirschau-Tal/Hirsche, Winterfeld/Eisvögel, Domstadt/Türmer, Moorhausen/Otter, Sturmhagen/Sturm`),
  },
  /* ── Europe: under-20 ── */
  {
    key: 'MHL', name: 'Great Eastern Junior League', abbrev: 'GEJL', nation: 'Russia', level: 2, reputation: 12, upperAgeLimit: 21, sidesOf: 'GEHL',
    clubs: list(`Vetrovsk/Vetry, Lesnaya Polyana/Lesoruby, Kholodny Klyuch/Klyuch, Beregovoye/Chayki, Sosnovy Log/Sosny, Stepnaya/Stepnyaki, Rudny Kray/Rudokopy, Zimnyaya Sloboda/Snegiri,
      Orlinoye/Orlyata, Mostovaya/Mostoviki, Parovoznoye/Parovoz, Izumrudny/Izumrud, Bely Klyk/Klyki, Kuznechnaya/Kuznetsy`),
  },
  { key: 'J20', name: 'Norrskensligan U20', abbrev: 'NSU', nation: 'Sweden', level: 2, reputation: 12, upperAgeLimit: 21, sidesOf: 'NSL', clubs: list(`Ekbacken/IF, Isfjärden/HC, Rävlanda Norra/Rävar, Skärholma/BK, Myrheden/IK, Uddkulla/HK`) },
  { key: 'U20SM', name: 'Kaamossarja U20', abbrev: 'KAU', nation: 'Finland', level: 2, reputation: 12, upperAgeLimit: 21, sidesOf: 'KAAS', clubs: [] },
  { key: 'CZEJR', name: 'Koruna Junior Liga', abbrev: 'KORJ', nation: 'Czechia', level: 2, reputation: 11, upperAgeLimit: 21, sidesOf: 'KORL', clubs: list(`Borová Lhůta/Borci, Tichý Mlýn/HC`) },
  {
    key: 'SVKJR', name: 'Tatra Junior League', abbrev: 'TAJL', nation: 'Slovakia', level: 2, reputation: 10, upperAgeLimit: 21,
    clubs: list(`Orlie Skaly/Orly, Zimná Dolina/HK, Medvedia Hora/Medvede, Kamenný Most/Kamenári, Vlčie Pole/Svorka, Biely Potok nad Váhom/Pstruhy, Strieborná Baňa/Baníci, Horná Jedľa/Jedle,
      Sokolia Lúka/Sokoly, Hradné Lúky/Strážcovia, Dubový Háj/Duby, Ľadová Studňa/Ľadovci`),
  },
  { key: 'DNL', name: 'Rhein-Elbe Junior League', abbrev: 'REJL', nation: 'Germany', level: 2, reputation: 11, upperAgeLimit: 21, sidesOf: 'REL', clubs: [] },
]

/** Kit colours, dealt so that neighbours in a league never share a primary. */
export const FEEDER_COLORS: ReadonlyArray<readonly [number, number]> = [
  [0x0b2545, 0xf2b705], [0x8c1c13, 0xf4f1de], [0x14532d, 0xe5b94e], [0x1d1d1f, 0xd9480f], [0x5b2a86, 0xe9e4f0],
  [0x005f73, 0xee9b00], [0xb5179e, 0x14213d], [0x3a5a40, 0xf1faee], [0x9a031e, 0x0f4c5c], [0x264653, 0xe76f51],
  [0x1b4f9c, 0xffffff], [0x6b3f1d, 0xf6e7c1], [0x2b2d42, 0x8ecae6], [0xc8102e, 0x111111], [0x00704a, 0xffffff],
  [0xe07a00, 0x1c2541], [0x7a1f3d, 0xc9b27c], [0x0077b6, 0xcaf0f8], [0x4a4e69, 0xf2c14e], [0x006d5b, 0x101820],
  [0xd4a017, 0x3b2314], [0x31572c, 0xd90429], [0x1f2a60, 0xe63946],
]
