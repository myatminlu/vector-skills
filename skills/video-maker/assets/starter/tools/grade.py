"""The look of the film: black and white cut-outs in which only one colour may stay.

grade(img, keep=None) -> RGBA. keep: "violet", "gold", "red", "green" or None for black and white.
Run alone: grade.py in.png out.png [keep] [long side]
"""
import sys
import cv2
import numpy as np
from PIL import Image

HUES = {"violet": ((235, 330), 0.10), "gold": ((22, 66), 0.30), "red": ((325, 385), 0.32), "green": ((68, 170), 0.18)}


def clean_edge(a):
    """Pulls the edge in by a pixel, so that nothing of the old background is left on it."""
    a = a.astype(np.float32) / 255
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    a = cv2.erode(a, k)
    a = cv2.GaussianBlur(a, (0, 0), 0.8)
    return np.clip((a - 0.12) / 0.80, 0, 1)


def bleed(rgb, a, n=12):
    """Spreads the colours of the subject outwards under the edge, so that a scaled edge has no fringe."""
    solid = (a > 0.92).astype(np.float32)
    out, w = rgb * solid[..., None], solid.copy()
    acc, wacc = out.copy(), w.copy()
    for i in range(n):
        acc = cv2.GaussianBlur(acc, (0, 0), 1.6 + i * 0.5)
        wacc = cv2.GaussianBlur(wacc, (0, 0), 1.6 + i * 0.5)
        fill = acc / np.maximum(wacc, 1e-4)[..., None]
        need = (w < 0.5) & (wacc > 1e-3)
        out[need] = fill[need]
        w[need] = 1
        acc, wacc = out * w[..., None], w.copy()
    return np.where(solid[..., None] > 0, rgb, out)


def curve(y, contrast=1.0, lift=0.0):
    """A film-like S, darker in the shadows, on 0..1."""
    y = np.clip(y, 0, 1)
    s = y * y * (3 - 2 * y)
    return np.clip(y + (s - y) * contrast + lift, 0, 1)


def grade(img, keep=None, contrast=0.9, local=0.55, long_side=None, gamma=1.0, amount=1.0):
    img = img.convert("RGBA")
    if long_side and max(img.size) != long_side:
        f = long_side / max(img.size)
        img = img.resize((max(1, round(img.width * f)), max(1, round(img.height * f))), Image.LANCZOS)
    arr = np.asarray(img).astype(np.float32)
    rgb, a = arr[..., :3] / 255, clean_edge(arr[..., 3])
    rgb = bleed(rgb, a)
    y = rgb @ np.array([0.40, 0.48, 0.12], np.float32)
    inside = a > 0.5
    if inside.any():                                    # the full range from black to white inside the subject
        lo, hi = np.percentile(y[inside], (1.0, 99.3))
        y = np.clip((y - lo) / max(hi - lo, 0.15), 0, 1)
    detail = y - cv2.GaussianBlur(y, (0, 0), max(img.size) / 70)
    y = curve(np.clip(y + detail * local, 0, 1) ** gamma, contrast)
    out = np.repeat((0.02 + 0.95 * y)[..., None], 3, 2)
    if keep:
        (h0, h1), smin = HUES[keep]
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
        h, s = hsv[..., 0], hsv[..., 1]
        h = np.where((h1 > 360) & (h < h1 - 360 + 25), h + 360, h)
        soft = 14
        m = np.clip((h - h0) / soft + 1, 0, 1) * np.clip((h1 - h) / soft + 1, 0, 1) * np.clip((s - smin) / 0.14, 0, 1)
        m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.4)[..., None] * amount
        colour = rgb * (y / np.maximum(rgb @ np.array([0.40, 0.48, 0.12], np.float32), 0.04))[..., None]
        grey = colour.mean(2, keepdims=True)
        colour = np.clip(grey + (colour - grey) * 1.25, 0, 1)
        out = out * (1 - m) + colour * m
    return Image.fromarray((np.dstack([np.clip(out, 0, 1), a]) * 255 + 0.5).astype(np.uint8), "RGBA")


if __name__ == "__main__":
    src, dst = sys.argv[1:3]
    keep = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "none" else None
    grade(Image.open(src), keep, long_side=int(sys.argv[4]) if len(sys.argv) > 4 else None).save(dst)
