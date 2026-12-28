"""Is it known for whom this film is, what it shall do, how it looks and what it is made of? python3 tools/film.py brief      (needs only Python)

Reads script/brief.json, says what is missing, and writes script/brief.md, the same on one page for people. film.py speaks, draws and finishes nothing before it is complete.
It cannot see whether a thing is true, but it refuses what is only filled in: a viewer who is "everybody", a finding that changed no shot, material without its origin, an answer where nobody was asked.

  order      the words of the user, as they came
  kind       knowledge, story, product, brand, event, children, memorial, celebration (wedding, birthday, anniversary), health, howto, talk (a recording that is there), remake (a film that is there is made anew)
  asked      "answered", "told not to ask" or "nobody there" (an automatic run): with the last two every "from" is given, house-style or assumed
  form       "full" (all questions, usual), "short" or "one": which questions were asked. Less than full only when the user or their house-style.md wants it
  length, viewer, message, tone, place, voice, music, words, also   {"is": "...", "from": "given" (it stood in the order) | "answered" | "recommended" (it was offered in the questions, and they left it) | "house-style" | "assumed" (nobody was asked)}. What the form asks is never "assumed" when somebody was there. scripts/ask.py of the skill asks all of it and fills this in; also: the one thing that this kind needs (references/questions.md). A price, a day, a proof is never assumed: "is": "left out: ..."
  language, colours, account, have, see, by, cost   the same pair, when it was asked: languages, colours, the account for the voice, what is there already, what they want to see before the end, by when, what it may cost
  film       list: the questions that only this film has, each with its answer ("Hot or iced? iced"). Each one is seen in the film
  liked, disliked, must, never   lists of short texts
  original   {"link": "...", "used": ["voice", "pictures", "music"], "leave": "the words with which the user said that it may be used"}      only for something that exists already
  look       {"is": what carries the pictures, one of the seven looks, "style": how it is done, one of the twelve of `film.py style` or "own: ..." in your words, "why": "...", "not": "another look, and why not that one", "from": what tells you that these viewers like it: "given", "answered", "recommended", "house-style", "finding 2", or "assumed"; "with": a second style, "wish": what they added in their words}      references/brief.md, The look
  bar        [{"is": "name of a film that is as good as this one shall be", "from": "its link or file"}, ...]      one to three
  findings   [{"what": "...", "from": "link or file", "shot": "hook: what it changed there"}, ...]      two to five
  material   [{"scene": "hook", "what": "...", "from": "link, file, or made here", "licence": "..."}, ...]      something for every scene
  internet   "none" only where nothing can be looked up: then "from" may be "own knowledge", and the user hears of it
"""
import json, pathlib, re, sys
R = pathlib.Path(__file__).resolve().parent.parent
KINDS = {"knowledge": None, "story": None, "howto": None, "product": "a photo of what is sold now, its price, the proof for what is promised", "brand": "who says yes to the film at the end", "event": "day, hour, place and link", "children": "how old they are and where they watch",
         "memorial": "names, years and pictures that must not be in it", "celebration": "names and dates, spelled as they shall stand there", "health": "who checks the facts (also money and law)", "talk": "what of the recording may be left out", "remake": "what is bad in the old one"}
LOOKS = {"real things": "scanned things, real photographs and footage in a calm light, nobody with a drawn face", "figure": "one figure with a face whom one follows, warm and playful", "footage": "clips over the whole picture, hard cuts", "numbers": "figures, lines and comparisons that move", "one world": "one place in 3D where no camera comes, the thing itself is the hero",
         "drawn": "pen, blueprint or paint: drawings that all come from one hand", "words": "giant letters on flat colour, one thing between them"}
ASKED = "answered", "told not to ask", "nobody there"; FROM = "given", "answered", "recommended", "house-style", "assumed"
PAIRS = "length", "viewer", "message", "tone", "place", "voice", "language", "music", "words", "colours", "account", "have", "see", "by", "cost", "also"
NEED = "length", "viewer", "message", "tone", "place", "voice", "music", "words"; FORMS = {"one": (), "short": NEED[:6], "full": NEED}      # what each form of the questions asks, beside the style
ALL = r"(the )?(every(one|body)|all( people)?|people|anyone|(general )?(public|audience)|viewers?|လူတိုင်း|အားလုံး)[.။]?"
CHILD = r"\bchild(ren)?\b|\bkids?\b|toddler|\bpupils?\b|\bfamil(y|ies)\b(?![ -](business|firm|compan|own|office|run|led))|ကလေး|မိသားစု(?!ပိုင်|စီးပွား|လုပ်ငန်း)|ကျောင်းသား"; CUTE = r"cartoon|childish|cute|mascot|\bfac(e|es)\b|figure|character|doll|puppet|toy|animat|ကာတွန်း|ကလေးဆန်|ရုပ်သေး|အရုပ်|မျက်နှာ"
MINE = r"\b(my|mine|our|ours|own|owner|rights?|permission|permitted|allowed|may use|licen[cs]ed?|cc0|cc by|public domain)\b|ကိုယ်ပိုင်|ကိုယ်တိုင်|ငါ|ကျွန်|ခွင့်|ပိုင်"; NEVER = "product", "event", "health", "memorial", "celebration"
KIT = {"film", "main", "engine", "stage", "kit", "looks", "cast", "real", "set", "light", "model", "gate", "util", "clock", "config"}
text = lambda x: str(x or "").strip()
bare = lambda code: re.sub(r"(?m)(?<![:'\"`\\])//.*$", "", re.sub(r"/\*.*?\*/", "", code, flags=re.S))      # without its comments
seconds = lambda x: sum(int(n) * 60 ** k for k, n in enumerate(reversed(text(x).split(":")))) if re.fullmatch(r"\d+(:\d\d)?", text(x)) else None


def scenes():
    f = R / "script/script.json"
    return [s["id"] for s in json.loads(f.read_text("utf-8"))["scenes"] if any(text(l.get("say")) for l in s["lines"])] if f.exists() else []


def faces():
    """Files of this film that draw a face with film/cast.js."""
    def one(code): many = re.search(r"import\s*\*\s*as\s+(\w+)\s+from\s*['\"][^'\"]*cast\.js", code); return re.search(r"import\s*\{[^}]*\bface\b[^}]*\}\s*from\s*['\"][^'\"]*cast\.js", code) or many and re.search(rf"\b{many[1]}\.face\b", code)
    return sorted(f.relative_to(R).as_posix() for f in [*R.glob("film/scenes/*.js"), *(f for f in R.glob("film/*.js") if f.stem not in KIT)] if one(bare(f.read_text("utf-8"))))


def recorded():
    """Is the voice one finished recording (film.py recording)?"""
    f = R / "script/script.json"; return f.exists() and (json.loads(f.read_text("utf-8")).get("voice") or {}).get("engine") == "recording"


def style():
    """The lines of the owner's house-style.md (tools/taste.py): [] when there is none, None when it cannot be known."""
    try: import taste; f = taste.house(R); return [(part + ": " if part in taste.PARTS else "") + l.lstrip("-* ") for _, part, l in taste.lines(f)] if f else []
    except (ImportError, OSError, ValueError): return None


def styles():
    """The twelve styles (styles/styles.json): {} when the film is older than they are."""
    f = R / "styles/styles.json"; return json.loads(f.read_text("utf-8")) if f.exists() else {}


def again(J):
    """The last films in the folder beside this one, when they look the same: three in a row, and people think they have seen this one."""
    mine = text((J.get("look") or {}).get("style")); out = []; near = sorted((f for f in R.parent.glob("*/script/brief.json") if f.parent.parent != R), key=lambda f: -f.stat().st_mtime)[:3]
    for f in near:
        try: out += [f.parent.parent.name] if text((json.loads(f.read_text("utf-8")).get("look") or {}).get("style")) == mine else []
        except (ValueError, OSError, AttributeError): pass
    return out if mine else []


def problems(J, ids, long, drawn=(), house=None, recording=False):
    """What is missing or cannot be right. ids: the scenes that have a text; long: seconds; drawn: files with a face; house: lines of house-style.md; recording: the voice is one that exists"""
    out = list(J.get("wrong") or []); no = out.append; said = J.get("asked"); alone = said in ASKED[1:]
    if not text(J.get("order")): no('order: write down the words of the user as they came')
    if said not in ASKED: no('asked: "answered", "told not to ask" or "nobody there" (references/questions.md)')
    if J.get("kind") not in KINDS: no("kind: one of " + ", ".join(KINDS))
    form = J.get("form") or "full"
    if form not in FORMS: no("form: " + ", ".join(FORMS) + " (which questions were asked: references/questions.md)")
    need = [*NEED] + (["also"] if KINDS.get(J.get("kind")) else [])
    for k in need:
        x = J.get(k) or {}; what = f"{k} ({KINDS[J['kind']]})" if k == "also" else k
        if len(text(x.get("is"))) < 2: no(f"{what}: is missing"); continue
        if k == "length" and seconds(x["is"]) != long: no(f'length: the brief says {x["is"]}, film.json says {long} seconds')
        if text(x["is"]).endswith("..."): no(f'{k}: is not finished: {text(x["is"])}'); continue
        if x.get("from") not in FROM: no(f'{k}: where is it from? "from": ' + ", ".join(FROM))
        elif x["from"] == "assumed" and said == "answered" and k in FORMS.get(form, ()): no(f'{k}: is only assumed, but the user was there. Ask everything at once (scripts/ask.py of the skill, references/questions.md): then it is "answered", or "recommended" when they left what you offered')
        elif x["from"] in ("answered", "recommended") and alone: no(f'{k}: says "{x["from"]}", but nobody was asked ("asked": "{said}"): then it is "assumed" or "given"')
        elif x["from"] == "house-style" and house == []: no(f'{k}: says "house-style", but there is no house-style.md (python3 tools/taste.py): then it is "assumed" or "given"')
        if k == "also" and J["kind"] in NEVER and x.get("from") == "assumed" and not re.match(r"left out\b", text(x["is"]), re.I): no(f'{what}: this is never assumed, a wrong one harms the user. Nobody can tell you? Make the film without it and write "is": "left out: the price"')
        if k == "viewer" and re.fullmatch(ALL, text(x["is"]), re.I): no('viewer: "everybody" helps with nothing. Who of them would miss this film, what do they know already, what looks cheap to them?')
    if said == "answered" and form == "full" and not [x for x in J.get("film") or [] if text(x)]: no('film: nothing was asked that only this film has. Two to six questions of this subject, each changes something in the film (`extra` in the plan of scripts/ask.py), with their answers: ["Hot or iced? iced", ...]')
    o = J.get("original") or {}; leave = text(o.get("leave"))
    if o.get("used") and not leave: no(f"original: {', '.join(o['used'])} of {o.get('link') or 'something that exists'} may be used only when the user said that they have the right to. Ask; without a yes make a new film on the same subject and use nothing of it (\"used\": [])")
    elif o.get("used") and alone and leave not in text(J.get("order")): no('original: "leave" must be words out of the order, for nobody was asked')
    elif o.get("used") and (len(leave) < 8 or leave in text(o.get("link")) or re.search(r"[a-z\u1000-\u109f]", leave.lower()) and not re.search(MINE, leave, re.I)): no(f'original: "{leave}" does not say that they may use it. The words of the user, for instance "it is my own film"; without such words use nothing of it ("used": [])')
    if recording and "voice" not in (o.get("used") or []): no('original: the voice of this film is a recording that exists. Whose is it? "link": the file, "used": ["voice"], "leave": the words with which the user said that it may be used')
    if J.get("kind") == "remake" and not text(o.get("link")): no("original: which film is made anew? its link or file")
    l = J.get("look") or {}; other = [n for n in LOOKS if n != l.get("is") and n in text(l.get("not"))]
    if l.get("is") not in LOOKS: no("look: one of " + ", ".join(LOOKS) + " (references/brief.md, The look)")
    else:
        T, st = styles(), text(l.get("style")); own = re.match(r"own:\s*\S.{11,}", st, re.I)
        if T and not own and st not in T: no('look: "style": one of ' + ", ".join(T) + ' (python3 tools/film.py style shows them), or "own: ..." with what it looks like')
        elif st in T and T[st]["look"] != l["is"] and not (st in ("paper", "print") and l["is"] == "footage"): no(f'look: the style "{st}" is made of "{T[st]["look"]}", the brief says "{l["is"]}"')
        if len(text(l.get("why"))) < 15: no("look: why does it suit these viewers and this subject?")
        if not other: no('look: "not": name the second best look too, and why not that one')
        why, n = text(l.get("from")), re.fullmatch(r"finding (\d)", text(l.get("from"))); who = text((J.get("viewer") or {}).get("is")); hate = [x for k in ("disliked", "never") for x in J.get(k) or [] if re.search(CUTE, text(x), re.I)]
        if not n and why not in FROM: no('look: what tells you that these viewers like it? "from": given, answered, recommended, house-style, "finding 2" (the number of the finding), or assumed')
        elif n and not 1 <= int(n[1]) <= len(J.get("findings") or []): no(f"look: there is no {why}")
        elif why in ("answered", "recommended") and alone: no(f'look: says "{why}", but nobody was asked')
        elif why == "assumed" and said == "answered": no('look: the style is only assumed, but the user was there. Show them the pictures of the styles and let them choose (scripts/ask.py of the skill, references/questions.md)')
        elif why == "house-style" and house == []: no('look: says "house-style", but there is no house-style.md')
        if why in ("assumed", "recommended") and l["is"] == "figure" and not re.search(CHILD, who, re.I): no(f'look: a figure with a face is never only assumed or recommended for grown-ups ("{who}"): it is the look that was refused as childish. Did the user choose it, or is there a film of this kind that these viewers like ("from": "finding 2")? Else another look')
        if l["is"] == "figure" and hate: no(f'look: "figure", but this is not wanted: "{text(hate[0])}"')
        if drawn and l["is"] != "figure": no(f'look: "{l["is"]}" has nobody with a drawn face, but {", ".join(drawn)} draws one. Take it out, or decide for the look "figure" and say why it suits "{text((J.get("viewer") or {}).get("is"))}"')
    off = text(J.get("internet")).lower() == "none"; own = re.compile(r"(film|script|tools|engine|sound|example)/|build/(?!bar/|clips/)|(film\.json|README\.md)$"); link = lambda x: bool(re.match(r"https://[^\s/]+\.\w", text(x))) or off and text(x).lower() == "own knowledge" or bool(text(x)) and (f := (R / text(x)).resolve()).is_file() and not (f.is_relative_to(R) and own.match(f.relative_to(R).as_posix()))      # a file that the user gave, not one of the film itself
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
        if re.search(r"(^|\s)@\w", text(x.get("what"))): no(f"finding {i}: without the names of people")
    m = J.get("material") or []; real = set()
    for i, x in enumerate(m, 1):
        here = text(x.get("from")).lower() == "made here"
        if not text(x.get("what")) or not (here or link(x.get("from"))): no(f'material {i}: what is it, and from where (https:// link, a file in this folder, or "made here")?')
        elif not here and not text(x.get("licence")): no(f"material {i}: under which licence? open its page (references/rights-safety.md)")
        elif not here: real.add(x.get("scene"))
    if missing := [i for i in ids if i not in {x.get("scene") for x in m}]: no("material: nothing for " + ", ".join(missing) + ". Look for it now: what cannot be had decides the look")
    if not ids and not m: no("material: nothing yet. What can really be had for this subject decides the look: tools/find.py, also with --thing (the scenes may get other names later)")
    if not ids and l.get("is") in ("real things", "footage") and len([x for x in m if text(x.get("from")).lower() != "made here"]) < 2: no(f'look: "{l["is"]}" is promised, but there are not two real things for it yet')
    if l.get("is") in ("real things", "footage") and ids and 2 * len(real & set(ids)) < len(ids): no(f'look: "{l["is"]}" needs real things, but only {len(real & set(ids))} of {len(ids)} scenes have any; the others are "made here"')
    return out


def page(J, title):
    """The brief on one page, for people."""
    is_ = lambda k: text((J.get(k) or {}).get("is")); mark = lambda k: "  (assumed)" if (J.get(k) or {}).get("from") == "assumed" else ""; o = J.get("original") or {}; l = J.get("look") or {}; row = lambda n, v: [f"- **{n}:** {v}"] if v else []
    out = [f"# {title}", "", f"> {text(J.get('order'))}", ""] + [x for k in PAIRS for x in row(k.capitalize(), is_(k) and is_(k) + mark(k))]
    out += row("Only for this film", "; ".join(map(text, J.get("film") or [])))
    for k in ("liked", "disliked", "must", "never"): out += row(k.capitalize(), "; ".join(map(text, J.get(k) or [])))
    out += row("Look", l.get("is") and f"{l['is']}{', ' + text(l.get('style')) if l.get('style') else ''}{' with ' + text(l.get('with')) if l.get('with') else ''}{' (' + text(l.get('wish')) + ')' if l.get('wish') else ''}: {text(l.get('why'))} Not: {text(l.get('not'))}{mark('look')}") + row("As good as", "; ".join(f"{text(x.get('is'))} ({text(x.get('from'))})" for x in J.get("bar") or [])) + row("Made anew", o.get("link") and f"{o['link']}, used of it: {', '.join(o.get('used') or []) or 'nothing'}")
    if J.get("findings"): out += ["", "## What was found, and what it changed"] + [f"{i}. {text(x.get('what'))} → {text(x.get('shot'))} ({text(x.get('from'))})" for i, x in enumerate(J["findings"], 1)]
    if J.get("material"): out += ["", "## What it is made of"] + [f"- {text(x.get('scene'))}: {text(x.get('what'))} ({text(x.get('from'))}{', ' + text(x.get('licence')) if x.get('licence') else ''})" for x in J["material"]]
    return "\n".join(out) + "\n"


def shape(J):
    """Every field in the form that the rest expects; what has another one is taken out and told ("wrong")."""
    if not isinstance(J, dict): return {"wrong": ["script/brief.json: has to begin with { and hold the fields of tools/brief.py"]}
    pair = '{"is": "...", "from": "..."}'; form = {**{k: pair for k in PAIRS}, "look": '{"is": "...", "style": "...", "why": "...", "not": "...", "from": "..."}', "original": '{"link": "...", "used": ["voice"], "leave": "..."}'}; plain = lambda v: v is None or isinstance(v, (str, int, float)) and not isinstance(v, bool); out, wrong = {}, []
    for k, v in J.items():
        if k in form: ok = v is None or isinstance(v, dict) and all(plain(y) or x == "used" and isinstance(y, list) and all(map(plain, y)) for x, y in v.items()); like = form[k]
        elif k in ("film", "liked", "disliked", "must", "never"): ok = v is None or isinstance(v, list) and all(map(plain, v)); like = '["...", "..."]'
        elif k in ("bar", "findings", "material"): ok = v is None or isinstance(v, list) and all(isinstance(x, dict) and all(map(plain, x.values())) for x in v); like = "[{...}, ...], each field with one text"
        else: ok = plain(v); like = "one text"
        if ok: out[k] = v
        else: wrong.append(f"{k}: has to look like {like}")
    return out | {"wrong": wrong}


def load():
    f = R / "script/brief.json"
    if not f.exists(): return None
    try: return shape(json.loads(f.read_text("utf-8")))
    except ValueError as e: sys.exit(f"script/brief.json cannot be read: {e}")


def example(cfg):
    """The finished example of the kit (new_film.py --example) shows whether a computer can draw; it is nobody's film and needs no brief."""
    return bool(cfg.get("example")) and scenes() == ["hook", "why", "end"]


def missing(cfg):
    if example(cfg): return []
    J = load()
    return problems(J, scenes(), cfg.get("length") or 0, faces(), style(), recorded()) if J is not None else ["there is no script/brief.json"]


if __name__ == "__main__":
    cfg = json.loads((R / "film.json").read_text("utf-8")); bad = missing(cfg); J = load()
    if says := style(): print("the owner's own style, look at each line before you decide (house-style.md):\n" + "\n".join("  " + l for l in says[:30]))
    if J: (R / "script/brief.md").write_text(page(J, cfg["title"]), encoding="utf-8")
    if bad: sys.exit("the brief is not complete (script/brief.json, explained in tools/brief.py and references/brief.md):\n" + "\n".join("  " + x for x in bad))
    if not J: print("the example needs no brief"); sys.exit()
    if same := again(J): print(f"look: {' and '.join(same)} beside this film {'has' if len(same) == 1 else 'have'} the same style, {text(J['look']['style'])}. A series that shall be known by it? Else choose another of the twelve (python3 tools/film.py style)")
    guess = [f"  {k}: {text(J[k]['is'])}" for k in (*PAIRS, "look") if (J.get(k) or {}).get("from") == "assumed"]
    print("the brief is complete: script/brief.md" + ("\nassumed, so say it in your next message, where it can still be corrected, and go on:\n" + "\n".join(guess) if guess else "") + ("\nnothing could be looked up: say that too, and what has to be checked" if text(J.get("internet")).lower() == "none" else ""))
