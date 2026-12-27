"""Does tools/parts.py see every change that makes a drawn scene old? python3 tools/parts_test.py   (no studio needed: a small film of three scenes in a temporary folder)"""
import hashlib, json, os, pathlib, shutil, subprocess, sys, tempfile
HERE = pathlib.Path(__file__).resolve().parent; D = pathlib.Path(tempfile.mkdtemp(prefix="parts")); PHOTO = {"a": "assets/photo/one.webp", "b": "assets/photo/two.webp", "c": "assets/photo/two.webp"}
def put(f, text): (D / f).parent.mkdir(parents=True, exist_ok=True); (D / f).write_text(text, encoding="utf-8")
def run(*a, stdin=None, **env): return subprocess.run([sys.executable, str(D / "tools/parts.py"), *a], input=stdin, capture_output=True, text=True, env={**{k: v for k, v in os.environ.items() if k != "N"}, **env})
def old(**env): return " ".join(run(**env).stdout.split())
def times(move=0, word="ချစ်ပ်", late=0): return json.dumps({"scenes": [{"id": k, "t0": 10 * i + move * (i > 0), "t1": 10 * i + 10 + move, "lines": [{"t0": 10 * i + 2 + move * (i > 0), "t1": 10 * i + 5 + move * (i > 0), "words": [{"t": 10 * i + 2 + move * (i > 0) + late * (k == "b"), "text": word if k == "b" else "သဲ", "big": 0, "row": 0}]}]} for i, k in enumerate("abc")]})
def draw(k, **env):                                                                                # as tools/render.sh does it: the browser asks for all the code, and for the photo of this scene
    put(f"build/parts/{k}.mp4", ""); fs = ["build/timeline.json", "film/index.html", "film/film.js", "film/scenes/timeline.json", *(f"film/scenes/{x}.js" for x in "abc"), "engine/three.js", "assets/fonts/Z.ttf", PHOTO[k], *(["film/scenes/names.json"] if k == "c" else [])]
    r = run("--drawn", k, stdin=json.dumps({f: hashlib.sha1((D / f).read_bytes()).hexdigest() for f in fs}), **env); assert r.returncode == 0, r.stderr
try:
    put("tools/parts.py", (pathlib.Path(sys.argv[1]) if sys.argv[1:] else HERE / "parts.py").read_text("utf-8"))
    for f in ("film/film.js", "film/index.html", "film/look_x.js", "film/scenes/names.json", "engine/three.js", "assets/fonts/Z.ttf", "assets/photo/one.webp", "assets/photo/two.webp", "assets/photo/three.webp"): put(f, f)
    for k in "abc": put(f"film/scenes/{k}.js", f"export default S => {{\n  S.shot(S.t0, b, {{ via: 'zoom', sfx: [[1, 'x']], board: async B => {{}} }});\n  S.shot(b, c, {{ via: 'cut', free: async P => {{}} }});\n}};\n")
    put("build/timeline.json", times()); put("film/scenes/timeline.json", times()); assert old() == "a b c"; [draw(k) for k in "abc"]; assert old() == "", run().stderr
    def changed(what, f, new, want):                                                               # one change, which scenes it makes old, and back again
        was = (D / f).read_bytes(); put(f, new(was.decode())) if new else (D / f).unlink(); got = old(); (D / f).write_bytes(was); assert got == want, f"{what}: {got or 'nothing'} instead of {want or 'nothing'}"; assert old() == ""; print("ok ", what, "->", want or "nothing")
    more = lambda t: t + " "
    changed("a photo of one scene", "assets/photo/one.webp", more, "a"); changed("a photo of two scenes", "assets/photo/two.webp", more, "b c"); changed("a photo that is gone", "assets/photo/one.webp", None, "a"); changed("a photo that no scene shows", "assets/photo/three.webp", more, "")
    changed("a font", "assets/fonts/Z.ttf", more, "a b c"); changed("the page with the rules of the fonts", "film/index.html", more, "a b c"); changed("shared code", "film/film.js", more, "a b c"); changed("three.js", "engine/three.js", more, "a b c"); changed("code that only looks at one thing", "film/look_x.js", more, "")
    changed("inside a scene", "film/scenes/b.js", more, "b"); changed("how a scene begins", "film/scenes/b.js", lambda t: t.replace("'zoom'", "'dip'"), "a b"); changed("the names at the end of the film", "film/scenes/names.json", more, "c")
    # the options of the first shot of b that the last pictures of a are made with: via, hit, tone. However they are written, a is old when one changes, and not when only b itself does
    def begins(what, text, *cases):
        put("film/scenes/b.js", "import { full, ACCENT } from '../kit.js';   // S.shot(t0, x, { via: 'dip' }) it's only told here\nexport default S => {\n  const { t0, t1 } = S, M = 1080;\n" + text + "\n};\n"); draw("a"); draw("b"); assert old() == ""
        for x, y, want in cases: assert text.count(x) == 1, x; changed(f"{what}: {x} is {y or 'gone'}", "film/scenes/b.js", lambda t: t.replace(x, y), want)
    begins("a board", "  S.shot(t0, 13, { via: 'zoom', hit: [40, M * .2], tone: '#c00', land: [5, 5], board: async B => { B.add(1, { x: 7 }); } });\n  S.shot(13, t1, { via: 'cut', hit: [9, 9], board: async B => {} });",
           ("[40, M", "[50, M", "a b"), ("tone: '#c00', ", "", "a b"), ("'zoom'", "'iris'", "a b"), ("M * .2", "M * .3", "a b"), ("land: [5, 5]", "land: [6, 5]", "b"), ("x: 7", "x: 8", "b"), ("[9, 9]", "[8, 9]", "b"), ("'cut'", "'dip'", "b"))
    begins("options behind the picture", "  S.shot(t0, t1, { free: async ui => { ui.say(`${[1, 2].map(x => `(${x}`)}`); /* } */ return () => ({ via: 'no' }); }, sfx: [], via: 'zoom', hit: [40, 7] });", ("[40, 7]", "[41, 7]", "a b"), ("'zoom'", "'pull'", "a b"), ("'no'", "'yes'", "b"), ("sfx: []", "sfx: [1]", "b"))
    begins("a name for the spot", "  const eye = [40, up], up = M * .2, other = 3;\n  S.shot(t0, t1, { via: 'zoom', hit: eye, board: async B => {} });", ("[40, up]", "[41, up]", "a b"), ("M * .2", "M * .3", "a b"), ("other = 3", "other = 4", "b"))
    begins("a look", "  S.shot(t0, t1, full('sea', { photo: true, via: 'iris', tone: ACCENT, hit: [1, 2], ui: async ui => { ui.add(3); } }));", ("[1, 2]", "[1, 3]", "a b"), ("tone: ACCENT", "tone: '#0c0'", "a b"), ("full(", "ACCENT(", "a b"), ("add(3)", "add(4)", "b"), ("'sea'", "'lake'", "b"))
    begins("what the text does not tell", "  let spot = [1, 2]; spot = [3, 2];\n  S.shot(t0, t1, { via: 'zoom', hit: spot, board: async B => {} });", ("[3, 2]", "[4, 2]", "a b")); begins("shots that a look makes", "  burst(S, t0, 13, ['one'], { via: 'zoom' });\n  S.shot(13, t1, { via: 'cut', board: async B => {} });", ("'zoom'", "'dip'", "a b"))
    begins("options from elsewhere", "  const base = { hit: [1, 2] };\n  S.shot(t0, t1, { via: 'zoom', ...base, board: async B => {} });", ("[1, 2]", "[1, 3]", "a b")); put("film/scenes/b.js", "export default S => { S.shot(S.t0, S.t1, { via: 'zoom', board: async B => {} }); };\n"); draw("a"); draw("b"); assert old() == ""
    changed("another word", "build/timeline.json", lambda t: times(word="ပုံဆောင်ခဲ"), "b"); changed("a word that comes later", "build/timeline.json", lambda t: times(late=.2), "b"); changed("scenes that only moved along", "build/timeline.json", lambda t: times(move=2), "a")
    changed("the seconds that a scene was written in", "film/scenes/timeline.json", lambda t: times(late=.2), "b")
    draw("b", N="4"); assert old() == "b" and old(N="4") == ""; run("b"); assert old() == "b"; draw("b"); assert old() == ""; print("ok  a draft is not taken for the film")
    put("film/film.js", "new"); assert old() == "a b c"; run("a", "c"); assert old() == "b"; put("film/film.js", "newer"); assert old() == "a b c"; draw("b"); run("a", "c"); assert old() == ""; print("ok  noted by hand, until the next change")
    (D / "build/parts/c.mp4").unlink(); assert old() == "c"; (D / "build/parts/b.json").unlink(); assert old() == "b c"; assert run("b").returncode != 0; print("ok  a film or a note that is missing")
    r = run("--drawn", "a", stdin=json.dumps({"build/timeline.json": "other"})); assert r.returncode != 0 and "draw it again" in r.stderr; print("ok  times that changed while it was drawn")
    # a scene in pieces: what is drawn stays, a change makes the pieces old too, and the joined film has every frame
    draw("b"); draw("c"); assert old() == ""; (D / "build/parts/a.mp4").unlink(); (D / "build/parts/a.json").unlink(); todo = lambda: [l.split() for l in run("--todo", "a").stdout.splitlines()]; assert len(todo()) == 10 and todo()[0] == ["0", "30", "0.0", "1.0"], todo()
    def part(a, b):
        f = D / f"build/parts/a/{a}-{b}.mp4"; f.parent.mkdir(exist_ok=True); subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color=c=red:s=64x64:r=30", "-frames:v", str(b - a), "-c:v", "libx264", "-preset", "veryfast", "-g", "30", "-pix_fmt", "yuv420p", str(f)], check=True)
        r = run("--piece", "a", str(a), str(b), stdin=json.dumps({f: hashlib.sha1((D / f).read_bytes()).hexdigest() for f in ["build/timeline.json", "film/film.js", "film/scenes/timeline.json", "film/scenes/a.js", PHOTO["a"]]})); assert r.returncode == 0, r.stderr
    part(0, 90); part(120, 150); assert [l[:2] for l in todo()] == [["90", "120"], *([str(a), str(a + 30)] for a in range(150, 300, 30))], todo(); assert "120 of 300 frames" in run().stderr; assert run("--join", "a").returncode != 0
    put("assets/photo/one.webp", "x"); assert len(todo()) == 10; put("assets/photo/one.webp", "assets/photo/one.webp"); assert len(todo()) == 6, todo()
    [part(int(a), int(b)) for a, b, *_ in todo()]; assert todo() == [] and old() == "a"; r = run("--join", "a"); assert r.returncode == 0, r.stderr; assert old() == "" and not (D / "build/parts/a").exists()
    n = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(D / "build/parts/a.mp4")], capture_output=True, text=True).stdout.strip().strip(","); assert n == "300", n; print("ok  a scene in pieces, joined:", n, "frames")
    print("parts fine")
finally: shutil.rmtree(D)
