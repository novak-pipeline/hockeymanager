"""Reads the skin tone (domain/skinTone.ts, 0 to 7) off a portrait."""
import numpy as np
from PIL import Image


def lightness(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = c @ np.array([0.2126, 0.7152, 0.0722])
    return 116 * np.cbrt(y) - 16


def skin_lightness(rgb):
    """How light his skin is (CIE L*): forehead and cheeks, without hair, beard, eyes, shade or shine."""
    rgb = np.asarray(Image.fromarray(rgb).resize((512, 512), Image.LANCZOS))
    a = rgb[102:256, 184:328].reshape(-1, 3).astype(float)
    a = a[(a[:, 0] > a[:, 2] + 12) & (a[:, 0] >= a[:, 1])]
    if len(a) < 2000:
        return None
    light = lightness(a)
    # the dark heap (hair, brows, beard, shade) and the light one (skin): Otsu's cut between them
    n, edge = np.histogram(light, 64, (0, 100))
    mid = (edge[:-1] + edge[1:]) / 2
    below, total = np.cumsum(n), np.cumsum(n * mid)
    with np.errstate(divide="ignore", invalid="ignore"):
        gap = below * (below[-1] - below) * (total / below - (total[-1] - total) / (below[-1] - below)) ** 2
    lit = light[light > edge[int(np.nanargmax(gap)) + 1]]
    # under the middle of the skin: dark skin shines, and the shine is what made it read too light
    return float(np.percentile(lit, 35))


# Where one tone ends and the next begins: halfway between the game's own swatches (domain/skinTone.ts). The steps set by eye on
# the first 16 portraits read one to two tones too light; beside the swatches these agree with the eye (60 men, 2026-12-28).
STEPS = (81.4, 76.3, 71.3, 65.8, 58.0, 47.0, 35.1)


def tone_of(rgb):
    light = skin_lightness(rgb)
    return None if light is None else sum(light < s for s in STEPS)


def tone_for(rgb, wanted):
    """The tone he is given: halfway between what was asked for and what is read off the picture. Bright studio foreheads read too
    light and the generator does not always follow the words; on the pilot's eight the middle is what the eye says."""
    seen = tone_of(rgb)
    return wanted if seen is None else int((wanted + seen + 1) // 2)
