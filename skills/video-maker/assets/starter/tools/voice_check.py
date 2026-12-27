"""Listens to the takes with Gemini and chooses: python tools/voice_check.py [scene ...] [file ...]          (tools/film.py voice does it after new takes)

Without files: the takes of every scene (or of the named ones). The best one is kept in assets/voice/chosen.json and the film uses it; "take" in script/script.json, written by a person, overrules it.
With files (build/voice/try/*.wav of tools/voice.py --try): these against each other. Which text they read is in their name; for a file with another name say the scene before it.
same   how much of the text is there, 1 is all of it; under .97 look at "diff": a word that is said wrongly there is said wrongly in the film
points the takes of one scene against each other, twice in another order, by a listener who does not know which is which. Takes of one voice differ more than most voices do: 57 and 93 were seen for the same text
What was heard and ranked once is kept (build/voice/heard.json) and not paid for again as long as the sound is the same. Without a ranking nothing is recommended.
A machine that listens does not replace a person: let the user hear build/voice/voice.wav before the film is drawn in full."""
import base64, concurrent.futures as cf, difflib, hashlib, json, pathlib, random, sys, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import voice
OUT = voice.ROOT / "build/voice/heard.json"; MODEL = "gemini-4-hydrogen"
NAME = {"my": "Burmese (as people speak it in Yangon)", "en": "English", "th": "Thai"}.get(voice.LANG, voice.LANG); KIND = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".flac": "audio/flac"}
SAID = f'One narrator speaks {NAME}. Write down in the script of that language exactly what is said, word for word, also mistakes, repeated or missing words; numbers in words. Answer as JSON {{"text": str, "wrong": [words that are said wrongly], "odd": str (English, short: clicks, strange pauses, an accent; empty if none)}}'
RANK = f'The same text in {NAME}, for a film, read several times. Listen like a demanding viewer who grew up with this language. Does it sound like a real person who is curious and tells you something, is the language natural (tones, joined words, questions that sound like questions), is the sound clean? Answer as JSON {{"points": {{letter: 0-100}}, "why": str (English, one sentence on the best and one on the worst)}}'


def part(f): return {"inlineData": {"mimeType": KIND[f.suffix], "data": base64.b64encode(f.read_bytes()).decode()}}
def sound(f): return hashlib.sha1(f.read_bytes()).hexdigest()[:16]


def ask(vx, parts, waits=(0, 4, 12)):
    """The answer as a dictionary; whatever goes wrong comes back as {"error": ...}, for the takes are paid for already."""
    said = ""
    for wait in waits:
        time.sleep(wait)
        try: r = vx.generate(MODEL, {"contents": [{"role": "user", "parts": parts}], "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}, location="global", limit=180)
        except Exception as e: said = vx.clean(repr(e))[:200]; continue
        if r.ok:
            try: x = json.loads("".join(p.get("text", "") for p in r.json()["candidates"][0]["content"]["parts"]))
            except Exception as e: said = f"no JSON came back: {e!r}"[:200]; continue
            x = x[0] if isinstance(x, list) and x else x
            return x if isinstance(x, dict) else {"error": "no JSON object came back"}
        said = f"{r.status_code} " + vx.clean(" ".join(r.text.split()))[:200]
        if r.status_code not in (429, 500, 503): break
    return {"error": said}


def hear(vx, f):
    """What is said in a file. Once in a while the listener says that there was no sound at all: then it is asked once more, and an empty answer is no answer."""
    for _ in range(2):
        x = ask(vx, [part(f), {"text": SAID}])
        if "error" in x or str(x.get("text") or "").strip(): return x
    return {"error": "the listener heard nothing in it, twice"}


def compare(want, got):
    a, b = voice.bare(want), voice.bare(got); m = difflib.SequenceMatcher(None, a, b, autojunk=False)
    return round(m.ratio(), 3), [(a[max(0, i - 3):j + 3], b[max(0, k - 3):l + 3]) for op, i, j, k, l in m.get_opcodes() if op != "equal"][:6]


def rank(vx, files, seed):
    """Points for every file, given by a listener who sees only letters, and why; ({}, reason) when not every file got a number."""
    o = files[:]; random.Random(seed).shuffle(o); x = ask(vx, [p for i, f in enumerate(o) for p in ({"text": f"Recording {chr(65 + i)}:"}, part(f))] + [{"text": RANK}])
    if "error" in x: return {}, x["error"]
    given = x.get("points") if isinstance(x.get("points"), dict) else {}; given = {str(k).strip()[-1:].upper(): v for k, v in given.items()}
    p = {f.name: float(v) for i, f in enumerate(o) if isinstance(v := given.get(chr(65 + i)), (int, float)) and not isinstance(v, bool)}
    return (p, str(x.get("why") or "")) if len(p) == len(o) else ({}, f"only {len(p)} of {len(o)} got points")


def best(files, same, points, wrong={}):
    """The files from the best to the worst: a word that is missing, or that the listener calls wrong (names: how many), weighs more than a nice voice."""
    mean = {f.name: sum(p[f.name] for p in points) / len(points) for f in files}
    return sorted(files, key=lambda f: -(mean[f.name] - 400 * max(0, .985 - same.get(f.name, 0)) - 15 * min(3, wrong.get(f.name, 0)))), mean


def groups(words):
    """Which files belong to which scene: [(scene, files, are they takes of the film)]."""
    S = {s["id"]: s for s in voice.SCRIPT["scenes"]}; out = {}; at = None; files = [w for w in words if w not in S]
    if not files:
        all = [(s, [f for k in voice.takes(s) if (f := voice.made(s, k))], True) for s in S.values() if not words or s["id"] in words]
        return [g for g in all if words or voice.decided(g[0]) is None or ("take" in g[0] and len(g[1]) > 1)]      # what is chosen is not heard again; a number written by hand may be of an older text
    for w in words:
        if w in S: at = w; continue
        f = pathlib.Path(w); n = max((i for i in S if f.name.startswith(i + "_")), key=len, default=None); bits = f.stem.rsplit("_", 3)
        if not f.exists(): sys.exit(f"{w}: there is no such file and no such scene")
        if f.suffix not in KIND: sys.exit(f"{w}: only {', '.join(KIND)}")
        if not (n or at): sys.exit(f"{w}: which text is this? Say the scene before the file: voice_check.py {next(iter(S))} {w}")
        if n and f.resolve().parent.name == "try" and len(bits) == 4 and bits[2] != voice.mark(S[n], bits[1]): print(f"{f.name}: of an older text or style, left out"); continue
        out.setdefault(n or at, []).append(f)
    return [(S[i], fs, False) for i, fs in out.items()]


def listen(todo, google):
    """Hears, ranks and chooses. `google` makes the account, and is only called when something has to be asked."""
    kept = json.loads(OUT.read_text("utf-8")) if OUT.exists() else {}; heard, ranked = kept.get("heard", {}), kept.get("ranked", {}); vx = None; new = {}; ranks = {}
    def keep(): OUT.parent.mkdir(parents=True, exist_ok=True); OUT.write_text(json.dumps({"heard": heard, "ranked": ranked}, ensure_ascii=False, indent=1), encoding="utf-8")
    ids = {f: sound(f) for _, fs, _ in todo for f in fs}; key = lambda fs: "+".join(sorted(ids[f] for f in fs))
    ears = {ids[f]: f for _, fs, _ in todo for f in fs if not str(heard.get(ids[f], {}).get("text") or "").strip()}; sets = {key(fs): fs for _, fs, _ in todo if len(fs) > 1 and key(fs) not in ranked}
    with cf.ThreadPoolExecutor(8) as ex:
        if ears or sets: vx = google()
        new = {ex.submit(hear, vx, f): (h, f) for h, f in ears.items()}; ranks = {ex.submit(rank, vx, fs, seed): k for k, fs in sets.items() for seed in (1, 2)}; got = {}; why = {}
        for j in cf.as_completed([*new, *ranks]):                                                        # each answer is kept as it comes: it is paid for
            x = j.result()
            if j in new:
                h, f = new[j]
                if isinstance(x.get("text"), str): heard[h] = x; keep()
                else: print(f.name, "not heard:", x.get("error", "no text"))
            elif x[0]: got.setdefault(ranks[j], []).append(x)
            else: why[ranks[j]] = x[1]
        for k, r in got.items(): ranked[k] = {"points": [{ids[f]: p[f.name] for f in sets[k]} for p, _ in r], "why": r[0][1]}
        keep()
    for s, fs, own in todo:
        same = {}
        for f in fs:
            if not str((h := heard.get(ids[f], {})).get("text") or "").strip(): continue
            same[f.name], diff = compare(voice.text_of(s), h["text"]); print(f.name, json.dumps({"same": same[f.name], **({"diff": diff} if diff else {}), **({"wrong": h["wrong"]} if h.get("wrong") else {}), **({"odd": h["odd"]} if h.get("odd") else {})}, ensure_ascii=False))
        if len(fs) < 2: continue
        if not (r := ranked.get(key(fs))): print(f"look  {s['id']}: NOT ranked ({why.get(key(fs), 'no answer')}), so nothing is recommended. Run it again, or listen yourself" + (' and write "take" into script/script.json' if own else "")); continue
        order, mean = best(fs, same, [{f.name: p[ids[f]] for f in fs} for p in r["points"]], {f.name: len(heard.get(ids[f], {}).get("wrong") or []) for f in fs}); print(f"{s['id']}: " + ", ".join(f"{f.name} {mean[f.name]:.0f}" for f in order) + f"\n  {r['why']}")
        if same.get(order[0].name, 0) < .97: print(f"look  {s['id']}: also in the best one something is not said as it is written (see diff): write the word the way it sounds, or say it with another one")
        if own:
            k = int(order[0].stem.rsplit("_", 1)[1]); voice.choose(s, k); print(f"  take {k} is chosen" + (f'; look  script/script.json says "take": {s["take"]}, and that counts. Take it out if nobody has listened' if s.get("take", k) != k else ""))


if __name__ == "__main__":
    from vertex import Google
    listen(groups(sys.argv[1:]), Google)
