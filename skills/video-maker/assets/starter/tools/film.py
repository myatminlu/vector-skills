"""Everything about this film with one command: python3 tools/film.py COMMAND      (needs only Python 3.10+; `setup` installs the rest into this folder)

  doctor                 is this computer ready: ffmpeg, node, Chrome, room on the disk, load
  setup                  Python packages (.venv), three.js, rooms, scans and fonts that film.json names
  brief                  for whom, what for, which look, made of what: is script/brief.json complete? voice, draft, render, finish and all ask it and stop
  gate                   may the rest be drawn? Pictures of the opening and of good films for somebody who did not build it (tools/gate.py; --same WHAT after a small correction, --go WORDS of the user)
  voice [scene ...]      let the text of script/script.json be spoken; with Gemini three takes of each scene (--takes 5 for more), and a listener chooses the best one; "take" in script.json overrules it
  recording FILE SUBTITLES hook=0 story=0:45 ...   one finished recording (a talk, a film that gets new pictures) becomes the voice as it is, its .srt or .vtt the text; each scene with the second at which it begins
  time                   when is every word spoken: build/timeline.json. After each change of the text or the takes
  look NAME WHEN ...     pictures of these moments on one sheet: build/look/NAME.jpg. WHEN: 12.4, or hook+1.5 (seconds from the start of a scene), or a scene: start, middle and end of its shots and lines
                         (cut: the pictures around each change of shot of the whole film)
  model NAME             the gate for a thing built in 3D, before there is a text: five ages, three distances, on one sheet beside photos of the real one (--photo assets/bg/x.jpg): build/look/model-NAME.jpg
  layout [WHEN ...]      words on words, on the subject, outside the picture, too pale? (at every shot and line)
  draft [scene ...]      the whole film small and quick: build/draft.mp4, and sheets of it in build/look/draft-*.jpg (--every 0.5)
  render [scene ...]     draw what is missing or old, final quality; goes on where it was stopped (--studios 2)
  sound                  music, effects and mix
  music                  a piece of music for this film by Google's Lyria, about $0.10, with the account of the voice; without it `sound` plays its own
  cover                  only the cover: out/cover.jpg
  piece [scene ...]      the opening (or these scenes, one after the other) as it will be, with its sound: out/piece.mp4, to show it before the rest is drawn
  finish                 out/<name>.mp4, a small one to send, cover, subtitles, text for the page, CREDITS.md
  check                  is the finished film fit to be published
  all                    everything from here on that is not done yet, up to `check`
  status                 what is done, what is old
  studio                 keeps a studio open, so that look and layout answer at once; ends with Ctrl-C
  photo NAME FILE        a found photo made ready for the looks (poster, living, burst …): sharp, soft, and its subject cut out (--only 2, --crop x0,y0,x1,y1, --without x,y,x,y,x,y = corners of a piece to take off, --no-cut)
  style [NAME]           how the film looks, twelve ways: without a name the list (pictures: styles/*.jpg); with one its font and colours into film.json (tools/style.py)
  treat NAME KIND ...    a cut-out photo as paper, print, ink, plan or paint, for such a style (tools/treat.py; --inks "#e4572e,#1d2a44")
  blur FILE x,y,x,y ...  faces of passers-by, plates and labels in a photo made unreadable: corners in parts of the photo, 0 ... 1 (FILE-soft.jpg)
  clip NAME FILE         a piece of real footage for the kit's clip(): --from 12 --to 40 [--height 1920]
  freeze                 keeps the present times for scenes that are written with fixed seconds (film/scenes/timeline.json)
"""
import argparse, array, concurrent.futures as cf, contextlib, hashlib, html, json, os, pathlib, platform, re, secrets, shutil, signal, socket, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request
R = pathlib.Path(__file__).resolve().parent.parent; os.chdir(R)
PY = R / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"); TL = R / "build/timeline.json"
load = lambda f: json.loads((R / f).read_text("utf-8"))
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
    return json.loads(TL.read_text("utf-8"))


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
        return any(p.read_text("utf-8").strip() == "Discharging" for p in pathlib.Path("/sys/class/power_supply").glob("BAT*/status"))
    return False


def busy():
    l = getattr(os, "getloadavg", lambda: (0,))()[0] / (os.cpu_count() or 1); s = swap() or 0; free = shutil.disk_usage(R).free / 1e9; out = []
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
    if not (PY.exists() and (R / ".venv/done").exists() and (R / ".venv/done").read_text("utf-8") == (R / "tools/requirements.txt").read_text("utf-8")):
        run(sys.executable, "-m", "venv", ".venv"); run(PY, "-m", "pip", "-q", "install", "--disable-pip-version-check", "-r", "tools/requirements.txt"); (R / ".venv/done").write_text((R / "tools/requirements.txt").read_text("utf-8"), encoding="utf-8")
    if not (R / "engine/node_modules/three/build/three.module.js").exists(): run("npm", "ci", "--silent", "--no-audit", "--no-fund", "--ignore-scripts", cwd=R / "engine")
    for d in ("voice/takes", "parts", "sound", "look", "clips"): (R / "build" / d).mkdir(parents=True, exist_ok=True)
    tool("fetch"); print("ready")


# ---------------------------------------------------------------- the brief
sys.path.insert(0, str(R / "tools")); import brief as B, gate as G


def brief(a=None): sys.stdout.flush(); p = subprocess.run([sys.executable, "tools/brief.py"]); p.returncode and sys.exit(p.returncode)
def briefed():
    if bad := B.missing(CFG): raise Stop("STOPPED: the brief is not complete, nothing is spoken or drawn before it is (python3 tools/film.py brief):\n" + "\n".join("  " + x for x in bad))
def gated(names=None):
    """The opening may be made freely, everything else only when it has passed."""
    if (names is None or set(names) - set(G.opening())) and (w := G.missing(CFG)): raise Stop(f"STOPPED: only the opening ({', '.join(G.opening())}) may be drawn now. " + w + "\npython3 tools/film.py gate, after `draft " + " ".join(G.opening()) + "` shows it as you want it (references/brief.md, The gate)")
def alone(): return (B.load() or {}).get("asked") in B.ASKED[1:]


# ---------------------------------------------------------------- voice and times
def engine(): return load("script/script.json")["voice"].get("engine", "gemini")
def voice(a):
    briefed(); e = engine(); S = load("script/script.json")
    if e == "gemini" and not S["voice"].get("style") and not all(x.get("style") for x in S["scenes"]): raise Stop('"style" under "voice" in script/script.json is empty: a few words on the delivery that fit the tone of the brief (' + B.text((B.load().get("tone") or {}).get("is")) + '), for instance "calm, clear, unhurried" or "warm, curious, lively"')
    if e == "gemini": tool("voice", *a.names, *(["--takes", a.takes] if a.takes else []))
    if e == "edge" or (e == "gemini" and load("script/script.json")["voice"].get("reader") is not False): tool("edge_ref")
    if e == "gemini":                                                                                   # last: a listener who is not there costs neither the takes nor the reading
        try: tool("voice_check", *(a.names or ([s["id"] for s in load("script/script.json")["scenes"]] if a.takes else [])))
        except Stop as x: print(f"look  the listener did not come to an end ({x}). The takes are there: python3 tools/film.py voice asks again, or choose yourself")
    if e in ("file", "none", "recording"): print(f'the voice is "{e}": nothing to make')
    if w := flat(): print("look  " + w)


def flat():
    """The free voice is there to build with. People hear it at once, so nobody gets a film with it who has not agreed."""
    if engine() == "edge" and not load("script/script.json")["voice"].get("agreed"): return 'this is the free voice: flat, dull, 48 kbit/s. Ask the user for an account for Gemini (tools/vertex.py) or a recording of their own; when they heard it and want it as it is: "agreed": true under "voice" in script/script.json'


def spoken(file):
    """Speech has pauses. What is equally loud from beginning to end is a tone, a noise or a loop: nobody shall ever hear such a stand-in in a film."""
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", str(file), "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True); x = array.array("h", p.stdout[:len(p.stdout) // 2 * 2]); n = 800
    if p.returncode or len(x) < 2 * n: raise Stop(f"{file.name}: no sound can be read from it")
    e = sorted(sum(v * v for v in x[i:i + n:4]) / (n / 4) for i in range(0, len(x) - n, n)); return e[int(len(e) * .9)] > 6 * e[int(len(e) * .1)] and e[-1] > 100


def recording(a):
    """Nothing is spoken again and nothing is moved: second 12.4 of the recording is second 12.4 of the film."""
    if len(a.names) < 3 or not all("=" in x for x in a.names[2:]): raise Stop("recording FILE SUBTITLES hook=0 story=0:45 ...")
    file, subs = (pathlib.Path(x).expanduser() for x in a.names[:2]); time_ = re.compile(r"(?:(\d+):)?(\d+):(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)")
    def sec(x):
        if not (m := time_.match(x.strip())): raise Stop(f'"{x.strip()[:40]}" is no time: 45, 0:45 or 1:02:45.5')
        h, k, r, whole = m.groups(); return float((whole or r).replace(",", ".")) + 60 * int(k or 0) + 3600 * int(h or 0)
    if bad := [str(f) for f in (file, subs) if not f.is_file()]: raise Stop("not there: " + ", ".join(bad))
    at = [(k, sec(v)) for k, v in (x.split("=", 1) for x in a.names[2:])]; ids = [k for k, _ in at]
    if [t for _, t in at] != sorted({t for _, t in at}) or at[0][1] != 0 or len(set(ids)) < len(ids) or any(not re.fullmatch(r"[a-z][\w-]*", k) for k in ids): raise Stop("the scenes one after the other, the first one at 0, each with a simple name of its own: hook=0 story=0:45")
    if not spoken(file): raise Stop(f"{file.name} is no speech: it is equally loud from beginning to end, like a test tone or a noise. A stand-in is never put under a film, not for a trial either")
    raw = subs.read_bytes()
    try: T = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig").splitlines()
    except UnicodeDecodeError: raise Stop(f"{subs.name} is not UTF-8: save it as UTF-8 first (iconv -f WINDOWS-1252 -t UTF-8), and look whether its letters are right")
    L = []; stop = re.compile(r"\s*[\d:.,]+\s*-->\s*[\d:.,]+")                                               # some files have no empty line between two subtitles: a line with a time begins a new one
    for i, l in enumerate(T):
        if stop.match(l): x, y = l.split("-->"); L.append({"rows": [], "at": round(sec(x), 3), "to": round(sec(y), 3)})
        elif L and not L[-1].get("shut"):
            if not l.strip(): L[-1]["shut"] = bool(L[-1]["rows"])
            elif not (l.strip().isdigit() and i + 1 < len(T) and stop.match(T[i + 1])): L[-1]["rows"].append(l.strip())
    L = [{"say": t, "show": t.replace("|", " "), "at": l["at"], "to": l["to"]} for l in L if (t := re.sub(r"\s+", " ", html.unescape(re.sub(r"</?[a-zA-Z][^>]*>|<\d[\d:.]*>|\{\\[^}]*\}", "", " ".join(l["rows"])))).strip())]; L.sort(key=lambda l: l["at"])
    if not L: raise Stop(f"{subs.name}: no subtitle in it (.srt or .vtt)")
    for l, m in zip(L, L[1:]): l["to"] = min(l["to"], m["at"])                                              # subtitles of some makers overlap
    ends = [t for _, t in at[1:]] + [1e9]; scenes = [{"id": k, "lines": [l for l in L if t - .5 <= l["at"] < e - .5]} for (k, t), e in zip(at, ends)]
    if bad := [s["id"] for s in scenes if not s["lines"]]: raise Stop("no subtitle in " + ", ".join(bad))
    f = R / "script/script.json"; S = json.loads(f.read_text("utf-8")) if f.exists() else {}; old = R / "script/script.before.json"
    if any(l.get("say") for s in S.get("scenes", []) for l in s["lines"]):                                 # what was written by hand is never lost, also when this runs twice
        while old.exists(): m = re.search(r"before-(\d+)", old.name); old = old.with_name(f"script.before-{int(m[1]) + 1 if m else 2}.json")
        old.write_text(json.dumps(S, ensure_ascii=False, indent=1), encoding="utf-8")
    to = R / f"assets/voice/recording{file.suffix.lower()}"; to.parent.mkdir(parents=True, exist_ok=True); file.resolve() == to.resolve() or shutil.copy(file, to); f.write_text(json.dumps({"voice": {"engine": "recording", "file": to.relative_to(R).as_posix()}, "read": S.get("read", {}), "private": S.get("private", {}), "scenes": scenes}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"script/script.json: {len(L)} lines in {len(scenes)} scenes. Correct what the subtitles heard wrong (say and show), then film.py time. Whose is the recording? script/brief.json, original: nothing is drawn before that is said")


def music(a): timeline(); tool("music", "--takes", a.takes or 1)


def agreed():
    """How the length fits to the one that was agreed with the user (film.json "length", in seconds): None when it does, else what to do."""
    want, d = CFG.get("length"), timeline()["duration"]
    if not want: return 'nobody has said how long the film shall be: ask the user, recommend a length, then "length": SECONDS in film.json'
    if abs(d - want) > max(4, .12 * want): return f"{clock(d)} long, agreed were {clock(want)}: " + ("take lines out of script/script.json (the ones that no picture needs)" if d > want else "something is missing in the text, or say to the user that the subject needs less")


def when(a=None): tool("timeline"); tool("story"); print("look  " + w if (w := agreed()) else f"the length is as agreed ({clock(CFG['length'])})")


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
    f = CFG.get("font", {}); want = [*f.get("files", {}).values(), *f.get("latin", {}).values(), *(f"assets/hdri/{n}_2k.hdr" for n in CFG.get("rooms", [])), *(f"assets/tex/{n}_diff.jpg" for n in CFG.get("grounds", [])), *(f"assets/models/{n}/{n}.gltf" for n in CFG.get("models", []))]; miss = [x for x in want if not (R / x).exists()]
    if miss: raise Stop("not here yet: " + ", ".join(miss) + "\npython3 tools/film.py setup gets what has an address; your own files belong into this folder")


def port_free():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]


class Studio:
    """with Studio() as s: s.get("shot", t=1, out="build/look/a.png")      Uses the one that `film.py studio` keeps open, else opens its own and closes it again."""
    def __init__(self, page="film=film", own=False, port=None, bare=False): self.bare = bare; self.page = page; self.own = own; self.port = port; self.p = None; self.read = 0

    def get(self, what, limit=400, **q):
        try: return urllib.request.urlopen(f"http://127.0.0.1:{self.port}/cmd/{what}?{urllib.parse.urlencode(q)}", timeout=limit).read()
        except urllib.error.HTTPError as e: raise Stop(f"{what}: " + e.read().decode()[:1500] + self.told())
        except (urllib.error.URLError, OSError) as e: raise Stop(f"the studio does not answer ({what}: {e})" + self.told())

    def told(self, new=False):
        """What the page complained about: errors of scenes, files that are not there, shaders."""
        if not self.log.exists(): return ""
        t = self.log.read_text("utf-8", errors="replace"); part = t[self.read:] if new else t; self.read = len(t); l = list(dict.fromkeys(x[:900] for x in part.splitlines() if re.search(r"\b(error|warn)\b", x) and "GL Driver Message" not in x)); return "\n  " + "\n  ".join(l[-8:]) if l else ""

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
        there(); modules(); self.bare or timeline(); (R / "build").mkdir(exist_ok=True); f = R / "build/studio.json"
        if not self.own and f.exists() and self.there(k := json.loads(f.read_text("utf-8"))["port"]): self.port = k; self.log = R / f"build/studio-{k}.log"; self.told(); return self.ready(True)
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
    if f.exists() and Studio.there(json.loads(f.read_text("utf-8"))["port"]): raise Stop("one is open already")
    with Studio(own=True) as s:
        f.write_text(json.dumps({"port": s.port}), encoding="utf-8"); print(f"studio open on port {s.port}: look and layout use it. Ctrl-C ends it", flush=True)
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


def model(a):
    """The gate for the main thing in 3D: five ages, three distances, beside photos of the real one."""
    if not a.names: raise Stop("model NAME [--photo assets/bg/real.jpg ...]: NAME is what film/things.js (or film/NAME.js) exports")
    name = a.names[0]; w = 360; h = 480; fs = []; labels = []; real = [pathlib.Path(f) for f in a.photo or []]
    if x := [str(f) for f in real if not f.exists()]: raise Stop("no such photo: " + ", ".join(x))
    with Studio(f"film=film&model={urllib.parse.quote(name)}", own=True, bare=True) as s:
        for i in range(15):
            if i % 5 == 0 and real: f = f"build/look/_real{i}.png"; run("ffmpeg", "-v", "error", "-y", "-i", real[i // 5 % len(real)], "-frames:v", "1", "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}", f); fs.append(f); labels.append("the real one")
            f = f"build/look/_model{i}.png"; s.get("shot", t=i + .5, w=w, h=h, n=a.n or 16, out=f); fs.append(f); labels.append(f"{('whole', 'near', 'close')[i // 5]} {i % 5 / 4:g}")
        print(end=(s.told(True) + "\n").lstrip("\n"))
    tool("sheets", "--images", f"build/look/model-{name}.jpg", *fs, "--labels", *labels, "--width", 250, "--cols", 5 + bool(real)); [pathlib.Path(f).unlink() for f in fs]
    print("look at it as at a stranger's work: what is it made of, is it too regular, do the parts grow out of each other, what would somebody laugh at who works with it?" + ("" if real else " Beside a photo of the real one it is judged much harder: --photo assets/bg/NAME.jpg"))


def layout(a):
    with Studio() as s: p = subprocess.run([str(PY), "tools/layout.py", str(s.port), *a.names]); print(end=(s.told(True) + "\n").lstrip("\n"))
    if p.returncode: raise Stop("nothing was looked at" if p.returncode == 2 else "correct these places, or say why one is meant (g.userData.ok = true)")


def measure(files, shots, long, look=""):
    """What the film shows, beside the films that people liked (references/built-film.md, The measure). No mistake by itself: it tells where a short cut was taken."""
    photo = {re.sub(r"_[bp]$", "", pathlib.Path(f).stem) for f in files if re.fullmatch(r"assets/(?!hdri/|sky/|models/|tex/|fonts?/|voice/).+\.(jpe?g|png|webp|avif)", f, re.I)}; cut = [f for f in files if re.fullmatch(r"assets/photo/.+\.webp", f)]; clip = {f.split("/")[2] for f in files if f.startswith("build/clips/")}
    seen = sum(max(1, s.get("views", 1)) for s in shots); each = long / max(1, seen); real = (len(photo) + len(clip)) * 60 / max(1, long); out = f"measure: {len(shots)} shots" + (f" with {seen} views" if seen > len(shots) else "") + f", another one every {each:.1f} s; {len(photo)} real photos ({len(cut)} cut out), {len(clip)} clips = {real:.0f} for each minute (good films: a shot every 4 to 5 s; with real pictures 8 to 13 of them for each minute)"
    built = sum(s.get("kind") == "3d" for s in shots) > .5 * len(shots)                          # one world in 3D from the first to the last picture needs no photos: they would tear it apart
    source = {json.loads(j.read_text("utf-8"))["file"] if (j := R / "build/clips" / c / "clip.json").exists() else c for c in clip}; whole = sum(s.get("kind") == "full" for s in shots); own = len(source) + len(photo)
    if clip and long >= 20 and whole > 1.5 * own: out += f"\nlook  {whole} shots over the whole screen come from only {own} files: the same clip again and again looks cheap, as if nothing else was there. Search on (tools/find.py), or fewer shots in which more happens"
    if each > 6: out += "\nlook  few shots: people see one picture for too long (a shot through which the camera flies: say `views: 3` in its options)"
    if each < 3.2 and long >= 20 and not (clip and max(whole, len(clip)) * 2 > len(shots)): out += f"\nlook  {len(shots)} shots of {each:.1f} s: too many for a film that is built, each has only a part of the work and nothing has time to happen in it. Make one good shot out of two (built-film.md, One world)"
    if look in ("numbers", "drawn", "words") and long >= 20 and not clip and not any(f.startswith("assets/bg/") for f in files) and not any(s.get("kind") == "full" for s in shots): return out + f"\nlook  {long:.0f} seconds of {look} and nowhere a real place or a person: near to a lesson. Open and end in a real picture of the viewer's own day, place() with a photo or full() with a clip (their shelf, a hand that puts the thing down), and let the {'signs' if look == 'words' else 'drawing'} grow out of it (styles.md, A place and a person)"
    return out + ("\nlook  few real pictures: whatever lives, is eaten, worn or made by hand should not come from code (tools/find.py, film.py photo). A film that plays inside of something, where no camera comes, is one world in 3D instead: then most shots are 3D and this line stays away" if real < 7 and not built else "")


def draft(a):
    briefed(); T = timeline(); S =[s for s in T["scenes"] if not a.names or s["id"] in a.names]; w = a.width or (540 if H > W else 960); h = round(w * H / W / 2) * 2; t0 = time.time(); (R / "build/draft").mkdir(parents=True, exist_ok=True)
    if not S: raise Stop("no such scene")
    gated([x["id"] for x in S])
    with Studio() as s:
        for x in S: said = s.get("video", 7200, **{"from": x["t0"], "to": x["t1"]}, w=w, h=h, fps=30, n=a.n or 2, crf=18, preset="veryfast", out=f"build/draft/{x['id']}.mp4").decode().strip(); print(said, flush=True)
        print(end=(s.told(True) + "\n").lstrip("\n")); used = [f for f, h in json.loads(s.get("used")).items() if h]; E = json.loads(s.get("events")); told = measure(used, E["shots"], T["duration"], ((json.loads(b.read_text("utf-8")) if (b := R / "script/brief.json").exists() else {}).get("look") or {}).get("is", "")) if len(S) == len(T["scenes"]) else ""
    (R / "build/draft/join.txt").write_text("".join(f"file '{x['id']}.mp4'\n" for x in S), encoding="utf-8"); snd = next((f for f in ("build/sound/mix.wav", "build/voice/voice.wav") if (R / f).exists()), None)
    run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "build/draft/join.txt", *(["-ss", S[0]["t0"], "-i", snd, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "160k", "-shortest"] if snd and S == [x for x in T["scenes"] if S[0]["t0"] <= x["t0"] <= S[-1]["t0"]] else []), "-c:v", "copy", "build/draft.mp4")
    for f in (R / "build/look").glob("draft-*.jpg"): f.unlink()
    tool("sheets", "build/draft.mp4", "build/look/draft", "--every", a.every or .5, stdout=subprocess.DEVNULL); n = 0
    for f in sorted((R / "build/look/draft").glob("*.jpg"), key=lambda f: int(re.sub(r"\D", "", f.stem) or 0)): n += 1; f.replace(R / f"build/look/draft-{n:02d}.jpg")
    (R / "build/look/draft").rmdir(); print(f"build/draft.mp4 and {n} sheets build/look/draft-01.jpg ..., {time.time() - t0:.0f} s. Look at every sheet before you draw the film" + ("\n" + told if told else ""))
    if S == [x for x in T["scenes"] if S[0]["t0"] <= x["t0"] <= S[-1]["t0"]]:                                 # scenes that follow each other: the draft and the list of shots have the same clock. Its own file: build/events.json is the list of the whole film with its sounds, sound makes it and check reads it
        E["shots"] = [x for x in E["shots"] if S[0]["t0"] - .01 <= x["a"] < S[-1]["t1"] - .01]; mine = "build/draft/events.json"; (R / mine).write_text(json.dumps(E), encoding="utf-8"); clips = len({f.split("/")[2] for f in used if f.startswith("build/clips/")}); tool("rhythm", "build/draft.mp4", "--events", mine, "--at", S[0]["t0"], "--judge", *(["--footage"] if clips * 2 > len(E["shots"]) else []), *(["--end"] if S[-1] is T["scenes"][-1] else []))


def gate(a):
    """The opening beside good films, for somebody who did not build it. What counts and how stands in tools/gate.py."""
    briefed()
    if B.example(CFG): print("the example needs no judge"); return
    try:
        if a.same is not None: G.same(a.same); print("noted; the rest may be drawn"); return
        if a.go is not None: G.go(a.go, a.alone); print("noted; the rest may be drawn"); return
        T = timeline(); ids = G.opening(); w = G.load().get("waiting"); now = G.state(ids); tell = lambda n: print(f'Somebody who did not build it looks now: another agent when there is one, a person, the user. Give them this sentence and nothing else, no intentions, no hint which film is yours:\n  Open {G.folder(n) / "READ.md"} and do what it says.\nThen run python3 tools/film.py gate again. Nobody else there? Do something else first, answer as "myself", stricter than you like')
        if w and (G.folder(w["round"]) / "answer.json").exists():
            ok, why = G.judge()
            if ok: print(G.how(CFG)[0] + ". The rest may be drawn"); return
            lost = [r for r in G.load()["rounds"] if not r["passed"]]; raise Stop("NOT PASSED\n  " + "\n  ".join(why) + "\n" + ("Throw the weakest shot away and make another idea of it, do not mend it. Does the look itself not suit? Then script/brief.json first." if len(lost) < 2 else "Twice now. " + ('Nobody can be asked. Did both not suit the viewers, then it is the look: another one in script/brief.json and one opening in it. Else go on with the better one and write down what stays weak: python3 tools/film.py gate --go "..."' if alone() else 'Show the user the pictures with what is weak, and ask: another look, or go on? Their words: python3 tools/film.py gate --go "...". They do not answer any more: --go "what stays weak" --alone')))
        if w and w["opening"] == now["opening"] and (G.folder(w["round"]) / "READ.md").exists(): tell(w["round"]); return
        if (p := G.load().get("fits")) and not G.missing(CFG): print(p["how"] + ". The rest may be drawn"); return
        good = {d.name: fs for d in sorted((R / "build/bar").glob("*")) if d.is_dir() and (fs := sorted((f for f in d.iterdir() if f.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")), key=lambda f: [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", f.name)]))}
        if x := [n for n, fs in good.items() if len(fs) < 4]: raise Stop(f"build/bar/{x[0]}: at least four pictures from the first seconds of that film")
        w0, h0 = (300, round(300 * H / W)) if H >= W else (500, round(500 * H / W)); mine = []; end = min(25, max(x["t1"] for x in T["scenes"] if x["id"] in ids)); (R / "build/look").mkdir(parents=True, exist_ok=True)
        with Studio(own=True) as s:                                                             # its own: so that it is known which files the opening asked for
            shots = [x for x in json.loads(s.get("events"))["shots"] if x["a"] < end - .3]; span = lambda x: min(x["b"], end) - x["a"]; each = {x["id"]: 1 for x in shots}
            while shots and sum(each.values()) < G.PICTURES: x = max(shots, key=lambda x: span(x) / each[x["id"]]); each[x["id"]] += 1
            T = [x["a"] + span(x) * (k + .6) / each[x["id"]] for x in shots for k in range(each[x["id"]])]; T = [T[round(i * (len(T) - 1) / (G.PICTURES - 1))] for i in range(G.PICTURES)] if T else []
            if not T: raise Stop("the opening has no shot yet: film/scenes/" + ids[0] + ".js")
            for i, t in enumerate(T): f = R / f"build/look/_gate{i}.png"; s.get("shot", t=f"{t:.3f}", w=w0 * 2, h=round(h0 / 2) * 4, n=a.n or 16, out=f"build/look/_gate{i}.png"); mine.append(f)
            G.ready(B.load()["look"]["is"], [f for f, h in json.loads(s.get("used")).items() if h]); print(end=(s.told(True) + "\n").lstrip("\n"))
        n, key, codes = G.begin(["ours", *list(good)[:3]], now); d = G.folder(n); shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True)
        for k, name in key.items():
            fs = mine if name == "ours" else [good[name][round(i * (len(good[name]) - 1) / (G.PICTURES - 1))] for i in range(G.PICTURES)]; at = secrets.randbelow(G.PICTURES); cells = []
            for i, f in enumerate(fs): c = R / f"build/look/_cell{i}.png"; run("ffmpeg", "-v", "error", "-y", "-i", f, "-frames:v", "1", "-vf", f"scale={w0}:{h0}:force_original_aspect_ratio=decrease,pad={w0}:{h0}:(ow-iw)/2:(oh-ih)/2,setsar=1", c); cells.append(c)
            tool("sheets", "--images", d / f"{k}.jpg", *cells, "--labels", *[f"{i + 1}   # {codes[k]}" if i == at else str(i + 1) for i in range(G.PICTURES)], "--cols", 4 if H >= W else 2, stdout=subprocess.DEVNULL); [c.unlink() for c in cells]
        [f.unlink() for f in mine]; G.paper(n, list(key)); print(f"round {n}: {', '.join(ids)} beside {len(key) - 1} good films" + ("" if good else ". Without one beside it everything has to be 7 or more: put pictures into build/bar/NAME/")); tell(n)
    except G.No as e: raise Stop(str(e))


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
    briefed(); ids = [s["id"] for s in timeline()["scenes"]]; old, why = old_scenes(); want = [i for i in old if not a.names or i in a.names]
    if a.names and (x := set(a.names) - set(ids)): raise Stop(f"no scene {', '.join(x)}")
    gated(a.names or ids)
    if not want: print("every scene fits, nothing to draw"); return
    awake(); print(why.rstrip()); b = busy(); b and print("this will be slow:", ", ".join(b)); (R / "build/parts").mkdir(parents=True, exist_ok=True)
    todo = {i: [l.split() for l in parts("--todo", i).stdout.splitlines()] for i in want}; whole = sum(len(x) for x in todo.values()); done = 0; t0 = time.time(); lock = threading.Lock(); rest = sorted(want, key=lambda i: -len(todo[i])); stop = threading.Event(); wrong = []
    def scene(s, i):
        nonlocal done; L = R / f"build/parts/{i}.lock"
        if L.exists():                                                                      # another run draws it, or one that was stopped left the lock
            try: os.kill(int(L.read_text("utf-8")), 0); mine = int(L.read_text("utf-8")) == os.getpid()
            except (ProcessLookupError, ValueError): mine = True
            except PermissionError: mine = False
            if not mine: print(f"{i}: another run draws it"); return
        L.write_text(str(os.getpid()), encoding="utf-8")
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
def sound_fits(): f = R / "build/sound/made.txt"; return f.exists() and (R / "build/sound/mix.wav").exists() and f.read_text("utf-8") == sound_print()


def sound(a=None):
    with Studio() as s: s.get("log", out="build/events.json"); print(end=s.told(True))
    p = sound_print(); run(PY, "sound/make.py"); (R / "build/sound/made.txt").write_text(p, encoding="utf-8")


# ---------------------------------------------------------------- the finished files
def piece(a):
    """What somebody shall see who decides whether the whole is made."""
    T = timeline(); ids = [s["id"] for s in T["scenes"]]; a.names = a.names or G.opening()
    if a.names != ids[(i := ids.index(a.names[0]) if a.names[0] in ids else 0):i + len(a.names)]: raise Stop("scenes that follow each other: " + " ".join(ids))
    render(a)
    if not sound_fits(): sound()
    t0 = T["scenes"][i]["t0"]; long = T["scenes"][i + len(a.names) - 1]["t1"] - t0; (R / "out").mkdir(exist_ok=True); (R / "build/piece.txt").write_text("".join(f"file 'parts/{x}.mp4'\n" for x in a.names), encoding="utf-8")
    run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "build/piece.txt", "-ss", t0, "-t", long, "-i", "build/sound/mix.wav", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", 18, "-pix_fmt", "yuv420p", "-af", f"afade=t=out:st={max(0, long - .4):.3f}:d=0.4", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-shortest", "out/piece.mp4"); print(f"out/piece.mp4: {' '.join(a.names)}, {long:.1f} s")


def finish(a):
    briefed(); gated(); old, why = old_scenes()
    if old: raise Stop("scenes are missing or old, draw them first (python3 tools/film.py render):\n" + why.rstrip())
    if not sound_fits(): print("the sound is older than the film, made again"); sound()
    (R / "out").mkdir(exist_ok=True); T = timeline(); (R / "build/join.txt").write_text("".join(f"file 'parts/{s['id']}.mp4'\n" for s in T["scenes"]), encoding="utf-8"); src = ["-f", "concat", "-safe", "0", "-i", "build/join.txt"]; ff = ["ffmpeg", "-v", "error", "-y"]
    label = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"; colour = "-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv -pix_fmt yuv420p -r 30".split(); lang = {"my": "mya", "en": "eng", "th": "tha", "zh": "zho", "ja": "jpn", "ko": "kor", "hi": "hin"}.get(CFG.get("lang", "my"), CFG.get("lang")); tags = ["-map", "0:v", "-map", "1:a", "-movflags", "+faststart", "-metadata", f"title={CFG['title']}", "-metadata:s:a:0", f"language={lang}", "-t", f"{T['duration']:.3f}"]
    run(*ff, *src, "-i", "build/sound/mix.wav", *tags, "-vf", label, *"-c:v libx264 -preset medium -crf 19 -maxrate 16M -bufsize 32M -profile:v high -bf 2 -g 15 -flags +cgop".split(), *colour, *"-c:a aac -b:a 384k build/big.mp4".split()); os.replace("build/big.mp4", f"out/{NAME}.mp4")
    k = 720 / min(W, H); w, h = round(W * k / 2) * 2, round(H * k / 2) * 2; big = (R / f"out/{NAME}.mp4").stat().st_size * 8 / T["duration"] / 1000 - 384; rate = int(max(300, min(2600, 46e6 * 8 / T["duration"] / 1000 - 112, big * .5)));                       # a calm film needs little: the small one never weighs more than the large one
    small = ["-vf", f"scale={w}:{h}:flags=lanczos,hqdn3d=1.2:1.2:3:3," + label, *f"-c:v libx264 -preset medium -b:v {rate}k -maxrate {rate * 5 // 2}k -bufsize {rate * 4}k -profile:v high".split(), *colour, "-passlogfile", "build/pass"]
    run(*ff, *src, *small, "-pass", "1", "-an", "-f", "null", os.devnull); run(*ff, *src, "-i", "build/sound/mix.wav", *tags, *small, "-pass", "2", *"-c:a aac -b:a 112k build/small.mp4".split()); os.replace("build/small.mp4", f"out/{NAME}-small.mp4")
    if (R / "film/scenes/cover.js").exists(): cover()
    else: print("no cover: film/scenes/cover.js is missing")
    tool("subtitles"); (R / "build/finished.txt").write_text(now_print(), encoding="utf-8"); p = subprocess.run([str(PY), "tools/page.py"])
    for f in sorted((R / "out").iterdir()): print(f"  out/{f.name}  {f.stat().st_size / 1e6:.1f} MB")
    if p.returncode: raise Stop("the film is finished, but do not publish it before the licences are known")


def now_print(): return print_of([*R.glob("build/parts/*.json"), R / "build/sound/made.txt", R / "film/scenes/cover.js", R / "script/page.md", TL])
def finished(): f = R / "build/finished.txt"; return f.exists() and not old_scenes()[0] and sound_fits() and f.read_text("utf-8") == now_print() and (R / f"out/{NAME}.mp4").exists()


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
    if (w := flat()) and alone(): print("\nlook  " + w + ". Nobody could be asked: say it first of all when you hand the film over")
    elif w: print("\nWRONG  " + w); bad.append("the voice")
    h = G.how(CFG)
    if h: print("\nlook  " * bool(h[1]) + "\nthe opening: " * (not h[1]) + h[0] + (". Say it first of all when you hand the film over" if h[1] else ""))
    if bad: raise Stop("\n" + "\n".join(bad))
    print(("\nNOT PASSED: the file is fine, but nobody found that the film suits its viewers." if h and h[1] == "lost" else "\nall fine.") + " What no program can see: look at the whole film once (python3 tools/film.py draft, or tools/sheets.py out/... folder --every 0.5) and let a person listen to the voice")


# ---------------------------------------------------------------- footage
def clip(a):
    if len(a.names) != 2: raise Stop("clip NAME FILE --from 12 --to 40")
    name, file = a.names; f = pathlib.Path(file).expanduser(); f = f if f.is_absolute() else R / f; re.fullmatch(r"[\w-]+", name) or sys.exit("a simple name, please")
    if not f.exists(): raise Stop(f"{f} is not there")
    sys.path.insert(0, str(R / "tools")); import edit
    d = R / "build/clips" / name; shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True); i = edit.probe(f); t0, t1 = getattr(a, "from") or 0, a.to or i["duration"]; h = min(a.height or max(H, 1080), i["h"]); w = round(i["w"] * h / i["h"] / 2) * 2
    run("ffmpeg", "-v", "error", "-ss", t0, "-to", t1, "-i", f, "-an", "-vf", ",".join(filter(None, [edit.sdr(i, R / "build"), None if a.slow else "fps=30", f"scale={w}:{h}:flags=lanczos:out_color_matrix=bt601:out_range=pc"])), *(["-fps_mode", "passthrough"] if a.slow else []), "-q:v", "2", "-pix_fmt", "yuvj444p", d / "%05d.jpg")
    n = len(list(d.glob("*.jpg"))); (d / "clip.json").write_text(json.dumps({"file": str(f.relative_to(R)) if f.is_relative_to(R) else str(f), "from": t0, "fps": 30, "frames": n, "w": w, "h": h}, indent=1), encoding="utf-8"); print(f"build/clips/{name}: {n} pictures {w}x{h}, {n / 30:.1f} s")
    if a.slow: print(f"every picture once: it runs at {30 / i['fps']:.0%} of its speed" if i["fps"] else "")
    elif abs(30 / max(i["fps"], 1) % 1) > .02 and i["fps"] < 29: print(f"it has {i['fps']:.0f} pictures a second, some stand twice now: a camera that glides along will stutter a little. --slow takes each picture once: it glides, but runs a quarter faster and is as much shorter; good for calm hands and dough, not for people who walk or talk")
    elif i["fps"] > 45: print(f"it has {i['fps']:.0f} pictures a second: with --slow it becomes true slow motion ({30 / i['fps']:.0%} of the speed)")
    if not f.is_relative_to(R): print("the file lies outside this folder: copy it into footage/ so that the film can be made again")


def photo(a):
    if len(a.names) != 2: raise Stop("photo NAME FILE, for instance: photo worm assets/bg/worm-11.jpg")
    if not PY.exists(): raise Stop("this copy is not ready yet: python3 tools/film.py setup")
    tool("photo", *a.names, *(["--only", a.only] if a.only else []), *(["--crop", a.crop] if a.crop else []), *(["--no-cut"] if a.no_cut else []), *[x for w in a.without for x in ("--without", w)])


def treat(a):
    if len(a.names) < 2: raise Stop("treat NAME KIND, for instance: treat worm paper (paper, print, ink, plan, paint)")
    if not PY.exists(): raise Stop("this copy is not ready yet: python3 tools/film.py setup")
    tool("treat", *a.names, *(["--inks", a.inks] if a.inks else []))


def blur(a):
    if len(a.names) < 2: raise Stop("blur FILE x0,y0,x1,y1, for instance: blur assets/bg/shop-3.jpg 0.62,0.10,0.71,0.22")
    if not PY.exists(): raise Stop("this copy is not ready yet: python3 tools/film.py setup")
    tool("treat", "--blur", *a.names)


def style(a):
    import style as s; s.main(a.names)


# ---------------------------------------------------------------- the whole way
def status(a=None):
    ok = lambda b: "done" if b else "to do"; old, why = old_scenes() if TL.exists() else ([s["id"] for s in load("script/script.json")["scenes"]], ""); have = [s["id"] for s in load("script/script.json")["scenes"] if not (R / f"film/scenes/{s['id']}.js").exists()]
    print(f"{NAME}: {W}x{H}" + (f", {clock(timeline()['duration'])}" if TL.exists() else "")); print("packages     ", ok(PY.exists() and (R / "engine/node_modules/three").exists())); print("brief        ", "complete" if not B.missing(CFG) else "to do: python3 tools/film.py brief"); w = G.missing(CFG); print("opening      ", w or (G.how(CFG) or ["the example needs no judge"])[0]); print("times        ", ok(fresh_times())); print("scenes       ", "all written" if not have else "not written yet: " + " ".join(have))
    print("drawn        ", "all" if not old else "missing or old: " + " ".join(old)); print("sound        ", ok(sound_fits())); print("finished film", ok(finished())); return old


def everything(a):
    briefed(); (R / "build/timeline.json").exists() and gated(); doctor_quiet = shutil.which("ffmpeg") and shutil.which("node"); doctor_quiet or doctor(a)
    if not (PY.exists() and (R / "engine/node_modules/three").exists()) or a.fresh: setup(a)
    else: tool("fetch")
    if not fresh_times(): voice(a); when()
    gated(); layout(argparse.Namespace(names=[]))
    a.names = []; render(a)
    if not sound_fits(): sound()
    if not finished(): finish(a)
    check(a)


COMMANDS = {"doctor": doctor, "setup": setup, "brief": brief, "gate": gate, "voice": voice, "recording": recording, "piece": piece, "time": when, "look": look, "model": model, "layout": layout, "draft": draft, "render": render, "sound": sound, "music": music, "finish": finish, "cover": cover, "check": check, "all": everything, "status": status, "studio": studio, "clip": clip, "photo": photo, "treat": treat, "blur": blur, "style": style, "freeze": freeze}
if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("command", choices=COMMANDS, metavar="COMMAND"); p.add_argument("--same"); p.add_argument("--go"); p.add_argument("--alone", action="store_true"); p.add_argument("names", nargs="*")
    for k, t in dict(takes=int, studios=int, width=int, height=int, n=int, every=float, to=float).items(): p.add_argument(f"--{k}", type=t, default={"studios": 2}.get(k))
    p.add_argument("--from", type=float); p.add_argument("--black", nargs="*", default=[]); p.add_argument("--photo", nargs="*"); p.add_argument("--fresh", action="store_true"); p.add_argument("--slow", action="store_true"); p.add_argument("--only"); p.add_argument("--crop"); p.add_argument("--inks"); p.add_argument("--without", action="append", default=[]); p.add_argument("--no-cut", action="store_true"); a = p.parse_args(); sys.stdout.reconfigure(line_buffering=True)
    for k in filter(None, (signal.SIGTERM, getattr(signal, "SIGHUP", None))): signal.signal(k, lambda *_: sys.exit(143))
    with contextlib.suppress(Exception): os.nice(10)   # the user goes on working: everything started from here lets other programs go first
    try: COMMANDS[a.command](a)
    except Stop as e: sys.exit(f"{e}" + ("\nSTOPPED here, the film is not finished: correct this and run `all` again, it goes on" if a.command == "all" else ""))
    except KeyboardInterrupt: sys.exit(130)
