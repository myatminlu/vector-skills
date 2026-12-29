"""How much happens in a film, measured from its pictures: python tools/rhythm.py build/draft.mp4 [--events build/draft/events.json] [--at 0]

Ten small grey pictures a second are compared with the one before. `move` = how much of the picture changes from one to the next (0 … 255, the middle of all seconds without the joins between shots).
A second is *still* when it changes less than STILL. A film that people called good has few of them, never several in a row. --at: the second of the film at which the file begins.
"""
import argparse, json, pathlib, re, subprocess, sys
import numpy as np
FPS, STILL, QUIET = 10, .55, 1.0


def pictures(f, wide=72):
    w, h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(f)], capture_output=True, text=True, check=True).stdout.strip().split("x")[:2]); high = round(wide * h / w / 2) * 2
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-an", "-vf", f"fps={FPS},scale={wide}:{high}:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, high, wide).astype(np.float32)


def changes(p):
    """For each picture: how much it differs from the one before."""
    return np.concatenate([[0], np.abs(np.diff(p, axis=0)).mean((1, 2))])


def seconds(d, cuts=()):
    """The middle change of each second; the pictures around a join do not count, for a cut is no movement."""
    ok = np.ones(len(d), bool); ok[:1] = False
    for c in cuts: ok[max(0, int((c - .3) * FPS)):int((c + .6) * FPS) + 1] = False
    return np.array([np.median(x[k]) if (k := ok[i:i + FPS]).sum() >= 3 else np.nan for i in range(0, len(d) - FPS // 2, FPS) if len(x := d[i:i + FPS])])


def jumps(d):
    """Joins found in the pictures themselves, when nobody tells them."""
    out = []
    for i in range(1, len(d)):
        near = np.median(d[max(0, i - 8):i + 9])
        if d[i] > max(9, 4 * near) and d[i] == d[max(0, i - 4):i + 5].max(): out.append(i / FPS)
    return out


def still(s, at=0):
    """[(from, to)] of the places where two seconds and more nothing moves."""
    out = []; a = None
    for i, v in enumerate([*s, 99]):
        if v < STILL: a = i if a is None else a
        elif not np.isnan(v) or i == len(s):
            if a is not None and i - a >= 2: out.append((a + at, i + at))
            a = None
    return out


def rest(d):
    """For how many seconds before its end a film has come to rest: back to the last picture that moves (QUIET). The middle of five pictures each, and never the very last one: a single picture that jumps is no movement."""
    x = np.pad(d[:-1], 2, mode="edge"); n = next((i for i, k in enumerate(range(len(d) - 2, 0, -1)) if np.median(x[k:k + 5]) >= QUIET), len(d) - 1)
    return (n + 1) / FPS if n else 0.


def names(E, i): return f"{E[i]['id']} ({E[i]['a']:.0f} s)"


def joins(E, footage=False):
    """What the list of the shots alone tells: how they come and how long they stand. Counted in three films that people liked: 209 of 223 changes moved, one shot every 4.4 to 5 s."""
    n = [s for a, s in zip(E, E[1:])]; look = []
    if not n: return "", look
    hard = [s for s in n if s["via"] == "cut" and not s.get("held")]; kinds = {}
    for s in n: k = "same disc" if s.get("held") else re.sub(r"(whip|wipe)[LRUD]", r"\1", s["via"]); kinds[k] = kinds.get(k, 0) + 1
    long = [i for i, s in enumerate(E) if s["b"] - s["a"] > 7 * s.get("views", 1)]; each = [s["b"] - s["a"] for s in E]; told = f"{len(n)} changes: " + ", ".join(f"{v} {k}" for k, v in sorted(kinds.items(), key=lambda x: -x[1]))
    if len(n) >= 6 and not footage and len(hard) > .7 * len(n): look.append(f"{len(hard)} of {len(n)} changes are hard cuts: in a built film most changes carry the eye on. The best one is made by the picture itself: the camera dives into the thing (P.fly), the thing opens, something of the story pushes the old picture away; then zoom with hit into what comes next, whip for the next of its kind, iris or wipe for a new chapter (film-kit.md, Shots)")
    if len(n) >= 6 and footage and len(n) - len(hard) > .3 * len(n): look.append(f"{len(n) - len(hard)} of {len(n)} changes are effects: a film of real clips lives from hard cuts on the word, an effect at each cut looks like a template")
    for k, v in kinds.items():
        if k != "cut" and len(n) >= 5 and v > .6 * len(n): look.append(f"{v} of {len(n)} changes are {k}: always the same move is seen as a habit, and a film was judged worse for it. Two or three of them are better told inside of one shot (P.fly into the thing, the thing opens, turns, is pushed aside), one or two are a plain cut on the word")
    if long: look.append("over 7 seconds without another picture: " + ", ".join(f"{names(E, i)} {each[i]:.1f} s" for i in long[:6]) + ". Something has to change in it (another view, a sign that is drawn, a number), or two shots")
    if len(each) >= 8 and (m := sorted(each)[len(each) // 2]) and sum(abs(x - m) < .15 * m for x in each) > .7 * len(each): look.append(f"nearly all shots stand {m:.1f} s: a rhythm needs short ones after long ones")
    return told, look


def judge(file, E, at=0, footage=False, end=False):
    """(numbers in one line, [what to look at]) for a drawn film and its list of shots."""
    d = changes(pictures(file)); s = seconds(d, [x["a"] - at for x in E][1:]); q = sorted(still(s, at), key=lambda z: z[0] - z[1]); part = float(np.nanmean(s < STILL)) if len(s) and not np.isnan(s).all() else 0; told, look = joins(E, footage)
    if part > .15 or (q and q[0][1] - q[0][0] >= 4): look.insert(0, f"{100 * part:.0f} % of the seconds stand still" + (", " + ", ".join(f"{a:.0f}-{b:.0f} s" for a, b in q[:5]) if q else "") + " (good films: 1 to 12 %): the camera drifts, the thing lives (wind, turning, growing), a sign is drawn while it is said")
    last = d[-int(1.6 * FPS):-1]
    if end and len(d) > 5 * FPS and np.median(last) < QUIET: look.insert(0, (f"the last {r:.1f} seconds stand still" if (r := rest(d)) >= .8 else "most of the last 1.5 seconds stands still") + ": the end lives to its last moment (the figure of the first picture, changed, does something; then the first picture again). Only a card with the logo of a brand may stand")
    return f"motion: {np.nanmedian(s):.1f} (good films 2.4 to 6.6; a flat page with a camera that rests, such as chart or plan, has less: there something new has to happen every two or three seconds), {100 * part:.0f} % of the seconds still; " + told, look


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("file"); a.add_argument("--events"); a.add_argument("--at", type=float, default=0); a.add_argument("--judge", action="store_true", help="with --events: what is worth a look, as film.py draft shows it"); a.add_argument("--footage", action="store_true"); a.add_argument("--end", action="store_true", help="the file goes to the end of the film"); a = a.parse_args()
    if a.judge: E = json.loads(pathlib.Path(a.events).read_text("utf-8"))["shots"]; told, look = judge(a.file, E, a.at, a.footage, a.end); print("\n".join([told, *("look  " + x for x in look)])); sys.exit()
    d = changes(pictures(a.file)); E = json.loads(pathlib.Path(a.events).read_text("utf-8"))["shots"] if a.events else None; cuts = [s["a"] - a.at for s in E][1:] if E else jumps(d); s = seconds(d, cuts); q = still(s)
    print(f"{pathlib.Path(a.file).name}: {len(d) / FPS:.0f} s, {len(cuts) + 1} shots, move {np.nanmedian(s):.2f} (quiet tenth {np.nanpercentile(s, 10):.2f}), still {100 * np.nanmean(s < STILL):.0f} % of the seconds" + (", longest " + ", ".join(f"{x:.0f}-{y:.0f} s" for x, y in sorted(q, key=lambda z: z[0] - z[1])[:4]) if q else ""))
