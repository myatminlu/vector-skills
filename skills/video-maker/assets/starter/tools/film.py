"""Everything about this film with one command: python3 tools/film.py COMMAND      (needs only Python 3.10+; `setup` installs the rest into this folder)

  doctor                 is this computer ready: ffmpeg, node, Chrome, room on the disk, load
  setup                  Python packages (.venv), three.js, rooms, scans and fonts that film.json names
  voice [scene ...]      let the text of script/script.json be spoken (--takes 2 with the engine gemini)
  time                   when is every word spoken: build/timeline.json. After each change of the text or the takes
  look NAME WHEN ...     pictures of these moments on one sheet: build/look/NAME.jpg. WHEN: 12.4, or hook+1.5 (seconds from the start of a scene), or a scene: start, middle and end of its shots and lines
                         (cut: the pictures around each change of shot of the whole film)
  layout                 words on words, on the subject, outside the picture, too pale? (at every shot and line)
  draft [scene ...]      the whole film small and quick: build/draft.mp4, and sheets of it in build/look/draft-*.jpg (--every 0.5)
  render [scene ...]     draw what is missing or old, final quality; goes on where it was stopped (--studios 2)
  sound                  music, effects and mix
  cover                  only the cover: out/cover.jpg
  finish                 out/<name>.mp4, a small one to send, cover, subtitles, text for the page, CREDITS.md
  check                  is the finished film fit to be published
  all                    everything from here on that is not done yet, up to `check`
  status                 what is done, what is old
  studio                 keeps a studio open, so that look and layout answer at once; ends with Ctrl-C
  clip NAME FILE         a piece of real footage for the kit's clip(): --from 12 --to 40 [--height 1920]
  freeze                 keeps the present times for scenes that are written with fixed seconds (film/scenes/timeline.json)
"""
import argparse, concurrent.futures as cf, contextlib, hashlib, json, os, pathlib, platform, re, shutil, signal, socket, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request
R = pathlib.Path(__file__).resolve().parent.parent; os.chdir(R)
PY = R / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"); TL = R / "build/timeline.json"
load = lambda f: json.loads((R / f).read_text())
CFG = load("film.json"); W, H = CFG["size"]; NAME = CFG["name"]; FULL = 24                                 # pictures for each frame in the finished film: soft shadows, blur of what moves


class Stop(Exception):
    """A problem that the reader can solve; shown without a trace."""


def run(*a, **k):
    p = subprocess.run([str(x) for x in a], **k)
    if p.returncode: raise Stop(f"{pathlib.Path(str(a[1] if str(a[0]).endswith('python') else a[0])).name} ended with {p.returncode}")
    return p


def tool(name, *a, **k): return run(PY, f"tools/{name}.py", *a, **k)
def clock(t): return f"{int(t) // 60}:{t % 60:04.1f}"


def timeline():
    if not PY.exists(): raise Stop("this copy is not ready yet: python3 tools/film.py setup")
    if not TL.exists(): raise Stop("no times yet: python3 tools/film.py voice, then: python3 tools/film.py time")
    return json.loads(TL.read_text())


# ---------------------------------------------------------------- the computer
def chrome():
    for c in [os.environ.get("CHROME"), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", *map(shutil.which, ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"))]:
        if c and pathlib.Path(c).exists(): return c
    raise Stop("Google Chrome or Chromium is not here; if it is somewhere unusual: CHROME=/path/to/chrome")


def swap():
    """MB of memory that had to go to the disk, None when unknown. A computer that swaps draws 20 to 50 times slower."""
    with contextlib.suppress(Exception):
        if sys.platform == "darwin": return float(re.search(r"used = ([\d.]+)M", subprocess.run(["sysctl", "vm.swapusage"], capture_output=True, text=True).stdout)[1])
        m = dict(l.split(":") for l in open("/proc/meminfo")); return (int(m["SwapTotal"].split()[0]) - int(m["SwapFree"].split()[0])) / 1024


def on_battery():
    """An hour of drawing empties a laptop, and a hot one slows itself down."""
    with contextlib.suppress(Exception):
        if sys.platform == "darwin": return "Battery Power" in subprocess.run(["pmset", "-g", "batt"], capture_output=True, text=True).stdout
        return any(p.read_text().strip() == "Discharging" for p in pathlib.Path("/sys/class/power_supply").glob("BAT*/status"))
    return False


def busy():
    l = os.getloadavg()[0] / (os.cpu_count() or 1); s = swap() or 0; free = shutil.disk_usage(R).free / 1e9; out = []
    if l > 1.2: out.append(f"load {l:.1f} for each core")
    if s > 6000: out.append(f"{s / 1000:.0f} GB swapped to the disk")
    if free < 8: out.append(f"only {free:.0f} GB free on the disk")
    if on_battery(): out.append("on battery, plug it in")
    return out


def doctor(a):
    bad = []
    def say(ok, what, help=""): print("ok  " if ok else "MISS", what, "" if ok else "-> " + help); ok or bad.append(what)
    v = lambda *c: next(iter(subprocess.run(c, capture_output=True, text=True).stdout.split("\n")), "")[:60] if shutil.which(c[0]) else None
    say(sys.version_info >= (3, 10), "python " + platform.python_version(), "3.10 or newer")
    say(v("ffmpeg", "-version") and v("ffprobe", "-version"), v("ffmpeg", "-version") or "ffmpeg", "brew install ffmpeg, or apt install ffmpeg")
    n = v("node", "--version"); say(n and int(n[1:].split(".")[0]) >= 20, f"node {n}", "version 20 or newer"); say(shutil.which("npm"), "npm", "comes with node")
    try: say(True, "browser " + chrome())
    except Stop as e: say(False, "browser", str(e))
    say(PY.exists() and (R / "engine/node_modules/three").exists(), "packages of this film", "python3 tools/film.py setup")
    b = busy(); print("ok  " if not b else "LOOK", "load, memory and disk", "" if not b else "-> " + ", ".join(b) + ": drawing will be slow")
    if bad: raise Stop(f"{len(bad)} missing")


def setup(a):
    if not (PY.exists() and (R / ".venv/done").exists() and (R / ".venv/done").read_text() == (R / "tools/requirements.txt").read_text()):
        run(sys.executable, "-m", "venv", ".venv"); run(PY, "-m", "pip", "-q", "install", "--disable-pip-version-check", "-r", "tools/requirements.txt"); (R / ".venv/done").write_text((R / "tools/requirements.txt").read_text())
    if not (R / "engine/node_modules/three/build/three.module.js").exists(): run("npm", "ci", "--silent", "--no-audit", "--no-fund", "--ignore-scripts", cwd=R / "engine")
    for d in ("voice/takes", "parts", "sound", "look", "clips"): (R / "build" / d).mkdir(parents=True, exist_ok=True)
    tool("fetch"); print("ready")


# ---------------------------------------------------------------- voice and times
def engine(): return load("script/script.json")["voice"].get("engine", "edge")
def voice(a):
    e = engine()
    if e == "gemini": tool("voice", *a.names, "--takes", a.takes)
    if e == "edge" or (e == "gemini" and load("script/script.json")["voice"].get("reader") is not False): tool("edge_ref")
    if e in ("file", "none"): print(f'the voice is "{e}": nothing to make')


def agreed():
    """How the length fits to the one that was agreed with the user (film.json "length", in seconds): None when it does, else what to do."""
    want, d = CFG.get("length"), timeline()["duration"]
    if not want: return 'nobody has said how long the film shall be: ask the user, recommend a length, then "length": SECONDS in film.json'
    if abs(d - want) > max(4, .12 * want): return f"{clock(d)} long, agreed were {clock(want)}: " + ("take lines out of script/script.json (the ones that no picture needs)" if d > want else "something is missing in the text, or say to the user that the subject needs less")


def when(a=None): tool("timeline"); print("look  " + w if (w := agreed()) else f"the length is as agreed ({clock(CFG['length'])})")


def fresh_times():
    """Is build/timeline.json of the present text, takes and settings?"""
    return TL.exists() and all(not f.exists() or f.stat().st_mtime <= TL.stat().st_mtime for f in [R / "script/script.json", *(R / "assets/voice").rglob("*.*")]) and (R / "build/voice/voice.wav").exists()


def freeze(a): timeline(); shutil.copy(TL, R / "film/scenes/timeline.json"); print("film/scenes/timeline.json: scenes may use these seconds; film/clock.js moves them when the voice changes")


# ---------------------------------------------------------------- the studio: a small server and a headless browser that draws
def modules():
    """Every module of the film is read once: a typing mistake is told here, with its line, and not as an empty picture."""
    bad = []
    def one(f):
        p = subprocess.run(["node", "--input-type=module", "--check"], input=f.read_bytes(), capture_output=True)
        if p.returncode: bad.append(f"{f.relative_to(R)}\n    " + "\n    ".join(l[:300] for l in p.stderr.decode().splitlines() if l.strip() and not re.match(r"node:|\s+at |Node", l)))
    with cf.ThreadPoolExecutor(8) as ex: list(ex.map(one, [*R.glob("film/*.js"), *R.glob("film/scenes/*.js")]))
    if bad: raise Stop("not JavaScript:\n  " + "\n  ".join(bad))


def there():
    f = CFG.get("font", {}); want = [*f.get("files", {}).values(), *f.get("latin", {}).values(), *(f"assets/hdri/{n}_2k.hdr" for n in CFG.get("rooms", [])), *(f"assets/tex/{n}_diff.jpg" for n in CFG.get("grounds", []))]; miss = [x for x in want if not (R / x).exists()]
    if miss: raise Stop("not here yet: " + ", ".join(miss) + "\npython3 tools/film.py setup gets what has an address; your own files belong into this folder")


def port_free():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]


class Studio:
    """with Studio() as s: s.get("shot", t=1, out="build/look/a.png")      Uses the one that `film.py studio` keeps open, else opens its own and closes it again."""
    def __init__(self, page="film=film", own=False, port=None): self.page = page; self.own = own; self.port = port; self.p = None; self.read = 0

    def get(self, what, limit=400, **q):
        try: return urllib.request.urlopen(f"http://127.0.0.1:{self.port}/cmd/{what}?{urllib.parse.urlencode(q)}", timeout=limit).read()
        except urllib.error.HTTPError as e: raise Stop(f"{what}: " + e.read().decode()[:1500] + self.told())
        except (urllib.error.URLError, OSError) as e: raise Stop(f"the studio does not answer ({what}: {e})" + self.told())

    def told(self, new=False):
        """What the page complained about: errors of scenes, files that are not there, shaders."""
        if not self.log.exists(): return ""
        t = self.log.read_text(errors="replace"); part = t[self.read:] if new else t; self.read = len(t); l = list(dict.fromkeys(x[:900] for x in part.splitlines() if re.search(r"\b(error|warn)\b", x) and "GL Driver Message" not in x)); return "\n  " + "\n  ".join(l[-8:]) if l else ""

    @staticmethod
    def there(port):
        with contextlib.suppress(Exception): return json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/cmd/state", timeout=5).read()).get("root") == str(R)

    def ready(self, reload=False):
        if reload: self.get("reload"); time.sleep(1)
        end = time.time() + 180
        while True:
            if self.p and self.p.poll() is not None: raise Stop("the studio has ended" + self.told())
            with contextlib.suppress(Stop):
                if self.get("ready", 170).strip() == b"ready": return self
            if "error while loading" in (t := self.told()): raise Stop("the film does not load" + t)
            if "creating WebGL context" in t: raise Stop("the browser has no 3D here" + t + "\nlet the processor draw (slow): CHROME_FLAGS='--use-angle=swiftshader --enable-unsafe-swiftshader' before the command")
            if time.time() > end: raise Stop("the page of the film does not come" + t)
            time.sleep(.4)

    def __enter__(self):
        there(); modules(); timeline(); (R / "build").mkdir(exist_ok=True); f = R / "build/studio.json"
        if not self.own and f.exists() and self.there(k := json.loads(f.read_text())["port"]): self.port = k; self.log = R / f"build/studio-{k}.log"; self.told(); return self.ready(True)
        self.port = self.port or port_free(); self.log = R / f"build/studio-{self.port}.log"; out = open(self.log, "w")
        self.p = subprocess.Popen(["node", "tools/server.mjs", str(self.port)], stdin=subprocess.PIPE, stdout=out, stderr=subprocess.STDOUT, env={**os.environ, "CHROME": chrome(), "PAGE": self.page})
        try: return self.ready()
        except BaseException as e: self.__exit__(e); raise

    def __exit__(self, kind=None, *_):
        if not self.p: return
        if self.p.poll() is None:
            self.p.stdin.close()                                                            # the server closes the browser then, and itself
            try: self.p.wait(12)
            except subprocess.TimeoutExpired: self.p.kill()
        if kind is None: self.log.unlink(missing_ok=True)                                   # kept when something went wrong


def studio(a):
    f = R / "build/studio.json"
    if f.exists() and Studio.there(json.loads(f.read_text())["port"]): raise Stop("one is open already")
    with Studio(own=True) as s:
        f.write_text(json.dumps({"port": s.port})); print(f"studio open on port {s.port}: look and layout use it. Ctrl-C ends it", flush=True)
        try:
            while s.p.poll() is None: time.sleep(1)
        finally: f.unlink(missing_ok=True)


# ---------------------------------------------------------------- looking
def moments(E, scene=None):
    """Where mistakes hide: start, middle and end of every shot (a camera that moves in pushes a sign onto its subject), and every line when all its words are there."""
    T = {x["id"]: x for x in timeline()["scenes"]}; inside = lambda t: scene is None or T[scene]["t0"] - .01 <= t < T[scene]["t1"]; out = set()
    for s in E["shots"]:
        n = s["b"] - s["a"]
        if inside(s["a"] + n / 2): out |= {round(s["a"] + min(.65, n * .4), 2), round(s["a"] + n * .5, 2), round(s["b"] - min(.32, n * .2), 2)}
    for l in E["lines"]:
        if inside(l["words"][0]["t"]): out.add(round(l["words"][-1]["t"] + .5, 2))
    return sorted(out)


def look(a):
    if not a.names: raise Stop("look NAME WHEN ...")
    if "cover" in a.names[1:]: return cover()
    name, *want = a.names; S = {s["id"]: s for s in timeline()["scenes"]}; T = []
    for f in (R / "build/look").glob(f"{name}*.jpg"): f.unlink()
    with Studio() as s:
        E = json.loads(s.get("events")) if any(x in S or x == "cut" for x in want) or not want else None
        for x in want or S:
            if x in S: T += moments(E, x)
            elif x == "cut": T += [round(c["a"] + d, 3) for c in E["shots"] if c["a"] > .5 for d in (-.1, -.04, .03, .1, .2)]
            elif re.fullmatch(r"\w+\+[\d.]+", x): k, d = x.split("+"); T.append(S[k]["t0"] + float(d)) if k in S else sys.exit(f"no scene {k}")
            elif re.fullmatch(r"[\d.]+", x): T.append(float(x))
            else: raise Stop(f"{x}: not a second and not a scene; the scenes are " + ", ".join(S))
        if len(T) > 90: raise Stop(f"{len(T)} pictures are too many to look at, name a scene")
        w = a.width or (600 if H > W else 1000); fs = []
        for i, t in enumerate(T): f = f"build/look/_{name}{i}.png"; s.get("shot", t=f"{t:.3f}", w=w, h=round(w * H / W / 2) * 2, n=a.n or 8, out=f); fs.append(f)
        print(end=(s.told(True) + "\n").lstrip("\n"))
    if len(fs) == 1: pathlib.Path(fs[0]).replace(f := R / f"build/look/{name}.png"); print(f"build/look/{name}.png", clock(T[0])); return
    tool("sheets", "--images", f"build/look/{name}.jpg", *fs, "--labels", *[f"{t:.2f}" for t in T]); [pathlib.Path(f).unlink() for f in fs]


def layout(a):
    with Studio() as s: p = subprocess.run([str(PY), "tools/layout.py", str(s.port), *a.names]); print(end=(s.told(True) + "\n").lstrip("\n"))
    if p.returncode: raise Stop("correct these places, or say why one is meant (g.userData.ok = true)")


def draft(a):
    T = timeline(); S = [s for s in T["scenes"] if not a.names or s["id"] in a.names]; w = a.width or (540 if H > W else 960); h = round(w * H / W / 2) * 2; t0 = time.time(); (R / "build/draft").mkdir(parents=True, exist_ok=True)
    if not S: raise Stop("no such scene")
    with Studio() as s:
        for x in S: said = s.get("video", 7200, **{"from": x["t0"], "to": x["t1"]}, w=w, h=h, fps=30, n=a.n or 2, crf=20, preset="veryfast", out=f"build/draft/{x['id']}.mp4").decode().strip(); print(said, flush=True)
        print(end=(s.told(True) + "\n").lstrip("\n"))
    (R / "build/draft/join.txt").write_text("".join(f"file '{x['id']}.mp4'\n" for x in S)); snd = next((f for f in ("build/sound/mix.wav", "build/voice/voice.wav") if (R / f).exists()), None)
    run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "build/draft/join.txt", *(["-ss", S[0]["t0"], "-i", snd, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "160k", "-shortest"] if snd and S == [x for x in T["scenes"] if S[0]["t0"] <= x["t0"] <= S[-1]["t0"]] else []), "-c:v", "copy", "build/draft.mp4")
    for f in (R / "build/look").glob("draft-*.jpg"): f.unlink()
    tool("sheets", "build/draft.mp4", "build/look/draft", "--every", a.every or .5, stdout=subprocess.DEVNULL); n = 0
    for f in sorted((R / "build/look/draft").glob("*.jpg"), key=lambda f: int(re.sub(r"\D", "", f.stem) or 0)): n += 1; f.replace(R / f"build/look/draft-{n:02d}.jpg")
    (R / "build/look/draft").rmdir(); print(f"build/draft.mp4 and {n} sheets build/look/draft-01.jpg ..., {time.time() - t0:.0f} s. Look at every sheet before you draw the film")


# ---------------------------------------------------------------- drawing
def parts(*a, **k): return subprocess.run([sys.executable, "tools/parts.py", *map(str, a)], capture_output=True, text=True, **k)
def old_scenes(): p = parts(); return p.stdout.split(), p.stderr


def awake():
    """The computer does not fall asleep while this program runs (a closed lid still sends it to sleep)."""
    for c in (["caffeinate", "-i", "-w", str(os.getpid())], ["systemd-inhibit", "--what=idle:sleep", "--why=drawing a film", "tail", "--pid", str(os.getpid()), "-f", "/dev/null"]):
        if shutil.which(c[0]):
            with contextlib.suppress(OSError): subprocess.Popen(c, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return


def render(a):
    ids = [s["id"] for s in timeline()["scenes"]]; old, why = old_scenes(); want = [i for i in old if not a.names or i in a.names]
    if a.names and (x := set(a.names) - set(ids)): raise Stop(f"no scene {', '.join(x)}")
    if not want: print("every scene fits, nothing to draw"); return
    awake(); print(why.rstrip()); b = busy(); b and print("this will be slow:", ", ".join(b)); (R / "build/parts").mkdir(parents=True, exist_ok=True)
    todo = {i: [l.split() for l in parts("--todo", i).stdout.splitlines()] for i in want}; whole = sum(len(x) for x in todo.values()); done = 0; t0 = time.time(); lock = threading.Lock(); rest = sorted(want, key=lambda i: -len(todo[i])); stop = threading.Event(); wrong = []
    def scene(s, i):
        nonlocal done; L = R / f"build/parts/{i}.lock"
        if L.exists():                                                                      # another run draws it, or one that was stopped left the lock
            try: os.kill(int(L.read_text()), 0); mine = int(L.read_text()) == os.getpid()
            except (ProcessLookupError, ValueError): mine = True
            except PermissionError: mine = False
            if not mine: print(f"{i}: another run draws it"); return
        L.write_text(str(os.getpid()))
        try:
            if todo[i]: s.ready(True)                                                       # the page anew for each scene, so that the studio knows which files this one needs
            while todo[i]:
                a0, b0, t, u = todo[i][0]
                if stop.is_set(): return
                f = R / f"build/parts/{i}/{a0}-{b0}"; f.with_suffix(".json").unlink(missing_ok=True); tmp = f"build/parts/{i}/{a0}-{b0}.tmp.mp4"
                said = s.get("video", 7200, **{"from": t, "to": u}, w=W, h=H, fps=30, n=FULL, out=tmp, crf=14, preset="veryfast").decode()
                if f" {int(b0) - int(a0)} frames " not in said or "ffmpeg 0" not in said: raise Stop(f"{i}: {said}" + s.told())
                (R / tmp).replace(f.with_suffix(".mp4")); p = parts("--piece", i, a0, b0, input=s.get("used").decode())
                if p.returncode: raise Stop(p.stderr.strip())
                todo[i].pop(0)
                with lock: done += 1; each = (time.time() - t0) / done; (done % 5 == 0 or done == whole) and print(f"{done} of {whole} seconds drawn, about {clock(each * (whole - done))} left ({i})", flush=True)
            p = parts("--join", i)
            if p.returncode: raise Stop(p.stderr.strip())
            print(f"{i} drawn", s.told(True), flush=True)
        finally: L.unlink(missing_ok=True)
    tries = {}
    def worker():
        i = None
        while not stop.is_set():
            try:
                with Studio(own=True) as s:
                    while not stop.is_set():
                        if i is None:
                            with lock: i = rest.pop(0) if rest else None
                        if i is None: return
                        scene(s, i); i = None
            except Stop as e:                                                               # a browser that died (memory, sleep) is no reason to lose the night: a new one goes on with the second that is missing
                tries[i] = tries.get(i, 0) + 1
                if tries[i] > 2: wrong.append(str(e)); stop.set(); return
                print(f"{i or 'studio'}: stopped, a new browser goes on (try {tries[i] + 1} of 3): {str(e).splitlines()[0][:200]}", flush=True); time.sleep(3)
    W0 = [threading.Thread(target=worker) for _ in range(min(a.studios, len(want)))]; [t.start() for t in W0]
    try:
        while any(t.is_alive() for t in W0): time.sleep(.3)
    except BaseException: stop.set(); print("stopping after the present second ...", flush=True); [t.join() for t in W0]; raise
    if wrong: raise Stop("\n".join(wrong))
    left, why = old_scenes(); left = [i for i in left if i in want]
    if left: raise Stop("changed while it was drawn, run it again:\n" + why)


# ---------------------------------------------------------------- sound
def print_of(files): h = hashlib.sha1(); [h.update(str(f.relative_to(R)).encode() + f.read_bytes()) for f in sorted(files) if f.is_file()]; return h.hexdigest()
def sound_print(): return print_of([*R.glob("film/*.js"), *(f for f in R.glob("film/scenes/*") if f.name != "cover.js"), *R.glob("sound/*"), TL, R / "build/voice/voice.wav", *R.glob("build/clips/*/clip.json")])
def sound_fits(): f = R / "build/sound/made.txt"; return f.exists() and (R / "build/sound/mix.wav").exists() and f.read_text() == sound_print()


def sound(a=None):
    with Studio() as s: s.get("log", out="build/events.json"); print(end=s.told(True))
    p = sound_print(); run(PY, "sound/make.py"); (R / "build/sound/made.txt").write_text(p)


# ---------------------------------------------------------------- the finished files
def finish(a):
    old, why = old_scenes()
    if old: raise Stop("scenes are missing or old, draw them first (python3 tools/film.py render):\n" + why.rstrip())
    if not sound_fits(): print("the sound is older than the film, made again"); sound()
    (R / "out").mkdir(exist_ok=True); T = timeline(); (R / "build/join.txt").write_text("".join(f"file 'parts/{s['id']}.mp4'\n" for s in T["scenes"])); src = ["-f", "concat", "-safe", "0", "-i", "build/join.txt"]; ff = ["ffmpeg", "-v", "error", "-y"]
    label = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"; colour = "-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv -pix_fmt yuv420p -r 30".split(); lang = {"my": "mya", "en": "eng", "th": "tha", "zh": "zho", "ja": "jpn", "ko": "kor", "hi": "hin"}.get(CFG.get("lang", "my"), CFG.get("lang")); tags = ["-map", "0:v", "-map", "1:a", "-movflags", "+faststart", "-metadata", f"title={CFG['title']}", "-metadata:s:a:0", f"language={lang}", "-t", f"{T['duration']:.3f}"]
    run(*ff, *src, "-i", "build/sound/mix.wav", *tags, "-vf", label, *"-c:v libx264 -preset medium -crf 19 -maxrate 16M -bufsize 32M -profile:v high -bf 2 -g 15 -flags +cgop".split(), *colour, *"-c:a aac -b:a 384k build/big.mp4".split()); os.replace("build/big.mp4", f"out/{NAME}.mp4")
    k = 720 / min(W, H); w, h = round(W * k / 2) * 2, round(H * k / 2) * 2; rate = int(min(2600, 46e6 * 8 / T["duration"] / 1000 - 112)); small = ["-vf", f"scale={w}:{h}:flags=lanczos,hqdn3d=1.2:1.2:3:3," + label, *f"-c:v libx264 -preset medium -b:v {rate}k -maxrate {rate * 5 // 2}k -bufsize {rate * 4}k -profile:v high".split(), *colour, "-passlogfile", "build/pass"]
    run(*ff, *src, *small, "-pass", "1", "-an", "-f", "null", os.devnull); run(*ff, *src, "-i", "build/sound/mix.wav", *tags, *small, "-pass", "2", *"-c:a aac -b:a 112k build/small.mp4".split()); os.replace("build/small.mp4", f"out/{NAME}-small.mp4")
    if (R / "film/scenes/cover.js").exists(): cover()
    else: print("no cover: film/scenes/cover.js is missing")
    tool("subtitles"); (R / "build/finished.txt").write_text(now_print()); p = subprocess.run([str(PY), "tools/page.py"])
    for f in sorted((R / "out").iterdir()): print(f"  out/{f.name}  {f.stat().st_size / 1e6:.1f} MB")
    if p.returncode: raise Stop("the film is finished, but do not publish it before the licences are known")


def now_print(): return print_of([*R.glob("build/parts/*.json"), R / "build/sound/made.txt", R / "film/scenes/cover.js", R / "script/page.md", TL])
def finished(): f = R / "build/finished.txt"; return f.exists() and not old_scenes()[0] and sound_fits() and f.read_text() == now_print() and (R / f"out/{NAME}.mp4").exists()


def cover(a=None):
    (R / "out").mkdir(exist_ok=True)
    with Studio("film=film&cover=1", own=True) as s: t = timeline()["duration"] + 102; k = 2 if max(W, H) <= 1920 else 1; s.get("shot", t=t, w=W * k, h=H * k, n=FULL, out="build/look/cover.png"); print(end=s.told(True)); bad = subprocess.run([str(PY), "tools/layout.py", str(s.port), str(t)]).returncode
    run("ffmpeg", "-v", "error", "-y", "-i", "build/look/cover.png", "-q:v", "2", "-pix_fmt", "yuvj444p", "out/cover.jpg"); print("out/cover.jpg" + (": correct the places above" if bad else ""))


def check(a):
    if not (R / f"out/{NAME}.mp4").exists(): raise Stop("there is no finished film yet: python3 tools/film.py finish")
    bad = []; finished() or bad.append("out/ is older than the film, run finish again"); E = load("build/events.json"); black = [f"{s['a'] - .45:.2f}-{s['a'] + .75:.2f}" for s in E["shots"] if s["via"] == "dip"] + a.black
    def one(title, *c): print(f"\n{title}", flush=True); p = subprocess.run([str(PY), *map(str, c)]); p.returncode and bad.append(title)
    loud = load("sound/plan.json").get("loud", -14) if (R / "sound/plan.json").exists() else -14
    one("the film", "tools/video_check.py", f"out/{NAME}.mp4", "--mix", "build/sound/mix.wav", "--lufs", loud, *(["--black", *black] if black else []))
    size = (R / f"out/{NAME}-small.mp4").stat().st_size / 1e6; print(f"small film {size:.1f} MB"); size < 50 or bad.append("the small film is larger than 50 MB")
    with Studio() as s: one("words", "tools/layout.py", s.port); one("is the film what the studio draws now", "tools/same.py", s.port, f"out/{NAME}.mp4")
    one("licences and text of the page", "tools/page.py")
    if w := agreed(): print("\nWRONG  " + w); bad.append("the length")
    if bad: raise Stop("\n" + "\n".join(bad))
    print("\nall fine. What no program can see: look at the whole film once (python3 tools/film.py draft, or tools/sheets.py out/... folder --every 0.5) and let a person listen to the voice")


# ---------------------------------------------------------------- footage
def clip(a):
    if len(a.names) != 2: raise Stop("clip NAME FILE --from 12 --to 40")
    name, file = a.names; f = pathlib.Path(file).expanduser(); f = f if f.is_absolute() else R / f; re.fullmatch(r"[\w-]+", name) or sys.exit("a simple name, please")
    if not f.exists(): raise Stop(f"{f} is not there")
    sys.path.insert(0, str(R / "tools")); import edit
    d = R / "build/clips" / name; shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True); i = edit.probe(f); t0, t1 = getattr(a, "from") or 0, a.to or i["duration"]; h = min(a.height or max(H, 1080), i["h"]); w = round(i["w"] * h / i["h"] / 2) * 2
    run("ffmpeg", "-v", "error", "-ss", t0, "-to", t1, "-i", f, "-an", "-vf", ",".join(filter(None, [edit.sdr(i, R / "build"), None if a.slow else "fps=30", f"scale={w}:{h}:flags=lanczos:out_color_matrix=bt601:out_range=pc"])), *(["-fps_mode", "passthrough"] if a.slow else []), "-q:v", "2", "-pix_fmt", "yuvj444p", d / "%05d.jpg")
    n = len(list(d.glob("*.jpg"))); (d / "clip.json").write_text(json.dumps({"file": str(f.relative_to(R)) if f.is_relative_to(R) else str(f), "from": t0, "fps": 30, "frames": n, "w": w, "h": h}, indent=1)); print(f"build/clips/{name}: {n} pictures {w}x{h}, {n / 30:.1f} s")
    if a.slow: print(f"every picture once: it runs at {30 / i['fps']:.0%} of its speed" if i["fps"] else "")
    elif abs(30 / max(i["fps"], 1) % 1) > .02 and i["fps"] < 29: print(f"it has {i['fps']:.0f} pictures a second, some stand twice now: a camera that glides along will stutter a little. --slow takes each picture once ({i['fps'] / 30:.0%} of the speed, calm hands and dough look better for it)")
    if not f.is_relative_to(R): print("the file lies outside this folder: copy it into footage/ so that the film can be made again")


# ---------------------------------------------------------------- the whole way
def status(a=None):
    ok = lambda b: "done" if b else "to do"; old, why = old_scenes() if TL.exists() else ([s["id"] for s in load("script/script.json")["scenes"]], ""); have = [s["id"] for s in load("script/script.json")["scenes"] if not (R / f"film/scenes/{s['id']}.js").exists()]
    print(f"{NAME}: {W}x{H}" + (f", {clock(timeline()['duration'])}" if TL.exists() else "")); print("packages     ", ok(PY.exists() and (R / "engine/node_modules/three").exists())); print("times        ", ok(fresh_times())); print("scenes       ", "all written" if not have else "not written yet: " + " ".join(have))
    print("drawn        ", "all" if not old else "missing or old: " + " ".join(old)); print("sound        ", ok(sound_fits())); print("finished film", ok(finished())); return old


def everything(a):
    doctor_quiet = shutil.which("ffmpeg") and shutil.which("node"); doctor_quiet or doctor(a)
    if not (PY.exists() and (R / "engine/node_modules/three").exists()) or a.fresh: setup(a)
    else: tool("fetch")
    if not fresh_times(): voice(a); when()
    layout(argparse.Namespace(names=[]))
    a.names = []; render(a)
    if not sound_fits(): sound()
    if not finished(): finish(a)
    check(a)


COMMANDS = {"doctor": doctor, "setup": setup, "voice": voice, "time": when, "look": look, "layout": layout, "draft": draft, "render": render, "sound": sound, "finish": finish, "cover": cover, "check": check, "all": everything, "status": status, "studio": studio, "clip": clip, "freeze": freeze}
if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("command", choices=COMMANDS, metavar="COMMAND"); p.add_argument("names", nargs="*")
    for k, t in dict(takes=int, studios=int, width=int, height=int, n=int, every=float, to=float).items(): p.add_argument(f"--{k}", type=t, default={"takes": 1, "studios": 2}.get(k))
    p.add_argument("--from", type=float); p.add_argument("--black", nargs="*", default=[]); p.add_argument("--fresh", action="store_true"); p.add_argument("--slow", action="store_true"); a = p.parse_args(); sys.stdout.reconfigure(line_buffering=True)
    for k in (signal.SIGTERM, signal.SIGHUP): signal.signal(k, lambda *_: sys.exit(143))
    with contextlib.suppress(Exception): os.nice(10)   # the user goes on working: everything started from here lets other programs go first
    try: COMMANDS[a.command](a)
    except Stop as e: sys.exit(f"{e}" + ("\nSTOPPED here, the film is not finished: correct this and run `all` again, it goes on" if a.command == "all" else ""))
    except KeyboardInterrupt: sys.exit(130)
