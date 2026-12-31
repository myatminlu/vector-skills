"""Music for the film by Google's Lyria: python tools/music.py [--takes 1] [--say]          (tools/film.py music does it)

The same account as the voice (tools/vertex.py), only a key of Agent Platform cannot do it. About $0.10 for each piece (December 2026), so ask for few; it is an offer beside the music that sound/make.py plays by itself.
sound/plan.json: {"score": "marimba, soft pizzicato, warm bamboo flute, gentle and curious", "bpm": 96, "scenes": {"hook": "curious", "end": "bright"}}: "score" says instruments and feeling,
the moods of the scenes with their seconds are added by this program, so that the music turns where the story turns. Never the name of an artist or a song.
Out: assets/music/score-<number>.wav, each with its line in assets/credits.json; "file" in sound/plan.json takes the first. Every piece carries the inaudible mark SynthID: say in the description that the music is made by AI.
--say prints only what would be asked for.
"""
import argparse, base64, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
R = pathlib.Path(__file__).resolve().parent.parent; STUDIO = "lyria-4", "lyria-3.5"; VERTEX = "lyria-4", "lyria-3-pro-preview"      # December 2026: AI Studio has Lyria 4, Vertex may still have only 3
FEEL = {"curious": "curious, light plucked notes, a question in the air", "light": "friendly, moving on", "warm": "warm, flowing", "calm": "calm, spacious", "tech": "precise pulse, modern", "bright": "bright, open, the happiest part", "tense": "low, sparse, tense", "none": "nearly silent, one long soft note"}


def wish(plan, scenes, long):
    """What is asked for: feeling, tempo, and what happens at which second."""
    at = lambda t: f"{int(t) // 60}:{int(t) % 60:02d}"; whole = max(46, long + 2); part = []
    for s in scenes:
        m = plan.get("scenes", {}).get(s["id"], "warm")
        if part and part[-1][2] == m: part[-1][1] = s["t1"]
        else: part.append([s["t0"], s["t1"], m])
    rows = [f"[{at(a)} - {at(b)}] {FEEL.get(m, m)}" for a, b, m in part]
    return (f"Instrumental background music for a narrated film, {round(whole)} seconds. {plan.get('score', 'marimba, soft pizzicato strings, light hand percussion, warm and curious')}. Around {plan.get('bpm', 100)} BPM. "
            "It lies under a speaking voice: no vocals, no lead melody that fights with speech, few notes between 300 and 3000 Hz, a steady level, no long intro: it is there from the first second.\n" + "\n".join(rows) + f"\n[{at(long)}] comes to rest with a soft last chord.\nInstrumental only.")


def sounds(x):
    """Every piece of sound in an answer, however deep it lies: the two doors of Google pack it differently."""
    if isinstance(x, dict):
        if isinstance(d := x.get("data"), str) and len(d) > 10000: yield base64.b64decode(d)
        for v in x.values(): yield from sounds(v)
    elif isinstance(x, list):
        for v in x: yield from sounds(v)


def told(x):
    """What an answer without sound says of itself: its status, reasons, and the beginning of its words. Without this a paid call that failed teaches nothing."""
    out = []
    def walk(x, k=""):
        if isinstance(x, dict): [walk(v, n) for n, v in x.items()]
        elif isinstance(x, list): [walk(v, k) for v in x]
        elif isinstance(x, str) and k in ("status", "finishReason", "blockReason", "code", "message", "type", "text", "uri"): out.append(f"{k} {' '.join(x.split())[:90]}")
    walk(x); return "; ".join(dict.fromkeys(out))[:500] or "an empty answer"


def ask(vx, text):
    """The sound of one piece, and which model made it."""
    if vx.way == "VERTEX_API_KEY": sys.exit("no music with a key of Agent Platform: the address of Lyria there needs the project of a service account. Ask the user for a key of AI Studio (GEMINI_API_KEY) or the JSON file of a service account; the film has its own music from sound/make.py without this")
    said = ""
    for m in STUDIO if vx.key else VERTEX:
        r = vx.generate(m, {"contents": [{"role": "user", "parts": [{"text": text}]}], "generationConfig": {"responseFormat": {"audio": {"mimeType": "AUDIO_WAV"}}}}, location="global", limit=300) if vx.key else vx.interact(m, text)
        if r.ok:
            if b := next(sounds(r.json()), None): return b, m
            said += f"\n{m}: answered, but without sound, and it may have cost money. It says: {vx.clean(told(r.json()))}\n  Refused? No artist, no song, no words of others in \"score\". Do not try again and again: ask the user before the next try"; break
        else: said += f"\n{m}: " + vx.clean(f"{r.status_code} " + " ".join(r.text.split()))[:220]
        if not r.ok and r.status_code not in (400, 404): break
    sys.exit("no music:" + said + "\nthe film has its own music from sound/make.py without this")


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--takes", type=int, default=1); a.add_argument("--say", action="store_true"); a = a.parse_args()
    f = R / "sound/plan.json"; plan = json.loads(f.read_text("utf-8")) if f.exists() else {}; T = json.loads((R / "build/timeline.json").read_text("utf-8")); text = wish(plan, T["scenes"], T["duration"])
    if a.say: print(text); sys.exit()
    from vertex import Google
    vx = Google(); D = R / "assets/music"; D.mkdir(parents=True, exist_ok=True); C = R / "assets/credits.json"; made = []
    for _ in range(a.takes):
        b, m = ask(vx, text); k = 1
        while any(D.glob(f"score-{k}.*")): k += 1
        g = D / f"score-{k}.{'wav' if b[:4] == b'RIFF' else 'mp3'}"; g.write_bytes(b); made.append(g.relative_to(R).as_posix()); K = json.loads(C.read_text("utf-8")) if C.exists() else {}
        K[made[-1]] = {"title": "Music of this film", "author": f"made with Google {m}", "licence": "made for this film", "source": "https://ai.google.dev/gemini-api/terms", "name": False}; C.write_text(json.dumps(K, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"); print(f"{made[-1]}  {len(b) / 1e6:.1f} MB, {m}", flush=True)
    if not plan.get("file"): plan["file"] = made[0]; f.write_text(json.dumps(plan, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"); print(f'sound/plan.json: "file": "{made[0]}" (take it out again for the music of sound/make.py)')
