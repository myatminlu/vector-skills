# Judging movement from still pictures

Read this each time you have rendered or built something, before you call it good, and when somebody sends you a film or a recording and
asks what is wrong with it. You cannot watch a film. You can read its frames, which shows more than watching once, and less than
watching ten times. This page says how, what the messages of the scripts mean, and what you must leave to a person.

One screenshot of the end proves nothing about the movement. Neither does "the code is right".

## 1. In this order

1. **The film as a story.** Open `<name>-overview.jpg`: 24 pictures over the whole length. Cover the labels. Does somebody who sees only these
   understand what it is about, and in which picture they understand it? If not, stop here. Go back to the beats, not to the curves.
2. **Each movement.** Open `<name>-moves.jpg`: one row for each beat, from start to end, and as the last picture all poses on top of each other
   (what only fades or changes its colour stands there in its last state). When only a small part of the picture moves, it shows that part, larger.
   The pictures lie closer together in time where more changes, so read the times below them.
3. **How it moves.** Open `<name>-spacing.png` (from `motion-check.mjs`): a dot for each frame, and the size of each step below it. For a small
   switch on a large page the dots lie on top of each other: read the steps below, and the moves, which show that part larger.
4. **When it moves.** Open `<name>-timing.png`: your moves as bars, how much of the picture changes in each frame, the sound with its cues.
5. **The numbers.** Read what `motion-check.mjs` prints. Everything under "Must be fixed" is fixed. "Worth a look" you either
   change, or you can say why it is right here.
6. **One frame at full size.** `render-motion.mjs scene.html --to still --from 1.57` at the fastest moment, at a moment when two things are
   close to each other, and at the end. Look at edges, letters, overlaps, and what sticks out of the picture.
7. **Every frame**, only where a doubt is left: `--from 3.6 --until 4.4 --every`.
8. **The grounds**, when it is transparent: `<name>-grounds.jpg`, the finished picture on white, grey and black, and below it the
   softest edges of the finished film at 200 %, also on a busy ground. No dark or light rim may stand there.

Change one thing, render again, compare with the picture from before (keep it: `--out motion/v2`). Two or three rounds are normal for a good film,
one is suspicious, six mean that the idea does not carry.

## 2. What good looks like in each picture

**The moves.** In every row you can say what led, where it came from and where it went. Neighbouring poses overlap or nearly touch; with a gap between
them the eye sees two things. In the picture with all poses the path is a clean line or curve. The last pose stands exactly in the layout, not two
pixels beside it. Nothing passes through something else by accident, and no text lies under a moving thing while it should be read.

**The spacing.** Dots close together are slow, dots far apart are fast.

| You see | It is |
| --- | --- |
| wide apart first, then closer and closer | arrives: the usual way for something that comes in |
| close, wide, close | travels from one rest to another |
| closer at first, wide at the end, then nothing | falls or leaves; right for something that hits, wrong for something that should settle |
| the same distance everywhere | even speed: right for loops, belts, clouds, wrong for nearly everything else |
| one gap much larger than the rest | a jump: too short, or an interface curve in a film |
| two dots in the same place in the middle | it stands still for one frame: two movements that do not join, or a doubled frame |
| beyond the end and back | overshoot. More than about 5 % needs a reason |

**The timing.** The change in each frame shows the rhythm of the film: hills with rests between them. One flat hill over the whole length means that
everything moves all the time and nothing is said. Hills of the same height at the same distance sound like a clock. The highest hill belongs to the most
important moment. The sound starts **at** the hit, not at the start of the fall, and at most a frame or two beside it.

**The rests.** Look for them on purpose. Every text needs one that is long enough, the end needs the longest one.

## 3. What the messages mean

Messages that are not in this table say themselves what helps.

| Message of `motion-check.mjs` | Usually the reason | What helps |
| --- | --- | --- |
| Does more than a quarter of its way in one frame, so it pops | 300 ms and a steep curve, fine at 120 Hz, at 30 fps three pictures | 500 to 900 ms, right across the picture up to 1.4 s; `out` or `inOut`; or 60 fps. Wanted for a hit |
| Jumps farther than its own size | something small and fast on a long way | slower, larger, or `--blur 12`, or leave a trail that you draw |
| Large and fast, so … one sees single pictures | a big shape travels or turns more than about 40 px in a frame | more time, a shorter way, or `--blur 12` |
| Stops dead, from full speed to nothing | `fall` or `in` without anything after it | let it settle in 3 to 5 frames (`references/stage-and-render.md`, section 4) |
| The end does not stand still (a finished file) | pressed too hard, or every frame of the rest was drawn anew | render it here: one picture is held from the last move to the end |
| … can be read for 0.8 s and needs about 2.3 s | text arrives late, or leaves too early | fewer words first; then more time. Never smaller type |
| Too much to read in the time | several texts at once | take away, or one after the other |
| … can never be read | it is always moving, cut or covered | look at that row; often one text lies under another |
| … stands where stories, reels and shorts may put their own buttons | an upright picture used up to its edges | move it into the middle 60 % |
| Every fifth frame repeats the one before | made at 24, saved at 30 | render at its real rate |
| The picture changes all at once | a cut, or `display` and `visibility` where something should move | fine for a cut; otherwise animate opacity or a mask |
| The first frame is empty | the film starts with nothing | something is there at 0, or choose a cover; right for a title that is laid over a film |
| The loop stops for one frame | first and last frame are the same picture | n frames show 0 to n-1 |
| The loop jumps | position, turn or colour do not meet | make the last value equal the first plus whole turns |
| … everything slows down to a stop at the seam | `ease` on something that repeats | `linear`, or make the breath long enough to look wanted |
| The movement hangs at … for … ms (recording of a screen) | the app was late with its picture, or the recorder left some out | record twice; what hangs in the same place both times is work that blocks the drawing at that moment |
| The page answers only … ms after the action | it waits for data or for another movement | show the pressed state at once |
| Interrupted …, … jumps … px in one frame | the new movement starts from the end of the old one | start from the current value: transitions, `assets/spring.js` |
| … goes on for … ms before answering the second action | that action waits in a queue | cancel or redirect what runs |
| With "reduce motion" switched on, … still moves | libraries, view transitions and films do not ask by themselves | `references/interface-motion.md`, section 6 |
| … still moves. A picture that moves needs a still one beside it | an animated GIF, WebP or SVG in an `<img>` | `<picture>`: `references/formats-and-delivery.md`, section 3 |
| With "reduce motion" switched on, … is not there | it starts invisible and waits for its entrance | the finished state is the normal style; movement is added to it |

Words that a script writes are followed too. Typed words are one text, each new caption in the same place is another one, and a number that
counts is judged from its end. One or two words that stand for less than 0.4 s before the next ones come are not judged: look at them yourself.

"Pops" and "jumps" are measured at the edges of the box around a thing. For something that turns or that changes its shape inside
its box, look at the frames before you believe the number. "Fastest" and "Large and fast" are measured at its corners, wherever it
turns. What waits behind an edge does not count until it comes into sight.

## 4. Faults that no script reports

- **No one leads.** Three things start together, and the eye does not know where to go. Name the leader of each beat aloud. The others start later,
  go a shorter way, or stand.
- **Everything has the same entrance.** The film looks like a template. Each thing comes from where it belongs, or was there already.
- **It lands without weight.** What is hit does not react. Two frames in which the ground gives way do more than a longer bounce.
- **It stops dead, all at once.** One small part may come to rest a few frames later.
- **It never stops.** Slow drifting of everything "to keep it alive" takes the rest away that people need for reading.
- **The way crosses the message.** Something flies over the text, or draws the eye to the corner where nothing is.
- **The mark is bent.** A logo is squeezed, turned or taken apart in a way that its owner would not accept. `references/logo-and-brand-motion.md`.
- **Movement alone carries the meaning.** With the sound off and as a still picture, does the message remain?
- **It was the first idea.** Put a competitor's name into it. If it still fits, it says nothing.

## 5. Safety, in this order of importance

1. **Flashes can cause seizures.** No more than three in any second (WCAG 2.3.1, level A). A flash is a change in brightness and back: a tenth of the
   full brightness, where the darker state is below 0.8. It counts from a quarter of any 341 x 256 field when the film is shown at 1024 x 768, so from
   21,824 pixels. A change to or from strong red (red at least 0.8 of red, green and blue together) counts also when the brightness hardly changes.
   The checker measures both, for a film as large as the screen. Each place of the picture counts for itself, and only changes that a large field
   makes at the same moment: a cut here, a flicker there and letters that pass by do not add up. Loops are counted across the seam. Strobe, glitch,
   flicker, quick cuts between dark and light, lightning: plan them out, do not slow them down until they just pass. A glitch that keeps its
   brightness is in `references/stage-and-render.md`.

   **On an LED wall, on a projection, in a dark hall** the same film is worse, not better, than on the laptop where it looks tame: it fills the eye.
   Count in metres there: a field larger than 0.006 x (distance of the nearest seat)² square metres must not flash more than three times a second.
   That is 0.15 at 5 m and 0.6 at 10 m (WCAG names 0.006 steradians). Force comes from one white flash and then the dark, from light that swells
   within half a second, from a bolt that runs across a wall that stays dark, and from the sound. A notice at the door replaces none of this.
2. **Stripes and tight patterns that move** can harm as well, and the checker does not judge them. As a second opinion there is IRIS, an open analyser
   by Electronic Arts: it counts eight stripes and more. For broadcast, the station has a test of its own (in Britain by the rules of Ofcom).
3. **Large movement makes some people sick:** zooms through the whole picture, turning the horizon, layers at different speeds, a camera that swings. In a film make
   them slow and rare. In interfaces they go away with reduced motion (WCAG 2.3.3, and Apple's and Google's own settings).
4. **What starts by itself, moves for more than 5 seconds and stands beside other content** needs a way to pause, stop or hide it (WCAG 2.2.2,
   level A). An animated picture has no button: it ends within 5 seconds.
5. **Nothing is only in the movement.** Error, success, progress and new things are also there as text, sign or colour with a sign.

## 6. What you cannot judge, and how to say it

From frames you cannot tell: whether the rhythm feels right, whether a hit feels heavy, how sound and picture work together, whether a loop gets on
one's nerves after a minute, how a gesture feels under the finger, and whether a phone keeps its speed.

Never write "smooth", "feels natural" or "perfectly in time" about them. Say what you measured, and send the person to the exact places:

> The film is 7 seconds long and was checked frame by frame: every text can be read long enough, nothing flashes, and every sound starts with its
> movement. Three things only you can judge, with sound: at 1.3 s, whether the cover opens too slowly. At 3.9 s, whether the stamp hits hard enough. And from
> 4.5 s, whether the last two and a half seconds feel calm or too long. Tell me "faster", "harder" or "shorter", and I change exactly that.

For interfaces: which device, which action, how often. "Open and close the sheet ten times quickly on a mid-range Android phone."

## 7. A film or recording from somebody else

```
node motion-check.mjs their-film.mp4              flashes, doubled frames, jumps, rests, hangs, and the four pictures
node motion-check.mjs their-film.mp4 --from 40 --until 55      only this part of a long one
node motion-check.mjs their-loop.gif --loop       also the seam
node motion-check.mjs phone.mp4                   a screen recording: its frames come unevenly, and it is read on an even grid
```

A film knows nothing about its layers, so texts, contrast and spacing are missing. Read the texts in the overview and count yourself: words divided by 3,
for prices, dates and conditions 0.2 s a word and 2 s.
Say first what works, then the one change that would do the most, with its time: "At 0:12 four things come in together. Let the price come alone."

## Before you call it good

- [ ] All four pictures of the **last** render were opened, and one frame at full size.
- [ ] Each "Must be fixed" is gone, each "Worth a look" was decided.
- [ ] You can say for each beat who leads and why it moves like that.
- [ ] Nothing flashes, loops end or can be stopped, and without movement everything is there.
- [ ] The message to the person names the seconds that only a person can judge.
