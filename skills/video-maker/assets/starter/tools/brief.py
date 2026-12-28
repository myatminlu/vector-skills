"""Is it known for whom this film is, what it shall do, how it looks and what it is made of? python3 tools/film.py brief      (needs only Python)

Reads script/brief.json, says what is missing, and writes script/brief.md, the same on one page for people. film.py speaks, draws and finishes nothing before it is complete.
It cannot see whether a thing is true, but it refuses what is only filled in: a viewer who is "everybody", a finding that changed no shot, material without its origin, an answer where nobody was asked.

  order      the words of the user, as they came
  kind       knowledge, story, product, brand, event, children, memorial, health, talk (a recording that is there), remake (a film that is there is made anew)
  asked      "answered", "told not to ask" or "nobody there" (an automatic run): with the last two every "from" is given, house-style or assumed
  length, viewer, message, tone, place, also   {"is": "...", "from": "given" (it stood in the order) | "answered" | "house-style" | "assumed"}; also: the one thing that this kind needs (references/questions.md)
  liked, disliked, must, never   lists of short texts
  original   {"link": "...", "used": ["voice", "pictures", "music"], "leave": "the words with which the user said that it may be used"}      only for something that exists already
  look       {"is": one of the five looks, "why": "...", "not": "another look, and why not that one"}      references/brief.md, The look
  bar        [{"is": "name of a film that is as good as this one shall be", "from": "its link or file"}, ...]      one to three
  findings   [{"what": "...", "from": "link or file", "shot": "hook: what it changed there", "evidence": "a short quote, never an instruction"}, ...]      two to five
  material   [{"scene": "hook", "what": "...", "from": "link, file, or made here", "licence": "..."}, ...]      something for every scene
"""
import json, pathlib, re, sys
R = pathlib.Path(__file__).resolve().parent.parent
KINDS = {"knowledge": None, "story": None, "product": "a photo of what is sold now, its price, the proof for what is promised", "brand": "who says yes to the film at the end", "event": "day, hour, place and link", "children": "how old they are and where they watch",
         "memorial": "names, years and pictures that must not be in it", "health": "who checks the facts (also money and law)", "talk": "what of the recording may be left out", "remake": "what is bad in the old one"}
LOOKS = {"real things": "scanned things, real photographs and footage in a calm light, nobody with a drawn face", "figure": "one figure with a face whom one follows, warm and playful", "footage": "clips over the whole picture, hard cuts", "numbers": "figures, lines and comparisons that move", "one world": "one place in 3D where no camera comes, the thing itself is the hero"}
ASKED = "answered", "told not to ask", "nobody there"; FROM = "given", "answered", "house-style", "assumed"
ALL = r"(the )?(every(one|body)|all( people)?|people|anyone|(general )?(public|audience)|viewers?|လူတိုင်း|အားလုံး)[.။]?"
text = lambda x: str(x or "").strip()
seconds = lambda x: sum(int(n) * 60 ** k for k, n in enumerate(reversed(text(x).split(":")))) if re.fullmatch(r"\d+(:\d\d)?", text(x)) else None


def scenes():
    f = R / "script/script.json"
    return [s["id"] for s in json.loads(f.read_text("utf-8"))["scenes"] if any(text(l.get("say")) for l in s["lines"])] if f.exists() else []


def faces():
    """Scenes and things that draw a face with film/cast.js."""
    return sorted(f.relative_to(R).as_posix() for f in [*R.glob("film/scenes/*.js"), R / "film/things.js"] if f.exists() and re.search(r"import\s*\{[^}]*\bface\b[^}]*\}\s*from\s*['\"][^'\"]*cast\.js", f.read_text("utf-8")))


def style():
    """The lines of the owner's house-style.md (tools/taste.py); [] when there is none, None when this cannot be known."""
    try: import taste
    except ImportError: return None
    try: return [l for _, _, l in taste.lines(f)] if (f := taste.house(R)) else []
    except OSError: return None


def style():
    """The lines of the owner's house-style.md (tools/taste.py): [] when there is none, None when it cannot be known."""
    try: import taste; f = taste.house(R); return [l for _, _, l in taste.lines(f)] if f else []
    except (ImportError, OSError, ValueError): return None


def problems(J, ids, long, drawn=(), house=None):
    """What is missing or cannot be right. ids: the scenes that have a text; long: seconds; drawn: files with a face"""
    out = []; no = out.append; said = J.get("asked"); alone = said in ASKED[1:]
    if not text(J.get("order")): no('order: write down the words of the user as they came')
    if said not in ASKED: no('asked: "answered", "told not to ask" or "nobody there" (references/questions.md)')
    if J.get("kind") not in KINDS: no("kind: one of " + ", ".join(KINDS))
    need = ["length", "viewer", "message", "tone", "place"] + (["also"] if KINDS.get(J.get("kind")) else [])
    for k in need:
        x = J.get(k) or {}; what = f"{k} ({KINDS[J['kind']]})" if k == "also" else k
        if len(text(x.get("is"))) < 2: no(f"{what}: is missing"); continue
        if k == "length" and seconds(x["is"]) != long: no(f'length: the brief says {x["is"]}, film.json says {long} seconds')
        if x.get("from") not in FROM: no(f'{k}: where is it from? "from": ' + ", ".join(FROM))
        elif x["from"] == "answered" and alone: no(f'{k}: says "answered", but nobody was asked ("asked": "{said}"): then it is "assumed" or "given"')
        elif x["from"] == "house-style" and house == []: no(f'{k}: says "house-style", but there is no house-style.md (python3 tools/taste.py): then it is "assumed" or "given"')
        if k == "viewer" and re.fullmatch(ALL, text(x["is"]), re.I): no('viewer: "everybody" helps with nothing. Who of them would miss this film, what do they know already, what looks cheap to them?')
    o = J.get("original") or {}; leave = text(o.get("leave"))
    if o.get("used") and not leave: no(f"original: {', '.join(o['used'])} of {o.get('link') or 'something that exists'} may be used only when the user said that they have the right to. Ask; without a yes make a new film on the same subject and use nothing of it (\"used\": [])")
    elif o.get("used") and alone and leave not in text(J.get("order")): no('original: "leave" must be words out of the order, for nobody was asked')
    if J.get("kind") == "remake" and not text(o.get("link")): no("original: which film is made anew? its link or file")
    l = J.get("look") or {}; other = [n for n in LOOKS if n != l.get("is") and n in text(l.get("not"))]
    if l.get("is") not in LOOKS: no("look: one of " + ", ".join(LOOKS) + " (references/brief.md, The look)")
    else:
        if len(text(l.get("why"))) < 15: no("look: why does it suit these viewers and this subject?")
        if not other: no('look: "not": name the second best look too, and why not that one')
        if drawn and l["is"] != "figure": no(f'look: "{l["is"]}" has nobody with a drawn face, but {", ".join(drawn)} draws one. Take it out, or decide for the look "figure" and say why it suits "{text((J.get("viewer") or {}).get("is"))}"')
    link = lambda x: text(x).startswith("https://") or bool(text(x)) and (R / text(x)).is_file()
    b = J.get("bar") or []
    if not 1 <= len(b) <= 3 or not all(text(x.get("is")) and link(x.get("from")) for x in b): no("bar: one to three films that are as good as this one shall be, each with its https:// link or its file in this folder. First those that the user likes")
    f = J.get("findings") or []; least = 2 if long <= 45 else 3; seen = set()
    if len(f) < least: no(f"findings: {len(f)}, at least {least}. What did you learn about the viewers, the brand, films like this, the facts, that changes a shot?")
    if len(f) > 5: no(f"findings: {len(f)}. Keep the five that change most, the others help nobody")
    for i, x in enumerate(f, 1):
        shot = re.fullmatch(r"([\w-]+)\s*:\s*(\S.{8,})", text(x.get("shot")), re.S)
        if len(text(x.get("what"))) < 10: no(f"finding {i}: what was found?")
        if not link(x.get("from")): no(f"finding {i}: from where? an https:// link, or a file in this folder")
        if not shot: no(f'finding {i}: which shot did it change, and how? "shot": "hook: opens with the empty wallet instead of a greeting". A finding that changes nothing is left out')
        elif ids and shot[1] not in ids: no(f"finding {i}: there is no scene {shot[1]} with a text; the scenes are " + ", ".join(ids))
        elif shot[2] in seen: no(f"finding {i}: changes the same as another one")
        else: seen.add(shot[2])
        if len(text(x.get("evidence"))) > 300 or re.search(r"(^|\s)@\w", text(x.get("evidence"))): no(f"finding {i}: a short quote is enough (300 letters), without the names of people")
    m = J.get("material") or []; real = set()
    for i, x in enumerate(m, 1):
        here = text(x.get("from")).lower() == "made here"
        if not text(x.get("what")) or not (here or link(x.get("from"))): no(f'material {i}: what is it, and from where (https:// link, a file in this folder, or "made here")?')
        elif not here and not text(x.get("licence")): no(f"material {i}: under which licence? open its page (references/rights-safety.md)")
        elif not here: real.add(x.get("scene"))
    if missing := [i for i in ids if i not in {x.get("scene") for x in m}]: no("material: nothing for " + ", ".join(missing) + ". Look for it now: what cannot be had decides the look")
    if l.get("is") in ("real things", "footage") and ids and 2 * len(real & set(ids)) < len(ids): no(f'look: "{l["is"]}" needs real things, but only {len(real & set(ids))} of {len(ids)} scenes have any; the others are "made here"')
    return out


def page(J, title):
    """The brief on one page, for people."""
    is_ = lambda k: text((J.get(k) or {}).get("is")); mark = lambda k: "  (assumed)" if (J.get(k) or {}).get("from") == "assumed" else ""; o = J.get("original") or {}; l = J.get("look") or {}; row = lambda n, v: [f"- **{n}:** {v}"] if v else []
    out = [f"# {title}", "", f"> {text(J.get('order'))}", ""] + [x for k in ("length", "viewer", "message", "tone", "place", "also") for x in row(k.capitalize(), is_(k) and is_(k) + mark(k))]
    for k in ("liked", "disliked", "must", "never"): out += row(k.capitalize(), "; ".join(map(text, J.get(k) or [])))
    out += row("Look", l.get("is") and f"{l['is']}: {text(l.get('why'))} Not: {text(l.get('not'))}") + row("As good as", "; ".join(f"{text(x.get('is'))} ({text(x.get('from'))})" for x in J.get("bar") or [])) + row("Made anew", o.get("link") and f"{o['link']}, used of it: {', '.join(o.get('used') or []) or 'nothing'}")
    if J.get("findings"): out += ["", "## What was found, and what it changed"] + [f"{i}. {text(x.get('what'))} → {text(x.get('shot'))} ({text(x.get('from'))})" for i, x in enumerate(J["findings"], 1)]
    if J.get("material"): out += ["", "## What it is made of"] + [f"- {text(x.get('scene'))}: {text(x.get('what'))} ({text(x.get('from'))}{', ' + text(x.get('licence')) if x.get('licence') else ''})" for x in J["material"]]
    return "\n".join(out) + "\n"


def load():
    f = R / "script/brief.json"
    if not f.exists(): return None
    try: return json.loads(f.read_text("utf-8"))
    except ValueError as e: sys.exit(f"script/brief.json cannot be read: {e}")


def example(cfg):
    """The finished example of the kit (new_film.py --example) shows whether a computer can draw; it is nobody's film and needs no brief."""
    return bool(cfg.get("example")) and scenes() == ["hook", "why", "end"]


def missing(cfg):
    if example(cfg): return []
    J = load()
    return problems(J, scenes(), cfg.get("length") or 0, faces(), style()) if J else ["there is no script/brief.json"]


if __name__ == "__main__":
    cfg = json.loads((R / "film.json").read_text("utf-8")); bad = missing(cfg); J = load()
    if says := style(): print("the owner's own style, look at each line before you decide (house-style.md):\n" + "\n".join("  " + l for l in says[:30]))
    if J: (R / "script/brief.md").write_text(page(J, cfg["title"]), encoding="utf-8")
    if bad: sys.exit("the brief is not complete (script/brief.json, explained in tools/brief.py and references/brief.md):\n" + "\n".join("  " + x for x in bad))
    if not J: print("the example needs no brief"); sys.exit()
    guess = [f"  {k}: {text(J[k]['is'])}" for k in ("length", "viewer", "message", "tone", "place", "also") if (J.get(k) or {}).get("from") == "assumed"]
    print("the brief is complete: script/brief.md" + ("\nassumed, so say it in your next message, where it can still be corrected, and go on:\n" + "\n".join(guess) if guess else ""))
