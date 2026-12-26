# Text, voice, times

## Contents
Order · script.json · Writing · Voice engines · Choosing a take · Own voice or talking head · Without a voice · After a change

## Order
Facts → text → voice → times → scenes. Pictures follow the voice; the other way round everything is built twice. (A first version with the free voice `edge` is fine for building: scenes that use `S.w()` move along when the final voice comes.)

`script/facts.md` first: every number and claim with a source that you have **opened**, two sources for figures, disagreements noted. Prefer offices, universities, papers, makers of the thing; not blogs that copy each other.

## script.json
```json
{"voice": {"engine": "edge", "name": "Leda", "style": "a warm, curious young woman who explains something to a friend"},
 "read": {"၉%": "ကိုး ရာခိုင်နှုန်း"},
 "private": {"Brand Name": "that shop"},
 "scenes": [{"id": "hook", "before": 0.8, "after": 1.2, "take": 0, "lines": [
   {"say": "ထုထည်က ကိုး ရာခိုင်နှုန်းလောက် ပိုကြီးလာတယ်။", "show": "ထုထည်က | / *၉%* | လောက် | / ပိုကြီးလာတယ်", "wait": 0.3}]}]}
```
- `say`: what is spoken. Numbers, units, abbreviations as they are read aloud.
- `show`: the words on the screen, in the order they are spoken. `|` parts what comes one by one, `/` starts a new row, `*word*` is the big one. Every part must be found in the spoken text (or through `read`), else `time` stops and says which.
- `read`: how something on the screen is said. `private`: names that must not go to another company.
- `before`/`after`: quiet around a scene. `wait`: seconds more before a line, negative takes a pause out.
- `id`: small Latin letters; it is the name of the file `film/scenes/<id>.js`.

## Writing
Write for the ear: read it aloud. One thought for each line, mostly 3 to 4 seconds, never over 7. Talk to one person. Ask, then answer. Concrete before abstract ("as heavy as a cat", not "4 kg"). Delete each sentence that no picture needs. Do not promise in the title what the film does not show.

Burmese: spoken endings (တယ်၊ ပါတယ်၊ နော်), no written style; foreign words the way people say them; let a native speaker read it when the film is for publishing.

## Voice engines
| `engine` | Quality | Needs | Where the text goes |
|---|---|---|---|
| `gemini` | best, natural, also Burmese | `VERTEX_ENV_FILE` or `GEMINI_API_KEY`, set by the user | Google |
| `edge` | clear, a little flat; `"reader": "my-MM-ThihaNeural"` (man) or `my-MM-NilarNeural` (woman) chooses the voice, `"rate": "+8%"` the speed | nothing | Microsoft (an unofficial service, for drafts) |
| `file` | a real person | recordings in `assets/voice/takes/<scene>.wav` | nowhere, with `"reader": false` |
| `none` | – | – | nowhere |

Ask the user for the account; do not look for keys on the computer, do not write them into a file of the film. Model names change: when a call fails with "not found", look at the current documentation of the service, then set `"model"`.

`style` is a description of a person and a mood, not a list of technical wishes. Voices that were used for Burmese and liked: `Charon` (warm narrator, for nature and technology; style "warm, curious nature documentary narrator, natural unhurried pace, clear") and `Leda` (young, bright, for beauty and daily life). Try others with one short scene first.

The words get their times by comparing the voice with the reading of `edge`, whose word times are known (dynamic time warping, good to about 0.05 s). With `"reader": false`, or without internet, times are estimated from the sound (about 0.25 s).

## Choosing a take
`voice --takes 3`, then `.venv/bin/python tools/voice_check.py` lets a model listen and tells what differs from the text; "same" under .93 means look. Set `"take"` for each scene. A machine that listens does not replace a person: offer the user the voice once before the final drawing (`build/voice/voice.wav`).

## Own voice or talking head
`"engine": "file"`: one recording for each scene, cut out with `tools/edit.py cut`, with the text that is really spoken in `say`. Clean it first (`edit.py loud --clean`). For a person in the picture: `film.py clip me footage/me.mov`, then in the shot `const v = await clip(s, 'me', { h: H, start: L(0).t0, from: L(0).src })`: `src` is the second in the recording where the line begins, so lips and voice fit also when pauses were taken out. One clip for each line in that case.

## Without a voice
`"engine": "none"`: lines stand as long as people need to read them, `secs` sets it by hand. Music is louder then by itself.

## After a change of the text
`voice`, `time`, `status`. Only scenes whose words or times changed are old; scenes that only moved along still fit.

**A new voice for scenes with seconds written by hand** (12.4 instead of `S.w(line, word)`): never multiply all numbers with new length / old length, pauses stretch differently from words and the middle drifts by a second or more. Keep the numbers and move the clock:
1. `film.py freeze` **first**, while `build/timeline.json` still belongs to the old voice (later it would keep the wrong times).
2. Then `voice` and `time`. `film/clock.js` now goes from the old seconds to the new ones, straight from word to word.

In a film that was not made with this starter let a small script do the same, not a person with a label track: times of all words of both recordings (Whisper with word times, or the times that the voice service gives), the words of both matched in their order (Python's `difflib`), which gives pairs [old second, new second], and every written second goes through a straight line between its two neighbours, in one function that all scenes use. Count what was moved (160 numbers in, 160 out), keep a copy, run it once, watch seconds after the end of the old voice (they move by the same amount as the end). How long a movement lasts (a fade of 0.5 s) is not moved. Music, effects and subtitles need the new times too, and the film has another length: tell it.
