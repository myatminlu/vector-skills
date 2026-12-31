"""How the film looks, twelve ways: python3 tools/film.py style                 lists them; styles/NAME.jpg shows each one, always the same thing and the same sentence

  python3 tools/film.py style paper             its font and its colours into film.json, its name into script/brief.json; then `setup` fetches the font
  python3 tools/film.py style paper font        only the font, when the colours are those of a brand (or: style paper colours)
styles/paper.js is the scene of that picture, 4 seconds to read or to begin with: it belongs into film/scenes/. References/styles.md has the recipe: light, words, movement, cuts, sound.
"""
import json, pathlib, sys
R = pathlib.Path(__file__).resolve().parent.parent
def styles(root=R): return json.loads((root / "styles/styles.json").read_text("utf-8"))
def put(f, j): f.write_text(json.dumps(j, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def apply(root, name, what=("font", "colours")):
    """The font of a style has Latin letters only: beside a font of another script it takes the place of its Latin partner."""
    S = styles(root)[name]; f = root / "film.json"; C = json.loads(f.read_text("utf-8")); old = C.get("font") or {}
    if "font" in what and old.get("latin"): keep = {k: v for k, v in (old.get("get") or {}).items() if k in old["files"].values()}; C["font"] = {**old, "latin": S["font"]["files"], "get": keep | S["font"]["get"]}
    elif "font" in what: C["font"] = {**{k: v for k, v in old.items() if k in ("system", "sample")}, **S["font"]}
    if "colours" in what: C["colors"] = {**(C.get("colors") or {}), **S["colors"]}; C["colors"].pop("bright", None)
    put(f, C); b = root / "script/brief.json"
    if b.exists(): J = json.loads(b.read_text("utf-8")); J["look"] = {**(J.get("look") or {}), "is": S["look"], "style": name}; put(b, J)
    return S


def main(a):
    S = styles()
    if not a: print("\n".join(f"{k:7} {v['en']['name']}: {v['en']['line']}\n        good for {v['good']}\n        not for {v['bad']}" for k, v in S.items()) + "\npictures: styles/*.jpg"); return
    if a[0] not in S: sys.exit(f"{a[0]}: one of " + ", ".join(S))
    if bad := [x for x in a[1:] if x not in ("font", "colours", "colors")]: sys.exit(f"{bad[0]}: font or colours")
    s = apply(R, a[0], tuple("colours" if x == "colors" else x for x in a[1:]) or ("font", "colours")); t = s.get("treat")
    print(f"{a[0]}: {s['en']['line']}. film.json has it, `python3 tools/film.py setup` fetches the font" + (f"; photos: python3 tools/film.py photo NAME FILE, then treat NAME {t}" if t else "") + f". A scene to begin with: styles/{a[0]}.js")


if __name__ == "__main__": main(sys.argv[1:])
