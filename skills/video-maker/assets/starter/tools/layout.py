"""Do words lie on words, on things that must stay free, or outside of what the apps leave free; can they be read on their ground? python tools/layout.py [port] [second ...]

Looks at the moments where mistakes hide: the start, the middle and the end of every shot (a camera that moves in pushes a sign onto its subject) and every line when all its words are there.
A scene names what must stay free and whole: return { ...P.look(...), keep: [P.box(glass, 'glass')] }, or a circle [x, y, radius, 'name'] in overlay units. Without that this program cannot know what the subject is.
A text that lies on another one on purpose: g.userData.ok = true. A cover needs air: there a title may not even come near the subject. Ends with 1 when it finds something.
"""
import json, pathlib, sys, urllib.request
R = pathlib.Path(__file__).resolve().parent.parent; a = sys.argv[1:]; PORT = a[0] if a else "8124"; W, H = json.loads((R / "film.json").read_text("utf-8"))["size"]
ask = lambda q: json.loads(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/cmd/{q}", timeout=400).read())
def moments():
    E = ask("events"); T = set()
    for s in E["shots"]: n = s["b"] - s["a"]; T |= {round(s["a"] + min(.65, n * .4), 2), round(s["a"] + n * .5, 2), round(s["b"] - min(.32, n * .2), 2)}
    for l in E["lines"]: T.add(round(l["words"][-1]["t"] + .5, 2))
    return sorted(T)
def look(times):
    out = []
    for i in range(0, len(times), 12): out += ask("layout?t=" + ",".join(f"{t:.3f}" for t in times[i:i + 12]))
    return out
def light(rgb): r, g, b = ((v / 255 / 12.92 if v / 255 <= .04045 else ((v / 255 + .055) / 1.055) ** 2.4) for v in rgb); return .2126 * r + .7152 * g + .0722 * b
def between(a, b): a, b = sorted((light(a), light(b))); return (b + .05) / (a + .05)
C34 = min(H / 2, W / 2 * 4 / 3) - 20
def judge(m):
    cov = m["scene"].startswith("cover"); air = 14 if cov else 0
    B = [b for b in m["boxes"] if b["text"].strip()]; bad = []; short = lambda b: '"' + b["text"][:24] + '"'
    for k in m["keep"]:
        if isinstance(k, dict) and k["whole"] and (k["x0"] < -W / 2 or k["x1"] > W / 2 or k["y0"] < -H / 2 or k["y1"] > H / 2): bad.append(("cut off", f"{k['name']} (the thing) x {k['x0']:.0f}..{k['x1']:.0f}, y {k['y0']:.0f}..{k['y1']:.0f}"))
    for i, p in enumerate(B):
        for q in B[i + 1:]:
            if p["own"] == q["own"] or p["ok"] or q["ok"]: continue
            x = min(p["x1"], q["x1"]) - max(p["x0"], q["x0"]); y = min(p["y1"], q["y1"]) - max(p["y0"], q["y0"])
            if x > 2 and y > 2 and x * y > .015 * min((b["x1"] - b["x0"]) * (b["y1"] - b["y0"]) for b in (p, q)): bad.append(("on another text", f"{short(p)} and {short(q)} by {x:.0f} x {y:.0f}"))
        if p["x0"] < -W / 2 or p["x1"] > W / 2 or p["y0"] < -H / 2 or p["y1"] > H / 2: bad.append(("cut off", f"{short(p)} x {p['x0']:.0f}..{p['x1']:.0f}, y {p['y0']:.0f}..{p['y1']:.0f}"))
        elif not p["safe"] and not p["ok"]: bad.append((f"outside the middle 3:4 that the lists show (y -{C34:.0f}..{C34:.0f})" if cov else "where apps lay their buttons" + (f" (free: x -{W / 2 - 60:.0f}..{W / 2 - 60:.0f}, y -{H * .345:.0f}..{H * .415:.0f}; under the middle only up to x {W * .398:.0f}, there is the column of buttons)" if H > W else ""), f"{short(p)} x {p['x0']:.0f}..{p['x1']:.0f}, y {p['y0']:.0f}..{p['y1']:.0f}"))
        for k in m["keep"]:
            if isinstance(k, dict): w, h = min(p["x1"], k["x1"]) - max(p["x0"], k["x0"]) + air, min(p["y1"], k["y1"]) - max(p["y0"], k["y0"]) + air; on = w > 4 and h > 4 and w * h > (0 if cov else .04) * (p["x1"] - p["x0"]) * (p["y1"] - p["y0"]); n = k["name"]
            else: x, y, r, *n = k; dx = max(p["x0"] - x, 0, x - p["x1"]); dy = max(p["y0"] - y, 0, y - p["y1"]); on = dx * dx + dy * dy < r * r; n = n[0] if n else "the subject"
            if on and not p["ok"]: bad.append(("on what must stay free", f"{short(p)} on {n}"))
        g = p["ground"]
        if g["l"] is not None and not p["ok"]:
            c = (max(g["l"], g["ink"]) + .05) / (min(g["l"], g["ink"]) + .05)
            if p.get("line"): c = max(c, between(p["rgb"], p["line"]))                      # a dark line around each letter is its own ground
            if c < 3: bad.append(("hard to read", f"{short(p)} contrast {c:.1f}, needs 3 or more" + ('; white words on a pale or busy subject: "words": {"style": "outline"} in film.json' if min(p["rgb"]) > 200 or p["who"].startswith("words") and max(p["rgb"]) > 200 else "")))
    return bad
def hushed(m):
    """Texts that lie on the subject and were told to be silent about it (userData.ok)."""
    out = []
    for p in m["boxes"]:
        for k in m["keep"] if p["ok"] and p["text"].strip() else []:
            x0, x1, y0, y1, n = (k["x0"], k["x1"], k["y0"], k["y1"], k["name"]) if isinstance(k, dict) else (k[0] - k[2], k[0] + k[2], k[1] - k[2], k[1] + k[2], k[3] if len(k) > 3 else "the subject")
            if min(p["x1"], x1) - max(p["x0"], x0) > 4 and min(p["y1"], y1) - max(p["y0"], y0) > 4: out.append(f'"{p["text"][:30]}" on {n}')
    return out
if __name__ == "__main__":
    S = {s["id"]: s for s in json.loads(pathlib.Path("build/timeline.json").read_text("utf-8"))["scenes"]}; T = []; seen = {}
    for x in a[1:]:                                                                         # as in `look`: 12.4, hook+1.5, or a scene
        k, _, d = x.partition("+")
        if k in S: T += [S[k]["t0"] + float(d)] if d else [t for t in moments() if S[k]["t0"] <= t < S[k]["t1"]]
        elif x.replace(".", "", 1).isdigit(): T.append(float(x))
        else: print(f"{x}: not a second and not a scene; the scenes are " + ", ".join(S)); sys.exit(2)
    T = T or moments()
    M = look(T)
    for m in M:
        for kind, what in judge(m): seen.setdefault((m["scene"], kind, what.split(" by ")[0].split(" x ")[0].split(" contrast")[0]), []).append((m["t"], what))
    for (scene, kind, _), l in seen.items(): print(f"{scene}: {kind}: {l[0][1]} at " + ", ".join(f"{t:.1f}" for t, _ in l[:6]) + (" ..." if len(l) > 6 else ""))
    hush = {}; [hush.setdefault(m["scene"], {}).setdefault(x, m["t"]) for m in M for x in hushed(m)]
    for scene, l in hush.items(): print(f"look  {scene}: told to be silent (userData.ok), but seen by everybody: " + ", ".join(f"{x} at {t:.1f}" for x, t in list(l.items())[:5]) + ". ok is for a number on its own disc. A fact in a small sign on the subject wants a place beside it, or a shot of its own")
    bare = {}; [bare.setdefault(m["scene"], []).append(m.get("empty", 0)) for m in M if not m["scene"].startswith("cover")]
    for scene, e in bare.items():
        if (x := sorted(e)[len(e) // 2]) > .35: print(f"look  {scene}: {100 * x:.0f} % of the height is an empty band. A small picture on a dark or plain ground looks like a slide: let the clip or photo fill the picture (full() in kit.js), or give that part a job")
    E = {s["id"]: s for s in ask("events")["shots"]}; row = []
    for sid in [*E, None]:                                                                  # three times the same framing in a row: the film stands still although the pictures change
        k = next((k for m in M if m["scene"] == sid for k in m["keep"][:1]), None) if sid else None; f = None
        if k: f = ((k["x0"] + k["x1"]) / 2, (k["y0"] + k["y1"]) / 2, max(k["x1"] - k["x0"], k["y1"] - k["y0"])) if isinstance(k, dict) else (k[0], k[1], k[2] * 2)
        same = f and row and not E[sid]["held"] and abs(f[0] - row[-1][1][0]) < .06 * W and abs(f[1] - row[-1][1][1]) < .05 * H and abs(f[2] / max(1, row[-1][1][2]) - 1) < .15
        if same: row.append((sid, f)); continue
        if len(row) >= 3: print(f"look  {row[0][0]} to {row[-1][0]}: {len(row)} shots in a row show their thing in the same place and as large. Change the distance: whole, very close, from above, beside its size")
        row = [(sid, f)] if f else []
    print(f"{len(T)} moments, " + (f"{len(seen)} places to look at" if seen else "words lie free and can be read"))
    if blind := list(dict.fromkeys(m["scene"] for m in M if not m["keep"])): print("look  this check does not know the subject in " + " ".join(blind) + ", so words that lie on it are not told: return keep: [P.box(thing, 'name')] there")
    sys.exit(1 if seen else 0)
