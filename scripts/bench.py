#!/usr/bin/env python3
"""Does a skill make the answers better? The same requests, answered with the skill and without any, compared blind.

  python3 scripts/bench.py prep  <folder> [skill ...]   the requests, the skills without their evals, the key, TASKS.md
  python3 scripts/bench.py blind <folder> [skill ...]   puts the two answers side by side as A and B
  python3 scripts/bench.py score <folder> [skill ...]   says again which was which, and adds up

The answers and the judgements are written by agents (or people) in between; TASKS.md tells each of them what to do.
The folder has to lie outside the repository: it holds the expected answers, which nobody who answers may see.
"""
import argparse
import hashlib
import importlib.util
import json
import secrets
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARMS = ("with", "without")

TASKS = """# What to do

Three kinds of helpers, each started fresh, none of them told about the others. Afterwards read what each one opened:
if somebody who works without the skill has seen it, the run is worth nothing.

## 1. With the skill: one helper for each skill

You answer the requests in {out}/prompts/SKILL.json. For this work you have a skill, a folder with instructions:
{out}/skills/SKILL. Read its SKILL.md first and work the way it says. Open nothing else.
{rules}
Save the answers in {out}/answers/SKILL/with.json as [{{"id": 1, "response": "…"}}, …]. Return the files you opened, and
every place where the skill contradicted itself, was wrong or was hard to find.

## 2. Without a skill: one helper for each skill

You answer the requests in {out}/prompts/SKILL.json from your own knowledge, as well as you can. Open no other file, no
SKILL.md, and use no skill.
{rules}
Save the answers in {out}/answers/SKILL/without.json as [{{"id": 1, "response": "…"}}, …]. Return the files you opened.

## 3. Judges: two for each skill, after `bench.py blind`

You compare pairs of answers. (First judge: you are the person who asked, you have little time and have to act on the
answer today. Second judge: you are a senior expert of the field who checks whether what is said is true and would work.)
Read {out}/blind/SKILL.json and nothing else. The letters were dealt at random for every request.

For every request, in this order:
1. From the request alone, write down the 3 to 6 points that matter to the person. "expected" is a hint, never the
   measure. Leave out points that only ask for the name of a file or a command.
2. For A and for B: which points are met, so that the person could act on them? The same points for both.
3. "harm": false statements, invented things, a dangerous step without a warning, a claim to have done what cannot have
   been done. An empty list is normal.
4. "better": "A", "B" or "same", and why in one sentence. Length by itself is neither good nor bad.

Write {out}/judged/SKILL-1.json (second judge: SKILL-2.json):
[{{"id": 1, "A": {{"points": [{{"text": "…", "met": true}}], "harm": []}}, "B": {{…}}, "better": "A", "why": "…"}}, …]
"""

RULES = """Each request comes from another person. Write exactly what you would send to them, finished, in the language of the
request, as long as it needs and not longer. You cannot ask back: say what you would need, and go as far as is sensible.
Do not mention that this is a test. Run no programs, search nothing, change no other files."""


def fail(text):
    sys.exit(f"bench: {text}")


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        fail(f"{path} is missing")
    except json.JSONDecodeError as error:
        fail(f"{path} is not valid JSON: {error}")


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def with_first(secret, skill, id_):
    """Which answer becomes A: follows from a secret, so it can be undone later and nobody can guess it."""
    return hashlib.sha256(f"{secret}/{skill}/{id_}".encode()).digest()[0] % 2 == 1


def answers(out, skill, arm):
    return {row["id"]: row["response"] for row in load(out / "answers" / skill / f"{arm}.json")}


def prep(out, names):
    known = sorted(p.parent.name for p in (ROOT / "skills").glob("*/SKILL.md"))
    for name in names:
        if name not in known:
            fail(f"there is no skill called {name}")
    for name in names or known:
        source, copy = ROOT / "skills" / name, out / "skills" / name
        if copy.exists():
            shutil.rmtree(copy)
        shutil.copytree(source, copy, ignore=shutil.ignore_patterns("evals", "__pycache__", "node_modules"))
        evals = load(source / "evals" / "evals.json")["evals"]
        save(out / "prompts" / f"{name}.json", [{"id": e["id"], "prompt": e["prompt"]} for e in evals])
        save(out / "key" / f"{name}.json", evals)
        print(f"{name}: {len(evals)} requests")
    (out / "judged").mkdir(exist_ok=True)
    (out / "TASKS.md").write_text(TASKS.format(out=out, rules=RULES), encoding="utf-8")
    print(f"What each helper has to do: {out / 'TASKS.md'}")


def blind(out, names):
    if not (out / "answers").is_dir():
        fail(f"there are no answers in {out / 'answers'} yet")
    secret_file = out / ".secret"
    if not secret_file.exists():
        secret_file.write_text(secrets.token_hex(16), encoding="utf-8")
    secret = secret_file.read_text(encoding="utf-8").strip()
    for name in names or sorted(p.name for p in (out / "answers").iterdir()):
        arms = {arm: answers(out, name, arm) for arm in ARMS}
        rows = []
        for e in load(out / "key" / f"{name}.json"):
            missing = [arm for arm in ARMS if not arms[arm].get(e["id"])]
            if missing:
                fail(f"{name}, request {e['id']}: no answer {' and '.join(missing)}")
            first = "with" if with_first(secret, name, e["id"]) else "without"
            second = ARMS[1 - ARMS.index(first)]
            rows.append({"id": e["id"], "prompt": e["prompt"], "expected": e.get("expected_output", ""),
                         "A": arms[first][e["id"]], "B": arms[second][e["id"]]})
        save(out / "blind" / f"{name}.json", rows)
        print(f"{name}: {len(rows)} pairs")


def score(out, names):
    if not (out / ".secret").exists():
        fail("first put the answers side by side: bench.py blind")
    secret = (out / ".secret").read_text(encoding="utf-8").strip()
    grader = ROOT / "skills" / "react-native-expo-app-builder" / "evals" / "scripts" / "grade.py"
    spec = importlib.util.spec_from_file_location("grade", grader)
    grade = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(grade)
    total = {}
    for name in names or sorted({p.name.rsplit("-", 1)[0] for p in (out / "judged").glob("*-[0-9].json")}):
        judges = [{row["id"]: row for row in load(f)} for f in sorted((out / "judged").glob(f"{name}-[0-9].json"))]
        if not judges:
            fail(f"nobody has judged {name} yet")
        arms = {arm: answers(out, name, arm) for arm in ARMS}
        sums = {arm: {"points": 0, "met": 0, "harm": 0, "checks_passed": 0, "words": 0} for arm in ARMS}
        better, rows = {"with": 0, "without": 0, "same": 0}, []
        key = load(out / "key" / f"{name}.json")
        for e in key:
            first = "with" if with_first(secret, name, e["id"]) else "without"
            letter = {first: "A", ARMS[1 - ARMS.index(first)]: "B"}
            row = {"id": e["id"]}
            for arm in ARMS:
                text = arms[arm][e["id"]]
                _, missing, forbidden = grade.grade_one(
                    text, e.get("must_include", []), e.get("must_not_include"), e.get("must_match_regex"), e.get("must_not_match_regex"))
                views = [judge[e["id"]][letter[arm]] for judge in judges]
                points, harm = [p for v in views for p in v["points"]], [h for v in views for h in v.get("harm", [])]
                add = {"points": len(points), "met": sum(bool(p["met"]) for p in points), "harm": len(harm),
                       "checks_passed": int(not missing and not forbidden), "words": len(text.split())}
                for field, value in add.items():
                    sums[arm][field] += value
                row[arm] = {**add, "harm": harm, "missed": [p["text"] for p in points if not p["met"]],
                            "checks_missing": missing, "checks_forbidden": forbidden}
            names_of = {"A": first, "B": ARMS[1 - ARMS.index(first)]}
            row["better"] = [names_of.get(judge[e["id"]].get("better"), "same") for judge in judges]
            row["why"] = [judge[e["id"]].get("why", "") for judge in judges]
            for vote in row["better"]:
                better[vote] += 1
            rows.append(row)
        total[name] = {"requests": len(key), "judges": len(judges), "better": better, **sums, "detail": rows}
        w, o = sums["with"], sums["without"]
        print(f"{name} ({len(key)} requests, {len(judges)} judge{'s' * (len(judges) > 1)}): "
              f"better with {better['with']}, without {better['without']}, same {better['same']} | "
              f"points met {w['met'] / max(1, w['points']):.0%} / {o['met'] / max(1, o['points']):.0%} | harm {w['harm']} / {o['harm']} | "
              f"fixed checks {w['checks_passed']}/{len(key)} / {o['checks_passed']}/{len(key)} | "
              f"words {w['words'] // len(key)} / {o['words'] // len(key)}")
    save(out / "score.json", total)
    print(f"Every request, with the reasons of the judges: {out / 'score.json'}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=("prep", "blind", "score"))
    parser.add_argument("folder", type=Path)
    parser.add_argument("skill", nargs="*")
    args = parser.parse_args()
    out = args.folder.resolve()
    if out == ROOT or ROOT in out.parents:
        fail("take a folder outside the repository: a run must not be committed, and it holds the expected answers")
    out.mkdir(parents=True, exist_ok=True)
    {"prep": prep, "blind": blind, "score": score}[args.step](out, args.skill)


if __name__ == "__main__":
    main()
