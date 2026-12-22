# Prose audit (the Wire) — imported: NHL (EHM import, dev) - 2026-27 · seed 2029 · one regular season (days 1–201, deadline day 150)

- Wire posts: **148** — **5.2 per week** over the season, 6.8 per week up to the deadline, 5.7 per week in the last three weeks before it
- insider rumour calls resolved: **36** of 36 reported — **25 came true, 11 wrong (69% true)**
  - tw:delorme 2025: 14 right, 9 wrong
  - tw:kowalczyk 2025: 11 right, 2 wrong
- sentences **402**, distinct skeletons **215**, repetition index **1.87**
- pool variants covered: **126**

| kind (logged) | n |
|---|---:|
| shopping | 51 |
| rumour | 36 |
| done | 28 |
| capTrouble | 15 |
| dead | 8 |
| stall | 3 |
| chasing | 2 |
| board | 2 |
| gmQuote | 2 |
| stallDone | 1 |

| author | posts |
|---|---:|
| tw:delorme | 80 |
| tw:kowalczyk | 51 |
| tw:capsheet | 15 |
| gm:t8 | 1 |
| gm:t1 | 1 |

| gate | season posts | every pool variant |
|---|---:|---:|
| tell: AI vocabulary | 0 | 0 |
| tell: stock phrase | 0 | 0 |
| tell: vague attribution | 0 | 0 |
| tell: aphoristic closer | 0 | 0 |
| tell: persona tic | 0 | 0 |
| tell: hedge | 0 | 0 |
| tell: negative parallelism | 0 | 0 |
| tell: football voice | 0 | 0 |
| tell: quietly | 0 | 0 |
| bug: unfilled {slot} | 0 | 0 |
| bug: undefined / NaN | 0 | 0 |
| bug: a/an before 8, 11, 18, A | 0 | 0 |
| bug: "1 points"-style plural | 0 | 0 |
| bug: club name without "the" mid-sentence | 0 | 0 |
| fog: raw rating in text | 0 | 0 |

## Most repeated sentences (names/numbers masked)

| n | sentence |
|---:|---|
| 5 | The Calgary Flames and the Philadelphia Flyers are working on a Joel Farabee deal, and I'm told they're near the finish. |
| 5 | The Detroit Red Wings and the New York Rangers are close on Braden Schneider. |
| 5 | Talks moved quickly, and I'd expect it done within days. |
| 5 | Season tally on reported talks: 2 hits, 0 misses. |
| 5 | That's 3 right and 0 wrong on trade calls this season. |
| 4 | The Calgary Flames want a prospect back, not just picks. |
| 4 | The Calgary Flames and the Philadelphia Flyers have finished it: Joel Farabee is moving. |
| 4 | The Winnipeg Jets are asking for a young player in any deal for the 27-year-old. |
| 4 | Matias Maccelli to the Buffalo Sabres is getting close. |
| 4 | The New York Islanders have been offered something they like. |
| 4 | Close: the San Jose Sharks and the Carolina Hurricanes, on Alex Nedeljkovic. |
| 4 | Don't be surprised by an announcement this week. |
| 4 | Hearing Ben Meyers is headed to the Colorado Avalanche. |
| 4 | The Seattle Kraken have the framework of a deal; what's left is paperwork. |
| 4 | A prospect would head to the Seattle Kraken in this one. |
| 4 | Meyers is 28, with two years left. |
| 4 | Where I stand this year on trade calls: 2-0. |
| 4 | Trade calls this season: 3 right, 0 wrong. |
| 4 | 3 of 4 on my trade calls so far this year. |
| 4 | The return would be built around a prospect. |

## Fifteen Wire posts and the facts behind them

- **day 1 · rumour · @tw:delorme**: The Calgary Flames and the Philadelphia Flyers are working on a Joel Farabee deal, and I'm told they're near the finish. Farabee has two years left at $5 million. The Calgary Flames want a prospect back, not just picks.
  - facts: talk=lt2025-1, shape=prospectFor, claim=close, seller=CGY, buyer=PHI, player=Joel Farabee, cap=5000000, years=2, insider=tw:delorme, opened=1, willClose=true
- **day 1 · capTrouble · @tw:capsheet**: No room in Vegas: the Vegas Golden Knights sit $62,000 under the cap. A buy means one of Nic Dowd ($3 million, this season left) and Carter Hart ($2 million, this season left) goes the other way.
  - facts: club=VGK, cap=104000000, used=103938330, room=61670, movable=Nic Dowd, Carter Hart
- **day 1 · shopping · @tw:kowalczyk**: Rental on the market: Ryan O'Reilly, $4.5 million, from the Nashville Predators. They want a first-round pick.
  - facts: club=NSH, player=Ryan O'Reilly, reason=expiring, ask=a first-round pick, cap=4500000, years=1, heat=0
- **day 2 · done · @tw:delorme**: The Calgary Flames and the Philadelphia Flyers have finished it: Joel Farabee is moving. Reported here yesterday.
  - facts: talk=lt2025-1, claim=close, outcome=closed, right=true, seller=CGY, buyer=PHI, player=Joel Farabee, reportedDay=1, record=1-0
- **day 4 · capTrouble · @tw:capsheet**: The Dallas Stars: $1 million in cap space. To add anything, they have to move money first. Contracts to watch: Sam Steel ($2.1 million, this season left) and Radek Faksa ($2 million, two years left).
  - facts: club=DAL, cap=104000000, used=102959500, room=1040500, movable=Sam Steel, Radek Faksa
- **day 5 · dead · @tw:delorme**: The Los Angeles Kings and the Winnipeg Jets have stopped talking about Dylan Samberg. The gap I reported two days ago never closed. Season tally on reported talks: 2 hits, 0 misses.
  - facts: talk=lt2025-3, claim=far, outcome=died, right=true, seller=WPG, buyer=LAK, player=Dylan Samberg, reportedDay=3, record=2-0
- **day 14 · shopping · @tw:delorme**: The Vegas Golden Knights are out of room. Brett Howden, $2.5 million with four years left, is available, and the price is a mid-round pick.
  - facts: club=VGK, player=Brett Howden, reason=capSqueeze, ask=a mid-round pick, cap=2500000, years=4, heat=0
- **day 23 · stall · @tw:delorme**: Anton Forsberg's deal ends in summer and the Los Angeles Kings have made no move to keep him.
  - facts: club=LAK, player=Anton Forsberg, reason=notWanted, cap=2250000, committedNext=76975000, age=34
- **day 24 · rumour · @tw:delorme**: The Montreal Canadiens and the Los Angeles Kings are close on Trevor Moore. Talks moved quickly, and I'd expect it done within days. The Los Angeles Kings are asking for a young player in any deal for the 31-year-old.
  - facts: talk=lt2025-13, shape=prospectFor, claim=close, seller=LAK, buyer=MTL, player=Trevor Moore, cap=4200000, years=2, insider=tw:delorme, opened=24, willClose=true
- **day 27 · done · @tw:delorme**: The Los Angeles Kings and the Montreal Canadiens have finished it: Trevor Moore is moving. Reported here three days ago. For the record: 4 right, 2 wrong on reported talks this season.
  - facts: talk=lt2025-13, claim=close, outcome=closed, right=true, seller=LAK, buyer=MTL, player=Trevor Moore, reportedDay=24, record=4-2
- **day 29 · stallDone · @tw:delorme**: Anton Forsberg isn't going to free agency. The Los Angeles Kings found the deal.
  - facts: player=Anton Forsberg, club=LAK, stalledDay=23
- **day 44 · chasing · @tw:kowalczyk**: The Detroit Red Wings have called on two forwards this week: Ethen Frank (WSH) and Blake Lizotte (PIT). The hole they're trying to fill is a top-six winger.
  - facts: caller=DET, group=F, calls=2, names=Ethen Frank/talk, Blake Lizotte/talk, need=a top-six winger
- **day 73 · dead · @tw:kowalczyk**: The Tampa Bay Lightning have moved on from Noah Cates. As reported three days ago, the price never came down. Keeping score, as always. This season: 6 called right, 1 missed.
  - facts: talk=lt2025-27, claim=far, outcome=died, right=true, seller=PHI, buyer=TBL, player=Noah Cates, reportedDay=70, record=6-1
- **day 108 · board · @tw:kowalczyk**: 42 days to the deadline. Where the market stands. / Buying: the Buffalo Sabres (in a spot by 27 points, $6 million in room), the Tampa Bay Lightning (in a spot by 18 points, $1.5 million in room), the Carolina Hurricanes (in a spot by 16 points, $8.5 million in room) and the Colorado Avalanche (in a spot by 14 points, $1.4 million in room). / Selling: the Vancouver Canucks (21 points out), the Chicago Blackhawks (20 points out), the New York Islanders (19 points out) and the New Jersey Devils (18 points out).
  - facts: daysOut=42, buyers=BUF:contend:+27 TBL:contend:+18 CAR:contend:+16 COL:contend:+14, sellers=VAN:rebuild:-21 CHI:rebuild:-20 NYI:rebuild:-19 NJD:rebuild:-18
- **day 148 · gmQuote · @gm:t1**: The list is short: a top-six winger. We have $2.4 million in cap space to get it done.
  - facts: rank=1, day=148, stance=buy, room=$2.4 million, gamesLeft=29, standing=20 points clear of the playoff line, need=a top-six winger, club=BUF

## Every Wire post

- day 1 @tw:kowalczyk: Rental on the market: Ryan O'Reilly, $4.5 million, from the Nashville Predators. They want a first-round pick.
- day 1 @tw:capsheet: No room in Vegas: the Vegas Golden Knights sit $62,000 under the cap. A buy means one of Nic Dowd ($3 million, this season left) and Carter Hart ($2 million, this season left) goes the other way.
- day 1 @tw:delorme: The Calgary Flames and the Philadelphia Flyers are working on a Joel Farabee deal, and I'm told they're near the finish. Farabee has two years left at $5 million. The Calgary Flames want a prospect back, not just picks.
- day 2 @tw:delorme: Bryan Rust is available. The Pittsburgh Penguins aren't contending, he's 34, and he has two years left at $5.1 million. They want a first-round pick.
- day 2 @tw:capsheet: $104.7 million committed against the ceiling: the Vegas Golden Knights are $713,000 over and have to shed salary. Likeliest to move: Nic Dowd ($3 million, this season left), Carter Hart ($2 million, this season left) and Victor Olofsson ($1.6 million, this season left).
- day 2 @tw:delorme: The Calgary Flames and the Philadelphia Flyers have finished it: Joel Farabee is moving. Reported here yesterday.
- day 3 @tw:delorme: The Toronto Maple Leafs are out of room. Matthew Knies, $7.8 million with five years left, is available, and the price is a first-round pick.
- day 3 @tw:capsheet: $778,000. That is all the Toronto Maple Leafs have under the ceiling, with $103.2 million on the books. Watch Teodors Blugers ($2.5 million, two years left).
- day 3 @tw:delorme: Talks between the Winnipeg Jets and the Los Angeles Kings on Dylan Samberg, but I wouldn't call them close. The two sides don't agree on the price. The Winnipeg Jets are asking for a young player in any deal for the 27-year-old.
- day 4 @tw:capsheet: The Dallas Stars: $1 million in cap space. To add anything, they have to move money first. Contracts to watch: Sam Steel ($2.1 million, this season left) and Radek Faksa ($2 million, two years left).
- day 4 @tw:kowalczyk: The Detroit Red Wings and the New York Rangers are close on Braden Schneider. Talks moved quickly, and I'd expect it done within days. Nate Danielson is the name going back to the New York Rangers if it happens.
- day 4 @tw:delorme: Matias Maccelli to the Buffalo Sabres is getting close. The New York Islanders have been offered something they like. Maccelli is in the last year of his deal, which is why the New York Islanders will listen.
- day 5 @tw:delorme: Parker Wotherspoon, 29, is a free agent in July, and the Vegas Golden Knights are taking calls. Their number: a second-round pick.
- day 5 @tw:capsheet: The Minnesota Wild are $0 under the cap with $104 million committed. The deals that would go to make room: Jonas Brodin ($6 million, two years left), Yakov Trenin ($3.5 million, two years left) and Nico Sturm ($2 million, this season left).
- day 5 @tw:delorme: The Los Angeles Kings and the Winnipeg Jets have stopped talking about Dylan Samberg. The gap I reported two days ago never closed. Season tally on reported talks: 2 hits, 0 misses.
- day 6 @tw:kowalczyk: Dylan Samberg's $5.8 million is the money the Montreal Canadiens would most like off the books. The ask is a second-round pick.
- day 6 @tw:capsheet: The Minnesota Wild must get $1.6 million under the cap. The contracts in play: Jonas Brodin ($6 million, two years left), Yakov Trenin ($3.5 million, two years left) and Nico Sturm ($2 million, this season left).
- day 6 @tw:kowalczyk: Close: the San Jose Sharks and the Carolina Hurricanes, on Alex Nedeljkovic. Don't be surprised by an announcement this week. The Carolina Hurricanes have been looking for help in goal. Nedeljkovic is 30 and carries $3 million.
- day 6 @tw:kowalczyk: As reported two days ago, Braden Schneider to the Detroit Red Wings is official.
- day 6 @tw:delorme: Confirmed: the New York Islanders have sent Matias Maccelli to the Buffalo Sabres. It came together the way it was reported two days ago. That's 3 right and 0 wrong on trade calls this season.
- day 7 @tw:kowalczyk: The Minnesota Wild need cap room, and Jonas Brodin at $6 million is the contract they're shopping. They want a second-round pick back.
- day 7 @tw:capsheet: Cap check on the Montreal Canadiens: $0 of space. If they buy, Alexandre Carrier ($3.8 million, this season left), Samuel Montembeault ($3.1 million, this season left) and Alexandre Texier ($2.5 million, two years left) are the contracts that leave first.
- day 7 @tw:kowalczyk: Hearing Ben Meyers is headed to the Colorado Avalanche. The Seattle Kraken have the framework of a deal; what's left is paperwork. A prospect would head to the Seattle Kraken in this one. Meyers is 28, with two years left.
- day 8 @tw:kowalczyk: To make room, the Montreal Canadiens are shopping Alex Newhook and his $2.9 million. They'd take a second-round pick.
- day 8 @tw:capsheet: No room in Washington: the Washington Capitals sit $68,000 under the cap. A buy means one of Vincent Desharnais ($4.2 million, four years left), Charlie Lindgren ($3 million, two years left) and Anthony Beauvillier ($2.8 million, this season left) goes the other way.
- day 8 @tw:kowalczyk: The Alex Nedeljkovic deal is in. The Carolina Hurricanes get their man, two days ago after the first word of it here. Where I stand this year on trade calls: 2-0.
- day 9 @tw:kowalczyk: The Washington Capitals are out of room. Alexei Protas, $3.4 million with three years left, is available, and the price is two firsts and a real prospect.
- day 10 @tw:kowalczyk: Martin Fehérváry's $6 million is the money the Washington Capitals would most like off the books. The ask is a second-round pick.
- day 10 @tw:capsheet: $1.4 million. That is all the Colorado Avalanche have under the ceiling, with $102.6 million on the books. Watch Nicolas Roy ($3 million, this season left).
- day 10 @tw:delorme: Devin Cooley has come up between the Calgary Flames and the Pittsburgh Penguins. I'm told this one may not get done. A goalie trade: The Pittsburgh Penguins want a different look in the crease for the stretch.
- day 10 @tw:kowalczyk: Done. Ben Meyers is going to the Colorado Avalanche. I had it as close three days ago. Trade calls this season: 3 right, 0 wrong.
- day 11 @tw:kowalczyk: The Carolina Hurricanes have more defencemen than lineup spots, and Joel Nyström is the one they'd move. The ask: a second-round pick.
- day 11 @tw:capsheet: The Dallas Stars are over the cap by $676,000. Something has to go: Sam Steel ($2.1 million, this season left) and Radek Faksa ($2 million, two years left).
- day 11 @tw:delorme: Devin Cooley to the Pittsburgh Penguins is done after all. When I reported it yesterday, I didn't think they'd get there. 3 of 4 on my trade calls so far this year.
- day 12 @tw:delorme: The Dallas Stars need cap room, and Thomas Harley at $10.6 million is the contract they're shopping. They want a first-round pick back.
- day 13 @tw:kowalczyk: To make room, the Minnesota Wild are shopping Bobby Brink and his $2.8 million. They'd take a second-round pick.
- day 13 @tw:delorme: The New Jersey Devils and the Buffalo Sabres are working on a Anthony Mantha deal, and I'm told they're near the finish. The return would be built around a prospect. Mantha, 32, carries $4.8 million with two years left.
- day 14 @tw:delorme: The Vegas Golden Knights are out of room. Brett Howden, $2.5 million with four years left, is available, and the price is a mid-round pick.
- day 15 @tw:delorme: Jack Roslovic's $4 million is the money the Minnesota Wild would most like off the books. The ask is a mid-round pick.
- day 15 @tw:kowalczyk: Timothy Liljegren to the St. Louis Blues is getting close. The Washington Capitals have been offered something they like. Liljegren has two years left at $3.3 million. The Washington Capitals want a prospect back, not just picks.
- day 16 @tw:delorme: The New Jersey Devils are shopping Anthony Mantha, 32, with two years left at $4.8 million. The ask: a second-round pick.
- day 16 @tw:delorme: I had Anthony Mantha to the Buffalo Sabres as close three days ago. It fell apart before the paperwork. My record on these this year: 3 of 5.
- day 16 @tw:kowalczyk: Timothy Liljegren plays for the St. Louis Blues now. That's the deal I had as close yesterday. Keeping score, as always. This season: 4 called right, 0 missed.
- day 17 @tw:kowalczyk: The Columbus Blue Jackets won't let Dmitri Voronkov walk in July for nothing. A 26-year-old winger at $4.2 million, available for a mid-round pick.
- day 18 @tw:delorme: Rental on the market: Rasmus Ristolainen, $5.1 million, from the Philadelphia Flyers. They want a mid-round pick.
- day 19 @tw:delorme: Adam Wilsby is in the last year of his deal and the Nashville Predators are shopping him. The ask is a mid-round pick.
- day 20 @tw:delorme: Kailer Yamamoto has been the odd man out in Utah. The Utah Mammoth would take a mid-round pick for him.
- day 21 @tw:delorme: Casey Mittelstadt, 28, is a free agent in July, and the Boston Bruins are taking calls. Their number: a mid-round pick. This one has gone past tire-kicking.
- day 22 @tw:delorme: No spot for Peyton Krebs in the BUF lineup, so the Buffalo Sabres are shopping him. Price: a mid-round pick.
- day 23 @tw:delorme: The Buffalo Sabres are carrying an extra winger, and it's Matias Maccelli. They'd move him for a mid-round pick.
- day 23 @tw:delorme: Anton Forsberg's deal ends in summer and the Los Angeles Kings have made no move to keep him.
- day 24 @tw:delorme: The Tampa Bay Lightning have more defencemen than lineup spots, and Max Crozier is the one they'd move. The ask: a mid-round pick.
- day 24 @tw:delorme: The Montreal Canadiens and the Los Angeles Kings are close on Trevor Moore. Talks moved quickly, and I'd expect it done within days. The Los Angeles Kings are asking for a young player in any deal for the 31-year-old.
- day 25 @tw:delorme: The Winnipeg Jets would move Dylan DeMelo and the two years left left on his deal for a mid-round pick.
- day 27 @tw:delorme: Kirby Dach has been the odd man out in Montreal. The Montreal Canadiens would take a mid-round pick for him.
- day 27 @tw:delorme: The Los Angeles Kings and the Montreal Canadiens have finished it: Trevor Moore is moving. Reported here three days ago. For the record: 4 right, 2 wrong on reported talks this season.
- day 28 @tw:kowalczyk: Close: the New Jersey Devils and the Buffalo Sabres, on Anthony Mantha. Don't be surprised by an announcement this week. A prospect would head to the New Jersey Devils in this one. Mantha is 32, with two years left.
- day 29 @tw:delorme: Anton Forsberg isn't going to free agency. The Los Angeles Kings found the deal.
- day 29 @tw:kowalczyk: Confirmed: the New Jersey Devils have sent Anthony Mantha to the Buffalo Sabres. It came together the way it was reported yesterday. Season tally on reported talks: 5 hits, 0 misses.
- day 30 @tw:delorme: No spot for Stephen Halliday in the OTT lineup, so the Ottawa Senators are shopping him. Price: a mid-round pick.
- day 33 @tw:delorme: The Montreal Canadiens need cap room, and Kaiden Guhle at $5.5 million is the contract they're shopping. They want a mid-round pick back.
- day 36 @tw:delorme: Frank Nazar wants a trade and the Chicago Blackhawks will make one, for two firsts and a real prospect. He carries $6.6 million with seven years left. More than one club has been in touch.
- day 43 @tw:capsheet: $104.3 million committed against the ceiling: the Colorado Avalanche are $287,000 over and have to shed salary. Likeliest to move: Nicolas Roy ($3 million, this season left).
- day 44 @tw:kowalczyk: The Detroit Red Wings have called on two forwards this week: Ethen Frank (WSH) and Blake Lizotte (PIT). The hole they're trying to fill is a top-six winger.
- day 45 @tw:kowalczyk: The Montreal Canadiens won't let Alexandre Carrier walk in July for nothing. A 30-year-old defenceman at $3.8 million, available for a mid-round pick. The interest is real: the calls about him have doubled in a week.
- day 46 @tw:kowalczyk: No extension talks between the Seattle Kraken and Vince Dunn. A 30-year-old defenceman at $7.3 million with one year left, and no offer from the club.
- day 48 @tw:delorme: The Vancouver Canucks know Tom Willander wants a new address. They'll grant it for a first-round pick and a real prospect. His name has been on a lot of phones lately.
- day 49 @tw:kowalczyk: The Seattle Kraken are taking calls on Berkly Catton, who wants out. The ask: a first-round pick. The calls on him have picked up this week.
- day 51 @tw:kowalczyk: Calum Ritchie has asked out of the New York Islanders, and they're listening. They want two firsts and a real prospect for the 21-year-old winger. Contenders have been asking about him by name.
- day 51 @tw:kowalczyk: There's a conversation between the Utah Mammoth and the Winnipeg Jets about Kailer Yamamoto. They're a long way apart. The return would be built around a prospect. Yamamoto, 28, carries $1.8 million with two years left.
- day 52 @tw:kowalczyk: Rental on the market: Lawson Crouse, $4.3 million, from the Utah Mammoth. They want a second-round pick. This one has gone past tire-kicking.
- day 52 @tw:kowalczyk: Got this one wrong. Kailer Yamamoto is going to the Winnipeg Jets; the gap I reported yesterday closed. That's 5 right and 1 wrong on trade calls this season.
- day 54 @tw:delorme: Hearing Connor Dewar is headed to the Carolina Hurricanes. The Pittsburgh Penguins have the framework of a deal; what's left is paperwork. Player for player. The Carolina Hurricanes would send Jaccob Slavin, a defenceman, back to the Pittsburgh Penguins.
- day 57 @tw:delorme: As reported three days ago, Connor Dewar to the Carolina Hurricanes is official. Where I stand this year on trade calls: 5-2.
- day 60 @tw:delorme: Mackie Samoskevich wants a trade and the Seattle Kraken will make one, for a first-round pick. He carries $3.9 million with three years left. More than one club has been in touch.
- day 60 @tw:delorme: The Vegas Golden Knights and the Toronto Maple Leafs have talked about Brett Howden. Nothing is imminent. Howden has four years left at $2.5 million. The Vegas Golden Knights want a prospect back, not just picks.
- day 61 @tw:delorme: Michael Amadio is in the last year of his deal and the Ottawa Senators are shopping him. The ask is a mid-round pick. The interest is real: the calls about him have doubled in a week.
- day 61 @tw:delorme: I had the Vegas Golden Knights and the Toronto Maple Leafs far apart on Brett Howden yesterday. They found a way. The deal is done. Trade calls this season: 5 right, 3 wrong.
- day 62 @tw:delorme: The Utah Mammoth and the Buffalo Sabres are working on a Lawson Crouse deal, and I'm told they're near the finish. He's a 29-year-old winger on an expiring deal at $4.3 million.
- day 63 @tw:kowalczyk: The Vancouver Canucks know Zeev Buium wants a new address. They'll grant it for two firsts and a real prospect. His name has been on a lot of phones lately.
- day 63 @tw:delorme: The Lawson Crouse deal is in. The Buffalo Sabres get their man, yesterday after the first word of it here. 6 of 9 on my trade calls so far this year.
- day 64 @tw:delorme: The Buffalo Sabres are carrying an extra winger, and it's Jack Quinn. They'd move him for a second-round pick.
- day 65 @tw:delorme: Ilya Solovyov, 26, is a free agent in July, and the Pittsburgh Penguins are taking calls. Their number: a mid-round pick.
- day 66 @tw:kowalczyk: The San Jose Sharks are taking calls on Igor Chernyshov, who wants out. The ask: a first-round pick. The calls on him have picked up this week.
- day 66 @tw:delorme: Kaiden Guhle to the Buffalo Sabres is getting close. The Montreal Canadiens have been offered something they like. It's a hockey trade: Konsta Helenius would go the other way.
- day 67 @tw:kowalczyk: Alexis Lafrenière has asked out of the New York Rangers, and they're listening. They want a first-round pick for the 25-year-old winger. Contenders have been asking about him by name.
- day 68 @tw:delorme: Done. Kaiden Guhle is going to the Buffalo Sabres. I had it as close two days ago. My record on these this year: 7 of 10.
- day 69 @tw:delorme: Easton Cowan wants a trade and the Toronto Maple Leafs will make one, for two firsts and a real prospect. He carries $900,000 with two years left. This one has gone past tire-kicking.
- day 70 @tw:kowalczyk: Early days on Noah Cates: the Philadelphia Flyers and the Tampa Bay Lightning have swapped numbers, and the numbers don't match. The Philadelphia Flyers are asking for a young player in any deal for the 27-year-old.
- day 72 @tw:delorme: The Buffalo Sabres have more defencemen than lineup spots, and Louis Crevier is the one they'd move. The ask: a second-round pick.
- day 73 @tw:kowalczyk: The Tampa Bay Lightning have moved on from Noah Cates. As reported three days ago, the price never came down. Keeping score, as always. This season: 6 called right, 1 missed.
- day 75 @tw:kowalczyk: To make room, the Detroit Red Wings are shopping Noah Cates and his $4 million. They'd take a mid-round pick.
- day 75 @tw:capsheet: The Detroit Red Wings: $0 in cap space. To add anything, they have to move money first. Contracts to watch: Braden Schneider ($5.5 million, this season left), David Perron ($4 million, this season left) and Ben Chiarot ($3.9 million, three years left).
- day 78 @tw:delorme: The New Jersey Devils know Arseni Gritsyuk wants a new address. They'll grant it for a first-round pick and a real prospect. More than one club has been in touch.
- day 90 @tw:delorme: The Anaheim search for a left-shot top-pair defenceman is on. The Anaheim Ducks have asked about Ty Emberson (EDM) and Rasmus Ristolainen (PHI) in the last seven days.
- day 90 @tw:kowalczyk: The Anaheim Ducks and the Philadelphia Flyers are close on Rasmus Ristolainen. Talks moved quickly, and I'd expect it done within days. Ristolainen's contract is up in July. The Anaheim Ducks would have him for the stretch at $5.1 million.
- day 93 @tw:kowalczyk: Rasmus Ristolainen plays for the Anaheim Ducks now. That's the deal I had as close three days ago. For the record: 7 right, 1 wrong on reported talks this season.
- day 99 @tw:kowalczyk: The Winnipeg Jets are taking calls on Elias Salomonsson, who wants out. The ask: a first-round pick and a real prospect. The interest is real: the calls about him have doubled in a week.
- day 100 @tw:kowalczyk: Close: the Anaheim Ducks and the Winnipeg Jets, on Pavel Mintyukov. Don't be surprised by an announcement this week. Gabriel Vilardi is the name going back to the Anaheim Ducks if it happens.
- day 102 @tw:kowalczyk: Hearing Alexandre Carrier is headed to the Tampa Bay Lightning. The Montreal Canadiens have the framework of a deal; what's left is paperwork. A rental: $3.8 million for the rest of this season, then he's a free agent.
- day 103 @tw:kowalczyk: The Anaheim Ducks and the Winnipeg Jets have finished it: Pavel Mintyukov is moving. Reported here three days ago. Season tally on reported talks: 8 hits, 1 misses.
- day 104 @tw:capsheet: The Anaheim Ducks are $1.2 million under the cap with $102.8 million committed. The deals that would go to make room: Rasmus Ristolainen ($5.1 million, this season left) and Ville Husso ($2.2 million, this season left).
- day 104 @tw:delorme: The Tampa Bay Lightning and the Boston Bruins are working on a Ryan McDonagh deal, and I'm told they're near the finish. Player for player. The Boston Bruins would send Casey Mittelstadt, a winger, back to the Tampa Bay Lightning.
- day 105 @tw:capsheet: Cap check on the Tampa Bay Lightning: $1.5 million of space. If they buy, Casey Mittelstadt ($5.8 million, this season left) and Pontus Holmberg ($1.6 million, this season left) are the contracts that leave first.
- day 105 @tw:kowalczyk: The Montreal Canadiens and the Tampa Bay Lightning couldn't finish the Alexandre Carrier deal. I said close three days ago; it wasn't. That's 8 right and 2 wrong on trade calls this season.
- day 105 @tw:delorme: Confirmed: the Tampa Bay Lightning have sent Ryan McDonagh to the Boston Bruins. It came together the way it was reported yesterday. Where I stand this year on trade calls: 8-3.
- day 106 @tw:delorme: Alexandre Carrier to the Detroit Red Wings is getting close. The Montreal Canadiens have been offered something they like. Carrier is in the last year of his deal, which is why the Montreal Canadiens will listen.
- day 107 @tw:delorme: As reported yesterday, Alexandre Carrier to the Detroit Red Wings is official. Trade calls this season: 9 right, 3 wrong.
- day 108 @tw:capsheet: The Toronto Maple Leafs must get $775,000 under the cap. The contracts in play: Teodors Blugers ($2.5 million, two years left).
- day 108 @tw:kowalczyk: 42 days to the deadline. Where the market stands. / Buying: the Buffalo Sabres (in a spot by 27 points, $6 million in room), the Tampa Bay Lightning (in a spot by 18 points, $1.5 million in room), the Carolina Hurricanes (in a spot by 16 points, $8.5 million in room) and the Colorado Avalanche (in a spot by 14 points, $1.4 million in room). / Selling: the Vancouver Canucks (21 points out), the Chicago Blackhawks (20 points out), the New York Islanders (19 points out) and the New Jersey Devils (18 points out).
- day 108 @tw:delorme: The Anaheim Ducks and the Utah Mammoth are close on Michael Carcone. Talks moved quickly, and I'd expect it done within days. A prospect would head to the Utah Mammoth in this one. Carcone is 30, with two years left.
- day 109 @tw:delorme: Gabriel Vilardi's $7.5 million is the money the Anaheim Ducks would most like off the books. The ask is a first-round pick.
- day 109 @tw:delorme: The Michael Carcone deal is in. The Anaheim Ducks get their man, yesterday after the first word of it here. 10 of 13 on my trade calls so far this year.
- day 111 @tw:kowalczyk: John Gibson and the Detroit Red Wings aren't close on an extension. His camp wants to see July 1.
- day 114 @tw:delorme: Nick Lardis has asked out of the Chicago Blackhawks, and they're listening. They want a first-round pick and a real prospect for the 21-year-old winger. His name has been on a lot of phones lately.
- day 116 @tw:delorme: Close: the Washington Capitals and the Buffalo Sabres, on Rasmus Sandin. Don't be surprised by an announcement this week. The return would be built around a prospect. Sandin, 26, carries $4.6 million with three years left.
- day 117 @tw:delorme: Talks between the St. Louis Blues and the Vegas Golden Knights on Jonatan Berggren, but I wouldn't call them close. The two sides don't agree on the price. He's a 26-year-old winger on an expiring deal at $2 million.
- day 118 @tw:kowalczyk: Roger McQueen has come up between the Anaheim Ducks and the New York Rangers. I'm told this one may not get done. It's a hockey trade: Matthew Robertson would go the other way.
- day 118 @tw:delorme: The Jonatan Berggren talks between the St. Louis Blues and the Vegas Golden Knights are over. They never got close. My record on these this year: 11 of 14.
- day 119 @tw:delorme: Done. Rasmus Sandin is going to the Buffalo Sabres. I had it as close three days ago. Keeping score, as always. This season: 12 called right, 3 missed.
- day 120 @tw:kowalczyk: Braeden Cootes wants a trade and the Vancouver Canucks will make one, for a second-round pick. He carries $974,000 with three years left.
- day 120 @tw:kowalczyk: Nothing between the Anaheim Ducks and the New York Rangers on Roger McQueen. That one is dead. For the record: 9 right, 2 wrong on reported talks this season.
- day 122 @tw:kowalczyk: Deadline board, 28 days out. / Buying: the Buffalo Sabres (in a spot by 20 points, $2.4 million in room), the Tampa Bay Lightning (in a spot by 17 points, $4 million in room), the Carolina Hurricanes (in a spot by 15 points, $9.4 million in room) and the Colorado Avalanche (in a spot by 16 points, $488,000 in room). / Selling: the New Jersey Devils (25 points out), the Chicago Blackhawks (25 points out), the New York Islanders (24 points out) and the Vancouver Canucks (24 points out).
- day 126 @tw:delorme: The Nashville Predators know Mavrik Bourque wants a new address. They'll grant it for a first-round pick. The calls on him have picked up this week.
- day 126 @tw:delorme: Hearing Dylan Samberg is headed to the Anaheim Ducks. The Montreal Canadiens have the framework of a deal; what's left is paperwork. Samberg has two years left at $5.8 million. The Montreal Canadiens want a prospect back, not just picks.
- day 128 @tw:delorme: There's a conversation between the Detroit Red Wings and the New Jersey Devils about Braden Schneider. They're a long way apart. Evan Rodrigues is the name going back to the Detroit Red Wings if it happens.
- day 128 @tw:delorme: Dylan Samberg plays for the Anaheim Ducks now. That's the deal I had as close two days ago. Season tally on reported talks: 13 hits, 3 misses.
- day 129 @tw:kowalczyk: The Washington Capitals and the Pittsburgh Penguins are working on a Dylan Strome deal, and I'm told they're near the finish. The Washington Capitals are asking for a young player in any deal for the 29-year-old.
- day 130 @tw:delorme: The Washington Capitals and the Edmonton Oilers have talked about Anthony Beauvillier. Nothing is imminent. Beauvillier's contract is up in July. The Edmonton Oilers would have him for the stretch at $2.8 million.
- day 130 @tw:kowalczyk: The Washington Capitals and the Pittsburgh Penguins have finished it: Dylan Strome is moving. Reported here yesterday. Where I stand this year on trade calls: 10-2.
- day 130 @tw:delorme: Braden Schneider to the New Jersey Devils is done after all. When I reported it two days ago, I didn't think they'd get there. That's 13 right and 4 wrong on trade calls this season.
- day 148 @tw:delorme: Nick Robertson has been the odd man out in Pittsburgh. The Pittsburgh Penguins would take a mid-round pick for him.
- day 148 @tw:delorme: Early days on Ryan O'Reilly: the Nashville Predators and the Carolina Hurricanes have swapped numbers, and the numbers don't match. O'Reilly is in the last year of his deal, which is why the Nashville Predators will listen.
- day 148 @tw:kowalczyk: Jonatan Berggren to the Edmonton Oilers is getting close. The St. Louis Blues have been offered something they like. A rental: $2 million for the rest of this season, then he's a free agent.
- day 148 @gm:t8: This group is 16 points clear of the playoff line, but it needs a third-line centre for April. We'll pay a fair price for one.
- day 148 @gm:t1: The list is short: a top-six winger. We have $2.4 million in cap space to get it done.
- day 149 @tw:delorme: Talks between the Calgary Flames and the Anaheim Ducks on Morgan Frost, but I wouldn't call them close. The two sides don't agree on the price. He's a 27-year-old centre on an expiring deal at $4.4 million.
- day 149 @tw:delorme: The Columbus Blue Jackets and the Chicago Blackhawks are close on Patrick Kane. Talks moved quickly, and I'd expect it done within days. A prospect would head to the Chicago Blackhawks in this one. Kane is 38, with two years left.
- day 149 @tw:delorme: Got this one wrong. Ryan O'Reilly is going to the Carolina Hurricanes; the gap I reported yesterday closed. Trade calls this season: 13 right, 5 wrong.
- day 150 @tw:kowalczyk: No spot for Ryan Poehling in the MTL lineup, so the Montreal Canadiens are shopping him. Price: a mid-round pick.
- day 150 @tw:delorme: There's a conversation between the Montreal Canadiens and the Colorado Avalanche about Trevor Moore. They're a long way apart. The return would be built around a prospect. Moore, 31, carries $4.2 million with two years left.
- day 150 @tw:delorme: Morgan Frost has come up between the Calgary Flames and the Ottawa Senators. I'm told this one may not get done. Frost's contract is up in July. The Ottawa Senators would have him for the stretch at $4.4 million.
- day 150 @tw:delorme: The Anaheim Ducks and the Calgary Flames have stopped talking about Morgan Frost. The gap I reported yesterday never closed. Keeping score, as always. This season: 14 called right, 6 missed.
- day 150 @tw:kowalczyk: Confirmed: the St. Louis Blues have sent Jonatan Berggren to the Edmonton Oilers. It came together the way it was reported two days ago. My record on these this year: 11 of 13.
- day 150 @tw:delorme: I had the Washington Capitals and the Edmonton Oilers far apart on Anthony Beauvillier 3 weeks ago. They found a way. The deal is done. 13 of 19 on my trade calls so far this year.
- day 151 @tw:delorme: Miss on my part: Patrick Kane isn't going to the Columbus Blue Jackets. The talks I reported two days ago are off. For the record: 14 right, 7 wrong on reported talks this season.
- day 151 @tw:delorme: Got this one wrong. Trevor Moore is going to the Colorado Avalanche; the gap I reported yesterday closed. That's 14 right and 9 wrong on trade calls this season.
- day 151 @tw:delorme: Morgan Frost to the Ottawa Senators is done after all. When I reported it yesterday, I didn't think they'd get there. Season tally on reported talks: 14 hits, 8 misses.
