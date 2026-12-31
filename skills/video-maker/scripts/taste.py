"""What the owner likes in films, kept for the next one: python3 taste.py          shows the file that counts, with the number of each line

  python3 taste.py --liked "real things in a warm light, few words" --when "films for owners of companies" --said "this one is much better"
  python3 taste.py --disliked "figures with faces" --when "films for owners of companies" --said "too childish"
  python3 taste.py --set questions=one length=1:30 place=YouTube voice=Charon          what holds for every film; questions: one, short or full (references/questions.md)
  python3 taste.py --forget 2          takes a line out: the owner has changed their mind, or it was about this one film only

Only what the owner said or chose themselves, and only when it will be so in the next film too. No names of clients, no links, no figures, nothing about people. Tell the owner in one sentence what was written down and where.
Where: the house-style.md that is there already, in this folder or above it; else ~/.config/video-maker/house-style.md; when that cannot be written, house-style.md in this folder. Never into the skill.
"""
import argparse, datetime, json, pathlib, re, sys
SKILL = pathlib.Path(__file__).resolve().parent.parent; NAME = "house-style.md"; PARTS = {"liked": "## Liked", "disliked": "## Disliked"}
KEYS = {"questions": r"one|short|full", "length": r"\d{1,2}(:[0-5]\d)?|\d{2,4}", "place": r"[^\n]{2,60}", "voice": r"[\w. -]{2,40}", "look": r"real things|figure|footage|numbers|one world|drawn|words", "size": r"\d{3,4}x\d{3,4}", "music": r"[^\n]{2,60}", "language": r"[a-z]{2,3}"}
HEAD = "# House style of my films\n\nThe skill video-maker reads this before each film. What I say about a film counts more. Any line may be changed or deleted.\n"


def own():
    try: return pathlib.Path.home() / ".config/video-maker" / NAME
    except RuntimeError: return None


def house(start=None):
    """The file that counts for a film in this folder, or None."""
    a = pathlib.Path(start or pathlib.Path.cwd()).resolve()
    return next((f for d in (a, *a.parents) if (f := d / NAME).is_file()), None) or (f if (f := own()) and f.is_file() else None)


def lines(f):
    """What it says: 'key: value' and '- ...' lines, each with its part."""
    out, part = [], ""
    for i, l in enumerate(f.read_text("utf-8-sig").splitlines()):
        if l.startswith("#"): part = l.strip("# ").lower(); continue
        if re.match(r"\s*[-*] \S", l) or re.match(r"[a-z]+: \S", l): out.append((i, part, l.strip()))
    return out


def private(text, start):
    """Why this line must not be kept, or None. It goes into other films, for other clients."""
    if re.search(r"https?://|www\.|\S@\S+\.\w", text): return "a link or an address"
    if re.search(r"\b(?=\S*\d)(?=\S*[A-Za-z])[\w-]{20,}\b", text): return "something that looks like a key"
    if re.search(r"\d[\d ().-]{6,}\d", text): return "a long number"
    if m := re.search(r"\b[A-Z][a-z]+ (?:and |of |& )?[A-Z][a-z]+\b", text): return f'"{m[0]}", which looks like a name (small letters, when it is none)'
    a = pathlib.Path(start).resolve(); R = next((d for d in (a, *a.parents) if (d / "film.json").is_file()), None); names = []
    if R:
        try: names = [json.loads((R / "film.json").read_text("utf-8")).get("title", "")] + list(json.loads((R / "script/script.json").read_text("utf-8")).get("private", {}))
        except (OSError, ValueError, AttributeError): pass
    return next((f'"{n}", a name out of this film' for n in names if len(n) > 2 and n.lower() in text.lower()), None)


def write(f, text):
    f.parent.mkdir(parents=True, exist_ok=True); f.write_text(text, encoding="utf-8", newline="\n")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for k in ("liked", "disliked", "when", "said"): p.add_argument(f"--{k}")
    p.add_argument("--set", nargs="+", default=[], metavar="KEY=VALUE"); p.add_argument("--forget", type=int); a = p.parse_args(); here = pathlib.Path.cwd(); f = house(here); new = {k: v.strip() for k in PARTS if (v := getattr(a, k))}; sets = {}
    for x in a.set:
        k, _, v = x.partition("="); v = v.strip()
        if k not in KEYS or not re.fullmatch(KEYS[k], v): sys.exit(f"--set {x}: " + (f"{k} is {KEYS[k]}" if k in KEYS else "known are " + ", ".join(KEYS)))
        sets[k] = v
    if new and not (a.when and a.said): sys.exit('--when "films for …" (or "always") and --said "the words of the owner": what is right for owners of companies is wrong for children, and what nobody said is your taste, not theirs')
    for t in [*new.values(), a.when or "", a.said or "", *sets.values()]:
        if len(t) > 160 or "\n" in t: sys.exit("one short sentence, please: it has to be read before every film")
        if w := private(t, here): sys.exit(f"not written: it has {w}. Only taste goes into this file, it is read for other films and other clients too")
    if a.forget is not None:
        L = lines(f) if f else []
        if not 1 <= a.forget <= len(L): sys.exit(f"there is no line {a.forget}")
        T = f.read_text("utf-8-sig").splitlines(); gone = T.pop(L[a.forget - 1][0]); write(f, "\n".join(T) + "\n"); print(f"{f}: taken out: {gone}")
    if new or sets:
        f = f or own() or here / NAME
        if SKILL in f.resolve().parents and (SKILL / "SKILL.md").is_file(): f = here / NAME                              # the skill belongs to everybody
        if SKILL in f.resolve().parents and (SKILL / "SKILL.md").is_file(): sys.exit("not into the skill: go into the folder of the film first")
        T = (f.read_text("utf-8-sig") if f.is_file() else HEAD).rstrip("\n").split("\n")
        for k, v in sets.items():
            i = next((i for i, l in enumerate(T) if re.match(rf"{k}: ", l)), None)
            if i is None: i = next((i for i, l in enumerate(T) if l.startswith("## ")), len(T)); T[i:i] = [f"{k}: {v}"] + ([""] if i < len(T) else [])
            else: T[i] = f"{k}: {v}"
        shared = any((d / ".git").exists() for d in f.resolve().parents)
        for k, v in new.items():
            line = f"- {v} ({a.when}; {datetime.date.today()}" + ("" if shared else f', "{a.said}"') + ")"; at = next((i for i, l in enumerate(T) if l.strip().lower() == PARTS[k].lower()), None)
            if at is None: T += ["", PARTS[k]]; at = len(T) - 1
            end = next((i for i in range(at + 1, len(T)) if T[i].startswith("#")), len(T)); have = [i for i in range(at + 1, end) if T[i].startswith("- ")]
            if len(have) >= 12: sys.exit(f"{f} has 12 lines under {PARTS[k][3:]} already: put two together (--forget N), else nobody reads it")
            T.insert(have[-1] + 1 if have else at + 1, line)
        text = "\n".join(T) + "\n"
        try: write(f, text)
        except OSError: f = here / NAME; write(f, text); print("the folder of your settings cannot be written here, so it lies beside the film: move it to ~/.config/video-maker/ to have it for every film")
        print(f"written: {f}" + (". It lies in a folder of git and goes along when that is pushed: the owner's words were left out, look whether the rest may be read by others" if shared else ""))
    if not f: print("no house-style.md yet: python3 taste.py --liked … after the owner has seen a film"); return
    print(f); [print(f"{i:3} {part + ': ' if part in PARTS else ''}{l}") for i, (_, part, l) in enumerate(lines(f), 1)]


if __name__ == "__main__": main()
