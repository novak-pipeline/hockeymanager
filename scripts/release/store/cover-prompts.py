"""The people on the store covers, from written words only: python scripts/release/store/cover-prompts.py <out.json>
Each is an invented adult on a flat green ground, to be cut out by cover-cut.py. No input picture, no real name, club or brand."""
import json
import sys

KIT = ("a plain black ice hockey sweater with one single broad raspberry pink band edged with thin off-white lines around each upper arm and around the waist, "
       "blank chest without any crest or letters")
HELMET = "a plain glossy black ice hockey helmet without any markings and a clear half visor"
LOOK = (" The background is one perfectly flat, evenly lit, solid chroma key green colour with nothing else in it. Sports magazine cover photograph, studio strobe light: strong warm "
        "key light from the front left, hard cool white rim light on both edges of the body, 85mm lens, everything in focus, real skin with pores, sweat and stubble, crisp fabric texture, high contrast. "
        "All clothing is unmarked. He is an ordinary working man with a lived-in, slightly asymmetrical face: a nose broken once, pores, creases, uneven stubble, tired skin under the eyes; not a fashion model, not handsome in a polished way.")
NEG = ("text, letters, words, numbers, logo, crest, badge, watermark, signature, brand, jersey number, sponsor, cartoon, anime, 3d render, video game, plastic skin, airbrushed, blurry, lowres, soft focus, "
       "fashion model, perfect symmetrical face, beauty retouching, deformed, extra fingers, fused fingers, missing fingers, extra limbs, crossed eyes, uneven eyes, bad teeth, child, teenager, celebrity, football, green clothing, shadow on background, gradient background, arena")
P = {
    "boss": (1328, 1328, "A tough, charismatic general manager of a hockey club, a man of about fifty with short greying dark hair and a trimmed salt and pepper beard, stares straight into the camera with a "
             "confident half smile, chin slightly down. White dress shirt with the sleeves rolled to the elbows, black tie pulled loose, arms folded across his chest. Front view from the waist up, he fills the picture, head near the top."),
    "roar": (1328, 1328, "A professional ice hockey captain, a man of about twenty-eight with a short dark beard, roars at the camera with his mouth wide open and eyes blazing, neck muscles tight, celebrating the winning goal. "
             f"He wears {HELMET} and {KIT}. He leans toward us with one black hockey glove clenched in a fist beside his face. Front view from the chest up, he fills the picture."),
    "eyes": (1664, 928, "Extreme close-up of the face of a professional ice hockey player, a man of about thirty, from the eyebrows to the mouth, looking straight into the camera with a fierce, cold stare, sweat drops and a "
             f"small scar on the cheek. He wears {HELMET}. The two eyes are level and sharp in the middle of the picture."),
    "suit": (1104, 1472, "A man of about forty with short dark hair, clean dark beard, strong jaw, faces the camera exactly head on, perfectly symmetrical passport-like pose, level eyes, serious intense stare, mouth closed. "
             "He wears a black suit, white shirt and a dark tie. Head and shoulders, the head is large and centred."),
    "captain": (1104, 1472, "A man of about forty with short dark hair, clean dark beard, strong jaw, faces the camera exactly head on, perfectly symmetrical passport-like pose, level eyes, serious intense stare, mouth closed, "
                f"sweat on his face. He wears {HELMET} and {KIT}. Head and shoulders, the head is large and centred."),
    "era70": (1104, 1472, "A hockey captain of the nineteen seventies, a man of about thirty with long wavy brown hair, no helmet, a thick horseshoe moustache and a missing-tooth grin, looks straight at the camera with his chin up. "
              f"He wears {KIT}, woollen and old-fashioned, with a lace-up collar. Front view from the waist up, arms hanging."),
    "era90": (1104, 1472, "A hockey captain of the nineteen nineties, a man of about thirty-two with a blond mullet and stubble, a plain black round old-style hockey helmet without a visor, looks straight at the camera with a hard stare. "
              f"He wears {KIT}, very wide and baggy. Front view from the waist up, arms hanging."),
    "era26": (1104, 1472, f"A modern hockey captain, a Black man of about twenty-seven with a short beard, wears {HELMET} and {KIT}, looks straight at the camera with a proud, hungry look. Front view from the waist up, arms hanging."),
    "call": (1328, 1328, "A general manager of a hockey club, a man of about forty-five with dark swept-back hair and stubble, shouts into a black mobile phone held to his ear with one hand, mouth wide open, eyes blazing at the camera, the other hand "
             "thrown open toward us with five spread fingers. White dress shirt with sleeves rolled up, loosened black tie flying. Front view from the waist up, he fills the picture."),
    "you": (1328, 1328, "A general manager of a hockey club, a man of about fifty-five with a shaved head and a grey beard, points one index finger straight at the camera, strong foreshortening, the hand large in front, his face sharp beside it with a "
            "daring grin. White dress shirt with sleeves rolled up, black tie. Front view from the waist up, he fills the picture."),
}
seeds = (31, 32, 33)
LATER = () if "--all" in sys.argv else ("you",)      # the reserve idea
jobs = [{"name": f"{n}_{s}", "kind": "t2i", "w": w, "h": h, "seed": s, "steps": 40, "cfg": 4.0, "neg": NEG, "prompt": t + LOOK} for s in seeds for n, (w, h, t) in P.items() if n not in LATER]
json.dump(jobs, open(sys.argv[1], "w"), indent=1)
print(len(jobs), "pictures")
