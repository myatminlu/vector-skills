# Films, titles and explainers

Read this before you animate anything that is watched: title, lower third, moving type, explainer, post, ad, loop, moving chart.
It decides what moves, when, and for how long it stands still. How to build it: `references/stage-and-render.md`.

## 1. The idea comes out of the subject

Write one sentence: **"People should understand ___, and that is why ___ moves like ___."** If the last blank says "fades in" or
"slides up", there is no idea yet.

How to find one in ten minutes:

1. Write down five movements that the subject itself makes. A library: books are put on a shelf, lean on each other, are opened,
   stamped, carried home. A lock: water rises, gates close, a boat waits.
2. Strike out what every other film also does: things that fly in, spin, glow, glitch, or come together out of dust.
3. Take the one that would be wrong for anybody else. Test: put a competitor's name into the film. If it still works, go back to 1.
4. Say it with a verb: opens, fills, leans, tips over, adds up, runs out. An effect has a name from a menu; an idea has a verb.

One object should carry the film from start to end and change its job on the way: the dot that leaves the words behind it becomes
the full stop; the book that opens is also the page that gets stamped. That is what makes a film feel made and not assembled.

## 2. Beats, then pictures, then movement

A beat is a moment after which people know something new. Three to six are enough for 5 to 10 seconds. Give each a name, a time
and a note in words that people would use, in `stage({ beats })` and in `assets/storyboard.md`. Every start time and every sound
is taken from these names, so a change of rhythm is a change in one place.

Lengths that work (our own working rules, the brief wins):

| What | Whole length | Where the time goes |
| --- | --- | --- |
| Logo alone | opening 1 to 2 s, end card 2 to 4 s | half action, half standing still; `references/logo-and-brand-motion.md`, section 3 |
| Lower third | 4 to 7 s | 0.5 s in, 0.3 s out, the rest stands |
| Post, short ad | 6 to 15 s | subject in the first half second, last 2 s for name and what to do |
| One step of an explanation, as a loop | 6 to 12 s | one change, and a breath before it starts again |
| Explainer in steps, for a feed | 12 to 20 s | the question is the first picture; about 3 s for each step and for the end |
| Explainer | 30 to 90 s | one new thing for each beat, 3 to 6 s each |
| Background loop | 4 to 12 s | nothing that asks to be read |

Then draw every beat as a finished picture and look at them side by side: `render-motion.mjs scene.html --board`. If the story is
not clear from these stills, movement will not repair it. **When the person is there, show the board and wait for a yes** before you
animate: a wrong story costs minutes now and hours later. Ask "is this the right story, in the right order?", not "do you like it?"

## 3. Time to read

Count from the moment when the text is whole, still and in front, not from the start of its movement. `motion-check.mjs` prints this
time for every text of a scene.

| Text | At least | Where the number comes from |
| --- | --- | --- |
| Title or line, alone on the picture | words ÷ 3 seconds, never under 0.83 s | our own working rule: 180 words a minute |
| Price, date, condition, legal line; an end card with address, hours, phone | 0.2 s a word + 2 s; from 10 words + 3 s | what Clearcast asks of British TV ads (seen in search results, December 2026), a good measure elsewhere too: people copy these |
| Three full lines or more | 0.25 s a word + 3 s | the same |
| Subtitle | 0.83 s, at most 7 s, up to 20 characters a second (children 17) | Netflix timed text guide (seen in search results) |

- Everything that is on the picture at the same time is read one after the other. Three texts of 2 s each need 6 s, not 2. The one
  exception is the same text in two languages: each person reads one of them, so count each for itself and take the longer. The checker does.
- In a phone number every group of digits counts as a word.
- Add 0.5 to 1 s when the eye must first find the text in a busy picture.
- Burmese, Thai, Khmer and Lao have no spaces between words. The number of words that a script finds is a guess: let somebody who
  reads the language read it aloud twice.
- While a voice speaks, show the words it says, or none. Two different texts at once are not understood.

## 4. One thing leads

At every moment one thing moves because of the idea. Others support it, a little later and smaller, or stand still.

- **Overlap.** Small things start when about two thirds of the last one are over. Waiting for the full stop each time makes a film
  limp; starting everything together makes it noise. Two large movements never run side by side: the next one, and the name of a
  logo above all, begins in the last 3 or 4 frames of the one before. If there is a second that you would warn people about, calm
  it.
- **Rest.** Before and after the most important moment, at least 0.4 s in which nothing moves. The picture that people should
  remember stands for 1.5 to 2 s at the end.
- **Wind-up.** A step back of about a tenth of the way, 0.2 to 0.3 s, says "now". Once in a film, for the thing that leads.
- **Reaction.** Weight is seen in what is hit: the shelf trembles, the page gives way by a hair. That does more than a bounce.
- **Paths.** Living and thrown things go in arcs, machines go straight. An arc is a second movement of the other axis with another
  curve: `x` with `inOut`, `y` with `rise`, then `fall`.
- **Leaving.** Either the next thing pushes the old one out, or everything leaves to the same side, faster than it came.

## 5. Moving type

- Move a word because of what it says, and only that word. "Bigger" grows; "in half" splits; the other words stand.
- Quick speech on one spot: one to three words at a time, 0.25 to 0.4 s each, at the same place and size, for eight words at most.
  Then the whole sentence stands and gets its time.
- Cut into words with `film.split()`. Letters only for Latin, Greek, Cyrillic and the like, only for headlines up to about 15
  letters. Letters of Burmese, Khmer, Thai, Arabic and Hindi join, stack and change places: cut apart, they are wrong, not
  stylish. `split(…, 'letters')` therefore gives syllables for Burmese and words for the others. In code of your own, `Intl.Segmenter`
  with `word` does it; `grapheme` does not: it tears မနက်ခင်း into မ, န, က်, ခ, င် and a း that stands alone. In Burmese look at the
  words all the same: the dictionary cuts အကောင့် into အကော and င့်. A piece that begins with a letter under ် or before ္ belongs to the
  one before it; `split()` puts them together.
- Come up from behind an edge with `.mask`, or uncover with `reveal`. Then the eye reads along with the movement. Many letters that
  each fade in at their own time cannot be read at all until the last one has arrived.
- Nothing turns, wobbles or tracks out while people should read it.

## 6. Lower thirds

1. It comes when the person has begun to speak, about half a second to a second after the cut, and leaves before the next cut.
2. Name first and larger (about 4 to 5 % of the height of the picture), role below it (3 %). Both inside 5 % from the edges; in
   upright pictures above the lower quarter, where the app puts its own things.
3. It has its own ground, a bar or a plate. Footage changes behind it, and a shadow does not save white letters on snow.
4. Try the longest name with the longest role, and a name in Burmese or Thai, before you call the design finished. A box grows with
   the name, and a second line is better than small type. Forty names are one scene and a list: `references/stage-and-render.md`,
   section 6. `assets/examples/lower-third.html` is built for it.
5. Deliver it transparent: ProRes 4444 for the editor, WebM for the web (`references/formats-and-delivery.md`), and say at which second it
   can be cut or held. Where the length is not known, deliver the coming, the standing and the leaving as one file with marks in the
   storyboard: an editor holds the still middle as long as needed.

## 7. Explainers

- One picture that changes explains better than ten pictures that replace each other. Keep the camera still and the parts in place.
- Order of each step: the state people know, then the cause, then 0.2 to 0.3 s later the effect. That small delay is what makes it
  read as "because".
- Colour is a word: the water is always this blue, and nothing else is.
- Labels stand at the thing, short enough to be read before the step is over. No key at the edge.
- Number the steps, and let the caption say in words what the picture shows. So it also works for people who do not see the movement.
- **Words first, the picture a third of a second later.** Start both at once, and people miss one of them. The words keep one place and the
  picture another, so that the eye learns the way after the first step.
- **One object goes through all steps, and each step does something else to it**: it is opened, pushed, stamped, put back. Steps that all
  arrive in the same way are slides, not a film.
- **Leave something undone in sight until the end**: the gap in the shelf, the empty chamber. That is what people wait for.
- 15 seconds hold a question, three steps and an end, with at most eight words in each. A fourth step needs more time, not faster words.
- `assets/examples/explainer.html` (three steps in 15 s, square and upright) and `assets/examples/loop-lock.html` (a loop of 12 s) are built
  like this.

## 8. Posts and ads

- The first frame is the cover: never an empty ground. The subject moves within the first half second.
- It works without sound, and the name does not come only at the end.
- One statement. What to do stands at least 2 s, and it is written, not only said.
- Free zones differ for each network and change often. Working rule for 9:16: top 14 % and bottom 25 % stay free of words and
  faces, the right edge too; then look at the network's current page.

## 9. Moving numbers and charts

- **Show what the number means, not only that it grows.** Every bar rises. "Three times as many" is understood when the old stack is
  laid against the new one, once, twice, three times: `assets/examples/chart.html` is built on that. Other measures: a thing people
  know, one unit that is counted, the place that is left over.
- The axis and the names are there first. Then the data comes, from zero and never from a cut axis, in the order of the story. Bars that
  belong together rise in the same time.
- A number that stands on something growing makes room before the next piece arrives. Otherwise each piece covers it for a moment.
- Count a number up only when the growth is the message. It ends at the exact figure, and that stands for its whole reading time:
  the checker counts from the moment when the number no longer changes.
- The scale never changes without being seen to change.
- Own digits: `format: (n) => new Intl.NumberFormat('en', { numberingSystem: 'mymr' }).format(Math.round(n))` writes Burmese digits
  everywhere; the language code alone gave Latin digits in the browser we tested.

## 10. Loops

- At the seam, place **and speed** must agree. Something that slows down to a stop at the end of each round is a beat, not a flow:
  good for an explanation, wrong for a background.
- Every part goes a whole number of rounds in the length of the loop. Waves that travel by whole wavelengths have no seam.
- A loop of n frames shows the frames 0 to n − 1. The first frame shown again at the end is a stumble. The renderer does this right;
  a list of frames you were given may not.
- Put the seam where nothing important happens, and start the file at the best picture, because that is the preview.

## 11. Sound

Decide it with the board: designed together with the picture, or silent on purpose. "We can add music later" gives a film whose
hits fall next to the beat.

- Every sound belongs to a beat: `film.cue('stamp', { at: 'stamp', file: 'sounds/stamp.wav', gain: -4 })`. Render once with
  `--clicks`: a tick at every cue shows by ear and in the timing picture whether they agree.
- Few sounds. One for the main hit, one that carries the change, one that closes. Each has the weight of what it belongs to.
- **With a speaker, the voice comes first.** Have it recorded and cut, take the times of the words from it (a transcript with word times;
  `video-editing` makes one), and put the beats on them. A picture comes with its word or a few frames before it, never after. Before there is a
  recording, read the text aloud with a clock: 140 words fill about a minute.
- Music with a tempo: take beats from absolute time, `const beat = (n) => first + (n * 60) / bpm`, and use `beat(8)` as a start
  time. Never add up rounded steps: at 128 beats a minute and 30 frames, 64 rounded steps are four frames off. Whole frames for
  each beat at 30 fps: 90, 100 and 120 beats a minute (20, 18 and 15 frames).
- When picture and sound cannot meet exactly, the sound comes a frame later, not earlier: we are used to seeing a hit first.
- Ask where a sound or a track comes from and what its licence allows. Without an answer, leave it out or make a simple one yourself.
- Mixing, speech and loudness for a finished film: `video-editing`.

## Before you go on

- [ ] The idea is one sentence with a verb, and it would be wrong for a competitor.
- [ ] The beats have names and times, the board tells the story without movement, and the person has seen it if they are there.
- [ ] Every text has its time, counted from the moment it stands still; the longest name and the other languages were tried.
- [ ] At each moment one thing leads, and there is at least one real rest.
- [ ] First and last frame are good pictures. Sound is planned, or left out on purpose.
