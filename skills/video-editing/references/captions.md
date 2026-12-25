# Words: transcripts, captions, translations

This file decides where the words come from, who checks them, how they are broken and timed, and whether they are burned
into the picture or travel as a file. The transcript comes first in the job, long before the captions: it is what the
cut is decided on.

## Getting a transcript

1. **Ask whether one exists**: the script, the subtitles of an earlier upload, the `.vtt` of a video call. Put it beside
   the recording with the same name (`host.mp4`, `host.srt`) and the scripts find it. Of several they take the one with
   a time for every word, for example `host-words.json`.
2. **See what is installed.** `media-report.mjs` names the local programs it finds (whisper.cpp, Whisper,
   faster-whisper, mlx-whisper).
3. **Install one, if the person agrees.** The model is downloaded once; the sound stays on this computer.
4. **An outside service only after a clear yes.** Say what would be sent (somebody's voice), to whom, and that a local
   way exists. No answer is not a yes.

All of them read the 16 kHz sound best: `ffmpeg -i host.mp4 -vn -ar 16000 -ac 1 -c:a pcm_s16le host.wav`

| Program | Command, with word times |
|---|---|
| whisper.cpp | `whisper-cli -m models/ggml-small.bin -l en -ojf -of footage/host host.wav` (get the model with `models/download-ggml-model.sh small`) |
| Whisper (Python) | `whisper host.wav --model small --language en --word_timestamps True --output_format json --output_dir footage` |
| mlx-whisper (Apple computers) | `mlx_whisper host.wav --model mlx-community/whisper-large-v3-turbo --language en --word-timestamps True --output-format json --output-dir footage` (without `--model` it takes the smallest and worst one) |
| faster-whisper (Python) | It has no command of its own. Save the lines below and run `python write_words.py host.wav footage/host.json en` |

```python
import json, sys
from faster_whisper import WhisperModel

recording, target, language = sys.argv[1:]
segments, info = WhisperModel("small", compute_type="int8").transcribe(recording, language=language, word_timestamps=True)
lines = [{"start": s.start, "end": s.end, "text": s.text,
          "words": [{"word": w.word, "start": w.start, "end": w.end} for w in s.words]} for s in segments]
json.dump({"language": info.language, "segments": lines}, open(target, "w", encoding="utf-8"), ensure_ascii=False)
```

`small` is enough for clear English. For accents, noise and other languages take `large-v3-turbo` before you correct by
hand. Name the language: a program that guesses it from the first seconds of music guesses wrong. **Word times are worth
the trouble**: only with them can words and "um" be cut out of a sentence. With an `.srt`, whole sentences go or stay.

**What these programs get wrong**, always in the same places: names, numbers, terms of the trade, short words like
*not*; and whole sentences that nobody said, in silence and under music ("Thanks for watching"). `rough-cut.mjs` marks
lines where nothing like speech is heard. The rest is reading.

## Burmese, Khmer, Lao: a person writes the words

Whisper cannot be used here. Its own test chart leaves these languages out, and a study of 2026 counted every single
word as wrong in Burmese, Khmer and Lao (read as a quotation in a search result; counting words is a harsh measure for
scripts without spaces). Do not show such a transcript to anybody, and do not cut by it.

- **The person writes, the script does the times.** `rough-cut.mjs talk.mov` works without a transcript: it finds the
  stretches of speech and writes `edit/paper.md` with a line for each. Make a preview, whose strip shows the number of
  the line. The person writes the words in place of `(no words)`, and `--apply` takes them over as captions with their
  times. **For a film that is finished already add `--whole`**: then no pause goes, the lines only divide it, and the
  `.srt` that `captions.mjs edit/edit.json` writes has the times of their film.
- A draft to correct can come from Omnilingual ASR (free, Apache-2.0, needs a graphics card, pieces under 40 s). Its
  makers count about 4 wrong letters in 100 for Burmese, an independent test about 8. That is a draft, not captions.
- **Old Burmese text may be in the Zawgyi encoding**: it looks right on one computer and falls apart everywhere else.
  The scripts refuse it. Convert it, for example with `uconv -x Zawgyi-my old.srt -o new.srt` (part of ICU), and let a
  reader compare.
- Thai is in that chart and does better, but its "words" are pieces of words. Let somebody who reads Thai check every
  line break.

## Correcting

Correct before anything is drawn, and only once:

- a word that is wrong everywhere: `"fixes": { "Wizper": "Whisper" }` in edit.json;
- a single line: in `paper.md`, or in `says` of the piece.

Read for names (ask how they are spelled), numbers and units, *not* and *no*, terms as they stand on the product.
**Captions repeat what was said.** Leaving out "um" and a false start is fine; better grammar, a softer word or a tidier
claim is not.

## Making captions

```bash
node <this skill>/scripts/captions.mjs edit/edit.json                       # cut and moved along with the film: edit/captions/en.srt
node <this skill>/scripts/captions.mjs edit/clip-1.json                     # a vertical clip: edit/captions/clip-1-en.srt
```

**Lines end where the sense ends.** The script divides at the ends of sentences and phrases, in English never between a
number or an adjective and its noun, and leaves no single word alone in the last line when it can be avoided. When a
sentence ends inside a caption, it rather makes two, above all when the picture changes there.

**Captions change with the picture.** When the first word comes within 0.4 s after a change of the picture, the caption
begins on this change, and the one before it ends two frames earlier. A cut to another size of the same take is such a
change, and so are the beginning and the end of a picture on top. One that changes four frames beside the cut looks like
a mistake.

The script measures every line in the real font, keeps clear of what the app covers, and lists what it could not
satisfy:

| It says | Do |
|---|---|
| "Too fast to read" | Say it in fewer words without changing the sense, or leave the piece longer. Never make the type smaller |
| "Ends in the middle of a phrase" | Usually a very long sentence without a pause: fine, or shorten it |
| "no words for piece 5" | Music, laughter, or words that are missing in the transcript: `[music]`, `[laughs]`, or write them |
| "Nobody said what has to be seen", "the captions lie over a part of keep" | Write `keep` into the sources (`references/picture.md`); then a smaller `zoom`, `--lines 1` or `--place` for what is left |
| "No font on this computer has the letters" | `--font` with the path of a font file. Burmese: Noto Sans Myanmar or Padauk, both free |

The limits stand in `assets/targets.json` under `reading`: for English 42 characters a line and 20 a second, for German,
Dutch, Portuguese and others 17 a second, at least 0.8 and at most 7 s, two lines. Spaces and punctuation count. They
come from the published style guides of Netflix, which allow 13 a second where children read. Our own rule: 13 also for
older people, and in a hall where nobody can stop the film. **For Burmese nobody has published any.** We borrow the Thai
ones (35 and 17), so let a reader say whether it is too fast.

**In an upright film the width decides, not the 42**: about 20 English letters fit into a line. For somebody who sets
captions by hand in 1080 × 1920: two lines in letters of 78 pixels, between 284 and 530 from the top and between 120 and
960 from the left; Burmese in 69, down to 544. Below the face: between 1012 and 1232 from the top, and because of the
buttons between 194 and 886 from the left, in letters of 70. Shorts, Reels and TikTok cover none of that. 70 to 85
pixels are right for this width; smaller letters get lost beside other films.

**Captions stand on a calm place or on a plain card, never across a mouth, a neck or the thing that is shown.** In an
upright film that place is above the head: `keep` leaves room for two lines there (`references/picture.md`, "Another
shape"). Without `keep` they stand below the middle, where the chest is, because the app covers everything under it.

**Two lines, never more, also for a list at the end.** Four points piled up in one caption are read by nobody. Show one
or two at a time, when they are spoken, each with its own picture.

Three looks: `card` (dark letters on white, the default for upright films), `box` (white on dark, the default for wide
ones), `outline` (white letters without a ground, only on a calm and even picture). For your own colours copy
`assets/captions.css` beside edit.json and pass `--css`. No italics, capitals or letter-spacing for Burmese, Thai,
Khmer, Arabic or Hindi: they break the script. The room for signs above and below is set by itself.

**Quiet captions look more expensive than loud ones.** One typeface, one size, one place, one colour. `--words 4` (a few
words at a time) and `--mark` (the spoken word in colour) are for fast talk in front of a young audience, or when the
person asks for them; beside a calm speaker they pull the eye away from the face. No emoji, no bouncing words.

**Captions belong to exactly one cut.** After a change of the cut the final render refuses the old ones and prints the
command that makes them again. So make them last.

**A corrected file keeps its lines.** Somebody changed words or line breaks in `edit/captions/en.srt`: draw it again
with `captions.mjs edit/captions/en.srt --edit edit/edit.json`. Its entries stay, and its own breaks wherever the lines
fit.

## Another language

1. Finish the cut and the captions of the spoken language. Its `.srt` now has the times of the film.
2. Copy it (`en.srt` → `my.srt`) and translate it. In a vertical film one sentence runs over three or four short
   captions: make them one entry first, from the first start to the last end. The script divides it again where the
   phrases of the *translation* end.
3. `captions.mjs edit/captions/my.srt --edit edit/edit.json --font Padauk.ttf` draws it and says what is too long.

- Several films out of one recording: translate its transcript instead, with the times left alone, and pass it to each
  cut with `--transcript host=talk.my.srt`. Lines that a cut goes through are divided by time only, so read those.
- **Translate sentences, not lines.** A sentence that runs over three captions is translated whole and then divided, or
  every caption is nonsense. The order of the words may change; the meaning may not.
- Shorter than the original: reading is slower than hearing, and it happens beside a picture.
- Names of buttons stay as they are on the screen, with the meaning behind them if needed. Money and measures stay what
  they were, unless the client wants them converted.
- **Read the line breaks as well.** The rules for them are fullest for English. Burmese, Thai, Lao, Khmer, Chinese and
  Japanese are divided between words. In most other languages the script goes by punctuation, pauses and very short
  words, so a line can end inside a phrase without a note. Two entries instead of one in the `.srt` put the break where
  you want it.
- Somebody who speaks the language reads it before it goes out. If nobody is there to do it, say so with the file.

**One language in the picture, the others as files**, is the rule. Vertical films cannot switch captions on, so there
the choice is: one film for each language (easier to read, and right when each language has its own channel), or both in
one picture (one channel for people who read either). Ask when it is not clear which was meant. Both together:

```bash
node <this skill>/scripts/captions.mjs edit/clip-1.json --with edit/captions/clip-1-my.srt --font NotoSansMyanmar-Bold.ttf
```

The spoken language stands on top in one line, the second below it, smaller. That is up to three lines, so look at the
sheet: where they reach the hair, a smaller `zoom` or `--place bottom` helps. Take the font of the second language as
bold as the first.

## Burned in, or as a file?

| Where it goes | Do this |
|---|---|
| YouTube, long | Upload the `.srt` for each language: it can be switched off, searched and translated. Nothing burned in |
| Shorts, Reels, TikTok, Stories | Burned in: many people watch without sound, and few turn captions on |
| Facebook | Burned in, or `film.en_US.srt`. The name must carry the language, for Burmese `film.my_MM.srt` |
| LinkedIn | Burned in, or an `.srt` added from a computer |
| A web page | The `.vtt` in `<track kind="captions" srclang="my" src="my.vtt">`. Browsers do not read `.srt`, and renaming it does not help |
| A file that is handed over | In the film, to be switched on: `ffmpeg -i final.mp4 -i my.srt -map 0 -map 1 -c copy -c:s mov_text -metadata:s:s:0 language=mya film.mp4` |
| An editing program | The `.srt` beside the project; no burned-in captions in the film |

Never both: burned-in captions with a file on top show every sentence twice. Files are UTF-8, always.

For people who do not hear, the words are not enough: name who speaks when it cannot be seen, and write sounds that
matter in brackets, `[phone rings]`. Captions for recorded films with sound are a requirement of WCAG (1.2.2, level A),
and in many places of the law.

## Checklist

- [ ] A person who speaks the language has read every line, or the delivery says that nobody has.
- [ ] Names, numbers and every *not* were compared with the sound.
- [ ] `sheet.jpg` was looked at: two lines at most, no single word alone in a line, nothing in the dark zones that the
      app covers, no caption over a name, a mouth, a neck or the thing that is shown.
- [ ] Captions stand in the first second when the film starts with speech.
- [ ] `deliver-check.mjs … --captions` finds no speech without a line.
