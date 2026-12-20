# Scene art prompts (backdrops)

Prompts for the full-screen scene backdrops, written 2026-12-13 for Max to generate by hand. Each image goes in
`assets/scenes/<file name>` (that folder is committed and the repo is public, so only images we have the right to publish). The game shows them
behind a dark UI: menus and text sit on the **left ~40%**, so that side must stay dark and calm.

## How to use

Paste the **style block** at the end of every scene prompt, and the **negative prompt** in the negative field (or append
"Avoid: …" if the tool has no negative field). Generate 16:9, 2560x1440 if possible (1920x1080 minimum). Keep one seed
family and the same style block so the set reads as one series.

**Style block**

> Cinematic photograph, shot on a full-frame camera with a 35mm lens, shallow depth of field, moody evening light, deep
> navy and steel-blue palette with warm amber practical lights and small touches of red, subtle film grain, realistic
> textures. Composition: subject centre-right, the left third of the frame dark, calm and low in detail with negative
> space. 16:9.

**Negative prompt**

> text, words, letters, numbers, signage, logos, watermarks, brand names, sponsor boards with writing, NHL logo, team
> crests, real jerseys, real people, celebrity likeness, close-up faces, distorted hands, extra fingers, cartoon,
> illustration, 3D render look, oversaturated, HDR halo, bright sky on the left side

**Check every result at 100%** for garbled pseudo-text and fake logos (boards, banners, jerseys, screens). Inpaint or
regenerate any that fail.

## Front end (before the career starts)

| File | Prompt |
|---|---|
| `title.png` | Exterior of a modern glass-walled hockey arena at night on game day, the façade glowing warm from inside, crowds of fans in winter jackets streaming toward the entrance, wet pavement with long reflections, city towers and light trails on the right, dark open plaza and night sky on the left. |
| `title-alt.png` | Inside an empty hockey arena seen from high in the rafters, the ice sheet lit and gleaming, the seating bowl dark, a single cone of light falling on centre ice, faint haze in the air, catwalk rails in the foreground out of focus. |
| `fe-ice.png` | Empty hockey rink at ice level just after a fresh flood, mirror-smooth ice, a lone black puck and a wooden stick lying near the blue line, low mist over the surface, arena lights warming up in the distance, dark stands. |
| `fe-gantry.png` | View from a press gantry high above a lit hockey rink before puck drop, stands half full and filling, warm bowl lighting, broadcast cameras and monitors softly out of focus in the foreground. |
| `fe-board.png` | Close-up of a general manager's desk at dusk: a contract on the desk with a heavy fountain pen, a hockey puck used as a paperweight, a glass of water, warm desk lamp; behind, a large window with the glowing arena blurred in the distance. |

## In the career

| File | Prompt |
|---|---|
| `boardroom.png` | Corporate boardroom of a professional hockey club at night, long dark wooden table, leather chairs, a single pendant light, floor-to-ceiling windows onto a city skyline, an empty chair at the head of the table. |
| `boardroom-day.png` | The same club boardroom in soft daylight, long wooden table, leather chairs, floor-to-ceiling windows with a pale winter sky and city below, papers and a jug of water on the table. |
| `war-room.png` | Hockey operations war room on trade deadline day, several phones and laptops on a cluttered table, a magnetic depth-chart whiteboard with blank name tags, coffee cups, jackets over chairs, blinds half closed, tense late-afternoon light. |
| `draft-war-room.png` | Scouting staff's pre-draft room late at night, a wall covered in blank prospect cards in tiers, a projector beam through dust, stacks of scouting binders, empty chairs pushed back from a table. |
| `negotiation-room.png` | Small meeting room for a contract negotiation, two chairs facing each other across a narrow table, a closed leather folder, two glasses of water, window blinds throwing striped evening light across the table. |
| `staff-meeting.png` | Hockey coaches' office, a large video screen glowing with a paused game frame, a tactics board covered in hand-drawn Xs, Os and arrows, team track jackets on the backs of chairs, desk lamp, late evening. |
| `camp-rink.png` | Training camp on a practice rink in daylight, players in plain unmarked practice jerseys skating a drill, orange cones and loose pucks on the ice, coaches with whistles by the boards, bright clean light. |
| `dev-camp-rink.png` | Summer development camp for young prospects at a small community rink, morning light through high windows, teenage skaters in plain unmarked jerseys, cones and pucks, a few parents in the bleachers. |
| `locker-room.png` | Home team locker room, wooden stalls with plain hanging jerseys, helmets and gloves, sticks in a rack, warm downlights, an abstract circular emblem shape on the floor (no logo), empty and quiet before a game. |
| `press-room.png` | Post-game press conference room, a podium with a cluster of microphones, a plain dark backdrop wall, rows of empty chairs, TV camera tripods and soft key lights. |
| `owner-suite.png` | Owner's private suite high above the ice, plush leather seats, a bar with soft amber lighting, a glass wall looking down onto a lit arena bowl during a game, out-of-focus crowd. |
| `draft-floor.png` | Draft night on the floor of a large arena, rows of team tables with laptops and phones, a lit stage with spotlights, the crowd in the stands in shadow, haze in the light beams. |
| `lottery.png` | Television studio set for a draft lottery, dark glossy floor, dramatic spotlights, a clear lottery machine full of plain coloured balls in the centre-right, empty presenter desk. |
| `combine.png` | Scouting combine testing facility, a stationary bike test station, measuring equipment and a wall-mounted height scale, scouts with clipboards in soft focus, bright clinical light, concrete and rubber flooring. |
| `awards-night.png` | End-of-season awards gala in a theatre, a stage with glinting silver trophies on a draped table, warm spotlights, audience in formal wear seen as silhouettes from behind. |
| `gm-office.png` | A hockey general manager's office in daytime, a desk with a monitor glow and paperwork, framed photographs on the wall (blurred, no faces readable), a large window looking down onto an empty rink. |

## Images that need real text (Nano Banana 3)

Seedream-style models garble text, so any image that should show words goes through Nano Banana 3 with the exact text
in quotes. Either generate the scene there with the text, or take the finished Seedream image and ask Nano Banana to add
only the text, keeping everything else. Use only our own fictional names: the game's wordmark **THE SHOW** and the
sponsors already on the 3D boards (**GLACIER AIR, HALCYON MOBILE, KESTREL, MAPLEFIELD, NORTHPEAK, SUMMIT & CO**). Never a
real league, team or brand.

Prompt shape: *"Keep the image exactly as it is. Add the text "THE SHOW" in large white illuminated letters on the arena
façade above the main entrance, clean modern sans-serif, correctly spelled, nothing else changed."*

| File | Text to add | Where |
|---|---|---|
| `title.png` | "THE SHOW" | illuminated letters on the arena façade above the entrance |
| `fe-gantry.png`, `owner-suite.png` | "GLACIER AIR", "HALCYON MOBILE", "NORTHPEAK", "SUMMIT & CO" | dasher-board ads, one name per board, repeated |
| `draft-floor.png`, `lottery.png` | "DRAFT" (stage) / "DRAFT LOTTERY" (studio wall) | backdrop above the stage or desk |
| `press-room.png` | "THE SHOW" repeated small | step-and-repeat on the backdrop wall |
| `awards-night.png` | "SEASON AWARDS" | screen above the stage |

Everything else stays text-free: the screens add their own text on top, and text baked into a backdrop can't follow
the player's club or a mod.
