"""Round three of the store cover, whole lit scenes from written words only: python scripts/release/store/cover-prompts.py <out.json> [takes]
Every person is an invented adult; no real club, league, trophy or brand, and no input picture. The name goes in afterwards (scene.py), so one side stays dark and calm."""
import json
import sys

KIT = ("a midnight navy blue ice hockey sweater with one broad ice white band edged in steel grey around each sleeve and around the waist, the chest completely blank")
HELMET = "a plain matte navy ice hockey helmet without any markings and a clear half visor"
CUP = ("an invented silver trophy: one tall, slender open bowl shaped like a tulip, two long thin curved handles like wings, on a short six-sided block of dark stone; no stacked rings, no barrel body, no engraving")
LOOK = (" Painted cinematic key art for a big-budget ice hockey video game, realistic and richly detailed, painterly finish on real textures: skin, wet cloth, scratched ice, frost. One light for the whole scene: "
        "cold ice-white arena lamps from behind through drifting haze, one warm amber gold lamp from the side, bright rim light on every figure, deep near-black night blue shadows. Low, wide film camera, strong depth, "
        "sharp main subject, background softly out of focus. Colours: near-black navy, steel, ice white, small touches of amber gold. No writing anywhere.")
NEG = ("text, letters, words, numbers, logo, crest, badge, emblem, watermark, signature, brand, jersey number, name bar, sponsor, advertising board with writing, flat background, studio backdrop, white background, sunburst, halftone, "
       "torn paper, collage, cut-out, sticker outline, pink, magenta, green, energy drink advert, gym poster, cartoon, anime, plastic skin, airbrushed, fashion model, celebrity, old man, business suit, child, teenager, "
       "banded cylinder trophy, football, field hockey, two pucks, bent stick, broken stick, extra stick, deformed hands, extra fingers, fused fingers, extra limbs, crossed eyes, bad teeth, blurry subject, lowres")
W, H = 1664, 928
P = {
    "A_cup": f"The captain of the winning hockey club, a bearded man of about thirty, hair soaked with sweat, no helmet, wears {KIT}, and lifts {CUP} high over his head with both bare hands, shouting with joy. Seen from low on the ice, "
             "he stands right of the middle; the trophy blazes with light in front of the arena lamps. Silver and amber confetti falls through the haze, a full dark building behind him, his reflection in the wet ice. The left half is dark haze and distant crowd.",
    "B_tunnel": f"Seen from behind, a lone hockey player in full gear walks out of a dark concrete arena tunnel toward the bright rink. He wears {KIT}, his back blank, {HELMET}, and carries his stick low in one hand. He is a strong dark silhouette with a bright rim of light, "
                "right of the middle. Beyond the open gate: blazing white ice, haze, beams of light and thousands of people in steep stands. Rubber floor with snow from skate blades, wet walls that catch amber light. The left side is the dark tunnel wall.",
    "D_eras": f"Three captains of the same invented club from three different eras stand shoulder to shoulder on dark ice, facing the camera, seen from the waist up from slightly below. On the left a man of about thirty from the nineteen seventies, long hair, thick moustache, no helmet, a woollen lace-up sweater; "
              f"in the middle a modern Black captain of about twenty-eight with a short beard and {HELMET}; on the right a man of about thirty-five from the nineteen nineties with a blond mullet and a round old helmet without a visor. All three wear {KIT}. Hard, proud faces, one light from behind, breath in the cold air, blank dark banners hanging in the haze high above.",
    "E_faceoff": f"A tight faceoff seen from ice level: two hockey players bend low, nose to nose, their eyes locked, helmets almost touching. The one on the left, about twenty-five, wears {KIT} and {HELMET}; the one on the right, about thirty-five and bearded, wears a plain white sweater with one steel grey band and a plain white helmet with a clear half visor. "
                 "Their two stick blades rest on the ice, one black puck between them, large in front, frost and scratches in the ice, both faces lit by the ice. Dark haze and far lamps above them.",
    "F_burst": f"A hockey player of about twenty-six skates at full speed straight at the camera and bursts through a wall of flying ice spray, body leaning forward, mouth set, eyes fixed on us, both gloves on one stick held low with the puck on the blade. He wears {KIT} and {HELMET}. He is right of the middle and nearly fills the height, "
               "the ice crystals glitter amber on one side and white on the other. Seen from just above the ice. High above in the dark hang long blank banners in the haze. The left side is dark with drifting ice dust.",
    "C_roar": f"The captain, a man of about twenty-eight with a short dark beard, roars with joy straight at the camera a second after the winning goal, gloves clenched, sweat flying. He wears {KIT} and {HELMET}. Two teammates in the same sweater rush in behind him, out of focus. He is right of the middle, chest up, in front of the haze, the lamps and the full stands; the left side is the dark, blurred crowd.",
}
takes = int(sys.argv[2]) if len(sys.argv) > 2 else 3
jobs = [{"name": f"{n}_{s}", "kind": "t2i", "w": W, "h": H, "seed": s, "steps": 40, "cfg": 4.0, "neg": NEG, "prompt": t + LOOK} for s in range(41, 41 + takes) for n, t in P.items()]
json.dump(jobs, open(sys.argv[1], "w"), indent=1)
print(len(jobs), "pictures")
