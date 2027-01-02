# Contributing to vector-skills

Thank you for contributing! Whether you are fixing an Expo SDK compatibility quirk, sharpening a NestJS rule, or adding a new skill or language module, please follow the repository conventions below.

## Repository layout

- `skills/<skill-name>/SKILL.md` — entrypoint instructions (≤ 500 lines) with YAML frontmatter (`name`, `description`).
- `skills/<skill-name>/references/` — modular deep-dive docs. Rule references (NestJS, project structure): `TL;DR → rules → anti-patterns → review checklist`. Workflow references: free form, each for one moment of the work, with a line of contents when longer than about 100 lines. `SKILL.md` names every reference file and says when to read it.
- `skills/<skill-name>/evals/evals.json` — substantive evaluation prompts with `must_include` or `must_match_regex` (and optional `must_not_include` / `must_not_match_regex`) assertions. The reference answer (`expected_output`) has to pass its own checks.
- `scripts/validate-skills.py` — repo-wide validator and shared-asset syncer.
- `scripts/bench.py` — compares answers written with a skill and without any, blind (see "Does a skill help?"). Its test is `tests/bench.test.mjs`.
- `tests/starter-scripts.test.mjs` — Node unit/integration tests for starter scripts, build guards, and repo signals.
- `tests/design-scripts.test.mjs`, `tests/native-parts.test.mjs`, `tests/flow-walk.test.mjs`, `tests/screen-measure.test.mjs`, `tests/expo-walk.test.mjs` — Node tests for the scripts of the two UI/UX skills. `UX_EXPO_WALK=58 node --test tests/expo-walk.test.mjs` walks a real app on that Expo SDK (about 1 GB from npm).
- `tests/media-scripts.test.mjs`, `tests/video-commands.test.mjs` — the same for the graphic, motion and video skills; the second one runs the commands of `references/ffmpeg.md` as they stand there. What needs a browser or ffmpeg is skipped on a machine without them.
- `tests/wrong-pictures.test.mjs` — no file and no finding may come from a picture that Chrome got wrong. It drives the scripts with `tests/busy-chrome.mjs`, a browser that gives wrong pictures on purpose, and says what several real ones at once handed out on this machine; with `CHROME_PATH`, `REAL_CHROME` and `WRONG=every:5` set, every other test can run on it too.
- `tests/video-maker.test.mjs` — the folder of a new film, which scenes a change makes old, and editing and checking on small films with planted faults.

## Authoring & compatibility rules

1. **Frontmatter limits:** Keep `name` identical to the skill folder name and keep `description` concise (≤ 980 characters so it stays safely within cross-tool 1,024-character limits). An unquoted description must not contain a colon followed by a space, or a space followed by `#`: that is broken YAML, and installers skip the skill without an error.
2. **Universal agent support:** Keep generated project instructions centered on `AGENTS.md` (with `CLAUDE.md` importing `@AGENTS.md`) and avoid macOS-only paths or personal machine paths in tracked files.
3. **Sync shared files:** People install one skill alone, so a file that several skills need is copied into each of them. Edit only the original:

   - in `skills/react-native-expo-app-builder/`: `evals/scripts/grade.py` (every skill), `with-upload-signing.js`, `bump-build.mjs`, `ios-launch-test.mjs`;
   - in `skills/ui-ux-audit/`: `scripts/contrast.mjs`, `scripts/lib/{browser,color,fontsource,measure,media,sheet}.mjs`, and in `references/`: `languages.md`, `native-android.md`, `native-ios.md`, `native-or-custom.md`, `native-parts.md`, `platform-rules.md`, `product-patterns.md`, `work-tools.md`. A skill that needs one of them has it at the same path.

   Then run:

   ```bash
   python3 scripts/validate-skills.py --sync
   ```

4. **Release hygiene:** Every tracked file ships to users (skills.sh, plugin installs, `npx github:`). Never commit backups, as files or folders (`*.bak`, `* copy`, `-old`, `.backup-<date>`), local agent settings (`.claude/`, `.conductor/`), eval run output (`evals/responses*.json`), skill-creator workspaces (`*-workspace/`), benchmark runs, logs, archives, `.env` files (only `.env.example`), signing keys, personal machine paths, or tokens. Keep backups outside the repository. `.gitignore` blocks them and `scripts/validate-skills.py` fails CI if one is tracked anyway.
5. **Adding a starter language module:** Copy `skills/react-native-expo-app-builder/assets/starter/modules/lang-my/` to `lang-<code>/` and set `"language": { "code": "<code>", "exportName": "<export>", "stringsExport": "<export>" }` in `module.json`. Both `create-app.mjs` and `add-module.mjs` discover and wire it automatically.

## Evals that mean something

- **Check the idea, not the wording.** One regular expression for one idea, with the ways in which different people would say it. Before you keep it, try it on two or three good answers that were written without knowing the check: most checks fail one of them at first.
- **Check the wrong action.** Every eval has at least one check that a careless answer fails. It must not fire on a good answer that warns against the same thing ("do not delete it yet"), nor on words that the request itself contains.
- **No check that only the skill can pass,** such as the name of a script or a file. It shows that the skill was opened, not that the answer is good.
- **The request is a message of a real person:** who they are, what is wrong now, the facts that are needed, sometimes a wrong assumption. Nothing in it hints at the answer.

## Does a skill help?

The fixed checks catch what must never be missing. Whether people are better off with the skill, only a comparison shows: the same requests, answered once with the skill and once without any, then judged by somebody who does not know which is which.

```bash
python3 scripts/bench.py prep ../bench <skill>    # material and TASKS.md, which says what each helper does
python3 scripts/bench.py blind ../bench <skill>   # after both answers are written
python3 scripts/bench.py score ../bench <skill>   # after the judges are done
```

- Start every helper fresh, and read afterwards which files it opened. If somebody without the skill has seen it, the run is worth nothing.
- `score.json` holds every request that was lost, with the reason. Write what it teaches into the skill as a general rule, not as an answer to that request.
- Then test again with **new** requests. The old ones have become training material.
- One run is one sample, and judges that are models share the taste of the model that wrote the answers. Say so beside the numbers: how many requests, how many judges, what kind.

## Before opening a PR

```bash
npm run check
```

Verify that:
- `python3 scripts/validate-skills.py` exits `0` (all skills, evals, scripts, links, manifests, `grade.py` self-tests, and shared-asset hashes pass).
- `npm test` (`node --test tests/*.test.mjs`) passes on all test cases.
- If you added or removed a skill directory, update the `skills` list in `.claude-plugin/plugin.json`, the table and the number of evals in `README.md`, and the description and keywords in the four plugin manifests, which have to be the same.

## Releasing

An installed plugin updates only when the version changes. A new skill that is merged without a new version reaches nobody who already has the plugin.

1. Set the same version in `package.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.cursor-plugin/plugin.json` and `.antigravity-plugin/plugin.json`.
2. Rename `[Unreleased]` in `CHANGELOG.md` to that version, with the date.
3. Run `npm run check`, open the pull request, and merge when all three `validate` jobs are green.
4. Tag the merge commit (`v<version>`) and publish a GitHub release with that part of the changelog.
