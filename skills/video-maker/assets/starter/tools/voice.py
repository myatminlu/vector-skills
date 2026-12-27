"""The voice of the film: python tools/voice.py [scene ...] [--takes 3]
  --try Leda Charon Sulafat     the first scene (or the named one) with each of these voices, twice: build/voice/try/. Then: tools/voice_check.py build/voice/try/*.wav
  A scene whose take is chosen is finished: it gets more only when it is named, or when --takes is said.

script/script.json says who speaks: "voice": {"engine": ...}
  gemini  Google's text to speech, the voice of a film that others will see, the best for Burmese so far. Needs an account that the user gives (tools/vertex.py says which). Several takes, no two are the same.
          "name": one of its voices (Charon, Leda, Kore, Puck ...); "style": a few words on the delivery ("warm, curious, unhurried"), not who the person is; <short pause>, <breath>, <laugh> inside "say".
  edge    the reading voice of Microsoft Edge: free, no account, flat and pressed to 48 kbit/s: only to build with. A film with it is not finished before the user has heard it and agreed ("agreed": true). "reader" takes another voice (my-MM-NilarNeural, my-MM-ThihaNeural; all: .venv/bin/edge-tts --list-voices). The text goes to Microsoft.
  file    your own recording: assets/voice/takes/<scene>.wav (or m4a, mp3, flac, mov, mp4), one file for each scene
  none    no voice: the words stand as long as people need to read them ("secs" of a line sets it by hand)
Every scene is spoken as one paragraph, so the melody of the voice flows. A take has the hash of its text and style in its name, so nothing is made twice and nothing old is taken for new.
Which take the film uses: "take" of the scene in script/script.json when a person wrote it, else the winner of tools/voice_check.py (assets/voice/chosen.json), else the only one there is.
The takes that the film uses are kept in assets/voice/takes (tools/timeline.py puts them there): a take cannot be made again.
"""
import argparse, base64, concurrent.futures as cf, hashlib, io, json, pathlib, re, sys, time, unicodedata, wave
sys.path.insert(0, str(pathlib.Path(__file__).parent))

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = json.loads((ROOT / "script/script.json").read_text("utf-8"))
TAKES = ROOT / "build/voice/takes"; TAKES.mkdir(parents=True, exist_ok=True); KEPT = ROOT / "assets/voice/takes"; REF = ROOT / "assets/voice/ref"; CHOSEN = ROOT / "assets/voice/chosen.json"
MODEL = "gemini-3.8-flash-tts"                                                                      # of December 2026; "model" under "voice" takes another one
V = SCRIPT["voice"]; ENGINE = V.get("engine", "gemini")
LANG = json.loads((ROOT / "film.json").read_text("utf-8")).get("lang", "my")
READER = V.get("reader") or (V["name"] if ENGINE == "edge" and "Neural" in V.get("name", "") else None) or {"my": "my-MM-NilarNeural", "en": "en-US-AriaNeural", "th": "th-TH-PremwadeeNeural", "zh": "zh-CN-XiaoxiaoNeural", "ja": "ja-JP-NanamiNeural", "ko": "ko-KR-SunHiNeural", "hi": "hi-IN-SwaraNeural"}.get(LANG, "en-US-AriaNeural")


RATE = V.get("rate", "+0%") if ENGINE == "edge" else "+0%"                                            # the speed of the voice "edge"; a reading that is only a reference has the usual one


def text_of(scene):
    return "\n".join(l["say"] for l in scene["lines"])


def plain(text):
    """The text without the tags that only Gemini understands: <short pause>, <laugh>."""
    return re.sub(r" *<[a-z][a-z -]{2,30}> *", " ", text).strip(" ")


def outside(text):
    """The text as another company may see it: names under "private" in script.json are replaced."""
    for a, b in SCRIPT.get("private", {}).items(): text = text.replace(a, b)
    return plain(text)


def bare(text):
    """Only letters and digits, no spaces and signs: what is compared when the words on the screen are looked for in the spoken text."""
    text = plain(text); return "".join(c for c in unicodedata.normalize("NFC", text).lower() if unicodedata.category(c)[0] in "LMN")


def spoken(text):
    """The words of the screen as they are said: script.json "read": {"၃ ရက်": "သုံးရက်", "UV": "ယူဗွီ"}. The longest comes first."""
    for a, b in sorted(SCRIPT.get("read", {}).items(), key=lambda x: -len(x[0])): text = text.replace(a, b)
    return bare(text)


def mark(scene, name=None):
    """Eight letters that change with the text, the style, the voice and the model."""
    style = scene.get("style", V.get("style", "")); name = name or (V.get("name", READER) if ENGINE == "gemini" else READER)
    return hashlib.sha1((text_of(scene) + style + name + V.get("model", ENGINE)).encode()).hexdigest()[:8]


def path_of(scene, k): return TAKES / f"{scene['id']}_{mark(scene)}_{k}.wav"
def try_of(scene, name, k): return ROOT / f"build/voice/try/{scene['id']}_{name}_{mark(scene, name)}_{k}.wav"


def made(scene, k):
    """The file of a take that is there already, or None."""
    if ENGINE == "file": return next((f for x in ("wav", "flac", "m4a", "mp3", "aac", "mov", "mp4") if (f := KEPT / f"{scene['id']}.{x}").exists()), None)
    if ENGINE == "edge": f = REF / f"{scene['id']}.mp3"; return f if reading(scene) else None
    f = path_of(scene, k)
    return next((x for x in (f, KEPT / f"{f.stem}.flac") if x.exists()), None)


def takes(scene): return [k for k in range(100) if made(scene, k)] if ENGINE == "gemini" else [0]


def decided(scene):
    """The take that a person ("take" in script.json) or the listener (chosen.json) has named for the text as it is now, when it is there."""
    k = scene["take"] if "take" in scene else (json.loads(CHOSEN.read_text("utf-8")) if CHOSEN.exists() else {}).get(f"{scene['id']}_{mark(scene)}")
    return k if k is not None and made(scene, k) else None


def chosen(scene):
    """The number of the take that the film uses, or None when there are several and nobody has chosen."""
    if ENGINE != "gemini" or "take" in scene: return scene.get("take", 0) if ENGINE == "gemini" else 0
    if (k := decided(scene)) is not None: return k
    there = takes(scene); return there[0] if len(there) == 1 else None if there else 0


def choose(scene, k):
    """Keeps the winner beside the takes, only for scenes and texts that are still there."""
    best = json.loads(CHOSEN.read_text("utf-8")) if CHOSEN.exists() else {}; now = {f"{s['id']}_{mark(s)}" for s in SCRIPT["scenes"]}
    new = {n: v for n, v in best.items() if n in now} | {f"{scene['id']}_{mark(scene)}": k}
    if new != best: CHOSEN.parent.mkdir(parents=True, exist_ok=True); CHOSEN.write_text(json.dumps(new, indent=1) + "\n", encoding="utf-8")


def reading(scene):
    """The words of the reference reading (tools/edge_ref.py) with their times, or None when there is none of the text as it is now."""
    f = REF / f"{scene['id']}.json"; r = json.loads(f.read_text("utf-8")) if f.exists() else {}
    same = (lambda t: " ".join(t.split())) if ENGINE == "edge" else bare                                # a comma more is another pause when this reading is the voice of the film
    return r["marks"] if r.get("reader") == READER and r.get("rate", "+0%") == RATE and same(r.get("text", "")) == same(text_of(scene)) else None


def speak(vx, text, style, name=None):
    part = {"text": text, **({"speechMetadata": {"style": style}} if style else {})}
    body = {"contents": [{"role": "user", "parts": [part]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": name or V.get("name", "Charon")}}}}}
    said = ""
    for wait in (0, 3, 8, 20):
        time.sleep(wait)
        try: r = vx.generate(V.get("model", MODEL), body, location="global")
        except Exception as e: said = vx.clean(repr(e)); continue                                        # the line was lost, or it took too long
        said = f"{r.status_code} " + vx.clean(" ".join(r.text.split()))
        if r.ok:
            for p in (r.json().get("candidates") or [{}])[0].get("content", {}).get("parts", []):
                if "inlineData" in p:
                    b = base64.b64decode(p["inlineData"]["data"])
                    if b[:4] == b"RIFF": return b
                    o = io.BytesIO()                                                                 # bare samples, as some models send them: 24000 a second
                    with wave.open(o, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(int((re.search(r"rate=(\d+)", p["inlineData"].get("mimeType", "")) or [0, 24000])[1])); w.writeframes(b)
                    return o.getvalue()
        elif r.status_code not in (429, 500, 503):
            break
    raise RuntimeError(said[:300])


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("scenes", nargs="*"); a.add_argument("--takes", type=int); a.add_argument("--try", dest="voices", nargs="+", default=[]); a = a.parse_args()
    if ENGINE != "gemini": sys.exit(f'the voice is "{ENGINE}", nothing to make here' + (": put one recording for each scene into assets/voice/takes" if ENGINE == "file" else ""))
    ids = [s["id"] for s in SCRIPT["scenes"]]; bad = [n for n in a.scenes if n not in ids]
    if bad: sys.exit(f"no such scene: {' '.join(bad)} (there are {' '.join(ids)})")
    scenes = [s for s in SCRIPT["scenes"] if not a.scenes or s["id"] in a.scenes]; (ROOT / "build/voice/try").mkdir(exist_ok=True); jobs = []
    if empty := [s["id"] for s in scenes if not text_of(s).strip()]: sys.exit(f"nothing to say yet in: {' '.join(empty)}. Write the lines in script/script.json first (\"say\")")
    if a.voices: jobs = [(scenes[0], try_of(scenes[0], n, k), n) for n in a.voices for k in range(2)]
    else:
        for s in scenes:
            if not a.scenes and not a.takes and (k := decided(s)) is not None: print(f"{s['id']}: take {k} is chosen"); continue
            jobs += [(s, path_of(s, k), None) for k in range(a.takes or 3) if not made(s, k)]
    todo = [j for j in jobs if not j[1].exists()]; lost = []
    if todo:
        from vertex import Google
        vx = Google()
        def one(j):
            s, f, n = j
            try: f.write_bytes(speak(vx, text_of(s), s.get("style", V.get("style", "")), n))
            except RuntimeError as e: return j, f"NOT MADE: {e}"
            return j, f"{f.stat().st_size / 48000:.1f} s"
        with cf.ThreadPoolExecutor(6) as ex:
            for j, said in ex.map(one, todo): print(j[1].name, said, flush=True); said.startswith("NOT") and lost.append(j)
    if a.voices: print("now .venv/bin/python tools/voice_check.py " + " ".join(str(j[1].relative_to(ROOT)) for j in jobs if j[1].exists()) + '\nthe best one becomes "name" in script/script.json'); sys.exit(1 if len(lost) == len(jobs) else 0)
    if none := [s["id"] for s in scenes if not takes(s)]: sys.exit("not one take of: " + " ".join(none))
