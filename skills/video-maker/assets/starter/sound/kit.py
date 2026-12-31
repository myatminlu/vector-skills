"""Instruments, sounds and the tools of the mix, all made from numbers: no samples, so nothing in it needs a licence. Used by sound/make.py

An instrument takes (midi note, strength 0..1, length in seconds), a sound mostly its length; add() puts it on a bus. 48 kHz.
"""
import subprocess
import numpy as np
from scipy.signal import butter, sosfilt, lfilter, fftconvolve, sosfiltfilt
SR = 48000; TAU = 2 * np.pi; rng = np.random.default_rng(7)
SHIFT = 0                                                             # half tones: the whole film in another key (sound/plan.json, "key")
hz = lambda m: 440 * 2 ** ((m + SHIFT - 69) / 12); sec = lambda d: np.arange(int(d * SR)) / SR
def band(x, lo=None, hi=None, order=2): return sosfilt(butter(order, [lo, hi] if lo and hi else lo or hi, "bandpass" if lo and hi else "highpass" if lo else "lowpass", fs=SR, output="sos"), x)
def add(bus, t, x, gain=1., pan=0.):
    i = int(t * SR); x = np.atleast_2d(x) if x.ndim == 1 else x
    if x.shape[0] == 1: a = (pan + 1) * np.pi / 4; x = np.vstack([x[0] * np.cos(a), x[0] * np.sin(a)]) * 1.2
    if i < 0: x = x[:, -i:]; i = 0
    n = min(x.shape[1], bus.shape[1] - i)
    if n > 0: bus[:, i:i + n] += x[:, :n] * gain
def room(x, long=1.9, wet=.25, hi=5200, pre=.018, seed=1):
    r = np.random.default_rng(seed); n = int(long * 1.6 * SR); t = np.arange(n) / SR; ir = r.standard_normal((2, n)) * np.exp(-6.2 * t / long); ir = np.vstack([band(band(c, None, hi), 180) for c in ir]); ir[:, :int(.004 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum(1, keepdims=True)); p = int(pre * SR); w = np.vstack([fftconvolve(x[i], ir[i])[:x.shape[1]] for i in (0, 1)]); w = np.pad(w, ((0, 0), (p, 0)))[:, :x.shape[1]]; return x + wet * w

# ------------------------------------------------------------------ instruments
memo = {}
def cached(f):
    def g(m, v=1., d=1.):
        k = (f.__name__, m, round(v, 1), round(d, 1))
        if k not in memo: memo[k] = f(m, max(.1, round(v, 1)), round(d, 1))
        return memo[k]
    return g
@cached
def harp(m, v, d):                                                   # a plucked string (Karplus and Strong), like a small Burmese harp
    f = hz(m); p = SR / f; n = int(p - .6); fr = p - .5 - n; L = int(min(3.2, 1.2 + 260 / f) * SR); r = np.random.default_rng(m); ex = np.zeros(L); b = r.uniform(-1, 1, n); b = lfilter([1 - .35 - .3 * (1 - v)], [1, -(.35 + .3 * (1 - v))], b); k = max(2, int(n * .18)); b = b - np.roll(b, k) * .7; ex[:n] = b - b.mean(); c = (1 - fr) / (1 + fr); g = .5 ** (1 / (f * (.55 + 110 / f)) ) * .9995
    a = np.zeros(n + 3); a[0] = 1; a[1] += c; q = np.array([.5, .5]) * g; h = np.convolve(q, [c, 1]); a[n:n + 3] -= h; y = lfilter([1, c], a, ex); y = band(y, 60, None, 1); y *= np.minimum(1, (L - np.arange(L)) / (.08 * SR)); return y / (np.abs(y).max() + 1e-9) * .5
@cached
def marimba(m, v, d):
    f = hz(m); t = sec(1.1); y = np.sin(TAU * f * t) * np.exp(-t * (4 + f / 160)) + .32 * v * np.sin(TAU * f * 3.93 * t) * np.exp(-t * 22) + .10 * v * np.sin(TAU * f * 9.2 * t) * np.exp(-t * 45); y[:96] *= np.linspace(0, 1, 96); return y * .42
@cached
def bell(m, v, d):
    f = hz(m); t = sec(3.0); y = sum(a * np.sin(TAU * f * r * t + p) * np.exp(-t * k) for r, a, k, p in ((1, 1, 1.5, 0), (2.76, .35, 3.0, 1), (5.4, .16, 5.5, 2), (8.93, .06, 9, 3))); y[:60] *= np.linspace(0, 1, 60); return y * .28
@cached
def piano(m, v, d):                                                  # soft felt piano
    f = hz(m); t = sec(min(4.5, d + 1.6)); B = .00035; y = np.zeros_like(t); k = 1
    while k < 14 and k * f < 9000:
        fk = k * f * np.sqrt(1 + B * k * k); y += (np.sin(TAU * fk * t + k) + .6 * np.sin(TAU * fk * 1.0009 * t)) * np.exp(-t * (.9 + .35 * k + f / 900)) * (.62 + .30 * v) ** (k - 1) / k ** .8; k += 1
    y *= np.minimum(1, t / .006); rel = np.clip((t - d) / .5, 0, 1); y *= (1 - rel) ** 2; kn = band(np.random.default_rng(m).standard_normal(2400), 200, 1500) * np.exp(-np.arange(2400) / 300) * .05; y[:2400] += kn; return y / 2.6 * .5
@cached
def pad(m, v, d):
    t = sec(d + 1.8); f = hz(m); y = np.zeros((2, len(t))); r = np.random.default_rng(m)
    for j, c in enumerate((-.11, -.05, .04, .10)):
        ph = r.uniform(0, TAU); w = TAU * f * 2 ** (c / 12) * t + ph + .02 * np.sin(TAU * .2 * t + j); s = sum(np.sin(k * w) * (.62 ** (k - 1)) / k for k in range(1, 7)); a = .5 + .4 * (-1) ** j; y[0] += s * a; y[1] += s * (1 - a)
    e = np.clip(t / 1.1, 0, 1) ** 1.3 * np.clip((d + 1.8 - t) / 1.8, 0, 1) ** 1.3; return y * e * .11
@cached
def bass(m, v, d):
    t = sec(d + .15); f = hz(m); y = np.sin(TAU * f * t) + .35 * np.sin(TAU * 2 * f * t) * np.exp(-t * 3) + .12 * np.sin(TAU * 3 * f * t) * np.exp(-t * 6); return np.tanh(y * 1.1) * np.clip(t / .012, 0, 1) * np.clip((d + .15 - t) / .15, 0, 1) * np.exp(-t * .55) * .42
@cached
def pluck(m, v, d):                                                  # a small bright synthesizer: the pulse of the machines
    t = sec(.62); f = hz(m); y = sum((np.sin(TAU * k * f * t) + np.sin(TAU * k * f * 1.004 * t + k)) / k ** .9 * np.exp(-t * (5.5 + (2.6 - 1.2 * v) * k)) for k in range(1, 13) if k * f < 11000); return y * np.minimum(1, t / .003) * np.clip((.62 - t) / .1, 0, 1) * .16
def hat(v=1.): t = sec(.05); return band(rng.standard_normal(len(t)), 7800, None) * np.exp(-t * 95) * .20 * v
def kick(v=1.): t = sec(.42); return np.sin(TAU * (46 * t + 5.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 9) * .8 * v
def tom(f=110, v=1.): t = sec(.5); return (np.sin(TAU * (f * t + 1.6 * (1 - np.exp(-t * 22)))) * np.exp(-t * 9) + .16 * band(rng.standard_normal(len(t)), 300, 2400) * np.exp(-t * 40)) * .6 * v
def shaker(v=1., d=.09): t = sec(d); return band(rng.standard_normal(len(t)), 5200, None) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.6 * .16 * v
def clap(v=1.): t = sec(.26); x = band(rng.standard_normal(len(t)), 900, 3800); e = sum(np.where(t >= q, np.exp(-(t - q) * 60), 0) for q in (0, .011, .023)) + .35 * np.where(t >= .023, np.exp(-(t - .023) * 16), 0); return x * e * .22 * v

# chords (bass note, four notes above) and scales, F major; SIX is a rising tune of six notes
CH = {"I": (53, [65, 69, 72, 77]), "V": (48, [64, 67, 72, 76]), "vi": (50, [65, 69, 74, 77]), "IV": (46, [65, 70, 74, 77]), "ii": (43, [62, 67, 70, 74]), "iii": (45, [64, 69, 72, 76]), "I6": (45, [65, 69, 72, 77]), "V6": (52, [67, 72, 76, 79]), "IV9": (46, [65, 69, 72, 74]), "vi7": (50, [65, 69, 72, 74])}
PENTA = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93]; SIX = [77, 81, 84, 86, 89, 93]
@cached
def uke(m, v, d):                                                    # a small round string, short
    f = hz(m); t = sec(.9); y = sum(np.sin(TAU * k * f * (1 + .0004 * k * k) * t) * np.exp(-t * (5.5 + 2.4 * k + f / 260)) * (.55 + .25 * v) ** (k - 1) * abs(np.sin(k * np.pi * .23)) for k in range(1, 11) if k * f < 9000); y *= np.minimum(1, t / .003); return y * .62
@cached
def glock(m, v, d):
    f = hz(m); t = sec(1.8); y = np.sin(TAU * f * t) * np.exp(-t * 3.2) + .30 * v * np.sin(TAU * f * 2.756 * t) * np.exp(-t * 9) + .12 * v * np.sin(TAU * f * 5.404 * t) * np.exp(-t * 20); y[:40] *= np.linspace(0, 1, 40); return y * .34
@cached
def pizz(m, v, d):
    f = hz(m); t = sec(.42); y = sum(np.sin(TAU * k * f * t) / k ** 1.1 * np.exp(-t * (11 + 3.2 * k)) for k in range(1, 9)); y *= np.minimum(1, t / .002); return np.vstack([y, np.roll(y, 40)])[0] * .5
@cached
def flute(m, v, d):                                                  # a whistle that sings the tune
    f = hz(m); t = sec(d + .25); vb = .004 * np.sin(TAU * 5.4 * t) * np.clip(t / .35, 0, 1); ph = TAU * np.cumsum(f * (1 + vb)) / SR; y = np.sin(ph) + .16 * np.sin(2 * ph) + .05 * np.sin(3 * ph) + .05 * band(np.random.default_rng(m).standard_normal(len(t)), f * .8, min(9000, f * 2.4)); return y * np.clip(np.minimum(t / .05, (d + .25 - t) / .22), 0, 1) * .26
def rim(v=1.): t = sec(.07); return (np.sin(TAU * 1720 * t) * np.exp(-t * 120) + .6 * np.sin(TAU * 860 * t) * np.exp(-t * 90)) * .22 * v
# ------------------------------------------------------------------ sounds
# the second hill, two octaves up, is the air in it: without it every move sounds as if it came from behind a door
def whoosh(d=.7, f0=300, f1=2600, peak=.55, tail=.0, pan=(0, 0), seed=0):
    n = int(d * SR); r = np.random.default_rng(seed); t = np.linspace(0, 1, n); x = r.standard_normal(n + 512); f = f0 * (f1 / f0) ** (1 - np.abs(t - peak) / max(peak, 1 - peak)); H = 512; win = np.hanning(H); y = np.zeros(n + H); fr = np.fft.rfftfreq(H, 1 / SR)
    for i in range(0, n, H // 4): X = np.fft.rfft(x[i:i + H] * win if i + H <= len(x) else np.pad(x[i:], (0, H - len(x[i:]))) * win); c = f[min(i, n - 1)]; y[i:i + H] += np.fft.irfft(X * (np.exp(-((np.log2(np.maximum(fr, 20) / c)) / .75) ** 2) + .15 * np.exp(-((np.log2(np.maximum(fr, 20) / (4 * c))) / 1.1) ** 2))) * win
    e = np.where(t < peak, (t / peak) ** 2.2, np.clip((1 - t) / (1 - peak), 0, 1) ** 1.7); y = y[:n] * e; y /= np.abs(y).max() + 1e-9; p = np.linspace(pan[0], pan[1], n); a = (p + 1) * np.pi / 4; return np.vstack([y * np.cos(a), y * np.sin(a)]) * 1.2
def pop(f=520, v=1.): t = sec(.11); return np.sin(TAU * (f * t + f * .55 * t ** 2 / .11)) * np.exp(-t * 38) * np.clip(t / .002, 0, 1) * v
def tick(v=1., f=2600): t = sec(.045); return (np.sin(TAU * f * t) * np.exp(-t * 190) + .5 * band(rng.standard_normal(len(t)), 3000, 9000) * np.exp(-t * 320)) * v
def thump(v=1.): t = sec(.9); return (np.sin(TAU * (42 * t + 4.5 * (1 - np.exp(-t * 20)))) * np.exp(-t * 6) + .5 * band(rng.standard_normal(len(t)), 80, 900) * np.exp(-t * 16) + .16 * band(rng.standard_normal(len(t)), 1500, 6000) * np.exp(-t * 28)) * v
def boom(): t = sec(2.2); return (np.sin(TAU * (34 * t + 7 * (1 - np.exp(-t * 9)))) * np.exp(-t * 2.4) * .9 + .22 * band(rng.standard_normal(len(t)), 200, 5000) * np.exp(-t * 5) + .25 * band(rng.standard_normal(len(t)), 40, 300) * np.exp(-t * 4))
def chord(ms, gap=.05, f=bell): L = int(4.2 * SR); y = np.zeros((2, L)); [add(y, j * gap, f(m, .6), .5, -.6 + 1.2 * j / max(1, len(ms) - 1)) for j, m in enumerate(ms)]; return y
def soft(n, a, z): t = np.arange(n) / SR; return np.clip(np.minimum(t / a, (n / SR - t) / z), 0, 1)                      # comes and goes
def two(n, lo, hi, seed, order=1): r = np.random.default_rng(seed); return np.vstack([band(r.standard_normal(n), lo, hi, order) for _ in (0, 1)])       # noise, left and right
def thock(v=1.): t = sec(.06); return (np.sin(TAU * 210 * t) * np.exp(-t * 90) * .7 + band(rng.standard_normal(len(t)), 1400, 5200) * np.exp(-t * 170) * .8) * v
def chirp(f0, f1, d, k=5.): t = sec(d); return np.sin(TAU * (f0 * t + (f1 - f0) * t ** 2 / 2 / d)) * np.exp(-t * k) * np.clip(np.minimum(t / .006, (d - t) / .02), 0, 1)
def crackle(d, many, lo, hi, seed):
    r = np.random.default_rng(seed); y = np.zeros((2, int(d * SR)))
    for _ in range(int(d * many)): t = sec(r.uniform(.004, .022)); add(y, r.uniform(0, max(.01, d - .03)), band(r.standard_normal(len(t)), lo, hi) * np.exp(-t * 260), r.uniform(.1, 1) ** 2, r.uniform(-.8, .8))
    return y
def sand(d): n = int(d * SR); return (two(n, 2600, 9500, 3) * .30 + crackle(d, 260, 2500, 11000, 5) * .9) * soft(n, .25, .7)
def fire(d): n = int((d + .8) * SR); t = np.arange(n) / SR; return (two(n, 45, 320, 6) * (1 + .4 * np.sin(TAU * 1.7 * t)) * 1.5 + two(n, 900, 3200, 7) * .10 + crackle(d + .8, 26, 600, 5200, 8) * .8) * soft(n, .35, .8)
def saw(d): n = int(d * SR); t = np.arange(n) / SR; return (two(n, 1700, 5200, 9) * (.62 + .38 * np.sin(TAU * 23 * t)) + .10 * np.sin(TAU * (610 + 14 * np.sin(TAU * 3 * t)) * t)) * soft(n, .4, .4)
def polish(d): n = int(d * SR); t = np.arange(n) / SR; return (two(n, 700, 4200, 10) * (.5 + .5 * np.sin(TAU * 2.2 * t)) ** 2 + .14 * np.sin(TAU * 118 * t)) * soft(n, .4, .5)
def etch(d): n = int(d * SR); return (two(n, 5200, 12000, 12) * .22 + crackle(d, 150, 4200, 12000, 13)) * soft(n, .2, .5)
def ray(d):
    n = int((d + .5) * SR); t = np.arange(n) / SR; a = sum(np.sin(TAU * k * 87.3 * t + k) / k for k in range(1, 9)) + sum(np.sin(TAU * k * 87.9 * t) / k for k in range(1, 9)); q = band(a, 160, 1500) * (.7 + .3 * np.sin(TAU * 5.3 * t)) + .16 * np.sin(TAU * 1396.9 * t) * (.5 + .5 * np.sin(TAU * 3.1 * t)); return np.vstack([q, np.roll(q, 260)]) * soft(n, .25, .5) * .5
def fans(d, seed): n = int(d * SR); t = np.arange(n) / SR; return (two(n, 90, 900, seed) + .10 * np.sin(TAU * 148 * t) + .05 * np.sin(TAU * 297 * t)) * soft(n, 1., 1.)
def waves(d, seed): n = int(d * SR); t = np.arange(n) / SR; y = two(n, 220, 3600, seed); return y * np.vstack([(.5 + .5 * np.sin(TAU * t / 6.8 + p)) ** 2.2 + .10 for p in (0, .5)]) * soft(n, 1.2, 1.2)
def heavy(d, seed): n = int(d * SR); t = np.arange(n) / SR; return two(n, 38, 210, seed) * (1 + .3 * np.sin(TAU * .7 * t)) * 1.6 * soft(n, 1., 1.)
def storm(d): n = int(d * SR); t = np.arange(n) / SR; return (two(n, 110, 900, 14) * (.55 + .45 * np.sin(TAU * .42 * t - 1)) + two(n, 40, 120, 15) * .9) * soft(n, .4, .7)
def hum(d): n = int(d * SR); t = np.arange(n) / SR; q = sum(a * np.sin(TAU * f * t + f) for f, a in ((100, 1), (200, .5), (300, .35), (600, .12))); return (np.vstack([q, q]) * .4 + crackle(d, 9, 2500, 9000, 16) * .6) * soft(n, .4, .5)
def buzz(): t = sec(.17); return np.tanh(3 * np.sin(TAU * 146.8 * t)) * np.clip(np.minimum(t / .006, (.17 - t) / .05), 0, 1)
def clunk(): t = sec(.5); return thump(.7)[: len(t)] + sum(a * np.sin(TAU * f * t) * np.exp(-t * k) for f, a, k in ((831, .30, 22), (1432, .22, 28), (2217, .16, 34), (3310, .08, 44)))
def birds(d, seed, many=.55):
    r = np.random.default_rng(seed); y = np.zeros((2, int(d * SR))); q = .3
    while q < d - 1:
        f = r.uniform(2300, 4600); p = r.uniform(-.8, .8); v = r.uniform(.3, 1)
        for k in range(int(r.integers(2, 6))):
            u = sec(r.uniform(.05, .13)); w = f * (1 + r.uniform(-.12, .12)); g = r.uniform(-9000, 9000); add(y, q, np.sin(TAU * (w * u + g * u ** 2 / 2)) * np.clip(np.sin(np.pi * u / u[-1]), 0, 1) ** 1.4, v, p); q += u[-1] + r.uniform(.02, .09)
        q += r.exponential(1 / many)
    return room(y, 2.2, .7, seed=9)
def wind(d, seed): n = int(d * SR); r = np.random.default_rng(seed); t = np.arange(n) / SR; y = np.vstack([band(r.standard_normal(n), 140, 700, 1) for _ in (0, 1)]); return y * (.55 + .45 * np.sin(TAU * t / 6.3 + seed)) * np.clip(np.minimum(t / 1., (d - t) / 1.), 0, 1)
def rhythm(d, lo, hi, rate, seed, sharp=1.): n = int(d * SR); t = np.arange(n) / SR; return two(n, lo, hi, seed) * np.abs(np.sin(rate * t / 2)) ** sharp * soft(n, .06, .12)      # something that is rubbed to and fro
def tape(d, seed, lo=900, hi=7500): n = int(d * SR); t = np.arange(n) / SR; r = np.random.default_rng(seed); j = np.interp(t, np.linspace(0, d, int(d * 46) + 2), r.uniform(.15, 1, int(d * 46) + 2)); return two(n, lo, hi, seed) * j ** 2 * soft(n, .05, .15) + crackle(d, 90, 1500, 9000, seed + 1) * .5   # tape that is pulled off
def fly(d, seed=1): n = int(d * SR); t = np.arange(n) / SR; f = 176 + 26 * np.sin(TAU * 1.3 * t + seed) + 12 * np.sin(TAU * 3.7 * t); ph = TAU * np.cumsum(f) / SR; y = sum(np.sin(k * ph) / k for k in range(1, 9)) * (.75 + .25 * np.sin(TAU * 27 * t)); y = band(y, 140, 2600); a = (np.sin(TAU * .55 * t + seed) * .7 + 1) * np.pi / 4; return np.vstack([y * np.cos(a), y * np.sin(a)]) * soft(n, .18, .4)
def spring(): t = sec(.9); f = 190 + 150 * np.exp(-t * 5) * np.cos(TAU * 9 * t); return np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t * 5) * np.clip(t / .004, 0, 1)
def whistle(f0, f1, d): t = sec(d); f = f0 * (f1 / f0) ** (t / d) * (1 + .012 * np.sin(TAU * 7 * t)); return np.sin(TAU * np.cumsum(f) / SR) * soft(len(t), .03, .12)
def water(d, seed): n = int(d * SR); t = np.arange(n) / SR; y = two(n, 250, 1700, seed) * (.6 + .4 * np.sin(TAU * .8 * t)) * .5 * soft(n, .4, .6); r = np.random.default_rng(seed); [add(y, r.uniform(0, max(.1, d - .2)), chirp(r.uniform(300, 700), r.uniform(700, 1500), .07, 22), r.uniform(.1, .5), r.uniform(-.7, .7)) for _ in range(int(d * 9))]; return y
def rain(d): n = int(d * SR); return (two(n, 1800, 9000, 31) * .5 + crackle(d, 190, 1500, 9000, 32) * .8) * soft(n, .7, .6)
# ------------------------------------------------------------------ mix
def hush(x, at, long):
    """Goes down to nothing within `long` seconds and is silent from second `at` on: there the film is cut, and what still sounds in that moment ends like a mistake."""
    a, z = (min(x.shape[-1], max(0, int(t * SR))) for t in (at - long, at)); x = x.copy(); x[..., a:z] *= np.linspace(1, 0, z - a) ** 1.3; x[..., z:] = 0; return x
def load(p, n=None): raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout; x = np.frombuffer(raw, np.float32).astype(float); return x if n is None else np.pad(x, (0, max(0, n - len(x))))[:n]
def save(path, x): x = np.clip(x, -1, 1); p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", str(path)], stdin=subprocess.PIPE); p.communicate(x.T.astype(np.float32).tobytes())
def env(x, up=.05, down=.45):                                       # how loud the voice is, 0..1, quick up and slow down
    h = 480; e = np.sqrt(np.convolve(x ** 2, np.ones(h * 4) / (h * 4), "same"))[::h]; e = np.clip(e / (np.percentile(e, 92) * .45), 0, 1); y = np.zeros_like(e); s = 0; a, b = np.exp(-.01 / up), np.exp(-.01 / down)
    for i, v in enumerate(e): s = v + (s - v) * (a if v > s else b); y[i] = s
    k = int(.10 / .01); y = np.concatenate([y[k:], np.zeros(k)]); return np.interp(np.arange(len(x)), np.arange(len(y)) * h, y)
def press(x, thr=-25., ratio=2.4):                                     # evens out the voice a little, so that the limiter has less to do
    h = 96; e = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, "same"))[::h]; e = e * 10 ** ((-17 - 20 * np.log10(np.sqrt((x[np.abs(x) > .01] ** 2).mean()))) / 20); g = np.minimum(0, (thr - 20 * np.log10(e + 1e-6)) * (1 - 1 / ratio)); y = np.zeros_like(g); s = 0; a, b = np.exp(-.002 / .004), np.exp(-.002 / .09)
    for i, v in enumerate(g): s = v + (s - v) * (a if v < s else b); y[i] = s
    return x * 10 ** (np.interp(np.arange(len(x)), np.arange(len(y)) * h, y) / 20)
def lufs(x): r = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "ebur128=peak=true", "-f", "null", "-"], input=x.T.astype(np.float32).tobytes(), capture_output=True).stderr.decode(); s = r[r.rindex("Summary"):]; f = lambda k: float(s.split(k)[1].split()[0]); return f("I:"), f("LRA:"), f("Peak:")
def stereo(p): raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout; return np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(float)
def fill(x, n, over=2.):                                             # a piece of music made as long as the film: it starts again under its own end
    y = np.zeros((2, n)); o = min(int(over * SR), x.shape[1] // 4); at = 0
    while at < n:
        z = x.copy(); z[:, -o:] *= np.linspace(1, 0, o) ** .5
        if at: z[:, :o] *= np.linspace(0, 1, o) ** .5
        m = min(z.shape[1], n - at); y[:, at:at + m] += z[:, :m]; at += x.shape[1] - o
    return y
