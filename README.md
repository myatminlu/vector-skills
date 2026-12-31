# vector-skills

Agent skills for [Claude Code](https://claude.com/claude-code), [Antigravity](https://antigravity.google), [Cursor](https://cursor.com), [Codex](https://openai.com/codex), and any coding agent that reads `SKILL.md` skills: **UI/UX design** and **UX audits** for web and apps, **graphic design**, **motion design**, **video making** and **video editing**, a **React Native / Expo mobile app builder**, **App Store and Google Play submission and rejection handling**, **NestJS backend guidelines**, engineering workflows for implementing, debugging, reviewing, and refactoring code, and **careful decision making** on someone's behalf. Each skill teaches the agent a domain — how to think, what rules to follow, what mistakes to avoid — distilled from shipping real products, so you don't have to re-explain it every session.

```bash
npx skills add myatminlu/vector-skills                                      # all skills (skills.sh)
npx skills add myatminlu/vector-skills --skill react-native-expo-app-builder  # just one
```

## Skills in this collection

### Design, motion and video

| Skill | What it does |
|---|---|
| [`ui-ux-designer`](./skills/ui-ux-designer/) | Design the UX flow and the UI of a **website, web app, dashboard, iPhone or Android app**, from an idea or an existing product to screens a team can build. Brief, user flow, structure and wording come first, and for an app the decision **native, mixed or own design**. Then a **clickable HTML prototype** that looks like the web, like **iOS with Liquid Glass** or like **Android with Material 3**, in light and dark, every state and several languages, with a guide beside it that shows a client what to try, on top of **colour and type tokens** for CSS, Tailwind 4, React Native and Figma. A script walks every flow by pressing, by keyboard and back again, counts presses, characters and seconds against what was agreed, measures contrast, tap targets, cut text and missing translations, points at looks that make a design seem machine-made, and draws contact sheets, so the agent looks at its own work and improves it. The hand-off brings tickets, all texts as a table that translators can fill in and send back, the flows as Maestro and Playwright tests, and a list of the parts the system draws. 127 numbered product rules, and line heights measured for Burmese and other tall scripts. SKILL.md + 13 reference files + prototype shell + scripts + evals. |
| [`ui-ux-audit`](./skills/ui-ux-audit/) | Audit the UX and UI of a **website, web app, iOS or Android app** without changing it: walk real tasks as a user, also pressed twice, answered late, with the answer lost, failed and offline; measure contrast on the real pixels, tap targets, keyboard focus, reflow, cut text and WCAG 2.2 AA; tell from source code and screenshots **which parts of an app are the system's, which are copies and which are own design**, down to single sizes and the signs of an old look; walk the real pages of an **Expo app without a phone**, against a server of its own; and turn a **narrated screen recording** into timed evidence. Ends in a **report that gets fixed** (HTML, PDF or Markdown, in the reader's language, with a printed look instead of coloured boxes): what is wrong, for whom, how it should be, how to check it, split for UI/UX, front-end and back-end. SKILL.md + 13 reference files + scripts + evals. |
| [`graphic-design`](./skills/graphic-design/) | Work as the **graphic designer** of a small studio: logo and small identity, poster, flyer, social post, carousel, story, ad set, thumbnail, cover, app icon, store pictures, menu, business card, infographic. One idea first, then the layout in HTML and SVG, rendered at exact size for every format, looked at small, blurred, grey and in several versions, and corrected. Scripts compare every word with the **approved copy**, measure contrast on photos and text size **as people see it**, find words that are cut, covered or set in a replaced font, put a logo through 16 px, one colour and dark ground, and check finished files the way a store, a network or a **printer** will (bleed, trim box, CMYK, black text, the cut line of a round sticker). Sets Burmese, Thai, Khmer, Arabic and Hindi correctly. SKILL.md + 8 reference files + scripts + a dated table of formats + starters + evals. |
| [`motion-design`](./skills/motion-design/) | Work as the **motion designer** who also writes the code: logo animation, title, lower third, moving type, explainer, animated ad, loop, GIF, chart, and **interface motion** (transitions, sheets, gestures, micro-interactions). An idea that fits the subject, a storyboard in beats, a scene in HTML, SVG or canvas, rendered frame by frame to MP4, GIF, or transparent WebM, HEVC and ProRes. Scripts draw the sheets to judge by and find jumps, **flashes**, stutter, broken loops, text nobody has time to read, movement that ignores **“reduce motion”**, and what a **Lottie** file will not show on a phone. Curves and springs come out as CSS, SwiftUI, Compose, Reanimated or After Effects. SKILL.md + 8 reference files + scripts + stage and examples + evals. |
| [`video-editing`](./skills/video-editing/) | Work as the **video editor**: from a folder of recordings to a finished, checked film, or to a rough cut for **Premiere Pro, DaVinci Resolve or Final Cut Pro**. Cuts talks, interviews, podcasts, tutorials and events from the transcript (pauses, “um”, second takes), lays b-roll, names, music under speech and colour over it, turns an hour into **Shorts, Reels and TikTok clips**, writes **captions and translated subtitles** (also Burmese, Thai and Arabic), syncs a separate recorder or a second camera, repairs sound, and checks loudness, covered zones and the file before the upload. The whole cut is one readable file (`edit.json`), so every change is one line and the recordings are never touched. A page of ffmpeg commands says which ones end without an error and are wrong. SKILL.md + 7 reference files + scripts + evals. |
| [`video-maker`](./skills/video-maker/) | Make a **whole video on a subject from nothing**: explainer, knowledge content, brand or product film, story, narrated Reel, Short, TikTok or YouTube video. It **asks a few things first, with recommendations** (a film you like, where and how long, what must be in it), finds out who watches and which look suits them, and **draws nothing before that page is complete**; then it works through facts with sources, script, voice-over (Gemini with your own account, three takes for each scene and the best one chosen, or your own recording, also in Burmese; a free voice to build with), scenes with **free real footage and photos** (found with their licence and credit) or in 3D (three.js), words on the screen that follow the voice, music and effects made by code, cover, subtitles, description and credits. One command draws it frame by frame, **goes on where it was stopped**, draws again only what a change made old, and refuses to call a film finished whose words cover the subject, whose loudness is wrong or whose pictures have no licence. SKILL.md + 9 reference files + film starter + scripts + evals. |

Their scripts are plain Node (20 or newer) without npm packages and use the Chrome, Edge, Brave or Chromium that is already installed; recordings, motion and video also need [ffmpeg](https://ffmpeg.org). Nothing is uploaded anywhere.

`video-maker` is the exception: it also needs Python 3.10 (macOS or Linux, on Windows WSL), and each film gets three.js, a few Python packages, open fonts and CC0 photographs of places from the internet when it is set up. A synthetic voice sends the spoken text to Microsoft (`edge`) or Google (`gemini`); with your own recording nothing leaves the computer.

### Mobile apps — React Native and Expo

| Skill | What it does |
|---|---|
| [`react-native-expo-app-builder`](./skills/react-native-expo-app-builder/) | Build a production-ready React Native app with Expo for iOS and Android from a design (Figma, screenshots) and an API (OpenAPI or docs). One command creates the project on the **latest Expo SDK** with a tested core — API client with single-flight token refresh, offline banner, script-aware text and screen primitives, mock API, OpenAPI types, contract smoke test, **Maestro end-to-end tests** on the iOS simulator and Android emulator — plus **only the modules the app needs**: auth, guest mode, AI consent, SSE streaming, uploads, remote config, offline cache, text size, Burmese (or custom `lang-<code>` modules), native tabs (`add-module` adds more later). Push, purchases, social sign-in, crash reporting, OTA and analytics are recipes written at the time from current docs. Plus the process around it: one-message intake, layered architecture and folder structure, build order, parallel `git worktree` / Conductor workspaces, hardening matrix (including RTL and text expansion). A weekly CI canary builds the starter on the latest SDK. SKILL.md + 10 reference files + `create-app.mjs` / `add-module.mjs` + starter + evals. |
| [`app-store-play-store-submission`](./skills/app-store-play-store-submission/) | Get an Expo / React Native app approved on the **Apple App Store and Google Play**, and fix **App Store or Google Play rejections** in one turn. Pre-submission audit (App Review Guidelines, App Privacy and Data safety, account deletion, guest access, third-party AI consent, subscriptions, screenshots), version and build numbers, signing, release builds (local Xcode/Gradle or **EAS Build / EAS Submit**), a launch test on the newest iOS, TestFlight, hand-over, rejection protocol with reviewer reply templates, and post-launch notices and deadlines. SKILL.md + 4 reference files + release scripts + evals. |

### Backend — NestJS

| Skill | What it does |
|---|---|
| [`nestjs-dev-guidelines`](./skills/nestjs-dev-guidelines/) | Senior NestJS / Node.js backend engineer: execution discipline, folder structure, naming, module design, code quality, decision trees, API design, standard responses, pagination/filters/sorting, validation, error handling, exception filters, security, auth/RBAC, multi-tenancy, DB design + ORM patterns, migrations, cascade rules, pipes/interceptors/guards, events, background jobs, configuration, logging, observability/tracing, testing, performance, N+1 elimination, caching, Swagger docs, AI product patterns (LLM gateway, SSE streaming, usage metering & cost), code review checklist + anti-patterns, modern Nest stack, health/readiness/shutdown, source-of-truth freshness checks, webhooks, file uploads, decorators/scopes/dynamic modules, DDD layered/hexagonal architecture (ports/adapters/use cases). SKILL.md + 43 granular reference files + evals. |

### Engineering workflow

| Skill | What it does |
|---|---|
| [`code-implementation`](./skills/code-implementation/) | Architect-grade workflow for features, enhancements, code-level refactors, consolidations, integrations, and migrations in an existing codebase. Read the real code before writing any, trace the underlying cause, reuse what exists instead of adding near-duplicates, verify end to end with a mandatory pattern sweep. Hands pure defects to `bug-fixing` and layout moves to `project-structure-refactoring`. SKILL.md + 5 reference files + evals. |
| [`bug-fixing`](./skills/bug-fixing/) | Disciplined defect workflow — reproduce, read the real code, find the true root cause, design the minimal correct fix at the right layer, verify it, then hunt for clones of the same defect. Covers crashes, wrong output, flaky tests, regressions, races, leaks, perf degradation, works-locally-not-in-prod. SKILL.md + 3 reference files (root-cause techniques, anti-patterns, report templates) + evals. |
| [`code-quality-check`](./skills/code-quality-check/) | Read-only, evidence-backed quality review producing severity-ranked findings, a scorecard, and a merge/ship verdict. For PR/diff review, pre-merge gates, and second opinions on agent- or teammate-written code. Hands off to the implementation workflow rather than writing the fix. SKILL.md + 6 reference files + `scripts/repo_signals.py` + evals. |
| [`decision-making`](./skills/decision-making/) | A careful, auditable way to decide on someone's behalf: frame the real problem, treat claims as claims until checked, widen the options, weigh likelihood, consequence and reversibility, take the long view, name the trade-off against the person's priorities, check for bias and pressure, question big decisions with a council (a blind second opinion, advocate, opponent, the person's voice and a doubter), then decide with a confidence and a tripwire, and learn without confusing outcome with judgement. Knows what must never be decided without the human. SKILL.md + 5 reference files + evals. |
| [`project-structure-refactoring`](./skills/project-structure-refactoring/) | Cross-language project structure and structural refactoring: screaming-architecture / feature-first layout principles, safe staged restructuring (inventory → mapping table → approval gate → green stages), git mv history preservation, god-file splitting (symbol-level mapping, shrinking facades, extraction order), silent-breaker census (CI path filters, CODEOWNERS, Dockerfiles, dotted-path strings), and per-stack reference layouts for JS/TS (Node, React, Next.js, Expo), Python (src layout, FastAPI, Django), Go (cmd/internal), and monorepos (apps/packages, workspaces). Structural only — hands code-level refactoring to `code-implementation`. SKILL.md + 8 reference files + evals. |
| [`codebase-audit`](./skills/codebase-audit/) | Forensic whole-codebase audit and staged refactor plan — maps the system, verifies features are actually wired end to end, finds duplicated services and copy-pasted modules, band-aid fixes, dead code, and legacy-vs-new implementations living side by side. Emits a numbered report set. SKILL.md + 4 reference files + evals. |

(More skills planned — `react-frontend-guidelines`, etc.)

## Benchmarks & production evidence

- **Mobile skills (real production app case study):** Distilled from shipping a 39-screen Expo app (AI chat, subscriptions, two languages, phone + tablet) through 4 App Store rejections, 21 PRs, and 165 tagged prompts — moving store compliance, release builds, and verification harnesses into Day 0/1 rather than post-build retrofits.
- **Weekly Expo SDK canary:** [`.github/workflows/expo-starter-canary.yml`](./.github/workflows/expo-starter-canary.yml) builds the starter on `latest` Expo SDK every week across `none`, `auth`, and `all` module matrices (typecheck, lint, unit tests, iOS + Android bundle export, and contract smoke test).
- **Backend coverage benchmark (`nestjs-dev-guidelines`):** Evaluated statically against three production NestJS 10/11 microservices (covering BullMQ, webhooks, SSE streaming, file uploads, multi-tenancy, and mixed validation/logging conventions), scoring **94.4–94.9 / 100** feature readiness compared to **57.3–58.0 / 100** for generic baseline checklists.
- **Deterministic evals & cross-OS CI:** **185 built-in evals** across all 15 skills plus [`.github/workflows/validate.yml`](./.github/workflows/validate.yml) running the validation and all script tests across Ubuntu, macOS, and Windows.

### Does a skill help? The design and media skills, compared blind

Requests that the skills had never seen were answered twice by the same model, once with the skill and once without any. Two judges compared each pair without knowing which answer was which: one as the person who asked, one as an expert of the field.

| Skill | Requests | Better with the skill | Same | Better without | Harmful advice, with / without |
|---|---|---|---|---|---|
| `ui-ux-audit` | 10 | 11 votes | 6 | 3 | 0 / 1 |
| `ui-ux-designer` | 10 | 12 votes | 2 | 6 | 5 / 2 |
| `graphic-design` | 8 | 10 votes | 1 | 5 | 2 / 3 |
| `motion-design` | 8 | 12 votes | 2 | 2 | 2 / 1 |
| `video-editing` | 8 | 7 votes | 1 | 8 | 0 / 1 |
| `video-maker` | 8 | 10 votes | 3 | 3 | 0 / 0 |

These are answers in a chat, where the model does well without help too. The harmful advice and the weaker answers that the judges named have been turned into rules since, so the table describes the versions before.

The row of `video-maker` is its fourth round. The first three it lost: over 29 pairs of answers (21 different requests) 4 votes for those with the skill, 23 for those without, 31 for neither. What the judges named was corrected each time, and the fourth round had only requests that the skill had never seen.

Seven whole jobs were also done twice, from the request to the finished files, and one judge for each opened, pressed and measured both results without knowing which was which. With the skill the result was better in three (an app design for iPhone and Android, a flyer with a sticker and social pictures, a logo animation), without it in four (a website design, two audits, a cut film), each time by a little. What the better side did stands in the skills since; it has not been measured again.

Whole films were made twice too, with `video-maker` and without any skill, and two judges (one for the first pair) looked at them without knowing which was which.

| Film | Time worked, with / without | Better with the skill | Better without |
|---|---|---|---|
| Reel about a bakery, first try | not measured | 0 | 1, clearly |
| The same Reel, after the skill had been corrected on this very subject | not measured | 2, clearly | 0 |
| Why ears hurt when you dive, 45 s, wide, a subject the skill had never seen | about 32 / 45 minutes | 1, slightly | 1, slightly |
| How a pearl comes about, 30 s, upright, new subject | 39 / 33 minutes | 0 | 2, clearly (77 to 87 and 77 to 90 of 120 points) |
| Where a hole in a tooth comes from, 30 s, new subject, after correcting | 36 / 86 minutes | 0 | 2, clearly (81 to 92 and 74 to 91) |
| Why onions make one cry, 30 s, new subject, after correcting again | 43 / 38 minutes | 2, one clearly (94 to 84), one slightly (93 to 91) | 0 |

So the skill needed three rounds on new subjects before its film was the better one, and that one win is one film for each side: luck may have a part in it. The two lost films were a patchwork of photos and toys in 3D, and a film with nobody to watch, one kind of change and words on a grey veil; what the judges named went into the skill each time, and the next subject was another one. The corrections made after the onion film are tested, not compared.

The film about diving in particular: with the skill it showed real divers and the movement that helps, warned of diving with a cold, and came with cover, subtitles, description and credits. Without it the film was calmer, in one style, with the better drawn ear. That comparison was not clean: both were allowed the same time, but the laptop ran hot while both worked at once (they were drawn one after the other from then on), the film without the skill waited for 22 minutes in between, and one command of each was refused by the computer's guard, which one took as a reason to run its parts singly and the other as a stop. The agent with the skill was cut off before its last step, so the tester ran `film.py all` and wrote the message that goes with the film. What the judges named (words over bodies in wide films, a drawn ear in loud colours, a single wrong picture that the check had missed) has been corrected since and not judged again.

The right skill for a request: 84 requests, among them near misses and some that need no skill, and three choosers who saw only names and descriptions. 251 of 252 choices were right.

What this does not show: one run each from 25 to 28 December 2026, few requests, fewer films, and judges that are the same kind of model as the writers, look at pictures and measurements and cannot hear a film. [`scripts/bench.py`](./scripts/bench.py) repeats the comparison for any skill, and [CONTRIBUTING.md](./CONTRIBUTING.md) says how.

## Build a React Native app with an AI agent — FAQ

**How do I build a React Native app with an AI coding agent?**
Install `react-native-expo-app-builder`, give the agent your design (a Figma export or screenshots) and your API (an OpenAPI file or docs), and ask it to build the app. It reads everything, sends back one short message with the few decisions that are expensive to reverse (each with a recommendation), creates the project with `create-expo-app@latest`, adds the tested starter (`AGENTS.md` + `CLAUDE.md`), verifies your API with a smoke script, and builds feature slices that it tests itself on both platforms.

**Do I get code my app doesn't need?**
No. Every app gets the core (what every app needs) and only the modules its brief calls for — an app without accounts gets no sign-in code, an app without AI gets no consent sheet. `create-app.mjs --list` shows each module and when it is worth it; `add-module.mjs` adds one later and regenerates what depends on it. Modules plug in through one registry, so none of them edits a core file, and a feature or custom `lang-<code>` language module of your own follows the same shape.

**Won't code inside a skill go out of date?**
The parts that would are kept out of it. The core is mostly plain TypeScript with unit tests; vendor-heavy features (push, purchases, social sign-in, crash reporting, OTA, analytics) are recipes the agent writes from the current docs; and a weekly CI canary in this repository builds the starter on `latest` Expo SDK, so a breaking change is found within days and fixed once for every future app.

**Which Expo SDK and library versions does it use?**
Whatever is `latest` on the day it runs. The skill pins no versions: `create-expo-app@latest`, `npx expo install` for every library (so versions match the SDK), CLIs as `npx <tool>@latest`, and the versions it ended up with are written into the project brief.

**Can the agent test the app by itself instead of me?**
Yes. Maestro taps through the iOS simulator and the Android emulator against release builds and a local mock API; a QA tour screenshots every route; a hardening matrix covers tablets, the keyboard on Android, tall scripts, RTL/text expansion, offline, token expiry, deep links and permissions. "Done" means seen running on every target, with evidence.

**How do I fix an App Store or Google Play rejection with an AI agent?**
Paste the reviewer's whole message. `app-store-play-store-submission` runs a rejection protocol: the cause in the app and in the process, the same problem found everywhere else, the fix with evidence, a reply for the reviewer, and a new audit check so it does not happen again.

## Install

### 1. Via `skills` CLI (recommended — Claude Code, Cursor, Codex, Antigravity, OpenCode, etc.)

```bash
npx skills add myatminlu/vector-skills                                       # opens a list to choose from; inside a coding agent it installs all
npx skills add myatminlu/vector-skills --skill ui-ux-audit                   # one skill
npx skills add myatminlu/vector-skills --skill '*' -a claude-code -y         # scripts and CI: all skills, no questions
```

### 2. Via Ecosystem Plugin Manifests

- **Claude Code Plugin Marketplace:**
  ```text
  /plugin marketplace add myatminlu/vector-skills
  /plugin install vector-skills@vector-skills
  ```
- **Codex:**
  ```bash
  codex plugin marketplace add myatminlu/vector-skills
  codex plugin add vector-skills@vector-skills
  ```
  Codex 0.176 and newer shows the model only the names of skills. Call one by name: `$ui-ux-audit` after `npx skills add`, `$vector-skills:ui-ux-audit` with the plugin.
- **Antigravity / Cursor:** Repository ships native [`.antigravity-plugin/plugin.json`](./.antigravity-plugin/plugin.json) and [`.cursor-plugin/plugin.json`](./.cursor-plugin/plugin.json) manifests.

### 3. Standalone Expo Starter CLI (no agent required)

```bash
npx github:myatminlu/vector-skills ./my-app --modules=auth,guest --name="My App" --bundle-id=com.acme.myapp
```

### 4. Manual symlink

```bash
git clone https://github.com/myatminlu/vector-skills.git <local-path>/vector-skills
ln -s <local-path>/vector-skills/skills/nestjs-dev-guidelines ~/.claude/skills/nestjs-dev-guidelines
```

## Updating

```bash
npx skills update --discover                          # updates, and adds skills that are new in this collection
claude plugin marketplace update vector-skills        # Claude Code plugin
claude plugin update vector-skills@vector-skills
```

## Validation, authoring & evals

Run repository-wide validation and the script tests (`npm run check`) before committing:

```bash
python3 scripts/validate-skills.py --sync   # sync shared scripts/assets & validate all skills, manifests, and links
npm run check                               # runs validate-skills.py + node --test tests/*.test.mjs
```

### Authoring conventions

- Keep `SKILL.md` scannable (≤ 500 lines). Deep dives go in `references/`.
- Rule references (NestJS, project structure): TL;DR → rules (good/bad code) → anti-patterns → review checklist. Workflow references: free form, each for one moment of the work.
- Write `description` in the frontmatter so agents trigger the skill reliably (concrete keywords + "use when X" framing). Stay **≤ 980 characters** (safe margin under the 1,024-character limit).
- Add `evals/evals.json` with at least 5 substantive test tasks (`must_include` or `must_match_regex`, optional `must_not_include` and `must_not_match_regex`).
- See [CONTRIBUTING.md](./CONTRIBUTING.md) for full guidelines.

### Running evals

Each skill ships `evals/evals.json` and a unified deterministic grader. Run the prompts against an agent with the skill loaded, save the replies as JSON (`[{ "id": N, "response": "..." }]`), then grade from file or stdin (`-`):

```bash
python3 skills/<skill>/evals/scripts/grade.py responses.json
python3 skills/<skill>/evals/scripts/grade.py - < responses.json --threshold 0.8
```

## Author

Built and maintained by **Myat Min Lu** — a developer curating a personal collection of agent skills distilled from day-to-day engineering work. Each skill captures the conventions, rules, and hard-won lessons worth teaching an agent once so they don't have to be re-explained every session.

- GitHub: [@myatminlu](https://github.com/myatminlu)
- Contact: myatminlu@myvectorai.com

Contributions, forks, and feedback are welcome.

## License

MIT — feel free to fork and adapt.
