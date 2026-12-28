"""Is a finished video fit to be published? python video_check.py film.mp4 [--black 12.5-13.1 ...] [--mix mix.wav] [--lufs -14] [--any-loudness]      needs ffmpeg and numpy

Looks for: black pictures, one picture that does not fit between its neighbours (a glitch), a picture of another shot left over between two cuts, pictures that stand still for more than a second, flashing that is dangerous for people with photosensitive epilepsy
(WCAG 2.3.1, ITU-R BT.1702: more than three flashes in a second), loudness, peaks, holes in the sound, a tone or a hum that never stops, sound that is late, a format that phones do not play, a file that starts late on a website, a dark first picture.
--black names black moments that are meant (a fade through black). --mix compares the sound with the file it was made from. Prints one line for each check, ends with 1 when something is wrong.
"""
import argparse, json, pathlib, re, subprocess, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from env import need; need("numpy")
import numpy as np
F = 30; bad = []; np.seterr(divide="ignore", invalid="ignore")
def say(ok, what, detail=""):
    if ok is False: bad.append(what)
    print(("ok   " if ok else "look " if ok is None else "WRONG"), what + (": " + detail if detail else ""), flush=True)
def runs(b, gap=6):
    r = []
    for i in b:
        if r and i - r[-1][1] <= gap: r[-1][1] = int(i)
        else: r.append([int(i), int(i)])
    return r
def frames(path, w, h, flags):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps={F},scale={w}:{h}:flags={flags}", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], stdout=subprocess.PIPE); raw = p.stdout.read(); p.wait(); return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)

def form(path):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path], capture_output=True, text=True, check=True).stdout); v = next(s for s in j["streams"] if s["codec_type"] == "video"); a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
    size = int(j["format"]["size"]) / 1e6; dv = float(v.get("duration") or j["format"]["duration"]); da = float(a.get("duration") or dv) if a else None; n, d = map(int, v["avg_frame_rate"].split("/")); fps = n / max(1, d)
    say(None if v["codec_name"] not in ("h264", "hevc") or v["pix_fmt"] != "yuv420p" else True, "format", f"{v['width']}x{v['height']}, {fps:.2f} pictures a second, {v['codec_name']} {v['pix_fmt']}, {a['codec_name'] + ' ' + a['sample_rate'] if a else 'no sound'}, {int(dv // 60)}:{dv % 60:04.1f}, {size:.1f} MB")
    if v.get("color_space") in (None, "unknown") and min(v["width"], v["height"]) >= 720: say(None, "colours", "the file does not say how its colours are meant, so each player guesses and a brand colour can look pale or too strong (edit.py color)")
    elif v.get("color_space") not in ("bt709", None, "unknown") or v.get("color_transfer") in ("arib-std-b67", "smpte2084"): say(None, "colours", f"{v.get('color_space')}, {v.get('color_transfer')}: many players show this pale or dark, bt709 is safe")
    tags = {**j["format"].get("tags", {}), **v.get("tags", {})}; tell = [k for k in tags if re.search(r"location|gps|creationdate|make$|model$|author|comment", k, re.I)]; say(not any(re.search("location|gps", k, re.I) for k in tell) and (True if not tell else None), "nothing private in the file", ", ".join(tell) + (" (every step of edit.py takes it out, loud for instance)" if tell else ""))
    if path.lower().endswith((".mp4", ".mov", ".m4v")):
        with open(path, "rb") as f:
            while (b := f.read(8)) and b[4:] not in (b"moov", b"mdat"): n = int.from_bytes(b[:4], "big"); f.seek((int.from_bytes(f.read(8), "big") - 16) if n == 1 else n - 8, 1)
        say(True if b[4:] == b"moov" else None, "it starts before it is loaded whole", "" if b[4:] == b"moov" else "the index stands at the end of the file (ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4)")
    if a and a["sample_rate"] != "48000": say(None, "sound of 48 kHz", f"{a['sample_rate']}: films have 48000")
    if a: say(abs(da - dv) < .3, "sound and picture have the same length", f"{da:.2f} and {dv:.2f} s")
    return a is not None, v["width"], v["height"]

def splinters(x, d, known):
    """Shots so short that nobody sees more than a flicker: two hard cuts next to each other, quiet before, between and after. A picture is left over when a clip begins or ends one picture too late.
    Light that changes (a lamp, day and night) is no cut: there the picture before and the picture after are alike in form. [1 or 2 pictures], [3 or 4]"""
    one, few, at = [], [], lambda i: d[i] if 0 <= i < len(d) else 0.; alike = lambda i: np.corrcoef(x[i].mean(2).ravel(), x[i + 1].mean(2).ravel())[0, 1]
    for a in np.flatnonzero(d > 8):
        for b in range(a + 1, min(a + 5, len(d))):
            if d[b] <= 8: continue
            if max(at(a - 1), at(a - 2), at(b + 1), at(b + 2), *d[a + 1:b]) < min(d[a], d[b]) / 5 and not any(a < k <= b for k in known) and max(alike(a), alike(b)) < .92: (one if b - a <= 2 else few).append(int(a) + 1)
            break
    return one, few
def pictures(path, w, h, black_ok):
    x = frames(path, *((90, 160) if h > w else (160, 90)), "fast_bilinear").astype(np.float32); m = x.mean((1, 2, 3)); d = np.abs(np.diff(x, axis=0)).mean((1, 2, 3)); two = np.abs(x[2:] - x[:-2]).mean((1, 2, 3)); s = lambda i: f"{i / F:.2f}"
    first = m[:3].mean(); say(True if first > 20 else None, "something can be seen in the first picture", "" if first > 20 else "feeds show it before anybody presses: begin with the picture, not with black")
    b = [r for r in runs(np.flatnonzero(m < 6), 1) if not any(p - .05 <= r[0] / F and r[1] / F <= q + .05 for p, q in black_ok)]; say(not b, "no black pictures", ", ".join(f"{s(p)}-{s(q)} s" for p, q in b[:8]) + (" (meant? then --black; short and not meant: edit.py mend --bad)" if b else ""))
    odd = [i + 1 for i in range(len(two)) if min(d[i], d[i + 1]) > 3.0 and min(d[i], d[i + 1]) > 2.2 * two[i]]; say(not odd, "every picture fits between its neighbours", " ".join(s(i) for i in odd[:20]) + (" (look at them: sheets.py FILE x.jpg and these seconds; edit.py mend --bad takes one out)" if odd else ""))
    n, cut = splinters(x, d, odd); white = [i for i in n if m[i] > 225]; n = [i for i in n if i not in white]; say(not n if n or not (white or cut) else None, "no shot of only one or two pictures", ", ".join([f"{s(i)} a picture of another shot between two cuts (move the cut by a picture, or edit.py mend --bad)" for i in n[:8]] + [f"{s(i)} a white flash (meant?)" for i in white[:8]] + [f"{s(i)} a shot of a tenth of a second (meant?)" for i in cut[:8]]))
    still, run = [], 0
    for i, v in enumerate([*d, 9.]):
        if v < .02: run += 1
        else:
            if run > F: still.append(f"{run / F:.1f} s until {s(i)}")
            run = 0
    say(True if not still else None, "nothing stands still for more than a second", ", ".join(still[:8]))

def changes(l):                                                                                    # 1 or -1 where the brightness has turned by .10 or more since the last turn, for each small field
    ev = np.zeros(l.shape, np.int8); lo = l[0].copy(); hi = l[0].copy(); way = np.zeros(l.shape[1:], np.int8)
    for i in range(1, len(l)):
        x = l[i]; up = (way <= 0) & (x - lo >= .10) & (lo < .80); dn = (way >= 0) & (hi - x >= .10) & (x < .80); ev[i][up] = 1; ev[i][dn] = -1
        way = np.where(up, 1, np.where(dn, -1, way)).astype(np.int8); hi = np.where(up | dn, x, np.maximum(hi, x)); lo = np.where(up | dn, x, np.minimum(lo, x))
    return ev
def share(ev, flashes): c = np.cumsum(np.abs(ev).astype(np.int16), 0); w = c.copy(); w[F:] -= c[:-F]; return (w >= 2 * flashes).mean((1, 2))
def together(ev):
    """In which second does the light itself flash: large parts go up together, then down together, four times and more. Pouring flour or quick hands change as many places, but up and down at the same time."""
    s = (ev > 0).mean((1, 2)) - (ev < 0).mean((1, 2)); s = np.convolve(s, np.ones(3), "same"); turns, last = [], 0
    for i, x in enumerate(s):
        if abs(x) >= .2 and np.sign(x) != last: turns.append(i); last = np.sign(x)
    return any(turns[k + 7] - turns[k] < F for k in range(len(turns) - 7))
def flashing(path, w, h):
    p = frames(path, *((36, 64) if h > w else (64, 36)), "area").astype(np.float32) / 255; a = np.where(p <= .04045, p / 12.92, ((p + .055) / 1.055) ** 2.4); ev = changes(a @ np.array([.2126, .7152, .0722], np.float32)); over = share(ev, 4)
    red = (a[..., 0] / np.maximum(a.sum(-1), 1e-6) >= .8) * np.maximum(0, a[..., 0] - a[..., 1] - a[..., 2]); rd = share(changes(red * 1.), 4); tell = lambda s, lim: ", ".join("%.1f-%.1f s (%d %% of the picture)" % (x / F, y / F, 100 * s[x:y + 1].max()) for x, y in runs(np.flatnonzero(s > lim)))
    much = (over > .25).any(); say(not much if not much or together(ev) else None, "not more than three flashes in a second", tell(over, .25) + (": something moves or flickers fast there (pouring, hands, leaves are fine). Does the light itself go on and off? Then take it out" if much and not together(ev) else "")); say(not (rd > .25).any(), "no red flashing", tell(rd, .25)); near = tell(over, .125); near and not (over > .25).any() and say(None, "close to the limit of flashing", near)

def tones(a, SR):
    """Hertz of what sounds all the time on one height: a test tone, a hum, a whistle. Music and voices move: in nine finished films nothing stood out by more than 18 dB, a tone that hurts by 30 to 68. A soft chord that lies under a voice comes to 26 dB, 29 dB below the whole: between 24 and 30 dB it counts only when it is louder than that."""
    N = 4096; X = np.stack([np.abs(np.fft.rfft(a[i:i + N] * np.hanning(N))) ** 2 for i in range(0, max(1, len(a) - N), N // 2) if len(a) >= N] or [np.zeros(N // 2 + 1)]) / (N * N * .1875); X = X[X.sum(1) > 1e-7]
    if len(X) < 12: return []
    q = np.percentile(X, 20, axis=0); whole = X.sum(1).mean(); out = []
    for f in range(10, len(q) - 45):
        if q[f] == q[f - 6:f + 7].max() and (up := q[f] / (np.median(np.r_[q[max(0, f - 40):f - 5], q[f + 6:f + 41]]) + 1e-15)) > 250 and (level := q[f - 2:f + 3].sum()) > 2e-6 and (up > 1000 or level > whole * 10 ** -2.8): out.append((level, round(f * SR / N)))
    return [f for _, f in sorted(out, reverse=True)[:3]]


def sound(path, want, free, mix):
    SR = 16000; load = lambda f: np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout, np.float32).astype(float); a = load(path)
    s = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr; s = s[s.rindex("Summary"):]; I, R, P = (float(re.search(k + r"\s+(-?[\d.]+|-inf)", s).group(1)) for k in ("I:", "LRA:", "Peak:"))
    say(True if free else abs(I - want) <= 1, "loudness", f"{I:.1f} LUFS" + ("" if free else f", wanted {want:.0f}") + f", range {R:.1f}" + ("" if free or abs(I - want) <= 1 else " (edit.py loud)")); say(P <= -.5, "no overdriven peaks", f"true peak {P:.1f} dB")
    e = np.sqrt((a[: len(a) // 1600 * 1600].reshape(-1, 1600) ** 2).mean(1)); q = [r for r in runs(np.flatnonzero(e < 1e-4), 1) if r[1] - r[0] >= 3 and r[1] < len(e) - 8]; say(True if not q else None, "no holes in the sound", ", ".join(f"{x / 10:.1f}-{(y + 1) / 10:.1f} s" for x, y in q[:8]))
    t = tones(a, SR); say(not t, "no tone that sounds all the time", f"{t[0]} Hz from beginning to end: a test tone, a hum or a whistle, it hurts the ears. Listen to build/sound/music.wav and build/sound/sfx.wav and to the voice alone: which one has it? In music it is one note that stays through all chords (another mood in sound/plan.json, or \"music\" lower)" if t else "")
    end, usual = np.sqrt((a[-SR // 12:] ** 2).mean()), np.percentile(e, 75); say(True if end < .25 * usual else None, "the sound comes to an end", "" if end < .25 * usual else "it stops in the middle of something: is the end of the video missing?")
    if mix:
        b = load(mix); late = []; n = min(len(a), len(b)) / SR
        for t in np.linspace(.08, .85, 4) * n:
            x, y = (z[int(t * SR):int((t + 6) * SR)] for z in (a, b)); c = np.fft.irfft(np.fft.rfft(x, 2 ** 18) * np.conj(np.fft.rfft(y, 2 ** 18))); k = int(np.argmax(c)); k -= 2 ** 18 if k > 2 ** 17 else 0; late.append((1000 * k / SR, c.max() / np.sqrt((x ** 2).sum() * (y ** 2).sum() + 1e-12)))
        say(all(abs(m) < 25 and like > .8 for m, like in late), "the sound is the one that was made, and in time", ", ".join(f"{m:.0f} ms" for m, _ in late) + f", likeness {min(l for _, l in late):.2f}")

if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("film"); p.add_argument("--black", nargs="*", default=[]); p.add_argument("--mix"); p.add_argument("--lufs", type=float, default=-14.); p.add_argument("--any-loudness", action="store_true"); a = p.parse_args()
    has, w, h = form(a.film); pictures(a.film, w, h, [tuple(map(float, b.split("-"))) for b in a.black]); flashing(a.film, w, h)
    if has: sound(a.film, a.lufs, a.any_loudness, a.mix)
    print("all fine" if not bad else f"{len(bad)} wrong"); sys.exit(1 if bad else 0)
