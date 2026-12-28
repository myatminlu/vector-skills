"""Free real footage and photos, with their licence: python find.py "dough kneading"      (needs no key and no account)

  python tools/find.py "bread in oven"                        videos: a numbered sheet build/find/bread-in-oven.jpg and a list
  python tools/find.py "yeast microscope" --photo             photos
  python tools/find.py "bread in oven" --take 2 5 --as oven   the numbers of that list -> footage/oven-2.mp4 (photos: assets/bg/oven-2.jpg), each with its line in assets/credits.json
  python tools/find.py "pocket watch" --thing                 scanned things in 3D, for a film of real things (film/real.js); --take 1 writes the name into "models" of film.json, film.py setup fetches it
  python tools/find.py "category:Bombyx mori" --photo --from commons      all of a category of Wikimedia Commons: for rare things, and when its search says "too busy"
  --from mixkit commons nasa openverse     only these places        --n 12     how many        --folder DIR     another place than this film (credits.json lies in it then)

Where: videos from Mixkit (its free licence: also for companies, no name needed), Wikimedia Commons and, only when asked with --from, NASA; photos from Openverse (Flickr, museums, Commons); things from Poly Haven (CC0; about 500: furniture, tools, books, plants, food, lamps, watches, a chess set; no people, no cars, no telephones of today).
Taken are only CC0, public domain, CC BY (the name then goes into the description by itself) and Mixkit's free licence. Not taken: NC, ND, SA, "restricted".
The words that you search for go to these sites: no names of clients or persons. A licence says nothing about people in the picture: nobody recognisable as if they recommend something, no logos, no other shop as the client's own.
"""
import argparse, concurrent.futures as cf, html, io, json, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from env import need; need("PIL")
from PIL import Image
import sheets
HERE = pathlib.Path(__file__).resolve().parent.parent; UA = {"User-Agent": "video-maker/1.0 (python-urllib)"}; BIG = 900_000_000; Image.MAX_IMAGE_PIXELS = 300_000_000
PLACES = ("mixkit.co", "assets.mixkit.co", "commons.wikimedia.org", "upload.wikimedia.org", "thumb.wikimedia.org", "images-api.nasa.gov", "images-assets.nasa.gov", "api.openverse.org", "api.polyhaven.com", "cdn.polyhaven.com")


def get(url, tries=3, anywhere=False):
    """Only https, and only the places above; `anywhere`: the photo itself lies where Openverse found it."""
    u = urllib.parse.urlparse(url)
    if u.scheme != "https" or not (anywhere or u.hostname in PLACES): raise OSError(f"not fetched: {url[:120]}")
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(url, safe=":/?&=%+,;@!$'()*~#|"), headers=UA), timeout=60) as r:
                if int(r.headers.get("Content-Length") or 0) > BIG: raise OSError("larger than 900 MB")
                b = r.read(BIG)
            if b[:9] == b'{"error":': raise OSError(json.loads(b)["error"].get("info", "error"))
            return b
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            if k == tries - 1 or (isinstance(e, urllib.error.HTTPError) and e.code in (403, 404)): raise
            wait = (e.headers.get("Retry-After") or "") if isinstance(e, urllib.error.HTTPError) else ""; time.sleep(min(20, int(wait)) if wait.isdigit() else 2 + 3 * k)


ask = lambda url, **q: json.loads(get(url + "?" + urllib.parse.urlencode(q)))
plain = lambda x: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x or ""))).strip()


def licence(short):
    """(what it is, whether the name must be told) or None when it is not free enough for everybody"""
    s = short.lower().replace("-", " ").strip()
    if s.startswith(("cc0", "public domain", "pd", "no restrictions")): return short, False
    if re.match(r"(cc )?by( \d|$)", s): return short if s.startswith("cc") else "CC " + short.upper(), True


def mixkit_free(page):
    """May a company use this clip? What people read on the page counts, not only what it tells to programs: some clips "for personal use only" are called free there. The stricter word wins."""
    return 'data-license="videoFree"' in page and not re.search(r"videoRestricted|Restricted License|personal use only", page, re.I)


SEEN = {}                       # which clips a company may use, kept beside the lists: who asks for the same pages again and again is soon refused by the place. Who takes a clip has its licence read again (file_of)


def mixkit(q, n, photo):
    if photo: return []
    t = get(f"https://mixkit.co/free-stock-video/discover/{urllib.parse.quote_plus(q)}/").decode(errors="replace"); found = []           # one word leads to the page of a category, which looks a little different
    for part in re.split(r'class="item-grid-card[ "]', t)[1:]:
        a = re.search(r'href="(/free-stock-video/[\w-]+-(\d+)/)"', part); im = re.search(r'<img src="(https://assets\.mixkit\.co/[^"]+)"', part); v = re.search(r'<video src="(https://assets\.mixkit\.co/[^"]+)"', part); name = re.search(r'overlay-link">\s*(.*?)\s*</a>', part, re.S)
        if a and im and v: found.append({"title": plain(name[1] if name else a[1]), "author": "Mixkit", "licence": "Mixkit Stock Video Free License", "name": False, "source": "https://mixkit.co" + a[1], "small": im[1], "look": v[1], "file": None, "place": "mixkit"})
    found = found[:n + 6]; told = []; shut = []
    def free(x):
        k = x["source"]
        if k not in SEEN and not shut:
            try: SEEN[k] = mixkit_free(get(k, 2).decode(errors="replace"))
            except urllib.error.HTTPError as e: shut.extend([1] if e.code in (403, 429, 503) else [])
            except OSError: pass
        return SEEN.get(k)
    with cf.ThreadPoolExecutor(3) as ex:
        while len(told) < len(found) and not shut and (more := n - sum(map(bool, told))) > 0: told += ex.map(free, found[len(told):len(told) + more])       # no page more than is needed
    if no := sum(ok is False for ok in told): print(f"mixkit: {no} of {len(told)} left out, they are for personal use only")
    if shut: print("mixkit lets no more pages pass for a while: use what the lists before this one have (build/find), another place with --from, or come back in a quarter of an hour. Searching on only makes it longer")
    elif None in told: print(f"mixkit: {sum(ok is None for ok in told)} left out, their licence could not be read")
    return [x for x, ok in zip(found, told) if ok]


def commons(q, n, photo):
    kind = "imageinfo"; room = q[9:].strip() if q.lower().startswith("category:") else ""                # a category answers also when the search is busy
    what = {"generator": "categorymembers", "gcmtitle": f"Category:{room}", "gcmtype": "file", "gcmlimit": 50} if room else {"generator": "search", "gsrnamespace": 6, "gsrlimit": min(50, n * 3), "gsrsearch": f"filetype:{'bitmap' if photo else 'video'} {q}"}
    r = ask("https://commons.wikimedia.org/w/api.php", action="query", format="json", **what, prop=kind, iiprop="url|size|mime|extmetadata", iiurlwidth=500, iiextmetadatafilter="LicenseShortName|Artist"); found = []
    for p in sorted(r.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 0)):
        i = p[kind][0]; mime = str(i.get("mime", "")); m = i.get("extmetadata", {})
        if room and (mime == "image/svg+xml" or not (mime.startswith("image/") if photo else mime.startswith("video/") or mime == "application/ogg")): continue
        l = licence(m.get("LicenseShortName", {}).get("value", ""))
        if l and i.get("height", 0) >= 480: found.append({"title": p["title"].removeprefix("File:").rsplit(".", 1)[0], "author": plain(m.get("Artist", {}).get("value"))[:80] or "unknown", "licence": l[0], "name": l[1], "source": i["descriptionurl"], "small": i.get("thumburl"), "file": i["url"], "size": f"{i['width']}x{i['height']}", "place": "commons"})
    if room and len(found) < n:                                                                       # many categories hold mostly other categories
        inside = ask("https://commons.wikimedia.org/w/api.php", action="query", format="json", list="categorymembers", cmtitle=f"Category:{room}", cmtype="subcat", cmlimit=40).get("query", {}).get("categorymembers", [])
        if inside: print(f"commons: {len(found)} here, more in the categories inside: " + " · ".join(x["title"].removeprefix("Category:") for x in inside))
    return found[:n]


def nasa(q, n, photo):
    r = ask("https://images-api.nasa.gov/search", q=q, media_type="image" if photo else "video", page_size=n); found = []
    for x in r["collection"]["items"]:
        d = x["data"][0]; small = next((l["href"] for l in x.get("links", []) if l["href"].lower().endswith((".jpg", ".png"))), None); found.append({"title": d["title"], "author": f"NASA {d.get('center', '')}".strip(), "licence": "public domain (NASA: no logos, no astronauts as advertisement)", "name": True, "source": f"https://images.nasa.gov/details/{urllib.parse.quote(d['nasa_id'])}", "small": small, "list": x["href"], "file": None, "place": "nasa"})
    return found


def openverse(q, n, photo):
    if not photo: return []
    more = dict(q=q, license="cc0,pdm,by", page_size=min(20, n), mature="false"); r = ask("https://api.openverse.org/v1/images/", size="large", **more)
    if len(r["results"]) < 4: r = ask("https://api.openverse.org/v1/images/", **more)
    r["results"].sort(key=lambda x: min(x.get("width") or 0, x.get("height") or 0) < 1080)                 # what is large enough first, else in the order of the place
    return [{"title": x["title"] or "photo", "author": x.get("creator") or "unknown", "licence": ("CC0" if x["license"] == "cc0" else "public domain" if x["license"] == "pdm" else f"CC BY {x.get('license_version') or ''}").strip(), "name": x["license"] == "by", "source": x["foreign_landing_url"], "small": x["thumbnail"], "file": x["url"], "size": f"{x.get('width')}x{x.get('height')}", "place": "openverse"} for x in r["results"]]


def things(q, n):
    """Poly Haven gives its whole list; a word counts most in the name, then in the tags, then in the description."""
    W = [re.compile(rf"\b{re.sub(r'(?<=[^s]{2})(?<=s|x|h)es$|(?<=[^s])s$', '', w)}(e?s)?\b") for w in re.findall(r"[a-z0-9]+", q.lower())]; found = []
    for k, x in ask("https://api.polyhaven.com/assets", type="models").items():
        name, tags, text = (" ".join(t).lower().replace("_", " ") for t in ([k, x["name"]], x.get("tags") or [], [x.get("description") or "", x.get("category") or ""])); p = sum(9 * bool(w.search(name)) + 3 * bool(w.search(tags)) + bool(w.search(text)) for w in W)
        if p and re.fullmatch(r"[\w-]+", k): d = [round(v / 10) for v in x.get("dimensions") or []]; found.append((p, k, {"title": k, "author": ", ".join(x.get("authors") or {}), "licence": "CC0", "name": False, "source": f"https://polyhaven.com/a/{k}", "small": x.get("thumbnail_url"), "file": None, "size": "x".join(map(str, d)) + " cm", "place": "polyhaven"}))
    best = max((p for p, *_ in found), default=0); return [x for p, _, x in sorted(found, key=lambda y: (-y[0], y[1])) if p * 3 >= best][:n]


FROM = {"mixkit": mixkit, "commons": commons, "openverse": openverse, "nasa": nasa}


def file_of(x):
    """The address of the good file. Mixkit says only on the page of the video which licence it has: read there, every time."""
    if x["place"] == "mixkit":
        t = get(x["source"]).decode(errors="replace"); o = next((o for m in re.findall(r'(?s)<script type="application/ld\+json"[^>]*>(.*?)</script>', t) for d in [json.loads(m)] for o in d.get("@graph", [d]) if o.get("@type") == "VideoObject" and x["source"].rstrip("/") in o.get("@id", x["source"])), None)
        if not o or not str(o.get("license", "")).endswith("#videoFree") or not mixkit_free(t): raise OSError("it is for personal use only (or its licence is not told): take another")
        big = sorted({(int(r), html.unescape(u)) for u, r in re.findall(r'value="(/free-stock-video/download/\d+/\?[^"]*?type=(\d+)p?)"', t)}, reverse=True)      # the sizes that the page offers for free
        for _, u in big:
            if m := re.search(r'modal-url-value="(https://assets\.mixkit\.co/[^"]+\.mp4)"', get("https://mixkit.co" + u).decode(errors="replace")): return html.unescape(m[1])
        return o["contentUrl"]
    if x["place"] == "nasa":
        L = [u.replace("http://", "https://").replace(" ", "%20") for u in json.loads(get(x["list"].replace("http://", "https://")))]; good = [u for e in ("~large.mp4", "~orig.mp4", "~medium.mp4", "~large.jpg", "~orig.jpg") for u in L if u.lower().endswith(e)]
        if not good: raise OSError("no file that fits")
        return good[0]
    return x["file"]


def smaller(x):
    """Wikimedia lets a program fetch only a few originals in a row (429), but its ready-made sizes at any time: the largest of these that is no larger than the photo."""
    w = int(x["size"].split("x")[0]); s = next((s for s in (3840, 1920, 1280, 960) if s <= w), None)
    return re.sub(r"/\d+px-", f"/{s}px-", x["small"].split("?")[0]) if s and re.search(r"/\d+px-", x.get("small") or "") else None


def fetch(x, u):
    if x["place"] != "commons" or not (s := smaller(x)): return get(u, anywhere=x["place"] == "openverse")
    try: return get(u, 1)
    except urllib.error.HTTPError as e:
        if e.code != 429: raise
        time.sleep(1); return get(s)


def credit(folder, f, x):
    c = folder / ("assets/credits.json" if (folder / "film.json").exists() else "credits.json"); K = json.loads(c.read_text(encoding="utf-8")) if c.exists() else {}
    K[f.relative_to(folder).as_posix()] = {k: x[k] for k in ("title", "author", "licence", "source", "name")}; c.parent.mkdir(parents=True, exist_ok=True); c.write_text(json.dumps(K, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("words", nargs="+"); p.add_argument("--photo", action="store_true"); p.add_argument("--thing", action="store_true"); p.add_argument("--n", type=int, default=15); p.add_argument("--from", dest="places", nargs="+", choices=FROM); p.add_argument("--take", type=int, nargs="+"); p.add_argument("--as", dest="name"); p.add_argument("--folder"); a = p.parse_args()
    q = " ".join(a.words); R = pathlib.Path(a.folder).resolve() if a.folder else HERE if (HERE / "film.json").exists() else pathlib.Path.cwd(); slug = re.sub(r"[^\w]+", "-", q.lower()).strip("-")[:50] + ("-thing" if a.thing else "-photo" if a.photo else ""); D = R / "build/find"; note = D / f"{slug}.json"
    if a.take:
        if not note.exists(): sys.exit(f"search first, then take with the numbers of its sheet: find.py \"{q}\"{' --thing' if a.thing else ' --photo' if a.photo else ''}" + (f" --folder {a.folder}" if a.folder else ""))
        X = json.loads(note.read_text(encoding="utf-8")); bad = 0
        if a.thing:
            if bad := [k for k in a.take if not 1 <= k <= len(X)]: sys.exit(f"{bad[0]}: the list has {len(X)}")
            f = R / "film.json"; new = [X[k - 1]["title"] for k in a.take]
            if not f.exists(): sys.exit(f'no film.json here: "models": {json.dumps(new)} belongs into it')
            j = json.loads(f.read_text(encoding="utf-8")); j["models"] = list(dict.fromkeys([*j.get("models", []), *new])); f.write_text(json.dumps(j, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"); sys.exit(print(f'"models": {json.dumps(j["models"])} in film.json. Next: python3 tools/film.py setup, then scan("{new[0]}") of film/real.js'))
        for k in a.take:
            if not 1 <= k <= len(X): print(f"{k}: the list has {len(X)}"); bad = 1; continue
            x = X[k - 1]
            try:
                u = file_of(x); end = pathlib.Path(urllib.parse.urlparse(u).path).suffix.lower() or (".jpg" if a.photo else ".mp4"); f = R / ("assets/bg" if a.photo else "footage") / f"{a.name or slug}-{k}{'.jpg' if a.photo else end}"; b = fetch(x, u) if a.photo else get(u); f.parent.mkdir(parents=True, exist_ok=True)
                if a.photo: im = Image.open(io.BytesIO(b)); im.convert("RGB").save(f, "JPEG", quality=93); size = f"{im.width}x{im.height}" + ("" if min(im.size) >= 1080 else ": SMALL, only for a part of the picture") + (f" (listed as {x['size']}: the large one may lie at {x['source']})" if int((x.get("size") or "0").split("x")[0].replace("None", "0") or 0) > im.width * 1.3 else "")
                else: f.write_bytes(b); w, h = sheets.probe(f); size = f"{w}x{h}" + ("" if min(w, h) >= 1080 else ": less than 1080, soft when it fills an upright picture")
                credit(R, f, x); print(f"{f.relative_to(R)}  {size}, {x['licence']}" + (", its author will be named in the description" if x["name"] else ""))
            except (OSError, ValueError, StopIteration) as e: print(f"{k}: {e}"); bad = 1
        if not a.photo: print(f"next: look at it (tools/sheets.py footage/… build/look/f --every 1), then python3 tools/film.py clip {a.name or slug} footage/… --from 2 --to 8")
        sys.exit(bad)
    X, lost = [], False; pages = D / "mixkit.pages.json"
    if pages.exists(): SEEN.update(json.loads(pages.read_text(encoding="utf-8")))
    if a.thing:
        try: X = things(q, a.n)
        except (OSError, ValueError, KeyError) as e: sys.exit(f"polyhaven: no answer ({str(e)[:140]})")
        if not X: sys.exit("no such thing: a more common English word ('watch', 'chair', 'book'), or a real photograph cut out (--photo, then film.py photo)")
    for w in [] if a.thing else a.places or (["openverse", "commons"] if a.photo else ["mixkit", "commons"]):
        try: X += FROM[w](q, a.n, a.photo)
        except (OSError, ValueError, KeyError) as e: lost = True; print(f"{w}: " + ("too many searches at once or for today (it lets only a few pass without an account): one search after the other, later again, or another place with --from" if getattr(e, "code", 0) == 429 else f"no answer ({str(e)[:140]})"))
    if SEEN: D.mkdir(parents=True, exist_ok=True); pages.write_text(json.dumps(SEEN, indent=1), encoding="utf-8")
    if not X and lost: sys.exit("no list this time, the words are not the reason")
    if not X: sys.exit("nothing found: fewer or more common English words ('dough', 'river', 'hands typing'), another place (--from), or take photos (--photo)")
    def small(x):
        try: im = Image.open(io.BytesIO(get(x["small"], 2, True))).convert("RGB")
        except (OSError, ValueError, TypeError): im = Image.new("RGB", (380, 214), "#444")
        im.thumbnail((380, 260)); c = Image.new("RGB", (380, 260), "#181818"); c.paste(im, ((380 - im.width) // 2, (260 - im.height) // 2)); return c
    with cf.ThreadPoolExecutor(6) as ex: P = list(ex.map(small, X))
    D.mkdir(parents=True, exist_ok=True); note.write_text(json.dumps(X, indent=1, ensure_ascii=False), encoding="utf-8"); sheets.lay([(f"{i}  {x['place']}", im) for i, (x, im) in enumerate(zip(X, P), 1)], D / f"{slug}.jpg", 4)
    if not a.folder and not (R / "film.json").exists(): print(f"kept in {D} (no film in this folder: --folder FILM keeps it with the film)")
    for i, x in enumerate(X, 1): print(f"{i:3} {x['title'][:70]}  [{x['place']}, {x['licence'][:34]}{', ' + x['size'] if x.get('size') else ''}]")


if __name__ == "__main__": main()
