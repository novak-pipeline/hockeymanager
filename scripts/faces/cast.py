"""Casts the fictional men of the built-in face pool (docs/FACES-AND-CRESTS.md): man number n is always the same man.

Everything about him comes from his number: build, bones, hair, how he ages. No name, no real person, no team ever goes
into a prompt, and nobody in one is younger than 20. Skin tone follows a fixed mix of a hundred men, close to the
mix the game asks for (src/domain/skinTone.ts) with a few more dark tones so a long career never runs out of them; where a man is from only colours how he
looks in the prompt and is not stored with the face.
"""
import random

STAGES = (20, 28, 36, 55)
# men per hundred for each of the game's eight skin swatches (src/domain/skinTone.ts)
TONES_PER_100 = (16, 27, 26, 20, 4, 3, 2, 2)
TONE_WORDS = ("very pale skin that reddens easily", "fair skin", "light skin, a little weathered", "olive, lightly tanned skin",
              "light brown skin", "brown skin", "dark brown skin", "very dark, deep brown-black skin")

FAIR = [(30, "Canadian of Scottish and English family"), (8, "French-Canadian"), (7, "Canadian of Ukrainian family"), (6, "Canadian of Irish family"),
        (4, "Canadian of German family"), (3, "Canadian of Dutch family"), (10, "American of Irish family"), (8, "American of German family"),
        (5, "American of Polish family"), (3, "American of Norwegian family"), (11, "Swedish"), (8, "Finnish"), (8, "Russian"), (4, "Czech"),
        (2, "Slovak"), (2, "Swiss"), (2, "German"), (1, "Latvian"), (1, "Danish"), (1, "Norwegian")]
ASIAN = [(3, "Canadian of Chinese family"), (3, "Canadian of Korean family"), (2, "American of Japanese family"), (1, "Canadian of Vietnamese family")]
OLIVE = [(8, "Canadian of Italian family"), (6, "French-Canadian"), (5, "American of Italian family"), (4, "Canadian of Greek family"), (4, "Canadian of Croatian family"),
         (4, "Canadian of Lebanese family"), (3, "Canadian of Portuguese family"), (5, "Métis from the Canadian prairies"), (4, "Czech"), (4, "Slovak"), (5, "Russian"),
         (3, "Swiss of Italian family"), (3, "American of Armenian family"), (3, "Swedish of Iranian family")]
BROWN = [(6, "Cree from northern Canada"), (4, "Ojibwe from Ontario"), (4, "Canadian of Punjabi family"), (4, "American of Mexican family"), (3, "Canadian of Filipino family"),
         (4, "Canadian with a white mother and a Black father"), (3, "American with a Black mother and a white father")]
DEEP = [(5, "Black Canadian of Jamaican family"), (5, "Black American"), (3, "Black Canadian of Haitian family"), (3, "Black Canadian of Nigerian family"),
        (2, "Black Swedish of Gambian family"), (2, "Black Canadian of Somali family"), (2, "Black Canadian from Nova Scotia")]

FACE = ["long narrow face", "square heavy face", "round full face", "broad face with wide flat cheekbones", "angular face with hollow cheeks", "oval face", "short wide face with a heavy jaw",
        "long face with a big chin", "triangular face with a narrow chin", "blocky face with a low forehead", "thin face with a high forehead", "face a little lopsided"]
NOSE = ["a straight narrow nose", "a big hooked nose", "a short upturned nose", "a wide flat nose", "a long nose with a bump", "a broad straight nose", "a small button nose", "a bulbous nose"]
# Max, 2026-12-23: scars and broken noses are rare, a few men in the whole league, and never a fresh wound
BROKEN_NOSE, SCAR = 0.01, 0.01
BROKEN_NOSES = ["a slightly crooked nose, broken once and long healed", "a broad nose a little bent to one side, long healed"]
SCARS = ["a small, pale, long-healed scar on the chin", "a thin pale old scar on the upper lip", "a faint, long-healed scar on one cheekbone", "a small old gap in one eyebrow"]
EYES = ["deep-set eyes", "wide-set eyes", "close-set eyes", "narrow hooded eyes", "large round eyes", "heavy-lidded eyes", "eyes with slight bags under them", "small eyes"]
BROWS = ["thick straight eyebrows", "thin eyebrows", "heavy eyebrows that nearly meet", "pale faint eyebrows", "arched eyebrows", "bushy eyebrows"]
EARS = ["ears that stick out", "small flat ears", "large ears", "ordinary ears", "ordinary ears"]
MOUTH = ["thin lips", "full lips", "a wide mouth", "a small mouth", "a crooked mouth", "a long upper lip"]
SKIN = ["clear skin", "freckles", "slightly uneven skin", "a mole on the cheek", "ruddy cheeks", "clear skin", "clear skin", "clear skin"]
BUILD = ["lean build with a thin neck", "average athletic build", "heavy build with a thick neck", "wiry build", "very big and broad-shouldered", "stocky build with sloping shoulders"]
# (every mouth at rest: a smile in the picture does not sit on the 3D head, which has its own; the look is in the eyes)
MOOD = ["neutral expression", "neutral expression", "serious expression", "calm, level look", "relaxed face, lips together at rest", "tired but calm"]

STRAIGHT = ["short back and sides", "a buzz cut", "a crew cut", "medium-length hair swept back", "shaggy hair over the ears", "shoulder-length hair tucked behind the ears", "a side parting",
            "messy short hair", "a mullet, short in front and long at the back", "a short fringe", "curly hair", "wavy medium-length hair", "a brush cut", "slicked-back hair"]
ASIAN_HAIR = ["short back and sides", "a buzz cut", "medium-length hair swept back", "a side parting", "messy short hair", "a short fringe", "shaggy hair over the ears"]
TIGHT = ["a very short fade", "short twists", "a shaved head", "short natural curls", "cornrows", "a flat-top fade", "short locs", "a medium afro"]
FUZZ = ["clean-shaven", "clean-shaven", "light stubble", "heavy stubble", "a short boxed beard", "a full thick beard", "a moustache", "a goatee", "a patchy beard", "a chinstrap beard", "a long playoff beard", "sideburns and stubble"]
FATE = ["keeps all his hair", "keeps all his hair", "keeps all his hair", "hairline receding at the temples", "hair thinning on top", "going bald on top", "shaves his head once it thins"]
FILL = ["stays lean", "stays about the same weight", "fills out in the face", "puts on weight, softer jaw", "gets gaunt and lined"]


def pick(r, table):
    return r.choices([t for _, t in table], [w for w, _ in table])[0]


def tone_of(n):
    block, at = divmod(n - 1, 100)
    tones = [t for t, k in enumerate(TONES_PER_100) for _ in range(k)]
    random.Random(f"tones:{block}").shuffle(tones)
    return tones[at]


def man(n, take=0):
    """Man number n as a dict. `take` > 0 recasts him after a reject: the same slot and tone, another face."""
    r = random.Random(f"dhm:{n}:{take}")
    tone = tone_of(n)
    asian = tone in (1, 2, 3) and r.random() < 0.05
    origin = pick(r, ASIAN if asian else FAIR if tone < 3 else OLIVE if tone == 3 else BROWN if tone == 4 else BROWN[2:] + DEEP if tone == 5 else DEEP)
    north = any(w in origin for w in ("Swedish", "Finnish", "Norwegian", "Danish", "Latvian", "Dutch"))
    if asian or tone >= 3:
        colour = r.choice(["black", "black", "very dark brown"]) if asian or tone > 3 else r.choice(["black", "dark brown", "dark brown", "brown"])
    else:
        colour = r.choices(["pale blond", "sandy blond", "red", "auburn", "light brown", "brown", "dark brown", "black"], [18, 26, 2, 2, 24, 16, 9, 3] if north else [5, 14, 7, 5, 18, 26, 20, 5])[0]
    black = tone >= 5 and ("Black" in origin)
    styles = TIGHT if black else ASIAN_HAIR if asian else STRAIGHT
    eyes = r.choice(["dark brown", "brown"]) if asian or tone > 3 else r.choice(["brown", "hazel", "dark brown", "green"]) if tone == 3 else r.choice(["blue", "grey", "green", "hazel", "brown", "pale blue"])
    fate = r.choice(FATE)
    broken, scar = r.random() < BROKEN_NOSE, r.random() < SCAR
    return {
        "id": f"dhm-{n:04d}", "n": n, "take": take, "wanted_tone": tone, "origin": origin, "colour": colour, "seed": r.randrange(1, 2**31),
        "face": r.choice(FACE), "nose": r.choice(BROKEN_NOSES if broken else NOSE), "eyes": f"{r.choice(EYES)}, {eyes}", "brows": r.choice([b for b in BROWS if tone < 3 or "faint" not in b]), "ears": r.choice(EARS), "mouth": r.choice(MOUTH),
        "scarred": broken or scar, "skin": r.choice(SCARS) if scar else r.choice([s for s in SKIN if tone < 3 or s not in ("freckles", "ruddy cheeks")]), "build": r.choice(BUILD), "mood": r.choice(MOOD),
        "hair": {"20": r.choice(styles), "28": r.choice(styles), "36": r.choice(styles)}, "fuzz": {"20": r.choice(["clean-shaven", "clean-shaven", "clean-shaven", "light stubble", "a thin moustache"]), "28": r.choice(FUZZ), "36": r.choice(FUZZ), "55": r.choice(FUZZ[:9])},
        "fate": fate, "fill": r.choice(FILL), "grey": r.choice(["a little grey at the temples", "half grey", "mostly grey", "fully grey", "white"]) if not black else r.choice(["a little grey", "half grey", "mostly grey"]),
        "hair_class": "red" if colour in ("red", "auburn") else "fair" if "blond" in colour else "dark" if colour in ("black", "very dark brown", "dark brown") else "brown",
    }


# the shirt and backdrop words are what scripts/dev/faces/shirt-mask.py is tuned to: change both or neither
SET = ("plain charcoal-grey studio backdrop, wearing a plain dark navy crew-neck training top with no logos or text, soft even studio light, "
       "head and shoulders, centred, facing the camera, looking into the lens")
PHOTO = "unretouched studio PHOTOGRAPH: real skin with pores and small flaws, natural asymmetry, sharp focus, true photographic light; not a painting, illustration or render"
WOUNDS = "fresh wound, open cut, blood, stitches, scab, bruise, black eye, bandage"
NEG = (WOUNDS + ", painting, illustration, cartoon, 3d render, cgi, plastic skin, waxy skin, airbrushed, beauty retouching, fashion model, blurry, lowres, deformed, extra ears, crossed eyes, "
       "text, logo, watermark, jersey number, hat, helmet, glasses, earrings, necklace, child, teenager, cropped head, tilted head")


def _pilot(k, age, tone, origin, face, nose, eyes, brows, ears, mouth, build, mood, colour, hair, fuzz, skin="clear skin", goalie=False):
    return {"id": f"pilot-{k}", "n": f"p{k}", "take": 0, "age": age, "goalie": goalie, "wanted_tone": tone, "origin": origin, "colour": colour, "seed": 9100 + k * 37, "face": face, "nose": nose, "eyes": eyes, "brows": brows,
            "ears": ears, "mouth": mouth, "scarred": False, "skin": skin, "build": build, "mood": mood, "hair": {"20": hair, "28": hair, "36": hair}, "fuzz": {"20": fuzz, "28": fuzz, "36": fuzz, "55": fuzz},
            "fate": FATE[0], "fill": FILL[0], "grey": "a little grey at the temples", "hair_class": "red" if colour == "red" else "fair" if "blond" in colour else "dark" if "black" in colour or "dark" in colour else "brown"}


# The eight whose 3D face has to be plainly the man on the portrait (docs/FACES-AND-CRESTS.md, "One face in both"). Chosen to
# pull the head every way it has to go: long and round, big and small nose, bare and bearded, pale and dark, lean and heavy.
PILOT = [
    _pilot(1, 19, 0, "Swedish", FACE[0], NOSE[0], "wide-set eyes, pale blue", BROWS[3], EARS[0], MOUTH[0], BUILD[0], MOOD[0], "pale blond", "medium-length hair swept back", "clean-shaven"),
    _pilot(2, 24, 1, "Canadian of Irish family", FACE[2], NOSE[2], "small eyes, green", BROWS[3], EARS[1], MOUTH[3], BUILD[2], MOOD[4], "red", "short curly hair", "light stubble", "freckles"),
    _pilot(3, 27, 5, "Canadian with a Black mother and a white father", FACE[5], "a wide nose with a rounded tip", "large round eyes, dark brown", BROWS[4], EARS[3], MOUTH[1], BUILD[1], MOOD[0], "black", "a very short fade", "a goatee"),
    _pilot(4, 38, 2, "Czech", FACE[1], NOSE[1], "deep-set eyes, grey", BROWS[2], EARS[2], MOUTH[0], BUILD[4], MOOD[2], "dark brown", "short back and sides, a receding hairline", "a full thick beard with a little grey"),
    _pilot(5, 31, 3, "Canadian of Lebanese family", FACE[7], NOSE[4], "heavy-lidded eyes, dark brown", BROWS[0], EARS[3], MOUTH[2], BUILD[3], MOOD[0], "black", "medium-length hair swept back", "heavy stubble"),
    _pilot(6, 22, 7, "Black Canadian of Nigerian family", FACE[4], "a broad straight nose", "wide-set eyes, dark brown", BROWS[1], EARS[1], MOUTH[1], BUILD[4], MOOD[2], "black", "a shaved head", "clean-shaven"),
    _pilot(7, 34, 2, "Canadian of Korean family", FACE[3], NOSE[6], "narrow hooded eyes, dark brown", BROWS[4], EARS[3], MOUTH[3], BUILD[5], MOOD[4], "black", "a crew cut", "a moustache"),
    _pilot(8, 29, 1, "Finnish", FACE[8], NOSE[7], "close-set eyes, blue", BROWS[0], EARS[0], MOUTH[5], BUILD[0], MOOD[0], "light brown", "a buzz cut", "a short boxed beard", goalie=True),
]


def negative(m, age=28):
    """What must not show: for nearly everyone that includes any scar at all."""
    return NEG + ", open mouth, teeth, smile, smirk, grin" + ("" if m["scarred"] else ", scar, scars, broken nose") + (", grey hair, white hair, grey beard, old man, middle-aged, deep wrinkles" if age == 36 else "")  # (the 3D head has closed lips)


# (a tone named once in the middle of the prompt came out far too light: the darker ones are said first and again at the end)
DEEP_WORDS = {3: "tanned olive", 4: "warm brown", 5: "rich brown", 6: "deep brown", 7: "very dark brown"}


def master_prompt(m):
    deep = DEEP_WORDS.get(m["wanted_tone"])
    age = m.get("age", 28)
    who = f"{age}-year-old man" + (" in his twenties" if 20 <= age < 30 else "")
    years = "A fresh young adult face, smooth skin." if age < 22 else "Young, unlined skin." if age < 32 else "First fine lines at the eyes and forehead."
    return (f"Roster headshot of an ordinary-looking {who}{f" with {deep} skin" if deep else ""}, {m['origin']}, a professional ice hockey player nobody would call a model. {years} {m['face'].capitalize()}, {m['nose']}, {m['eyes']} eyes, "
            f"{m['brows']}, {m['ears']}, {m['mouth']}, {TONE_WORDS[m['wanted_tone']]}, {m['skin']}. {m['colour'].capitalize()} hair, {m['hair']['28']}. {m['fuzz']['28'].capitalize()}. "
            f"{m['build'].capitalize()}. {m['mood'].capitalize()}, mouth closed. {SET.capitalize()}. An {PHOTO}."
            + (f" His face, ears and neck are plainly {deep}, exposed so that the skin keeps its full depth of colour, not pale and not washed out by the light." if deep else "")).replace("eyes, brown eyes", "brown eyes")


KEEP = ("Keep his identity exactly: the same skull, face shape, eyes and eye colour, nose, mouth, ears and skin tone, no new marks or scars. Keep the same pose, framing, size in the frame, lighting, grey backdrop and "
        "plain navy crew-neck top. The result is an " + PHOTO + ".")


def age_prompt(m, stage, seen=None):
    """`seen`: the tone read off his picture at 28. All his ages follow that one, whatever he was cast as."""
    seen = m["wanted_tone"] if seen is None else seen
    if seen in (2, 3) and m["wanted_tone"] > seen:
        seen += 1  # (tone 2 is called light, and was then painted lighter than his picture)
    elif seen == 6 and stage == 20:
        seen = 7  # (the darkest men still came out two tones lighter at 20)
    # (told only to keep it, the model made a dark man light at 20 and at 55, or gave him another family)
    stays = f" He is {m['origin']} and, as in the picture, has {TONE_WORDS[seen]}: exactly the skin colour of the picture, no lighter and no darker." if max(seen, m["wanted_tone"]) >= 3 else ""
    text = _aged(m, stage)
    deep = DEEP_WORDS.get(seen)
    if stage == 20 and deep:  # (youth came out as light skin)
        text = text.replace("This same man as", f"This same man, with the same {deep} skin, as").replace("a leaner, fresher face, smooth young skin, no lines", "a leaner face without lines")
        if seen > 4:  # (an olive man came out orange with this sentence)
            stays += f" His face, ears and neck are plainly {deep}, exposed so that the skin keeps its full depth of colour, not pale and not washed out by the light."
    return text + stays


def _aged(m, stage):
    if stage == 20:
        return (f"This same man as a 20-year-old adult university hockey player, eight years younger: a leaner, fresher face, smooth young skin, no lines. {m['colour'].capitalize()} hair, {m['hair']['20']}. "
                f"{m['fuzz']['20'].capitalize()}. {KEEP}")
    if stage == 36:
        hair = {"hairline receding at the temples": "the hairline a touch higher than before", "hair thinning on top": f"{m['hair']['36']}", "going bald on top": "short, the hairline a little higher than before",
                "shaves his head once it thins": "cut very short"}.get(m["fate"], m["hair"]["36"])
        return (f"This same man only a few years later, 35, still an active player in top shape: the same young man's face with the first faint lines beside his eyes. {m['colour'].capitalize()} hair without any grey, {hair}. "
                f"{m['fuzz']['36'].capitalize()}. {KEEP}")
    if stage == 46:
        return (f"This same man ten years older, 46: deeper lines at the eyes, mouth and forehead, {hair_late(m, 46)}. {m['fuzz']['55'].capitalize()}. {KEEP}")
    return (f"This same man at 56, a retired player who now coaches: lined forehead, crow's feet, folds beside the mouth, looser skin on the neck, he {m['fill']}, {hair_late(m, 55)}. "
            f"{m['fuzz']['55'].capitalize()}, greying. {KEEP}")


def hair_late(m, stage):
    if m["fate"] == "shaves his head once it thins":
        return "a clean-shaven bald head"
    grey = m["grey"] if stage == 55 else "first grey at the temples"
    cut = {"going bald on top": "bald on top with short hair at the sides", "hair thinning on top": "thin short hair on top", "hairline receding at the temples": "short hair with a receding hairline"}.get(m["fate"], "short neat hair")
    return f"{cut}, {m['colour']} hair turning {grey}"


# The same man, flat to the camera, for the face of his 3D player (docs/FACES-AND-CRESTS.md).
FLAT = ("Even, shadowless light from all sides, no highlights, plain light-grey background. Neutral relaxed face, mouth closed, eyes open. Hair cropped to a very short buzz cut that leaves the whole forehead, "
        "hairline and both ears free. ")
SAME = "Keep his identity exactly: the same skull, eyes and eye colour, nose, mouth, ears, eyebrows, facial hair, wrinkles and skin tone, no new marks. An " + PHOTO + "."
VIEWS = {
    "front": "A flat, straight-on passport-style front view of this same man, head perfectly level, the whole head from the top of the skull to the base of the neck filling the frame. " + FLAT + SAME,
    "three": "This same man with his head turned 45 degrees to his left, a three-quarter view, the whole head filling the frame. " + FLAT + SAME,
    "side": "This same man in exact side profile, his head turned 90 degrees so only one ear shows, the whole head filling the frame. " + FLAT + SAME,
}
