# Lessons: every mistake that was made, why, and what stops it now

From three finished films (five to six minutes, upright, Burmese voice, 3D and photo collage), eleven rounds of review and many interruptions. Read it before the first film; go through the list again before you say "done".

"Tool" = the starter does it for you. "You" = no program can see it, look yourself.

## Contents
1. The work stops half-way · 2. Words and signs · 3. Picture · 4. Voice and time · 5. Sound · 6. Facts, rights, privacy · 7. Hand-over · 8. Working with the user · 9. Cost

## 1. The work stops half-way
| What happened | Why | Now |
|---|---|---|
| Drawing was stopped three times and began again from zero | one long run, no memory of what was done | Tool: scenes are drawn in pieces of one second, each with a note of what it was made from. A browser that dies is started again (three tries for each scene), the computer is kept awake (not with a closed lid: leave it open, cable in). After anything else `film.py render` or `all` goes on |
| A reviewer found "no finished video" although everything was nearly there | improving went on for hours before the first complete film | You: get to a complete film early (draft → render → finish), commit, then improve |
| Studios died after 30 minutes | the agent's limit for commands in the background | You: give long runs the longest limit there is, run them in the background, never detached (`nohup`, `disown`): nobody can stop or see them then |
| The computer froze, everything was 20 to 50 times slower | other programs used the memory, it swapped | Tool: `doctor` and `render` tell load, swap and disk first |
| Two films drawn at the same time made a laptop so hot that it slowed itself down, and took a third of its battery in half an hour | each one took all the cores and the graphics card | One film at a time on one computer, the next one after it; plugged in. Tool: `film.py` lets other programs go first and says when it runs on battery |
| A finished film was refused: "not what the studio draws", three scenes, evenly 7 % darker | the check drew its pictures with 8 lamps each, the film with 24 | Tool: `check` draws with as many as the film. You: `look` (8) and `draft` (2) are quick, not exact: judge how bright a 3D scene is with `look NAME scene --n 24` |
| `build/` and `node_modules` were gone one day | they are not in git, and may go at any time | Tool: `setup` + `all` make everything again; only the voice cannot be made again, so its takes are kept in `my-film/assets/voice` |
| An error was hidden, the script went on with old files | `command \| tail` hides the exit code | You: `set -o pipefail`, or write to a file and look at the end of it |
| Changing one shared file made every scene old, five times in a row | each small correction was drawn at once | You: collect corrections, look at them with `look`, draw once at the end |

**Somebody has their own way of drawing films and it dies half-way?** The same idea helps there: each picture must depend on its second alone (no unseeded `Math.random()`, no real clock, nothing remembered from the picture before); draw pieces of 1 to 2 seconds into their own files under a temporary name, rename when complete, skip what is there; the same settings and a keyframe first in each piece, then join with ffmpeg `concat` and `-c copy`; a new browser every few minutes; a loop that starts it again by itself, with an end (`for n in 1 2 3 4 5; do node render.mjs && break; sleep 5; done`), so that a crash at night costs seconds; keep the computer awake (`caffeinate -i`, `systemd-inhibit`; lid open, cable in). Saving each frame as a picture and encoding once at the end is the simplest for somebody in a hurry, and a crash loses nothing: take it when the disk is big enough (measure ten frames, multiply, look at the free space: often tens of gigabytes), pieces when it is not. Throw away the pieces of a scene that was changed. With a deadline count back from it: seconds for one frame × frames, plus one whole run in reserve; two or three copies on different pieces help as far as the memory goes, try 100 frames first.

## 2. Words and signs (the most frequent mistakes, found in every film)
| What happened | Why | Now |
|---|---|---|
| Labels, numbers and crosses lay on the subject (nail, fruit, face) | placed for the first picture of the shot; then the camera moved in | Tool: `layout` looks at start, middle and end of each shot. It needs `keep: [P.box(thing, 'name')]` in the scene. You: write `keep` in every shot that has a subject |
| Words of two sentences on each other for half a second | the old line was still leaving | Tool: a line leaves before the next one comes; `layout` tells the rest |
| Two rows of a title touched | Burmese letters go far below the line (ြ ု ူ ွ ္ and the digits ၂ ၃ ၄ ၅ ၇ ၉): about a quarter of their size; marks above need as much | You: rows of a title at least 1.35 × the size apart; the kit measures real ink for spoken words |
| Text in a pill looked cramped in large sizes | fixed padding | Tool: the padding grows with the text |
| White words on a pale ground, orange on grey | chosen on a dark test picture | Tool: contrast under 3 is told. `on: 'dark'` for dark grounds; else ink with a light halo |
| Mistakes were not seen on contact sheets | thumbnails of 190 pixels | You: `look` and `draft` make 300 pixels wide pictures. Look at every sheet, not at one of five |
| Words under the buttons of TikTok and Reels | the lower third and the right edge belong to the app | Tool: `layout` knows the safe area (1080 × 1920: x ± 480, y −662 … 797) |
| The title of the cover was cut off in the list of videos | lists show only the middle 3:4 | Tool: `cover` checks it. You: one subject, one title of two to four words, nothing busy behind it |
| Two words came out in another font | the font was not loaded when the first word was drawn, or it has no such sign (°, ·, ≈, → are often missing) | Tool: fonts are loaded before anything is drawn. You: look at every special sign once |
| Subtitles broke a Burmese word at the end of a row, or ran over three rows | browsers may break Burmese after every syllable | Tool: `edit.py captions` keeps words whole and takes smaller letters until two rows are enough |
| The label named another stage than the picture showed | text and picture were written apart | You: read each sign and ask "is that what I see?" |

## 3. Picture
| What happened | Why | Now |
|---|---|---|
| The whole first film was upside down | rows of WebGL come from below | Tool: `same` compares the film with the studio, also turned over |
| A hard, thin shadow or a white spot jumped over a table | one of the 24 lamps of a frame mirrored in a half-shiny surface | You: large surfaces that receive shadows get `spec: 0`; judge stills with `--n 24` before the last run |
| Subject cut off at the edge | the camera was set for 16:9 | Tool: `layout` tells it for things in `keep` |
| A film with everything right in it lost clearly against a simple one (blind, the same subject) | photos and clips in boxes on a dark ground, flat drawings, a whip or zoom at each cut; the other had clips over the whole screen, hard cuts, the question in the first picture | Tool: `full()` fills the screen, sets the words and warns of long photos; `layout` tells of empty bands. You: film-kit.md "Footage" |
| Colours of footage a little wrong, and pale in some players | pictures were turned into jpg and video with the rule for the other one (BT.601, BT.709); newer ffmpeg forgets two of three labels | Tool: converted and labelled everywhere now; `edit.py color` measures and mends files of others |
| Things that moved like slides | everything came with the same fade | You: at least three ways to come in, cuts on the word, one move of the camera in each shot |
| Things hung in the air before a landscape | a sky photo has no floor | Tool: `stand` lays its ground flat, `catcher` takes the shadow |
| In a fast change of shots the picture was seen upside down or twice for a moment | what lay outside of it was filled with its mirror image | Tool: the edge is drawn out in every change now. You: `look c cut` shows every change |
| Grass, people, hands, water and clouds from code looked like toys, also in a film that passed every check | many things were built a little instead of one thing well | Tool: `find.py` finds free footage and photos; `model.js` has stems, leaves, crowds and surfaces. You: one main thing, photos when it lives, 3D when it is a plant, a machine or a building, worked on until it passes its gate; everything around it is photo, sky or clip (built-film.md) |
| Films made with this kit came out smaller than the three it was made from, though these had begun with one sentence too | the kit sent every subject that a camera can film to free clips, and its tests had half an hour; the three had 3½ to 5 hours, a main thing built for each, and rounds of looking | You: one line is a full order. Choose the way by what the film tells, not by what is quicker; the measure in built-film.md shows when a short cut was taken |
| A film about silk made with this kit from one line was refused by its user: "all of it is bad, voice, sound, text and 3D" | a real animal was modelled in 3D and looked like a toy with grey patches; six real photos were used where the three good films had 40 to 70, though better ones had been found; the text was a list of facts; the free flat voice; one round of one hour, and faults were patched instead of thrown away | Tool: `film.py photo` cuts the subject out of a photo, `looks.js` makes it breathe, burst out, fill the screen; `example/opening.js` shows 22 seconds of it. You: whatever lives, is eaten, worn or made by hand is played by photos or clips; the opening alone comes first and the user sees it (SKILL.md 3, step 4b); for each shot: keep or throw away |
| In built films the pictures stood beside each other without belonging together | this kit said "a hard cut is the normal change" for all films: true for footage, but in the three films that people liked 209 of 223 changes moved | Tool: `zoom` goes to a spot (`hit`), a disc stays while its thing changes (`held`), `iris`, `wipe`; `draft` counts the changes and says `look`. You: the table in film-kit.md, *Shots* |
| Blind, from the same line, a film made with this kit lost clearly against one made without it (77 to 87 and 77 to 90 of 120), although its opening, script and sound were better | 13 shots of 2.3 s that jumped between photos and a plastic-looking model; thin layers shown as thick bowls; the best fact in a small sign on the subject, and the check was told to be silent about it. The kit had asked for it: `draft` called for more photos and said nothing about too many shots | Tool: `draft` tells when built shots are too short and leaves a film in one 3D world alone; `layout` lists what was silenced; `'studio'` light for what shines; 3D no longer shrinks with a border in a change. You: built-film.md, *One world* |
| Blind again, another subject: lost again (81 to 92 and 74 to 91), though now one world with the better model and the better facts | nobody in it whom one follows: the worm had no face, was crossed out and never came back, in the other film it was accused, cried "not me!" and brushed its teeth at the end; seven of eight changes were the same zoom, and it smeared the words; red on red on red; a grey veil under the words; the end stood still; handed over after the first draft | Tool: words stand still while the picture changes, `style: 'outline'`, `P.fly`, `film/cast.js`; `draft` tells one kind of change used too often and an end that stands still. You: built-film.md, *Somebody to watch*, *Changes that tell*, twelve points, two rounds |
| The third time it won (94 to 84, 93 to 91), and the makers still found faults in the kit | words lost their dark edge over a sign, single dots much too bright became rings, a closed eye looked like a ball, an open mouth was cut by an uneven body, a row was made small to fit | Tool: all mended. You: what the judges still missed stands in built-film.md, *Fresh eyes* |
| The last seconds were the weakest: the film stopped, or read a slogan | the kit had an example for the beginning and none for the end | Tool: `recap`, `card`, `credits`, `example/outro.js`. You: built-film.md, *The end*, written before the middle |
| A list of facts, right and dull | nobody was asked anything, nothing was contradicted | Tool: `time` counts questions and turns, and looks whether the end comes back to the beginning |
| A twig of a model hung in the air, a seedling was a green cone, and nobody had seen it for days | the model was only looked at in its finished age, from the camera of its scene | Tool: `film.py model NAME --photo REAL.jpg`: five ages, three distances, beside the real one |
| Every shot had its thing in the middle, equally large; a third of the seconds stood still | each shot was looked at alone | Tool: `layout` tells three like framings in a row, `draft` measures what stands still. You: another distance in each shot, a sign that is drawn while it is said |
| Flash effects | white flash between cuts | Tool: `check` measures flashes (not more than three a second) |
| A black hole of half a second was not on the contact sheet | the sheet showed the picture before the next mark, not the one at it | Tool: sheets are exact now, `video_check.py` finds black and single wrong pictures at every frame |
| One picture of another shot flickered between two cuts, and nobody had seen it | a clip ended one picture too late; the check compared each picture only with neighbours of the same shot | Tool: `video_check.py` finds shots of one or two pictures too, and does not take a lamp or lightning for one |
| A film of real clips lost clearly against a chart (blind, three of three, the same order) | five free clips came again and again, words lay on cups and hands, signs in four colours; a potter stood for "what I paid" | You: every clip once, one and the same thing in all of them, a free half for the words. The chart had its own fault: nothing real for 45 seconds. Tool: `draft` asks for a real picture at both ends (styles.md) |
| The same chart film with a real shop at both ends won clearly against itself without (blind, three of three), and the shop was named as its weakest place | labels and a face made unreadable in single spots, a pot as large as a barrel, no shadow, a flat counter | Tool: `place()` puts the whole place a little out of focus and gives the table a grain and a shadow. You: true size, a shop that sells such a thing |
| A wide film on an unseen subject was only as good as one made without this kit (blind, one vote each, both "slightly") | words over faces and bodies, an ear in pure blue and pink that looked like a schoolbook, men at work with names on their gear where the text says "take your time", a hard end. Its own strong sides: the right place and the right people in the clips, the warning, everything needed to publish | Tool: in wide films the words stand low on the left at one edge. You: the three questions about people and the rule on colours in `film-kit.md`, *Photos and footage* |
| A glitch of one picture | a scene that was drawn with old code | Tool: `check` finds single pictures that do not fit, `parts` knows which scenes are old |

## 4. Voice and time
| What happened | Why | Now |
|---|---|---|
| Signs came at the wrong moment after the voice was changed | seconds were written by hand | You: only `S.w(line, word)`, `S.L(line).t0/.t1`, `S.t0/.t1`. Tool: `freeze` (before the new voice) + `clock.js` rescue scenes that have fixed seconds: script-voice.md, end |
| "The main problem is the sound", said the user of a film whose pictures were good at last | the kit took the free voice by itself: an mp3 of 48 kbit/s, flat, with nothing bright in it; the music of the first scene had no sound above 8 kHz either. All three films that people liked had Gemini | Tool: Gemini is the usual voice, `check` refuses the free one until the user agreed, three takes and a blind ranking, brighter moods and moves. You: ask for the account together with the length |
| Numbers were read wrongly | digits in the spoken text | You: numbers, units and foreign words are written as they are said in `say`, their reading goes under `read` |
| No take is like another | the voice is a model | Tool: takes are kept, chosen by number, checked by a second model that listens. A person should hear it once |
| Subtitles, chapters and length in the README belonged to an older version | written by hand | Tool: all of it comes from one `build/timeline.json` |

## 5. Sound
| What happened | Why | Now |
|---|---|---|
| Effects were late or missing | the list of events was older than the scenes | Tool: `finish` makes the sound again when anything changed |
| Music covered the voice | same loudness all the time | Tool: music goes down only where the voice is, most between 300 and 4200 Hz |
| Pauses sounded dead | absolute silence | Tool: a very quiet room tone |
| A trial was shown with a whistle from beginning to end, and the check said "all fine" | a test tone stood where the voice belonged; its loudness was right | Tool: `check` finds a tone, a hum or a whistle that never stops, `recording` refuses what is no speech. You: never show a film with a stand-in for its sound, better a silent one that says so |
| Quiet next to other videos | not measured | Tool: −14 LUFS, true peak under −1 dB |

## 6. Facts, rights, privacy
| What happened | Why | Now |
|---|---|---|
| Sources disagreed (three figures for one number) | the first hit was believed | You: two sources for each number, write the disagreement into `script/facts.md`, say "about" |
| A photo marked "public domain" was not | labels on Wikimedia can be wrong | You: open the page of the source and read the licence there. Tool: `page` stops when a used file has no licence |
| Files that no scene used stayed in the project | tried and forgotten | You: delete what is not used before the end |
| A brand name would have gone to another company with the text | a free reading voice is an online service | You: names under `private` in script.json are replaced before the text leaves |
| Health advice without a word of caution | it was "only" a tip | You: health, money, law: one sentence in the description, and what to do when it goes wrong |

## 7. Hand-over
Missing at the first "done": README, CREDITS, description, the small file for sending, subtitles. Tool: `finish` makes all of them. You: say where they are, how long the film is, what is not perfect.

A finished film of 5 minutes has 300 to 450 MB. GitHub refuses files over 100 MB: keep it out of a repository that will be pushed there, or ask.

## 8. Working with the user
- Show two or three style pictures (real stills of the first scene, not descriptions) before the whole film is built, with a recommendation. Everything after that costs hours when it is wrong.
- **The look was wrong for the people who watch**, though every check was "ok": figures with faces for owners of companies, refused as childish. Nobody had asked who watches or for a film they like, nobody had looked whether real things could be had, and the comparison with good films stood only in a sentence that could be passed over. Tools: `film.py brief`, nothing is spoken or drawn before it is complete; `film.py gate`, only the opening is drawn until somebody who did not build it has put it beside good films. You: brief.md, *The look*.
- **What the second film had, the liked one:** scanned things in their true size on a real desk, one warm lamp and a thin edge of light, street lights far behind, two finishes of metal, three to six words at the left, a camera that never stands and never hurries, effects well under the voice, and the voice of the original as it was. Tool: `film/real.js`, `find.py --thing`, `film.py recording`. Its first version was still weak: 15 of 16 changes were bare cuts, the thing stood at the right in a quarter of the height in nearly every shot, the coins were flat yellow. What helped: close-ups of an edge or a hand of a watch, cuts between two like shapes (coin, dial, compass), worn metal, clips of real places in between.
- Ask once, everything, with recommendations that are ticked already (questions.md, `ask.py`); a second round of questions costs more goodwill than a wrong guess that was shown. With three questions the owner got the same dark table each time and asked for a form with choices. The length of the film before is no answer. `new_film.py` wants a length, `film.py time` and `check` compare with it.
- When the answer is only text (a plan, a script, advice), this kit is no advantage by itself: judged blind it lost three times against answers without it, and won only after these were corrected: talk about the way of working, no ready text for the post, prices from here quoted as facts, no first step for today. What won: who does what on which day (look at the calendar, holidays too), words that can be pasted, an example that can be done in this season. So answer the question first, as briefly as somebody who knows the trade would, and leave the kit out of it.
- A reviewer's finding is a claim. Look at the place in the film first; correct what is real, say why the rest is none. The same kind of mistake is usually in other scenes too: look for it there.

## 9. Cost (measured with a large model, in tokens and US dollars)
| | Tokens | $ |
|---|---|---|
| Film of 6 minutes, everything built from nothing | 51 M | 36 |
| Film of 5 minutes with a 3D figure, five rounds of review | 114 M | 84 |
| One round of review with redrawing | 11 – 19 M | 10 – 15 |
| Voice of 5 minutes, several takes (Gemini) | | 0.15 |
| Drawing, music, effects | 0 | 0 |

Nearly all of it is the conversation itself, read again with each step. So: many corrections in one step, short outputs (write logs to files), pictures on sheets instead of one by one, no waiting loops, a new session for a new film. A film every week: keep the things, colours and the closing card of the first one as a small kit of your own (`film/things.js`), the second film then costs mostly its text and pictures. With this starter a new film should cost a fraction of the first ones: say "should", and give the numbers above as the upper end.
