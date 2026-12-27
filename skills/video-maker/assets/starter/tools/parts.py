"""Which scenes have to be drawn (again)? python3 tools/parts.py      (tools/film.py render, finish and check ask it)

Prints the scenes whose film in build/parts is missing or does not fit any more, and says why: other words or times, a draft (fewer than N pictures for each frame, 24),
or a change in one of the files that the browser asked for while it drew the scene: code, page, photos, skies, fonts, three.js. The studio keeps that list (/cmd/used).
A scene that only moved along still fits.
python3 tools/parts.py NAME ...   notes that these scenes fit as they are, for a change in a shared file that does not touch them

A scene is drawn in pieces of one second (build/parts/NAME/0-30.mp4 with a note each), so that a run that was stopped goes on where it was (tools/film.py render):
python3 tools/parts.py --todo NAME   the pieces that are still to draw: first and last frame in the scene, first and last second in the film
python3 tools/parts.py --join NAME   all pieces are there and fit: makes build/parts/NAME.mp4 of them, with its note
"""
import functools, hashlib, json, os, pathlib, re, shutil, subprocess, sys
R = pathlib.Path(__file__).resolve().parent.parent; P = R / "build/parts"; N = int(os.environ.get("N") or 24)
TIMES = "build/timeline.json", "film/scenes/timeline.json"; S, MADE = (json.loads((R / f).read_text("utf-8"))["scenes"] if (R / f).exists() else [] for f in TIMES)             # of these two only the part of the scene counts

SEEN = "size", "font", "colors", "words", "chapters", "bar"                                         # the parts of film.json that can be seen in the picture: another title or file name makes nothing old
@functools.cache
def sha(f):
    if f == "film.json" and (R / f).is_file(): j = json.loads((R / f).read_text("utf-8")); return hashlib.sha1(json.dumps([j.get(k) for k in SEEN], sort_keys=True).encode()).hexdigest()
    return hashlib.sha1((R / f).read_bytes()).hexdigest() if (R / f).is_file() else None

# How the first shot of a scene comes: the last pictures of the scene before it go over into it, by the options via, hit and tone of that shot (VIA in film/film.js; one more option there that the leaving picture uses belongs into COMES).
# They are read from the text of the scene. Where the text alone does not tell them (made in a loop, by a function of the scene, from its times), any change of that scene counts: drawn once too often, never an old end left in the film
COMES = "via", "hit", "tone"
def skip(t, i):                                                                                    # the place after the string or comment that begins at i; i when none begins there
    if t[i] in "'\"`":
        q = t[i]; i += 1
        while t[i] != q: i = i + 2 if t[i] == "\\" else cut(t, i + 1)[1] if q == "`" and t.startswith("${", i) else i + 1
        return i + 1
    if t.startswith("//", i): return t.index("\n", i)
    return t.index("*/", i) + 2 if t.startswith("/*", i) else i
def cut(t, i):                                                                                     # what stands behind the bracket at i, cut at its commas, and the place after the bracket (or the semicolon) that ends it
    out = [""]; deep = 1; i += 1
    while True:
        if (j := skip(t, i)) > i: out[-1] += t[i:j] if t[i] != "/" else " "; i = j; continue
        c = t[i]; i += 1; deep += (c in "([{") - (c in ")]}")
        if not deep or c == ";" and deep == 1: return [x.strip() for x in out if x.strip()], i
        if c == "," and deep == 1: out.append("")
        else: out[-1] += c
def bare(t):                                                                                       # the text without its comments
    out = ""; i = 0
    while i < len(t): j = skip(t, i); out += t[i] if j == i else " " if t[i] == "/" else t[i:j]; i = max(j, i + 1)
    return out
def opening(t, start):
    """[look, [option, its value, what its names stand for ...] ...] of the first shot, or None when the text does not tell it. start: the second at which the scene begins"""
    t = bare(t + "\n"); m = re.search(r"\bS\.shot\(|\b\w+\(\s*S\s*,", t); shared = {n for what, f in re.findall(r"\bimport\s+([^;]*?)\s+from\s+(['\"][^'\"]*)", t) if not re.match(r"['\"]\./", f) for n in re.findall(r"\w+", what)}
    if not m or m[0] != "S.shot(": return None                                                     # recap(S, ...), burst(S, ...): there the shots are made
    a = cut(t, m.end() - 1)[0]; known = {n: None for n in re.findall(r"\bfunction\s+(\w+)", t)}      # the names that the file sets, each with what it stands for; None: more than once, or it can change
    for m in re.finditer(r"\b(const|let|var)\s", t):
        for x in cut(t, m.end() - 1)[0]:
            left, eq, right = x.partition("=")
            for n in re.findall(r"\w+", left): known[n] = right.strip() if m[1] == "const" and eq and right[:1] not in "=>" and n not in known else None
    if len(a) != 3 or not (known.get(a[0], a[0]) == "S.t0" or (a[0], known.get(a[0])) == ("t0", "S") or re.fullmatch(r"[\d.]+", a[0]) and abs(float(a[0]) - start) < .01): return None
    look = "" if a[2][0] == "{" else (re.match(r"(\w+)\(", a[2]) or [""] * 2)[1]; o = a[2]             # { via: ... } or poster('silkworm', { via: ... })
    if look:
        l, end = cut(o, len(look))
        if look not in shared or end != len(o): return None
        o = l[-1] if l and l[-1][0] == "{" else "{}"
    elif o[0] != "{": return None
    def whole(v, seen):
        out = [v]
        for n in re.findall(r"(?<![\w.$])[A-Za-z_$][\w$]*", re.sub(r"'[^']*'|\"[^\"]*\"", "", v)):
            if n in seen or n in shared or n in ("Math", "true", "false", "null", "undefined"): continue
            if known.get(n) is None or (x := whole(known[n], seen | {n})) is None: return None
            out += x
        return out
    got = [look]
    for p in cut(o, 0)[0]:
        if p.startswith("..."): return None
        k, _, v = p.partition(":"); k = k.strip(" '\"\n")
        if k in COMES:
            if (x := whole(v.strip() or k, frozenset())) is None: return None
            got.append([k, *x])
    return got

def edge(i):
    if i >= len(S): return None
    f = f"film/scenes/{S[i]['id']}.js"
    if not (R / f).exists(): return None
    try: return opening((R / f).read_text("utf-8"), next((x for x in MADE if x["id"] == S[i]["id"]), S[i])["t0"]) or sha(f)
    except (IndexError, ValueError): return sha(f)                                                  # a bracket or a string that never ends: not read rightly

def state(i, files, n):                                                                            # all that the pictures of a scene depend on, with times counted from its start
    s = S[i]; ms = lambda t: round((t - s["t0"]) * 1000)
    return {"files": files, "n": n, "clock": next((x for x in MADE if x["id"] == s["id"]), None), "next": edge(i + 1), "frames": round(s["t1"] * 30) - round(s["t0"] * 30),
            "words": [[w["text"], w["big"], w["row"]] for l in s["lines"] for w in l["words"]], "ms": [ms(t) for l in s["lines"] for t in (l["t0"], l["t1"], *(w["t"] for w in l["words"]))]}

def noted(i): f = P / f"{S[i]['id']}.json"; a = json.loads(f.read_text("utf-8")) if f.exists() else {}; return a if "files" in a else {}

def stale(a, i):                                                                                   # what of a note does not fit any more, nothing when all is well
    b = state(i, 0, 0); out = [f for f, h in a["files"].items() if sha(f) != h] + [k for k in ("words", "frames", "clock", "next") if a[k] != b[k]]
    if len(a["ms"]) != len(b["ms"]) or any(abs(x - y) > 2 for x, y in zip(a["ms"], b["ms"])): out.append("times")
    return out + ([f"a draft, N={a['n']}"] if a["n"] < N else [])

def why(i):
    a = noted(i)
    if not a or not (P / f"{S[i]['id']}.mp4").exists(): k = sum(b - a for a, b, drawn in pieces(i) if drawn); return [f"not drawn yet ({k} of {count(i)} frames are)" if k else "not drawn yet"]
    return stale(a, i)

# a scene in pieces of STEP frames, counted from the start of the scene; pieces of another length that are there already are kept
STEP = 30
def count(i): return round(S[i]["t1"] * 30) - round(S[i]["t0"] * 30)
def piece(i, a, b): return P / S[i]["id"] / f"{a}-{b}.mp4", P / S[i]["id"] / f"{a}-{b}.json"
def have(i):                                                                                       # the pieces that are there and fit: {first frame: the frame after its last}
    out = {}
    for j in (P / S[i]["id"]).glob("*-*.json"):
        a, b = (int(x) if x.isdigit() else -1 for x in (j.stem.split("-") + ["", ""])[:2])
        if 0 <= a < b <= count(i) and piece(i, a, b)[0].exists() and not stale(json.loads(j.read_text("utf-8")), i): out[a] = max(b, out.get(a, 0))
    return out
def pieces(i):                                                                                     # the scene as a row of pieces (first frame, the frame after its last, drawn?)
    n = count(i); h = have(i); x = 0; out = []
    while x < n: b = h[x] if x in h else min([n, (x // STEP + 1) * STEP, *(a for a in h if a > x)]); out.append((x, b, x in h)); x = b
    return out
def todo(i): return [(a, b) for a, b, drawn in pieces(i) if not drawn]
def used(name, got):                                                                               # the files that count for a scene, of those that the browser got (name: SHA-1)
    if any(got.get(f) != sha(f) for f in TIMES if (R / f).exists()): sys.exit(f"{name}: the times changed while it was drawn, draw it again")
    own = f"film/scenes/{name}.js"; got = {f: sha(f) if f == "film.json" else h for f, h in got.items()}; return {f: h for f, h in got.items() if f not in TIMES and (f == own or not re.fullmatch(r"film/scenes/.*\.js", f))}
def frames(f): return int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(f)], capture_output=True, text=True, check=True).stdout.strip().strip(","))
def join(i):
    name = S[i]["id"]; ps = pieces(i); d = P / name; out = P / f"{name}.mp4"; tmp = P / f"{name}.tmp.mp4"
    if todo(i): sys.exit(f"{name}: {sum(b - a for a, b in todo(i))} of {count(i)} frames are still to draw")
    (d / "join.txt").write_text("".join(f"file '{a}-{b}.mp4'\n" for a, b, _ in ps), encoding="utf-8"); subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(d / "join.txt"), "-c", "copy", str(tmp)], check=True)
    if frames(tmp) != count(i): sys.exit(f"{name}: {frames(tmp)} frames after joining instead of {count(i)}")
    notes = [json.loads(piece(i, a, b)[1].read_text("utf-8")) for a, b, _ in ps]; (P / f"{name}.json").unlink(missing_ok=True); tmp.replace(out); note(i, {f: h for x in notes for f, h in x["files"].items()}, min(x["n"] for x in notes)); shutil.rmtree(d)

def note(i, files, n): (P / f"{S[i]['id']}.json").write_text(json.dumps(state(i, dict(sorted(files.items())), n), ensure_ascii=False), encoding="utf-8")

if __name__ == "__main__":
    ids = [s["id"] for s in S]; names = sys.argv[1:]
    if names[:1] == ["--drawn"]: note(ids.index(names[1]), used(names[1], json.load(sys.stdin)), N)   # this scene was drawn just now in one go, with N, from the files that come in here (name: SHA-1 of what the browser got)
    elif names[:1] == ["--piece"]:                                                                 # tools/film.py render: the frames a to b of this scene were drawn just now
        i = ids.index(names[1]); a, b = map(int, names[2:4]); 0 <= a < b <= count(i) or sys.exit(f"{names[1]}: no frames {a} to {b}"); piece(i, a, b)[1].write_text(json.dumps(state(i, dict(sorted(used(names[1], json.load(sys.stdin)).items())), N), ensure_ascii=False), encoding="utf-8")
    elif names[:1] == ["--todo"]:
        i = ids.index(names[1]); f0 = round(S[i]["t0"] * 30)
        for a, b in todo(i): print(a, b, (f0 + a) / 30, (f0 + b) / 30)
    elif names[:1] == ["--join"]: join(ids.index(names[1]))
    elif names:
        for i in map(ids.index, names):
            a = noted(i) or sys.exit(f"{ids[i]}: draw it first, which files it needs is not known yet")
            note(i, {f: sha(f) for f in {*a["files"], *(str(f.relative_to(R)) for f in R.glob("film/*.js") if not f.name.startswith("look_"))}}, a["n"])
    else:
        old = {ids[i]: w for i in range(len(S)) if (w := why(i))}; print(*old)
        for k, w in old.items(): print(f"  {k}: {', '.join(w[:4])}{' ...' if len(w) > 4 else ''}", file=sys.stderr)
