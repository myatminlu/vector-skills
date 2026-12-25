#!/usr/bin/env python3
"""Repository-wide validation & shared-asset sync for vector-skills.

Usage:
    python3 scripts/validate-skills.py          # validate all skills, evals, manifests, shared-file parity, and release hygiene
    python3 scripts/validate-skills.py --sync   # sync canonical shared scripts/assets, then validate
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = ROOT / "skills"
MAX_SKILL_LINES = 500
MAX_DESC_CHARS = 980  # hard buffer below the 1024-char cross-tool limit

CANONICAL_GRADE = SKILLS_DIR / "react-native-expo-app-builder" / "evals" / "scripts" / "grade.py"
SHARED_EXPO_FILES = [
    (
        SKILLS_DIR / "react-native-expo-app-builder" / "assets" / "starter" / "core" / "plugins" / "with-upload-signing.js",
        SKILLS_DIR / "app-store-play-store-submission" / "assets" / "expo" / "with-upload-signing.js",
    ),
    (
        SKILLS_DIR / "react-native-expo-app-builder" / "assets" / "starter" / "core" / "scripts" / "bump-build.mjs",
        SKILLS_DIR / "app-store-play-store-submission" / "assets" / "expo" / "bump-build.mjs",
    ),
    (
        SKILLS_DIR / "react-native-expo-app-builder" / "assets" / "starter" / "core" / "scripts" / "ios-launch-test.mjs",
        SKILLS_DIR / "app-store-play-store-submission" / "assets" / "expo" / "ios-launch-test.mjs",
    ),
]

# A skill is installed alone, so what several skills need is copied into each of them. These are the copies of the design
# and media skills: a file at the same path in another skill has to be the same file. Edit the one in ui-ux-audit.
SHARED_OWNER = SKILLS_DIR / "ui-ux-audit"
SHARED_SAME_PATH = [
    "scripts/contrast.mjs",
    "scripts/lib/browser.mjs",
    "scripts/lib/color.mjs",
    "scripts/lib/fontsource.mjs",
    "scripts/lib/measure.mjs",
    "scripts/lib/media.mjs",
    "scripts/lib/sheet.mjs",
    "references/languages.md",
    "references/native-android.md",
    "references/native-ios.md",
    "references/native-or-custom.md",
    "references/native-parts.md",
    "references/platform-rules.md",
    "references/product-patterns.md",
    "references/work-tools.md",
]

# In these older skills some reference answers do not pass their own checks yet. Widen the checks (a regex with the other
# spellings), then take the skill off the list. Do not add a word to the answer only to please the check.
ANSWERS_NOT_CHECKED = {
    "bug-fixing", "code-implementation", "code-quality-check", "codebase-audit", "decision-making", "nestjs-dev-guidelines",
    "react-native-expo-app-builder",
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def skill_dirs() -> list[Path]:
    return sorted(p for p in SKILLS_DIR.iterdir() if p.is_dir() and not p.name.startswith("."))


def plain_yaml_problem(val: str) -> str | None:
    """Why a one-line value breaks YAML, or None. Installers skip a skill with broken frontmatter and only print a warning."""
    if val[:1] in ("'", '"'):
        quote = val[0]
        body = val[1:-1].replace("''", "") if quote == "'" else re.sub(r"\\.", "", val[1:-1])
        return None if len(val) >= 2 and val[-1] == quote and quote not in body else "the quote at the start does not enclose the whole value"
    if val[:1] and val[0] in "[]{},&*#!|>%@`" or re.match(r"[-?:](\s|$)", val):
        return f"starts with {val[0]!r}"
    if ": " in val or val.endswith(":"):
        return "contains a colon followed by a space; use another word or a comma"
    if " #" in val:
        return "contains ' #', which starts a comment"
    return None


def parse_frontmatter(text: str) -> dict[str, str]:
    m = re.match(r"^---\r?\n(.*?)\r?\n---", text, re.DOTALL)
    if not m:
        raise ValueError("missing YAML frontmatter block")
    fm: dict[str, str] = {}
    lines = m.group(1).splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip() or line.lstrip().startswith("#"):
            i += 1
            continue
        km = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if not km:
            raise ValueError(f"unsupported frontmatter line: {line!r}")
        key, val = km.group(1), km.group(2).strip()
        if val in (">", ">-", "|", "|-"):
            block: list[str] = []
            i += 1
            while i < len(lines) and (lines[i].startswith("  ") or lines[i].strip() == ""):
                block.append(lines[i][2:] if lines[i].startswith("  ") else "")
                i += 1
            joined = " ".join(s.strip() for s in block if s.strip()) if val.startswith(">") else "\n".join(block).strip()
            fm[key] = joined
            continue
        problem = plain_yaml_problem(val)
        if problem:
            raise ValueError(f"{key} is not valid YAML: {problem}")
        if (val.startswith("'") and val.endswith("'") and len(val) >= 2):
            val = val[1:-1].replace("''", "'")
        elif (val.startswith('"') and val.endswith('"') and len(val) >= 2):
            val = val[1:-1].replace('\\"', '"')
        fm[key] = val
        i += 1
    return fm


def sync_shared() -> None:
    for sdir in skill_dirs():
        target = sdir / "evals" / "scripts" / "grade.py"
        if target != CANONICAL_GRADE:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(CANONICAL_GRADE, target)
    for src, dst in SHARED_EXPO_FILES:
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
    for src, dst in shared_copies():
        shutil.copy2(src, dst)


def shared_copies() -> list[tuple[Path, Path]]:
    return [(SHARED_OWNER / rel, sdir / rel) for rel in SHARED_SAME_PATH for sdir in skill_dirs() if sdir != SHARED_OWNER and (sdir / rel).is_file()]


def broken_paths(sdir: Path, text: str) -> list[str]:
    """Backticked files of the skill that do not exist. A line may also name a file of the starter app or of another skill."""
    broken = []
    for line in text.splitlines():
        for match in re.finditer(r"`((?:references|scripts|assets|evals)/[^`\s]+)", line):
            rel = match.group(1).rstrip(".,;:")
            if "<" in rel or "*" in rel:
                continue
            places = [sdir, sdir / "assets" / "starter" / "core"] + [other for other in skill_dirs() if other != sdir and other.name in line]
            if not any((place / rel).exists() for place in places):
                broken.append(rel)
    return broken


def validate_skill(sdir: Path, errors: list[str]) -> int:
    name = sdir.name
    skill_md = sdir / "SKILL.md"
    if not skill_md.is_file():
        errors.append(f"{name}: missing SKILL.md")
        return 0

    text = skill_md.read_text(encoding="utf-8")
    line_count = len(text.splitlines())
    if line_count > MAX_SKILL_LINES:
        errors.append(f"{name}: SKILL.md has {line_count} lines (max {MAX_SKILL_LINES})")

    try:
        fm = parse_frontmatter(text)
    except ValueError as exc:
        errors.append(f"{name}: invalid frontmatter ({exc})")
        fm = {}

    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name) or len(name) > 64:
        errors.append(f"{name}: a skill folder has lower-case words joined by single hyphens, at most 64 characters")
    if fm.get("name") != name:
        errors.append(f"{name}: frontmatter name {fm.get('name')!r} != folder {name!r}")
    desc = fm.get("description", "")
    if not desc:
        errors.append(f"{name}: missing frontmatter description")
    elif len(desc) > MAX_DESC_CHARS:
        errors.append(f"{name}: description is {len(desc)} chars (max {MAX_DESC_CHARS})")

    for doc in [skill_md, *sorted((sdir / "references").glob("*.md"))]:
        for rel in broken_paths(sdir, doc.read_text(encoding="utf-8")):
            errors.append(f"{name}: broken path reference in {doc.relative_to(sdir).as_posix()} -> {rel}")
    for doc in sorted((sdir / "references").glob("*.md")):
        if doc.name not in text:
            errors.append(f"{name}: SKILL.md never mentions references/{doc.name}, so no agent will read it")

    evals_path = sdir / "evals" / "evals.json"
    if not evals_path.is_file():
        errors.append(f"{name}: missing evals/evals.json")
        return 0

    try:
        edata = json.loads(evals_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append(f"{name}: invalid evals/evals.json ({exc})")
        return 0

    if edata.get("skill_name") != name:
        errors.append(f"{name}: evals.json skill_name {edata.get('skill_name')!r} != {name!r}")

    evals = edata.get("evals")
    if not isinstance(evals, list) or not evals:
        errors.append(f"{name}: evals.json must contain a non-empty evals list")
        return 0

    seen_ids: set[int] = set()
    for idx, ev in enumerate(evals):
        eid = ev.get("id")
        if not isinstance(eid, int) or eid in seen_ids:
            errors.append(f"{name}: eval[{idx}] has duplicate or non-int id {eid!r}")
        else:
            seen_ids.add(eid)
        for req in ("prompt", "expected_output"):
            if not isinstance(ev.get(req), str) or not ev[req].strip():
                errors.append(f"{name}: eval {eid} missing non-empty {req}")
        if not ev.get("must_include") and not ev.get("must_match_regex"):
            errors.append(f"{name}: eval {eid} needs a must_include or must_match_regex list")
        for key in ("must_include", "must_not_include", "must_match_regex", "must_not_match_regex"):
            val = ev.get(key, [])
            if not isinstance(val, list) or any(not isinstance(x, str) or not x.strip() for x in val):
                errors.append(f"{name}: eval {eid} {key} must be a list of non-empty strings")
                continue
            for pat in val if key.endswith("regex") else []:
                try:
                    re.compile(pat, re.IGNORECASE)
                except re.error as exc:
                    errors.append(f"{name}: eval {eid} invalid regex {pat!r}: {exc}")
    if name not in ANSWERS_NOT_CHECKED:
        answers = json.dumps([{"id": ev.get("id"), "response": ev.get("expected_output", "")} for ev in evals])
        graded = subprocess.run([sys.executable, str(CANONICAL_GRADE), "-", "--quiet", "--evals", str(evals_path)], input=answers, text=True, capture_output=True, encoding="utf-8")
        errors.extend(f"{name}: reference answer does not pass its own check: {line}" for line in graded.stdout.splitlines() if line.startswith("FAIL"))
    return len(evals)


def validate_shared_parity(errors: list[str]) -> None:
    grade_hashes = {sdir.name: sha256(sdir / "evals" / "scripts" / "grade.py") for sdir in skill_dirs() if (sdir / "evals" / "scripts" / "grade.py").is_file()}
    if len(grade_hashes) != len(skill_dirs()):
        errors.append("missing grade.py in one or more skills")
    elif len(set(grade_hashes.values())) > 1:
        errors.append(f"grade.py drifted across skills (run `python3 scripts/validate-skills.py --sync`): {grade_hashes}")

    for src, dst in SHARED_EXPO_FILES:
        if not src.is_file() or not dst.is_file():
            errors.append(f"missing shared Expo asset: {src} or {dst}")
        elif sha256(src) != sha256(dst):
            errors.append(f"shared Expo asset drifted ({src.name}); run `python3 scripts/validate-skills.py --sync`")

    for src, dst in shared_copies():
        if sha256(src) != sha256(dst):
            errors.append(f"{dst.relative_to(ROOT).as_posix()} differs from {src.relative_to(ROOT).as_posix()}; edit that one and run `python3 scripts/validate-skills.py --sync`")


def validate_scripts(errors: list[str]) -> int:
    """Every script of a skill parses, and imports only files that are installed with it."""
    scripts = sorted(p for sdir in skill_dirs() for p in sdir.rglob("*") if p.suffix in (".py", ".mjs", ".js", ".cjs") and p.is_file() and "node_modules" not in p.parts)
    node = shutil.which("node")

    def check(path: Path) -> list[str]:
        rel = path.relative_to(ROOT).as_posix()
        if path.suffix == ".py":
            try:
                ast.parse(path.read_text(encoding="utf-8"), rel)
            except SyntaxError as exc:
                return [f"{rel}: {exc}"]
            return []
        found = []
        if node:
            run = subprocess.run([node, "--check", str(path)], capture_output=True, text=True, encoding="utf-8")
            if run.returncode:
                found.append(f"{rel}: {next((line for line in run.stderr.splitlines() if 'Error' in line), run.stderr[:200])}")
        folder = next(parent for parent in path.parents if parent.parent == SKILLS_DIR)
        if path.suffix == ".mjs":
            code = re.sub(r"(?m)^\s*(?://|/?\*).*$", "", path.read_text(encoding="utf-8"))  # without lines of comment, which may show an import
            for target in re.findall(r"""(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}/[^'"$]+)['"]""", code):
                resolved = (path.parent / target).resolve()
                if folder not in resolved.parents:
                    found.append(f"{rel}: imports {target} from outside the skill, which is missing when the skill is installed alone")
                elif not resolved.is_file() and "assets/starter" not in rel:
                    found.append(f"{rel}: imports {target}, which does not exist")
        return found

    with ThreadPoolExecutor(8) as pool:
        for found in pool.map(check, scripts):
            errors.extend(found)
    if not node:
        errors.append("node was not found, so the scripts could not be checked")
    return len(scripts)


def validate_links(errors: list[str]) -> None:
    """Relative Markdown links lead to a file, in the skills and in the documents at the root."""
    for doc in [*sorted(ROOT.glob("*.md")), *(p for sdir in skill_dirs() for p in sorted(sdir.rglob("*.md")) if "node_modules" not in p.parts)]:
        text = re.sub(r"```.*?```|`[^`\n]*`", "", doc.read_text(encoding="utf-8"), flags=re.DOTALL)
        for target in re.findall(r"\]\(([^)\s#]+)(?:#[^)\s]*)?\)", text):
            if re.match(r"[a-z]+:", target, re.IGNORECASE) or "<" in target:
                continue
            if not (doc.parent / target).exists():
                errors.append(f"{doc.relative_to(ROOT).as_posix()}: broken link -> {target}")


def validate_readme(errors: list[str], total_evals: int) -> None:
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    names = [s.name for s in skill_dirs()]
    for name in names:
        if not re.search(rf"^\| \[`{re.escape(name)}`\]\(\./skills/{re.escape(name)}/\) \|", text, re.MULTILINE):
            errors.append(f"README.md has no table row for {name}")
    counts = re.search(r"\*\*(\d+) built-in evals\*\* across all (\d+) skills", text)
    if not counts or (int(counts[1]), int(counts[2])) != (total_evals, len(names)):
        errors.append(f"README.md must say '**{total_evals} built-in evals** across all {len(names)} skills', it says {counts and counts[0]!r}")


def self_test_frontmatter(errors: list[str]) -> None:
    must_fail = ["Not for: greenfield", "ends with a colon:", "a list #1", "[draft] audit", "'half quoted", '"quoted" and more', "- item", "@home", "'it's'"]
    must_pass = ["Audit a page, app or flow (also at 10:30)", '"Not for: greenfield"', "'it''s fine: yes'", "https://example.com is fine", "C#1 is fine", "-webkit prefix"]
    for value in must_fail:
        if not plain_yaml_problem(value):
            errors.append(f"frontmatter self-test: {value!r} should be refused")
    for value in must_pass:
        if plain_yaml_problem(value):
            errors.append(f"frontmatter self-test: {value!r} should pass, got {plain_yaml_problem(value)}")


def self_test_grade_py(errors: list[str]) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        evals_file = tmp_path / "evals.json"
        evals_file.write_text(json.dumps({
            "skill_name": "selftest",
            "evals": [
                {
                    "id": 1,
                    "prompt": "p1",
                    "expected_output": "e1",
                    "must_include": ["root cause", "boundary"],
                    "must_not_include": ["ignore error"],
                    "must_match_regex": [r"\.(?:ts|py|js):\d+"],
                    "must_not_match_regex": [r"rewrit\w+ everything"],
                }
            ],
        }), encoding="utf-8")

        def run_grade(payload: list[dict]) -> subprocess.CompletedProcess[str]:
            return subprocess.run(
                [sys.executable, str(CANONICAL_GRADE), "-", "--evals", str(evals_file)],
                input=json.dumps(payload),
                text=True,
                capture_output=True,
            )

        ok = run_grade([{"id": 1, "response": "Root cause at the boundary (app.ts:42)."}])
        if ok.returncode != 0:
            errors.append(f"grade.py self-test pass case failed: {ok.stdout} {ok.stderr}")

        miss = run_grade([{"id": 1, "response": "Root cause only (app.ts:42)."}])
        if miss.returncode == 0 or "missing:" not in miss.stdout:
            errors.append(f"grade.py self-test missing-token case failed: {miss.stdout}")

        forbid = run_grade([{"id": 1, "response": "Root cause at boundary (app.ts:42); ignore error."}])
        if forbid.returncode == 0 or "forbidden:" not in forbid.stdout:
            errors.append(f"grade.py self-test must_not_include case failed: {forbid.stdout}")

        forbid_rx = run_grade([{"id": 1, "response": "Root cause at boundary (app.ts:42), so I am rewriting everything."}])
        if forbid_rx.returncode == 0 or "forbidden:" not in forbid_rx.stdout:
            errors.append(f"grade.py self-test must_not_match_regex case failed: {forbid_rx.stdout}")

        bad_rx = run_grade([{"id": 1, "response": "Root cause at boundary without line ref."}])
        if bad_rx.returncode == 0 or "missing:" not in bad_rx.stdout:
            errors.append(f"grade.py self-test must_match_regex case failed: {bad_rx.stdout}")


# Everything git tracks ships to users: skills.sh copies the skill folders, plugin installs clone the
# repository and `npx github:` packs it. So backups, run output, local data and secrets must never be
# tracked. .gitignore keeps them out of `git add`; this check catches what gets past it (`git add -f`).
MAX_TRACKED_BYTES = 1024 * 1024
# Checked against every part of the path, so a backup folder is caught as well as a backup file:
# `name.backup-20260425-011316/`, `name-old/`, `name copy/`, `rules-old.md`, `notes.md.bak`,
# but not `backup-strategy.md` or `migrating-from-old-api.md`.
NOT_FOR_RELEASE_NAMES = [
    (re.compile(r"^(\.DS_Store|Thumbs\.db|desktop\.ini)$"), "OS leftover"),
    (re.compile(r"(\.(bak|backup|orig|rej|tmp|swp|swo)|~)$", re.IGNORECASE), "backup or editor leftover"),
    (re.compile(r"[._ -](backup|bak|old|orig)([._ -]?\d[\d._-]*)?(\.[A-Za-z0-9]+)*$", re.IGNORECASE), "backup copy"),
    (re.compile(r"( copy( \d+)?| \(\d+\))(\.[A-Za-z0-9]+)*$", re.IGNORECASE), "duplicate copy"),
]
NOT_FOR_RELEASE_PATHS = [
    (re.compile(r"^\.(claude|conductor)/"), "local agent settings"),
    (re.compile(r"(^|/)\.env(\.(?!example$)[^/]+)?$"), "local env file (only .env.example is tracked)"),
    (re.compile(r"\.(pem|key|p8|p12|pfx|jks|keystore|mobileprovision)$", re.IGNORECASE), "key or certificate"),
    (re.compile(r"(^|/)(id_rsa|id_ecdsa|id_ed25519)(\.pub)?$"), "SSH key"),
    (re.compile(r"(^|/)(google-services\.json|GoogleService-Info\.plist)$"), "app keys file"),
    (re.compile(r"(^|/)(node_modules|__pycache__|coverage|benchmarks|\.context|\.idea|\.vscode)/"), "local or generated folder"),
    (re.compile(r"(^|/)[^/]+-workspace/"), "skill run workspace"),
    (re.compile(r"(^|/)evals/responses[^/]*\.json$|^responses[^/]*\.json$"), "recorded eval run"),
    (re.compile(r"\.(log|pyc|zip|tgz|tar|gz|7z|rar|skill)$", re.IGNORECASE), "log, cache or archive"),
]
NOT_FOR_RELEASE_CONTENT = [
    (re.compile(r"(/Users/|/home/)(?!(you|me|user|username|runner|node|ubuntu|ec2-user|app|<[^>/]*>|\$\w+)/)[A-Za-z0-9._-]+/"), "personal machine path"),
    (re.compile(r"[A-Za-z]:\\{1,2}Users\\{1,2}(?!(you|user|username|Public|<[^>\\]*>)\\)[A-Za-z0-9._-]+\\"), "personal machine path"),
    (re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY"), "private key"),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{40,}"), "GitHub token"),
    (re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}"), "API secret key"),
    (re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"), "AWS access key"),
    (re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"), "Slack token"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"), "Google API key"),
]


def release_problems(rel: str, data: bytes) -> list[str]:
    """Why a tracked file must not ship, or [] when it may. `rel` is the repo-relative POSIX path."""
    found = [why for part in rel.split("/") for rx, why in NOT_FOR_RELEASE_NAMES if rx.search(part)]
    found += [why for rx, why in NOT_FOR_RELEASE_PATHS if rx.search(rel)]
    if len(data) > MAX_TRACKED_BYTES:
        found.append(f"larger than {MAX_TRACKED_BYTES // 1024} KB")
    elif b"\0" not in data:  # text only; binary assets are covered by name and size
        text = data.decode("utf-8", errors="replace")
        found += [why for rx, why in NOT_FOR_RELEASE_CONTENT if rx.search(text)]
    return found


def validate_release_hygiene(errors: list[str]) -> int:
    try:
        listed = subprocess.run(["git", "-C", str(ROOT), "ls-files", "-z"], capture_output=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError) as exc:
        errors.append(f"release hygiene: cannot list tracked files with git ({exc})")
        return 0
    tracked = [rel for rel in listed.decode("utf-8").split("\0") if rel]
    for rel in tracked:
        path = ROOT / rel
        if not path.is_file():
            continue  # deleted in the working tree; `git status` shows it
        problems = list(dict.fromkeys(release_problems(rel, path.read_bytes())))
        if problems:
            errors.append(f"not for release: {rel} ({', '.join(problems)}); untrack it with `git rm --cached` and keep it outside the repository")
    return len(tracked)


def self_test_release_hygiene(errors: list[str]) -> None:
    # Fake secrets and paths are split so this file never matches its own content patterns.
    must_block = {
        "notes.md.bak": b"x",
        "skills/a/SKILL copy.md": b"x",
        "skills/a/references/rules-old.md": b"x",
        "skills/nestjs-dev-guidelines.backup-20260425-011316/SKILL.md": b"x",
        "skills/foo-old/SKILL.md": b"x",
        "skills/foo copy/SKILL.md": b"x",
        "skills/foo copy 2/SKILL.md": b"x",
        "skills/foo (1)/SKILL.md": b"x",
        "skills/foo.bak/references/a.md": b"x",
        ".claude/settings.local.json": b"{}",
        ".conductor/settings.local.toml": b"x",
        ".env.local": b"x",
        "skills/a/assets/upload.keystore": b"x",
        "benchmarks/run.json": b"x",
        "skills/a/evals/responses.json": b"[]",
        "a-workspace/trigger-evals.json": b"{}",
        "docs/path.md": ("see /Us" + "ers/alice/project").encode(),
        "docs/win.md": ("C:" + "\\Users\\alice\\project").encode(),
        "docs/token.md": ("gh" + "p_" + "a" * 36).encode(),
        "docs/key.md": ("-----BEGIN " + "PRIVATE KEY-----").encode(),
        "big.json": b"x" * (MAX_TRACKED_BYTES + 1),
    }
    must_pass = {
        "skills/a/SKILL.md": b"Install to /Users/you/skills or /home/<user>/skills.",
        "skills/a/assets/starter/core/.env.example": b"EXPO_PUBLIC_API_URL=http://localhost:4010",
        "skills/a/references/backup-strategy.md": b"Back up the database nightly.",
        "skills/a/references/database-backup-and-restore.md": b"x",
        "skills/a/references/migrating-from-old-api.md": b"x",
        "skills/a/assets/starter/core/.maestro/flows/login.yaml": b"x",
        "skills/a/evals/evals.json": b"{}",
        "skills/a/assets/mock/responses.json": b"[]",
        "skills/a/assets/icon.png": b"\x89PNG\0" + b"/Us" b"ers/alice/",
    }
    for rel, data in must_block.items():
        if not release_problems(rel, data):
            errors.append(f"release hygiene self-test: {rel} should be blocked")
    for rel, data in must_pass.items():
        found = release_problems(rel, data)
        if found:
            errors.append(f"release hygiene self-test: {rel} should pass, got {found}")


def validate_manifests(errors: list[str]) -> None:
    manifest_paths = [
        ROOT / "package.json",
        ROOT / ".claude-plugin" / "plugin.json",
        ROOT / ".claude-plugin" / "marketplace.json",
        ROOT / ".antigravity-plugin" / "plugin.json",
        ROOT / ".cursor-plugin" / "plugin.json",
    ]
    versions: dict[str, str] = {}
    listed_as: dict[str, tuple[str, str]] = {}
    actual_skills = {s.name for s in skill_dirs()}

    for mp in manifest_paths:
        if not mp.is_file():
            errors.append(f"missing manifest: {mp.relative_to(ROOT)}")
            continue
        try:
            data = json.loads(mp.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"invalid JSON in {mp.relative_to(ROOT)}: {exc}")
            continue

        # The same on Windows, where a path has backslashes.
        rel = mp.relative_to(ROOT).as_posix()
        if rel == ".claude-plugin/marketplace.json":
            plugins = data.get("plugins", [])
            if not plugins or "version" not in plugins[0]:
                errors.append("marketplace.json missing plugins[0].version")
            else:
                versions[rel] = plugins[0]["version"]
                listed_as[rel] = (plugins[0].get("description", ""), ", ".join(plugins[0].get("keywords", [])))
        else:
            if "version" not in data:
                errors.append(f"{rel} missing version")
            else:
                versions[rel] = data["version"]
                if rel != "package.json":
                    listed_as[rel] = (data.get("description", ""), ", ".join(data.get("keywords", [])))

        if rel == ".claude-plugin/plugin.json":
            declared = {Path(p).name for p in data.get("skills", [])}
            if declared != actual_skills:
                errors.append(f".claude-plugin/plugin.json skills mismatch: declared={sorted(declared)} actual={sorted(actual_skills)}")
            for p in data.get("skills", []):
                if not (ROOT / p / "SKILL.md").is_file():
                    errors.append(f".claude-plugin/plugin.json broken skill path: {p}")

    newest = re.search(r"^## \[(\d+\.\d+\.\d+)\]", (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), re.MULTILINE)
    versions["CHANGELOG.md"] = newest[1] if newest else "none"
    if len(set(versions.values())) > 1:
        errors.append(f"versions do not match (installed plugins update only when the version changes): {versions}")
    for which, label in enumerate(("description", "keywords")):
        if len({entry[which] for entry in listed_as.values()}) > 1:
            errors.append(f"plugin manifests have different {label}: {sorted(listed_as)}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--sync", action="store_true", help="Copy canonical shared files before validating")
    args = ap.parse_args()

    if args.sync:
        sync_shared()

    errors: list[str] = []
    sdirs = skill_dirs()
    total_evals = sum(validate_skill(s, errors) for s in sdirs)
    validate_shared_parity(errors)
    scripts = validate_scripts(errors)
    validate_links(errors)
    validate_readme(errors, total_evals)
    self_test_frontmatter(errors)
    self_test_grade_py(errors)
    validate_manifests(errors)
    self_test_release_hygiene(errors)
    tracked = validate_release_hygiene(errors)

    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    print(f"OK: {len(sdirs)} skills, {total_evals} evals, 5 manifests, {scripts} scripts, self-tests, shared-file parity, and release hygiene ({tracked} tracked files) passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
