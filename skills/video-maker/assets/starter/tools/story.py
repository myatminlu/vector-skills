"""Is the text a story or a list of facts? python tools/story.py [script/script.json]      (film.py time asks it each time)

It only counts what can be counted, for Burmese and English; the thresholds come from three films that people liked (62 to 68 lines each) and one that was refused, a list of facts:
  liked:   somebody is asked something in the first three lines · a turn ("but", "no", "in fact") once a minute · a line of 19 to 25 letters in the middle, none over 46 · the last lines take up a word of the first ones and speak to the viewer
  refused: no question at all, no turn in 22 lines, an end that has nothing to do with the beginning
Each `look` is a question to the writer, no mistake by itself.
"""
import json, pathlib, re, sys, unicodedata
ASK = re.compile(r"[?？]|(?:လဲ|လား|သလဲ|မလဲ)\s*(?:[။?…]|$)")
TURN = re.compile(r"ဒါပေမဲ့|ဒါပေမယ့်|မဟုတ်ဘူး|မဟုတ်ပါ|တကယ်တော့|တကယ်က|\b(?:but|yet|however|no|not|never|actually|in fact|instead|except|until)\b", re.I)
YOU = re.compile(r"သင့်|သင်|ရှင့်|ခင်ဗျား|ကိုယ့်|နောက်တစ်ခါ|သတိရ|မှတ်ထား|ကြည့်ပါ|ကြည့်လိုက်|ပြောခဲ့|ပေးပါ|ကွန်မန့်|ပါနော်|\b(?:you|your|yours|next time|remember|try|tell us|let us|let's)\b", re.I)
KNOWN = {"my", "en"}
letters = lambda s: sum(unicodedata.category(c)[0] in "LN" for c in s)
bare = lambda s: "".join(c for c in unicodedata.normalize("NFC", s).lower() if unicodedata.category(c)[0] in "LNM")


def words(show):
    """What stands on the screen, in pieces that can be found again: whole words of 4 letters and more."""
    return {w for p in re.split(r"[|/*\s]+", show) if letters(p) >= 4 and (w := bare(p)) not in {"this", "that", "with", "from", "have", "what", "when", "they", "there", "were", "will", "your", "into", "about"}}


ENDING = re.compile(r"(?:ပါ)?(?:တယ်|ပြီ|ဘူး|တာ|မယ်)(?:ပါ)?(?:နော်)?$")
def again(first, last, lang):
    """Does the end take up something of the beginning? Burmese writes words together: there six signs in a row that are the same, without the endings of the verbs."""
    if lang[:2] != "my": t = bare(" ".join(l["say"] for l in last)); return any(w in t for l in first for w in words(l.get("show") or l["say"]))
    cut = lambda l: [ENDING.sub("", bare(p)) for p in re.split(r"[။၊?…\s]+", re.sub(r"<[^>]*>", "", l["say"]))]; t = " ".join(p for l in last for p in cut(l)); return any(p[i:i + 6] in t for l in first for p in cut(l) for i in range(len(p) - 5) if unicodedata.category(p[i])[0] == "L")


def judge(lines, lang="en", seconds=None):
    """lines: [{"say", "show"}]. Returns (one line with the numbers, [what to look at])."""
    say = [re.sub(r"<[^>]*>", "", l["say"]).strip() for l in lines]; n = [letters(s) for s in say]; ask = [i for i, s in enumerate(say) if ASK.search(s)]; turn = [i for i, s in enumerate(say) if TURN.search(s)]; look = []; minutes = (seconds or len(say) * 5) / 60
    told = f"text: {len(say)} lines, {sorted(n)[len(n) // 2] if n else 0} letters in the middle one, {len(ask)} questions, {len(turn)} turns"
    if len(say) < 6 or lang[:2] not in KNOWN: return told, look
    if not any(i < 4 for i in ask): look.append("nobody is asked anything in the first four lines. The films that people watched put a question there that one can answer in the head (\"how long, do you think?\"), and let them wait for the answer")
    if len(turn) < max(1, round(minutes * .8)): look.append(f"{len(turn)} turns (\"but\", \"no\", \"in fact\") in {len(say)} lines: a list of facts. Good films have one a minute, at the place where the viewer believes something that is not so")
    far = 46 if lang[:2] == "my" else 95; long = [i for i, x in enumerate(n) if x > far]
    if long: look.append(f"line {', '.join(str(i + 1) for i in long[:5])}: over {far} letters, nobody can follow that while pictures change. Two lines")
    if minutes >= .6:
        if not again(lines[:4], lines[-4:], lang): look.append("the last four lines take up nothing of the first four: an end comes back to where it began, and one sees it with other eyes")
        if not any(YOU.search(s) or ASK.search(s) for s in say[-3:]): look.append("the last three lines do not speak to the viewer: a wish that belongs to their life (\"next time you …, remember …\"), or a question to answer below")
    return told, look


if __name__ == "__main__":
    R = pathlib.Path(__file__).resolve().parent.parent; j = json.loads(pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else R / "script/script.json").read_text("utf-8")); f = R / "film.json"; lang = j.get("lang") or (json.loads(f.read_text("utf-8")).get("lang", "en") if f.exists() else "en")
    if len(sys.argv) > 2: lang = sys.argv[2]
    T = R / "build/timeline.json"; told, look = judge([l for s in j["scenes"] for l in s["lines"]], lang, json.loads(T.read_text("utf-8"))["duration"] if T.exists() and len(sys.argv) < 2 else None); print("\n".join([told, *("look  " + x for x in look)]))
