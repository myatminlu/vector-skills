"""Pictures of a video on sheets that an agent (or a person) can look at: needs ffmpeg and Pillow

  python sheets.py film.mp4 out.jpg 1.2 3 5.5 ...        these moments (seconds), on one sheet or on out-1.jpg, out-2.jpg ...
  python sheets.py film.mp4 folder --every 0.5           the whole video, one picture each half second (--from, --to)
  python sheets.py --images out.jpg a.png b.png ...      pictures that are there already

A sheet is at most 1540 pixels wide and high, because models shrink larger ones: 5 upright pictures of 300 pixels in a row. On thumbnails of 190 pixels words that lie on things are missed: they were, in every film.
"""
import argparse, concurrent.futures as cf, pathlib, subprocess, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from env import need; need("PIL")
from PIL import Image, ImageDraw
def probe(f): w, h, *r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation", "-of", "csv=p=0", f], capture_output=True, text=True, check=True).stdout.replace("\n", ",").strip(",").split(","); w, h = int(w), int(h); return (h, w) if r and abs(int(float(r[0] or 0))) % 180 == 90 else (w, h)
def grid(w, h, width): w0 = width or (300 if h > w else 500 if w > h else 380); return w0, round(w0 * h / w), max(1, 1540 // (w0 + 4))
def lay(cells, out, cols, note=print):
    W, H = cells[0][1].size; per = max(1, 1540 // (H + 4)) * cols; n = -(-len(cells) // per); out = pathlib.Path(out); made = []
    for k in range(n):
        part = cells[k * per:(k + 1) * per]; s = Image.new("RGB", (min(cols, len(part)) * (W + 4), -(-len(part) // cols) * (H + 4)))
        for i, (name, im) in enumerate(part): d = ImageDraw.Draw(im); d.rectangle((0, H - 15, 8 + 6.2 * len(name), H), fill=(0, 0, 0)); d.text((3, H - 14), name, fill=(255, 235, 0)); s.paste(im, (i % cols * (W + 4), i // cols * (H + 4)))
        f = out if n == 1 else out.with_name(f"{out.stem}-{k + 1}{out.suffix}"); f.parent.mkdir(parents=True, exist_ok=True); s.save(f, quality=88); made.append(str(f))
    note("\n".join(made)); return made
def at(f, t, w, h): p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0, t):.3f}", "-i", f, "-frames:v", "1", "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout; return Image.frombytes("RGB", (w, h), p) if len(p) == w * h * 3 else Image.new("RGB", (w, h), "#a00")
if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("args", nargs="+"); p.add_argument("--images", action="store_true"); p.add_argument("--every", type=float); p.add_argument("--from", dest="a", type=float, default=0); p.add_argument("--to", dest="b", type=float); p.add_argument("--width", type=int); p.add_argument("--cols", type=int); p.add_argument("--labels", nargs="*"); q = p.parse_args()
    if q.images: out, *fs = q.args; I = [Image.open(f).convert("RGB") for f in fs]; w, h, cols = grid(*I[0].size, q.width); cols = q.cols or cols; lay([(l, i.resize((w, h), Image.LANCZOS)) for l, i in zip(q.labels or [pathlib.Path(f).stem for f in fs], I)], out, cols); sys.exit()
    f, out, *T = q.args; w, h, cols = grid(*probe(f), q.width)
    if q.every:
        cmd = ["ffmpeg", "-v", "error", "-ss", str(q.a), *(["-to", str(q.b)] if q.b else []), "-i", f, "-vf", f"fps={1 / q.every}:round=up:start_time=0,scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]; p = subprocess.Popen(cmd, stdout=subprocess.PIPE); cells = []
        while len(b := p.stdout.read(w * h * 3)) == w * h * 3: cells.append((f"{q.a + len(cells) * q.every:.2f}".removesuffix("0"), Image.frombytes("RGB", (w, h), b)))
        d = pathlib.Path(out); d.mkdir(parents=True, exist_ok=True); lay(cells, d / "sheet.jpg", cols)
    else:
        with cf.ThreadPoolExecutor(4) as ex: lay(list(zip(T, ex.map(lambda t: at(f, float(t), w, h), T))), out, cols)
