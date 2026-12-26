"""The voice of the film: python tools/voice.py [scene ...] [--takes 2]

script/script.json says who speaks: "voice": {"engine": ...}
  gemini  Google's text to speech, the best for Burmese so far. Needs an account (tools/vertex.py): VERTEX_ENV_FILE or GEMINI_API_KEY. Several takes, no two are the same.
  edge    the reading voice of Microsoft Edge: free, no account, good enough for a first version. "reader" takes another voice (my-MM-NilarNeural, my-MM-ThihaNeural; all: .venv/bin/edge-tts --list-voices). The text goes to Microsoft.
  file    your own recording: assets/voice/takes/<scene>.wav (or m4a, mp3, flac, mov, mp4), one file for each scene
  none    no voice: the words stand as long as people need to read them ("secs" of a line sets it by hand)
Every scene is spoken as one paragraph, so the melody of the voice flows. A take has the hash of its text and style in its name, so nothing is made twice and nothing old is taken for new.
The takes that the film uses are kept in assets/voice/takes (tools/timeline.py puts them there): a take cannot be made again.
"""
import argparse, base64, concurrent.futures as cf, hashlib, io, json, pathlib, re, sys, time, unicodedata, wave
sys.path.insert(0, str(pathlib.Path(__file__).parent))

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = json.loads((ROOT / "script/script.json").read_text())
TAKES = ROOT / "build/voice/takes"; TAKES.mkdir(parents=True, exist_ok=True); KEPT = ROOT / "assets/voice/takes"; REF = ROOT / "assets/voice/ref"
MODEL = "gemini-3.8-flash-tts"                                                                      # of December 2026; "model" under "voice" takes another one
V = SCRIPT["voice"]; ENGINE = V.get("engine", "edge")
LANG = json.loads((ROOT / "film.json").read_text()).get("lang", "my")
READER = V.get("reader") or (V["name"] if ENGINE == "edge" and "Neural" in V.get("name", "") else None) or {"my": "my-MM-NilarNeural", "en": "en-US-AriaNeural", "th": "th-TH-PremwadeeNeural", "zh": "zh-CN-XiaoxiaoNeural", "ja": "ja-JP-NanamiNeural", "ko": "ko-KR-SunHiNeural", "hi": "hi-IN-SwaraNeural"}.get(LANG, "en-US-AriaNeural")


RATE = V.get("rate", "+0%") if ENGINE == "edge" else "+0%"                                            # the speed of the voice "edge"; a reading that is only a reference has the usual one


def text_of(scene):
    return "\n".join(l["say"] for l in scene["lines"])


def outside(text):
    """The text as another company may see it: names under "private" in script.json are replaced."""
    for a, b in SCRIPT.get("private", {}).items(): text = text.replace(a, b)
    return text


def bare(text):
    """Only letters and digits, no spaces and signs: what is compared when the words on the screen are looked for in the spoken text."""
    return "".join(c for c in unicodedata.normalize("NFC", text).lower() if unicodedata.category(c)[0] in "LMN")


def spoken(text):
    """The words of the screen as they are said: script.json "read": {"၃ ရက်": "သုံးရက်", "UV": "ယူဗွီ"}. The longest comes first."""
    for a, b in sorted(SCRIPT.get("read", {}).items(), key=lambda x: -len(x[0])): text = text.replace(a, b)
    return bare(text)


def path_of(scene, k):
    style = scene.get("style", V.get("style", "")); name = V.get("name", READER) if ENGINE == "gemini" else READER
    h = hashlib.sha1((text_of(scene) + style + name + V.get("model", ENGINE)).encode()).hexdigest()[:8]
    return TAKES / f"{scene['id']}_{h}_{k}.wav"


def made(scene, k):
    """The file of a take that is there already, or None."""
    if ENGINE == "file": return next((f for x in ("wav", "flac", "m4a", "mp3", "aac", "mov", "mp4") if (f := KEPT / f"{scene['id']}.{x}").exists()), None)
    if ENGINE == "edge": f = REF / f"{scene['id']}.mp3"; return f if reading(scene) else None
    f = path_of(scene, k)
    return next((x for x in (f, KEPT / f"{f.stem}.flac") if x.exists()), None)


def reading(scene):
    """The words of the reference reading (tools/edge_ref.py) with their times, or None when there is none of the text as it is now."""
    f = REF / f"{scene['id']}.json"; r = json.loads(f.read_text()) if f.exists() else {}
    same = (lambda t: " ".join(t.split())) if ENGINE == "edge" else bare                                # a comma more is another pause when this reading is the voice of the film
    return r["marks"] if r.get("reader") == READER and r.get("rate", "+0%") == RATE and same(r.get("text", "")) == same(text_of(scene)) else None


def speak(vx, text, style):
    part = {"text": text, **({"speechMetadata": {"style": style}} if style else {})}
    body = {"contents": [{"role": "user", "parts": [part]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": V.get("name", "Charon")}}}}}
    for wait in (0, 3, 8, 20):
        time.sleep(wait)
        r = vx.generate(V.get("model", MODEL), body, location="global")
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
    raise RuntimeError(vx.clean(f"{r.status_code} " + " ".join(r.text.split()))[:300])


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("scenes", nargs="*"); a.add_argument("--takes", type=int, default=2); a = a.parse_args()
    if ENGINE != "gemini": sys.exit(f'the voice is "{ENGINE}", nothing to make here' + (": put one recording for each scene into assets/voice/takes" if ENGINE == "file" else ""))
    from vertex import Google
    vx = Google(); jobs = [(s, k) for s in SCRIPT["scenes"] if not a.scenes or s["id"] in a.scenes for k in range(a.takes)]
    def one(j):
        s, k = j; f = path_of(s, k)
        if made(s, k):
            return f.name, "there already"
        f.write_bytes(speak(vx, text_of(s), s.get("style", V.get("style", ""))))
        return f.name, f"{f.stat().st_size / 48000:.1f} s"
    with cf.ThreadPoolExecutor(6) as ex:
        for r in ex.map(one, jobs):
            print(*r)
    print('listen to them in build/voice/takes, or let tools/voice_check.py compare them with the script; write the number of the best one as "take" of its scene in script/script.json')
