---
name: video-maker
description: Make a whole video on a subject from nothing - facts with sources, script, voice-over (Gemini, Edge or an own recording, Burmese too), words that follow the voice, scenes in 3D or with real photos, music, effects, cover, subtitles, description and credits, drawn frame by frame, resumed after a crash and checked. Asks first for all it needs, with choices, pictures of twelve styles and recommendations. ALWAYS use it when someone wants an explainer, knowledge content, a brand or product film, a story, or a narrated reel, short, TikTok or YouTube video, even if they only say "make content about X", and when such a film has to be corrected, continued or priced. Also for video လုပ်ပေး၊ ဗီဒီယို ထုတ်ပေး၊ content video၊ reel လုပ်ပေး. Not for cutting or captioning recorded footage or checking a file before upload (video-editing), a logo sting, title, loop or interface motion (motion-design), a still poster or thumbnail (graphic-design), or building a video player.
---

# Video maker

This skill holds what three finished films and eleven rounds of review taught. The scripts do what can be done by program and refuse what went wrong before. You decide what a program cannot: the idea, the words, the pictures, and whether it is good.

`SKILL` below is the folder of this file. The scripts need Python 3.10+, ffmpeg, node 20+ and Chrome or Chromium (tested on macOS and Linux, there also without a graphics card; on Windows use WSL). They get everything else themselves.

## 1. Which way

| The user wants | Way |
|---|---|
| "Create a video about how X is made, grows, works, from the first to the end", knowledge for a brand, a story; also when it is only this one line | **A. Film, built** (section 3 with `references/built-film.md`, read it before you plan): one world from the first picture to the last (built-film.md, *One world*): 3D throughout when the story happens where no camera comes, else real photos that are cut out and move, or a model in real places; one thing or somebody in it whom one follows (a drawn face only where brief.md, *The look*, allows it: for owners of companies it looked childish); for people who decide about money, scanned real things (film-kit.md, *Real things*). The usual way for films from 1 minute on |
| Footage cut, shortened, reframed, captioned, joined, cleaned, made smaller | The skill `video-editing` when it is installed; else **B. Edit** (section 4) |
| A finished film jumps when a screen plays it round and round; its colours are wrong; only the mp4 is left | `scripts/edit.py loop`, `color`, `mend`, `hide`: `references/editing.md` |
| A logo that moves, a lower third, a transition, motion of an app or a website | The skill `motion-design` when it is installed |
| Footage together with drawn scenes, numbers, pictures or 3D | Edit first, then a film with the footage in it (A, `clip()`) |
| "Is this video fit to be published?" | A film made here: `film.py check`. Any other file: the skill `video-editing` when it is installed, else `scripts/video_check.py`, then look (`references/editing.md`) |
| A short film (under a minute) about something that a camera films easily (baking, cleaning, a street, a workshop); "it should look filmed"; the user is in a hurry | **A. Film of real footage**: free clips over the whole screen with hard cuts (`tools/find.py "dough kneading"`: list, licence, credit; film-kit.md "Footage" is the way to work), drawn parts of a few seconds only for what no camera shows (inside, too small, too slow, numbers) |
| A question, no film: "one long or five short?", "why does my render die?", "what does it cost?" | Answer it, briefly, the way somebody who knows the trade would: the decision first, the reason, what to do today. Sections 2 to 6 are for films; take from the references what fits (`lessons.md` 1 crashes, `script-voice.md` last part: a new voice under a finished film, `editing.md` mending and checking) |
| Real people or places that nobody filmed and no free clip shows | A model for generating video, if the user has one: 3 to 10 second pieces, brought in as footage (B or `clip()`). Tell what it costs first |
| Long talks with many wishes, and the user edits by hand too | Their own editor, if there is a skill for it (PandaStudio, for instance) |

The request always wins. What it leaves open: first the owner's `house-style.md` if there is one (in the folder of the work or above it, else `~/.config/video-maker/house-style.md`), then the rules of the project, then these defaults: the language of the request; 9:16 at 1080 × 1920 for phones, 16:9 for YouTube, a website or a television; the voice of Gemini with an account of the user, or a recording of their own (the free voice `edge` is flat and comes by an unofficial way from a service of Microsoft: only to build with, until there is an account); built or footage as in the table (a long film about one thing: built; a photo or a clip wherever it shows more than a model); knowledge first, the brand as a guide or at the end. The length and the look have no default: section 2.

## 2. Before you start
1. Look at everything the user gave (pictures, links, brand files, footage), and at what is there already: a half-finished film goes on (`film.py status`), it is not begun again.
2. **One line is a full order.** "Make a video about how coffee is made" means the best film you can make, not a small one. Thread, stages, facts and pictures are your work, not questions.
3. **Ask once, before anything is made, for everything that only the user can tell**: `references/questions.md`. A form with twenty small questions or so, each with choices, your recommendation ticked already and room for their own words, so that "OK" is enough: who watches and what for, place, length, **the style, chosen from pictures**, tone, what they dislike, voice, music, words, what is there, what must and must not be in it, rights, when, what it may cost. **The form follows the film:** its kind changes the questions and the choices, an answer opens the next question, and you write two to six that only this subject has. `scripts/ask.py` makes it as a page to tap, as cards or as text, and puts the answers into the brief. What the order answers already is shown there, not asked.
4. **When nobody can answer** (an automatic run, an order from a program or another agent, "just do it"): never wait and never end with a question. Take what you would recommend, say it in one short paragraph, go on to the finished film. questions.md, *When nobody answers*. A finished film that is only mended (captions, sound, a wrong word) keeps its length and look: ask nothing of this.
5. **Find out, then decide the look:** `references/brief.md` has seven short researches and the table that says which look suits which viewers. They end in one page, `script/brief.json`. `film.py brief` checks it, and nothing is spoken or drawn before it is complete. Then only the opening is drawn, until it has passed `film.py gate`. A film for people who decide about money looks different from one for children, and no care in building mends the wrong choice. How it is done is a second choice: `references/styles.md` has twelve styles, each with a picture (night, day, film, world, paper, print, ink, plan, story, bold, chart, figure). Do not take the one of the last film out of habit.
6. Look at your plan from three sides before building: *the opposite* (why would somebody scroll past, or not believe it?), *safety* (rights, privacy, claims, what leaves the computer: `references/rights-safety.md`), *the viewer* (small phone, no sound, does not know the subject). Change the plan where one of them is right.
7. Write a short plan and a list of steps into a file and tick them off: these jobs are long and get interrupted.

**How long?** Never the length of an earlier film or a usual number. A length in the request is the length. Else you recommend one, with its reason. **The recommendation comes from this subject**, not from a table alone: write down the ideas that it needs (one idea is 20 to 40 seconds of film), leave out what the viewer would not miss, add 10 seconds for beginning and end. Then look at the place:

| What for | Recommend | Because |
|---|---|---|
| One question, one tip, one product | 20 to 45 s | one idea; people see the end |
| How something works, one story of a brand | 1 to 3 min | TikTok's rewards need over 1 min; up to 3 min is a Short on YouTube; Instagram does not recommend longer Reels to new people (rules of 2026, they change) |
| A whole way from beginning to end, many stages | 4 to 8 min, a chapter for each minute | for people who chose it: YouTube, Facebook, a class |
| Several questions about one product or service | one film for each question, 30 to 90 s; one long film only when it has to be watched in order (assembly, safety) | people look for one answer; a change makes one film old, not all |
| Farewell, wedding, anniversary | the photos decide: 5 to 7 s each, 3 to 5 min; propose it, do not ask about lengths | nobody there wants to choose |
| A course, a long subject | a series of parts, 3 to 6 min each | one long film is seldom watched to its end and dear to correct |
| Footage | what is left when the pauses and repeats are out; from a long talk rather some clips of 30 to 60 s | see `probe` first |

When the subject and the place want different lengths, the place wins: the same way from beginning to end is 1 to 3 minutes for a feed or a shop screen and 4 to 8 for YouTube; offer the long one as the second choice.

Each minute of film: 10 to 13 lines (100 to 120 English words, 250 to 280 Burmese letters without their vowel signs; for people who learn the language about 65 words), 2 to 3 scenes, 2 to 9 minutes of drawing, and its share of the price (section 6). How to ask it: questions.md, *What to recommend*.

### A plan that somebody can say yes to
Often the first answer is a plan or a script, no film yet. The user has to act on it today. The list is a check for you, not a form to fill in: take what this request needs, about 300 to 500 words for an ordinary one, the table included. A casual question gets a casual answer. It holds, short:
- **One table: seconds · picture · words** (spoken, on the screen), adding up to the length. Never text and pictures in two lists without times.
- **Where the pictures come from.** The real thing first: what can the user film or photograph with a phone (their hands, shop, product, the season)? Say which shots, upright, in daylight, 10 seconds each from farther away and once more close; say what you draw or take from free photographs for the rest, so that nobody has to film. Never show another place as theirs.
- **Where it is shown:** words clear of the buttons and readable without sound; the second version for the shop screen or the website in one sentence.
- **Music and voice:** what they are and that they may be used there, also for a company and in a shop (music made by this kit is free everywhere; the library of a platform only on that platform).
- **Claims that you have not checked yet** marked in the table; a caution about health, money or law stands in the film itself, not only below it.
- **What goes with the film today**: the text for the post in full (with "voice: AI" when it is one), ready to paste (with place, time, price, link, as far as they are known), not "write a caption".
- With two people or a date: who does what, by when, counted back from the date, with a day in reserve. Look at the calendar: is a holiday or a closed shop on the way? A series: the same names for the files of each film and one list (film, places where it is shown, screens or prices in it, version), so that a change tells which film is old.
- One person with one phone: what holds the phone, what holds the thing, how they finish it alone (cut and words in a free app such as CapCut or the editor of TikTok) if they do not send you the clips (`references/editing.md`, "Filming with a phone").
- **Then read it as a stranger who wants to catch you.** Add up the seconds. Does the film do what it promises (a film "to brush along for two minutes" has two minutes of brushing, not 78 seconds)? Is a number from the user or their client about the same thing as the sentence it goes into (tons of plastic are not tons of microplastics)? Would you tell a friend the same about safety?
- No figures that they cannot check. The prices and drawing times in this skill belong to films made with this kit: use them for your own planning, never as "comparable films cost …".
- At the end what you still need from them (the questions of section 2, when they were not asked yet), and what happens when nobody answers.

### What the user sees, and when
Somebody who hears nothing for half an hour thinks that it is broken; somebody who is asked five times gives up. The way stays the same for every film:

| When | They get | They do |
|---|---|---|
| at once | how you understand it, and the page with the questions, your recommendations ticked, the styles as pictures | tap, write, or only "OK" |
| after about 10 minutes | the text to read, and two or three real stills to choose from, one recommended | correct facts, choose; with "just do it" you go on at once |
| half-way | the draft with voice and music (`sound`, then `draft`) | nothing, unless something is wrong |
| end | film, cover, text for the upload, what is not perfect, at most three suggestions | listen once, upload |

- Write as to a person who makes no films, in their language: what is new, then what you need from them, if anything. No commands, names of tools or numbers like LUFS: "as loud as other videos".
- Before a step of more than a few minutes say how long it takes (measured, not guessed) and that they need not wait. Go on with all that does not depend on an answer; a new question waits for the next message.
- A wish that comes later: say what it changes and how long it takes. Only what it touches is made again. "Stop" costs nothing: one sentence tells where it stands.

## 3. A film

```bash
python3 "$SKILL/scripts/new_film.py" my-film --length 1:30 --title "…"   # the length that was agreed; example/ shows how scenes are written
cd my-film && python3 tools/film.py doctor && python3 tools/film.py setup
python3 tools/film.py --help                                  # every step has a command
```
`--size 1920x1080` for YouTube. The language comes from the title, or `--lang th`. `--example` makes the finished example itself (26 seconds, 9:16) into a film: `film.py all` draws it in two minutes, a good test of a new computer.

What you fill in: `script/brief.json`, `film.json` (colours, chapters, rooms), `script/facts.md`, `script/script.json`, `film/things.js`, `film/scenes/<id>.js`, `film/scenes/cover.js`, `sound/plan.json`, `script/page.md`.

Work in this order. Each step has a gate: do not go on before it is true, because mistakes get ten times more expensive with every step.

| # | Step | Read | Gate |
|---|---|---|---|
| 0 | **Brief** → `script/brief.json`. Its scenes may still change with the text | questions.md, brief.md | `film.py brief` says complete; whoever watches this would send it to a colleague under their own name |
| 1 | **Purpose and facts** → `script/facts.md` | release.md 1, rights-safety.md | what this kind of film needs is in the plan; every claim has a source that you opened; where you cannot look things up, it is marked "to check", and the film is not finished before somebody did |
| 2 | **Text** → `script/script.json`. Write three beginnings and take the one that you would stop for; write the last line before the middle | script-voice.md; built-film.md, *Somebody to watch*, *The opening first*, *The end* | one thing or one figure is followed, gets into trouble and comes back changed at the end (*Somebody to watch*; with a face only when the look in the brief is `figure`); read aloud it sounds like a person; each line has a picture; the end comes back to the beginning; `film.py time` has no `look` on the text that you cannot answer |
| 3 | **Style**: the one of the twelve that was chosen, `film.py style NAME`; built film: photos of the thing for you to learn from, skies and rooms; film of footage: clips for each line (`tools/find.py`); colours, font, room in `film.json`; two or three *real stills* of the first scene | styles.md, design.md, film-kit.md "Footage" | the user has chosen one (skip when they said "just do it"; then choose and say why) |
| 3b | **Which world, and who plays the main thing** (built film). Write for each shot in one line where it is, what happens in it and how one gets there from the last (*Changes that tell*); the ground in another hue than the subject; 30 seconds are 6 to 8 shots, 1:30 about 20. Inside, tiny or slow: everything in one 3D world. Animal, person, food, cloth, craft, place: real photos, `film.py photo NAME FILE`, `film/looks.js`. Plant, machine, building: a model, `film/things.js`, `film.py model NAME --photo REAL.jpg`: five ages, three distances, beside the real one. The look "real things": scanned things, `tools/find.py WORD --thing`, `film/real.js`, after `example/real_things.js` | built-film.md; film-kit.md, *Real things* | the lines read as one journey; a stranger says at once what the thing is (and what the figure feels) and does not say "3D" or "toy"; not after three rounds: photos play it |
| 4 | **Voice and times**: `film.py voice`, `time` | script-voice.md | no word is missing; `time` says that the length is as agreed (it lets 4 seconds pass, in long films 12 %; a place with a hard limit, 15 or 60 seconds, wants less) |
| 4b | **The opening alone**: the first 20 to 25 seconds whole, with voice and sound (`draft hook`), after `example/opening.js`; then the end, after `example/outro.js`, before the middle | built-film.md, brief.md | `film.py gate`: somebody who did not build it sees it beside good films without knowing which is yours, and it passes (brief.md, *The gate*); other scenes are not drawn before. The user has seen it (skip when nobody is there). Weak: throw the shot away, do not mend it |
| 5 | **Scenes**, one after the other: write, `look NAME scene`, look at the sheet, correct | film-kit.md, design.md | the picture shows what is said and fills the screen; built film: something happens in every shot, half of the changes are made by the picture itself (`P.fly`, it opens, it is wiped away), the others by `via`, never one kind for more than half; another distance than before; with footage: two thirds of the seconds are moving clips, hard cuts, no photo over 3 seconds (`full()`); `keep` names the subject |
| 6 | **Draft**: `film.py layout`, `film.py look c cut` (every change of shot), then `film.py draft` | | layout has nothing to tell (also no `look … empty band`); for each `look` of `draft` (seconds that stand still, one kind of change, long shots, the end) you changed something or can say why not; the stamp test shows one film (built-film.md, *One world*); you looked at *every* sheet; somebody who did not build it looked too and gave the twelve points (built-film.md, *Fresh eyes*); what stood under 8 is made anew, **two rounds at least, also for 30 seconds**: the first draft is never the film |
| 7 | **Moods and package**: `sound/plan.json`, `cover.js`, `script/page.md`, `my-film/assets/credits.json`; `film.py cover` | sound.md, release.md 2–4 | cover works at 150 pixels wide; title, description and label fit the place |
| 8 | **Finish**: `film.py all` (in the background with the longest time limit) | | ends with "all fine" |
| 9 | **Look at the finished film** as a whole, correct, `all` again | lessons.md | see section 5 |

How long the drawing takes (fast Mac, two studios): 2 seconds for each second of film with simple scenes, 9 with a furry, glossy 3D figure. Draw one short scene (`film.py render hook`) and multiply; tell the user when it is more than a few minutes.

If something stops: run the same command again, it goes on. `film.py status` tells what is missing or old. Commit (when the folder is in git) after text, voice, each scene and the finished film.

Rules for scenes, because everything else depends on them:
- Seconds come from the voice: `S.w(line, word)`, `S.L(line)`, never numbers by hand.
- The same second always gives the same picture: no counters, no `Math.random()`.
- Every shot with a subject returns `keep: [P.box(thing, 'name')]`: the check for words on the subject is blind without it, and that was the most frequent mistake in all films.
- Things shared by scenes live in `film/things.js`. After a change there all scenes are drawn again: collect corrections, look with `look`, draw once.

## 4. An edit

For work on recorded footage take the skill `video-editing` when it is installed: one file describes the whole edit there, and it hears words, joins several cameras and levels speakers. What is here is the short way for when it is not, and for pieces that go into a film. Ask for the length here too, after `probe`: say how much is left without pauses and what you would keep.

Read `references/editing.md`. In short: `probe` and a contact sheet of everything first, then `cut` → `quiet` → `join` → `reframe` → `loud` → `music` → `captions` → `small`, each step a new file (`hide` covers private things, `mend` takes a wrong picture out), the source never touched.

```bash
python3 "$SKILL/scripts/edit.py" --help
python3 "$SKILL/scripts/sheets.py" talk.mov edit/sheets --every 2
```
Screen recordings and phone videos show private things: look for them, tell the user, cover them (`hide`).

## 5. Before you say "done"

Programs do not see whether a film is good, and you do not hear it. So:
1. `film.py check`, or `video_check.py out.mp4` for an edit: all lines `ok`; for each `look` say why it is fine.
2. Look at the whole result, every half second (`tools/sheets.py out/x.mp4 build/look/final --every 0.5`, then every sheet). Anything touching, cut off, pale, misspelt, upside down, without connection to the words? One kind of mistake is usually there more than once.
3. Compare with the request, word by word: the agreed length, shape, language, subject, wishes.
4. Read the text on the cover and the first three seconds as a stranger.
5. Go through the "You" lines of `references/lessons.md`.

Then hand over: the film, the small one, cover, subtitles, description, where they are, how long the film is, what is not perfect, that a person should listen once, and at most three suggestions from `references/release.md` section 5 that help this user. Never say that something was checked when it was not.

**When they have said how they like it,** keep it for the next film: `tools/taste.py --liked "…" --when "films for …" --said "their words"` (`--disliked`, `--set questions=short length=1:30`). Only what they said or chose, only what will be so in the next film too, never a client, a name, a figure. It goes into their `house-style.md`, not into this skill, and `film.py brief` shows it before the next film. Tell them in one sentence what you wrote down; `--forget N` takes it out.

## 6. What makes these jobs expensive
Not the drawing, the conversation: films of five to six minutes took 50 to 110 million tokens (36 to 84 dollars) when everything was built from nothing. Keep outputs short (long ones into a file, then its end), look at sheets instead of single pictures, put many corrections into one step, wait for the end of background work instead of asking again and again, and start a new session for a new film. `scripts/tokens.py --since <start>` tells what a job in Claude Code has cost. If the user asks what a film *of yours* will cost: these numbers were measured on three films with a large model (say that with them), they are the upper end; with this starter it should be much less, and it grows with the length. Asked about their own way of making films: no numbers from here, tell them how to measure one film.

## References
- `references/questions.md`: everything that is asked before a film, how (`scripts/ask.py`: page, cards, text), and what to do when nobody answers.
- `references/brief.md`: what to find out before a film, which look suits whom, `script/brief.json`.
- `references/lessons.md`: every mistake that was made, why, what stops it now. Once before the first film, once before the end.
- `references/built-film.md`: from one line to a film like the three that this comes from: what they look like, whom one follows, how one picture leads to the next, how the main thing is built, twelve points.
- `references/design.md`: structure, words, Burmese type, colour, light, camera, cover.
- `references/script-voice.md`: script.json, writing, voices, own recordings, one finished recording for the whole film, talking heads.
- `references/film-kit.md`: how to write scenes; list of everything in the kit; what to do when a picture is wrong.
- `references/sound.md`: moods, names of effects, loudness.
- `references/editing.md`: recipes for footage, filming with a phone, subtitles, other editors.
- `references/release.md`: what each kind of film needs (product, advertisement, how-to, children, shop screen …), what each platform wants, the standards with their sources, websites, what to suggest. Its section 1 before the text, the rest before the end.
- `references/rights-safety.md`: licences, people, claims, what leaves the computer, keys.
