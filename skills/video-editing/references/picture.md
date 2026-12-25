# Picture: rate, shape, colour, screens

This file decides which frame rate the film gets, what stays in the frame when the shape changes, how recordings of
different cameras come to look alike, and how a screen recording stays readable on a phone. Limits without a source are our
own working rules.

## What the report says, and what to do

`media-report.mjs` names these troubles. The renderer deals with the first four by itself.

| In the report | What happens | What is left for you |
|---|---|---|
| Uneven frame rate (phones, screen recorders) | Every picture is taken by its time, so lips and voice stay together | Nothing here. An editing program may drift: give it an even copy (below) |
| HDR, wide-gamut colours (many phones do this by default) | Turned into ordinary Rec. 709 | Look at skin and sky; `exposure` ±0.3 |
| Recorded upright, interlaced, pixels not square | Shown as people see it | Nothing. A command for old tapes: `references/ffmpeg.md` |
| Sound starts later than the picture | Kept in its place | Nothing |
| Small picture, few bits, a name like `-WA0012` | It stays soft. Enlarging and sharpening gain nothing | Ask for the original: sent as a document or through a shared folder, not as a video in a chat |

**Log footage** is missing in this table, because the report cannot tell it from fog: all shots of one camera are grey and
flat. Get the `.cube` for this camera from its maker, name it as `"lut"` in `color`, and correct after it.

An even copy for an editing program, with the sound still in its place:

```bash
ffmpeg -i walk.mov -r 30 -fps_mode cfr -c:v libx264 -crf 14 -c:a pcm_s16le walk-even.mov
```

## Frame rate

**The film gets the rate that most of the footage has.** The scripts choose it, and YouTube asks for the rate of the
recording (December 2026). Do not convert 25 to 30 or 60 "for better quality": pictures are only shown twice. Instagram takes
25 as well: its publishing interface asks for 23 to 60, only an older help page for 30.

Footage of another rate stutters a little in every pan: in a film of 25, one of six pictures of a 30 recording is left out.
For pictures on top there is a way out that nobody notices. Give them `speed` = rate of the film ÷ rate of the recording,
and every picture is shown exactly once:

| Recorded at | In a film of 25 | In a film of 30 | Looks like |
|---|---|---|---|
| 24, 23.976 | 1.0417, 1.0427 | – | a touch faster, nobody sees it |
| 25 | 1 | – | |
| 30 | 0.8333 | 1 | slightly calmer |
| 50 | 0.5 | – | slow motion |
| 60 | 0.4167 | 0.5 | slow motion |

Below that, pictures stand still and it stutters. Slow motion has to be recorded; it cannot be made from 25 or 30.

## Another shape

**A film is not made vertical by cropping its middle.** Out of 16:9, a vertical frame keeps a third of the width: 608 of 1920
pixels. Where a crop has to be given in numbers, its left edge lies at (place of the face × 1920) − 304.

1. `render-edit.mjs edit/clip-1.json --frames` writes `clip-1-focus.jpg`: the beginning and the end of every cropped piece
   with a grid. What stays is bright. The thin line inside is the part that the app leaves free, and captions stand below
   the dashed one.
2. Write the place that must be in the middle as `"focus": [across, down]`, for the whole source when the person sits still,
   else for the piece.
3. Run `--frames` again, and only then the preview.

- **The mouth stays above the dashed line**, the eyes at about a third from the top, with room in the direction in which
  somebody looks. A face in the middle of the picture gets the caption on its chin. The way out: `zoom` 1.15 to 1.35 and a
  larger second number of `focus`. The frame then lies lower and the face moves up in it; at `zoom` 1 there is nothing to
  move. Two languages in one picture need more room, so the face goes a little higher.
- **Somebody who leans to the side leaves the narrow frame.** The sheet shows it as a face at two places. Divide the piece
  where the movement begins and where it ends (`from` and `to` meet), and let the frame follow only in the short middle one:
  `"focus": [[0.66, 0.6], [0.61, 0.6]]`. If the frame glides through the whole piece, the room seems to sway.
- **Two sizes keep a talk alive**, for example `zoom` 1.15 and 1.35: change with the thought. Closer together than about 15 %
  it looks like a mistake.
- A name plate or title stands at the top in a vertical film, under the zone of the app. The starters in `assets/titles/` do
  this by themselves.
- **Out of HD a vertical crop is enlarged 1.8 times and looks soft; out of 4K it is sharp.** Ask for the 4K originals before
  a series of clips. The scripts say so for every piece that is enlarged more than 1.4 times.
- The zones that Shorts, Reels and TikTok cover are in `assets/targets.json`. `captions.mjs` keeps clear of them by itself,
  and `deliver-check.mjs` darkens them over your film.

**Two people who do not fit into one upright frame**, best first:

- *Cut to whoever speaks*: two pieces of the same source with different `focus`. It feels like two cameras.
- *One above the other*, when both matter at the same moment: two layers over the same piece, each with half the frame and
  the times of the piece underneath. The captions then belong on the line between the two (`captions.mjs … --bottom 0.45`),
  or they lie on the forehead of the lower person. Apps cover most of the lower half, so keep it short:

```json
"pieces": [
  { "id": 4, "source": "wide", "from": 61.2, "to": 74.8, "fit": "blur" }
],
"over": [
  { "source": "wide", "piece": 4, "from": 61.2, "for": 13.6, "focus": [0.72, 0.5], "zoom": 1.3,
    "box": { "x": 0, "y": 0, "width": 1, "height": 0.5 } },
  { "source": "wide", "piece": 4, "from": 61.2, "for": 13.6, "focus": [0.17, 0.6], "zoom": 1.3,
    "box": { "x": 0, "y": 0.5, "width": 1, "height": 0.5 } }
]
```

- *What happens between them* (a duel, a dance, a match) is gone as soon as one is missing, so both stay in the picture from the
  first second to the last: one above the other, or a film in 4:5, which keeps 45 % of the width and is taken by Reels too.
- *Everything, small*: `"fit": "blur"`. Right for a slide or a wide view, dull for a talk. `zoom` 1.3 to 1.6 makes it larger
  and cuts the sides. No black bars in a file for upload: players add their own.

## Colour

Order: recording → ordinary picture (HDR, `lut`) → brightness → white → contrast → saturation → a look for the whole film,
if at all. Correct in `sources`, so that every piece of this recording follows. Viewers accept a strange colour; what they
notice is a colour that changes at the cut.

**Two cameras, one place.** Choose the one in which skin looks natural and bring the other to it:

```bash
node <this skill>/scripts/match-color.mjs edit/edit.json camA@1:20 camB@0:33
node <this skill>/scripts/match-color.mjs edit/edit.json camA@1:20 camB@0:33 --same 0.73,0.18=0.70,0.20
```

The first call draws both pictures with a grid. Choose plain things that are in both and stand in the same light: a wall, a
shirt, paper, the skin of the same person. The second call prints the line for `camB`. In our test, a match made by looking
at two pictures was still ten levels of 255 off; this came within three. Then look at the cut itself in `preview-cuts.jpg`.

- **Never match the skin of two people.** Match the wall behind them.
- A phone with automatic exposure changes within a take: match it again at another time, and give that piece its own
  `color`.
- A change of more than 1.5 stops or 50 means a wrong place, or a recording that is lost. Dark footage gets noise when it is
  lifted: 1 stop is fine, 2 are visible.
- Evening light, neon and candles are not mistakes. Do not make them white.
- The colour of a product is a promise. Compare it with the maker's photo, and leave every look away from it.

By eye, in steps that can be seen: `exposure` 0.2, `warmth` and `tint` 8, `contrast` and `saturation` 10. One value at a
time.

## Screen recordings

A 16:9 film on a phone held upright is about 390 points wide. A menu of 14 pixels is 3 points high there, and nobody can
read it.

**Rule: letters that matter are at least 54 pixels high (font size) in a film 1920 wide, and 30 pixels in a vertical one.**
That is 11 points on the phone, the smallest text style that iOS uses. `zoom` = 54 ÷ (size of the text × 1920 ÷ width of the
window that was recorded):

| Recorded window | 14-pixel text in the film | `zoom` |
|---|---|---|
| 1280 wide, browser at 150 % | 32 | 1.7 |
| 1440 wide | 19 | 2.9 |
| 2560 wide (large monitor) | 11 | 5: record again, in a smaller window |

- **Show the whole screen for a second, then go to the place where something happens.** A straight cut to the enlarged piece
  is calmer than a camera that follows the mouse. If it has to move, once and slowly:
  `"zoom": [1, 2.4], "focus": [[0.5, 0.5], [0.8, 0.2]]`.
- One step, one piece. Hold it until the result has been visible for 1 s.
- Loading and typing: `"speed": 4`, `"sound": false`. The viewer must see that time is running (a clock, or "4×" as a small
  title).
- For a vertical clip `fill` with a `focus` on the working area is readable at once; the whole screen with `blur` is not.
- Words of the interface are written in the captions exactly as they stand on the screen, in the language of the screen.

**What nobody may see**: names of customers, e-mail addresses, keys, prices of others, messages that pop up, open tabs. Look
for them in the sheets of the report (`--pictures 60`) before the first preview leaves the house. Cover them in `over` with
a solid colour. A blur over text can be undone.

```json
{ "card": "#1c1c1e", "piece": 4, "box": { "x": 0.1, "y": 0.2, "width": 0.3, "height": 0.05 } }
```

## Photos, and pictures that move too much

- A photo stands 3 to 5 s with a slow move towards what matters: `"zoom": [1, 1.08]` and a `focus`. The next one moves the
  other way, or not at all. It needs more pixels than the film.
- A shaky recording: use a shorter part, cut before it swings, or `zoom` 1.1 with calmer pieces around it. These scripts do
  not stabilise; an editing program does.
- **No more than three flashes a second** (WCAG 2.3.1): they can cause seizures. That means strobe lights, and also a
  montage of very short bright and dark shots. `deliver-check.mjs` counts them roughly; a television station wants a
  certified test.

## Checklist

- [ ] The rate is the one of the main footage; pictures on top from other rates have a matching `speed`.
- [ ] Every cropped piece was looked at in the focus sheet, at its beginning and its end; no caption lies on a mouth.
- [ ] No jump in brightness or white at a cut inside the same room.
- [ ] Every word on a screen that matters is readable in a picture 390 pixels wide.
- [ ] Nothing private is visible on any screen, sheet of paper or name tag.
