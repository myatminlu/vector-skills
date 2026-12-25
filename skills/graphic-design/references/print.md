# Print

This file decides what must be known before the layout starts, which tool makes the file, and what you may honestly call it.
Paper has no undo: read it before you draw, not before you export.

**The printer's own template, profile and answer win over every number here.** Values marked * come from printers, trade pages
or profile registries, checked December 2026; they are safe starting points, not standards.

## First write to the printer

One message, before the layout. The answers decide size, colours and file type; each one that comes later is a repair.

```text
Hello, we are preparing <what, size, number of pages, amount>. Before we start:
1. Do you have a template (cut line, folds) for this product?
2. How much bleed, and how far must text stay from the cut?
3. Which paper will it be? Do you want CMYK for it, or do you convert RGB yourselves? Which colour profile and which PDF
   version (PDF/X-1a, X-4)?
4. What is the highest total ink for this paper?
5. Do you print spot colours, white, varnish or foil, and how should they and the cut line be named in the file?
6. Can we see a printed proof on the real paper, what does it cost, and until when do you need the file?
```

If nobody answers: 3 mm bleed (0.125 in in the US*), text at least 3 mm from the cut and better 5, 300% total ink on coated
paper, K100 text, fonts embedded, one PDF with one page for each side. And say that these are assumptions.

## Which route makes the file

| Job | Route | Why |
| --- | --- | --- |
| Poster, flyer, cover, few flat colours | `render.mjs --type pdf` with `--ink` | Everything from HTML and SVG, flat colours and type in real CMYK or spot, trim and bleed box |
| Round sticker, badge, coaster | The same with `--round` | Words are measured against the circle, and the cut line comes as a file of its own: "Round pieces" below |
| The shop converts RGB, digital print, many photos | `render.mjs --type pdf` without `--ink` | The honest RGB file. Only after the shop has said that it converts |
| Cards, forms, menus, long text, CMYK photos | Typst, `assets/print/card.typ` | Exact millimetres, CMYK throughout. No spot colours, no PDF/X |
| The shop insists on PDF/X | Affinity (free since autumn 2025 with a free Canva account*), InDesign or Scribus | They embed the profile. Of Affinity's presets, "PDF (press ready)" has bleed, the three PDF/X ones have it switched off* |
| PDF/X without a desktop program | WeasyPrint with `device-cmyk()` | It worked in our test, but it also put the PDF/X label on a file with RGB pictures, without a warning. Preflight it |
| Packaging | The shop's template in Illustrator or Affinity; you deliver the artwork as SVG or PDF | The cut line is theirs. Never draw your own |

Figma exports RGB without bleed, and Canva's bleed has to be switched on. Neither is a press file by itself.

### What a PDF from the browser is, and what it is not

Chrome writes RGB, one page box and no bleed information. `render.mjs` adds trim and bleed boxes, embeds the fonts, turns the flat
colours you name into ink, and writes the file anew, so that no RGB version of the page stays behind in it:

```bash
node <this skill>/scripts/render.mjs poster.html --for a3 --copy brief.md --review \
  --ink "#17191b=K100" --ink "#a3c2ae=C38 M10 Y36" --ink "#c8a24a=spot:PANTONE 871 C/C20 M36 Y79 K8"
node <this skill>/scripts/preflight.mjs artwork/poster-a3.pdf --print
```

Many inks are easier to keep in the brief, one per line in a block that begins with ` ```ink `: then it is `--ink brief.md`. A plain
gradient between two named colours changes with them. Photos, shadows and gradients that fade out, repeat or turn round
a point stay RGB, and it says so. The same red then stands on the sheet twice, once from your ink values and once from the printer's
conversion, and the two do not match: redraw such a piece flat. The file is not PDF/X and carries no output profile.

A PDF that another program changed and saved on top of the old one still holds both versions, and a shop that looks inside finds
RGB in your CMYK file. `preflight.mjs` reports it. Let that program write a new file.

**Never write "print-ready"** because a PDF exists. Say what the preflight found and what is open: *A3 with 3 mm bleed, all type
and colours in CMYK, most ink 285%, one photo in RGB at 280 ppi. No colour profile, not PDF/X, not checked with a certified tool,
no printed proof yet.* Name a standard or a profile only together with the question to the shop: which paper, which profile, which
ink limit. The message that goes with the files stands ready to copy in `assets/handoff.template.txt`.

Two traps while drawing: a CSS border is never thinner than 0.75 pt on paper, and boxes snap to whole pixels (3 mm became
2.91 in our test). Fine lines and exact measures belong into an SVG with a `viewBox` in millimetres, or into Typst.

## Bleed, cut, safe

- Every colour and picture that touches the edge continues to the end of the bleed. The paper moves in the machine, and what
  stops at the line shows as a white hair.
- No hard bright shape ends within 3 mm of the cut. It goes through the bleed or stays well inside: a corner that stops just
  before the line is a splinter on one sheet and gone on the next.
- Words, logos and codes stay inside the safe area. So do frames: an even border close to the cut is never even afterwards.
- In the page the body is as large as the sheet with bleed; `--w`, `--h` and `--safe-…` count from the cut. The marked picture
  shows the cut in pink and the safe line in blue.

## Black, white, colour

| Thing | Do | Why |
| --- | --- | --- |
| Small text, lines, codes | K100 alone | RGB black turns into about C77 M68 Y59 K93: four plates, coloured edges as soon as one shifts |
| Black letters and lines on a colour | `--ink "#17191b=K100 overprint"`: the colour runs on beneath them | If the colour is left out under the letters, the paper shows as a white hair as soon as a plate shifts |
| Black that lies half on a colour, half on white | The same, and the colour lies under **all** of it, 0.1 to 0.15 mm smaller at every edge | Without it the half on white looks greyer. Smaller, so that no coloured rim looks out |
| Large black areas | C60 M40 Y40 K100*, if the ink limit allows, without overprint. Give them a HEX value of their own (#17191c beside #17191b) | K alone looks dark grey beside it. Overprinted, the edge of a colour below shows through the black |
| Registration colour | Never in artwork | It prints on all plates in full |
| White on colour | Leave the paper free, never "overprint" | White set to overprint is invisible in most previews and missing on the sheet |
| White on brown or clear stock | Ask for white ink, as a spot colour with the shop's name | Paper white is not white there |
| Coloured small text | At most two inks | The plum of the example is C51 M92 Y42 K50 after conversion. C0 M80 Y0 K75 looks almost the same, and small letters keep clean edges |
| Bright screen colours | Show the client what is left before they fall in love | Through a common European profile #0000ff prints about as #224b99, #00ff00 as #8abf40, #ff00ff as #aa579c |
| Brand colour that must hit | Spot colour or a printed proof | A HEX value is no promise on paper, and a Pantone name is not the CMYK value next to it |

**Total ink**, all four added: newspaper about 240%*, uncoated paper 260 to 300%*, coated paper 300 to 330%*. `preflight.mjs`
names the most ink it finds, which belongs into the message for the shop, and warns above `--max-ink` (300 without another
number). It does not measure photos.

**Values for your colours.** With the printer's ICC profile and ImageMagick (version 6: `convert` instead of `magick`), divide the
numbers by 2.55 for percent:

```bash
magick -size 1x1 "xc:#5b1a3a" -profile sRGB.icc -intent Relative -black-point-compensation -profile printer.icc -depth 8 txt:-
```

Then round and clean: drop inks under 5%, and look for a mix with fewer inks for small type. `-colorspace CMYK` is no conversion,
it ignores the profile.

**If the printer sends none,** take FOGRA39, a common one for coated paper. A free copy with the `sRGB.icc` of the command above
(licences in the `README` beside them, read in December 2026):

```bash
curl -fLO https://raw.githubusercontent.com/norbusan/colorprofiles/master/FOGRA39L_coated.icc
curl -fLO https://raw.githubusercontent.com/norbusan/colorprofiles/master/sRGB.icc
# the finished file as coated paper shows it (pdftoppm belongs to Poppler)
pdftoppm -r 100 -png -defaultcmykprofile FOGRA39L_coated.icc artwork/poster-a3.pdf on-paper
```

Ubuntu's package `colord-data` has it too, with FOGRA47 for uncoated paper; newer ones are at eci.org. Show the client that last
picture: it is a calculation and no proof, but nobody is surprised later by a duller orange. If no profile can be had at all, take
the table below and write: *The ink values are mixed without your print shop's profile. Colours will be duller than on the screen.
Please ask for one printed proof before the full run.*

**Converters on the web know no paper.** They take the black from the brightest of the three screen values, so that a clear green
gets 38% black and prints as a dull #2b8169. If a client says "the print is so dirty", look at K first. Starting values,
calculated with FOGRA39 and FOGRA47 and rounded; call them a start, and ask for a proof:

| On the screen | A converter says | Coated paper | Looks like | Uncoated paper |
| --- | --- | --- | --- | --- |
| Red #d7261e | C0 M82 Y86 K16 | C0 M95 Y95 K5 | #dc241c | C0 M95 Y100 K0 |
| Orange #f28c00 | C0 M42 Y100 K5 | C0 M50 Y95 K0 | #f39215 | C0 M45 Y100 K0 |
| Yellow #ffd400 | C0 M17 Y100 K0 | C0 M15 Y95 K0 | #ffd500 | C0 M10 Y95 K0 |
| Green #2e9e4b | C71 M0 Y53 K38 | C80 M0 Y90 K5 | #10a149 | C75 M0 Y95 K5 |
| Teal #008c95 | C100 M6 Y0 K42 | C80 M15 Y35 K15 | #008e97 | C85 M0 Y30 K20 |
| Blue #1d5fb8 | C84 M48 Y0 K28 | C90 M60 Y0 K0 | #1260ab | C95 M65 Y0 K0 |
| Navy #14284b | C73 M47 Y0 K71 | C100 M80 Y30 K50 | #0f2b4d | C100 M70 Y20 K60 |
| Violet #6b3fa0 | C33 M61 Y0 K37 | C70 M85 Y0 K0 | #6c3f91 | C75 M95 Y0 K0 |
| Pink #e0457b | C0 M69 Y45 K12 | C0 M85 Y20 K5 | #e0447a | C0 M95 Y15 K5 |

On uncoated paper red, blue and violet stay duller whatever one writes: this red becomes about #e53d41, this violet #6a478a, and
K100 a dark grey. The same values on both papers are two different colours, so ask for the paper before you write any.

## Small type, lines, pictures

| | At least | Safer |
| --- | --- | --- |
| Text, dark on light | 6 pt* | 7.5 pt |
| Text, light on dark or on a photo | 8 pt*, medium or bold, no thin serifs | 9 pt |
| Lines, dark | 0.25 pt* | 0.5 pt |
| Lines, light on dark | 0.5 pt* | 0.75 pt |
| Lines, light on three inks or more | 1 pt (0.35 mm) | Mix the ground from two inks |

Ink spreads into light letters, so they need **more** weight on paper; on a screen it is the other way round.

**Resolution** is pixels divided by the printed size, never the number written in the file.

| Read from | Good | `preflight.mjs` stops |
| --- | --- | --- |
| Hand | 300 ppi | under 150 |
| 1 to 1.5 m | 150 to 200* | under 100 at 1 m |
| 1.5 to 3 m | 100 to 150* | under 50 at 2 m |
| Beyond 6 m | 50 to 100* | under 33 |

`preflight.mjs photo.jpg --print --mm 297x420` answers it before you place the picture. Enlarging a small file adds pixels, not
detail.

**Text by distance**, our working rule: about 17 pt for each metre is the least one can read without trying, twice as much for
people walking past. `render.mjs` prints how far every size carries. For official signs the law sets sizes: ask.

## Folded, bound, cut

- **Three panels are not equal.** The one that folds in is narrower, or it buckles: on A4 about 100, 100 and 97 mm*, on Letter
  3.6875, 3.6875 and 3.625 in*. On the back the order is reversed. In a zigzag fold all panels are equal.
- **Stapled through the fold:** a sheet is four pages, so the number of pages is a multiple of four, cover included. Extra pages go
  in by twos before the back cover: then everything that faces each other stays together. Say what both ways cost, four pages more
  or two fewer. The middle sheets stick out and lose a little at the outer edge when they are cut, so keep page numbers further in
  and ask how much.
- **Glued at the back:** the book does not open flat, so the inner margin is the widest. The width of the back comes from the
  printer, it hangs on paper and pages.
- Books and folders go out as single pages in reading order, not as pairs. The printer arranges them.
- No word and no face across a fold. Heavier paper must be scored before it is folded (US printers say from 80 lb text, about
  120 g*; ask), and dark areas crack along the fold.
- Glue areas, windows, holes and lips stay empty. Cut and fold lines lie on their own layer as spot colours, named as the shop
  names them, and are never mixed into the artwork.
- Large formats: a PDF page ends at 5.08 m. Build at 1:10 and write the scale into the file name; pictures then need ten times
  the resolution.

## Piece by piece

| Piece | What decides |
| --- | --- |
| Business card | Name, one role, two ways to reach. Two sides for two languages beat one crowded one. Usual sizes: 85x55 (most of Europe), 90x54 or 90x55, 3.5x2 in (US), 91x55 (Japan): conventions, so ask |
| Flyer | Front: one reason. Back: what, when, where, how. It is read in the hand, at 40 cm. See below |
| Round sticker | See below: a circle has no corners to put words in |
| Poster | Three distances: from across the street one thing, from 3 m what and when, from 1 m the rest. `render.mjs` judges A3 from 1 m: for a window run it again with `--distance 3`, and what it then calls too small must be only the rest |
| Menu | The dish names lead, prices stand in one quiet column (figures of equal width), in short groups under clear headings. Prices change: put them on an insert or a separate layer. Ask who names allergens |
| Label | See below: the law comes before the layout |
| Roll-up | The lowest strip disappears in the foot: ask how much. People stand in front of it, so name and line go to the top and nothing that matters below the knee |
| Shop sign | The name and one word what it is. Test at the real distance with a printed strip |
| Door sign, plate, cut film | See below: another machine, other files |

**Flyers.** Room that is left belongs to the facts, not to the margins. Where there is room, the address and the hours of a shop
stand in at least 12 pt Burmese or 13 pt Latin, and the address is never the smallest text. The street and the number are at least
as strong as "beside the school". Two printed sides are a chance: tell two moments, before and after, or give each side its own
colour. The same page once more in another language is a chance given away. If each side speaks one language, each carries all the
facts, because often only one of them is seen.

**Round pieces.** The page is a square, and the ground fills it with the bleed; the shop cuts the circle out of it.

```bash
node <this skill>/scripts/render.mjs badge.html --for sticker-50 --ink brief.md --cut CutContour --review   # another size: --mm 70x70 --round
node <this skill>/scripts/preflight.mjs artwork --print
```

- Words stay 3 mm inside the **circle**. A line comes nearest to it at its two ends, so the script measures every letter there.
- The cut line is a PDF of its own in a spot colour, on a sheet that fits exactly over the artwork. Ask the shop for the name it
  wants and whether it takes both files or one. It is cut, not printed.
- Digits are at least 4 mm high. A second row of digits in another script stays only if the round body of its digits is 2 mm or
  more. Look at the piece at 2 cm on the screen: what closes there is closed in the street.
- Say where it will live (sun, rain, a hot machine) and ask which film and which clear cover the shop takes for that.

**Labels.** Get the list of what must stand on it from the client, and do not take it for complete: ask who checked it. Forgotten most
often are origin, allergens, the way to keep it, the batch, the recycling mark.

- For food in the EU the letters are measured by the height of the small x: at least 1.2 mm, 0.9 on packs whose largest side is under
  80 cm²*. In points that depends on the font: 1.2 mm are 6.2 pt in Inter, 6.3 in Noto Sans, 7.5 in Zilla Slab, 8 in Newsreader. The
  millimetres win over the 6 pt in the table above. In the US it is 1/16 in on the lowercase o*.
- Name and weight must be seen together without turning the pack (EU)*. The figures of the weight have a height of their own by law, which
  grows with the content: ask for the number.
- The bar code comes from the owner of the number. EAN-13 at its smallest (80%) is 29.83 mm wide with the empty strips at both sides
  and 18.28 mm high*. Dark bars on light, never red ones: the red light of the reader does not see them.
- What to do if it does not fit: a fold-out label, a second one at the back, or fewer languages for each country. Not smaller letters.

**Signs, engraved plates, cut film.**

- **Exit, fire, first aid and warning signs are not design work.** Their form comes from a standard (ISO 7010) or the law of the country,
  and they are bought. Do not redraw, recolour or restyle them, and hang nothing in front of them. What you design stands beside them.
- **What stays says only what is true every day.** A line number, a price, opening hours, the name of a person belong on a part that
  can be exchanged. Ask where the thing will be next month: two fixed end stops above the windows of a tram are wrong as soon as it
  runs on another line. And nothing old is covered before the day on which the new begins.
- **The arrow is checked on the spot:** stand in front of the wall with the sheet in your hand, for every single door.
- A machine follows outlines: text to outlines, shapes closed and united, no lines with a width, no effects, one colour for each film or
  depth, in an SVG or PDF at 1:1. Ask for the thinnest line and the smallest letter of that machine. For the inside of a window the file
  is mirrored: write into the name which side it is for.
- Raised letters and Braille on doors follow the rules of the country. Ask the building's owner, and have the Braille read.
- Metal and film cannot be corrected: print it at 100%, tape it to the door, read it from where people come, and have it approved there.

**QR codes.** Dark on light, never reversed; four modules of empty space on all sides; level H if a logo covers the middle, and
then at most 30% of the width. Gold on white and white on black were not read in our test. At least 2 cm wide in the hand, and
about a tenth of the distance on a wall: 20 cm if people stand 2 m away*. A short address makes fewer and larger squares. A code from
this command is one vector shape and becomes K100 with `--ink "#000000=K100"`:

```bash
npx --yes qrcode@1.5.4 --type svg --error H --qzone 4 --output qr.svg "https://example.org/repair" < /dev/null
```

Without `< /dev/null` (Windows: `< NUL`) it waits for ever when another program started the shell. Use an address the client controls,
not one of a free redirect service that can end. Then read the code back **from the finished file**, saved as a PNG, and once more with
a phone from the printed proof:

```bash
npm install --silent --prefix ./qr-reader jsqr@1.4.0
node --input-type=module -e '
  import fs from "node:fs"; import jsqr from "./qr-reader/node_modules/jsqr/dist/jsQR.js";
  import { decodePng, withChannels } from "<this skill>/scripts/lib/image.mjs";
  const { data, width, height } = withChannels(decodePng(fs.readFileSync(process.argv[1])), 4);
  console.log(jsqr(new Uint8ClampedArray(data), width, height)?.data ?? "nobody can read this code");' flyer-a5.png
```

## Typst

`assets/print/card.typ` is a complete two-sided card in CMYK with Burmese and English. Its header has the commands. What to know:
write `cmyk()` for every colour, also for white and black; `text(fallback: false)`; line spacing `1em` for Burmese; a missing font
family leaves the words out with a warning, a missing weight is replaced **without** one; RGB pictures stay RGB; its PNG preview shows
neither bleed nor true colours. Tested with version 0.15.2 of the Python package.

## Proof and approval

1. **Words** read by a second person, in each language by somebody who speaks it. Numbers are dialled, addresses typed.
2. **On paper at 100%** from an office printer: cut it out, fold it, hang it up, step back.
3. **Printed proof** on the real paper when colour, fine type or money is involved. A screen shows neither paper nor ink.
4. Approval in writing for exactly one file: *approved: poster-a3-v3.pdf, 1200 pieces, <name>, <date>.*

## Before it goes out

- [ ] `preflight.mjs … --print` was run on **this** file, and its open points are in the message.
- [ ] The printer's answers are written into the brief, or it says that they are missing.
- [ ] Bleed on all sides, nothing bright ends just before the cut, words inside the safe area, folds free.
- [ ] Small text K100 or at most two inks, black on a colour overprints, large black agreed, total ink under the limit.
- [ ] Every picture has enough pixels for its size and distance.
- [ ] The code was read back. Names, dates, prices were compared with the brief (`--copy`).
- [ ] The message does not say "print-ready", it says what was checked and what was not.
