"""Gets the free things that film.json names, takes only what is missing: .venv/bin/python tools/fetch.py      (tools/film.py setup and all do it)

  "font": {"get": {"assets/fonts/x.ttf": "https://..."}}     fonts (take only free ones: SIL Open Font License)
  "rooms": ["brown_photostudio_02"]     light and picture of a real place from Poly Haven (CC0): assets/hdri/NAME_2k.hdr, assets/sky/NAME.jpg      polyhaven.com/hdris
  "grounds": ["wood_table_001"]         a scanned surface from Poly Haven (CC0): assets/tex/NAME_{diff,nor,rough}.jpg      polyhaven.com/textures
  "models": ["chess_set"]               a scanned thing from Poly Haven (CC0) for scan() of film/real.js: assets/models/NAME/NAME.gltf      polyhaven.com/models
Writes who made each of them into assets/credits.json.
"""
import concurrent.futures as cf, io, json, pathlib, sys, urllib.parse, urllib.request
from PIL import Image
Image.MAX_IMAGE_PIXELS = 300_000_000                                                                 # a panorama of 16384 x 8192 is right, a picture that is larger is not
R = pathlib.Path(__file__).resolve().parent.parent; A = R / "assets"; C = json.loads((R / "film.json").read_text("utf-8")); UA = {"User-Agent": "video-maker/1.0 (python-urllib)"}; API = "https://api.polyhaven.com"
MAPS = {"Diffuse": "diff", "nor_gl": "nor", "Rough": "rough"}


def get(url):
    if urllib.parse.urlparse(url).scheme != "https": sys.exit(f"only https: {url}")
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r: return r.read()


def put(f, data): f.parent.mkdir(parents=True, exist_ok=True); t = f.with_name(f.name + ".part"); t.write_bytes(data); t.replace(f)
def by(name): j = json.loads(get(f"{API}/info/{name}")); return {"title": j["name"], "author": ", ".join(j["authors"]), "licence": "CC0", "source": f"https://polyhaven.com/a/{name}"}


def room(n):
    h, s = A / f"hdri/{n}_2k.hdr", A / f"sky/{n}.jpg"
    if h.exists() and s.exists(): return {}
    j = json.loads(get(f"{API}/files/{n}"))
    if not h.exists(): put(h, get(j["hdri"]["2k"]["hdr"]["url"]))
    if not s.exists(): im = Image.open(io.BytesIO(get(j["tonemapped"]["url"]))); im.draft("RGB", (8192, 4096)); b = io.BytesIO(); im.convert("RGB").resize((6144, 3072), Image.LANCZOS).save(b, "JPEG", quality=88); put(s, b.getvalue())
    c = by(n); return {str(h.relative_to(R)): c, str(s.relative_to(R)): c}


def surface(n):
    want = {k: A / f"tex/{n}_{v}.jpg" for k, v in MAPS.items()}
    if all(f.exists() for f in want.values()): return {}
    j = json.loads(get(f"{API}/files/{n}")); [put(f, get(j[k]["2k"]["jpg"]["url"])) for k, f in want.items() if not f.exists()]; c = by(n); return {str(f.relative_to(R)): c for f in want.values()}


def thing(n):
    d = A / f"models/{n}"; f = d / f"{n}.gltf"
    if f.exists(): return {}
    j = json.loads(get(f"{API}/files/{n}")).get("gltf")
    if not j: sys.exit(f"{n}: polyhaven.com/models has no such thing")
    g = (j.get("2k") or j["1k"])["gltf"]
    for k, v in g["include"].items():
        p = (d / k).resolve()
        if d.resolve() not in p.parents: sys.exit(f"{n}: a file outside of its folder, {k}")
        if not p.exists(): put(p, get(v["url"]))
    put(f, get(g["url"])); return {f"assets/models/{n}/*": by(n)}


def font(f, url):
    if (R / f).exists(): return {}
    b = get(url)
    if b[:4] not in (b"\0\1\0\0", b"OTTO", b"true", b"wOF2"): sys.exit(f"{url} is not a font")
    put(R / f, b); return {f: {"title": pathlib.Path(f).stem, "author": "see the source", "licence": "SIL Open Font License 1.1", "source": url.split("/raw/")[0] if "github.com" in url and "/raw/" in url else url}}


if __name__ == "__main__":
    jobs = [(room, n) for n in C.get("rooms", [])] + [(surface, n) for n in C.get("grounds", [])] + [(thing, n) for n in C.get("models", [])] + [(font, *x) for x in C.get("font", {}).get("get", {}).items()]; f = A / "credits.json"; K = json.loads(f.read_text("utf-8")) if f.exists() else {}; n = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for new in ex.map(lambda j: j[0](*j[1:]), jobs):
            for k, v in new.items(): K.setdefault(k, v); n += 1; print("new:", k, flush=True)
    if n: put(f, json.dumps(K, ensure_ascii=False, indent=1).encode())
