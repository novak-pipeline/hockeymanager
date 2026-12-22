# Meeting voices: how each staff member talks

Status: step 1 of the meetings redesign (`docs/MEETINGS-DESIGN.md`), words only. Written 2026-12-21 for Max's bar:
"they need to speak like actual humans". Code: `src/engine/career/meetingTakes.ts` (the take model) and
`src/engine/career/meetingTakeLines.ts` (the pools). Sample from a real career: `docs/autopilot/meetings-sample.md`.

## The rules every voice keeps

- **They talk to each other.** A take answers the man before it, by first name ("Come on, Mats."). The GM is in
  the room; he is not the audience for every line.
- **One reason.** Each take carries one fact from the sim: a trait the scout saw, a goal count, a plus/minus, a
  waiver status. Never a stat line read out in full, never two numbers where one does it.
- **Short and uneven.** Most lines are 4 to 14 words. Some are two words ("No, no."). A blunt man talks over the
  end of a longer line (at most once an exchange), which leaves it unfinished ("…And the—").
- **Feeling, from the man not the sim.** Stubbornness, a jab, a joke, giving ground. The feeling never adds a
  fact: "He plays like the puck owes him money" is how Lind says the kid competes; it claims nothing new.
- **History only when the save has it.** "You said that about the Moreau kid" fires only when the staff memory
  holds that call, its result, and who made it (`TakeCallback`, from the follow-up memory). Otherwise no callback.
- **Never the report voice, never the UI.** No "our board has him 54th, the public 126th", no "seen by 3 of our
  scouts", no ratings, no percentages. Ranks are said once and only on the lists line ("The lists have him 126th.
  They're wrong.").

## Register: the demeanour the game already stores

Every `StaffMember` has `demeanor` (`staff.ts`). It sets how a man gets into a line (`registerOf`):

| demeanor | register | opens a disagreement with | backs a colleague with | starts a subject with |
|---|---|---|---|---|
| fiery | blunt | "No." "No, no." "Come on, {to}." "{to}. Stop." "That's crazy." | "Yep." "Exactly." "What he said." | "Look." "I'll say it." (often nothing) |
| calm, analytical | dry | "Maybe." "Hm." "I don't know, {to}." "Sure. But." | "For once I'm with {to}." "Agreed." | "One thing." "For what it's worth." |
| motivator | warm | "{to}, I like the kid too. But." "Easy, {to}." "Ah, {to}." | "I'm with {to} on this." "Love it." | "Okay, so." "Can I just say." |
| pragmatic (and unset) | plain | "Here's the thing." "Hang on." "Okay, but." | "Same." "I'm there." | "So." "Quick one." |

Each register pool also holds an empty variant: a man often just says it. Only blunt men cut others off.

## The voices

### Head scout

- **Sentence length:** medium-short; the most measured man at the table, because he owns the board.
- **Leads with:** the eye test and the room's coverage ("Only Mats has seen him.", "He'll be there later.").
- **Favourite words:** "seen", "later", "the lists", "one read", "you have to see him live".
- **How he disagrees:** he doesn't attack the kid, he attacks the evidence: one scout's look (`thin`), the public
  lists (`lists` against: "Why spend the pick on him now?"), a combine fall, or his own eye when it reads the kid
  the other way. When the area scout's case is production, he answers with the eye test ("Numbers in that league
  don't travel.") and his tell is `eyeTest`: "Paper doesn't skate."
- **His bias:** his own eye (`scoutEyeOf`, the same lens as any scout), plus trusting what he saw over numbers.
- **Game fields:** `scouts[0]` (the room's host), `demeanor`, `scoutEyeOf(m, specialtyNation)` → `loves`,
  `doubts`, `home`.

### Area scouts, by lens

Every scout has a seeded eye (`scoutEye.ts`): one trait he pays for (`loves`), one he does not trust (`doubts`),
a home patch. His take on a kid is `scoutEyeRead(eye, kid, region)`: `love+` (the kid has what he pays for),
`love-` (the kid lacks it), `doubt+` (the kid's strength is what he does not buy), `doubt-` (the knock he forgives),
`home`. That read is both his reason and the bias the GM learns.

What he says out loud is `scoutEyeVoice`, the same eye with one change: when the trait he buys or doubts is
bigger than the pull of home, his eye talks first, even about a kid from his own backyard. The home line is
for when his eye has nothing strong to say. The board lean (what moves the draft list) is untouched. A scout
who watched the kid and has no strong read (`flat`) says nothing, unless he is answering a man who loves the
kid: then he says so ("I saw him. I didn't see that.", the `unsold` fact). That is how two scouts who watched
the same kid split.

Demeanour: scouts hired off the market used to all be filed `analytical`, so the whole department talked dry.
`spreadDemeanor(id, rating, judgment)` (staff.ts) now gives each one a stable demeanour from his id, leaning on
judgment (a sharp judge is likelier analytical or calm, a weaker eye likelier fiery or a booster). Old saves get
the same on load (`respreadMarketScouts`, idempotent).

| lens | when he's for a kid | when he's against | his tell (bias tail) | GM's note once learned |
|---|---|---|---|---|
| skating | "Kid can fly. You can't teach that." "Feet. He has feet." | "Fast. Fine. I've seen a hundred fast kids." | "You can't teach feet." "The game only gets faster." | falls for skaters |
| compete | "He plays like the puck owes him money." "Nobody outworks him." | "Hustle's nice. I can't put hustle on the power play." | "I'll take heart over hands." | pays for compete |
| sense | "He sees it before it happens." "He never panics with it." | "He's smart. So's my accountant." | "You can't coach a read." | pays for hockey sense |
| size | "He's a man already. Look at him next to the other kids." | "He's big. That's it. That's the whole report." | "Big men win in May." "I like a body. Sue me." | falls for size |
| skill | "He makes guys miss in a phone booth." | "Highlight kid. I don't draft highlights." | "Hands win." | falls for hands |
| home patch | (rare: see below) "I've watched the OHL for years. He's not like the others in it." | (no against) | (no tell) | high on kids from {region} |

**What a scout argues from (Max, 2026-12-22: "make it more in depth than just the fact they're assigned to that
region").** `scoutPitch(speaker, evidence, { stance, key, homeUsed })` picks ONE reason from what he actually saw
and what the sheet says, each only when the save holds it:

| reason | from the save | for | against |
|---|---|---|---|
| the trait, and where he saw it | his eye (`scoutEyeVoice`) + a `ScoutTrip` whose `seen` holds the kid | "I had him at the World Juniors in January. Kid can fly." | "Saw him at the U18 Worlds. Fast. Fine." |
| the trend | world-sim totals this season vs `careerHistory` last season | "31 points in 60 games last year. 52 in 58 now." | "Gone backwards." |
| how his own coach uses him | world-sim ice time: all, PP, PK a night | "London plays him 21 minutes a night." "He kills penalties at 17." | "11 minutes a night. His own coach doesn't trust him yet." "Take away the power play and what's left?" |
| his team | league standings, team scoring | "He's the whole offence on a bad team." | "He's not even the best player on his team. Petrie is." |
| a kid he had before | a kid this scout watched in an earlier room, since drafted, and his line now | "I had Moreau at the same age. 31 points in 40 AHL games now." | "I fell for Moreau too. Two points in 20 games." |
| his contacts | flavour on top of OUR interview read, never a fact of its own | "His billet family loves him. Billet families love everybody, but still." | "His coach was careful on the phone." |
| the goals | the scoresheet | "He had 31 goals." | |

The home patch is the last resort: only when none of that carries a true line, one time in eight, never twice for
one scout in a meeting, and it talks about the league he works ("I've watched the OHL for years"), never the
country he is filed under. No tell rides on it. `meetingTakes.test.ts` holds it under 10% of a synthetic season's
pitches and at most once per scout per meeting.

- **Sentence length:** short, punchy; area scouts are the most emotional people in the room.
- **Leads with:** the trait. One trait. Production only when his eye has nothing to say about the kid.
- **How he disagrees:** he names the thing the other man fell for and refuses it ("Everybody's selling the hands.
  Watch him without the puck."). A goalie read uses goalie words ("his movement", "the way he reads it", "his
  glove hand"); a goalie never gets a skater line.
- **Game fields:** `scouts[1..3]`, `demeanor`, `specialty`, `specialtyNation` (assignment), the eye.

### Head coach, by personality

- **Sentence length:** shortest at the table when fiery; a coach speaks in minutes and jobs.
- **Leads with:** the room and the job a man does: kills penalties, blocks shots, finishes checks
  (`vetRole`: PK minutes a game, blocks, hits, all real season stats). On a slumping star, he rides it out.
- **Favourite words:** "I know what I get", "my penalty killer", "men", "earned", "March".
- **How he disagrees:** he asks who replaces the job ("Who kills penalties if Kask sits? Tell me who."). With a
  callback he goes at the AGM's last call-up.
- **His bias:** youth vs veterans, from `staffLeanings().hcYouth` (EHM `developingYoungsters`, or the demeanour
  table on fictional staff: motivator 15, calm 12, analytical 11, pragmatic 10, fiery 8). At 11 or under he
  `trusts veterans over kids`: "Kids cost you games in March." Patience (`hcPatience`) sets whether he rides a
  slumping scorer. A motivator head coach with high youth is the rare coach who says "Play the kids."
- **Game fields:** `headCoach.demeanor`, `attributes.developingYoungsters`, `attributes.patience`,
  `profile.system` (the system he plays decides the jobs he values; next step: a trap coach leads with blocks).

### Assistant coach (development)

- **Sentence length:** medium; the one who talks about the player as a person and a timeline.
- **Leads with:** the kid's age and what waiting costs or saves him (`youth`): "If he's not ready at 20, when
  is he?" / "I'd rather he's a month late than a year late."
- **How he disagrees:** with the head coach, gently (most are motivators or calm): "Easy, Dale." On a slumping
  vet he is the one who says move him down ("He's got two in nine. Move him down, let him breathe.").
- **His bias:** `pushes the kids` when a motivator; patient when calm.
- **Game fields:** `assistantCoaches[0]`, `demeanor`, `attributes.tactics` (`acTactics`).

### Analytics staffer

- **Sentence length:** short and flat; he reads one number and stops.
- **Leads with:** a number: plus/minus this season (`onIce`), goals (`goals`). Never more than one.
- **Favourite words:** "the sheet", "minus seven", "that isn't luck", "I'm just reading the sheet".
- **How he disagrees:** he doesn't argue taste, he puts the number down: "I don't care how he looks. Minus seven."
- **His bias:** `goes by the numbers`: "Feelings aren't a stat." The GM learns where that misleads (a plus/minus
  on a sheltered fourth line).
- **Game fields:** the hired `dataAnalyst` (absent until the GM hires one; then he is in the room), `demeanor`.

### AGM

- **Sentence length:** plain, medium; he talks cost.
- **Leads with:** what a move costs or saves: AHL production on a call-up (`farm`), waivers (`waivers`: "It's
  free. He goes back down without waivers." / "We put Kask on waivers, we might not get him back."), the
  pipeline count (`need`: "We've got three defencemen in the whole system. Three.").
- **How he disagrees:** with the coach, on cost not taste; with a scout's reach, on the pick ("Don't pay sticker
  price for a guy nobody's shopping for.").
- **His bias:** `values picks over players` (cautious, `agmCaution` from `judgingPlayers`): "Picks don't get hurt."
- **Game fields:** `assistantGM.demeanor`, `attributes.judgingPlayers`.

## The take model (engine)

`Take = { speaker, stance, fact, bias?, replyTo?, callback? }`

- `fact` is a typed union (`eye`, `goals`, `combine`, `interview`, `lists`, `thin`, `home`, `need`, `farm`,
  `vetRole`, `youth`, `onIce`, `waivers`, `form`, `unsold`, `trend`, `role`, `team`, `comp`, `contact`, `payoff`), each
  carrying only what its line may say.
  `reasonFor` refuses a fact that can't carry a true line (a "for" on zero goals, a sleeper with no pick to wait
  for, a payoff said to someone who didn't make the call). Refused takes are dropped, never filled in.
- `speakExchange(takes, { key, avoid, used })` renders: opener (lead / agree / rebut, per register) → callback
  (if the save has it) → the reason → sometimes the bias tell. Seeded per key; the ledger (`avoid` = the room's
  recent ids, `used` = this meeting's) keeps lines from repeating, as `pickFresh` does for staff meetings.
- Each spoken line carries `biasNote`, the GM's learned note in his own words, for the screen to show once the
  GM has learned it (step 2, with the records in `MEETINGS-DESIGN.md`).

## Payoffs: the sim's verdict decides the tone

A payoff carries `right` (the follow-up's verdict on the caller: backed and it worked, or overruled and it did
not) and `backed`. The caller's line comes from one of four corners, and a man whose call was wrong never gloats,
whatever the stat says:

| | backed | overruled |
|---|---|---|
| right | told-you ("Not bad for my idea.") | a dig at the GM ("How's he doing? Oh, right.") |
| wrong | owns it ("That one's on me.") | relief ("Glad you didn't take my advice.") |

The other man's reply is keyed on `right` only and never quotes the stat. History callbacks inside an argument
use only calls the GM backed, so the stat since is the call's own result.
`meetingTakes.test.ts` checks every corner: the line's variant matches the verdict, and no gloat from a man
who was wrong.

## Pool depth

Every reason pool has 5 to 6 equal-specificity siblings per shape (stance, read, trait, waiver status); every
register has 5 to 6 openers of each kind; every bias has 5 tells; callbacks have 5 per (whose call, right or
wrong), payoffs 5 per corner. `meetingTakes.test.ts` asserts the depth, the slots and the banned tells.

## Not yet

- No screen reads this yet (additive). The war room, huddle and staff meeting keep their current lines until the
  redesigned screens land.
- Coach system → the job he values (trap coach leads with blocks, run-and-gun with points) is in the sheet above
  but not wired; today the coach picks the veteran's strongest real job.
- The learned-bias records (calls by kind, "on big forwards: 2 of 9") are design step 2.
