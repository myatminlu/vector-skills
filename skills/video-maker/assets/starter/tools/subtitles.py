"""Writes what the voice says as subtitles: python tools/subtitles.py -> out/<name>.<lang>.srt, the same as .vtt for a website, and out/transcript.txt      (tools/film.py finish does it)

A long line is cut into parts of at most 44 letters at the end of a sentence, or else at the space nearest to its middle; the time of the cut comes from the word on the screen that is said there.
"""
import json, pathlib, re, sys, unicodedata
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from voice import bare as clean, spoken
R = pathlib.Path(__file__).resolve().parent.parent; TL = json.loads((R / "build/timeline.json").read_text("utf-8")); C = json.loads((R / "film.json").read_text("utf-8")); LONG = 44
size = lambda s: sum(unicodedata.category(c)[0] in "LN" for c in s)                                 # letters without the signs above and below them
def times(l):                                                                                     # (place in the text, time) of each word on the screen
    full = clean(l["say"]); at = [(0, l["t0"])]; p = 0
    for w in l["words"]:
        i = full.find(spoken(w["text"]), p)
        if i >= 0: at.append((i, w["t"])); p = i
    return full, at + [(len(full), l["t1"])]
def when(l, before):                                                                              # the time at which the text after `before` starts
    full, at = times(l); i = len(clean(before)); a = max((x for x in at if x[0] <= i), key=lambda x: x[0]); b = min((x for x in at if x[0] >= i), key=lambda x: x[0])
    return a[1] if a[0] == b[0] else a[1] + (b[1] - a[1]) * (i - a[0]) / (b[0] - a[0])
def cut(s):
    if size(s) <= LONG: return [s]
    ends = [m.end() for m in re.finditer(r"[။၊.!?,;。、]\s", s)] or [m.end() for m in re.finditer(r"\s", s)]
    if not ends: return [s]
    k = min(ends, key=lambda i: abs(size(s[:i]) - size(s) / 2)); a, b = s[:k].strip(), s[k:].strip(); return [*cut(a), *cut(b)] if a and b else [s]
def rows(s):                                                                                      # two rows of about the same length
    sp = [m.start() for m in re.finditer(r"\s", s)]
    if size(s) <= 30 or not sp: return s
    k = min(sp, key=lambda i: abs(size(s[:i]) - size(s) / 2)); return s[:k] + "\n" + s[k + 1:]
stamp = lambda t: "%02d:%02d:%02d,%03d" % (t // 3600, t // 60 % 60, t % 60, round(t * 1000) % 1000)
cues = []
for s in TL["scenes"]:
    for l in s["lines"]:
        p = cut(l["say"]); b = [l["t0"]] + [when(l, " ".join(p[:i])) for i in range(1, len(p))] + [l["t1"]]
        cues += [[b[i], b[i + 1], q] for i, q in enumerate(p)]
for i, c in enumerate(cues): n = cues[i + 1][0] if i + 1 < len(cues) else 1e9; c[1] = min(c[1] + .35, n - .04); c[1] = min(max(c[1], min(c[0] + 1.0, n - .04)), c[0] + 7)   # stays a moment longer, never over the next one
out = R / f"out/{C['name']}.{C.get('lang', 'my')}.srt"; out.parent.mkdir(exist_ok=True); body = "\n".join(f"{i}\n{stamp(a)} --> {stamp(b)}\n{rows(q)}\n" for i, (a, b, q) in enumerate(cues, 1)); out.write_text(body, encoding="utf-8")
out.with_suffix(".vtt").write_text("WEBVTT\n\n" + re.sub(r"(\d\d:\d\d:\d\d),(\d\d\d)", r"\1.\2", body), encoding="utf-8"); (R / "out/transcript.txt").write_text(C["title"] + "\n\n" + "\n\n".join(" ".join(l["say"] for l in s["lines"]) for s in TL["scenes"] if s["lines"]) + "\n", encoding="utf-8")
FAST = {"my": 17, "th": 17, "zh": 9, "ko": 12, "hi": 22, "ja": 99}.get(C.get("lang", "my"), 20)     # letters in a second that a grown-up can read (Netflix, Timed Text Style Guides; there is none for Burmese, so like Thai), children 3 to 4 less
for a, b, q in cues:
    if size(q) / (b - a) > FAST: print(f"look  too fast to read at {a:.1f} s: {size(q) / (b - a):.0f} letters a second, {FAST} are the limit: shorter text, or \"wait\" after the line")
assert all(a < b for a, b, _ in cues) and all(x[1] <= y[0] for x, y in zip(cues, cues[1:])); print(out.relative_to(R), len(cues), "subtitles, longest %.1f s, shortest %.1f s, most letters %d" % (max(b - a for a, b, _ in cues), min(b - a for a, b, _ in cues), max(size(q) for *_, q in cues)))
