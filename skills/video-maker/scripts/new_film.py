"""Makes the folder of a new film: python3 new_film.py FOLDER --length 1:30 [--name ice] [--title "..."] [--lang en] [--size 1080x1920] [--style paper] [--example]

--length is what was agreed with the user (90, 1:30): ask first and recommend one, references/questions.md says how, also what to do when nobody can answer. film.py compares the film with it.
--lang: the language that is spoken (my, en, th, de ...). Without it the letters of the title tell it. Fonts of that script come with `setup`.
--style: how it looks, one of the twelve in assets/starter/styles (references/styles.md): its font and colours. `film.py style NAME` does the same later.
A clean film: engine, tools, an empty script. The finished example ("why does ice float", 26 seconds) lies in FOLDER/example to read: script.json, things.js and the scenes.
--example makes the example itself a film that can be drawn at once: to see whether this computer can do it, and what comes out (python3 tools/film.py all).
The folder must be new or empty: nothing is overwritten.
"""
import argparse, json, pathlib, re, shutil, sys
put = lambda f, text: f.write_text(text, encoding="utf-8", newline="\n")
HERE = pathlib.Path(__file__).resolve().parent; START = HERE.parent / "assets/starter"
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("folder"); p.add_argument("--length"); p.add_argument("--name"); p.add_argument("--title"); p.add_argument("--lang"); p.add_argument("--size", default="1080x1920"); p.add_argument("--style"); p.add_argument("--example", action="store_true"); a = p.parse_args()
D = pathlib.Path(a.folder).expanduser().resolve()
if D.exists() and any(D.iterdir()): sys.exit(f"{D} is not empty, take a new folder")
if not re.fullmatch(r"\d+x\d+", a.size) or any(int(x) % 2 for x in a.size.split("x")): sys.exit("the size: 1080x1920, 1920x1080, 1080x1080 or 1080x1350, even numbers")
long = 0; STYLES = json.loads((START / "styles/styles.json").read_text(encoding="utf-8"))
if a.style and a.style not in STYLES: sys.exit("--style: one of " + ", ".join(STYLES) + "; their pictures lie in " + str(START / "styles"))
if not a.example:
    if not a.length: sys.exit("how long shall the film be? Ask the user, with a recommendation (references/questions.md; nobody there: take what you would recommend), then: --length 1:30")
    if not re.fullmatch(r"\d+(:[0-5]\d)?", a.length) or not 5 <= (long := sum(int(x) * 60 ** k for k, x in enumerate(reversed(a.length.split(":"))))) <= 3600: sys.exit("--length: seconds or minutes:seconds, 90 or 1:30, from 5 seconds to an hour")
NOTO = {"my": "Myanmar", "th": "Thai", "hi": "Devanagari", "ne": "Devanagari", "mr": "Devanagari", "km": "Khmer", "lo": "Lao", "ar": "Arabic", "fa": "Arabic", "ur": "Arabic", "bn": "Bengali", "ta": "Tamil", "he": "Hebrew", "ja": "JP", "ko": "KR", "zh": "SC"}
SIGNS = (("my", "\u1000-\u109f"), ("th", "\u0e00-\u0e7f"), ("hi", "\u0900-\u097f"), ("km", "\u1780-\u17ff"), ("lo", "\u0e80-\u0eff"), ("ar", "\u0600-\u06ff"), ("bn", "\u0980-\u09ff"), ("ta", "\u0b80-\u0bff"), ("he", "\u0590-\u05ff"), ("ja", "\u3040-\u30ff"), ("ko", "\uac00-\ud7af"), ("zh", "\u4e00-\u9fff"))
lang = (a.lang or next((l for l, x in SIGNS if re.search(f"[{x}]", a.title or "")), "my" if a.example else "en")).lower()
if not re.fullmatch(r"[a-z]{2,3}(-[a-z0-9]{2,8})?", lang): sys.exit("--lang: a short name of a language like my, en, th")
def fonts(lang):
    """Noto (SIL Open Font License): the script of the language, and Latin beside it."""
    get = lambda n, axes: (f"assets/fonts/NotoSans{n}.ttf", f"https://raw.githubusercontent.com/google/fonts/main/ofl/notosans{n.lower()}/NotoSans{n}%5B{axes}%5D.ttf"); latin = get("", "wdth%2Cwght"); n = NOTO.get(lang[:2])
    if not n: return {"files": {"100 900": latin[0]}, "get": dict([latin])}
    own = get(n, "wght" if n in ("JP", "KR", "SC") else "wdth%2Cwght"); return {"files": {"100 900": own[0]}, "latin": {"100 900": latin[0]}, "get": dict([own, latin])}
name = a.name or re.sub(r"[^a-z0-9]+", "-", D.name.lower()).strip("-")
if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", name): sys.exit("--name: small letters, digits and - only, it becomes the name of the files")
shutil.copytree(START, D, dirs_exist_ok=True, ignore=shutil.ignore_patterns("node_modules", "__pycache__", "build", ".venv", "out", ".DS_Store"))
for f in ("env.py", "edit.py", "sheets.py", "find.py", "taste.py", "video_check.py"): shutil.copy(HERE / f, D / "tools" / f)
f = D / "film.json"; j = json.loads(f.read_text(encoding="utf-8")); j |= {"size": [int(x) for x in a.size.split("x")], "lang": lang, "font": fonts(lang)}
BRIEF = {"order": "", "kind": "", "asked": "", "form": "full", **{k: {"is": "", "from": ""} for k in ("length", "viewer", "message", "tone", "place", "voice", "music", "words", "also")}, "film": [], "liked": [], "disliked": [], "must": [], "never": [], "original": {"link": "", "used": [], "leave": ""}, "look": {"is": "", "style": "", "why": "", "not": "", "from": ""}, "bar": [], "findings": [], "material": []}
if a.example: j |= {"example": True} | {k: v for k, v in (("name", a.name), ("title", a.title)) if v}
else:
    BRIEF["length"]["is"] = a.length; put(D / "script/brief.json", json.dumps(BRIEF, ensure_ascii=False, indent=1) + "\n")
    j["rooms"] = []; X = D / "example"; X.mkdir(); [shutil.move(str(D / x), X / pathlib.Path(x).name) for x in ("script/script.json", "script/facts.md", "script/page.md", "film/things.js", "film/chilli.js", "film/opening.js", "film/outro.js", "film/real_things.js", *(f"film/scenes/{s}.js" for s in ("hook", "why", "end", "cover")))]; s = json.loads((X / "script.json").read_text(encoding="utf-8")); j |= {"name": name, "title": a.title or name, "length": long, "chapters": {}}
    put(D / "script/script.json", json.dumps({"voice": {k: v for k, v in s["voice"].items() if k not in ("agreed", "style")} | {"engine": "gemini", "style": ""}, "read": {}, "private": {}, "scenes": [{"id": "hook", "lines": [{"say": "", "show": ""}]}]}, ensure_ascii=False, indent=1) + "\n"); put(D / "script/facts.md", "# Facts (each one with a source that was opened, before the script is written)\n\n| What the film says | Source | Note |\n|---|---|---|\n"); put(D / "script/page.md", "{{chapters}}\n\n{{credits}}\n")
    put(D / "film/things.js", "// The things of this film that more than one scene shows. They belong here and not into a scene: tools/parts.py then knows that a change makes all those scenes old. See example/things.js, and example/chilli.js for something that grows, example/opening.js for the first 25 seconds and example/outro.js for the end, both from real photos, example/real_things.js for a film of real things\nimport * as THREE from 'three';\nimport { Place, mat, mesh } from './set.js';\n")
put(f, json.dumps(j, ensure_ascii=False, indent=1) + "\n"); r = D / "README.md"; put(r, r.read_text(encoding="utf-8").replace("{{title}}", j["title"]).replace("{{name}}", j["name"]).replace("{{size}}", a.size))
if a.style: sys.dont_write_bytecode = True; sys.path.insert(0, str(D / "tools")); import style; style.apply(D, a.style)
print(f"{D}\nlanguage: {lang}" + ("" if a.lang or a.example else " (from the title; another one: \"lang\" in film.json, or --lang)") + "\nnext: cd there, python3 tools/film.py doctor, python3 tools/film.py setup" + ("" if a.example else "\nfirst script/brief.json (tools/brief.py explains it; nothing is spoken or drawn before it is complete), how it looks: python3 tools/film.py style, then look at example/ and styles/ for how scenes are written; film.json (colours, chapters, rooms), script/facts.md, script/script.json, film/scenes/<id>.js, film/scenes/cover.js, script/page.md"))
