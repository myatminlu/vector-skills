"""Compares the video with pictures that the studio makes at the same moments: python tools/same.py port [film.mp4]      (tools/film.py check does it)

Finds a scene that is upside down, shifted or old, and words that are missing or in another font. Without a film it looks at the scenes in build/parts.
For each scene: three moments (difference of the pictures), then every spoken line (difference / part of the letters that agree).
"""
import json, os, pathlib, re, subprocess, sys, time, urllib.request
import numpy as np
from PIL import Image
R = pathlib.Path(__file__).resolve().parent.parent; PORT = sys.argv[1] if len(sys.argv) > 1 else "8124"; FILM = sys.argv[2] if len(sys.argv) > 2 else None
T = json.loads((R / "build/timeline.json").read_text("utf-8"))["scenes"]; w0, h0 = json.loads((R / "film.json").read_text("utf-8"))["size"]; k = 270 / min(w0, h0); W, H = round(w0 * k / 2) * 2, round(h0 * k / 2) * 2; bad = []; tmp = f"build/look/_same{os.getpid()}.png"; (R / "build/look").mkdir(parents=True, exist_ok=True)
N = re.search(r"FULL = (\d+)", (R / "tools/film.py").read_text("utf-8"))[1]                                 # as many lamps for each picture as in the film: with 8 a pale thing in the light of a place is 7 % brighter
def made(i, tries=3):
    for k in range(tries):                                                                           # a computer with too much to do answers late once: that is no difference of the pictures
        try: urllib.request.urlopen(f"http://127.0.0.1:{PORT}/cmd/shot?t={i / 30:.5f}&w={W * 2}&h={H * 2}&n={N}&out={tmp}", timeout=90).read(); break
        except OSError:
            if k == tries - 1: raise
            time.sleep(4)
    return np.asarray(Image.open(R / tmp).convert("RGB").resize((W, H), Image.BOX)).astype(float)     # larger first, so that fine patterns become the same grey as in the film
def film(s, i):
    f, i = (FILM, i) if FILM else (R / f"build/parts/{s['id']}.mp4", i - round(s["t0"] * 30))
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0, i / 30 - .001):.4f}", "-i", str(f), "-frames:v", "1", "-vf", f"scale={W}:{H}:flags=area", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], capture_output=True).stdout; return np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(float)
print("difference of the pictures at three moments (under 9.5 is the same picture)  |  at each line: difference / part of the white letters found again (0.00 is right where no letters are white)")
for s in T:
    a, b = round(s["t0"] * 30), round(s["t1"] * 30); one, two = [], []
    for k in (.23, .51, .79):
        i = a + round((b - a) * k); x, y = made(i), film(s, i); d, turned = np.abs(x - y).mean(), np.abs(x - y[::-1]).mean(); one.append(f"{d:.1f}")
        if d > 9.5 or d > turned * .6: bad.append(f"{s['id']} at {i / 30:.2f} s: {d:.1f}, turned over {turned:.1f}")
    for l in s["lines"]:
        i = min(b - 2, round((l["words"][-1]["t"] + .55) * 30)); x, y = made(i), film(s, i); d = np.abs(x - y).mean(); white = x.min(2) > 225; k = (white & (y.min(2) > 200)).sum() / max(1, white.sum()); two.append(f"{d:.1f}/{k:.2f}")
        if d > 10.5 or (white.sum() > 150 and k < .7): bad.append(f"{s['id']} at {i / 30:.2f} s, letters {k:.2f}: {l['say'][:40]}")
    print(f"{s['id']:7}", *one, " | ", *two, flush=True)
(R / tmp).unlink(missing_ok=True); print("the film is what the studio draws" if not bad else "LOOK AT:\n  " + "\n  ".join(bad)); sys.exit(1 if bad else 0)
