# From the idea to a layout

This file decides what is big, where things stand, which letters and colours do the talking, and what to try when the result
is dull. Numbers without a source are our own working rules: break them when you can say why.

## The order that works

1. The page at its true size, with the safe area.
2. The one element that carries the idea, so large that it feels wrong. Then a little larger.
3. The smallest text, at the size it needs where people see it (11 px on a phone is 30 px in a 1080 px picture).
4. Everything else in **one** size between the two. Three sizes are enough for nearly every piece.
5. One line on which the texts begin.
6. Take away: every line, box, icon and word that nobody would miss.
7. Colour last. If the grey version has no order, colour only hides that.

## One thing is big

People see one thing first. If you do not choose it, the page chooses the button or the brightest corner.

- The dominant element takes 40 to 70% of the height or the width. In the example poster the word is as tall as the sheet and
  the small text is about a fiftieth of it.
- Neighbouring sizes differ by at least 1.5 times. 32 beside 36 looks like a mistake, 32 beside 64 looks like a decision.
- Large does not only mean enlarged. Let it run off the edge, turn it, let it be the ground, or let the small text stand
  inside it. A thing that is cut by the edge looks larger than the same thing shown whole.
- Two large things of equal size cancel each other. Make one the picture and the other its caption.

**Test:** the "Squint" picture on the review sheet. Say what is still there. It must be the thing that carries the message.

## Space is a decision

Equal margins, everything centred, equal gaps: that is how a page looks when nobody decided.

- Collect the empty space on one side of the large thing instead of spreading it evenly around everything.
- What belongs together stands at most half as far apart as what does not. Then lines and boxes become unnecessary. A rule or a
  table row that runs on through two groups makes a pair of strangers: a price and a street.
- One left edge for all text. Centre only when there are three short lines or fewer, or when the subject is symmetrical (an
  invitation, a certificate, a label on a jar).
- Margins of 5 to 7% of the short side for words. Pictures and colour go to the edge, and into the bleed on paper. Words on a
  label, a card or a thing in the picture stay at least a third of their size inside its edge, counted from the signs above and
  below the letters. `render.mjs` names the ones that almost touch it.
- Anchor something at the bottom. A page whose lower third is empty by accident looks unfinished, one whose lower third is
  empty because a huge word stands above it looks calm. The squint picture shows which of the two it is.

### Structures to begin with

| Structure | Good for | How it is built |
| --- | --- | --- |
| Cropped | One object, one face, one letter | It fills the page and is cut on two sides; the words stand in the hole it leaves |
| Type as picture | A strong word, no photos | The word is the drawing: turned, broken, stacked, cut; everything else small and quiet |
| Seventy to thirty | Picture and facts | An uneven split, never half and half; the smaller part holds the facts |
| The list is the hero | Programmes, menus, prices, reasons | The items themselves in the large size, no headline above them |
| Object with labels | Explaining, food, technical things | One drawing in the middle, short lines to short words |
| Borrowed document | Events, sales, notices | A ticket, receipt, timetable, school report from the world of the subject, set correctly |
| Row with one exception | Choice, difference | Twelve equal things in a strict grid, one is different: that one is the message |
| Running line | Series, carousels, two sides | One line or shape goes through all pieces and holds them together |

## When it is dull

Do not add. Find the sentence that fits and do what stands beside it.

| What you see | Try |
| --- | --- |
| Everything is medium | Double the largest element, halve the rest, then look again |
| It could be for anybody | Back to the idea. Replace the general picture by a thing only this client has |
| A centred stack | Push the whole column to one edge and give the rest to the picture |
| It looks like a web page | Out with buttons, cards and icons. Let something leave the page, turn something |
| Too many boxes | Remove all frames and grounds, put back only the one that hurts |
| Neat but silent | Picture and headline are equally loud. Make one three times as large as the other |
| Picture above, words below, strangers to each other | Let them meet once, on purpose: a wheel stands in the gap of the headline, a tape across the word carries the date |
| Colour everywhere | One ground, one ink. The accent in a single place |
| There is room left over | Enlarge the main thing, then the facts people act on, until the rest is a margin. Never fill room with a pattern |
| The photo is weak | Use a third of it: a hand, an eye, the edge of the bread |
| The drawing looks like clip art | No outline, no gradient, no shadow. Only flat shapes with one common corner and one common thickness |

### The default look of machines

People have seen these so often that they stop looking. Each can be right, but only with a reason from the brief.

- **Boxes.** A coloured bar at one side of a box; a tinted box with a border of the same colour; three equal cards with icons;
  the same rounded corner on everything.
- **Labels.** Badges and pills; a small spaced line in capitals above every heading; 01, 02, 03 before things that have no order;
  a row of four large figures.
- **Colour and light.** Purple to blue; near-black with one neon green; cream paper with an elegant serif and a rust-red accent;
  glow, glass and floating 3D shapes.
- **Order and words.** Everything on the middle axis with a grey line and a button below; emoji as icons; "elevate", "unlock",
  "discover", "premium".

What they do is done better by size, space and weight: a heading that is large needs no label above it, and what stands apart
needs no box. **Three of them in one piece: start again at the idea, not at the colours.**

## Type

**Choose by looking, not by name.** Ask how the headline would be spoken: loud or quiet, quick or slow, official or by hand.
Ask where the subject already has letters: flour sacks, bus timetables, school books, shop signs. Then set the real words in
four to six candidates:

```bash
node <this skill>/scripts/type-sheet.mjs --words "Bring it broken" --get "Bricolage Grotesque:800, Anton, Zilla Slab:700, Familjen Grotesk:700"
```

A place to start, all of them under open licences on Fontsource (looked up in December 2026); they are not a list to stay in:

| It should sound | Put these on the sheet |
| --- | --- |
| Sturdy, made by hand, food | Vollkorn, Zilla Slab, Bitter, Alegreya, Young Serif |
| Loud, narrow, seen from far | Anton, League Gothic, Barlow Condensed, Big Shoulders Display, Sofia Sans Extra Condensed |
| Everyday with a character of its own | Bricolage Grotesque, Familjen Grotesk, Schibsted Grotesk, Hanken Grotesk, Chivo |
| Elegant, high contrast, large only | Bodoni Moda, Gloock, Abril Fatface, Cormorant |
| Soft, for children | Baloo 2, Fredoka, Nunito, M PLUS Rounded 1c |
| Technical, forms, timetables | IBM Plex Sans, IBM Plex Mono, Overpass, Barlow, Courier Prime |
| To be read, serious | Source Serif 4, Literata, Newsreader, EB Garamond |

- **One family is enough**: a heavy weight for what is large, a middle one for the rest. A second family needs a job of its
  own, and must differ clearly. Two similar sans serifs look like an accident.
- Weights at least two steps apart (500 and 800, not 500 and 600).
- Inter, Poppins, Montserrat, Playfair and Space Grotesk are good and seen everywhere. Take them for a reason, not by habit.
- Other scripts need their own choice and their own rules: `references/scripts-and-fonts.md`.

**Headline details that separate finished from nearly finished**

| Detail | Do |
| --- | --- |
| Line breaks | By sense, by hand, for every format. No single short word on the last line. `text-wrap: balance` helps, it does not decide |
| Line height | Large Latin 0.9 to 1.05, reading text 1.3 to 1.5 |
| Letter spacing | Very large Latin a little tighter (-0.5 to -2%), small capitals wider (+4 to 8%), otherwise 0. Never on Burmese, Arabic, Thai, Khmer or Hindi |
| Edge | Round and slanted letters look indented: push a large O, S, T or a quotation mark out by 2 to 6% of its size until the edge looks straight |
| Pairs | In a word of poster size correct AV, To, r. by hand |
| Signs | ’ and “ ” (or the ones of the language), – between numbers, × for dimensions, a no-break space between number and unit |
| Figures | Lining figures beside capitals; figures of equal width in price lists (`font-variant-numeric: lining-nums tabular-nums`) |
| Ligatures | Off in codes, addresses and spaced words: "ff" in #ff9a56 becomes one sign otherwise (`font-variant-ligatures: none`) |
| Small text | Not lighter than 400, and at least 500 when it is light on dark in print |

## Colour

Take it from the subject, not from a palette website: the jam, the enamel, the paper of the ticket, the light at the hour.
Or from the place: which colour does nobody else on that wall, that shelf or in that feed use? A colour with an origin is
easy to defend and easy to extend.

- **Three roles:** a ground (most of the surface), an ink for words, one accent for the one place the eye should go to. Tints
  of these before a fourth colour.
- **Unequal amounts.** About 75, 20 and 5%. Three equal thirds fight.
- The ground makes the mood. Try it early: the same rough layout on four grounds, as four `data-artboard` sections in one file, side
  by side in the overview. White, a dark one and two strong middle tones. The middle tones are the ones people forget, and they
  carry dark ink well (the poster's green has 9:1).
- The ink need not be black: a very dark version of a colour already there holds the page together.
- Contrast is measured, not felt: `node <this skill>/scripts/contrast.mjs "#17191b" "#a3c2ae"`. Text needs 4.5:1, or 3:1 when
  it is seen at 24 px or more (19 px when bold). In print there is no such rule, but the numbers are a good guide.
- Look at the grey picture and at the red-blind and green-blind ones on the sheet. Nothing may be said by hue alone.
- Colours belong to somebody in every country: parties, religions, mourning, a competitor. Ask one question about it.
- For paper check early what the ink can do (`references/print.md`): screen blue, green and neon do not exist there.

## Pictures

**You have no photographs.** Say so in the first answer and plan for it. What works without them, best first: the words
themselves; one object built from five to ten simple shapes; one shape repeated; a numeral or a letter as an object; a
diagram that really explains; the borrowed document.

Drawing in SVG so that it holds:

- Begin with the black silhouette in a square of 200 units. If it cannot be named at 64 px, detail will not save it.
- Few, large shapes; circles, arcs and straight lines before free curves. One thickness, one corner radius, at most three
  colours. No outline around filled shapes, no shadow, no shine.
- Cut-outs are real holes (`fill-rule="evenodd"` or a mask), not shapes in the colour of the ground.
- **Shapes that touch do it clearly.** The hand closes round the handle, the pot stands on the board; or there is a gap one can
  see. Almost touching shows that a figure was built from parts. Between leaves or arms that overlap, the ground shines through as
  bright specks: lay one dark shape behind them. Go to each of these places at 400%: `render.mjs … --close 62,40`.
- Draw it once as a `<symbol>` and use it everywhere, so that a correction reaches every piece.
- Do not trace a photo or another drawing.

**When one object is not enough: a scene.** A heap of plants, a full table, a street. It needs patience, not a drawing program, and
`assets/scene/` shows how forty leaves become one picture:

- **Functions instead of paths.** A `<script>` in the page may draw. A leaf is one function with length, width, turn and bend; the
  heap is a list of calls from the back to the front. Moving one plant is changing one number.
- **Light chooses the colours.** Decide which lamp is on and give everything two or three tones by its distance from it: near is
  light, far is nearly the ground. That gives depth without one gradient, and a reason for every colour.
- **One cut.** Where shapes overlap, a line in the colour of the ground parts them, the same width everywhere.
- **Leave out what the night, the edge or the reader can add.** The motorbike in the starter is a lamp, a plate, two feet and
  two mirrors; everybody sees the rest.
- **Name every thing as it is called there.** Not a cactus but the prickly pear beside that road, not a pot but the black nursery
  bag. The general version is what makes a drawing look like stock.
- **Tilt the whole thing** by five to eight degrees when it should be alive, and let it leave the sheet on one side.
- **One small thing for the second look**, away from the centre: the eyes of the rider in the mirror. One, not five.
- **Let the things carry the words.** Every line that stands on something in the picture, a spine, a plate, a card on a cord, is one
  line less in the text block.
- After each round look at the picture without words and say what else it could be. In the starter a row of red leaves was
  meant to stand in the tail light, and everybody saw hearts.

**A person** is looked at first, and then people look where the face looks: let it look at the words. The face in `assets/figure/` is
about thirty shapes, one half drawn and mirrored; the light in the eyes is not mirrored, it lies on the same side in both. A hand
that holds something is easier to believe than an empty one, and an arm comes from an elbow at the side, not straight up like a
post. The edge of the sheet cuts between two joints: between lip and chin or below the chin, never exactly at chin, wrist or knee.

**With the client's photos**

- Ask for the original files. Pictures that went through a chat app have usually lost most of their pixels; `render.mjs` says when
  your layout enlarges a picture. `preflight.mjs` says how large it can be printed, and often that somebody enlarged it before you.
- Look at every one, then take one, not a collage. It has one clear subject, light from one side, and a calm part for words.
- Crop hard and decide where the person looks: into the page, towards the words.
- Pictures from different sources become a set through the same crop, the same light and the same treatment. Two tones work
  on nearly everything:

```css
.photo { background: #1c3c91; }                       /* becomes the black of the picture */
.photo img { filter: grayscale(1) contrast(1.2); mix-blend-mode: screen; }
/* on a light ground: mix-blend-mode: multiply, and raise brightness() until the light parts show the pure ground */
```

- **Words on a photo:** first move them to a calm part, then crop differently, then darken the edge under them with a gradient
  (`linear-gradient(to top, rgb(0 0 0 / .7), transparent 45%)`). It lies between photo and words, so give the words the higher
  `z-index`. A box behind the words is the last resort. The check measures the finished pixels at the weakest letter and says
  where that is. If it and your eye disagree, open that place at full size and find out why before you change anything.
- For print, blend modes and filters stay RGB. Render the finished picture alone as PNG at 300 ppi and place that.

Generated and bought pictures, consent and licences: `references/handoff-and-rights.md`. Never let a picture generator draw
words, and never a face that is meant to be a real person.

## Diagrams and infographics

- The headline is the finding, not the topic: "Most guests come by bus", not "How our guests travel".
- One statement for each picture. Label the bars directly instead of a legend.
- One colour for what matters, grey for the rest. Several series: also differ in shape or label, because colour alone fails
  for many readers. A set that stays apart for colour-blind readers: #E69F00 #56B4E9 #009E73 #0072B2 #D55E00 #CC79A7.
- Pictures that show amounts grow by area, not by height: twice as much is 1.41 times as tall.
- All numbers come from the client, with source and date in small print under the drawing. No number, no diagram.

## Before you go on

- [ ] The squint picture shows the thing that carries the message.
- [ ] Three sizes of text, clearly apart; one left edge.
- [ ] The empty space is on purpose and in one place.
- [ ] The typeface was chosen from a sheet with the real words, and there is a sentence why.
- [ ] The palette has an origin, the accent stands in one place.
- [ ] None of the worn-out looks is there without a reason; picture and words meet somewhere.
- [ ] Line breaks were looked at in every format.
