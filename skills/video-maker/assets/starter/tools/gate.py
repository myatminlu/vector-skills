"""Is the opening good enough that the rest is worth drawing? python3 tools/film.py gate      (needs only Python; film.py takes the pictures)

A film whose look does not suit its viewers can be seen after ten seconds. So the scenes that hold the first ten seconds are made alone, and somebody who did not build them compares them
with good films (the "bar" of script/brief.json) without knowing which is which. Until they have passed, film.py draws nothing else: no other scene, no film. references/brief.md, The gate.

  film.py gate                  takes the pictures and mixes them: build/gate/round-1. Somebody else looks and writes answer.json there. Then the same command again: it counts, and says passed or what is weak
  film.py gate --same "WHAT"    a small correction after it had passed: what was changed
  film.py gate --go "WORDS"     the user has seen the pictures and wants it so: their words. Where nobody can be asked: after two rounds that were not passed, what stays weak

Pictures of the good films: build/bar/NAME/1.png, 2.png ... four or more from the first seconds of each, photographed from the screen, only to compare; they never go into the film.
script/gate.json keeps every round.
"""
import hashlib, json, pathlib, random, re
import brief as B
R = B.R; F = R / "script/gate.json"; POINTS = {"fits": "would these viewers take it seriously and feel meant?", "made": "is it the work of people who can do this?", "clear": "does one know after three seconds what it is about?", "on": "would they go on watching?"}
BY = "another agent", "another session", "a person", "the user", "myself"; FIRST, PICTURES = 10, 8
load = lambda: json.loads(F.read_text("utf-8")) if F.exists() else {"rounds": []}
def save(G): F.write_text(json.dumps(G, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
def folder(n): return R / f"build/gate/round-{n}"
def sha(x): return hashlib.sha1(json.dumps(x, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]
class No(Exception): pass


def opening():
    """The scenes that hold the first ten seconds."""
    f = R / "build/timeline.json"; out = []
    if not f.exists(): return B.scenes()[:1]
    for s in json.loads(f.read_text("utf-8"))["scenes"]:
        out.append(s["id"])
        if s["t1"] >= FIRST: break
    return out


def state(ids):
    """What the judgement was about. Not things.js: it grows with every later scene."""
    text = {s["id"]: [l.get("say") for l in s["lines"]] + [l.get("show") for l in s["lines"]] for s in json.loads((R / "script/script.json").read_text("utf-8"))["scenes"]}; cfg = json.loads((R / "film.json").read_text("utf-8")); J = B.load() or {}; code = lambda i: f.read_text("utf-8") if (f := R / f"film/scenes/{i}.js").exists() else ""
    return {"scenes": ids, "opening": sha([[i, text.get(i), code(i)] for i in ids] + [cfg.get(k) for k in ("size", "font", "colors", "words")]), "brief": sha([(J.get("look") or {}).get("is"), (J.get("viewer") or {}).get("is")])}


def missing(cfg):
    """Why the rest may not be drawn yet, None when it may."""
    if B.example(cfg): return None
    G = load(); p = G.get("fits")
    if not p:
        if w := G.get("waiting"): return f"round {w['round']} waits for somebody who did not build it: {folder(w['round']).relative_to(R)}/READ.md"
        if G["rounds"]: r = G["rounds"][-1]; return f"round {r['round']} was not passed: " + "; ".join(r["why"])
        return "nobody has looked at the opening yet"
    now = state(p["scenes"])
    if now["brief"] != p["brief"]: return "the look or the viewers in the brief are others than those it was judged for: a new round"
    if now["opening"] != p["opening"]: return 'the opening has changed since it passed: python3 tools/film.py gate --same "what was changed" when it was small, else a new round'


def how(cfg):
    """One line for the end: how the opening passed, and True when the person who gets the film should hear of it."""
    p = load().get("fits")
    if B.example(cfg) or not p: return None
    n = len(p.get("since", [])); return p["how"] + (f"; changed {n} times since" if n else ""), p["weak"] or n > 3


def ready(look, used):
    """Before anybody is asked: a look of real things without real things is a film of plain models."""
    real = sorted({re.sub(r"_[bp]$", "", str(pathlib.Path(f).with_suffix(""))) if not f.startswith("build/clips/") else "/".join(f.split("/")[:3]) for f in used if re.match(r"assets/(?!hdri/|sky/|tex/|fonts?/|voice/|models/.+\.(jpe?g|png|webp|bin)$).+\.(jpe?g|png|webp|avif|gltf|glb)$|build/clips/", f, re.I)})
    if look in ("real things", "footage") and len(real) < 2: raise No(f'the look is "{look}", but the opening shows {len(real)} real things ({", ".join(real) or "no photo, no scanned thing, no clip"}). Bring them in first, or choose another look in script/brief.json')
    return real


def begin(films, extra):
    """films: names, ours is "ours". Gives letters and numbers; the numbers stand only in the pictures, so whoever answers has looked."""
    G = load(); n = len(G["rounds"]) + 1; names = list(films); random.SystemRandom().shuffle(names); key = dict(zip("ABCD", names)); codes = {k: str(random.SystemRandom().randint(1000, 9999)) for k in key}
    G["waiting"] = {"round": n, "key": key, "codes": {k: sha([n, k, c]) for k, c in codes.items()}, **extra}; save(G); return n, key, codes


def paper(n, letters):
    J = B.load(); is_ = lambda k: B.text((J.get(k) or {}).get("is")); f = folder(n) / "READ.md"; one = {**{k: 0 for k in POINTS}, "cheap": "no", "weakest": "picture 3: what is weak there"}
    f.write_text(f"""# Which of these openings would you go on watching?

Each picture file ({", ".join(x + ".jpg" for x in letters)}) shows the beginning of one film, {PICTURES} moments from left to right, row by row. You do not know who made which, and nobody wants to hear something nice. Look at nothing but the files in this folder. Another shape of the picture, another language, the quality of the photographs from the screen mean nothing. The films may be about different subjects: judge how each one treats its own.

- **Who watches:** {is_('viewer')}
- **What they shall take away:** {is_('message')}
- **Tone:** {is_('tone')}
- **Where:** {is_('place')}

Look as this person, not as yourself. For each film 1 to 10 points; 5 is what one sees everywhere, 8 is what one would pass on:
""" + "\n".join(f"- `{k}`: {v}" for k, v in POINTS.items()) + f"""
- `cheap`: "no", or what looks childish, cheap or made by a computer to *this* person, and in which picture
- `weakest`: the weakest picture and why
- `code`: the number with # that stands in one of the pictures

Write `answer.json` into this folder, for {" and ".join(letters)}, and nothing else. `by`: one of {", ".join(BY)}.

```json
{json.dumps({"by": BY[0], "films": {letters[0]: {"code": "0000", **one}}}, ensure_ascii=False, indent=1)}
```
""", encoding="utf-8"); return f


def judge():
    """Reads the answer of the round that waits. Returns (passed?, lines to print)."""
    G = load(); w = G["waiting"]; f = folder(w["round"]) / "answer.json"
    try: A = json.loads(f.read_text("utf-8")); films = A["films"]; films.items()
    except (ValueError, KeyError, AttributeError, TypeError): raise No(f"{f.relative_to(R)} cannot be read; READ.md beside it shows how it has to look")
    bad = [] if A.get("by") in BY else ["by: " + ", ".join(BY)]
    for k in w["key"]:
        x = films.get(k) or {}
        if sha([w["round"], k, B.text(x.get("code")).lstrip("#")]) != w["codes"][k]: bad.append(f"{k}: this is not the number that stands in the picture. Has somebody looked at it?")
        bad += [f"{k}: {p} from 1 to 10" for p in POINTS if not isinstance(x.get(p), (int, float)) or isinstance(x.get(p), bool) or not 1 <= x[p] <= 10] + [f"{k}: {p} is missing" for p in ("cheap", "weakest") if not B.text(x.get(p))]
    if bad: raise No(f"{f.relative_to(R)} does not count:\n  " + "\n  ".join(bad))
    mean = lambda x: sum(x[p] for p in POINTS) / len(POINTS); ours = next(films[k] for k, n in w["key"].items() if n == "ours"); bar = [mean(films[k]) for k, n in w["key"].items() if n != "ours"]; low = min(ours[p] for p in POINTS); me = mean(ours); alone = A["by"] == "myself"; why = []
    if not re.fullmatch(r"(no|none|nothing)\.?", B.text(ours["cheap"]), re.I): why.append("looks cheap: " + B.text(ours["cheap"]))
    if ours["fits"] < 7: why.append(f"does not suit the viewers ({ours['fits']} of 10)")
    if bar and me < sum(bar) / len(bar) - 1.5: why.append(f"{me:.1f} points, the good films {sum(bar) / len(bar):.1f}: too far behind")
    need = 8 if alone else 7 if not bar else 6
    if low < need: why.append(", ".join(f"{p} {ours[p]}" for p in POINTS if ours[p] < need) + f": below {need}" + (" (judged by its builder)" if alone else " (no good film beside it)" if not bar else ""))
    if why: why.append("weakest: " + B.text(ours["weakest"]))
    G["rounds"].append({"round": w["round"], "by": A["by"], "opening": w["opening"], "points": round(me, 2), "bar": [round(x, 2) for x in bar], "films": films, "key": w["key"], "passed": not why, "why": why}); del G["waiting"]; G.pop("fits", None)
    if not why: G["fits"] = {k: w[k] for k in ("scenes", "opening", "brief")} | {"how": f"the opening passed in round {w['round']}, judged by {'its builder' if alone else A['by']}: {me:.1f} points" + (f", the good films {sum(bar) / len(bar):.1f}" if bar else ", without a good film beside it"), "weak": alone}
    save(G); return not why, why


def same(what):
    G = load(); p = G.get("fits"); now = p and state(p["scenes"])
    if not p: raise No("it has not passed yet, so there is nothing to keep: python3 tools/film.py gate")
    if now["brief"] != p["brief"]: raise No("the look or the viewers are others now, that is no small correction: a new round")
    if len(B.text(what)) < 8: raise No('say what was changed: --same "the words of the second line stand lower"')
    p["opening"] = now["opening"]; p.setdefault("since", []).append(B.text(what)); save(G)


def go(words):
    G = load(); J = B.load() or {}; asked = J.get("asked") == "answered"; lost = [r for r in G["rounds"] if not r["passed"]]
    if len(B.text(words)) < 4: raise No("--go wants their words" if asked else "--go wants what stays weak, in one sentence")
    if asked and not G["rounds"] and "waiting" not in G: raise No("the user has to see it first: python3 tools/film.py gate makes the pictures")
    if not asked and len({r["opening"] for r in lost}) < 2: raise No(f"nobody can be asked, so two different openings have to be tried first ({len({r['opening'] for r in lost})} so far). Throw the weak shot away and make another one, do not mend it")
    now = state(opening())
    if asked and now["opening"] not in {G.get("waiting", {}).get("opening"), *(r["opening"] for r in G["rounds"])}: raise No("this opening is another one than the one in the pictures: python3 tools/film.py gate, and show them these")
    G.pop("waiting", None); G["fits"] = now | {"how": ("the user saw the opening and said: " if asked else "nobody could be asked and two openings did not pass; still weak: ") + B.text(words), "weak": not asked}; save(G)
