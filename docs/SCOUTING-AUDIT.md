# Scouting audit (2026-12-20) — detective scouting

Owner item: "Detective-style scouting (tournaments, conflicting reports, board from scouts' views)."
Feature freeze rules apply (docs/EXCELLENCE.md): deepen what exists.

## How it works today, from the GM's chair

**What he decides.** Where each scout looks (Recruitment → Scouts & Coverage): a scope (nation, league,
draft class, next opponent, free agents, own prospects, one player), an age focus, a position brief and a
minimum-potential bar. He pins players on a watch list (they jump every scout's queue), triages the
Scouting Centre (track / pass / send back for a second look), runs the monthly scout meeting and the
pre-draft war room (lock the top, boost a scout's man, take a name off, BPA or need), books five combine
interviews, and picks on draft day with advisor cards.

**What is hidden and how it is revealed.** Every rating is fogged by `knowledge` (0–100 per player, team-wide)
and `judgment` (best scout judgment that watched him). Knowledge grows from scout days (`tickScouting`:
rating-driven gain, diluted by brief size, divide-the-work stride, second opinions up to three scouts), from
games played (passive, capped at 79 for league players), from the combine (a flat boost to every tested kid)
and decays slowly when nobody watches. Potential is read through `scoutedCeiling` (biased and wide when
unscouted, exact when known). Production is not fog: the scoresheet is public.

**Can two scouts disagree?** Yes, but for the wrong reason. Each scout's own board and his panel chip lean by
`scoutDraftBias` = a crude specialty tilt from a free-text label, a demeanour constant, and **hash noise up to
±12 value points** that swamps the rest. The panel tier was the same: a hash roll per scout and player.
So disagreement was dice, the reasons were generic ("X is higher on him than the room"), and nothing about the
player or the man explained it.

**Do tournaments matter for what scouts see?** For the public board, yes: the World Juniors and the U18 events
move a kid's stock (`wjcStockBonus`, `showcase.ts`, capped a few spots). For **your** scouts, no: nobody is
sent anywhere. The combine hands every club the same knowledge boost whether or not a scout went. Junior
league playoffs resolve one league a day through the NHL playoffs (`resolveWorldCompetition`) and the
per-player playoff lines are thrown away; they move nobody's stock and nobody watches them.

**How the draft board is built.** The analyst board (`analystRank`) ranks perceived ceiling + production +
tournament stock. "Your Scouts' Board" re-ranks the same pool on a grounded value (our fog-aware ceiling,
blended toward consensus by knowledge, plus production), with the department's intangible signal only as a
tie-break. Per-scout boards exist (only kids he watched, value + his bias). The staff board ignores the
scouts' individual views entirely; the war room's area-scout pitches read the same hash-noise tilt. The GM
cannot lean on a scout. The scout track record exists (top-20 calls that became regulars, vs the public top 20,
judged two seasons on) but says nothing about who was right on **our** picks, and nobody's trust changes
anything.

## Gaps, ranked by what the player feels

1. **Disagreement is noise.** Two scouts split on a kid and there is no reason a hockey fan would accept.
   The "detective" fantasy needs a man with a known eye whose miss you can predict.
2. **Tournaments are not scouting stops.** No decision about where to send scouts in December, April or May;
   the combine is free; junior playoffs are invisible. The calendar's big weeks carry no scouting choice and
   no cost.
3. **The board is not built from the scouts.** The staff board does not move when the scouts disagree, it
   does not show where they split, and the GM cannot back one man over the room. The war room argues with
   dice.
4. **No reveal on our own picks.** The track record counts regulars in a top 20; it never says "Ollie called
   him a top-six forward, Bergstrom a depth piece, and Bergstrom was right", and trust never feeds back into
   how much the board listens to each man.
5. (Lower) The panel's "recent viewing" line is invented from a hash, not a game he attended.

## What this pass builds

1. **The scout's eye** (`scoutEye.ts`): a seeded love, doubt and home patch per scout; the lean is the kid's
   true tools through that eye; one-line reasons true by construction. Drives his board, his panel chip,
   war-room tilts and draft-day advice.
2. **Scouting trips**: send a scout to the World Juniors, U18 Worlds, Summer U18 Cup, the combine or a junior
   league's playoffs; he leaves his brief for the event, sees the whole field at once, files a trip report;
   each trip costs from a season travel budget. Junior playoff lines now move the public board a little.
3. **The board from the scouts**: the staff board adds the seen scouts' leans (weighted by trust), shows the
   split ("Ollie has him 9th, Bergstrom 31st") with each man's reason, and the GM can lean on one scout; the
   war room argues the biggest split at the top of the board.
4. **The reveal**: our picks' scout reads are filed on draft day and judged two seasons on against what the
   kid became; each scout's record turns into a plain trust verdict that also weights his voice on the board.
