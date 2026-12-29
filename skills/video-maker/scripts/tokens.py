"""What did this job cost? python3 tokens.py [--since 2026-12-25T20:00] [--folder DIR]      only for Claude Code (it writes the use of every answer into its own log)

Reads only the numbers of use, the model and the time out of the logs of this folder's sessions (helpers included), never what was said. Prices: US dollars for a million tokens, of December 2026;
look them up again when they are old (--price model=in,out,read). Another agent: look at its own page of use.
"""
import argparse, collections, json, os, pathlib, re
PRICE = {"claude-opus-5-6": (4, 20, .2), "claude-opus-5-5": (4, 20, .2), "claude-fable-5-2": (8, 40, .2), "claude-sonnet-5-6": (2, 10, .1), "claude-sonnet-5-5": (2, 10, .1), "claude-haiku-5-5": (.1, .5, .01)}
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("--since", default=""); p.add_argument("--folder", default=os.getcwd()); p.add_argument("--price", action="append", default=[]); a = p.parse_args()
for x in a.price: k, v = x.split("="); PRICE[k] = tuple(map(float, v.split(",")))
top = pathlib.Path(os.environ.get("CLAUDE_CONFIG_DIR") or "~/.claude").expanduser() / "projects"; name = re.sub(r"[^A-Za-z0-9]", "-", str(pathlib.Path(a.folder).resolve())); files = [f for d in top.glob(name + "*") for f in d.rglob("*.jsonl")] if top.exists() else []; seen = {}
for f in files:
    for l in open(f, errors="ignore"):
        if '"usage"' not in l: continue
        try: d = json.loads(l); m = d["message"]; u = m["usage"]
        except (ValueError, KeyError, TypeError): continue
        if d.get("type") == "assistant" and u and d.get("timestamp", "") >= a.since and u.get("output_tokens", 0) >= seen.get(m.get("id"), (0, {"output_tokens": 0}))[1].get("output_tokens", 0): seen[m.get("id")] = (m.get("model"), u)
if not seen: raise SystemExit(f"no log of Claude Code for {a.folder}" + (f" since {a.since}" if a.since else ""))
T = collections.defaultdict(lambda: [0, 0, 0, 0, 0, 0.])
for m, u in seen.values():
    c = u.get("cache_creation") or {}; h = c.get("ephemeral_1h_input_tokens", 0); s = c.get("ephemeral_5m_input_tokens", (u.get("cache_creation_input_tokens") or 0) - h); i, o, r = u.get("input_tokens") or 0, u.get("output_tokens") or 0, u.get("cache_read_input_tokens") or 0; t = T[m]; x, y, z = next((v for k, v in PRICE.items() if str(m).startswith(k)), (0, 0, 0))
    for n, v in enumerate((1, i, o, r, h + s)): t[n] += v
    t[5] += (i * x + o * y + r * z + h * x * 2 + s * x * 1.25) / 1e6                             # keeping something for an hour costs twice the price of reading it, for five minutes 1.25 times
for m, t in T.items(): t[1] + t[2] and print(f"{m}: {t[0]} answers, new {t[1] / 1e6:.2f} M, written {t[2] / 1e6:.2f} M, read again {t[3] / 1e6:.1f} M, kept {t[4] / 1e6:.2f} M, ${t[5]:.2f}" + ("" if any(str(m).startswith(k) for k in PRICE) else " (price unknown: --price)"))
print(f"together {sum(sum(t[1:5]) for t in T.values()) / 1e6:.1f} M tokens, ${sum(t[5] for t in T.values()):.2f} at the prices of the API; with a subscription it is part of the plan")
