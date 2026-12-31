# Text, voice, times

## Contents
Order · script.json · Writing · Voice engines · Choosing a take · Own voice or talking head · One recording for the whole film · Without a voice · After a change

## Order
Facts → text → voice → times → scenes. Pictures follow the voice; the other way round everything is built twice. Get the good voice first, also for the opening that the user sees: a film is judged by its sound before its pictures. (While nobody has an account yet, `edge` is enough to build with: scenes that use `S.w()` move along when the real voice comes.)

`script/facts.md` first: every number and claim with a source that you have **opened**, two sources for figures, disagreements noted. Prefer offices, universities, papers, makers of the thing; not blogs that copy each other.

## script.json
```json
{"voice": {"engine": "gemini", "name": "Leda", "style": "warm, playful, telling a friend something surprising, unhurried"},
 "read": {"၉%": "ကိုး ရာခိုင်နှုန်း"},
 "private": {"Brand Name": "that shop"},
 "scenes": [{"id": "hook", "before": 0.8, "after": 1.2, "lines": [
   {"say": "ထုထည်က ကိုး ရာခိုင်နှုန်းလောက် ပိုကြီးလာတယ်။", "show": "ထုထည်က | / *၉%* | လောက် | / ပိုကြီးလာတယ်", "wait": 0.3}]}]}
```
- `say`: what is spoken. Numbers, units, abbreviations as they are read aloud.
- `show`: the words on the screen, in the order they are spoken. `|` parts what comes one by one, `/` starts a new row, `*word*` is the big one. Every part must be found in the spoken text (or through `read`), else `time` stops and says which.
- `read`: how something on the screen is said. `private`: names that must not go to another company.
- `before`/`after`: quiet around a scene. `wait`: seconds more before a line, negative takes a pause out.
- `id`: small Latin letters; it is the name of the file `film/scenes/<id>.js`.

## Writing
Write for the ear: read it aloud. One thought for each line, mostly 3 to 4 seconds, never over 7. Talk to one person. Ask, then answer. Concrete before abstract ("as heavy as a cat", not "4 kg"). Delete each sentence that no picture needs. **A list of facts is no script.** Between two facts stands a question, a contradiction ("But …"), a wait ("Guess."), or something from the life of the viewer (their market, their bridge, their grandmother's cloth). Test: cover the pictures and read three lines; is there a reason to hear the fourth? The first 25 seconds and the last: built-film.md, *The opening first*, *The end*.

`film.py time` counts what can be counted (Burmese and English) and says `look`: nobody is asked anything in the first four lines; less than one turn a minute; a line that is too long; an end that takes up nothing of the beginning or does not speak to the viewer. The three films that people liked pass it, the one that was refused does not. What it cannot count, for each scene:
- **What does the viewer believe now that is wrong?** Say that first, then "but". A fact that corrects nothing is forgotten.
- **A number stands beside something they know**, in the same line: not "1,200 metres" but "as long as the bridge at home"; not "336 billion", but "40 for each person on earth".
- **Short after long.** After two lines of 4 seconds one of a second ("In a month?" "No.").
- **It happens to somebody.** Not "bacteria turn sugar into acid" but "these ones here love sugar. And what they leave behind is acid." The voice accuses, asks, comforts the one figure of the film (built-film.md, *Somebody to watch*), and at most twice the figure answers itself, in a bubble, in a pause.
- **A door to the next scene** in the last line: a question, or "but one thing is still missing".
- **One person speaks to one person**: say it aloud to somebody; every word that you would not say there goes out. Do not promise in the title what the film does not show.

Burmese: spoken endings (တယ်၊ ပါတယ်၊ နော်), no written style; foreign words the way people say them; let a native speaker read it when the film is for publishing.

## Voice engines
| `engine` | Quality | Needs | Where the text goes |
|---|---|---|---|
| `gemini` | the usual one: sounds like a person, also in Burmese | an account of the user, see below | Google |
| `edge` | flat, 48 kbit/s, dull (4 to 14 dB less above 3 kHz than voices of Gemini): only to build with; `check` refuses a film with it until the user has heard it and agreed (`"agreed": true`); `"reader": "my-MM-ThihaNeural"` (man) or `my-MM-NilarNeural` (woman) chooses the voice, `"rate": "+8%"` the speed | nothing | Microsoft (an unofficial service, for drafts) |
| `file` | a real person | recordings in `assets/voice/takes/<scene>.wav` | nowhere, with `"reader": false` |
| `none` | – | – | nowhere |

**Ask the user for the account, in the same message as the length.** One of these is enough; it goes into the environment or a file, never into the chat, a file of the film or a commit, and you do not look for keys on the computer:

| The user has | Set |
|---|---|
| a key of AI Studio (aistudio.google.com, "Get API key"; the quickest) | `GEMINI_API_KEY` |
| a key of Google Cloud's Agent Platform (Vertex AI) | `VERTEX_API_KEY` |
| the JSON file of a service account that may use Vertex AI | `GOOGLE_APPLICATION_CREDENTIALS=/path/account.json` (or an `.env` with it: `VERTEX_ENV_FILE`) |

More than one is set on this computer for other work? Then the program stops and asks which one is for this film (`VIDEO_ACCOUNT=GEMINI_API_KEY`), for one pays and gets the text. It prints the name of the one it uses.

> For the voice I would take Google's, it sounds like a person; the free one is flat and people hear it. For that I need one of these: a key of AI Studio, a key of Agent Platform (Vertex), or the JSON file of a service account. A film of five minutes costs about half a dollar, with three takes of everything. Put it into a file and tell me where it lies, please not into the chat.

Prices of the makers (from January 2027): $18 for a million tokens of speech, 25 tokens a second, so $0.027 for a minute of one take; with three takes and the listening about ten cents for a minute of film. Look again before you name a price.

Model names change: when a call fails with "not found", look at the current documentation of the service, then set `"model"`.

**Which voice:** `voice.py --try Leda Charon Sulafat` reads the first scene with each, twice (`voice.py end --try …`: another scene), and `voice_check.py build/voice/try/*.wav` ranks them. Liked for Burmese: `Leda` (young, bright; daily life, beauty, a story for phones), `Charon` (calm narrator; nature, technology), `Sulafat` (warm storyteller).

**How it speaks:** `style` is a few words on the delivery ("warm, curious, unhurried, playful at the questions"). Not who the person is (age, sex, accent, a name: choose another voice for that), not a list of wishes: long styles make the voice drift, and "amused" or "funny" makes it giggle and a quarter longer ("warm, curious, lively, quick, playful at the questions" was good). In `say`: a question gets a question mark, also in Burmese (`ဝါဂွမ်းကလား?`), so that it sounds like one; `<short pause>` after a question that the viewer shall answer; `<breath>`, `<sigh>`, `<laugh>` once in a film, not in each scene. The tags are not shown and not in the subtitles.

The words get their times by comparing the voice with the reading of `edge`, whose word times are known (dynamic time warping, good to about 0.05 s). With `"reader": false`, or without internet, times are estimated from the sound (about 0.25 s). A slow or deep voice can be far off at a word: `film.py look` at the second of each strong word. What comes at the wrong moment gets its time by hand, `"hits": {"နှစ်ထောင်": 3.42}` beside `say` and `show`: the piece of `show` as it is written there, and the second in the take of this scene.

## Choosing a take
Never take the first one: two takes of the same voice, text and style got 57 and 93 points of 100. `film.py voice` makes three of each scene, then a model listens (`tools/voice_check.py`): what differs from the text ("same" under .97: look at `diff`; rare words are the ones that go wrong, `ထဘီ` became `ထပင်` in two of eight), a word that it calls wrong costs a take its points, and a ranking in which it does not know which take is which. The winner is kept in `my-film/assets/voice/chosen.json` and used; `"take": 2` in a scene, written after a person has listened, overrules it (take it out when the text changes: the numbers begin again). When the listener could not rank, nothing is recommended and `time` stops until somebody has chosen. What was heard once is not paid for again. Is a word wrong in all of them? Write it the way it sounds, or say it with another word. A machine that listens does not replace a person: let the user hear `build/voice/voice.wav` before the film is drawn in full.

## Own voice or talking head
`"engine": "file"`: one recording for each scene, cut out with `tools/edit.py cut`, with the text that is really spoken in `say`. Clean it first (`edit.py loud --clean`). For a person in the picture: `film.py clip me footage/me.mov`, then in the shot `const v = await clip(s, 'me', { h: H, start: L(0).t0, from: L(0).src })`: `src` is the second in the recording where the line begins, so lips and voice fit also when pauses were taken out. One clip for each line in that case.

## One recording for the whole film
A talk, a lesson, a podcast, a film that gets new pictures, and the voice is to stay as it is: nothing is spoken again, cut or moved. `python3 tools/film.py recording talk.m4a talk.srt hook=0 cause=0:41 end=2:10` takes the subtitles as the text and the scenes with the seconds at which they begin (`.srt` or `.vtt`); second 12.4 of the recording is second 12.4 of the film. Then:
1. `original` in the brief: the file, `"used": ["voice"]`, and the words with which the user said that it may be used. Nothing is drawn before. A voice is not copied by a machine, and nothing is put into the mouth of somebody who did not say it.
2. Read the text against the sound: subtitles made by a machine hear names, numbers and foreign words wrongly. Correct `say` and `show`; `at` and `to` only when a line begins too early.
3. `film.py time`. A line is right to a quarter of a second, the words in it are spread by their letters: a sign that has to hit one word wants a short line of its own.
4. The recording has pauses, coughs, a jingle, or only its best minute is wanted: cut it first (`tools/edit.py`), then take it.

## Without a voice
`"engine": "none"`: lines stand as long as people need to read them, `secs` sets it by hand. Music is louder then by itself.

## After a change of the text
`voice`, `time`, `status`. Only scenes whose words or times changed are old; scenes that only moved along still fit.

**A new voice for scenes with seconds written by hand** (12.4 instead of `S.w(line, word)`): never multiply all numbers with new length / old length, pauses stretch differently from words and the middle drifts by a second or more. Keep the numbers and move the clock:
1. `film.py freeze` **first**, while `build/timeline.json` still belongs to the old voice (later it would keep the wrong times).
2. Then `voice` and `time`. `film/clock.js` now goes from the old seconds to the new ones, straight from word to word.

In a film that was not made with this starter let a small script do the same, not a person with a label track: times of all words of both recordings (Whisper with word times, or the times that the voice service gives), the words of both matched in their order (Python's `difflib`), which gives pairs [old second, new second], and every written second goes through a straight line between its two neighbours, in one function that all scenes use. Count what was moved (160 numbers in, 160 out), keep a copy, run it once, watch seconds after the end of the old voice (they move by the same amount as the end). How long a movement lasts (a fade of 0.5 s) is not moved. Music, effects and subtitles need the new times too, and the film has another length: tell it.
