"""Listens to every take with Gemini and compares what it hears with the script: python tools/voice_check.py

same: how much of the text is there (under .93: look at diff). A machine that listens does not replace a person: ask the user to listen once before the film is published."""
import base64, concurrent.futures as cf, difflib, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from vertex import Google
import voice
OUT = voice.ROOT / "build/voice/heard.json"
heard = json.loads(OUT.read_text()) if OUT.exists() else {}
vx = Google()
MODEL = "gemini-4-hydrogen"
NAME = {"my": "Burmese", "en": "English", "th": "Thai"}.get(voice.LANG, voice.LANG)
PROMPT = (f"This is one narrator who speaks {NAME}. Write down in the script of that language exactly what is said, word for word, also mistakes, repeated or missing words; numbers in words. "
          "Then rate the recording. Answer as JSON: {\"text\": str, \"natural\": 1-10, \"clear\": 1-10, \"warm\": 1-10, \"problems\": str (English, short; empty if none)}")
norm = voice.bare
def one(j):
    s, k = j; f = voice.path_of(s, k)
    if f.name not in heard:
        body = {"contents": [{"role": "user", "parts": [{"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(f.read_bytes()).decode()}}, {"text": PROMPT}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}
        r = vx.generate(MODEL, body, location="global")
        if not r.ok: return f.name, {"error": f"{r.status_code} " + vx.clean(" ".join(r.text.split()))[:200]}
        try: heard[f.name] = json.loads("".join(p.get("text", "") for p in r.json()["candidates"][0]["content"]["parts"]))
        except Exception as e: return f.name, {"error": repr(e)[:200]}
    h = heard[f.name]; h = h[0] if isinstance(h, list) else h
    a, b = norm(voice.text_of(s)), norm(h["text"]); m = difflib.SequenceMatcher(None, a, b, autojunk=False)
    diff = [(a[i1-3:i2+3], b[j1-3:j2+3]) for op, i1, i2, j1, j2 in m.get_opcodes() if op != "equal" and max(i2 - i1, j2 - j1) > 1]
    return f.name, {"same": round(m.ratio(), 3), "natural": h.get("natural"), "clear": h.get("clear"), "warm": h.get("warm"), "problems": h.get("problems"), "diff": diff[:8]}
jobs = [(s, k) for s in voice.SCRIPT["scenes"] for k in range(6) if voice.path_of(s, k).exists()]
with cf.ThreadPoolExecutor(8) as ex:
    for name, res in ex.map(one, jobs): print(name, json.dumps(res, ensure_ascii=False))
OUT.write_text(json.dumps(heard, ensure_ascii=False, indent=1))
