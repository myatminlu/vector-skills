# What stays, in which order, and where the cut falls

Read this before the paper edit and again before the fine cut. It decides the story, the first seconds, the pace, what
to lay over a cut, and what must never be done to somebody's words. Where a number has no source it is our own starting
point: change it when the film asks for it.

## One sentence first

Write it down before you read the transcript: *After this film, [who] will [know, feel or do what].* It goes into `note`
of edit.json. Every line of the paper is held against it: **if this line goes, what does the viewer no longer understand
or feel?** If the answer is "nothing", it goes, however well it was said.

## Reading the paper edit

`rough-cut.mjs` writes `edit/paper.md`: every sentence with number and time, lines out of the film in their place with
`[ ]`. Go through it three times, not once.

1. **Mark.** The claim, the best example, the moment where something changes, what the viewer should do. Then everything
   that is said twice, the warming up, the goodbye.
2. **Choose takes.** The script marks sentences that come again. Take the one that is complete and has no false start;
   then the livelier one; then the shorter one. In doubt the last one: the speaker stopped repeating when it was right.
3. **Read the result aloud in your head, as if you knew nothing.** Does every "it", "she", "that day" point to something
   the viewer has heard? Does an answer begin with "Yes, exactly", and the question is gone? Then keep the question, or
   put it on a card. Does a sentence promise three things and the film shows two?

An hour of talk is about 9,000 words. In a longer recording read 20 minutes at a time and write down one line for each
part: what happens, and the numbers of its best lines. Decide on this list, then go back into the parts that stay.

Too long? Take out in this order: repetition, greeting and thanks, sentences that only lead to the next thought ("Let me
come to the second point"), the second-best example, side stories, what the picture shows anyway, and only then more of
the pauses. They save the least, and they are what makes a person sound human. With a fixed length write it down as
`"max": 45` in `output` (or `rough-cut.mjs … --max 45`): the scripts then say how many seconds still have to go, and
what every piece takes. **Every sentence that was left out for the length is listed for the client**, with the offer to
exchange one for another.

## An order that carries each kind of film

| Film | Order | First picture | Cut first |
|---|---|---|---|
| Talking head, expert | Claim → why it matters to you → two or three points, each with an example → what to do now | The claim, on the face | "Hi everybody, my name is" |
| Interview, portrait | Strongest line → who this is → what was hard → what changed → what it means | The person doing the thing, not sitting | The interviewer, unless the answer needs the question |
| Tutorial, screen recording | The finished result → what you need → the steps in the order the viewer does them → how to see that it worked → the usual mistake | The result | Waiting, menus opened by mistake, "as you can see" |
| Podcast with picture | Best exchange as an opening (20 to 40 s) → who is here and why → chapters | Faces | False starts, sound checks, detours. Leave the talk itself alone |
| Product film | The problem in one picture → the product solving it → proof → the ask | The product in use | Company history |
| Event film | Where and what → people, hands, details → the high point → what remains, or the next date | The fullest moment | Speeches, except one sentence |
| Vertical clip from a long film | One thought, complete in itself: question or claim → reason → end | The line that makes one want the next | Everything that needs the rest of the film |

A vertical clip is not a shortened film. Find a passage that needs no introduction, begin on its strongest line and stop
right after the answer. Two clips with one thought each beat one with two. Count before you choose: people say about 150
words a minute, so 35 seconds hold some 85 words.

A closing sentence that sums up ("flour, water, eight hours of patience") is short, and each of its parts needs its own
picture for as long as it is spoken. The speaker's face under the whole list says nothing new; two of three pictures
look as if one was forgotten. When a part lasts under a second, take the picture in which its one movement is seen at
once.

## The first seconds

No logo, no greeting, no slow fade: people leave before the film has begun. Subject and promise are there after 3
seconds in a vertical film and after about 10 in a long one. YouTube counts who still watches after 30 seconds and
advises to move the strongest part forward; TikTok advises advertisers to win people within the first 6 (both December
2026, the current pages decide). Most feeds start a film without sound, so the opening must also work mute: captions
from the first word, or the question on the screen.

Three openings that work with footage you already have: the strongest sentence, the finished result, the moment just
before something happens. Move the line to the front (`rough-cut.mjs edit/edit.json --order 16,1-15`). To hear it again
later in a long film, write a second piece with its own id and the same times. **The film must keep what its opening
promises**: a line that sounds dramatic only without its context is a lie, and people remember it.

## Where the cut falls

Cut when the thought is complete, when somebody else has something to say, when the picture has told everything. Do not
cut while a face still answers, or while a hand is on its way. Many editors follow Walter Murch's order when a cut
cannot be right in every way: first the feeling, then the story, then the rhythm; continuity of movement and place comes
last and may be given up.

- **Cut during a movement** (sitting down, turning, reaching): the eye follows the movement and misses the cut. To find
  it, look closely: `media-report.mjs walk.mov --from 1:20 --to 1:24` makes a sheet with ten pictures a second and their
  times.
- **Two pictures of the same person must differ clearly** in size or angle. A small difference looks like a mistake.
- **Let the sound lead.** `"join": { "jcut": 0.5 }` lets us hear the next person before we see them, `lcut` lets a
  sentence run on over the next picture. A conversation in which picture and sound always change together feels cut by a
  machine.
- **Leave air at the end of a thought.** 0.5 to 0.8 s after a sentence that should sink in, a second before a new
  chapter, about a second after the last word of the film: the closing fade needs it.

## Pauses

Between two sentences the script leaves `--before` plus `--after`: 0.55 s in a wide film, 0.3 s in an upright one. It
measures in the sound, because the word times of a recogniser run into the pause and make it look shorter than it is.
Good for an explanation are 0.5 to 0.8 s where somebody has sat down to watch, and about 0.3 s in a clip. For a person
who is thinking both are too short: a calm interview begins at `--before 0.2 --after 0.7`. The same options make a cut
that already stands closer or looser. They set every end anew, so do it first, and only then give back by hand (raise
`to`) the pauses that mean something: before the important word, after a hard sentence, when somebody searches for an
answer, before a laugh. If every pause is equally short, the speaker sounds out of breath, and nobody can say why the
film is tiring. A cut that would save less than 0.15 s is not made: the jump costs more than the pause.

**Somebody who bears witness, mourns or remembers keeps every silence.** There the pause is the sentence.
`rough-cut.mjs talk.mov --whole` divides the recording into lines and cuts nothing; what goes is decided line by line,
never by a length of pause.

Take out "um" only where it stands free; the script leaves the others in and lists them. `--fillers "um,uh"` also works
later on a cut that has pieces, and leaves the ends that you set. Two or three per minute disturb nobody.

## Cuts inside a sentence, and how to hide them

A cut inside a take makes the head jump. `rough-cut.mjs` names these pieces. In the order in which to try:

1. **Another picture on top**, from about half a second before the cut to at least 1.5 s after it. Best of all, because
   it can say something of its own.
2. **Another camera** for the second half: `--camera camB=5b,6`.
3. **Another size**: `zoom` 1.2 against 1, with `focus` on the eyes. Under about 15 % it looks like an accident. Change
   size with the thoughts, not with every cut, or the picture pumps. 4K footage in an HD film takes up to 2 without
   losing anything.
4. **Leave it.** In a fast vertical film the jump is a style people know. In a serious interview it is not.

A crossfade does not hide a jump. It says "time has passed".

## Pictures on top

- They show what the words mean or what words cannot say. A word that is illustrated literally ("time" → a clock) is
  worse than the speaker's face.
- Begin 0.3 to 0.5 s before the word, stay 2 to 5 s, end on a cut or in a pause. Two or three in a row, from wide to
  close, tell more than one.
- **Compare the length of the clip with the sentence before you place it.** The report has its length, `speed` makes it
  shorter (`references/picture.md`, "Frame rate"), and the paper has the times of the sentence. A clip that is too short
  ends before the last words, and the film goes back to the speaker: `for` as long as the clip lasts, never its last
  picture held.
- **Begin when the action enters the picture, and end while it goes on.** The first and the last second of a take often
  stand still; the report names these places. A close-up in which nothing happens looks like a fault after half a
  second, and `deliver-check.mjs … --edit` names every one of them with its time. One that has to stay belongs in the
  note to the client.
- **The strongest sentence belongs to the face.** Cover the explanation, not the confession.
- Their own sound at `"gain": -18` makes them real: steps, a machine, a street.
- They must be true. Another shop, another machine or a generated picture under "this is our kitchen" is a false
  statement. Say it on screen (*archive picture*, *example*) or take something else.

## Pace

In a study of 210 feature films the average shot lasted about 10 s from 1930 to 1955, and about 4 s in the years 1990 to
2015: that is scale, not a target, and there is no reliable study for short films. What counts is change: a fast passage
is only fast beside a slow one. Look at `preview-film.jpg`: when one row of tiles after the other looks the same, the
eye has nothing to do. Starting points: something new to see every 3 s or so in a vertical film and every 8 to 15 s in a
talk; as long as you like where the person is gripping.

## What must never happen to somebody's words

An editor can make a person say anything. This is the one place where a mistake cannot be repaired after publication.

- **A sentence is made only of words from one answer, in their order, about the same thing.** Never join halves of two
  answers, also when it would "say the same, only shorter".
- **Never cut away what limits a statement**: not, if, almost, some, in my case, back then, I think, the unit of a
  number.
- **Never put an answer under another question.** A question may be shortened on a card; its sense stays.
- **What the speaker asked to leave out stays out**: of the film, the captions, the transcript that is handed over and
  the cover, also when it is the strongest passage. Offer another opening of the same strength, and say that this one is
  gone.
- **Listening faces come from the same moment.** A nod from ten minutes later is an agreement that never took place.
- **Nothing is invented**: no generated voice to finish a sentence, no quote on a card that was not said that way, no
  captions that say it better than the person did.
- An order that changes the argument, or a sentence shortened inside, goes on the list for approval, with source times:
  "Piece 7 leaves out '…' between 04:12 and 04:15".

Test for every quote in the opening and every clip: read the three lines before and after it in `paper.md`. If they
would change what a viewer thinks of the speaker, they belong in the film, or the quote does not.

## Reading the preview

| On the sheet | Look for | Then |
|---|---|---|
| `preview-cuts.jpg`, both sides of every cut | Closed eyes, a half-open mouth, a jumping head, the same picture twice, a third picture flashing between | Move the cut by 0.1 to 0.3 s, or hide it as above |
| `preview-film.jpg`, equal distances | Rows that look alike, heads cut off by the crop, a title over a face, a dark or grey shot between good ones | Pictures on top, `focus`, `color` |
| `preview-sound.jpg`, voices blue, music orange | Red ground (complete silence), one speaker clearly higher than the other, orange as high as blue | `references/sound.md` |

For a place that bothers you render only that: `render-edit.mjs edit/edit.json --preview --from 0:40 --to 0:44`.
`part-film.jpg` then shows ten pictures a second, enough to see a blink or a flash.

Look at the sheets, correct, render, look again. The first look finds the coarse mistakes, and only the second one finds
what the corrections broke.

## Before you call it a fine cut

- [ ] The first piece makes the promise, and the last one keeps it.
- [ ] Every "it" and "they" has something to point to.
- [ ] No sentence is made of two answers; everything shortened inside is on the approval list.
- [ ] No jump inside a take without a reason.
- [ ] At least one place where the film breathes.
- [ ] The length fits the place it is made for, no speech was sped up to get there, and what was left out for it is
      listed.
- [ ] Every part of a closing list has its own picture, and no close-up stands still.
