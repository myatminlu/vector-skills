"""A cut-out photo as paper, print, ink, plan or paint: python3 tools/film.py treat NAME paper ink ...

assets/photo/NAME.webp (film.py photo makes it) -> assets/photo/NAME-paper.webp and so on, for cut('NAME-paper', h). The licence goes along.
  paper   torn out of a magazine: a white torn edge, matt colours            on a coloured paper, page('paper')
  print   two inks and a screen of dots, not quite in register, like a poster of the sixties: the accent and the ink of film.json (--inks "#e4572e,#1d2a44")
  ink     drawn with a pen: black lines, a few hatched shadows, one flat colour that does not quite fit
  plan    white lines on nothing, for a blueprint, page('plan')
  paint   gouache of a picture book: large strokes, soft colours, a darker rim, grain of the paper
References/styles.md shows what each one looks like, when it fits and when it looks cheap. Look at the result at full size: a photo with a clear shape and even light gives the best drawing, one with fine hair or glass the worst.
"""
import argparse, json, pathlib, sys
import cv2, numpy as np
from PIL import Image
R = pathlib.Path(__file__).resolve().parent.parent; KINDS = "paper", "print", "ink", "plan", "paint"
hexa = lambda h: np.array([int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
grey = lambda c: c @ np.array([.299, .587, .114], np.float32)
blur = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1)


def hush(file, *spots):
    """film.py blur FILE x0,y0,x1,y1 ...: faces of people who only pass by, number plates, labels of a brand made unreadable, with soft edges; the corners in parts of the photo (0 ... 1) from the left and from above. FILE-soft.jpg beside it, its licence goes along."""
    f = pathlib.Path(file); f = (f if f.is_absolute() else R / f).resolve(); x = np.asarray(Image.open(f).convert("RGB"), np.float32); h, w = x.shape[:2]
    for s in spots:
        try: a, b, c, d = (float(v) for v in s.split(",")); assert 0 <= a < c <= 1 and 0 <= b < d <= 1
        except (ValueError, AssertionError): sys.exit(f'"{s}": four numbers between 0 and 1, left, top, right, bottom: 0.62,0.10,0.71,0.22')
        r = max((c - a) * w, (d - b) * h); m = np.zeros((h, w), np.float32); m[int(b * h):int(np.ceil(d * h)), int(a * w):int(np.ceil(c * w))] = 1; e = max(1, r * .05); m = step(blur(m, e), .02, .5)[..., None]; x = x * (1 - m) + blur(x, max(6, r * .16)) * m
    out = f.with_name(f.stem + "-soft.jpg"); Image.fromarray(np.uint8(np.clip(x, 0, 255))).save(out, "JPEG", quality=94); c = R / "assets/credits.json"; K = json.loads(c.read_text("utf-8")) if c.exists() else {}; rel = lambda p: p.relative_to(R).as_posix() if p.is_relative_to(R) else str(p)
    if e := K.get(rel(f)): K[rel(out)] = {**e, "changed": "cropped, colours changed, parts blurred"}; c.write_text(json.dumps(K, indent=1, ensure_ascii=False) + "\n", "utf-8")
    print(f"{rel(out)}: {len(spots)} places blurred. Look at it at full size: can anybody still be known?" + ("" if e else " No licence is known for the photo: assets/credits.json"))


def noise(shape, s, seed=1):
    """Soft spots of about s pixels, -1 to 1, always the same."""
    h, w = shape; r = np.random.default_rng(seed).standard_normal((int(h / s) + 3, int(w / s) + 3)).astype(np.float32); x = cv2.resize(r, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)[:h, :w]; return np.clip(x / 2, -1, 1)


def wide(c, a, m):
    """Room around the subject, for an edge or a line that goes out over it; the colour of the edge goes on outside, so that nothing dark looks through."""
    c, a = (cv2.copyMakeBorder(x, m, m, m, m, cv2.BORDER_CONSTANT, value=0) for x in (c, a)); k = (a > .5).astype(np.float32); w = blur(k, m / 3) + 1e-4; far = np.dstack([blur(c[..., i] * k, m / 3) / w for i in range(3)]); return np.where(k[..., None] > 0, c, far), a


def lines(g, a, s, lo=.012, hi=.040):
    """Where a pen would draw: on the dark side of an edge. A dark surface alone is no line."""
    g = np.where(a > .5, g, 1); return step(blur(g, s * 2.2) - blur(g, s), lo, hi)


def paper(c, a, inks):
    m = round(max(a.shape) * .035); c, a = wide(c, a, m); far = cv2.distanceTransform((a < .5).astype(np.uint8), cv2.DIST_L2, 5); edge = m * .48 + noise(a.shape, m * 2.6, 3) * m * .34 + noise(a.shape, m * .5, 4) * m * .07 + noise(a.shape, m * .12, 14) * m * .03; out = step(edge - far, -1, 1)
    inner = step(a, .35, .65)[..., None]; c = np.clip((c - .5) * 1.06 + .52, 0, 1); g = grey(c)[..., None]; c = g + (c - g) * .92; torn = (.955 + .035 * noise(a.shape, 3, 5) - .10 * step(far, m * .1, m * .6) * (noise(a.shape, m * .3, 6) > .1))[..., None] * np.array([1, .985, .955], np.float32)
    return (c * inner + torn * (1 - inner)) * (1 + .035 * noise(a.shape, 1.6, 7))[..., None], out


def print_(c, a, inks):
    m = round(max(a.shape) * .02); c, a = wide(c, a, m); g = grey(c); lo, hi = np.percentile(g[a > .5], (2, 98)); g = step(g, lo, hi) ** .85; p = max(a.shape) / 150; y, x = np.mgrid[:a.shape[0], :a.shape[1]].astype(np.float32)
    def screen(v, deg): t = np.deg2rad(deg); u, w = (x * np.cos(t) + y * np.sin(t)) / p, (-x * np.sin(t) + y * np.cos(t)) / p; d = (np.cos(np.pi * 2 * u) + np.cos(np.pi * 2 * w)) / 4 + .5; return step(d - v, -.05, .05)          # v light 0..1: more ink where it is dark
    first = screen(np.clip(g * 1.25 - .02, 0, 1), 22) * .96; second = screen(np.clip(g * 1.9 + .10, 0, 1), 67); s = round(p * .75); moved = np.roll(first, (s, -s), (0, 1)); body = step(a, .4, .6); under = np.roll(body, (s, -s), (0, 1)); white = np.array([1, .98, .93], np.float32)
    rub = 1 - .16 * (noise(a.shape, 2.2, 8) > .55); c = white * (1 - (moved * under * rub)[..., None]) + inks[0] * (moved * under * rub)[..., None]; k = (second * body * rub)[..., None]; return c * (1 - k) + inks[1] * k, np.maximum(body, moved * under)


def ink(c, a, inks):
    m = round(max(a.shape) * .02); c, a = wide(c, a, m); s = max(a.shape) / 900; g = grey(cv2.bilateralFilter(c.astype(np.float32), 9, .12, 7 * s)); lo, hi = np.percentile(g[a > .5], (2, 98)); g = step(g, lo, hi); body = step(a, .4, .6); n = noise(a.shape, 40 * s, 9)
    out = np.abs(blur(body, 1.6 * s) - .5) < .30 + .08 * n; L = np.maximum(lines(g, a, 1.5 * s), out.astype(np.float32)); L = np.maximum(L, step(.10 - blur(g, 2 * s), 0, .03) * body); y, x = np.mgrid[:a.shape[0], :a.shape[1]].astype(np.float32); soft = blur(g, 5 * s); hatch = lambda d, q, lim: (np.abs(((x * d + y) / (q * s) + n * .5) % 1 - .5) < .13) & (soft < lim) & (body > .5)
    L = np.maximum(L, np.maximum(hatch(1, 12, .46), hatch(-1, 12, .24)) * .85); L = blur(np.clip(L, 0, 1), .7 * s); q = round(9 * s); flat = np.roll(blur(body, 4 * s) > .5, (q, q), (0, 1)).astype(np.float32) * step(blur(g, 16 * s), .36, .38)
    white = np.array([1, .995, .98], np.float32); base = white * (1 - flat[..., None]) + inks[0] * flat[..., None]; return base * (1 - L[..., None]) + inks[1] * L[..., None], np.maximum(np.maximum(body, flat), L)


def plan(c, a, inks):
    m = round(max(a.shape) * .02); c, a = wide(c, a, m); s = max(a.shape) / 900; g = grey(cv2.bilateralFilter(c.astype(np.float32), 9, .10, 7 * s)); lo, hi = np.percentile(g[a > .5], (2, 98)); g = step(g, lo, hi); body = step(a, .4, .6)
    L = np.maximum(lines(g, a, 1.2 * s), (np.abs(blur(body, 1.2 * s) - .5) < .30).astype(np.float32)); L = blur(np.clip(L, 0, 1), .6 * s); return np.ones_like(c) * np.array([.93, .97, 1], np.float32), np.clip(L + body * .06, 0, 1)


def paint(c, a, inks):
    m = round(max(a.shape) * .02); c, a = wide(c, a, m); k = min(1, 1150 / max(a.shape)); s = cv2.resize(np.clip(c, 0, 1), None, fx=k, fy=k, interpolation=cv2.INTER_AREA); r = 13; q = []                                            # Kuwahara: each point takes the colour of the calmest of its four neighbours: strokes
    for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)): mean = cv2.blur(s, (r, r)); sq = cv2.blur(s * s, (r, r)); M = np.float32([[1, 0, -dx * r / 2], [0, 1, -dy * r / 2]]); q.append([cv2.warpAffine(v, M, (s.shape[1], s.shape[0]), borderMode=cv2.BORDER_REPLICATE) for v in (mean, (sq - mean * mean).sum(2))])
    best = np.argmin([v for _, v in q], 0); s = np.choose(best[..., None], [v for v, _ in q]).astype(np.float32); s = cv2.bilateralFilter(s, 7, .10, 5); s = np.round(s * 8) / 8 * .62 + s * .38; c = cv2.resize(s, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_CUBIC); g = grey(c)[..., None]; c = np.clip(g + (c - g) * 1.22, 0, 1) ** .86 * .92 + .07
    w = max(a.shape) / 900; y, x = np.mgrid[:a.shape[0], :a.shape[1]].astype(np.float32); X, Y = x + noise(a.shape, 70 * w, 11) * 5 * w, y + noise(a.shape, 70 * w, 12) * 5 * w; c = cv2.remap(c.astype(np.float32), X, Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); A = cv2.remap(a, X, Y, cv2.INTER_LINEAR); body = step(blur(A, 1.6 * w), .40, .60)
    rim = 1 - .24 * (step(blur(body, 5 * w), .5, .95) < .75) * body; grain = 1 + .055 * noise(a.shape, 2.4 * w, 13) + .06 * noise(a.shape, 60 * w, 14); return c * (rim * grain)[..., None], body


def main(a):
    CFG = json.loads((R / "film.json").read_text("utf-8")); col = CFG.get("colors", {}); inks = [hexa(h) for h in (a.inks.split(",") if a.inks else (col.get("accent", "#e4572e"), col.get("ink", "#1d2a44")))]; f = R / f"assets/photo/{a.name}.webp"
    if not f.exists(): sys.exit(f"{f.relative_to(R)} is not there: python3 tools/film.py photo {a.name} FILE cuts the subject out first")
    im = Image.open(f).convert("RGBA"); k = min(1, 1500 / max(im.size)); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS) if k < 1 else im; x = np.asarray(im).astype(np.float32) / 255; own = R / "assets/credits.json"; C = json.loads(own.read_text("utf-8")) if own.exists() else {}
    for kind in a.kinds or KINDS:
        if kind not in KINDS: sys.exit(f"{kind}: one of " + ", ".join(KINDS))
        c, al = {"paper": paper, "print": print_, "ink": ink, "plan": plan, "paint": paint}[kind](x[..., :3].copy(), x[..., 3].copy(), inks); to = f.with_name(f"{a.name}-{kind}.webp"); Image.fromarray((np.clip(np.dstack([c, al]), 0, 1) * 255).astype(np.uint8), "RGBA").save(to, quality=90, method=4); print(to.relative_to(R).as_posix())
        if (key := f.relative_to(R).as_posix()) in C: C[to.relative_to(R).as_posix()] = C[key]
    if C: own.write_text(json.dumps(C, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("name"); p.add_argument("kinds", nargs="*"); p.add_argument("--inks"); p.add_argument("--blur", action="store_true"); a = p.parse_args(); hush(a.name, *a.kinds) if a.blur else main(a)
