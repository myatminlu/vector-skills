"""The questions before a film, to tap or to answer in own words: assets/questions.json has them, this makes the form and reads the answer. Needs only Python 3.10+.

  python3 ask.py plan ask.json --order "a video about our tea" --kind product --lang my      a plan to fill in: for this user, this subject
  python3 ask.py page ask.json [--out questions.html]     one page with the pictures of the twelve styles; works without the net, sends nothing; the user copies one line back into the chat
  python3 ask.py text ask.json                            the same as text with numbers and letters, where no page can be shown
  python3 ask.py cards ask.json                           for a tool that asks with choices: groups of four questions with four choices each, "answer" is what a choice means, "picture" the file of a style
  python3 ask.py answers ask.json "OK | 5c | 8: my own words" [--film FOLDER]      what was answered; with --film it goes into script/brief.json of that film

The plan (ask.json), you fill it in after looking at everything that was given:
  form         full (all questions), short, or one (only the style); `plan` takes it from the line `questions:` of house-style.md, else full
  understood   two or three sentences: how you understand the order, so that it can be corrected
  known        {"place": "YouTube"}: what the order answers already is not asked, only shown. `plan` puts in what house-style.md says (house: which of them)
  options      {"viewer": [["owners of small shops", "sell themselves, have no time"], ...], "length": [["1:30", "the question, three steps, the answer"], ...]}: viewer and length always, two or three each, the recommended one first; also for any other question, instead of its usual choices
  recommend    {"style": ["paper", "day", "ink"], "tone": "warm"}: the first is chosen beforehand, all of them stand first. Style: three that are really different, for these viewers
  ask          ["rights", "account"]: questions that are asked only when needed: rights = a film, a voice, music of somebody else shall be used; account = no account for the voice was found
  extra        [{"ask": "...", "options": ["...", "..."]}]: at most three questions that only this film has
  words        {"Who shall watch it?": "..."}: every English text in the language of the user, when it is neither English nor Burmese; `plan` lists them, you translate
"""
import argparse, base64, html, json, pathlib, re, sys
SKILL = pathlib.Path(__file__).resolve().parent.parent; DATA = SKILL / "assets/questions.json"; STYLES = SKILL / "assets/starter/styles"; FORMS = "one", "short", "full"; ABC = "abcdefghijklmnopqrstuvwxyz"
load = lambda f: json.loads(pathlib.Path(f).read_text("utf-8")); bare = lambda x: str(x if x is not None else "").strip()


CHILD = r"\bchild(ren)?\b|\bkids?\b|toddler|\bpupils?\b|\bfamil(y|ies)\b|ကလေး|မိသားစု|ကျောင်းသား"
KEY = r"AIza[\w-]{16,}|\bsk-[\w-]{16,}|\bya29\.|-----BEGIN|\b(?=[\w-]*\d)(?=[\w-]*[A-Z])(?=[\w-]*[a-z])[\w-]{30,}\b"


def fail(x): sys.exit(x)


def form_of(P):
    if P.get("form"): return P["form"]
    try: import taste; f = taste.house(); m = re.search(r"(?m)^questions:\s*(one|three|short|full)\b", f.read_text("utf-8-sig")) if f else None; return {"three": "short"}.get(m[1], m[1]) if m else "full"
    except (OSError, ValueError): return "full"


def usual():
    """What house-style.md answers for every film. Not the style: the same one each time is what people get tired of."""
    try: import taste; f = taste.house(); return {k: m[1].strip() for k in ("place", "length", "voice", "music", "language") if (m := re.search(rf"(?m)^{k}:\s*(\S.*)$", f.read_text("utf-8-sig")))} if f else {}
    except (OSError, ValueError): return {}


def english(kind):
    """Every English text that a form of this kind can show."""
    D, S = load(DATA), load(STYLES / "styles.json"); return [*D["texts"]["en"].values(), *(g["en"] for g in D["groups"]), *(x for q in [*D["questions"], *D["kinds"].get(kind, [])] for x in [q["en"], *(y for o in q.get("options", []) for y in o["en"])]), *(s["en"][k] for s in S.values() for k in ("name", "line"))]


def kinds(D): return ["knowledge", "story", *D["kinds"]]


def questions(P):
    """The questions of this plan in their order: [{n, id, ask, options: [{key, id, label, hint, on}], …}]. The page, the text and the answer all number them the same way."""
    D = load(DATA); lang = "my" if bare(P.get("lang")).startswith("my") else "en"; say = lambda x: (P.get("words") or {}).get(x) or x; T = {k: say(v) for k, v in D["texts"][lang].items()}; S = load(STYLES / "styles.json"); form = form_of(P)
    kind = P.get("kind") or "knowledge"
    if kind not in kinds(D): fail("kind: one of " + ", ".join(kinds(D)))
    if not isinstance(P.get("understood"), list) or not any(map(bare, P["understood"])): fail("understood: one to three sentences, how you understand the order: who watches, what they take away. The user corrects them more easily than they answer")
    if form not in FORMS: fail(f"form: one of {', '.join(FORMS)}")
    for k in ("known", "options", "recommend", "words"):
        if not isinstance(P.get(k) or {}, dict): fail(f'{k}: has to look like {{"viewer": ...}}')
    ids = [q["id"] for q in D["questions"]] + [q["id"] for q in D["kinds"].get(kind, [])]; known, rec, opts, want = (P.get(k) or {} for k in ("known", "recommend", "options", "ask")); want = list(want)
    for name, where in (("known", known), ("recommend", rec), ("options", opts), ("ask", want)):
        if bad := [k for k in where if k not in ids]: fail(f"{name}: there is no question {bad[0]}; there are " + ", ".join(ids))
    Q = [q for q in D["questions"]]; at = next(i for i, q in enumerate(Q) if q["id"] == "must"); Q[at:at] = D["kinds"].get(kind, []); out = []
    if kind == "remake" and "rights" not in known: want.append("rights")
    for q in Q:
        i = q["id"]
        if i in known or FORMS.index(q["form"]) > FORMS.index(form) or q.get("when") and q["when"] not in want: continue
        r = rec.get(i, []); r = [r] if isinstance(r, str) else list(r); X = {"n": len(out) + 1, "id": i, "group": q["group"], "field": q["field"], "ask": say(q[lang]), **{k: q[k] for k in ("multi", "most", "text", "sure", "free", "styles") if k in q}}
        if q.get("styles"):
            if len(r) < 2 or [x for x in r if x not in S]: fail("recommend.style: two or three of " + ", ".join(S) + ', the best one first. Really different ones: ["paper", "day", "ink"], not three kinds of dark')
            if r[0] == "figure" and not re.search(CHILD, json.dumps([kind, P.get("order"), P["understood"], opts.get("viewer"), known.get("viewer")], ensure_ascii=False), re.I): fail("recommend.style: a figure with a face is never the first recommendation for grown-ups, they found it childish. Put it second or leave it out")
            O = [{"id": k, "label": say(S[k][lang]["name"]), "hint": say(S[k][lang]["line"]), "picture": str(STYLES / f"{k}.jpg"), "first": k in r} for k in [*r, *(k for k in S if k not in r)]]
        elif not q.get("text"):
            if q.get("plan") and not 2 <= len(opts.get(i) or []) <= 4: fail(f"options.{i}: two to four, the recommended one first, each with a few words: " + ('[["owners of small shops", "sell themselves, have no time"], ...]' if i == "viewer" else '[["1:30", "the question, three steps, the answer"], ["0:40", "..."], ["4:00", "..."]]'))
            O = [{"id": bare(x[0] if isinstance(x, list) else x), "label": bare(x[0] if isinstance(x, list) else x), "hint": bare(x[1]) if isinstance(x, list) and len(x) > 1 else ""} for x in opts[i]] if opts.get(i) else [{"id": x["id"], "label": say(x[lang][0]), "hint": say(x[lang][1]) if len(x[lang]) > 1 else ""} for x in q["options"]]
            if i == "length" and (bad := [x["id"] for x in O if not re.fullmatch(r"\d+:[0-5]\d", x["id"])]): fail(f"options.length: {bad[0]}: minutes:seconds, 1:30")
            if bad := [x for x in r if x not in [y["id"] for y in O]]: fail(f"recommend.{i}: {bad[0]} is none of " + ", ".join(y["id"] for y in O))
        else: O = []
        first = r[:1] if q.get("styles") else r if r and q.get("multi") else r[:1] or ([] if q.get("free") or q.get("sure") else [O[0]["id"]] if O else [])
        X["options"] = [{**x, "key": ABC[k], "on": x["id"] in first and not q.get("sure")} for k, x in enumerate(O)]; out.append(X)
    for e in (P.get("extra") or [])[:3]: L = [bare(x) for x in e.get("options") or []][:6]; out.append({"n": len(out) + 1, "id": f"extra{len(out)}", "group": "have", "field": "extra", "ask": bare(e.get("ask")), "options": [{"id": x, "label": x, "hint": "", "key": ABC[k], "on": k == 0} for k, x in enumerate(L)], **({} if L else {"text": True})})
    order = [g["id"] for g in D["groups"]]; out.sort(key=lambda x: order.index(x["group"])); [x.update(n=k) for k, x in enumerate(out, 1)]
    return out, T, {g["id"]: say(g[lang]) for g in D["groups"]}


def text(P):
    Q, T, G = questions(P); out = [T["understood"]] + [f"- {x}" for x in P["understood"] if bare(x)] + ([T["known"] + ": " + "; ".join(map(str, (P.get("known") or {}).values()))] if P.get("known") else []) + ["", T["text"], T["secret"]]; was = ""
    for q in Q:
        if q["group"] != was: was = q["group"]; out += ["", f"**{G[was]}**"]
        out += [f"{q['n']}. {q['ask']}" + (f" ({T['needed'] if q.get('sure') else T['optional']})" if q.get("text") else f" ({T['sure']})" if q.get("sure") else "")] + [f"   {x['key']}{'*' if x['on'] else ''}) {x['label']}" + (f": {x['hint']}" if x["hint"] else "") for x in q["options"] if not q.get("styles") or x["first"] or P.get("all")]
        if q.get("styles") and not P.get("all"): out += ["   " + ", ".join(f"{x['key']}) {x['label']}" for x in q["options"] if not x["first"])]
    return "\n".join(out)


def cards(P):
    """For a tool that takes up to four questions with up to four choices each. What has only a field for text is left to the end of the message."""
    Q, T, _ = questions(P); C = [{"question": q["ask"], "multiSelect": bool(q.get("multi")), "options": [{"label": x["label"] + (f" ({T['recommended']})" if x["on"] else ""), "description": x["hint"], "answer": f"{q['n']}{x['key']}", **({"picture": x["picture"]} if x.get("picture") else {})} for x in sorted(q["options"], key=lambda x: not x["on"])[:4]]} for q in Q if q["options"]]
    return {"cards": [C[i:i + 4] for i in range(0, len(C), 4)], "in the message": [f"{q['n']}. {q['ask']}" for q in Q if not q["options"]]}


def read(P, line):
    """What a line like "OK | 1b | 5c,d | 8: own words" means: {id: {"is": [...], "own": "...", "from": "answered" | "recommended"}}"""
    Q, T, _ = questions(P); by = {q["n"]: q for q in Q}; got = {}; ok = re.compile(r"(ok|okay|yes|as recommended|go on|" + re.escape(T["all"]) + r"|သဘောတူ\w*|အကြံပြု\w*)[.!။]?\s*", re.I)
    for part in filter(None, (x.strip() for x in re.split(r"[|\n]|;(?=\s*\d+\s*(?:[a-z](?![a-z])|:))", line))):
        part = ok.sub("", part, 1) if ok.match(part) else part
        if not part: continue
        if re.fullmatch(r"(\d+\s*[a-z](\s*,\s*[a-z])*[\s,;.]*)+", part, re.I): pairs = [(int(n), re.findall(r"[a-z]", k.lower()), "") for n, k in re.findall(r"(\d+)\s*([a-z](?:\s*,\s*[a-z](?![a-z]))*)", part, re.I)]
        elif m := re.match(r"(\d+)\s*((?:[a-z]\s*,\s*)*[a-z])?\s*[:.)]\s*(.+)$", part, re.I | re.S): pairs = [(int(m[1]), re.findall(r"[a-z]", (m[2] or "").lower()), m[3].strip())]
        else: fail(f'"{part}" is not understood: 5b, or 5b,c, or 5: own words; between two answers |. When the user wrote free sentences, write this line yourself from them')
        for n, keys, own in pairs:
            if n not in by: fail(f"there is no question {n}, they go from 1 to {len(Q)}")
            if re.search(KEY, re.sub(r"https?://\S+", "", own)): fail(f"question {n}: this looks like a key or a password. It is not written down. Tell the user to take it out of the chat, to make a new one, and to keep that in a file or in the settings (references/script-voice.md)")
            q = by[n]; O = {x["key"]: x for x in q["options"]}
            if bad := [k for k in keys if k not in O]: fail(f"question {n} has no {bad[0]}" + (f", it goes from a to {max(O)}" if O else ", it wants own words"))
            if len(keys) > (q.get("most") or 26 if q.get("multi") else 1): fail(f"question {n} ({q['ask']}): " + (f"{q['most']} at most" if q.get("multi") else "one only"))
            if q["id"] == "length" and own and not re.fullmatch(r"\d+:[0-5]\d", own): fail(f'question {n}: the length as minutes:seconds, 2:00, not "{own}"')
            got[q["id"]] = {"is": [O[k]["id"] for k in keys], "say": [O[k]["label"] for k in keys], "own": own, "from": "answered"}
    for q in Q:
        if q["id"] not in got: on = [x for x in q["options"] if x["on"]]; got[q["id"]] = {"is": [x["id"] for x in on], "say": [x["label"] for x in on], "own": "", "from": "recommended"}
    return Q, got


def fill(J, P, Q, got):
    """The answers into the fields of script/brief.json. The reason of the look stays yours to write."""
    S, D = load(STYLES / "styles.json"), load(DATA); plain = {q["id"]: {o["id"]: o["en"][0] for o in q.get("options", [])} for q in D["questions"]}; own_language = bare(P.get("lang"))[:2] not in ("", "en", "my"); J |= {"order": bare(J.get("order")) or bare(P.get("order")), "kind": bare(J.get("kind")) or P.get("kind") or "knowledge", "asked": "answered", "form": form_of(P)}; also = []
    for k, v in (P.get("known") or {}).items():
        f = next((q["field"] for q in D["questions"] if q["id"] == k), "also")
        if f == "look": s = bare(v[0] if isinstance(v, list) else v); J["look"] = {**(J.get("look") or {}), "style": s, "from": "house-style" if k in (P.get("house") or []) else "given", **({"is": S[s]["look"]} if s in S else {})}
        elif f in ("must", "never", "liked", "disliked"): J[f] = v if isinstance(v, list) else [bare(v)]
        elif f != "rights": J[f] = {"is": bare(v), "from": "house-style" if k in (P.get("house") or []) else "given"}
    for q in Q:
        a = got[q["id"]]; f = q["field"]; all_ = [*a["say"], *([a["own"]] if a["own"] else [])]
        if f == "look":
            first = (a["is"] or [""])[0]; J["look"] = {**(J.get("look") or {}), "style": first or f"own: {a['own']}", "from": a["from"], **({"is": S[first]["look"]} if first else {}), **({"with": a["is"][1]} if len(a["is"]) > 1 else {}), **({"wish": a["own"]} if first and a["own"] else {})}
        elif f == "message": J[f] = {"is": a["own"] or "; ".join(all_) + ": ...", "from": a["from"]}
        elif f in ("liked", "disliked", "must", "never"): all_ = [f"{x} ({plain[q['id']][i]})" for x, i in zip(a["say"], a["is"])] + all_[len(a["say"]):] if own_language and a["is"] else all_; J[f] = [*dict.fromkeys([*(J.get(f) or []), *all_])]
        elif f == "rights": J["original"] = {**(J.get("original") or {}), "leave": "; ".join([*all_, *(["own work"] if a["is"] == ["mine"] else ["permission of the owner"] if a["is"] == ["leave"] else [])]) if a["from"] == "answered" and a["is"] != ["no"] else "", **({"used": []} if a["from"] != "answered" or a["is"] == ["no"] else {})}
        elif f == "also": also.append((q["ask"], a["own"]))
        elif f == "extra": J["must"] = [*(J.get("must") or []), *([f"{q['ask']} {'; '.join(all_)}"] if all_ else [])]
        elif all_: J[f] = {"is": "; ".join(all_), "from": a["from"]}
    if also: there, out = [f"{k} {v}" for k, v in also if v], [k for k, v in also if not v]; J["also"] = {"is": "; ".join(there + ([("left out: " + " ".join(out))] if out else [])) if there else "left out: " + " ".join(out), "from": "answered" if there else "assumed"}
    return J


PAGE = """<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><title>{title}</title><style>
:root{{color-scheme:light dark;--bg:#f6f4ef;--card:#fff;--ink:#1d1b18;--soft:#6a645a;--line:#ddd6c9;--hi:#b4451a;--on:#fdf1ea}}@media(prefers-color-scheme:dark){{:root{{--bg:#151412;--card:#201e1b;--ink:#f1ede5;--soft:#a9a296;--line:#3a3631;--hi:#f0925f;--on:#33231a}}}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 system-ui,"Noto Sans Myanmar","Myanmar Sangam MN",sans-serif;padding-bottom:190px}}main{{max-width:1060px;margin:0 auto;padding:36px 20px}}h1{{font-size:clamp(26px,4vw,38px);line-height:1.35;margin:0 0 10px}}h2{{font-size:21px;margin:44px 0 6px;padding-top:14px;border-top:2px solid var(--ink)}}p{{margin:0 0 12px;max-width:46em}}.soft{{color:var(--soft);font-size:15px}}
.known{{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 20px;margin:20px 0}}.known ul{{margin:4px 0 0;padding-left:20px}}fieldset{{border:0;margin:26px 0 0;padding:0;min-width:0}}legend{{font-weight:700;padding:0;margin-bottom:10px}}legend i{{font-style:normal;color:var(--soft);font-weight:500;margin-right:8px;font-variant-numeric:tabular-nums}}
.o{{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}}.o.pics{{grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px}}label.c{{display:flex;gap:10px;align-items:flex-start;background:var(--card);border:1.5px solid var(--line);border-radius:10px;padding:11px 13px;cursor:pointer;min-height:48px}}label.c:hover{{border-color:var(--soft)}}label.c:has(:checked){{border-color:var(--hi);background:var(--on);box-shadow:0 0 0 1px var(--hi)}}label.c:has(:focus-visible){{outline:3px solid var(--hi);outline-offset:2px}}
label.c input{{accent-color:var(--hi);width:19px;height:19px;margin:5px 0 0;flex:none}}label.c b{{font-weight:600;display:block}}label.c small{{color:var(--soft);font-size:14.5px;line-height:1.55;display:block}}.tag{{display:inline-block;font-size:12.5px;font-weight:600;color:var(--hi);border:1px solid currentColor;border-radius:99px;padding:0 9px;margin-left:6px;line-height:1.7;white-space:nowrap}}
.pics label.c{{flex-direction:column;padding:0;overflow:hidden;gap:0}}.pics img{{width:100%;aspect-ratio:16/9;display:block;object-fit:cover}}.pics .t{{display:flex;gap:10px;padding:11px 13px 13px}}.pics .late{{display:none}}.pics.all .late{{display:flex}}input[type=text]{{width:100%;margin-top:10px;font:inherit;color:inherit;background:var(--card);border:1.5px solid var(--line);border-radius:10px;padding:9px 13px}}input[type=text]:focus{{outline:3px solid var(--hi);outline-offset:1px}}
button{{font:inherit;font-weight:600;border-radius:10px;padding:10px 18px;min-height:46px;cursor:pointer;border:1.5px solid var(--line);background:var(--card);color:var(--ink)}}button.go{{background:var(--hi);border-color:var(--hi);color:var(--bg)}}button:focus-visible{{outline:3px solid var(--ink);outline-offset:2px}}.more{{margin-top:14px}}footer{{position:fixed;inset:auto 0 0 0;background:var(--card);border-top:1px solid var(--line);padding:12px 20px max(14px,env(safe-area-inset-bottom))}}footer div{{max-width:1020px;margin:0 auto;display:flex;gap:14px;align-items:center;flex-wrap:wrap}}
textarea{{flex:1 1 320px;font:15px/1.5 ui-monospace,Menlo,"Noto Sans Myanmar",monospace;color:inherit;background:var(--bg);border:1.5px solid var(--line);border-radius:8px;padding:9px 11px;height:46px;resize:none}}#say{{flex-basis:100%;margin:0;min-height:1.5em}}@media(max-width:560px){{.o,.o.pics{{grid-template-columns:1fr}}footer button{{flex:1}}}}
</style></head><body><main><h1>{title}</h1><p>{lead}</p><p class="soft">{secret}</p>{known}<form autocomplete="off">{body}</form></main><footer><div><textarea id="line" readonly aria-label="{answer}">OK</textarea><button class="go" type="button" id="copy">{copy}</button><p id="say" class="soft" role="status"></p></div></footer><script>
const Q={data},T={texts},touched=new Set(),order=(()=>{{let n=0;return ()=>++n}})(),$=(s,r=document)=>[...r.querySelectorAll(s)],line=document.getElementById('line'),say=document.getElementById('say');
function make(){{const out=['OK'];for(const q of Q){{const f=document.getElementById('q'+q.n),on=$('input:not([type=text])',f).filter(i=>i.checked).sort((a,b)=>(a.at||0)-(b.at||0)).map(i=>i.value),t=f.querySelector('input[type=text]'),own=t?t.value.replace(/[|\\n]+/g,'/').trim():'';if(!own&&!touched.has(q.n))continue;if(!own&&!on.length)continue;out.push(q.n+on.join(',')+(own?': '+own:''))}}line.value=out.join(' | ');say.textContent=out.length>1?(out.length-1)+' '+T.of:T.all}}
document.forms[0].addEventListener('input',e=>{{const f=e.target.closest('fieldset'),q=Q.find(x=>'q'+x.n===f.id);if(e.target.type!=='text'){{if(q.most)e.target.at=order();if(q.multi&&!touched.has(q.n))$('input:checked',f).forEach(i=>{{if(i!==e.target&&i.defaultChecked)i.checked=false}});touched.add(q.n);if(q.most){{const on=$('input:checked',f).sort((a,b)=>(a.at||0)-(b.at||0));if(on.length>q.most)on[0].checked=false}}}}else if(!touched.has(q.n))$('input:not([type=text])',f).forEach(i=>i.checked=e.target.value.trim()?false:i.defaultChecked);make()}});
document.forms[0].addEventListener('submit',e=>e.preventDefault());$('.more').forEach(b=>b.onclick=()=>{{const a=b.previousElementSibling.classList.toggle('all');b.textContent=a?T.fewer:T.more}});
document.getElementById('copy').onclick=async()=>{{line.focus();line.select();let ok=false;try{{await navigator.clipboard.writeText(line.value);ok=true}}catch{{try{{ok=document.execCommand('copy')}}catch{{}}}}say.textContent=ok?T.copied:T.copyhand}};make();
</script></body></html>
"""


def page(P):
    Q, T, G = questions(P); e = lambda x: html.escape(str(x), quote=True); out = []; was = ""
    for q in Q:
        if q["group"] != was: was = q["group"]; out.append(f"<h2>{e(G[was])}</h2>")
        kind = "checkbox" if q.get("multi") else "radio"; item = lambda x: f'<input type="{kind}" name="q{q["n"]}" value="{x["key"]}"{" checked" if x["on"] else ""}><span><b>{e(x["label"])}{"<span class=tag>" + e(T["recommended"]) + "</span>" if x["on"] else ""}</b>{"<small>" + e(x["hint"]) + "</small>" if x["hint"] else ""}</span>'
        if q.get("styles"): box = '<div class="o pics">' + "".join(f'<label class="c{"" if x["first"] else " late"}"><img alt="" src="data:image/jpeg;base64,{base64.b64encode(pathlib.Path(x["picture"]).read_bytes()).decode()}"><span class="t">{item(x)}</span></label>' for x in q["options"]) + f'</div><button type="button" class="more">{e(T["more"])}</button>'
        else: box = '<div class="o">' + "".join(f'<label class="c">{item(x)}</label>' for x in q["options"]) + "</div>" if q["options"] else ""
        note = T["needed"] if q.get("sure") and q.get("text") else T["sure"] if q.get("sure") else T["optional"] if q.get("text") else ""
        out.append(f'<fieldset id="q{q["n"]}"><legend><i>{q["n"]}</i>{e(q["ask"])}</legend>{"<p class=soft>" + e(note) + "</p>" if note else ""}{box}' + (f'<input type="text" maxlength="600" aria-label="{e(q["ask"])} {e(T["own"])}" placeholder="{e(T["write"] if q.get("text") else T["own"] + (": 2:00" if q["id"] == "length" else ""))}">') + "</fieldset>")
    safe = lambda x: json.dumps(x, ensure_ascii=False).replace("<", "\\u003c"); known = "".join(f"<li>{e(x)}</li>" for x in P["understood"] if bare(x)); there = "; ".join(e(", ".join(v) if isinstance(v, list) else v) for v in (P.get("known") or {}).values())
    return PAGE.format(lang=e(P.get("lang") or "en"), title=e(T["title"]), lead=e(T["lead"]), secret=e(T["secret"]), answer=e(T["answer"]), copy=e(T["copy"]), body="".join(out), known=(f'<section class="known"><b>{e(T["understood"])}</b><ul>{known}</ul>' + (f'<p class="soft" style="margin:10px 0 0">{e(T["known"])}: {there}</p>' if there else "") + "</section>") if known or there else "", data=safe([{k: q[k] for k in ("n", "multi", "most") if k in q} for q in Q]), texts=safe({k: T[k] for k in ("of", "all", "more", "fewer", "copied", "copyhand")}))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("what", choices=("plan", "page", "text", "cards", "answers")); p.add_argument("plan"); p.add_argument("line", nargs="?"); p.add_argument("--out"); p.add_argument("--film"); p.add_argument("--order", default=""); p.add_argument("--kind", default="knowledge", choices=kinds(load(DATA))); p.add_argument("--lang", default="en"); a = p.parse_args(); f = pathlib.Path(a.plan)
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    if a.what == "plan":
        if f.exists(): fail(f"{f} is there already")
        always = usual(); f.write_text(json.dumps({"lang": a.lang, "order": a.order, "kind": a.kind, "form": form_of({}), "understood": ["", ""], "known": always, "house": [*always], "options": {"viewer": [["", ""], ["", ""]], "length": [["1:30", ""], ["0:40", ""], ["4:00", ""]]}, "recommend": {"style": ["", "", ""]}, "ask": [], "extra": [], **({} if a.lang[:2] in ("en", "my") else {"words": dict.fromkeys(english(a.kind), "")})}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n"); print(f"{f}: fill it in (python3 ask.py --help explains each field), then page, text or cards" + (". From house-style.md, so not asked: " + ", ".join(f"{k} {v}" for k, v in always.items()) if always else "")); return
    try: P = load(f)
    except (OSError, ValueError) as x: fail(f"{f} cannot be read: {x}")
    if not isinstance(P, dict): fail(f"{f}: has to begin with {{")
    if a.what == "page": out = pathlib.Path(a.out or f.with_name("questions.html")); out.write_text(page(P), encoding="utf-8", newline="\n"); print(f"{out}: show this file to the user (the file, not its contents: half a megabyte); they copy one line back, then: ask.py answers {f} \"…\" --film FOLDER"); return
    if a.what != "answers": print(text(P) if a.what == "text" else json.dumps(cards(P), ensure_ascii=False, indent=1)); return
    if not a.line: fail('answers PLAN "OK | 5c | 8: own words"')
    Q, got = read(P, a.line)
    for q in Q: x = got[q["id"]]; print(f"{q['n']:2} {q['ask']} {'; '.join([*x['say'], *([x['own']] if x['own'] else [])]) or '-'}{'' if x['from'] == 'answered' else '  (recommended)' if x['say'] else ''}")
    if a.film:
        b = pathlib.Path(a.film) / "script/brief.json"
        if not b.exists(): fail(f"{b} is not there: python3 new_film.py FOLDER --length … makes the folder of the film")
        J = fill(load(b), P, Q, got); b.write_text(json.dumps(J, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n"); C = load(b.parent.parent / "film.json"); long = sum(int(x) * 60 ** k for k, x in enumerate(reversed((J.get("length") or {}).get("is", "0").split(":")))); s = J["look"].get("style", "")
        print(f"\n{b}: filled in. Still yours: the message as one sentence (after the colon), look (why, not), bar, findings, material" + (f"\nfilm.json says {C.get('length')} seconds, the answer {long}: change \"length\" there" if long and C.get("length") != long else "") + (f"\nthen: python3 tools/film.py style {s}" if not s.startswith("own") else "\ntheir own style: one still first (references/styles.md, A style of their own)"))


if __name__ == "__main__": main()
