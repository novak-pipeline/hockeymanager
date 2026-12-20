# Prose translation coverage

English: 179 exported pools, 2221 variant ids.

| lang | translated | of all | priority pools | stale | review |
|---|---:|---:|---:|---:|---:|
| de | 212 | 9.5% | 212/212 (100%) | 0 | 11 |
| fr | 212 | 9.5% | 212/212 (100%) | 0 | 14 |
| sv | 212 | 9.5% | 212/212 (100%) | 0 | 11 |
| fi | 212 | 9.5% | 212/212 (100%) | 0 | 9 |
| cs | 212 | 9.5% | 212/212 (100%) | 0 | 11 |
| ru | 212 | 9.5% | 212/212 (100%) | 0 | 9 |

## Priority pools

| pool | variants | de | fr | sv | fi | cs | ru |
|---|---:|---:|---:|---:|---:|---:|---:|
| career/boardMail.ts#BOARD_DELEGATED_POOL | 9 | 9 | 9 | 9 | 9 | 9 | 9 |
| career/boardMail.ts#BOARD_CONCLUDED_POOL | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| career/frontOfficeMail.ts#FRONT_OFFICE_MAIL_POOL | 20 | 20 | 20 | 20 | 20 | 20 | 20 |
| league/tentpoles.ts#RUMOR_SPAWN_POOL | 11 | 11 | 11 | 11 | 11 | 11 | 11 |
| league/tentpoles.ts#RUMOR_HOT_POOL | 41 | 41 | 41 | 41 | 41 | 41 | 41 |
| story/beatPools.ts#AI_EXTENSION_NEWS | 10 | 10 | 10 | 10 | 10 | 10 | 10 |
| story/inboxBeats.ts#GAME_STORY_POOL | 59 | 59 | 59 | 59 | 59 | 59 | 59 |
| story/inboxBeats.ts#PLAYER_NIGHT_POOL | 39 | 39 | 39 | 39 | 39 | 39 | 39 |
| story/inboxBeats.ts#INJURY_POOL | 19 | 19 | 19 | 19 | 19 | 19 | 19 |

## Lines marked for native review

- de fo.frenzy: "FRENZY" als "KAUFRAUSCH": Ton prüfen
- de fo.assign.waivers: "durch den Waiver gerutscht": DEL has no waivers; check the idiom
- de fo.res.otl.home: "OT loss" als "ein Punkt" wiedergegeben: das Suffix sagt schon n.V./n.P., und "Niederlage n.V." wäre nach Penaltyschießen falsch
- de rum.seller.b: "{team}-Kader" als Bindestrich-Kompositum mit Klubnamen: prüfen, ob das natürlich liest
- de rum.hot.seller.d3: "The {cap} question" umgestellt zu "{cap}: Die Frage, …"
- de gs.bl.d: "The one that got away" frei übertragen ("Da war mehr drin")
- de gs.gr.b: "Outshot, not outscored": Wortspiel nicht erhalten
- de pn.ht.f: Kappen aufs Eis ist eine nordamerikanische Tradition: Formulierung prüfen
- de pn.bn.b: Scorer-Notation "{goals}+{assists}" statt "G/A"
- de inj.dtd.d: "Wegen {injury}" ohne Artikel (Schlagzeilenstil): prüfen
- de inj.long.c: Satz beginnt mit der artikellosen Diagnose ("Gehirnerschütterung, und …"): prüfen
- fr fo.frenzy: « FRENZY » rendu par « FRÉNÉSIE » : à valider face au ton de RDS/TVA
- fr fo.res.otl.home: « OT loss » rendu par « un point au classement » : le suffixe dit déjà prol. ou TB, et « défaite en prolongation » serait faux après des tirs de barrage
- fr rum.seller.b: titre restructuré pour éviter l'article devant le nom du club
- fr rum.hot.j: « played his way onto the market » : tournure à valider
- fr rum.hot.seller.d3: « The {cap} question » : tournure à valider
- fr ax.r.a: RFA rendu par « autonomie avec compensation » (terme de la presse québécoise) : à valider
- fr gs.cb.big.a: « Three down » gardé à trois buts comme l'anglais, même si l'écart peut être plus grand
- fr gs.bl.d: « The one that got away » : idiome rendu librement
- fr gs.gr.b: « Outshot, not outscored » : jeu de mots non conservé
- fr pn.ht.f: tradition des casquettes lancées : formulation à valider
- fr pn.ht.h: « torches for three » : image du feu à valider
- fr pn.bn.b: abréviations B/A pour buts/aides : à valider
- fr inj.dtd.c: {area} est glosé sans article (blessure/maladie, féminins) : « avec une {area} »
- fr inj.short.d: « week-to-week » : tournure québécoise à valider
- sv fo.frenzy: "FRENZY" återgivet som "RUSCH": kontrollera tonen
- sv fo.res.otl.home: "OT loss" återgiven som "men en poäng": suffixet anger redan förl./str., och "förlust i förlängning" vore fel efter straffar
- sv rum.seller.b: "ett {team}" (neutrum framför lagnamn) som i "ett tandlöst Frölunda": kontrollera att det läses naturligt
- sv rum.hot.expiring.c3: "i {name}" (= "in {name}") kan låta anglicistiskt
- sv ax.u.a: UFA omskrivet ("helt fri att skriva på var han ville"): kontrollera mot svensk NHL-bevakning
- sv gs.bl.d: "The one that got away": idiomet översatt fritt
- sv gs.gr.b: "Outshot, not outscored": ordleken inte bevarad fullt ut
- sv gs.gs.g: "kanonaden" för "rout": kontrollera
- sv pn.ht.f: kepsar på isen är en nordamerikansk tradition: kontrollera formuleringen
- sv pn.so.c: rubriken anger skottantalet i parentes i stället för "stops all {saves}"
- sv inj.long.d: "Ingen {name} på {games}" som rubrik för "lost for": kontrollera tonen
- fi fo.frenzy: RYNTÄYS for FRENZY: check it reads as a market headline
- fi fo.captain: joukkueessa + nominative club name (no inflection allowed); check it reads naturally
- fi fo.res.otl.home: jatkoaikatappio also used for shootout losses (suffix vl) — as in the English 'OT loss'
- fi rum.unhappy.b: seurasta + nominative club name: forced by the no-inflection rule
- fi rum.unhappy.c: space-hyphen compound after a club name ('{team} -leiristä'); correct orthography, but check it is acceptable
- fi rum.hot.expiring.c: 'kirjan vanhin kauppa' is a literal carry of 'the oldest trade in the book'; check the idiom lands
- fi rum.hot.expiring.c2: space-hyphen compound '{team} -paidassa'; check it is acceptable
- fi ax.r.b: 'seuran {pos} pysyy' places the position word in apposition to avoid inflecting it
- fi ax.r.e: karsintatarjous for 'qualifying offer': check the term Finnish NHL coverage uses
- cs fo.frenzy: ŠÍLENSTVÍ for FRENZY: check it works as a market headline
- cs fo.assign.waivers: "prošel waivers": anglicism used in NHL coverage; check
- cs fo.res.otl.home: 'Prohra za bod' chosen so it stays true for overtime (pp) and shootout (sn) losses alike
- cs rum.seller.c: 'ztrácí kontakt' for 'slip out of it' (the playoff race): check
- cs rum.hot.expiring.c: 'nejstarší obchod v učebnici' carries 'the oldest trade in the book' literally
- cs rum.hot.unhappy.c3: '{pos} v letech' renders 'a {pos} his age' so the position word stays nominative
- cs rum.hot.seller.d3: 'Otázka jménem {cap}' to keep the money slot uninflected; check it reads
- cs ax.r.b: chráněný / nechráněný volný hráč used for RFA / UFA; check against Czech NHL coverage
- cs gs.cb.ot.b: 'bral i druhý bod' for 'take the extra point' (the OT-win point)
- cs pn.ht.h: 'spálil' (burned) for 'torches': check the slang
- cs pn.bn.c: 'zaplnil zápis o utkání' for 'fills the scoresheet': check the idiom
- ru fo.welcome.summer: 'лагерь развития' for development camp: check the usual Russian term
- ru fo.res.otl.home: 'после основного времени' chosen so it covers both OT (ОТ) and shootout (Б) losses
- ru rum.hot.expiring.b: no settled Russian word for a deadline 'rental'; rendered as 'усиление на остаток сезона'
- ru rum.hot.expiring.c: 'старейшая сделка в учебнике' carries 'the oldest trade in the book' literally
- ru rum.hot.unhappy.c3: position given in parentheses (амплуа ({pos})) so the glossed word stays nominative
- ru rum.hot.unhappy.d2: 'молод ({age})' keeps the age number uninflected; reads a little clipped
- ru gs.cb.d: 'От минус {deficit}' keeps the deficit a bare number; check it reads as a headline
- ru gs.cb.ot.b: 'второе очко' for 'the extra point' (the point for the OT win)
- ru pn.bn.e: 'дирижировал игрой' for 'runs the show': check the idiom
