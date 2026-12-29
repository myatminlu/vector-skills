"""Makes a found photo ready for the looks of the film: photo.py NAME FILE [--only 1,2] [--no-cut] [--crop x0,y0,x1,y1] [--without x,y,x,y,x,y]

assets/bg/NAME.jpg      the photo, 2400 pixels, noise of small ones taken away
assets/bg/NAME_b.jpg    the same out of focus like behind a lens: the ground of poster()
assets/bg/NAME_p.jpg    its place without the subject, a little soft: the ground of living()
assets/photo/NAME.webp  its subject cut out, clean edge, own colours; NAME.json: where it stands in the photo, for living()
--only 1,2 keeps these subjects when there are several (their boxes are printed). --without: corners of a piece that is taken off the subject (a stand, a hand), 0 … 1 of the photo from the left and from above; can be said more than once. The licence of FILE in assets/credits.json goes with all of them.
The subject is found by macOS itself; on other systems by `rembg` (pip install "rembg[cpu]" into .venv, it fetches its model once, 170 MB).
"""
import argparse, json, pathlib, re, shutil, subprocess, sys
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageOps
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from grade import bleed, clean_edge
R = pathlib.Path(__file__).resolve().parent.parent; Image.MAX_IMAGE_PIXELS = 400_000_000


def sharp(x, k):
    """A small photo that is shown large: noise out, edges back."""
    if k <= 1.3: return x
    x = cv2.fastNlMeansDenoisingColored(x, None, 3, 5, 5, 15).astype(np.float32); return np.clip(x + (x - cv2.GaussianBlur(x, (0, 0), 2.2)) * .55, 0, 255).astype(np.uint8)


def lens(x):
    """Out of focus in linear light: bright spots become discs, as behind a real lens."""
    lin = (x.astype(np.float32) / 255) ** 2.2; s = min(x.shape[:2]) * .011; n = int(s * 2.2) | 1; ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n)).astype(np.float32); y = cv2.GaussianBlur(cv2.filter2D(lin, -1, ker / ker.sum(), borderType=cv2.BORDER_REFLECT), (0, 0), s * .35)
    return (np.clip(y, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


def mask_mac(src, only):
    tool = R / "build/cutout"; code = R / "tools/cutout.swift"; tool.parent.mkdir(exist_ok=True)
    if not tool.exists() or tool.stat().st_mtime < code.stat().st_mtime: subprocess.run(["swiftc", "-O", "-module-cache-path", str(R / "build/swift"), str(code), "-o", str(tool)], check=True); shutil.rmtree(R / "build/swift", ignore_errors=True)               # what the compiler remembers, 140 MB: used once
    out = R / "build/cut.png"; p = subprocess.run([str(tool), str(src), str(out), *([only] if only else [])], capture_output=True, text=True); print(p.stdout.strip()); return Image.open(out).convert("RGBA") if not p.returncode else None


def mask_other(src):
    try: from rembg import remove
    except ImportError: sys.exit('nothing here can cut out a subject: .venv/bin/pip install "rembg[cpu]", or --no-cut')
    return remove(Image.open(src).convert("RGB"))


def fill(got, x):
    """Small holes in the middle of the subject (the pattern of a cloth, a light spot) belong to it: closed again with the photo itself. Large ones (the handle of a cup) stay."""
    a = np.array(got.getchannel("A")); n, own, st, _ = cv2.connectedComponentsWithStats((a < 200).astype(np.uint8), connectivity=8); h, w = a.shape; most = .004 * (a > 128).sum(); shut = np.zeros_like(a)
    for i in range(1, n):
        x0, y0, w0, h0, size = st[i]
        if x0 > 0 and y0 > 0 and x0 + w0 < w and y0 + h0 < h and size < most: shut[own == i] = 255
    if not shut.any(): return got
    shut = cv2.dilate(shut, np.ones((7, 7), np.uint8)) > 0; rgba = np.array(got); rgba[shut, :3] = x[shut]; rgba[shut, 3] = 255; return Image.fromarray(rgba, "RGBA")


def place(x, al):
    """The photo without its subject: filled from around it, then a little out of focus, so that nothing of it looks out from behind the cut-out."""
    k = 640 / max(al.shape); s = cv2.resize(x, None, fx=k, fy=k, interpolation=cv2.INTER_AREA); m = (cv2.resize(al, (s.shape[1], s.shape[0]), interpolation=cv2.INTER_AREA) > .02).astype(np.uint8); n = 15; big = cv2.dilate(m, np.ones((n, n), np.uint8)); fill = cv2.GaussianBlur(cv2.inpaint(s, big, 7, cv2.INPAINT_TELEA), (0, 0), 3)
    h, w = al.shape; w2, h2 = w // 2, h // 2; soft = cv2.GaussianBlur(cv2.resize(big.astype(np.float32), (w2, h2)), (0, 0), 8)[..., None]; return np.clip(cv2.GaussianBlur(cv2.resize(x, (w2, h2), interpolation=cv2.INTER_AREA).astype(np.float32) * (1 - soft) + cv2.resize(fill, (w2, h2), interpolation=cv2.INTER_CUBIC) * soft, (0, 0), max(w2, h2) * .0022), 0, 255).astype(np.uint8)


def main(a):
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", a.name) or a.name.endswith("_b"): sys.exit("a simple name, please: small letters, digits, -")
    src = pathlib.Path(a.file).expanduser(); src = src if src.is_absolute() else R / src; src.exists() or sys.exit(f"{src} is not there")
    B, P = R / "assets/bg", R / "assets/photo"; [d.mkdir(parents=True, exist_ok=True) for d in (B, P, R / "build")]; im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    if a.crop: x0, y0, x1, y1 = (float(v) for v in a.crop.split(",")); im = im.crop((round(x0 * im.width), round(y0 * im.height), round(x1 * im.width), round(y1 * im.height)))
    if max(im.size) < 1000: print(f"look  only {im.width}x{im.height}: small in the picture at most, better another photo")
    k = 2400 / max(im.size); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS) if k < .98 or k > 1.02 else im; x = sharp(np.asarray(im), k); im = Image.fromarray(x); full = B / f"{a.name}.jpg"
    im.save(full, quality=92); Image.fromarray(lens(x)).resize((im.width // 2, im.height // 2), Image.LANCZOS).save(B / f"{a.name}_b.jpg", quality=92); made = [full, B / f"{a.name}_b.jpg"]; print(f"{full.relative_to(R)} {im.width}x{im.height}")
    if not a.no_cut:
        got = mask_mac(full, a.only) if sys.platform == "darwin" and shutil.which("swiftc") else mask_other(full)
        got = fill(got, x) if got else None
        for piece in (getattr(a, 'without', None) or []) if got else []:
            v = [float(q) for q in piece.split(",")]; al = got.getchannel("A"); ImageDraw.Draw(al).polygon([(px * im.width, py * im.height) for px, py in zip(v[::2], v[1::2])], fill=0); got.putalpha(al)
        box = got.getchannel("A").point(lambda v: 255 * (v > 20)).getbbox() if got else None
        if not box: print("look  no subject found in it: only for backgrounds, or --crop closer to it")
        else:
            whole = np.asarray(got.getchannel("A")).astype(np.float32) / 255; Image.fromarray(place(x, whole)).save(B / f"{a.name}_p.jpg", quality=92); made.append(B / f"{a.name}_p.jpg"); c, (cx, cy) = got.crop(box), box[:2]; arr = np.asarray(c).astype(np.float32); al = clean_edge(arr[..., 3]); rgb = np.clip(bleed(arr[..., :3] / 255, al), 0, 1); f = P / f"{a.name}.webp"; Image.fromarray((np.dstack([rgb, al]) * 255 + .5).astype(np.uint8), "RGBA").save(f, quality=92, method=4)
            box = [cx / im.width, cy / im.height, c.width / im.width, c.height / im.height]; (P / f"{a.name}.json").write_text(json.dumps({"w": im.width, "h": im.height, "box": [round(v, 5) for v in box]}), encoding="utf-8"); made += [f, P / f"{a.name}.json"]; print(f"{f.relative_to(R)} {c.width}x{c.height}, {box[2]:.0%} x {box[3]:.0%} of the photo")
            if min(cx, cy) <= 1 or cx + c.width >= im.width - 1 or cy + c.height >= im.height - 1: print("look  the subject is cut off at the edge of the photo: good for living(), not for poster()")
    c = R / "assets/credits.json"; K = json.loads(c.read_text(encoding="utf-8")) if c.exists() else {}; key = str(src.resolve().relative_to(R.resolve())) if src.resolve().is_relative_to(R.resolve()) else ""
    if (info := K.get(key)): K.update({str(f.relative_to(R)): info for f in made}); c.write_text(json.dumps(K, ensure_ascii=False, indent=1), encoding="utf-8")
    else: print("look  no licence known for this file: write it into assets/credits.json, for " + ", ".join(str(f.relative_to(R)) for f in made))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("name"); p.add_argument("file"); p.add_argument("--only"); p.add_argument("--no-cut", action="store_true"); p.add_argument("--crop"); p.add_argument("--without", action="append", default=[]); main(p.parse_args())
