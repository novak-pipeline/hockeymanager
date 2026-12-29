"""How much beard a portrait shows, whatever the words it was made from say."""
import cv2
import numpy as np

lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def beard_seen(img, L):
    """How much darker chin and jaw are than cheeks and brow (natural log, 0 = alike). Bare chins lie round -.35, stubble round -.55, beards from -.9 down (372 men at 20 and 28)."""
    rgb = lin(cv2.GaussianBlur(img, (0, 0), 1) / 255.); return _against(np.log(np.maximum(rgb @ [.0722, .7152, .2126], 2e-3)), L)


def grey_seen(img, L):
    """How much less colour chin and jaw have than cheeks and brow: a grey beard is as bright as skin but not as warm. Skin 0 and up, grey hair from about -.3 down."""
    rgb = np.maximum(lin(cv2.GaussianBlur(img, (0, 0), 1) / 255.), 2e-3); return _against(np.log(rgb[..., 2] / rgb[..., 0]), L)


def _against(y, L):
    e = np.linalg.norm(L[33, :2] - L[263, :2])
    def at(c, r): r = int(r * e); x, v = int(c[0]), int(c[1]); return np.median(y[max(v - r, 0):v + r, max(x - r, 0):x + r])
    mix = lambda a, b, k: L[a, :2] * k + L[b, :2] * (1 - k)
    return float(np.mean([at(mix(199, 200, .5), .16), at(mix(149, 61, .6), .12), at(mix(378, 291, .6), .12)]) - np.mean([at(L[50, :2], .12), at(L[280, :2], .12), at(L[151, :2], .12)]))
