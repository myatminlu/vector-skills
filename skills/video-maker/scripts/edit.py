"""Cutting and mending real footage: python edit.py COMMAND ...      needs ffmpeg and numpy; captions also need node and Chrome

  probe FILE                                  size, pictures a second, turned?, HDR?, sound, loudness, how much of it is quiet
  cut FILE OUT --keep 3.2-18 21.5-60          only these parts, in this order, exact to the picture, without clicks at the cuts
  quiet FILE OUT [--longer .6] [--leave .16]  takes the pauses out (--dry only tells which)
  reframe FILE OUT --to 9:16 --way crop --at 0:.5 4.2:.35      another shape. crop follows a path (second:place from the left 0..1), blur puts the whole picture on a soft copy of itself, fit on a colour
  join OUT A B C ... [--fade .4]              one after the other, also of different sizes
  speed FILE OUT 1.25                         faster or slower, the voice keeps its pitch
  loud FILE OUT [--lufs -14] [--clean]        the right loudness; --clean takes rumble and hiss away first
  music FILE OUT SONG [--level -22]           music under it that goes down while somebody speaks
  align FILE TEXT.txt OUT.srt                 you know what is said (one line for each subtitle): when is it said, to about a quarter of a second
  captions FILE OUT SUBS.srt [--words] [--size 58] [--rows 2] [--back shadow|box|none] [--y .74] [--color #fff] [--hi #ffd43b] [--font "Noto Sans Myanmar"]     words burnt into the picture. Drawn by Chrome, so Burmese, Thai, Arabic and Hindi come out right (ffmpeg's own drawtext does not shape them)
  hide FILE OUT --box 120,300,400,60 --box 40,900,300,50@12-18     a name, a number, a face that nobody may see: covered (x, y, width, height in pixels, seconds from-to). A solid patch: a blur can be undone
  loop FILE OUT [--fade 1] [--times 30]       a screen plays it for ever: black at both ends goes away, the end becomes the beginning softly, picture and sound. --times: so often in one file, for players that make a pause between two files
  color FILE --at 540,900@2                   which colour is there? Says it both ways, as players read it with BT.709 and with BT.601. Your colour is the second one? then: color FILE OUT --was 601
  mend FILE OUT --bad 4.10 8.00-8.47          a glitch or a short black hole in the picture: the picture before it stays instead, the sound goes on
  small FILE OUT [--mb 48]                    under a size, to send

The source is never changed. Every step makes a new file with little loss (CRF 16); times of a cut are printed as JSON (OUT.json), so that subtitles can follow (--srt IN.srt OUT.srt with cut and quiet).
"""
import argparse, json, math, os, pathlib, re, shutil, subprocess, sys, tempfile, unicodedata
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
SR = 48000
def sh(*a, **k): return subprocess.run([str(x) for x in a], check=True, **k)
def ff(*a): return sh("ffmpeg", "-v", "error", "-stats" if sys.stderr.isatty() else "-nostats", "-y", *a[:-1], "-map_metadata", -1, a[-1])                 # a phone writes the place where it filmed into the file: that never goes along


def probe(f):
    j = json.loads(sh("ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", f, capture_output=True, text=True).stdout); v = next((s for s in j["streams"] if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")), None); a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None); o = {"file": str(f), "duration": float(j["format"].get("duration", 0)), "sound": a is not None, "subtitle_tracks": sum(s["codec_type"] == "subtitle" for s in j["streams"]) + int((v or {}).get("closed_captions") or 0)}
    if a: o |= {"channels": a.get("channels"), "rate": int(a.get("sample_rate", 0))}
    if v:
        turn = next((int(float(d["rotation"])) for d in v.get("side_data_list", []) if "rotation" in d), 0); w, h = v["width"], v["height"]; w, h = (h, w) if turn % 180 else (w, h); rate = lambda s: (lambda n, d: n / d if d else 0)(*map(float, s.split("/"))); real, avg = rate(v["r_frame_rate"]), rate(v["avg_frame_rate"])
        know = lambda k: None if v.get(k) in (None, "unknown", "unspecified") else v[k]
        o |= {"w": w, "h": h, "fps": round(avg, 3), "steady": abs(real - avg) < .02 * max(real, 1), "out_fps": min((24, 25, 30, 50, 60), key=lambda x: abs(x - (avg or 30))) if abs(real - avg) < .02 * max(real, 1) else 30 if avg <= 31 else 60, "turned": turn, "codec": v["codec_name"], "transfer": v.get("color_transfer"), "matrix": know("color_space"), "range": know("color_range"), "hdr": v.get("color_transfer") in ("arib-std-b67", "smpte2084")}
    return o


# ---------------------------------------------------------------- colours of phones: HDR (HLG, PQ) must become ordinary video, else it looks grey or burnt out
def cube(path, transfer, n=33):
    """A table from HDR (HLG or PQ, BT.2020) to ordinary video (BT.709): the white of paper (203 nits) lies just under the top, lights roll off above it."""
    def light(x):
        if transfer == "smpte2084": p = x ** (1 / 78.84375); return 1e4 * (max(p - .8359375, 0) / (18.8515625 - 18.6875 * p)) ** (1 / .1593017578125)
        return x * x / 3 if x <= .5 else (math.exp((x - .55991073) / .17883277) + .28466892) / 12
    L = [light(k / (n - 1)) for k in range(n)]; knee, top, rows = .72, 1000 / 203, [f"LUT_3D_SIZE {n}"]; code = lambda v: 4.5 * v if v < .018 else 1.099 * v ** .45 - .099; end = 1 - math.exp(-(top - knee) / (1 - knee))
    for b in L:
        for g in L:
            for r in L:                                                                     # red runs fastest in a .cube
                k = 1 / 203 if transfer == "smpte2084" else 1000 / 203 * max(.2627 * r + .6780 * g + .0593 * b, 1e-6) ** .2; c = [r * k, g * k, b * k]; m = max(c)
                if m > knee: f = (knee + (1 - knee) * (1 - math.exp(-(m - knee) / (1 - knee))) / end) / m; c = [x * f for x in c]
                r2, g2, b2 = c; rows.append("%.5f %.5f %.5f" % tuple(min(1., code(min(1., max(0., v)))) for v in (1.6605 * r2 - .5876 * g2 - .0728 * b2, -.1246 * r2 + 1.1329 * g2 - .0083 * b2, -.0182 * r2 - .1006 * g2 + 1.1187 * b2)))
    pathlib.Path(path).write_text("\n".join(rows) + "\n", encoding="utf-8")


TAG = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"                # the labels go along with the pictures: newer ffmpeg forgets two of three when they are only options of the encoder
def sdr(i, folder=None):
    """The filter that gives all footage the same ordinary colours (BT.709, the levels of video) and writes that into the file: HDR of phones, old BT.601, full range. Without a label: small ones were made with 601, larger ones are read as 709, as players do."""
    if not i.get("hdr"):
        old = i.get("matrix") in ("smpte170m", "bt470bg", "fcc") or not i.get("matrix") and min(i.get("w", 720), i.get("h", 720)) < 720; full = i.get("range") == "pc"
        return f"scale=in_color_matrix={'bt601' if old else 'bt709'}:in_range={'pc' if full else 'tv'}:out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p,{TAG}" if old or full else TAG
    f = pathlib.Path(folder or tempfile.gettempdir()) / f"{i['transfer']}.cube"; f.parent.mkdir(parents=True, exist_ok=True); cube(f, i["transfer"]); q = str(f).replace("\\", "/").replace(":", "\\:").replace("'", "\\'"); return f"scale=in_color_matrix=bt2020:in_range=tv:out_range=pc,format=gbrp10le,lut3d=file='{q}',scale=in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p,{TAG}"


PIC = "-c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart".split(); SND = "-c:a aac -b:a 256k -ar 48000".split()
def chain(*f): return ",".join(x for x in f if x)


def samples(f, i, ch=2):
    import numpy as np
    if not i["sound"]: return np.zeros((int(i["duration"] * SR), ch), np.float32)
    return np.frombuffer(sh("ffmpeg", "-v", "error", "-i", f, "-map", "0:a:0", "-af", "aresample=async=1:first_pts=0", "-ac", ch, "-ar", SR, "-f", "f32le", "-", capture_output=True).stdout, np.float32).reshape(-1, ch).copy()


def quiet_parts(x, longer, below=None):
    """(from, to) in seconds of the parts without a voice. The limit follows the recording: a third of the way (in dB) from its own noise to its loud parts."""
    import numpy as np
    m = x.mean(1); n = SR // 100; e = np.sqrt((m[: len(m) // n * n].reshape(-1, n) ** 2).mean(1) + 1e-12); e = np.convolve(e, np.ones(5) / 5, "same"); db = 20 * np.log10(e + 1e-9); low = max(np.percentile(db, 5), -75); lim = below if below is not None else low + .35 * (np.percentile(db, 92) - low); out = []; c = 0
    for k, q in enumerate([*(db < lim), False]):
        if q: c += 1
        else:
            if c * .01 >= longer: out.append(((k - c) * .01, k * .01))
            c = 0
    return out, float(lim)


def cut_to(f, out, i, keep, srt=None):
    """keep: seconds. Picture and sound are cut at the same pictures, so they never drift apart."""
    import numpy as np
    F = i["out_fps"]; total = int(i["duration"] * F); K = [(max(0, round(a * F)), min(total, round(b * F))) for a, b in keep]; K = [(a, b) for a, b in K if b > a]
    if not K: sys.exit("nothing would be left")
    x = samples(f, i); parts = []
    for a, b in K:
        p = x[round(a / F * SR):round(b / F * SR)]; p = np.pad(p, ((0, round((b - a) / F * SR) - len(p)), (0, 0))); n = min(len(p) // 3, SR // 125); r = np.linspace(0, 1, n)[:, None]; p[:n] *= r; p[len(p) - n:] *= r[::-1]; parts.append(p)
    with tempfile.TemporaryDirectory() as d:
        w = pathlib.Path(d) / "a.raw"; w.write_bytes(np.concatenate(parts).astype(np.float32).tobytes()); snd = ["-f", "f32le", "-ar", SR, "-ac", 2, "-i", w]
        if all(a[1] <= b[0] for a, b in zip(K, K[1:])): sel = "+".join(f"between(n,{a},{b - 1})" for a, b in K); ff("-i", f, *snd, "-filter_complex", f"[0:v:0]{chain(sdr(i, d), f'fps={F}')},select='{sel}',setpts=N/({F}*TB)[v]", "-map", "[v]", "-map", "1:a", *PIC, "-r", F, *SND, "-shortest", out)
        else:                                                                               # another order: piece by piece
            for k, (a, b) in enumerate(K): ff("-ss", max(0, a / F - 1), "-i", f, "-an", "-vf", chain(sdr(i, d), f"fps={F}", f"trim=start={min(1, a / F):.5f}:duration={(b - a) / F:.5f}", "setpts=PTS-STARTPTS"), "-frames:v", b - a, *PIC, f"{d}/{k}.mp4")
            (pathlib.Path(d) / "j.txt").write_text("".join(f"file '{k}.mp4'\n" for k in range(len(K))), encoding="utf-8"); ff("-f", "concat", "-safe", 0, "-i", f"{d}/j.txt", *snd, "-map", "0:v", "-map", "1:a", "-c:v", "copy", *SND, "-shortest", "-movflags", "+faststart", out)
    at = 0; E = []
    for a, b in K: E.append({"from": a / F, "to": b / F, "at": round(at, 3)}); at += (b - a) / F
    pathlib.Path(str(out) + ".json").write_text(json.dumps(E), encoding="utf-8"); print(f"{i['duration']:.1f} s -> {at:.1f} s, {len(K)} parts; {out}.json tells where each part went")
    if srt:
        C = []
        for a, b, t in read_srt(srt[0]):
            for e in E:
                p, q = max(a, e["from"]), min(b, e["to"])
                if q - p > .3: C.append((p - e["from"] + e["at"], q - e["from"] + e["at"], t))
        C.sort(); C2 = []
        for c in C:
            if C2 and C2[-1][2] == c[2] and c[0] - C2[-1][1] < .3: C2[-1] = (C2[-1][0], c[1], c[2])
            else: C2.append(c)
        write_srt(srt[1], C2)


# ---------------------------------------------------------------- subtitles
def read_srt(f):
    s = lambda t: (lambda h, m, x: int(h) * 3600 + int(m) * 60 + float(x.replace(",", ".")))(*t.strip().split()[0].split(":")); out = []
    for b in re.split(r"\n\s*\n", pathlib.Path(f).read_text(encoding="utf-8-sig").replace("\r", "").strip()):
        l = b.split("\n"); k = next((n for n, x in enumerate(l) if "-->" in x), None)
        if k is not None and l[k + 1:]: a, z = l[k].split("-->"); out.append((s(a), s(z), "\n".join(l[k + 1:]).strip()))
    return out
def write_srt(f, C): st = lambda t: "%02d:%02d:%02d,%03d" % (t // 3600, t // 60 % 60, t % 60, round(t * 1000) % 1000); pathlib.Path(f).write_text("\n".join(f"{n}\n{st(a)} --> {st(b)}\n{t}\n" for n, (a, b, t) in enumerate(C, 1)), encoding="utf-8"); print(f, len(C), "subtitles")
letters = lambda s: sum(unicodedata.category(c)[0] in "LN" for c in s)


def align(a):
    i = probe(a.file); x = samples(a.file, i); q, _ = quiet_parts(x, .14); L = [l.strip() for l in pathlib.Path(a.more[0]).read_text("utf-8").splitlines() if l.strip()]; loud = []; p = 0.
    for s, e in q + [(len(x) / SR, len(x) / SR)]:
        if s > p + .08: loud.append((p, s))
        p = e
    whole = sum(b - s for s, b in loud); n = [max(1, letters(l)) for l in L]; ends = [b for _, b in loud]; done = 0; T = [loud[0][0]]
    def at(share):
        s = share * whole
        for u, v in loud:
            if s <= v - u: return u + s
            s -= v - u
        return loud[-1][1]
    for k in n[:-1]: done += k; t = at(done / sum(n)); near = min(ends, key=lambda e: abs(e - t)); T.append(near if abs(near - t) < .9 else t)      # a line ends at a breath when one is near
    C = []
    for k, l in enumerate(L):
        s = T[k] if k == 0 else next((u for u, v in loud if u >= T[k] - .01), T[k]) if T[k] in ends else T[k]; e = T[k + 1] if k + 1 < len(L) else loud[-1][1]; C.append((s, max(e, s + .4), l))
    write_srt(a.more[1], C)


PAGE = """<!doctype html><meta charset=utf-8><style>FACE html,body{margin:0;background:transparent}#b{position:absolute;left:7%;right:7%;top:0;text-align:center;font:700 SIZEpx/1.62 FONT;color:COLOR;text-wrap:balance;white-space:pre-line}
#b.shadow{-webkit-text-stroke:.13em #000d;paint-order:stroke fill;text-shadow:0 0 .2em #000a,0 .04em .45em #0008}#b.box span.t{background:#000b;border-radius:.28em;padding:.16em .5em;box-decoration-break:clone;-webkit-box-decoration-break:clone}#b i{font-style:normal}#b i.now{color:HI}#b i.next{color:#b9b9b9}</style><div id=b class=BACK></div>
<script>const C=CUES;function none(){const x=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),f=getComputedStyle(b).fontFamily,draw=c=>{x.canvas.width=x.canvas.height=60;x.font='700 36px '+f;x.fillText(c,8,44);return x.getImageData(0,0,60,60).data.join()},box=draw('\\u0378');return [...new Set(C.flatMap(c=>[...c.words.join('')]))].filter(c=>/[\\p{L}\\p{N}]/u.test(c)&&draw(c)===box)}
function rows(){let m=0,k=0;C.forEach((c,i)=>{show(i);const r=Math.round(b.offsetHeight/parseFloat(getComputedStyle(b).lineHeight));if(r>m){m=r;k=i}});return [m,k]}
function fit(max){const s=parseFloat(getComputedStyle(b).fontSize);let f=1,r=rows();while(r[0]>max&&f>.76){f-=.04;b.style.fontSize=s*f+'px';r=rows()}return [r[0],Math.round(s*f),C[r[1]].words.join('')]}
function show(k){const c=C[k];b.innerHTML='';const t=document.createElement('span');t.className='t';c.words.forEach((w,i)=>{for(const p of w.match(/\\S+|\\s+/g)||[]){if(!p.trim()){t.append(p);continue}const e=document.createElement('i');e.textContent=p;if(c.now>=0)e.className=i===c.now?'now':i>c.now?'next':'';t.append(e)}});b.append(t);for(const e of t.children)e.style.whiteSpace=e.offsetWidth<b.offsetWidth*.6&&e.getClientRects().length<3?'nowrap':'normal';b.style.top=(HIGH*PLACE-b.offsetHeight/2)+'px';const r=b.getBoundingClientRect();return [r.top,r.bottom,t.getBoundingClientRect().left]}</script>"""
SHOTS = r"""
import { spawn } from 'node:child_process'; import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const [bin, page, out, w, h, n, max] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), 'cap-')), c = spawn(bin, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${dir}`, `--window-size=${w},${h}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = await new Promise((ok, no) => { let s = ''; c.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); c.on('close', () => no(new Error('Chrome ended: ' + s.slice(-400)))); setTimeout(() => no(new Error('Chrome did not start')), 20000).unref(); });
let bad = 0; try {
  const tab = (await (await fetch(`http://127.0.0.1:${new URL(ws).port}/json`)).json()).find(t => t.type === 'page'), s = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(ok => s.onopen = ok); let id = 0; const wait = new Map(); s.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result ?? m); wait.delete(m.id); }; const send = (method, params = {}) => new Promise(ok => { wait.set(++id, ok); s.send(JSON.stringify({ id, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false }); await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); await send('Page.enable'); await send('Page.navigate', { url: 'file://' + page }); await new Promise(ok => setTimeout(ok, 600)); await send('Runtime.evaluate', { expression: `document.fonts.load('700 40px Own', C.map(c => c.words.join('')).join('')).catch(() => 0).then(() => document.fonts.ready).then(() => 1)`, awaitPromise: true });
  const lost = (await send('Runtime.evaluate', { expression: 'none()', returnByValue: true })).result.value; if (lost.length) { console.error(`no font on this computer for: ${lost.slice(0, 12).join(' ')}   Get one (free ones: https://fonts.google.com/noto) and name it: --font FILE.ttf`); bad = 2; }
  const f = (await send('Runtime.evaluate', { expression: `fit(${max})`, returnByValue: true })).result.value; console.log(`letters of ${f[1]} pixels, at most ${f[0]} rows`); if (f[0] > +max) console.log(`look  more than ${max} rows even with smaller letters, make two subtitles of it: ${f[2]}`);
  for (let i = 0; i < (bad ? 0 : +n); i++) { const r = await send('Runtime.evaluate', { expression: `show(${i})`, returnByValue: true }), [top, bottom, left] = r.result.value; if (top < 0 || bottom > +h || left < 0) { console.error('does not fit: subtitle picture', i); bad = 1; } const p = await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }); writeFileSync(join(out, i + '.png'), Buffer.from(p.data, 'base64')); }
  s.close(); } finally { c.kill(); await new Promise(ok => c.exitCode !== null ? ok() : c.on('close', ok)); rmSync(dir, { recursive: true, force: true, maxRetries: 6 }); } process.exit(bad);
"""
def browser():
    for c in [os.environ.get("CHROME"), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", *map(shutil.which, ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"))]:
        if c and pathlib.Path(c).exists(): return c
    sys.exit("captions need Google Chrome or Chromium (CHROME=/path/to/chrome)")


def captions(a):
    i = probe(a.file); C = read_srt(a.more[0]); W, H = i["w"], i["h"]; size = a.size or round(min(W, H) * .054); P = []                     # P: (from, to, words, which one is spoken now)
    for s, e, t in C:
        w = re.findall(r"\S+\s*", t) if a.words else [t]
        if not a.words: P.append((s, e, w, -1)); continue
        n = [max(1, letters(x)) for x in w]; u = s
        for k, x in enumerate(n): v = u + (e - s) * x / sum(n); P.append((u, v, w, k)); u = v
    y = a.y if a.y is not None else (.72 if H > W else .86); own = a.font and pathlib.Path(a.font).suffix.lower() in (".ttf", ".otf", ".woff2"); font = ('Own, ' if own else f'"{a.font}", ') if a.font else ""; page = PAGE
    if own and not pathlib.Path(a.font).is_file(): sys.exit(f"{a.font} is not there")
    for k, v in {"FACE": f"@font-face{{font-family:Own;font-weight:100 900;src:url('{pathlib.Path(a.font).resolve().as_uri()}')}}" if own else "", "SIZE": size, "FONT": font + '"Noto Sans Myanmar", "Myanmar Sangam MN", Padauk, "Noto Sans", Arial, sans-serif', "COLOR": a.color, "HI": a.hi, "BACK": a.back, "HIGH": H, "PLACE": y, "CUES": json.dumps([{"words": w, "now": n} for _, _, w, n in P], ensure_ascii=False).replace("<", "\\u003c")}.items(): page = page.replace(k, str(v), 1) if k != "HIGH" else page.replace(k, str(v))
    with tempfile.TemporaryDirectory() as d:
        d = pathlib.Path(d); (d / "p.html").write_text(page, encoding="utf-8"); (d / "s.mjs").write_text(SHOTS, encoding="utf-8"); (d / "png").mkdir(); p = subprocess.run(["node", d / "s.mjs", browser(), d / "p.html", d / "png", str(W), str(H), str(len(P)), str(a.rows)])
        if p.returncode == 2: sys.exit(2)
        if p.returncode: sys.exit("a subtitle does not fit into the picture: shorter lines, or a smaller --size")
        ff("-f", "lavfi", "-i", f"color=black@0:s={W}x{H},format=rgba", "-frames:v", 1, d / "png/none.png"); t = 0; l = ["ffconcat version 1.0"]; put = lambda n, long: l.extend([f"file png/{n}.png", f"duration {long:.4f}"])
        for k, (s, e, *_) in enumerate(P):
            if s > t + .001: put("none", s - t); t = s
            if e > t: put(k, e - t); t = e
        put("none", max(.1, i["duration"] - t)); l.append("file png/none.png"); (d / "l.txt").write_text("\n".join(l), encoding="utf-8"); F = i["out_fps"]
        ff("-i", a.file, "-f", "concat", "-safe", 0, "-i", d / "l.txt", "-filter_complex", f"[0:v:0]{chain(sdr(i, d), f'fps={F}')}[a];[1:v]fps={F},format=rgba,scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[b];[a][b]overlay=0:0:eof_action=pass,format=yuv420p[v]", "-map", "[v]", *(["-map", "0:a:0", "-c:a", "copy"] if i["sound"] else []), *PIC, a.out)
    print(f"{a.out}: {len(C)} subtitles. Look at some of them: python3 '{pathlib.Path(__file__).resolve().with_name('sheets.py')}' {a.out} words.jpg " + " ".join(f"{(s + e) / 2:.1f}" for s, e, _ in C[:: max(1, len(C) // 6)]))


# ---------------------------------------------------------------- the other commands
def reframe(a):
    i = probe(a.file); p, q = map(int, a.to.split(":")); w, h = i["w"], i["h"]; R = p / q; F = i["out_fps"]; H = 2 * round((1080 if R >= 1 else 1080 / R) / 2); W = 2 * round(H * R / 2); start = f"[0:v:0]{chain(sdr(i), f'fps={F}')}"
    if a.way == "crop":
        wide = w / h > R; cw, ch = (h * R, h) if wide else (w, w / R); room = (w - cw) if wide else (h - ch); P = [tuple(map(float, x.split(":"))) for x in a.at] or [(0, .5)]; cen = lambda u: min(max(u * (w if wide else h) - (cw if wide else ch) / 2, 0), room); e = f"{cen(P[0][1]):.2f}"
        for (_, u), (t, v) in zip(P, P[1:]): d = a.move; s = f"clip((t-{t - d / 2:.3f})/{d},0,1)"; e += f"+({cen(v) - cen(u):.2f})*({s})*({s})*(3-2*({s}))"        # goes over softly around the given second
        g = f"{start},crop={cw:.0f}:{ch:.0f}:" + (f"'{e}':0" if wide else f"0:'{e}'") + f",scale={W}:{H}:flags=lanczos,setsar=1[v]"
    else:
        s = min(W / w, H / h); fw, fh = 2 * round(w * s / 2), 2 * round(h * s / 2); back = f"[x]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},gblur=sigma=34,eq=brightness=-.08:saturation=.85[b]" if a.way == "blur" else f"[x]scale={W}:{H},drawbox=c={a.color if a.color != '#fff' else 'black'}:t=fill[b]"; g = f"{start},split[x][y];{back};[y]scale={fw}:{fh}:flags=lanczos[f];[b][f]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]"
    ff("-i", a.file, "-filter_complex", g, "-map", "[v]", *(["-map", "0:a:0", "-c:a", "copy"] if i["sound"] else []), *PIC, a.out); print(a.out, f"{W}x{H}")


def join(a):
    out, fs = a.file, [a.out, *a.more]; I = [probe(f) for f in fs]; W, H, F = I[0]["w"] // 2 * 2, I[0]["h"] // 2 * 2, I[0]["out_fps"]; d = a.fade; g = []; inp = []
    for k, (f, i) in enumerate(zip(fs, I)):
        inp += ["-i", f]; g.append(f"[{k}:v:0]{chain(sdr(i), f'fps={F}', f'scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos', f'pad={W}:{H}:(ow-iw)/2:(oh-ih)/2', 'setsar=1', 'format=yuv420p', 'settb=AVTB', 'setpts=PTS-STARTPTS')}[v{k}]"); T = i["duration"]
        g.append((f"[{k}:a:0]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,apad,atrim=0:{T:.4f}" if i["sound"] else f"anullsrc=r=48000:cl=stereo,atrim=0:{T:.4f}") + (f",afade=t=in:d=0.01,afade=t=out:st={T - .01:.4f}:d=0.01" if not d else "") + f"[a{k}]")
    if d:
        v, s, t = "v0", "a0", I[0]["duration"]
        for k in range(1, len(fs)): g += [f"[{v}][v{k}]xfade=transition=fade:duration={d}:offset={t - d:.4f}[x{k}]", f"[{s}][a{k}]acrossfade=d={d}:c1=qsin:c2=qsin[y{k}]"]; v, s = f"x{k}", f"y{k}"; t += I[k]["duration"] - d
    else: g.append("".join(f"[v{k}][a{k}]" for k in range(len(fs))) + f"concat=n={len(fs)}:v=1:a=1[v][a]"); v, s = "v", "a"
    ff(*inp, "-filter_complex", ";".join(g), "-map", f"[{v}]", "-map", f"[{s}]", *PIC, *SND, out); print(out, f"{probe(out)['duration']:.1f} s")


def loudness(f, before=""):
    e = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(f), "-map", "0:a:0", "-af", chain(before, "loudnorm=I=-14:TP=-1.2:LRA=11:print_format=json"), "-f", "null", "-"], capture_output=True, text=True).stderr; return json.loads(e[e.rindex("{"):e.rindex("}") + 1])


def loud(a):
    if not probe(a.file)["sound"]: sys.exit("there is no sound in it")
    clean = "highpass=f=75,afftdn=nr=14:nt=w:tn=1" if a.clean else ""; m = loudness(a.file, clean); gain = a.lufs - float(m["input_i"]); ff("-i", a.file, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", chain(clean, f"volume={gain:.2f}dB", "aresample=192000", "alimiter=limit=.84:attack=4:release=60:level=0", "aresample=48000"), *SND, a.out); n = loudness(a.out)
    print(f"{m['input_i']} LUFS -> {n['input_i']} LUFS, true peak {n['input_tp']} dB")


def music(a):
    i = probe(a.file); T = i["duration"]; l = float(loudness(a.more[0])["input_i"]); song = f"[1:a:0]aloop=-1:size=2e9,atrim=0:{T:.3f},aresample=48000,aformat=channel_layouts=stereo,volume={a.level - l:.2f}dB,afade=t=in:d=0.6,afade=t=out:st={max(0, T - 2.5):.3f}:d=2.5"
    g = f"{song}[m];[0:a:0]aresample=48000,aformat=channel_layouts=stereo,asplit[v][k];[m][k]sidechaincompress=threshold=.02:ratio=6:attack=80:release=650[d];[v][d]amix=inputs=2:duration=first:normalize=0,alimiter=limit=.84:level=0[a]" if i["sound"] else f"{song}[a]"
    ff("-i", a.file, "-i", a.more[0], "-filter_complex", g, "-map", "0:v:0", "-map", "[a]", "-c:v", "copy", *SND, "-t", f"{T:.3f}", a.out); print(a.out, loudness(a.out)["input_i"], "LUFS; now the right loudness: edit.py loud")


def speed(a):
    k = float(a.more[0]); i = probe(a.file); t = []; r = k
    while r > 2: t.append("atempo=2"); r /= 2
    while r < .5: t.append("atempo=.5"); r /= .5
    ff("-i", a.file, "-map", "0:v:0", "-vf", chain(sdr(i), f"setpts=PTS/{k}", f"fps={i['out_fps']}"), *(["-map", "0:a:0", "-af", ",".join(t + [f"atempo={r:.5f}"]), *SND] if i["sound"] else []), *PIC, a.out); print(a.out, f"{probe(a.out)['duration']:.1f} s")


def hide(a):
    i = probe(a.file); f = []
    for b in a.box: q, _, t = b.partition("@"); x, y, w, h = map(int, q.split(",")); f.append(f"drawbox=x={x}:y={y}:w={w}:h={h}:c={a.color if a.color != '#fff' else 'gray'}:t=fill" + (":enable='between(t,{},{})'".format(*t.split("-")) if t else ""))
    if not f: sys.exit("what? --box x,y,width,height@from-to")
    ff("-i", a.file, "-map", "0:v:0", "-vf", chain(sdr(i), *f), *(["-map", "0:a:0", "-c:a", "copy"] if i["sound"] else []), *PIC, a.out); print(f"{a.out}: look at the first and the last moment of each patch, and in between when the picture moves")


def mend(a):
    i = probe(a.file); F = i["out_fps"]; B = [(round(float(b.split("-")[0]) * F), round(float(b.split("-")[-1]) * F)) for b in a.bad]
    if not B or min(x for x, _ in B) < 1: sys.exit("which pictures? --bad 4.10 8.00-8.47 (not the very first one: cut that off)")
    ff("-i", a.file, "-map", "0:v:0", "-vf", chain(sdr(i), f"fps={F}", "select='not(" + "+".join(f"between(n,{x},{y})" for x, y in B) + ")'", f"fps={F}"), *(["-map", "0:a:0", "-c:a", "copy"] if i["sound"] else []), *PIC, "-t", f"{i['duration']:.3f}", a.out); print(f"{a.out}: {sum(y - x + 1 for x, y in B)} pictures replaced by the one before. Longer than half a second looks frozen: put a picture over it instead, or cut it out")


def loop(a):
    """[A+d .. B] and over its last d seconds the beginning [A .. A+d]: the last picture is then the one before the first."""
    import numpy as np
    i = probe(a.file); F = i["out_fps"]; d = round((a.fade or 1) * F) / F; T = i["duration"]; black = [tuple(map(float, m)) for m in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", sh("ffmpeg", "-hide_banner", "-nostats", "-i", a.file, "-an", "-vf", "blackdetect=d=0.03:pix_th=.08:pic_th=.985", "-f", "null", "-", capture_output=True, text=True).stderr)]
    A = next((e for s, e in black if s < .05), 0.); B = next((s for s, e in black if e > T - .1), T); A, B = math.ceil(A * F - .01) / F, math.floor(B * F + .01) / F; long = B - A - d; n = round(long * F)
    if long < 2 * d: sys.exit(f"{B - A:.1f} s are too short for a passage of {d:.1f} s: --fade .3")
    with tempfile.TemporaryDirectory() as t:
        ff("-i", a.file, "-an", "-filter_complex", f"[0:v:0]{chain(sdr(i, t), f'fps={F}', 'settb=AVTB')},split[p][q];[p]trim={A + d - .4 / F:.5f}:{B - .4 / F:.5f},setpts=PTS-STARTPTS[x];[q]trim={max(0, A - .4 / F):.5f}:{A + d - .4 / F:.5f},setpts=PTS-STARTPTS[y];[x][y]xfade=transition=fade:duration={d:.5f}:offset={long - d:.5f},format=yuv420p[v]", "-map", "[v]", "-frames:v", n, "-r", F, *PIC, f"{t}/v.mp4"); snd = []
        if i["sound"]:
            x = samples(a.file, i); m = round(n / F * SR); k = round(d * SR); s = round(A * SR); x = np.pad(x, ((0, max(0, s + k + m - len(x))), (0, 0))); y = x[s + k:s + k + m].copy(); u = np.linspace(0, np.pi / 2, k)[:, None]; y[-k:] = y[-k:] * np.cos(u) + x[s:s + k] * np.sin(u); (pathlib.Path(t) / "a.raw").write_bytes(np.tile(y, (a.times, 1)).astype(np.float32).tobytes()); snd = ["-f", "f32le", "-ar", SR, "-ac", 2, "-i", f"{t}/a.raw"]
        ff("-stream_loop", a.times - 1, "-i", f"{t}/v.mp4", *snd, "-map", "0:v", *(["-map", "1:a", *SND] if snd else []), "-c:v", "copy", "-movflags", "+faststart", a.out)
    print(f"{a.out}: {n / F:.1f} s" + (f" x {a.times} = {n / F * a.times / 60:.1f} min" if a.times > 1 else "") + (f", black taken away: {A:.2f} s at the beginning, {T - B:.2f} s at the end" if A > .04 or T - B > .04 else "") + ". Still black or a pop between two rounds? That is the player: --times 30 puts many rounds into one file")


def color(a):
    i = probe(a.file)
    for p in a.at:
        q, _, t = p.partition("@"); x, y = map(int, q.split(",")); see = lambda m: "#" + bytes(sh("ffmpeg", "-v", "error", "-ss", float(t or 0), "-i", a.file, "-frames:v", 1, "-vf", f"scale=in_color_matrix={m}:in_range={'pc' if i['range'] == 'pc' else 'tv'}:out_range=pc,format=rgb24,crop=1:1:{x}:{y}", "-f", "rawvideo", "-", capture_output=True).stdout[:3]).hex(); print(f"{p}: {see('bt709')} read with BT.709 (HD, what most players do), {see('bt601')} with BT.601; the file says {i['matrix'] or 'nothing'}")
    if a.out: ff("-i", a.file, "-map", "0:v:0", "-vf", sdr({**i, "matrix": "smpte170m" if a.was == "601" else "bt709"}), *(["-map", "0:a:0", "-c:a", "copy"] if i["sound"] else []), *PIC, a.out); print(f"{a.out}: BT.709 and labelled so")
    elif not a.at: print(f"the file says: matrix {i['matrix'] or 'nothing'}, levels {i['range'] or 'nothing'}. Measure a place whose colour you know: --at x,y@second")


def small(a):
    i = probe(a.file); mb = a.mb; k = min(1, 720 / min(i["w"], i["h"])); w, h = (2 * round(x * k / 2) for x in (i["w"], i["h"])); rate = int(min(2600, mb * 8e3 * .96 / i["duration"] - 116))
    if rate < 250: print(f"only {rate} kbit/s for the picture: it will look poor, better in two parts or a link")
    with tempfile.TemporaryDirectory() as d:
        o = ["-vf", chain(sdr(i, d), f"scale={w}:{h}:flags=lanczos"), *f"-c:v libx264 -preset medium -b:v {rate}k -maxrate {rate * 5 // 2}k -bufsize {rate * 4}k -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -passlogfile {d}/p".split()]; ff("-i", a.file, *o, "-pass", 1, "-an", "-f", "null", os.devnull); ff("-i", a.file, *o, "-pass", 2, "-c:a", "aac", "-b:a", "112k", "-movflags", "+faststart", a.out)
    print(a.out, f"{os.path.getsize(a.out) / 1e6:.1f} MB, {w}x{h}")


def tell(a):
    i = probe(a.file)
    if i["sound"]:
        q, lim = quiet_parts(samples(a.file, i), .6); m = loudness(a.file); i |= {"lufs": float(m["input_i"]), "true_peak": float(m["input_tp"]), "pauses": f"{len(q)} longer than 0.6 s, together {sum(b - s for s, b in q):.1f} s"}
    print(json.dumps(i, indent=1, ensure_ascii=False))


def quiet(a):
    i = probe(a.file); x = samples(a.file, i); q, lim = quiet_parts(x, a.longer, a.below); T = i["duration"]; keep = []; p = 0.
    for s, e in q:
        s2, e2 = s + (a.leave if s > 0 else 0), e - (a.leave if e < T - .05 else 0)
        if e2 - s2 > .08: keep.append((p, s2)); p = e2
    keep.append((p, T)); keep = [(s, e) for s, e in keep if e - s > .12]; print(f"{len(q)} pauses under {lim:.0f} dB, {T - sum(e - s for s, e in keep):.1f} s of {T:.1f} s would go")
    if a.dry: [print(f"  {s:.2f}-{e:.2f}") for s, e in q]
    else: cut_to(a.file, a.out, i, keep, a.srt)


def cut(a): cut_to(a.file, a.out, probe(a.file), [tuple(map(float, k.split("-"))) for k in a.keep], a.srt)


C = {"probe": tell, "cut": cut, "quiet": quiet, "reframe": reframe, "join": join, "speed": speed, "loud": loud, "music": music, "align": align, "captions": captions, "hide": hide, "mend": mend, "small": small, "loop": loop, "color": color}
if __name__ == "__main__":
    from env import need; need("numpy")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("command", choices=C, metavar="COMMAND"); p.add_argument("file"); p.add_argument("out", nargs="?"); p.add_argument("more", nargs="*"); p.add_argument("--keep", nargs="+"); p.add_argument("--srt", nargs=2); p.add_argument("--box", action="append", default=[]); p.add_argument("--bad", nargs="+", default=[]); p.add_argument("--rows", type=int, default=2); p.add_argument("--dry", action="store_true"); p.add_argument("--clean", action="store_true"); p.add_argument("--words", action="store_true"); p.add_argument("--at", nargs="+", default=[])
    for k, v in dict(longer=.6, leave=.16, below=None, fade=0., lufs=-14., level=-22., mb=48., y=None, move=.8).items(): p.add_argument(f"--{k}", type=float, default=v)
    p.add_argument("--times", type=int, default=1); p.add_argument("--was", choices=("601", "709"), default="709"); p.add_argument("--size", type=int); p.add_argument("--to", default="9:16"); p.add_argument("--way", choices=("crop", "blur", "fit"), default="crop"); p.add_argument("--back", choices=("shadow", "box", "none"), default="shadow"); p.add_argument("--color", default="#fff"); p.add_argument("--hi", default="#ffd43b"); p.add_argument("--font", help="name of a font of this computer, or a file"); a = p.parse_args()
    if a.command == "align": a.more = [a.out, *a.more]
    if a.command not in ("probe", "align", "color") and not (a.dry or a.out): sys.exit("where to? name the new file too")
    if a.out and a.command not in ("align", "join") and pathlib.Path(a.out).resolve() == pathlib.Path(a.file).resolve(): sys.exit("the source stays as it is, choose another name for the new file")
    if a.command == "cut" and not a.keep: sys.exit("which parts? --keep 3.2-18 21.5-60")
    for f in [a.file] if a.command != "join" else [a.out, *a.more]:
        if not pathlib.Path(f).exists(): sys.exit(f"{f} is not there")
    try: C[a.command](a)
    except subprocess.CalledProcessError as e: sys.exit(f"{pathlib.Path(str(e.cmd[0])).name} could not do it" + (": " + (e.stderr or b"").decode()[-600:] if isinstance(e.stderr, bytes) else ""))
