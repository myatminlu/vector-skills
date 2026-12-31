"""The text for the page of the video: python tools/page.py -> out/description.txt, CREDITS.md      (tools/film.py finish does it)

script/page.md is the text; {{chapters}} becomes the times of the chapters from the present timeline (YouTube takes them only when the first is 00:00, there are three or more and none is shorter than 10 seconds, else it ignores all of them without a word: short ones are joined with the next), {{credits}} the names that licences ask for.
Every picture, piece of footage, sky and music that the film uses needs a line in assets/credits.json: {"assets/bg/bay.jpg": {"title", "author", "licence", "source", "name": true when the licence asks for the name}}.
Numbers that were made for this film (paths, outlines, tables) belong beside its scenes, film/scenes/NAME.json: they need no line. A .json below assets/ needs one, it can be the work of somebody else (a map, an animation).
Ends with 1 when the page has no text yet, and when one has none: a film with a picture of unknown origin must not be published.
"""
import json, pathlib, re, sys
R = pathlib.Path(__file__).resolve().parent.parent; TL = json.loads((R / "build/timeline.json").read_text("utf-8")); C = json.loads((R / "film.json").read_text("utf-8"))
def used():
    f = set()
    for n in (R / "build/parts").glob("*.json"): f |= set(json.loads(n.read_text("utf-8")).get("files", {}))
    clips = {f"footage: {json.loads(c.read_text('utf-8'))['file']}": 1 for c in (R / "build/clips").glob("*/clip.json") if not f or any(x.startswith(f"build/clips/{c.parent.name}/") for x in f)} if (R / "build/clips").exists() else {}
    p = R / "sound/plan.json"; own = json.loads(p.read_text("utf-8")).get("file") if p.exists() else None
    return {x for x in f if x.startswith("assets/") and not x.startswith(("assets/voice/", "assets/fonts/"))} | {c[9:] for c in clips} | ({own} if own else set()), {x for x in f if x.startswith("assets/fonts/")}
files, faces = used(); K = json.loads(p.read_text("utf-8")) if (p := R / "assets/credits.json").exists() else {}
def entry(f): return K.get(f) or next((v for k, v in K.items() if k.endswith("*") and f.startswith(k[:-1])), None)
nice = lambda e: re.sub(r"\.(jpe?g|png|webm|ogv|tiff?)$", "", str(e.get("title", "")).removeprefix("File:"), flags=re.I)
known = {f: e for f in sorted(files | faces) if (e := entry(f))}; lost = sorted((files | faces) - set(known)); names = {}
for e in known.values():
    if e.get("name"): names[f"{nice(e)} – {e.get('author', '?')}, {e.get('licence', '?')}, {e.get('changed', 'cropped, colours changed')}, {e.get('source', '')}"] = 1          # CC BY wants the name, the licence, the source, and that it was changed
at = lambda t: f"{int(t) // 60:02d}:{int(t) % 60:02d}"; ch = [(s["t0"], C["chapters"][s["id"]]) for s in TL["scenes"] if C.get("chapters", {}).get(s["id"])]
if ch and ch[0][0] > 0: ch.insert(0, (0, C.get("start", C["title"])))
keep = []
for t, n in ch:
    if not keep or t - keep[-1][0] >= 10: keep.append((t, n))
    elif keep[-1][0] == 0 and len(keep) == 1: pass                                                  # the first one stays at 00:00, the next is part of it
if len(keep) > 1 and TL["duration"] - keep[-1][0] < 10: keep.pop()
if ch and len(keep) < 3: print(f"no chapters in the description: YouTube needs three of 10 seconds or more, here are {len(keep)}")
ch = keep if len(keep) > 2 else []
p = R / "script/page.md"; text = (p.read_text("utf-8") if p.exists() else C["title"] + "\n\n{{chapters}}\n\n{{credits}}\n").replace("{{chapters}}", "\n".join(f"{at(t)} {n}" for t, n in ch)).replace("{{credits}}", "\n".join(names)); text = re.sub(r"\n{3,}", "\n\n", text); (R / "out").mkdir(exist_ok=True); (R / "out/description.txt").write_text(text.strip() + "\n", encoding="utf-8")
(R / "CREDITS.md").write_text(f"# {C['title']}\n\n| File | Title | By | Licence | Source |\n|---|---|---|---|---|\n" + "".join(f"| {f} | {nice(e)} | {e.get('author', '')} | {e.get('licence', '')} | {e.get('source', '')} |\n" for f, e in known.items()) + "\nMusic and effects without a line here were made by `sound/make.py`, everything else was drawn for this film.\n", encoding="utf-8")
print(f"out/description.txt: {len(ch)} chapters, {len(names)} names; {len(known)} files with a known licence")
own = "".join(l for l in (p.read_text("utf-8") if p.exists() else "").splitlines() if "{{" not in l).strip()
if not own: print("script/page.md has no text of its own yet: two or three sentences, sources, who speaks (AI voice?), hashtags")
if lost: print("NO LICENCE KNOWN, write it into assets/credits.json" + (" (data made for this film itself: move it to film/scenes/)" if any(f.endswith(".json") for f in lost) else "") + ":\n  " + "\n  ".join(lost))
sys.exit(1 if lost or not own else 0)
