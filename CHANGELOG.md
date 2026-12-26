# Changelog

All notable changes to `vector-skills` will be documented in this file.

## [1.3.0] - 2026-12-26

### Added
- `video-maker` skill: a whole video on a subject from nothing, for people who have nothing filmed. Facts with sources, script, voice-over (Gemini, Edge or an own recording, also in Burmese), scenes with free footage, real photographs or in 3D, words that follow the voice, music and effects made by program, cover, subtitles, description and credits. With 12 evals.
  - It asks first how long the film shall be and recommends a length for the subject and the place. `new_film.py` does not begin without one, and `film.py time` and `check` compare the film with it.
  - `film.py` has one command for each step and `all` for the rest. Scenes are drawn in pieces of one second: after a crash the same command goes on, and a change draws again only what it touches.
  - `find.py` looks for free footage and photographs (Mixkit, Wikimedia Commons, Openverse, NASA), shows them on one sheet, takes only licences that also allow advertising and changes, and writes the credit down by itself.
  - Before a film counts as finished, programs look for words that lie on the subject, on each other or under the buttons of an app, for pale words, black or odd pictures, a picture of another shot left over between two cuts, dangerous flashes, wrong loudness, subtitles too fast to read, chapters that YouTube would ignore, and pictures without a known licence.
  - `references/release.md`: what each kind of film needs (product, advertisement, how-to, children, a class, a farewell, a screen in a shop and others), what each platform and app store wants, and the standards with their sources.
  - `edit.py` cuts, tightens, mends, reframes, joins and captions footage where `video-editing` is not installed, makes a film that a screen can play round and round (`loop`), measures and corrects colours that were turned into video with the wrong rule (`color`), `video_check.py` judges any finished video, `tokens.py` tells what a job has cost.
- `tests/video-maker.test.mjs`: the folder of a new film, which scenes a change makes old, chapters and subtitles, licences of free footage, loops, colours, and editing and checking on small films with planted faults.

### Changed
- `video-editing` and `motion-design` send narrated films made from nothing to `video-maker`.

## [1.2.0] - 2026-12-25

### Added
- `ui-ux-designer` skill: from an idea or an existing product to a brief, user flows, a screen list with every state, a clickable HTML prototype, colour and type tokens (CSS, Tailwind 4, React Native, Figma) and a developer hand-off. For apps it decides between native, mixed and own design, and draws iPhone (Liquid Glass) and Android (Material 3) from one source. `prototype.mjs check` walks every flow by pressing, by keyboard and back, and counts presses, characters and seconds. Scripts: `prototype.mjs`, `tokens.mjs`, `fonts.mjs`, `contrast.mjs`. With 14 evals.
  - `bundle` makes one file to send. On a wide window a guide stands beside the product: it leads a client through each flow step by step, points at what to press and fills in the fields for them. A phone gets the product alone.
  - `parts` says what each thing on a screen is called in SwiftUI, UIKit, Compose, Flutter or Expo, which SF Symbol and Material Symbol stands for each icon, and what the few own parts still owe a screen reader.
  - `texts` writes every sentence into a table for translators and takes the filled table back. `tests` writes the walked flows for Maestro or Playwright. `tokens.mjs build --rn` writes a `theme.ts` with the colours that the design really draws on each system.
  - `check` looks at every state on both systems, light and dark, in a small window, on a tablet and with text at 200 %. It measures contrast where words can be seen (a sheet is scrolled on for it), and names what a message covers, what is torn or cut away between the usual widths, and a form that loses the focus while somebody types.
- `ui-ux-audit` skill: UX and UI audits of websites, web apps and mobile apps, from walking real tasks to a report split for UI/UX, front-end and back-end, or to two papers from the same findings: one for those who decide, without a word of code, and a worklist for those who build. Scripts: `page-audit.mjs` (contrast on real pixels, names, targets, focus, and what has no room between 320 and 1440 px: scrolling sideways, cut away by a frame, sticking out of its box, a word torn in two), `flow-walk.mjs` (whole tasks on a running site, also pressed twice, with a lost answer and with failing requests), `failure-states.mjs`, `native-parts.mjs` (from the source of an app: which parts come from the system, what the drawn ones still owe, what the stores ask for, and what sign-in, push and the home line need on each system), `screen-measure.mjs` (sizes in a screenshot, compared with the system's), `expo-walk.mjs` (walks the real pages of an Expo app without a phone, as iPhone and as Android, against a server of your own: what two presses send, what stands there when the answer is lost), `app-tree-audit.mjs`, `walkthrough.mjs` (screen recordings), `report.mjs`, `contrast.mjs`. Page 1 of the report answers the questions that were asked, says until when the owner has to decide, and shows whether a date can be met. Its dates, commas, line heights and margins follow the language of the reader, from Burmese to Arabic. With 14 evals.
- Both share 127 numbered product rules (`product-patterns.md`, `work-tools.md`), four references about native design (`native-or-custom.md`, `native-ios.md`, `native-android.md`, `native-parts.md`), platform sizes and habits, and measured line heights for Burmese, Khmer, Lao, Thai, Devanagari, Bengali, Arabic, Urdu and Tibetan. Chrome tears Burmese syllables apart at the end of a line: `page-audit.mjs` finds them, the prototype kit prevents them.
- Ten measurable signs of a machine-made look (coloured stripes at one side of a box, gradient text, tinted pills, icon tiles, cards in cards and others): the prototype check points at them, and the audit report is built without them.
- `graphic-design` skill: still artwork from the brief to checked files, built in HTML and SVG, one real layout for each format. Scripts: `render.mjs` (exact sizes as PNG, JPEG, WebP, SVG, ICO and PDF, with the approved words compared, a cut line for round pieces, close views of small places, and a sheet of the layouts of a set with each language alone), `preflight.mjs` (finished pictures, SVG, ICO and PDF, also for paper; it notices enlarged pictures, black that overprints an edge, and RGB left inside a print file), `mark-sheet.mjs` (logos and icons), `type-sheet.mjs` (real words in open fonts), `contrast.mjs`. One table of formats with source and date, ink values for coated and uncoated paper, and starters to copy: poster, drawn scene, drawn person, social set, carousel, logo presentation, CMYK card. With 9 evals.
- `motion-design` skill: movement made from scratch, for films and for interfaces, from the idea and the storyboard to checked files or working code. Scripts: `render-motion.mjs` (frame by frame to MP4, GIF, WebM, HEVC, ProRes, with sheets to judge by; it keeps the end as one still picture, compares it with the approved file, and refuses a transparent MOV from an ffmpeg that writes a broken one), `motion-check.mjs` (films, scenes, web pages, Lottie files, screen recordings; it names what is large and fast, and what stops dead), `easing.mjs` (curves and springs for every platform). Examples to take apart: logo, lower third, title and explainer in Burmese, moving chart, loop, bottom sheet for the web and for React. With 9 evals.
- `video-editing` skill: footage and sound to a finished film or a rough cut for an editing program; the cut is one JSON file. Scripts: `media-report.mjs`, `rough-cut.mjs` (with `--whole` it cuts nothing and only divides a finished film into lines for captions), `render-edit.mjs`, `captions.mjs`, `sync.mjs`, `match-color.mjs`, `deliver-check.mjs`, `export-edit.mjs` (FCPXML, Premiere XML, EDL, OTIO). For an upright film it continues the wall above and below a head instead of enlarging the picture until it is soft; it takes out mains hum, finds the length of a round in music, and changes captions exactly at the cuts. A page of ffmpeg commands names the ones that end without an error and are wrong. With 9 evals.
- All five say how to answer a question in the chat when there is no file to work on, and how a report or a page looks when a person made it.
- `scripts/bench.py`: does a skill help? The same requests are answered with it and without any skill, two judges compare the answers without knowing which is which, and the script counts. How to use it stands in `CONTRIBUTING.md`.
- `must_not_match_regex` in `evals/scripts/grade.py`, for wrong actions that can be worded in many ways.
- Tests for the scripts of the new skills (`design-scripts`, `native-parts`, `flow-walk`, `screen-measure`, `expo-walk`, `media-scripts`, `video-commands`): they run on planted faults, small apps, small sites and small films. CI runs all tests on Ubuntu, macOS and Windows, and installs ffmpeg on Ubuntu.
- `scripts/validate-skills.py` also fails on frontmatter that is not valid YAML (installers skip such a skill without an error), files named in a skill that do not exist, reference files that `SKILL.md` never mentions, broken relative links, scripts that do not parse or import from outside their skill, reference answers that fail their own checks, wrong counts or missing rows in the README, plugin manifests with different descriptions or keywords, and a changelog version that differs from the manifests.
- "Releasing" checklist in `CONTRIBUTING.md`, and in the README the commands for Codex, for scripts and CI, and for updating (`--discover` adds new skills).
- Release hygiene check in `scripts/validate-skills.py` (runs in CI and `npm run check`): fails when a tracked file is a backup or duplicate copy (also inside a backup folder such as `name.backup-<date>/`), local agent settings (`.claude/`, `.conductor/`), eval run output, skill-creator workspace, benchmark run, log, archive, `.env` file, signing key, larger than 1 MB, or contains a personal machine path, private key, or API token. With self-tests.
- `.gitignore` rules for the same files and folders (plus `package-lock.json`, since there are no dependencies), `files` in `package.json` so `npx github:` installs only `skills/`, and `export-ignore` so GitHub source archives leave out `.github/`, `tests/`, `scripts/`, and `CONTRIBUTING.md`.

### Changed
- One sentence describes the collection in all manifests, with keywords for design, motion and video.
- `react-native-expo-app-builder`, `app-store-play-store-submission`, `code-implementation` and `codebase-audit` name the new skill for work that belongs there.
- The re-review template of `code-quality-check` states its results in words instead of emoji.
- The checks of all evals of the nine older skills look for the idea in the wordings people use instead of single words, and most of them notice the wrong action too. Before, 26 of 112 reference answers failed their own checks, and an answer with the right words and the wrong advice passed.

### Fixed
- Wrong facts in the reference answers of older evals, each tried out first: eleven in `nestjs-dev-guidelines` (for example the order of guard and validation, the steps of a column rename, retries in BullMQ, versions of NestJS that do not exist), others in `bug-fixing` and `code-quality-check`.
- `.cursor-plugin/plugin.json` had an `author.url`, which Cursor's plugin schema does not allow.

### Removed
- `skills/nestjs-dev-guidelines/evals/responses.json`, a recorded eval run that shipped inside the skill.

## [1.1.0] - 2026-12-07

### Added
- `decision-making` skill: a twelve-step protocol for deciding on someone's behalf (thinking, skills, accountability and reflection), a bias and pressure checklist for agents, a council with a blind second opinion and a doubter that checks claims without seeing the answer, escalation rules for what is never decided without the human, and reflection with tripwires, calibration and lessons. With 5 evals.

## [1.0.0] - 2026-11-24

### Added
- Multi-ecosystem plugin manifests for Claude Code (`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`), Antigravity (`.antigravity-plugin/plugin.json`), and Cursor (`.cursor-plugin/plugin.json`).
- Root `package.json` with `create-vector-expo-app` bin entrypoint and `npm run check` (`validate` + `test`) scripts.
- Repository-wide validator and shared-asset syncer (`scripts/validate-skills.py`) checking frontmatter budgets, relative links, `evals.json` schemas, `grade.py` behavior, shared-file SHA-256 parity, and manifest version alignment.
- Offline Node test suite (`tests/starter-scripts.test.mjs`) and cross-OS GitHub Actions matrix workflow (`.github/workflows/validate.yml` on Ubuntu, macOS, and Windows).
- `CONTRIBUTING.md` and anonymized production benchmark evidence in `README.md`.

### Changed
- Made `AGENTS.md` the canonical project-rules target in generated Expo apps (preserving `create-expo-app` guidance), while keeping `CLAUDE.md` synced via `@AGENTS.md`.
- Made starter language module discovery and `src/modules/strings.ts` generation data-driven via `"language"` metadata in `module.json` (`lang-*`).
- Replaced POSIX-only `api:types` script with cross-platform `scripts/api-types.mjs`, fixed Windows `.cmd`/`.bat` execution in `starter.mjs` and `e2e.mjs`, added Linux/Windows `JAVA_HOME` + `adb` discovery, and switched CLI flag parsing to `node:util` `parseArgs`.
- Added EAS Build / EAS Submit cloud release guidance and RTL / CJK / text-expansion verification checks.
- Clarified trigger boundaries between `code-implementation` and `bug-fixing`, trimmed near-limit skill descriptions below 980 characters, normalized skill directory permissions (`0755`), and upgraded `evals/scripts/grade.py` with stdin (`-`), `must_not_include`, and `must_match_regex` support.
