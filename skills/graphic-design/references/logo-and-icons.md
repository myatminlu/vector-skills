# Logo, small identity, icons

This file decides which kind of mark a job needs, how to construct it so that it survives sixteen pixels, one colour and a bad
printer, and which files the client gets. Store rules for icons are in the app-store-play-store-submission skill; here it is
about the drawing.

## Which kind of mark

| Kind | Take it when | Watch out |
| --- | --- | --- |
| Name set in type | The name is short, new or unusual; most small businesses | It needs one detail of its own, otherwise it is only a font. A name of two words carries the idea of both, not of one |
| Name and symbol | The name is long, or it will live on phones and shop signs | Two things to maintain. The symbol must also work alone |
| Letter | The name begins with a letter whose shape can carry something from the trade | A letter in a circle is the most common logo there is. Without an idea in it, do not |
| Badge | Coffee, sport, clubs, stamps | Falls apart under 60 px. Always deliver a small version without the ring of text |
| Symbol alone | The brand is already known | Never for a new name |

A new shop usually needs a well set name first and a small symbol for the profile picture second. Say so, even if a "logo"
was ordered: people remember the name.

## Find the form

1. Collect what is in the world of the name: the first letter, tools, products, gestures, the street, the reason for the
   name. Write down the default (a bakery: wheat, a chef's hat, a rolling pin) and leave it out.
2. Join two of them into **one** form. Bakers cut the loaf before it goes in; the cuts can be an E. Two things standing next
   to each other are not yet a mark.
3. Try twenty as black shapes, quick and rough. No colour, no name beside them. Look at all of them at 48 px.
4. Keep three that differ in the thought. Put each through the mark sheet **before** you show it.
5. Now the name: the real words in four to six typefaces (`type-sheet.mjs`), chosen so that thickness and corners of the
   symbol come back in the letters. Correct the gaps between letters by hand.
6. Colour last. A mark that needs its colour to be understood is not finished.

**One drawn letter in a set name.** Write the name as live text in an SVG and put a `<tspan>` around the letter that changes.
`render.mjs name.svg --type svg` turns the text into paths, and that letter gets a path of its own. Draw this one new, on the line
of the others and as thick as they are, and look at the gaps beside it with `--close`. Everywhere else you place the finished
drawing: `<img src="name-line.svg" alt="Our name" data-reads="Our name" data-keep>`. `--copy` then reads the name as if it were
text. Keep the live SVG for the day the name changes.

## Construct it in SVG

`assets/logo/mark.svg` is one path in a square of 200 units. Keep to this and most later trouble does not come up:

- **Few points.** Circles, arcs, straight lines. A curve with ten points has eight too many.
- **Openings are holes** (`fill-rule="evenodd"`), never white shapes on top. Otherwise they are white on the orange bag.
- **One fill for each colour, given once** on `<svg fill="…">`. Then the white version is one changed word. No gradient that
  carries the form, no shadow, no transparency, no strokes that the client can scale wrongly.
- **`viewBox` fits the drawing.** The tail of a y, the end of an e hang out of the box easily, and a program then cuts them
  off. `mark-sheet.mjs` finds this and names the box that fits.
- **Correct with the eye.** In a row of letters round forms stand out 1 to 3% above and below the straight ones. A circle alone
  beside a square needs about a tenth more width to look as large (Google's icon grid has 20 for the circle and 18 for the square).
  Horizontal bars look thicker than vertical ones of the same size. The middle by numbers is not the middle by weight: the pink
  dot on the sheet shows where the weight lies.
- `<title>` with the name. No scripts, no links, no fonts from outside in the file that you hand over.

**The thinnest place decides the smallest size.** What is 4% of the width is one pixel at 25 px, and below that it closes. In
the example the loaf's cuts come as close as 3.8%, so the mark ends at 27 px. The answer is not to make everything thicker, but
**a second drawing for small sizes**: fewer or rounder openings, twice the material between them. `assets/logo/mark-small.svg`
holds down to 13 px. Nobody notices that there are two; everybody notices a muddy favicon.

**Mark and name together.** The height of the symbol relates to something in the letters (cap height, two lines). The gap is a
measure from the mark itself, for example one cut wide, and the free room around the whole is the same measure. Deliver one
lying and one standing version. Below about 25 mm or 120 px the symbol goes alone.

## Test it

```bash
node <this skill>/scripts/mark-sheet.mjs mark.svg mark-small.svg --on "#ff9a56" --photo shop.jpg --beside other-1.svg,other-2.png
```

| Look at | It is wrong when | Do |
| --- | --- | --- |
| 16 and 24 px, enlarged | Openings are grey, the form is a blob | Small drawing, or a simpler mark |
| One colour | Something disappears | Turn the white detail into a hole |
| On black, on the brand colour | It sinks | A light version. Not an outline, not a white box |
| Busy ground | The openings fill with the picture | Rule: only on calm parts, or the version with a filled ground |
| Squint | Nothing is left but a disc | The openings are too fine; the idea sits in the details |
| Beside the others | You have to search for it | Different colour, different outline or different weight. Not larger |
| Profile picture, tab | It is cut or drowns on the dark tab | More room, or a favicon of its own |

Then ask two people what they see, without telling them. If both name something you did not want, believe them.

## A small identity

More than a logo, less than a brand book: name and mark in their versions, two colours with values, one typeface with two
weights, one device taken from the mark, and three things in use. The device is what makes the next piece easy: an extreme
crop of the mark, the row of cuts as a pattern, the colour split at a fixed height.

`assets/logo/logo-sheet.html` shows it in seven boards. The order matters more than their look:

1. The mark alone, on white, in silence. No sentence before it.
2. The thought behind it, in one or two lines.
3. The versions, the first choice much larger than the others.
4. The grounds.
5. Small sizes and the room around it.
6. In use, as it will really be: sign, bag, phone. Simple drawings of the client's own things beat bought mock-ups.
7. Colours, type, list of files.

Show **one** proposal in this depth, not three. Two others may be on one page behind it, if they were asked for.

## The files the client gets

| File | For | How |
| --- | --- | --- |
| `name-side`, `name-stack`, `name-mark`, `name-small`, each in colour, `-white`, `-black`, as SVG. A name without a symbol: `name-line` and `name-stack`, on one line and on two | Everything that takes SVG; editing | The command below. The text becomes outlines, and each copy is compared with its original |
| The same as PDF | Printers, sign makers, cutters | The same command; `--ink` makes it CMYK. It is made of outlines too, so nobody needs the font |
| PNG, clear ground, about 2000 px wide | Word, slides, chat | The same command; the real size stands in the name |
| Icon set | Website, phone, networks | Further below |
| Source with live text and the font's licence | Whoever continues the work | The folder you worked in |
| One page of rules | Everybody | The boards as PDF: `render.mjs logo-sheet.html --for slide --type pdf` |

Name the sources so that a stranger picks the right one, `example-bakery-side-white.svg`, because every file keeps the name of its
source. No "final", no "new2". One call makes the whole set, the second one checks it:

```bash
node <this skill>/scripts/render.mjs example-bakery-*.svg --type svg,pdf,png --scale 3 --ink "#5b1a3a=C0 M80 Y0 K75" --out files
node <this skill>/scripts/preflight.mjs files        # finds live text, linked files, holes and missing sizes
```

## Is it free to use?

What is marked * was read in search results only, not on the page itself: open the source before you rely on it.

- Look at the neighbours first: the same trade in the same town, the app stores, a picture search. Close neighbours are the
  real risk and the easiest to find.
- WIPO's Global Brand Database can be searched by picture, free of charge, **by a person in the browser**; its terms forbid
  automated queries*. National registers are not all in it, so the national one is a second search.
- **What the search says:** "I found nothing close there on this day." **What it does not say:** that the mark can be
  registered, that nobody uses it unregistered, or that nobody will object. Only a trademark lawyer can clear a name.
- In many countries the first to file has the right, not the first to use it; in Myanmar since April 2023*. Tell the client to
  file early if the name matters.
- Drawings from stock libraries, logo templates and design apps are sold to everybody and cannot become a mark of one's own.
- A mark that came out of a picture generator alone has weak protection: the US Copyright Office does not see prompts as
  authorship (report of January 2025*). Draw it, and keep the sketches with their dates.
- The font must allow use in a logo. The SIL Open Font License does; other licences differ (`references/scripts-and-fonts.md`,
  "Licences in five lines").
- **A picture of the goods is a weak mark:** a leaf for tea, a tooth for a dentist, a fork for a restaurant. Every competitor may draw
  one, and offices often refuse a sign that only describes*. The idea on top of it is what can be owned.
- **® only after registration**, in the country where it is registered and for the goods it covers; before that it is an offence in the
  UK* and can count as fraud in the US*. ™ needs no registration there.

For the hand-over: *I looked for similar marks in … on … and found none that is close. This is not a legal check. Before you put money
into signs and packaging, have the name and the mark searched and registered.*

## App icons and favicons

An icon is not a logo in a square. It is one form, seen at 60 px among thirty others.

- One object, one ground, two or three colours. No words, no screenshot, no photo, no frame of your own.
- The form fills 55 to 65% of the square. `mark-sheet.mjs icon.png --icon` shows it in every mask and measures it.
- Hand over the full square without rounded corners, shine or shadow: the phone does that, and doing it twice shows a rim.
- Test on a light, a dark and a busy home screen, and beside the icons of the competition (`--beside`).
- It must be told apart by its outline alone, because Apple and Android also show it in one tint.

`assets/logo/icons.html` draws every format from one mark; the page asks for its format and changes size and colours:

```bash
node <this skill>/scripts/render.mjs icons.html --for apple-icon,web-icons,android-icon --out icons
node <this skill>/scripts/render.mjs icons.html --for favicon --type ico --out icons        # 16, 32 and 48 px in one file
node <this skill>/scripts/preflight.mjs icons
```

| Place | What is different |
| --- | --- |
| Apple | Square, no see-through part. For the dark, clear and tinted looks deliver layers for Icon Composer: SVG on a canvas of 1024, text as outlines, numbered from back to front, at most four groups, **without** blur, shadow, shine or the mask. A flat picture is taken too, but then the system splits it by itself |
| Google Play | 512 px, 32-bit PNG, cut with a radius of 30%. Fill the square: where it is see-through, the store shows its own ground. Nothing about ranking, prices or installing |
| Android home screen | Two layers of 108 dp and a one-colour one. The form stays in the middle circle of 66 dp, so it is **not** the Play icon again |
| Website, installed | One "maskable" picture whose form stays within 80% of the width, on a full ground |
| Browser tab | 16 px, light or dark tab: the small drawing without margin, and with its openings filled if they carry the idea |

Sizes, limits and where they were read stand in `assets/sizes.json` (checked December 2026; the current page decides).

## Before you show it

- [ ] The idea fits in one sentence, and it is not the default of the trade.
- [ ] Mark sheet looked at: small, one colour, reversed, squint, beside others.
- [ ] A small drawing exists if the thinnest place closes above 16 px.
- [ ] Outlined copies compared with the original; nothing cut by the viewBox.
- [ ] Every version exists on one line and on two, in colour, white and black, as SVG, PNG and CMYK PDF, and has a name a stranger
      understands.
- [ ] The search for similar marks is written down, with date and place, and with what it does not say.
