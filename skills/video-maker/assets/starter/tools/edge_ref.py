"""A reading of every scene that says when each word starts (edge-tts): python tools/edge_ref.py

With the voice "edge" it is the voice of the film; with "gemini" and "file" it only helps to find the times of the words in the real voice.
A scene is read again only when its text, the voice or its speed has changed. The readings are kept in assets/voice/ref. The text goes to the read-aloud service of Microsoft Edge: names under "private" in script.json are replaced before."""
import asyncio, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import voice, edge_tts
voice.REF.mkdir(parents=True, exist_ok=True)
async def one(s, sem):
    if voice.reading(s): return s["id"], "kept"
    async with sem:
        for wait in (0, 2, 6):
            await asyncio.sleep(wait); audio, marks = b"", []
            try:
                async for m in edge_tts.Communicate(voice.outside(voice.text_of(s)), voice.READER, boundary="WordBoundary", rate=voice.RATE).stream():
                    if m["type"] == "audio": audio += m["data"]
                    else: marks.append([m["offset"] / 1e7, m["duration"] / 1e7, m["text"]])
                if audio and marks: break
            except Exception as e: err = e
        else: return s["id"], f"NOT READ: {err!r}"[:200]
    (voice.REF / f"{s['id']}.mp3").write_bytes(audio); (voice.REF / f"{s['id']}.json").write_text(json.dumps({"text": voice.text_of(s), "reader": voice.READER, "rate": voice.RATE, "marks": marks}, ensure_ascii=False), encoding="utf-8")
    return s["id"], f"{len(marks)} words"
async def main():
    sem = asyncio.Semaphore(4); bad = 0
    for r in await asyncio.gather(*(one(s, sem) for s in voice.SCRIPT["scenes"])): print(*r); bad += r[1].startswith("NOT")
    sys.exit(1 if bad else 0)
if voice.ENGINE == "none" or voice.V.get("reader") is False: print("no reading needed")
else: asyncio.run(main())
