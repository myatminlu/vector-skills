"""Music, effects and mix of the film: .venv/bin/python sound/make.py          (tools/film.py sound does it, with fresh events)

in : build/events.json (what happens when, from the studio), build/timeline.json, build/voice/voice.wav, sound/plan.json
     plan.json: {"scenes": {"hook": "curious"}, "bpm": 106, "key": 0, "file": "assets/music/x.mp3" (your own music instead), "music": -20 (LUFS of the music alone), "loud": -14, "room": 0.5}
out: build/sound/{music,sfx,mix}.wav, 48 kHz stereo; the mix has the loudness that the video platforms play at (-14 LUFS)
"""
import json, pathlib, sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import kit
from kit import *
ROOT = pathlib.Path(__file__).resolve().parent.parent; OUT = ROOT / "build/sound"; OUT.mkdir(parents=True, exist_ok=True)
TL = json.loads((ROOT / "build/timeline.json").read_text("utf-8")); EV = json.loads((ROOT / "build/events.json").read_text("utf-8")); END = TL["scenes"][-1]["t1"]; N = int((END + .5) * SR)
PLAN = json.loads(p.read_text("utf-8")) if (p := ROOT / "sound/plan.json").exists() else {}; kit.SHIFT = PLAN.get("key", 0)
if abs(EV["shots"][-1]["b"] - END) > .01 or not {w["t"] for l in EV["lines"] for w in l["words"]} <= {w["t"] for s in TL["scenes"] for l in s["lines"] for w in l["words"]}: sys.exit("build/events.json is of another voice, get it again: python3 tools/film.py sound")
#            chords for each bar                                          what plays (0..1)
MOODS = {
    "curious": (("vi IV ii V vi IV I V", "vi7 IV9 vi7 V"), dict(pizz=.9, bass=.5, pad=.35, tock=.6, glock=.35, shaker=.42, hat=.16)),                              # a question, something is hidden
    "light":   (("I vi IV V I vi IV V", "I V6 vi IV I V6 IV V", "vi IV I V vi IV I V"), dict(uke=.95, bass=.85, drums=.7, shaker=.65, flute=.5, glock=.3, pad=.35)),       # friendly, moves on
    "warm":    (("I IV vi V I6 IV ii V", "I iii IV V I iii IV ii"), dict(marimba=.85, uke=.5, bass=.7, drums=.45, shaker=.5, pad=.5, glock=.25)),       # how something works, nature
    "calm":    (("vi7 IV9 I V6 vi7 IV9 ii V", "I iii IV I6"), dict(piano=.65, pad=.75, bass=.55, glock=.3, shaker=.3)),                              # serious, health, care
    "tech":    (("vi7 vi7 IV9 V vi7 IV9 I V",), dict(pluck=.8, pad=.85, bass=.95, drums=.6, hat=.6, glock=.3)),                                      # machines, numbers
    "bright":  (("I V6 vi IV I V6 IV V", "I IV vi V I IV V I"), dict(uke=1., bass=.9, drums=.85, shaker=.7, flute=.7, glock=.5, pad=.5, piano=.3)),  # the end, success
    "tense":   (("vi vi7 ii vi", "vi IV vi V"), dict(pizz=.6, pad=.8, bass=.8, tock=.5, piano=.35, hat=.20)),                                                 # danger, a mistake
    "none":    (("I",), {}),
}
TUNE = [(0, 5, .5), (.5, 7, .5), (1, 8, 1), (2.5, 7, .5), (3, 5, 1), (4, 6, .5), (4.5, 7, .5), (5, 6, 1), (6.5, 5, .5), (7, 3, 1), (8, 5, .5), (8.5, 7, .5), (9, 8, 1), (10, 10, 1), (11, 8, 1), (12, 7, 1.5), (13.5, 6, .5), (14, 5, 1.8)]     # beat, step of the scale, length
def music():
    KEYS = ("pad", "uke", "pizz", "marimba", "piano", "glock", "bass", "drums", "pluck", "flute"); bus = {k: np.zeros((2, N), np.float32) for k in KEYS}; r = np.random.default_rng(3); count = len(TL["scenes"]); held = set()
    for number, s in enumerate(TL["scenes"]):
        mood = PLAN.get("scenes", {}).get(s["id"]) or ("curious" if number == 0 else "bright" if number == count - 1 else ("light", "warm", "light", "calm")[number % 4]); rows, lv = MOODS[mood]; ch = rows[number % len(rows)].split(); T = s["t1"] - s["t0"]; n = max(1, round(T / (4 * 60 / PLAN.get("bpm", 106)))); end = number == count - 1; bar = T / n; b = bar / 4; g = lambda: 1 + r.uniform(-.08, .08)
        for i in range(n):
            t = s["t0"] + i * bar; last = i == n - 1
            L = lambda k: lv.get(k, 0); card = i == 0 and number > 0 and n > 3; quiet = .55 if card else 1.; root, notes = CH[ch[i % len(ch)]] if not (end and i >= n - 2) else CH["I"]; grow = (.80 + .20 * min(1, i / max(1, n * .4))) * quiet
            if end and n > 5 and i >= n - 2:                                                             # the end comes to rest
                add(bus["pad"], t - .2, pad(53, 1, bar + .4), .8); [add(bus["pad"], t - .2, pad(m, 1, bar + .4), .45) for m in (65, 69, 72)]
                if i == n - 2: add(bus["bass"], t, bass(41, 1, 2.4), .8); [add(bus["glock"], t + j * b / 2, glock(m, .7), .4, -.4 + .16 * j) for j, m in enumerate(SIX)]
                continue
            if L("pad"):
                P = notes[:3] + [root + 12]; now = [m for m in P if m % 12 not in held]                    # a note that most chords share must not stay for bars: it becomes a hum. It rests every second bar
                if len(now) < 2: now += [m + 12 if m < 66 else m - 12 for m in P if m % 12 in held][:2 - len(now)]
                for j, m in enumerate(now): add(bus["pad"], t - .25, pad(m, 1, bar + .3), L("pad") * (.60 if j < 3 else .5) * (1 + .12 * (4 - len(now))) * grow)
                held = {m % 12 for m in now}
            if L("bass"):
                for q, d, v, o in ((0, .9, 1, 0), (1.5, .4, .6, 7), (2, .9, .85, 0), (3.5, .4, .6, 12)) if L("bass") > .6 else ((0, 1.4, .9, 0), (2, 1.2, .7, 7)): add(bus["bass"], t + q * b, bass((root - 12 if root > 48 else root) + (o if o != 12 else 12), 1, d * b), L("bass") * v * quiet)
            if L("uke"):                                                                                 # down, down-up, up-down-up
                for q, up, v in ((0, 0, 1), (1, 0, .72), (1.5, 1, .55), (2.5, 1, .8), (3, 0, .7), (3.5, 1, .5)):
                    for j, m in enumerate(notes[::-1] if up else notes): add(bus["uke"], t + q * b + j * .011 + (.02 * b if up else 0), uke(m, .6 * v + .3), L("uke") * v * .34 * g() * grow, -.25 + .12 * j)
            if L("pizz"):
                for q, st in ((0, 0), (1, 2), (1.5, 1), (2.5, 3), (3, 2), (3.5, 1)) if i % 2 == 0 else ((.5, 1), (1, 0), (2, 2), (2.5, 1), (3.5, 3)): add(bus["pizz"], t + q * b, pizz(notes[st] - (12 if q in (0, 2) else 0), .8), L("pizz") * .8 * g() * quiet, .3 * np.sin(q * 3 + i))
            if L("tock"): [add(bus["drums"], t + q * b, rim(.9 if q % 2 else .6), L("tock"), .3 * (-1) ** int(q)) for q in (0, 1, 2, 3)]
            if L("marimba"):
                for k, (q, st) in enumerate(((0, 0), (.75, 2), (1.5, 3), (2.25, 2), (3, 1), (3.5, 2))): add(bus["marimba"], t + q * b, marimba(notes[st] + (12 if (i + k) % 5 == 4 else 0), .7), L("marimba") * (.95 if k == 0 else .68) * g() * grow, -.3 + .12 * k)
            if L("pluck"):
                run = [notes[0], notes[2], notes[1] + 12, notes[3], notes[2], notes[1] + 12, notes[0] + 12, notes[2]]
                for k in range(16):
                    if k % 8 in (3, 6): continue
                    v = L("pluck") * (.60 + .25 * np.sin(TAU * (k / 16 + i / 4))) * grow * g(); x = pluck(run[(k * 3 + i) % 8], .4 + .5 * (k % 4 == 0)); add(bus["pluck"], t + k * b / 4, x, v, -.35 + .7 * (k % 2)); add(bus["pluck"], t + (k / 4 + .75) * b, x, v * .34, .5 - (k % 2))
            if L("hat"): [add(bus["drums"], t + (k + .5) * b / 2, hat(1 if k % 2 else .7), L("hat") * g() * grow, -.25) for k in range(8)]
            if L("glock") and not card:
                for q in ((1, 2.5) if i % 2 else (.5, 3)):
                    if r.random() < .8: add(bus["glock"], t + q * b, glock(PENTA[int(r.integers(5, 11))], .6), L("glock") * .42 * g(), r.uniform(-.6, .6))
            if L("piano"):
                for j, (q, st) in enumerate(((0, 0), (1, 2), (2, 3), (3, 1))): add(bus["piano"], t + q * b, piano(notes[st] + (12 if j == 2 else 0), .5, b * 1.4), L("piano") * .55 * g() * quiet, -.1 + .1 * j)
            if L("flute") and not card and (i // 4) % 2 == 0:
                for q, st, d in TUNE:
                    if int(q // 4) == i % 4: add(bus["flute"], t + (q % 4) * b, flute(PENTA[st], .6, d * b * .92), L("flute") * .50 * g(), .12)
            if L("drums") and not card:
                d = L("drums") * grow; add(bus["drums"], t, kick(.85), d * .9); add(bus["drums"], t + 2 * b, kick(.7), d * .8); add(bus["drums"], t + 1.5 * b, kick(.45), d * .6)
                for q in (1, 3): add(bus["drums"], t + q * b, clap(.55), d, .08 if q == 1 else -.08); add(bus["drums"], t + q * b, rim(.5), d, .2)
            if L("shaker") and not card: [add(bus["drums"], t + k * b / 2 + (.014 if k % 2 else 0), shaker(1 if k % 2 == 0 else .62), L("shaker") * g(), .45) for k in range(8)]
            if last and s is not TL["scenes"][-1]: [add(bus["glock"], t + (2.5 + k * .25) * b, glock(PENTA[4 + k], .6), .22 + .04 * k, -.4 + .16 * k) for k in range(6)]
    w = dict(pad=.80, uke=1.15, pizz=1.0, marimba=.66, piano=1.0, glock=.75, bass=.66, drums=.62, pluck=.60, flute=.80); wet = dict(pad=.25, uke=.16, pizz=.24, marimba=.22, piano=.28, glock=.42, bass=0, drums=.08, pluck=.30, flute=.34); out = np.zeros((2, N))
    for k, x in bus.items(): x = band(x, 35 if k in ("bass", "drums") else 90, None, 1); out += w[k] * (room(x, 1.9, wet[k], seed=len(k)) if wet[k] else x)
    return hush(out, END, 2.2)

# ------------------------------------------------------------------ effects: the names that scenes use in sfx: [[second, name, length], ...]
def clink(seed=1, long=.7):
    q = np.random.default_rng(seed); u = np.arange(int(SR * long)) / SR; f0 = q.uniform(3300, 4300)
    return sum(np.sin(TAU * f0 * k * u + q.uniform(0, 6)) * np.exp(-u * (9 + 9 * i)) * g for i, (k, g) in enumerate(((1, 1), (1.47, .7), (2.09, .5), (2.56, .3), (3.4, .16)))) * np.minimum(1, u * 2500) * .45


def wood(k=1., fall=34):
    u = np.arange(int(SR * .3)) / SR; q = np.random.default_rng(int(k * 100)).standard_normal(len(u))
    return (np.sin(TAU * 235 * k * u) * np.exp(-u * fall) + .7 * np.sin(TAU * 512 * k * u) * np.exp(-u * fall * 1.5) + .4 * np.sin(TAU * 1130 * k * u) * np.exp(-u * fall * 2.6) + .5 * q * np.exp(-u * 420)) * np.minimum(1, u * 4000) * .7


def effects():
    b = np.zeros((2, N)); r = np.random.default_rng(11); D = lambda x: x[2] if len(x) > 3 and isinstance(x[2], (int, float)) else 1.; ting = lambda t, m, g=.3, p=0.: add(b, t, glock(m, .8), g, p)
    for i, s in enumerate(EV["shots"][1:], 1):
        a, v = s["a"], s["via"]; prev = EV["shots"][i - 1]["b"] - EV["shots"][i - 1]["a"]; k = .8 if prev > 1.6 else .5
        if v in ("zoom", "pull", "spin"): add(b, a - .34, whoosh(.75, 320, 2600, .46, seed=i, pan=(-.3 * (-1) ** i, .3 * (-1) ** i)), .24 * k)
        elif v.startswith("whip"): z = {"whipL": (.8, -.8), "whipR": (-.8, .8)}.get(v, (0, 0)); add(b, a - .26, whoosh(.55, 480, 4400, .47, seed=i, pan=z), .27 * k)
        elif v == "dip": add(b, a - .5, whoosh(1.2, 200, 1200, .5, seed=i), .20)
        elif v == "flash": add(b, a - .5, whoosh(.6, 300, 5200, .85, seed=i), .22); ting(a, 89, .16)
    pops = 0; unknown = set()
    for x in EV["log"]:
        t, k = x[0], x[1]; d = D(x); n = int(x[2]) if len(x) > 3 and isinstance(x[2], (int, float)) else 0
        if k == "pop": pops += 1; add(b, t, pop(470 + 70 * (pops % 5)), .20, r.uniform(-.3, .3))
        elif k in ("rise", "sink", "fade", "left", "right", "up", "down", "grow") and len(x) == 3: add(b, t, whoosh(.34, 900, 3200, .35, seed=int(t * 10)), .05)
        elif k == "rise": add(b, t, whoosh(1.0, 220, 1900, .75, seed=3), .16); [add(b, t + j * .09, uke(PENTA[3 + j], .6), .22, -.4 + .13 * j) for j in range(7)]
        elif k == "whoosh": add(b, t, whoosh(min(1.2, .6 * d), 300, 2800, .5, seed=int(t * 7)), .20)
        elif k == "stamp": add(b, t + .16, thump(.45), .42); add(b, t + .16, tick(1., 1400), .18)
        elif k == "shine": [ting(t + j * .045, m, .15, -.4 + .16 * j) for j, m in enumerate((84, 89, 93, 96, 101))]; add(b, t, whoosh(.7, 2500, 9000, .3, seed=5), .05)
        elif k == "sparkle": [ting(t + r.uniform(0, d), int(r.choice((84, 86, 89, 91, 93, 96, 98))), r.uniform(.05, .13), r.uniform(-.8, .8)) for _ in range(int(d * 13))]
        elif k == "chime": [ting(t + j * .07, m, .26, -.2 + .2 * j) for j, m in enumerate((77, 81, 84))]
        elif k == "rattle": [add(b, t + j / 24, thock(r.uniform(.5, 1)), .26, .2 * (-1) ** j) for j in range(int(d * 24))]
        elif k == "steps": [add(b, t + j / 13 + r.uniform(-.008, .008), tick(r.uniform(.5, 1), 1900 + 350 * (j % 3)), .11, .25 * (-1) ** j) for j in range(int(d * 13))]
        elif k == "crack": add(b, t, crackle(.35, 60, 1200, 7000, int(t)), .40); add(b, t, thock(), .24)
        elif k == "count": m = int(d * 14); [add(b, t + d * (j / m) ** .9, tick(1. if j % 2 else .7, 1800 + 900 * j / m), .09, .25 * (-1) ** j) for j in range(m)]; ting(t + d, 89, .20)
        elif k == "sad": add(b, t, marimba(70, .7), .34); add(b, t + .20, marimba(65, .7), .34)
        elif k == "six": [add(b, t + j * .11, uke(SIX[j], .8), .40, -.5 + .2 * j) for j in range(6)]
        elif k == "note": ting(t, SIX[n % 6], .40, -.3 + .12 * n); add(b, t, uke(SIX[n % 6] - 12, .8), .26)
        elif k == "dot": add(b, t, pop(620, 1.), .42); add(b, t, thump(.3), .25); [(ting(t + .10 + j * .13, SIX[j], .42 if j == n - 1 else .27, -.4 + .16 * j), add(b, t + .10 + j * .13, uke(SIX[j] - 12, .9), .30)) for j in range(n)]; e = t + .10 + n * .13; [ting(e + .02 * j, m, .10, .3 * (-1) ** j) for j, m in enumerate((89, 93, 96, 101))]
        elif k == "jingle": [(ting(t + q, SIX[j], .50 if j == 5 else .40, -.4 + .16 * j), add(b, t + q, uke(SIX[j] - 12, 1.), .42), add(b, t + q, piano(SIX[j] - 24, .6, 1.4), .20)) for j, q in enumerate((0, .17, .34, .51, .76, 1.10))]; [add(b, t + 1.10 + j * .03, bell(m, .7), .16, -.5 + .2 * j) for j, m in enumerate((65, 72, 77, 81, 84, 89))]; add(b, t + 1.10, bass(41, 1, 2.6), .42)
        elif k == "buzz": add(b, t, fly(d, int(t)), .085)
        elif k == "wings": add(b, t, whoosh(d, 300, 1500, .5, seed=8), .18); [ting(t + j * .16, m, .22, -.3 + .3 * j) for j, m in enumerate((77, 81, 84))]
        elif k == "roll": u = sec(d); add(b, t, np.vstack([band(np.random.default_rng(3 + i2).standard_normal(len(u)), 70, 420) * (.6 + .4 * np.sin(TAU * 7 * u * (1 - u / d / 2))) * (1 - u / d) ** .6 for i2 in (0, 1)]), .30); add(b, t + d, thump(.35), .30)
        elif k == "title": add(b, t, thump(.40), .34); [add(b, t + j * .02, uke(m, .9), .34, -.3 + .2 * j) for j, m in enumerate((65, 69, 72, 77))]
        elif k == "knock": u = sec(.16); add(b, t, np.sin(TAU * 410 * u) * np.exp(-u * 44) + .6 * np.sin(TAU * 760 * u) * np.exp(-u * 60), .42); add(b, t, thock(), .30)
        elif k in ("dust", "puff"): add(b, t, whoosh(.6, 500, 2600, .2, seed=12), .13)
        elif k == "open": add(b, t, whoosh(.9, 160, 1500, .6, seed=13), .20); add(b, t + .45, thump(.5), .26)
        elif k == "heart": [(add(b, t + j * .62, thump(.6), .40), add(b, t + j * .62 + .17, thump(.4), .28)) for j in range(int(d / .62) + 1)]
        elif k in ("bubble", "seep"): [add(b, t + r.uniform(0, d), chirp(r.uniform(330, 760), r.uniform(700, 1500), .065, 24), r.uniform(.05, .16), r.uniform(-.6, .6)) for _ in range(int(d * 12))]
        elif k == "ding": ting(t, 84, .32); ting(t + .09, 89, .34, .2)
        elif k == "snip": [(add(b, t + j * .36, tick(1., 4200), .20), add(b, t + j * .36 + .05, tick(.8, 5200), .16), add(b, t + j * .36, band(rng.standard_normal(2400), 3500, 9000) * np.exp(-np.arange(2400) / 500), .10)) for j in range(int(d / .36))]
        elif k == "no": add(b, t, marimba(58, .9), .42); add(b, t + .17, marimba(53, .9), .46); add(b, t, buzz(), .05)
        elif k == "slip": add(b, t, whistle(1500, 330, d), .16); add(b, t, whoosh(d, 600, 2200, .4, seed=14), .12)
        elif k == "zoomin": add(b, t, whoosh(.7, 260, 2800, .7, seed=15), .16)
        elif k in ("plop", "drip"): add(b, t, chirp(420, 1150, .10, 14) if k == "plop" else chirp(900, 1900, .06, 22), .32); add(b, t + .07, chirp(700, 1500, .06, 24), .14)
        elif k == "scrape": add(b, t, rhythm(d, 1800, 6500, 34, 41, 1.5), .13)
        elif k == "buff": add(b, t, rhythm(d, 900, 5200, 22, 42), .20)
        elif k == "brush": add(b, t, rhythm(d, 2500, 9000, 19, 43, 1.4), .15)
        elif k in ("wipe", "cloth"): add(b, t, whoosh(d, 500, 1700, .5, seed=44), .15)
        elif k == "stroke": add(b, t, whoosh(d, 900, 2400, .45, seed=int(t)), .12)
        elif k == "water": add(b, t, water(d, 45), .20)
        elif k == "crackle": add(b, t, crackle(d, 70, 1200, 8000, 46), .36)
        elif k == "peel": add(b, t, tape(d, 47), .16)
        elif k == "rip": add(b, t, tape(d, 48, 700, 8500), .34); add(b, t, whoosh(d, 300, 3600, .7, seed=49), .14)
        elif k == "thud": add(b, t, thump(.8), .55); add(b, t + .43, thump(.4), .25)
        elif k == "sizzle": n2 = int(d * SR); add(b, t, two(n2, 3800, 11000, 50) * soft(n2, .3, .5) * .5 + crackle(d, 55, 2500, 9000, 51) * .7, .17)
        elif k == "cut": add(b, t, whoosh(.3, 900, 6000, .7, seed=52), .22); add(b, t + .22, thock(), .36)
        elif k == "pour": add(b, t, water(d, 53), .13); add(b, t, whoosh(d, 180, 700, .5, seed=54), .12)
        elif k == "splash": add(b, t - .03, whoosh(.55, 420, 5200, .22, seed=71), .30); add(b, t, water(.9, 72), .18); [add(b, t + .05 + .6 * r.uniform() ** 1.4, chirp(r.uniform(420, 980), r.uniform(1100, 2100), .055, 24), r.uniform(.08, .18), r.uniform(-.7, .7)) for _ in range(14)]
        elif k == "slosh": n2 = int(d * SR); u = np.arange(n2) / SR; add(b, t, two(n2, 160, 900, 55) * np.abs(np.sin(TAU * .9 * u)) ** 1.5 * soft(n2, .2, .3), .22); [add(b, t + r.uniform(0, d), chirp(r.uniform(250, 450), 900, .08, 18), .10) for _ in range(int(d * 4))]
        elif k in ("beam", "uv"): add(b, t, ray(d), .13); ting(t, 89, .14); ting(t + .06, 96, .10)
        elif k == "hum": add(b, t, hum(d), .10)
        elif k == "layer": ting(t + .25, SIX[n % 6], .34, -.3 + .2 * n); add(b, t + .25, tick(1., 3000), .14); add(b, t, whoosh(.3, 700, 2600, .8, seed=56 + n), .10)
        elif k == "snap": add(b, t, tick(1., 3300), .28); add(b, t, clunk(), .10)
        elif k == "wind": add(b, t, whoosh(d, 260, 1300, .5, seed=57), .22)
        elif k == "link": m = int(d * 16); [add(b, t + j / 16, pluck(PENTA[3 + (j * 2) % 9], .5), .12 + .10 * j / m, r.uniform(-.7, .7)) for j in range(m)]; ting(t + d, 89, .24)
        elif k == "boing": add(b, t, spring(), .26); add(b, t + .55, spring(), .12)
        elif k == "slide": add(b, t, whoosh(min(d, .8), 300, 1400, .6, seed=58), .13); add(b, t + .1, tick(1., 1500), .10)
        elif k == "unlock": add(b, t, clunk(), .34); ting(t + .10, 84, .26); ting(t + .20, 89, .30, .2)
        elif k == "half": ting(t, 80, .28); add(b, t, marimba(68, .8), .26)
        elif k == "squish": add(b, t, whoosh(d, 240, 1100, .4, seed=59), .18); [add(b, t + j * .13, chirp(260, 520, .09, 16), .10, .3 * (-1) ** j) for j in range(int(d / .13))]
        elif k == "rain": add(b, t, rain(d), .17)
        elif k == "umbrella": add(b, t, whoosh(.32, 260, 2400, .55, seed=60), .34); add(b, t + .14, thump(.3), .26)
        elif k == "itch": add(b, t, rhythm(d, 1400, 5200, 52, 61, 1.3), .13)
        elif k == "foil": add(b, t, crackle(d, 210, 2800, 12000, 62), .34); add(b, t, two(int(d * SR), 4500, 11000, 63) * soft(int(d * SR), .1, .3), .06)
        elif k == "clock": [add(b, t + j * .25, tick(1. if j % 2 else .7, 1500 if j % 2 else 1150), .20, .15 * (-1) ** j) for j in range(int(d / .25))]
        elif k == "tick": add(b, t, tick(1., 2300 + 200 * r.integers(0, 4)), .16, r.uniform(-.3, .3)); add(b, t, uke(77, .5), .14)
        elif k == "tap": add(b, t, tick(1., 1500), .24); add(b, t, pop(260, .8), .16)
        elif k == "clink": add(b, t, clink(int(t * 10)), .22)
        elif k == "coins": m = max(4, int(d * 13)); [add(b, t + d * j / m + r.uniform(0, .03), clink(int(r.integers(1, 99)), .28), r.uniform(.05, .11), r.uniform(-.5, .5)) for j in range(m)]
        elif k == "sub": u = sec(1.5); add(b, t, np.sin(TAU * (46 * u + 9 * (1 - np.exp(-u * 9)))) * np.exp(-u * 3.2) * np.minimum(1, u * 90), .46)
        elif k == "swell": u = sec(d + 1.2); e = np.minimum(1, u / d) ** 2 * np.exp(-np.maximum(0, u - d) * 3.2); add(b, t, sum(np.sin(TAU * f * u + i) * g for i, (f, g) in enumerate(((146.8, 1), (220, .7), (293.7, .5), (440, .22)))) * e, .085)
        elif k == "needle": m = int(d * 5); [add(b, t + d * (j / m) ** .8, tick(r.uniform(.4, .8), 3600), .05, r.uniform(-.2, .2)) for j in range(m)]
        elif k == "wood": add(b, t, wood(), .40)
        elif k == "fall": add(b, t, wood(.8), .55); add(b, t + .10, wood(1.1), .26); add(b, t + .19, wood(1.25), .14); add(b, t, thump(.4), .30)
        elif k == "bed": u = sec(d); e = np.minimum(1, u / 2.5) * np.minimum(1, (d - u) / 2.); q = np.random.default_rng(77); air = lambda lo, hi, w, s: band(q.standard_normal(len(u)), lo, hi) * (.62 + .38 * np.sin(TAU * u / w + s)); add(b, t, np.vstack([(air(70, 240, 11, s) + .55 * air(240, 700, 7, s * 2) + .16 * air(700, 2200, 5, s * 3)) * e for s in (0, .7)]), .050)      # the air of a room. No tone in it: one that stands still hurts the ears after a few seconds
        elif k in ("file", "clip", "none"): pass
        else: unknown.add(k)
    late = sorted({f"{x[1]} at {x[0]:.1f} s" for x in EV["log"] if END - .45 < x[0] and x[1] not in ("none", "file", "clip")})
    if late: print("look  begins in the last half second and is cut off by the end of the film: " + ", ".join(late))
    if unknown: print("no sound with the name:", *sorted(unknown), "(references/sound.md of the skill has the list, or add it in effects())")
    b = room(b, 1.2, .14, seed=4)
    for x in EV["log"]:                                                                         # sounds that were recorded: your own files, and the sound of footage (clip with sound: 1)
        if x[1] == "file": y = stereo(ROOT / x[2]); add(b, x[0], y, float(x[3]) if len(x) > 4 else .5)
        elif x[1] == "clip": i = json.loads((ROOT / f"build/clips/{x[2]}/clip.json").read_text("utf-8")); y = stereo(ROOT / i["file"])[:, int((i["from"] + x[3]) * SR):int((i["from"] + x[3] + x[4]) * SR)]; f = min(480, y.shape[1] // 3); y[:, :f] *= np.linspace(0, 1, f); y[:, -f:] *= np.linspace(1, 0, f); add(b, x[0], y, float(x[5]))
    if (q := PLAN.get("room", .5)): add(b, 0, fans(END, 40), .012 * q)                             # the quiet of a room: without it the pauses sound dead
    return b


def below(fx, v, db=9., h=1200):
    """While somebody speaks, an effect stays db under the voice: measured in windows of 0.3 s, so that a loud one is made quieter and the others stay."""
    n = fx.shape[1] // h + 1; level = lambda x: np.sqrt(np.convolve(np.pad((x ** 2).mean(0), (0, n * h - x.shape[1])).reshape(n, h).mean(1), np.ones(12) / 12, "same")) + 1e-6
    a, b = level(v), level(fx); talk = np.clip((a / np.percentile(a, 60) - .12) / .25, 0, 1); g = 1 - talk * (1 - np.minimum(1, a * 10 ** (-db / 20) / b)); g = np.array([g[max(0, i - 3):i + 4].min() for i in range(n)]); g = np.convolve(np.pad(g, 3, "edge"), np.ones(7) / 7, "valid")
    return fx * np.interp(np.arange(fx.shape[1]), np.arange(n) * h + h / 2, g)


if __name__ == "__main__":
    f = ROOT / "build/voice/voice.wav"; script = json.loads((ROOT / "script/script.json").read_text("utf-8")); has = script["voice"].get("engine") != "none"
    own = PLAN.get("file"); m = hush(fill(stereo(ROOT / own), N), END, 2.2) if own else music(); s = hush(effects(), END, .6);      # an effect that still rings when the film ends goes out softly
    loud = PLAN.get("loud", -14.0)
    if np.abs(m).max() > 1e-4: m *= 10 ** ((PLAN.get("music", -20.0 if has else -15.5) - lufs(m)[0]) / 20)
    if has:
        v = press(band(load(f, N), 75, None, 2)); v2 = np.vstack([v, v]); v2 *= 10 ** ((-16.5 - lufs(v2)[0]) / 20); e = env(v)
        low = sosfiltfilt(butter(1, [300, 4200], "bandpass", fs=SR, output="sos"), m); duck = (m - low * (.52 * e)) * (1 - .57 * e); fx = below(s * (1 - .30 * e) * .9, v2)                    # the music goes down where the voice is, most in the range of speech
    else: v2 = 0; duck = m; fx = s * .9; e = np.zeros(N)
    save(OUT / "music.wav", m); save(OUT / "sfx.wav", s * .9); x = v2 + duck + fx; x *= 10 ** ((loud - lufs(x)[0]) / 20)
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    for _ in range(3):                                                                              # a limiter that looks ahead, then the loudness once more
        k = np.maximum(np.abs(x).max(0), 1e-9); L = int(.004 * SR); g = uniform_filter1d(minimum_filter1d(np.minimum(1, .80 / k), L * 2 + 1), L); x *= g; I, R, P = lufs(x)
        if I > loud - .3: break
        x *= 10 ** ((loud - I) / 20)
    x *= min(1, 10 ** ((-1.0 - P) / 20)); save(OUT / "mix.wav", x); I, R, P = lufs(x); db = lambda a: 20 * np.log10(np.sqrt((a ** 2).mean()) + 1e-12) if a.size else -99
    if has: b, q = e > .6, e < .05; print("voice while it speaks %.1f dB, music under it %.1f dB, music alone %.1f dB, effects %.1f dB" % (db(v2[:, b]), db(duck[:, b]), db(duck[:, q]), db(fx)))
    from scipy.signal import welch
    fr, p = welch(x.mean(0), SR, nperseg=4096); air = 10 * np.log10(p[(fr > 8000) & (fr < 12000)].sum() / p[fr > 80].sum() + 1e-12)
    print("mix: %.1f LUFS, range %.1f, true peak %.1f dB, bright part (8 to 12 kHz) %.0f dB" % (I, R, P, air) + ("" if air > -27 else "\nlook  the sound is dull (films that people liked: -16 to -22): is the voice a poor file? is there anything bright in the mood (shaker, hat, glock)?"))
