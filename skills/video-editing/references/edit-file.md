# edit.json: the whole film in one file

This file decides what is seen and heard, and when. All scripts read it, so the preview, the captions, the final file
and the project for an editing program agree on every cut. `rough-cut.mjs` writes the first version; after that you and
the person change single lines. `assets/edit.example.json` shows every field once (its recordings do not exist).

## How it is built

| Part | What it holds | How it behaves |
|---|---|---|
| `sources` | A short name for each file, and what is true for all of it: its sound, transcript, crop, colour | Change it here and every piece of this recording follows |
| `pieces` | The main line: one piece after the other | No gaps. Make a piece shorter and everything behind it moves up |
| `over` | What lies on top: b-roll, photos, names, titles, dark cards | Hangs on a piece by `piece` and `at`, and moves with it |
| `sounds` | Music, effects, a narrator | Hangs on a piece or on the film |
| `output` | Shape, frame rate, destination | One place, for all of it |

The smallest film that works:

```json
{
  "sources": { "host": { "file": "../footage/host.mp4" } },
  "pieces": [
    { "id": 1, "source": "host", "from": 5.05, "to": 11.84 },
    { "id": 2, "source": "host", "from": 20.99, "to": 29.1 }
  ]
}
```

**Times** are seconds (`88.5`) or `"1:28.5"`. `from` and `to` count in the recording, `at` counts from where its piece
begins, `for` is a length. The scripts turn all of them into whole frames of the film, so a length may change by up to a
frame; layers whose times add up follow each other without a gap. **Paths** count from the folder of edit.json, and
`source` takes a path as well as a name. **Names**: `id` is a number or a short word, used once. Keep ids when you edit:
people say "piece 7", layers hang on them, and `7b` marks the second half of a divided line 7.

What a piece says wins over what its source says. Two exceptions: `color` is merged field by field, and a piece's `gain`
is added to the `gain` of its source.

**One file is one film.** Everything made from it carries its name: `edit.json` gives `preview.mp4`, `final.mp4` and
`captions/en.srt`; `clip-1.json` gives `clip-1-preview.mp4`, `clip-1-final.mp4` and `captions/clip-1-en.srt`. So a film
and its clips lie side by side in `edit/`, and none overwrites the other.

## Top level and output

| Field | Meaning | Default |
|---|---|---|
| `title`, `note` | Name of the film; anything you want to remember | file name |
| `fixes` | `{ "wrong words": "right words" }` for the captions of the whole film: names and terms that were heard wrongly | none |
| `captions` | Path of the `layer.json` that `captions.mjs` made. Belongs to exactly one cut | none |
| `output.size` | `"1920x1080"`, `"1080x1920"` | size of the first recording |
| `output.fps` | 25, 29.97, `"30000/1001"`. 23.976, 29.97 and 59.94 are read as the exact fractions | the rate the first recording was made for: a phone film with 27.4 on average counts as 30 |
| `output.for` | Destination from `assets/targets.json`: loudness, covered zones, the numbers of the final check | the loudness of `youtube`; the check goes by the shape |
| `output.max` | The longest that the film may last, `45` or `"1:30"`. The scripts say how much still has to go, and the final check refuses a longer file | none |
| `output.loudness`, `output.peak` | Own values in LUFS and dB true peak, when a client gives them | from `for` |
| `output.background` | Ground behind pictures that do not fill the frame | `"#000000"` |
| `output.fade` | Seconds from and to black, picture and sound: `0.8` or `[0, 0.8]` | none |

## Sources

| Field | Meaning |
|---|---|
| `file` | The recording, photo or sound. Never changed |
| `transcript` | `.srt`, `.vtt`, or the `.json` of Whisper or whisper.cpp, in the time of this file |
| `sound` | `false`: never heard. Or an object: |
| `sound.file`, `offset`, `drift` | The separate recorder that replaces the sound of the camera. `sync.mjs` measures both numbers: `offset` = seconds after the start of the picture at which the recorder starts (negative: it ran already), `drift` = how much faster its clock runs, in millionths |
| `sound.transcript` | A transcript made from the recorder's file, in the time of that file |
| `sound.side` | `left` or `right`: that side for both ears (one microphone per side; for two people see `references/sound.md`). `mix`: both added up. `both`: stereo as it is |
| `sound.track` | Which sound track of the file, from 1 |
| `sound.hum` | `50` or `60`, the hum of the mains, or a list of tones, `[50, 100, 150]`. The report finds it and names it |
| `sound.clean` | `light` or `strong` noise reduction. See `references/sound.md` before `strong` |
| `sound.gain` | dB louder or quieter, for all of this recording |
| `keep`, `fit`, `focus`, `zoom`, `color` | As for a piece, for the whole recording |

One recording may stand here twice under two names, for example once heard through the recorder and once through the
camera. Its times are the same, and `rough-cut.mjs … --camera` moves lines from one name to the other.

## Pieces

Exactly one of `source` (film or photo), `html` (a drawn page) or `card` (a plain colour like `"#101418"`).

| Field | Meaning |
|---|---|
| `from`, `to` | The part of the recording that is **heard**, and seen with it. Without `to`: to its end |
| `for` | Length in the film instead of `to`. Needed for photos, pages, cards and `freeze` |
| `freeze` | `true`: the picture at `from` stands still for `for` seconds |
| `speed` | 2 = twice as fast; the pitch of the voice stays. Below 1 only recordings with a high frame rate look smooth |
| `gain`, `sound` | dB for this piece; `sound: false` mutes it |
| `keep` | `[left, top, right, bottom]` from 0 to 1: the part of the recorded picture that has to be seen whole. For another shape than the recording's: size and place follow from it, clear of captions and app (`references/picture.md`) |
| `fit` | `fill` covers the frame and crops. `whole` shows everything on the background. `blur` shows everything on a dark, blurred copy of itself. `extend` continues a plain wall or table where the recording ends; `keep` takes it when it needs it |
| `focus` | `[across, down]` from 0 to 1: the place of the recorded picture that belongs in the middle. Two points move from the first to the second |
| `zoom` | With `fill`, 1.2 cuts closer; `[1, 1.1]` moves slowly. With `whole` and `blur` it enlarges the picture until its sides are cut, and stands still. Beside a `keep` it is a second size: 1.15 closer, 0.9 wider. Below 1 only with `keep` or `extend` |
| `color` | `exposure` in stops (-4 to 4), `contrast`, `saturation`, `warmth` (blue to amber), `tint` (green to magenta) from -100 to 100, `lut` = path of a `.cube` that is applied first. For a second camera `match-color.mjs` works the values out |
| `words` | Text for the `data-word` places of a page |
| `says` | What is said. Shown in the preview, and it wins over the transcript in the captions: correct a name here |
| `note` | For people. Shown in the preview when there is no `says` |
| `join` | How this piece follows the one before it |

| `join` | What happens | Good to know |
|---|---|---|
| nothing | A cut; the two sounds mix for 8 ms so that it does not click | The right choice most of the time |
| `{ "crossfade": 0.5 }` | Picture and sound mix, half before and half after the cut | The film keeps its length. What lies just outside `from` and `to` becomes visible |
| `{ "black": 0.6 }` | Down to black and up again | A new chapter or another day |
| `{ "jcut": 0.5 }` | This piece is heard 0.5 s before it is seen | No word moves and none is lost: the picture before it simply stays longer |
| `{ "lcut": 0.5 }` | The voice before it runs on for 0.5 s under this picture | The same the other way round. Both can be combined with `crossfade` |

## On top: `over`

`source`, `html` or `card`, with `from`, `to`, `for`, `freeze`, `speed`, `fit`, `focus`, `zoom`, `color`, `words` as
above. Later lines lie above earlier ones; captions lie above everything.

| Field | Meaning |
|---|---|
| `piece`, `at` | Begins `at` seconds after this piece begins to be heard; negative = before it. Without `piece`: from the start of the film |
| `for`, `to` | Without them a recording runs to its end, and a photo or page to the end of its piece |
| `gain` | Without it a layer is silent. `-18` lets the sound of the b-roll live quietly under the voice |
| `box` | `{ "x": 0.6, "y": 0.1, "width": 0.35 }` in shares of the frame, from the top left. Without `height` it takes the shape of its picture; without `x` or `y` it stands in the middle |
| `opacity`, `fade` | 0 to 1; seconds, `0.3` or `[in, out]` |
| `licence` | Where it comes from and what it may be used for. The hand-over lists these lines |

## Under it: `sounds`

| Field | Meaning |
|---|---|
| `source` | A name from `sources`, heard with the `sound` settings it has there, or a path |
| `piece`, `at` | As above |
| `from`, `to` | The part of the music; `loop: true` repeats it until `for`, or until the film ends, without a gap |
| `below` | So many LU quieter than the voices while somebody speaks, however loud the file is. 18 to 22 is a good start |
| `duck` | dB louder in real pauses. With `below` it is 6 when you say nothing; `0` keeps one level |
| `gain` | Plain dB instead of `below`: for effects, or a film without speech |
| `fade`, `licence` | As above. The scripts ask for a missing licence line |

## Pages: names, titles, cards

A page is an HTML file, drawn by the browser at the size of the film (or of its `box`) on a transparent ground, so every
script and font works. Copy `assets/titles/lower-third.html` or `assets/titles/title-card.html` beside edit.json and
change colours and font there.

- Text goes into elements with `data-word="name"` and comes from `words`. An empty string hides the element.
- CSS animations are stepped frame by frame, and their last picture stays. Movement made by a script is not followed.
- Fonts and pictures lie beside the page, not on the internet: the film must look the same next year.
- `html[data-tall]` is set for Burmese, Thai, Khmer and other scripts that need more line height. Their titles end a
  line only at a space, so write a space where a line may end, and none inside a word.
- A larger animated title belongs to the `motion-design` skill. Use its film with transparency as a `source`.
- **A closing card without a logo** is made from one of their own pictures. The last piece is a quiet moment of a
  recording, and the page lies on it: it darkens the picture and stays inside what the app leaves free. Two seconds are
  enough for a name.

```json
"pieces": [
  { "id": "end", "source": "hands", "from": 3.2, "for": 2, "sound": false }
],
"over": [
  { "html": "title-card.html", "piece": "end", "words": { "title": "Example Bakery", "line": "" } }
]
```

## Changes people ask for

| They say | Change |
|---|---|
| "At 0:42, that sentence can go" | The strip under the preview shows the piece: `rough-cut.mjs edit/edit.json --drop 7`, or delete the line |
| "The end of piece 5 is cut off" | Raise its `to` by 0.1 to 0.3 |
| "It feels rushed there" | Raise `to` until it holds the breath that follows, or lower the next `from` |
| "I want to see the product when she says it" | A line in `over` with `piece`, `at`, `for` |
| "Put the last line first" | Move the line, or `--order 16,1-15` |
| "The other camera there" | `rough-cut.mjs edit/edit.json --camera camB=5,9-11` (both cameras share one recorder) |
| "Her name is spelled wrong" | In `says` of the piece, or in `fixes` for the whole film. Then make the captions again |
| "Music a little quieter" | `below` from 18 to 21 |
| "Also as a vertical version" | A second file: `rough-cut.mjs edit/edit.json --order 9,10,7 --size 1080x1920 --for vertical --max 45 --before 0.1 --after 0.2 --out edit/clip-1.json`. The crops and sizes of the first film do not come along: say what has to be seen with `keep` |
| "At most 45 seconds" | `rough-cut.mjs edit/clip-1.json --max 45` says how much still has to go and what every piece takes |
| "Less air between the sentences" | `rough-cut.mjs edit/edit.json --before 0.1 --after 0.2`, before you set single ends by hand |

`rough-cut.mjs` keeps the version before its last change as `edit.old.json`. Before a larger change by hand, copy the
file yourself: a copy costs nothing, a lost cut costs an evening.

## When a script refuses the file

It lists all mistakes at once with their place (`pieces[3].zoom must be a number from 0.3 to 8, or two of them …`) and
names the field you probably meant. What is allowed but will look wrong comes after the render under "To decide or
correct": a picture that shows for three frames, a crop for which nobody said what has to be seen, music without a
licence line, a title behind the captions. Read that list every time. It is short because it only holds what needs a
decision.

Finished stretches of picture and sound are kept in `.cache` beside edit.json. That is why a small change renders in
seconds. The folder can be deleted at any time.
