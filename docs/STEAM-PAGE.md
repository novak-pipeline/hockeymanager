# Steam store page — Dynasty Hockey Manager

Draft for Max to paste into Steamworks (Store Page Admin). Claude drafts; Max owns the account and does every
step in Steamworks. Title decided 2026-12-19. Before submitting, check every feature line below is true in the
build that ships (game-writing rule: true to the sim).

## Name

**Dynasty Hockey Manager**

Never use "Franchise Hockey Manager" (OOTP's series) or "The Show" (Sony) in the title, the capsule art or the
tags. The plain words "franchise" and "hockey manager" are fine inside sentences.

## Short description (Steam limit 300 characters)

> Take over a hockey franchise and run it for as many seasons as you like. Draft teenagers, sign stars, survive
> the trade deadline and the dressing room, then watch your calls play out on the ice. Every season writes its
> own stories: rivalries, slumps, holdouts, legends and, if you get it right, a dynasty.

(About 290 characters. Recount after any edit.)

## About this game (long description)

Use Steam's headings and short paragraphs; most visitors only read the first screen.

> **You're the GM. The whole thing is yours.**
>
> Take over any club in a fictional pro league and build it your way. Tank for a top pick or push your chips in
> for one more run. Every trade, contract and lineup call is yours, and so is the fallout.
>
> **A front office that talks back**
>
> Your scouts file reports, your coach has a system and opinions about your roster, and your staff meet to brief
> you before the big decisions. Agents call during contract talks. Rival GMs phone with offers on deadline day,
> and the clock runs from 8 a.m. to the 3 p.m. buzzer.
>
> **Real NHL-style rules**
>
> A hard salary cap, restricted and unrestricted free agency, a two-round entry draft, waivers, no-trade clauses
> and a best-of-seven playoff format with sudden-death overtime. Players develop, peak, age and retire on their
> own timelines.
>
> **Stories you didn't write**
>
> A veteran's last chase for a ring. A rookie who won't stop scoring. A captain who wants out. The league keeps a
> history of every season, award and record, and your dynasty earns its place in it, or doesn't.
>
> **Watch it happen**
>
> Every game is simulated play by play. Watch your team in the match view, or sim ahead and read the recap.
> *(Add "in 2D or broadcast-style 3D" only if 3D ships at launch.)*
>
> **Built to mod**
>
> The league ships fictional and fully editable, so players can build their own rosters and leagues.

Do not mention the NHL, NHL teams or real players anywhere on the page (the NHL owns the names; "NHL-style
rules" describes the rules, not a licence: if Valve or Max is uneasy, use "pro hockey rules").

## Tags (pick in Steam's tag tool; first ones weigh most)

Sports, Hockey, Management, Simulation, Strategy, Singleplayer, Choices Matter, Realistic, Replay Value,
Moddable, Indie, Sandbox, Economy. Players who like Football Manager browse "Management" first, so keep it in the
top three. Add 3D only if 3D ships.

## Genre and settings

- Genre: Simulation, Sports, Strategy, Indie.
- Features: Single-player, Steam Achievements (only if they exist at launch), Steam Cloud (only if saves sync).
- Languages: English (interface, full text). No audio voice languages unless voice ships.
- Release date display: **"2027"** while the date can move (Max said quality comes before the date). Switch to a
  month only once it is fixed. A Coming Soon page must be public at least two weeks before release.
- Price: set later in Steamworks pricing (plan: $19.99, Valve's suggested regional prices).

## Content survey and AI disclosure (draft, check against the survey's current wording)

- Mature content: none beyond hockey fights and in-game swearing, if any ships. Answer the survey literally.
- Generative AI, pre-generated: "Some in-game text (news, reports and dialogue templates) was drafted with AI tools
  during development and edited by hand. Some animations were made from motion captured from video with an AI
  pose-estimation tool, then cleaned and edited by hand. Game code was written with help from AI coding tools."
  Keep only the lines that are true for the shipped build.
- Generative AI, live: none. The shipped game generates no AI content while you play.

## System requirements (measure before submitting; do not guess)

- OS: Windows 10/11, 64-bit. Mac and Linux not at launch.
- CPU, RAM, GPU, disk: fill from a test on a modest machine.

## Graphical assets (all required before review)

| Asset | Size | Notes |
|---|---|---|
| Header capsule | 920×430 | Title readable at small size; the most-seen image |
| Small capsule | 462×174 | Title must stay readable |
| Main capsule | 1232×706 | Front-page features |
| Vertical capsule | 748×896 | Seasonal sales |
| Page background | 1438×810 | Optional |
| Screenshots | 1920×1080, at least 5 | Lead with match action, then the best management screens |
| Trailer | MP4 H.264, up to 1080p | Required. Gameplay in the first 5 seconds |
| Library assets | 600×900 capsule, 3840×1240 hero, logo PNG | Due before release, not before Coming Soon |
| Icons | 256×256 shortcut, 184×184 app | |

Capsule art sells the click more than anything else on the page. Options: a paid artist, or Claude makes a draft
from in-game renders for Max to judge. Never use Fab assets or the owner's models in art the repo keeps.

## Max's steps in Steamworks

1. Create the app with the name above (the $100 fee gives one app credit).
2. Store Page Admin: paste the text, set tags, genre, languages, release-date display.
3. Upload the graphical assets and the trailer.
4. Fill the content survey, including the AI section.
5. Mark the page ready for review. Valve takes 3 to 5 business days; submit at least 7 business days before the
   page should go live. Then Max presses the button to publish it as Coming Soon.
