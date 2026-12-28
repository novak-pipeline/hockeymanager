"""Round three of the store cover, whole lit scenes from written words only: python scripts/release/store/cover-prompts.py <out.json> [takes] [first seed]
Every person is an invented adult; no real club, league, trophy or brand, and no input picture. The name goes in afterwards (scene.py), so one side stays dark and calm."""
import json
import sys

KIT = ("a very dark blue-black ice hockey sweater, almost black, with a single narrow slate grey band edged by one thin ice white line around each forearm, a simple round collar, the collar, chest and back completely plain and empty")
HELMET = "a plain matte black ice hockey helmet without any markings and a clear half visor"
CUP = ("an invented trophy: a tall fluted silver vase that flares open at the rim, one thin gold ring around its middle, two large smooth C-shaped handles, on a low black eight-sided base with nothing on it")
LOOK = (" Epic cinematic cover painting for a big-budget ice hockey video game, dramatic and full of motion, painterly brushwork over real textures: skin, wet cloth, scratched ice, frost. A moment in a real game, not a pose. "
        "One light for the whole scene: cold ice-white arena floodlights high behind through thick drifting haze, a faint amber glow in the haze on one side, bright rim light on every figure, deep near-black night blue shadows, most of the picture dark. "
        "Low film camera, the left half of the picture calm and dark, strong depth, background out of focus. Colours: near-black blue, steel, ice white, small touches of amber. All clothing, gloves and boards are plain.")
NEG = ("orange clothing, collar badge, shield, ice block, icicles, shards, fire, sparks, wings, winged handles, engraved plate, lamp shade, text, letters, words, numbers, logo, crest, badge, emblem, watermark, signature, brand, manufacturer mark, jersey number, name bar, sponsor, advertising, posed studio portrait, standing in a row, stock photo, street lamp, lantern, lamp post, wall lamp, "
       "royal blue, bright blue clothing, broad white stripes, white background, sunburst, halftone, collage, cut-out, pink, magenta, green, energy drink advert, gym poster, cartoon, anime, plastic skin, airbrushed, fashion model, celebrity, "
       "old man, business suit, child, teenager, twins, identical faces, football, field hockey, two pucks, bent stick, broken stick, extra stick, deformed hands, extra fingers, fused fingers, extra limbs, crossed eyes, bad teeth, lowres")
W, H = 1856, 864
P = {
    "A_cup": f"Seen from far below, the camera points steeply up so that only the dark roof, the floodlights and the haze are behind him, no boards and no ice in the picture: the captain of the winning hockey club, a bearded man of about thirty with sweat-soaked hair and no helmet, wears {KIT}, and lifts {CUP} over his head with both bare hands, shouting with joy. He is seen from the waist up in the right third of the picture. "
             "The whole trophy is inside the picture with dark air above it, blazing with light in front of the floodlights. Silver and amber confetti falls through the haze. The left half is dark: haze, distant crowd, confetti out of focus.",
    "B_tunnel": f"From close behind and slightly below: a lone hockey player, almost a black silhouette with a bright thin rim of light, walks out of a dark concrete arena tunnel into the light of a full arena. He wears {KIT} and {HELMET} and carries his stick over one shoulder. He is seen from the thighs up in the right third of the picture, very large. "
                "Ahead of him in the haze: blazing floodlights, white ice and thousands of people in steep stands, out of focus. The left half of the picture is the dark, wet concrete wall of the tunnel, with only a faint gleam of light on it.",
    "D_eras": f"Three hard captains of one invented hockey club from three different eras, one behind the other in a diagonal line, faces overlapping in depth, all turned three-quarters to the left and staring past the camera at the coming fight. In front, largest: a modern Black captain of about twenty-eight with a short beard and {HELMET}. "
              f"Behind his shoulder: a blond man of about thirty-five with stubble, a scar on the cheekbone and a round old-fashioned black helmet without a visor. Behind him: a man of about thirty with long dark hair, a thick moustache and no helmet. All wear {KIT}. Tight on heads and shoulders, all three in the right half of the picture, half of each face in black shadow, breath in the freezing air, snow dust in the light. "
              "High above in the haze hang old blank dark banners. The left half is dark haze.",
    "E_faceoff": f"Extreme close-up from the side of two hockey players bent low for a faceoff, only their heads and shoulders in the picture, helmets almost touching, eyes locked with hate, sweat dripping, breath steaming between them. The one on the left, about twenty-five, clean-shaven, wears {KIT} and {HELMET}; the one on the right, about thirty-five, with a dark beard and a broken nose, wears a plain pale grey sweater and a plain white helmet with a clear half visor. "
                 "Their faces fill the upper part of the picture, cold light reflected up from the ice. No sticks and no hands in the picture. The bottom third is dark, scratched, empty ice in shadow.",
    "F_burst": f"A hockey player of about twenty-six at full speed bursts out of a huge cloud of fine powdery snow and ice spray straight at the camera, body leaning low into a hard turn, teeth clenched, eyes fixed on us, both gloves on the stick in front of him. He wears {KIT} and {HELMET}. Seen from the knees up from just above the ice, very large and close in the right half of the picture. "
               "Fine snow and tiny ice grains fly toward the lens and glitter, cold white. High above in the dark hang long blank banners in the haze. The left half is dark with drifting ice dust.",
    "C_roar": f"The captain, a man of about twenty-eight with a short dark beard and a scar through one eyebrow, roars straight at the camera a second after the winning goal, one glove clenched, sweat flying. He wears {KIT} and {HELMET}. Behind him, out of focus, two different teammates, one blond without a beard and one Black, throw their arms up and rush in. He is seen from the chest up, very large, in the right half of the picture, "
              "in front of the haze, the floodlights and the full stands. The left half is the dark, blurred crowd.",
}
takes = int(sys.argv[2]) if len(sys.argv) > 2 else 3
first = int(sys.argv[3]) if len(sys.argv) > 3 else 41
jobs = [{"name": f"{n}_{s}", "kind": "t2i", "w": W, "h": H, "seed": s, "steps": 40, "cfg": 4.0, "neg": NEG, "prompt": t + LOOK} for s in range(first, first + takes) for n, t in P.items()]
json.dump(jobs, open(sys.argv[1], "w"), indent=1)
print(len(jobs), "pictures")
