"""Finds when every word is spoken and lays the scenes on one time line: python tools/timeline.py

The chosen take of a scene is matched to the reference reading (its word times are known) with dynamic time warping on log-mel frames. With the voice "edge" the reading is the voice itself;
without a reading (no internet, or "reader": false because the text must not leave this computer) the words are spread over the sounding parts by their number of letters: good to about a quarter of a second.
In : script/script.json, the takes (tools/voice.py) and the readings (tools/edge_ref.py).
     A scene: "before" and "after" (seconds of quiet), "take" (number of the chosen one). A line: "say", "show", "wait" (seconds more before it, may be negative), "secs" (how long it stands, only without a voice), "hits" (seconds in the take, or in the recording, of words whose measured time is wrong: {"thousand": 3.42}).
     With the voice "recording" (film.py recording: one finished recording of everything) each line says itself when it is spoken, "at" and "to" in seconds of the recording; nothing is moved or cut.
Out: build/timeline.json (scenes, lines, words with seconds in the film; src = where the line starts in its take) and build/voice/voice.wav (48 kHz, the whole voice in its place).
     The chosen takes are kept in assets/voice/takes, so that the same film can be made in every copy of this folder.
"""
import json, pathlib, re, subprocess, sys, unicodedata, wave
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import voice
ROOT = voice.ROOT; S = voice.SCRIPT; SR = 16000; HOP = 160; FPS = 30
MADE = json.loads(M.read_text("utf-8"))["scenes"] if (M := ROOT / "film/scenes/timeline.json").exists() else []; PHASE = {s["id"]: n["t0"] if n else s["t1"] for s, n in zip(MADE, MADE[1:] + [None])}   # where the scene after each one began when the pictures were made
bare, spoken = voice.bare, voice.spoken; missing = []

def load(path, sr=SR):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()

def mel(x, bands=40, n=512):
    x = np.append(x[0], x[1:] - .97 * x[:-1]); f = np.lib.stride_tricks.sliding_window_view(np.pad(x, (n // 2, n // 2)), 400)[::HOP] * np.hanning(400)
    p = np.abs(np.fft.rfft(f, n)) ** 2
    m = lambda h: 2595 * np.log10(1 + h / 700); e = 700 * (10 ** (np.linspace(m(80), m(7600), bands + 2) / 2595) - 1); b = np.fft.rfftfreq(n, 1 / SR)
    w = np.maximum(0, np.minimum((b - e[:-2, None]) / (e[1:-1, None] - e[:-2, None]), (e[2:, None] - b) / (e[2:, None] - e[1:-1, None])))
    s = np.log(p @ w.T + 1e-6); s = np.maximum(s, s.max() - 12)
    from scipy.fft import dct
    c = dct(s, axis=1, norm="ortho")[:, 1:14]; c = (c - c.mean(0)) / (c.std(0) + 1e-6)
    d = np.gradient(c, axis=0); en = s.mean(1, keepdims=True); en = (en - en.mean()) / en.std()
    return np.hstack([c, d * 1.5, en * 2.2])

def dtw(a, b):
    """The path between frames of a and b (indices of b for every frame of a)."""
    na, nb = len(a), len(b); A = (a ** 2).sum(1)[:, None]; C = np.sqrt(np.maximum(A + (b ** 2).sum(1)[None] - 2 * a @ b.T, 0)).astype(np.float32)
    D = np.full((na, nb), np.inf, np.float32); T = np.zeros((na, nb), np.uint8); D[0, 0] = C[0, 0]
    for k in range(1, na + nb - 1):
        i = np.arange(max(0, k - nb + 1), min(na, k + 1)); j = k - i
        up = np.where(i > 0, D[i - 1, j], np.inf); le = np.where(j > 0, D[i, j - 1], np.inf); di = np.where((i > 0) & (j > 0), D[i - 1, j - 1], np.inf)
        o = np.stack([di, up + .15 * C[i, j], le + .15 * C[i, j]]); t = o.argmin(0); D[i, j] = o[t, np.arange(len(i))] + C[i, j]; T[i, j] = t
    i, j = na - 1, nb - 1; out = np.zeros(na, int); 
    while True:
        out[i] = j
        if i == 0 and j == 0: break
        t = T[i, j]; i, j = (i - 1, j - 1) if t == 0 else (i - 1, j) if t == 1 else (i, j - 1)
    return out

def runs_of_silence(x, sr, thr=None):
    n = int(sr * .01); e = np.sqrt(np.convolve(x ** 2, np.ones(n * 2) / (n * 2), "same"))[::n]; thr = thr or max(.006, np.percentile(e, 95) * .055)
    out, c = [], 0
    for i, z in enumerate(np.append(e < thr, False)):
        if z: c += 1
        else:
            if c >= 9: out.append(((i - c) * .01, i * .01))
            c = 0
    return out, thr

def sources(scene):
    """The chosen take of a scene and the reading with known word times (or None), both of the text as it is now."""
    k = voice.chosen(scene); e = voice.ENGINE
    if k is None: sys.exit(f"{scene['id']}: nobody has chosen between the takes {voice.takes(scene)} yet. .venv/bin/python tools/voice_check.py {scene['id']} lets a listener choose; or listen to build/voice/takes/{scene['id']}_* yourself and write the number of the best one as \"take\" into script/script.json")
    take, marks = voice.made(scene, k), voice.reading(scene)
    if not take:
        there = voice.takes(scene) if e == "gemini" else []
        sys.exit(f"{scene['id']}: " + (f'take {k} is not there for this text, only {there}. Listen to them in build/voice/takes and write the number of the best one as "take" in script/script.json.' if there else "nobody has spoken this text yet: " + {"gemini": f".venv/bin/python tools/voice.py {scene['id']}", "edge": ".venv/bin/python tools/edge_ref.py", "file": f"put the recording into assets/voice/takes/{scene['id']}.wav"}[e]))
    if not marks and e == "gemini" and voice.V.get("reader") is not False: sys.exit(f"{scene['id']}: there is no reference reading of this text yet: .venv/bin/python tools/edge_ref.py")
    if not marks: print(f"  {scene['id']}: no reference reading, the times of the words are estimated")
    return take, marks, voice.REF / f"{scene['id']}.mp3"

def guess(x, sil, text):
    """Without a reading: every letter gets the same share of the time in which there is a voice."""
    n = len(x) / SR; loud = []; p = 0.
    for a, b in [(a, b) for a, b in sil if b - a > .12] + [(n, n)]:
        if a > p + .02: loud.append((p, a))
        p = b
    whole = sum(b - a for a, b in loud) or 1; words = [m for m in re.finditer(r"\S+", text)]; total = sum(len(bare(w[0])) for w in words) or 1; done = 0; out = []
    def at(share):
        s = share * whole
        for a, b in loud:
            if s <= b - a + 1e-6: return a + s
            s -= b - a
        return loud[-1][1] if loud else n
    for w in words: k = len(bare(w[0])); out.append([at(done / total + 1e-4), max(.05, at((done + k) / total) - at(done / total + 1e-4)), w[0]]); done += k
    return out

def align(scene):
    take, ref, reading = sources(scene); x = load(take)
    if ref and take != reading:
        y = load(reading); path = dtw(mel(y), mel(x)); at = lambda t: path[min(len(path) - 1, max(0, int(round(t * SR / HOP))))] * HOP / SR
    else: at = lambda t: min(t, len(x) / SR)
    sil, thr = runs_of_silence(x, SR)
    full = "".join(bare(l["say"]) for l in scene["lines"])
    marks, p = [], 0                                    # place in the text -> seconds
    ref = ref or guess(x, sil, " ".join(voice.plain(l["say"]) for l in scene["lines"]))
    for t0, d, w in ref:
        w = bare(w)
        if not w: continue
        q = full.find(w, p); 
        if q < 0 or q - p > 12: continue
        marks.append((q, at(t0 + .02))); marks.append((q + len(w), at(t0 + d))); p = q + len(w)
    marks.append((len(full), (sil[-1][0] if sil and sil[-1][1] > len(x) / SR - .06 else len(x) / SR)))
    def time(pos):
        prev = [m for m in marks if m[0] <= pos] or [(0, marks[0][1])]; nxt = [m for m in marks if m[0] >= pos] or [marks[-1]]
        exact = [m for m in marks if m[0] == pos]
        if exact: return exact[-1][1]
        a, b = prev[-1], nxt[0]; return a[1] + (b[1] - a[1]) * (pos - a[0]) / max(1, b[0] - a[0])
    def snap(t):                                        # a word that begins after a breath begins where the sound begins
        best = [e for s0, e in sil if s0 - .12 <= t <= e + .16]
        return best[0] if best else t
    lines, pos = [], 0
    for l in scene["lines"]:
        say = bare(l["say"]); chunks, p = [], 0
        for txt, big, line_no in pieces(l["show"]):
            key = spoken(txt); q = say.find(key, p)
            if q < 0: missing.append(f'{scene["id"]}: "{txt}" is on the screen, but nothing like it is spoken there'); q = p
            chunks.append({"text": txt, "big": big, "row": line_no, "t": round(l.get("hits", {}).get(txt, snap(time(pos + q))), 3)}); p = q + len(key) if q >= p else p
        a = snap(time(pos)); pos += len(say); b = time(pos); ends = [s0 for s0, e in sil if s0 - .3 <= b <= e + .25]; b = ends[0] if ends else b
        lines.append({"say": voice.plain(l["say"]), "t0": round(a, 3), "t1": round(b, 3), "words": chunks})
    for l in lines:
        ts = [w["t"] for w in l["words"]]
        for i in range(1, len(ts)): ts[i] = max(ts[i], ts[i - 1] + .08)
        for w, t in zip(l["words"], ts): w["t"] = round(min(t, l["t1"] - .05), 3)
    return take, lines, len(x) / SR

def pieces(show):
    """"Why does | / *bread* | rise?" -> [(text, big, row)]. A break or a big word without its own | is understood too: "Why does / *bread* rise?" is the same."""
    out, row = [], 0; show = re.sub(r"\*([^*|]+)\*([.,!?;:…။၊]*)", r" | *\1\2* | ", re.sub(r"(?<=\s)/(?=\s)", " | / ", show))
    for c in show.split("|"):
        c = c.strip()
        if c.startswith("/"): row += 1; c = c[1:].strip()
        if c: out.append((c.strip("*").strip(), len(c) > 1 and c[0] == c[-1] == "*", row))
    return out

def silent(scene):
    """The lines of a scene without a voice: as long as people need to read them, about 14 letters in a second."""
    t, lines = 0., []
    for l in scene["lines"]:
        chunks = [{"text": txt, "big": big, "row": row} for txt, big, row in pieces(l["show"])]
        count = lambda s: sum(unicodedata.category(c)[0] in "LN" for c in s); k = [max(1, count(c["text"])) for c in chunks]; long = l.get("secs") or max(1.6, .9 + sum(k) / 14); come = min(long * .55, .16 * len(k) + sum(k) / 26); at = 0
        for c, n in zip(chunks, k): c["t"] = round(t + at, 3); at += come * n / sum(k)
        lines.append({"say": l.get("say") or " ".join(c["text"] for c in chunks), "t0": round(t, 3), "t1": round(t + long, 3), "words": chunks}); t += long + .35
    return None, lines, t

def recorded():
    """One recording for the whole film: its second 12.4 is second 12.4 of the film. The words of a line share its time by their letters."""
    x = load(ROOT / voice.V["file"], 48000); end = round(len(x) / 48000 * FPS) / FPS; begin = [0.] + [round((sc["lines"][0]["at"] - .12) * FPS) / FPS for sc in S["scenes"][1:]] + [end]; out = []; last = 0
    for sc, a, b in zip(S["scenes"], begin, begin[1:]):
        L = []
        for l in sc["lines"]:
            say = bare(l["say"]); p = 0; words = []
            if not last - .01 <= l["at"] < l["to"] <= end + 1: sys.exit(f"{sc['id']}: \"{l['say'][:40]}\" is at {l['at']} to {l['to']}: after the line before it, and inside of the recording ({end:.1f} s)?")
            for txt, big, row in pieces(l["show"]):
                key = spoken(txt); q = say.find(key, p)
                if q < 0: missing.append(f'{sc["id"]}: "{txt}" is on the screen, but nothing like it is spoken there'); q = p
                words.append({"text": txt, "big": big, "row": row, "t": round(l.get("hits", {}).get(txt, l["at"] + (l["to"] - l["at"]) * q / max(1, len(say))), 3)}); p = q + len(key)
            L.append({"say": voice.plain(l["say"]), "t0": l["at"], "t1": round(min(l["to"], b), 3), "src": l["at"], "words": words}); last = l["at"]
        out.append({"id": sc["id"], "t0": round(a, 3), "t1": round(b, 3), "lines": L})
    return out, x, end

if __name__ == "__main__":
    (ROOT / "build/voice").mkdir(parents=True, exist_ok=True); t, out, clips = 0.0, [], []; up = lambda x: np.ceil(x * FPS - .05) / FPS
    for sc in S["scenes"] if voice.ENGINE != "recording" else []:
        mute = voice.ENGINE == "none"; take, lines, dur = silent(sc) if mute else align(sc); x = np.zeros(1, np.float32) if mute else load(take, 48000)
        start = t + sc.get("before", .8 if t else .3); shift = start - lines[0]["t0"]; L = []
        for i, l in enumerate(lines):
            cut = 0 if i == 0 else (lines[i - 1]["t1"] + l["t0"]) / 2
            if i: shift += max(sc["lines"][i].get("wait", 0), .08 - (l["t0"] - lines[i - 1]["t1"]))                       # a negative wait takes a pause out, but words never run into each other
            nxt = (l["t1"] + lines[i + 1]["t0"]) / 2 if i + 1 < len(lines) else dur
            if i and sc["lines"][i].get("wait", 0) < 0: cut = max(cut, l["t0"] - .06)
            if i + 1 < len(lines) and sc["lines"][i + 1].get("wait", 0) < 0: nxt = min(nxt, l["t1"] + .10)
            if not mute: clips.append((cut + shift, x[int(cut * 48000):int(nxt * 48000)]))
            L.append({"say": voice.plain(l["say"]), "t0": round(l["t0"] + shift, 3), "t1": round(l["t1"] + shift, 3), "src": round(l["t0"], 3), "words": [{**w, "t": round(w["t"] + shift, 3)} for w in l["words"]]})
        end = L[-1]["t1"] + sc.get("after", 1.2); was = PHASE.get(sc["id"])
        end = was + np.ceil((end - was) * FPS - .05) / FPS if was is not None and abs(end - was) > .001 else was if was is not None else up(end)      # scenes begin with a whole picture; those after a changed one move by whole pictures: what was drawn of them still fits
        out.append({"id": sc["id"], "t0": round(float(t), 3), "t1": round(float(end), 3), "lines": L}); t = float(end)
    whole = None
    if voice.ENGINE == "recording": out, whole, t = recorded()
    if missing: sys.exit("words of the screen that are not in the spoken text (numbers and foreign words need their reading under \"read\" in script/script.json):\n  " + "\n  ".join(missing))
    n = int(t * 48000) + 1; v = np.zeros(n, np.float32)
    if whole is not None: v[:len(whole)] = whole[:n]
    for at, x in clips:
        x = x.copy(); f = min(len(x) // 3, 480); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
        i = max(0, int(at * 48000)); m = min(len(x), n - i); v[i:i + m] += x[:m]
    with wave.open(str(ROOT / "build/voice/voice.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes((np.clip(v, -1, 1) * 32767).astype(np.int16).tobytes())
    for sc in S["scenes"] if voice.ENGINE == "gemini" else []:
        n = voice.chosen(sc); f = voice.path_of(sc, n); "take" in sc or voice.choose(sc, n)                                        # before the times: film.py knows by the hour of the files what is old
        k = voice.KEPT / f"{f.stem}.flac"; k.parent.mkdir(parents=True, exist_ok=True)
        if not k.exists(): subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-compression_level", "12", str(k)], check=True)
    (ROOT / "build/timeline.json").write_text(json.dumps({"duration": round(t, 3), "scenes": out}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{int(t // 60)}:{t % 60:04.1f}")
    for s in out: print(f"{s['id']:8s} {s['t0']:7.2f} {s['t1']:7.2f}  {s['t1'] - s['t0']:5.1f}")
