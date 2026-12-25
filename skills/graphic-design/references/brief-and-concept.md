# From the request to an idea

This file decides what the piece says and which idea carries it. Read it before you draw. A layout can be repaired; a poster
with two messages or no idea can only be started again.

## Ask once, and ask little

Look first: the website, older posts, the logo file, the shop sign in a photo answer half of it. Then put what is left into
one message, five questions at most, each with the answer you will use if none comes.

| Question | What it changes | If nobody answers |
| --- | --- | --- |
| Who sees it, and what are they doing at that moment? | How much they will read | Somebody passing by, two seconds |
| What should they do afterwards? One thing | What is second largest | Say what you understood and go on |
| Why do they not do it already? | The idea itself | Ask again. This answer is worth the most |
| Where will it be, and how large? | Size, words, type | The usual format from `assets/sizes.json` |
| What are the exact names, dates, prices? | Nothing here can be guessed | Write MISSING, never fill it in |
| What exists: logo file, colours, fonts, photos? | Whether you invent or follow | Say that you propose a neutral look |
| Who prints it, on what, how many, by when? | `references/print.md` | 3 mm bleed, and nothing goes to press before they answer |

If there is a brand guide, it wins over everything in these references except legibility and truth.

Write the answers into a copy of `assets/brief.template.md`. A missing fact stays visible as MISSING in the brief and at the
top of every message until it is known. Telephone numbers, opening hours, prices, awards, reviews and quotes that "look
right" are the most expensive mistake in this trade, because nobody notices them until the copies are printed.
Check the weekday against the date as well: a wrong pair often comes from copying the text of last year.

## One message

Say it in one sentence: *Whatever it is, bring it, somebody here has mended one before.* If the sentence needs an "and also",
there are two pieces, or one of them leads and the other becomes a small line.

Then sort every word of the copy into four piles:

1. **Stops me**: a few words, sometimes one.
2. **I need it**: what, when, where, how much.
3. **How to act**: one address, one code or one number, not all four networks.
4. **Nobody asked**: the greeting, the history of the firm, "we are pleased to". It goes. If the client insists, it goes to
   the back, to the caption or to the website.

Show the client the cut text beside the original before you draw. It is far easier to agree on words in a message than in a
finished layout.

### Words that say something

A line is worth its place when it could not stand on a competitor's poster. That takes a fact, so ask for facts, not for a
slogan: What do regulars say when they come in? What do you do that the shop next door does not? What is gone first?

| Dull | Why | With a fact from the client |
| --- | --- | --- |
| Quality you can taste | True for every kitchen | Baked at four. Gone by ten. |
| Big winter sale! | What, how much, until when? | Winter coats, half price until Sunday |
| Your partner for repairs | Nobody is looking for a partner | Bring it broken |
| Welcome to our new branch | Greets instead of telling | Now also in the old station, platform 1 |
| Learn more | Hides what happens next | See the menu |

Concrete noun, verb, short words. Read it aloud: if nobody would say it to a friend, it is not finished. In a second
language write the line new; a pun almost never travels.

## Find the idea

An idea joins what you say with something people already know, so that they understand it by seeing. Test: say it in one
sentence without words of style. "The Burmese 6 is the steam over the bowl" is an idea. "Modern, warm and clean" is a mood
that fits everything.

**Write down the default first.** What would everybody draw here? For a repair café: a wrench, a cog, two hands, a green
leaf. Those are off the table for this job. Then take the routes one by one, two lines each, no drawing yet.

| Route | Ask | Example |
| --- | --- | --- |
| The word | Does a letter, a number or the word itself look like the thing, or can it do what it says? | "broken" is broken, and the tape that mends it carries the date |
| The object | Which thing of this trade is nearly a sign already? Which small part of it is enough? | Bakers sign a loaf with cuts; three of them make an E |
| The use | What do people do with the piece: swipe, fold, tear off, hang, stick on? | One noodle runs through all five cards of a carousel, so you swipe to see where it goes |
| The moment | What happens a second before, or after? | The queue at six in the dark; the way home with a whole nursery on one motorbike |
| The complaint | What do people say while it is not solved? | "Radio. Hums, but not the songs." |
| The one fact | Is a number or a sentence so good that it needs nothing else? | "6:00" as large as the sheet |
| The other document | Which form does this world use every day: ticket, receipt, label, timetable, school report? | A concert as a weather forecast |
| The place | What stands around it where it hangs? | A lift poster that speaks to people waiting for the lift |

Go through all of them, because the first three ideas are usually the default in other clothes. Type the real words into
`scripts/type-sheet.mjs` while you think: the Burmese numeral, the steam over a bowl, was found by looking at a type sheet.

**Two routes together beat one.** For a night market of plants the moment gave the picture (people ride home with far too much) and
the other document gave the words their place: a motorbike has a number plate, so the plate says when (`assets/scene/`). Ask of every
picture which thing in it carries letters in real life, a plate, a price tag, a shop sign, a ticket, a stamp, and put the most
important fact there. The fact is then seen with the picture and needs no line of its own. A book fair can go all the way: the three
days are three volumes, the hall is a thin book, the price hangs on a card, and there is no block of text left (`assets/figure/`).

**Strike out** what must be explained, what needs a photo nobody has, what makes the joke larger than the subject, what
laughs at the reader, what lives from a pun the second language does not have, and what reminds you of an existing brand.

## Three directions that really differ

Three directions differ in **what is seen first** and in how it works, not in colour or typeface. Put them side by side at
200 px: if you cannot call them by different names, there is only one.

For the repair café:

| | Seen first | Works because | Type and colour | Risk |
| --- | --- | --- | --- | --- |
| **Broken** | A word that has snapped | The word does what it says; the tape is the date | Heavy grotesque, workshop green, tape yellow | The word must stay readable |
| **The patients** | A hospital list of things and complaints | People laugh and find their own toaster | Typewriter form, one stamp in red | Read at 1 m, not at 5 m |
| **One toaster** | A huge toaster with a plaster on it | Understood without any language | One flat drawing, one colour | Says "toaster", not "everything" |

Sketch them fast and grey: one HTML file, three `data-artboard` sections, the real headline, plain shapes, one ink. No colour, no
texture, no second round on any of them.

```bash
node <this skill>/scripts/render.mjs sketches.html --size 420x594      # the overview shows all three side by side
```

What it reports about stand-in fonts and edges does not matter at this stage; you want the overview. It also shows each sketch without
its words. Say what you see there. If it is not the subject, that direction lives from its headline, and you know it now.

Show the picture with one sentence for each and one recommendation: *I would take "Broken", because your problem is that people
think it is not worth it, and this one starts with exactly that.* If nobody is there to choose, choose, say why in one
sentence, and keep the sketches.

**When one is enough:** a further size, a post in an existing series, a correction. Even then write the default down first
and look for one better thought.

## Choose

Take these in order. A direction that fails one of the first four is out, however handsome it is.

1. **Is the message there without the small print?** Cover everything but the largest element.
2. **Does it belong to this client?** Put the competitor's name on it. If it still works, it says nothing yet.
3. **Does it show the trade at least once?** A name that is new says nothing about what is sold there, and a picture of the name
   alone does not either: a bakery called Star needs the loaf, not only the star. Cover all words and ask somebody what it is.
4. **Can it be made with what there is?** Time, pictures, languages, printer.
5. **Does it survive the smallest place it must live in?** Look at 200 px, or at 48 px for a sign.
6. **Can it go on?** Next month's post, the back of the card, the second language.

## A moodboard in words

When you cannot show pictures, describe what can be checked, not feelings:

- a place or an object: *enamel signs in a market hall*, not "authentic"
- a material: *flour-bag paper, one ink, slightly too much of it*
- lettering that belongs there: *the sturdy serifs on sacks*, not "a friendly serif"
- colours with an origin: *plum jam and apricot jam*, not "burgundy and orange"
- one thing it must **not** be: *no chalkboard, no wheat ears*

If the client sends pictures they like, ask of each what exactly they like: the space, the lettering, the colour? Take that
one property. Do not take the arrangement, the character or the mark, and never work "in the style of" a living artist or of
another brand: describe the property you need instead.

## Before you go on

- [ ] The message fits in one sentence, and the client has seen it.
- [ ] The words are cut, sorted and approved, in every language, in the `copy` block.
- [ ] The default is written down, and the chosen idea is something else.
- [ ] The idea can be told in one sentence without words of style.
- [ ] The choice has a reason that comes from the brief.
