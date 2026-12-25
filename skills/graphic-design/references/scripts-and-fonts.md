# Burmese and other scripts, and fonts

This file decides how words that are not Latin are set so that a native reader finds nothing wrong, which fonts can do it, what
their licences allow, and how text leaves the house. Latin habits (capitals, italics, letter spacing, tight lines) destroy most
other scripts, and nothing on the screen warns you.

## Before the first line

- **The words come from somebody who writes the language.** You may set them, shorten them together with that person, or draft
  them. A draft is marked as one until a native speaker has read it on the finished picture, not in a table. As long as nobody
  has, the letter to the client says so in its first lines.
- **One language leads.** It is larger and comes first; the other follows complete, in a block or column of its own, so that each can
  be read without the other. The review sheet shows both readings ("Only Burmese", "Only Latin letters"): look there for the date,
  the hour or the price that stands in one language only.
- **The same number of points does not look equally large.** `type-sheet.mjs` says at how many percent the second font looks the same.
- **Every language gets its own line breaks**, and often its own layout. Burmese and Thai lines are longer and need more height
  than the English one that the layout was drawn for. Draw with the longest and tallest language first.
- Ask which figures are wanted: ၆, 6, ๖, ٦. In prices and telephone numbers habits differ from place to place.

## The rules by script

**No letter spacing, no slant, no capitals** on any of them. Spacing opens gaps inside a Burmese syllable, tears joined Arabic letters
and breaks the line that holds a Hindi word together. Emphasis comes from weight, size or colour. Add `font-synthesis: none`, so
that the browser does not smear a bold or lean an italic that the font does not have.

**Lines with signs above and below touch long before their boxes do.** Between the lowest sign of one line and the highest of the
next a tenth of the type size stays free; below that they look like one word on a phone and on paper. `render.mjs` measures the
ink of the finished lines and reports less, and `type-sheet.mjs` calculates the line height that your own words need. If two lines
are still too close, break them at another phrase, so that the deep sign no longer stands above the tall one.

The line heights for headlines were measured on two lines of example words in weight 700, those for Burmese and Khmer with that
tenth. Yours can need more. Those for reading are our working values.

| | Headline | Reading | Where lines break | Fonts to put on the sheet |
| --- | --- | --- | --- | --- |
| **Burmese** | 1.6 Padauk, Noto Sans; 1.8 Noto Serif | 1.7 to 1.9 | Between phrases, by hand | Noto Sans Myanmar, Noto Serif Myanmar, Padauk |
| **Thai** | 1.3 Kanit, Noto Sans Thai; 1.65 Sarabun | 1.6 | No spaces between words: look at every break | Kanit, Mitr loud; Sarabun, Noto Sans Thai Looped to read |
| **Khmer** | 1.65 Noto Sans, 1.85 Noto Serif, 1.9 Moul | 1.7 to 1.9 | No spaces between words: U+200B where a line may end | Noto Sans Khmer, Battambang to read; Moul loud, at about 75% of the size |
| **Lao** | 1.5 Noto Sans | 1.6 | As Thai | Noto Sans Lao |
| **Arabic** | 1.0 to 1.2, Amiri 1.4 | 1.6 to 1.8 | At spaces, never inside a word | Cairo, Tajawal, Noto Kufi Arabic, Lalezar loud; Noto Naskh Arabic, Amiri to read |
| **Hindi** | 1.2 to 1.45 | 1.6 | At spaces | Baloo 2, Mukta, Hind, Rozha One, Noto Sans Devanagari |

### Right to left

It turns the whole layout, not only the text: `<html lang="ar" dir="rtl">`, `text-align: start`, the eye begins at the upper
right, a carousel is swiped the other way. Logos, clocks and the digits of a number do not turn.

- **Arrows:** "next" and "back" turn round. An arrow that points to a real place, a door or an exit, keeps its direction: the door
  does not change sides with the language. On a sign in two languages one arrow serves both.
- **Telephone numbers** run from left to right here too: `<bdi dir="ltr">022 555 01 44</bdi>`. Without it the groups change places
  (44 01 555 022).
- **Ranges** run with the language: the start of opening hours, dates or prices stands at the right. In Chrome a long dash does that
  by itself (08:00–16:30); with a hyphen and no Arabic word before it the hours stand the wrong way round, and with a `bdi` like the
  one above always. Words are safest, on plates and signs above all: من 08:00 إلى 16:30.
- **To check it without reading Arabic:** the letters of a word are joined. If they stand apart, or if there are more groups of
  joined letters than in the client's text, the program cannot set Arabic. Engraving and cutting programs often cannot: send outlines.

## Burmese in detail

- **Is it Unicode?** Old files and some phones still carry Zawgyi. `render.mjs` recognises it in the page. Ask for the text again in
  Unicode. If you must convert it, never do it blindly: a word or two can be read both ways, and a correct text is destroyed by the
  conversion. Send the result back and let a reader confirm it. The test does not cover Shan, Mon and Karen.
- **Line breaks.** Spaces stand between phrases, not between words. Chrome and Typst both break inside compounds and names (even
  inside the name of Yangon). In a headline put a `<span>` with `white-space: nowrap` around each phrase; in longer text at least
  around names, dates and prices. Then read every line end.
- **Nothing trims the line.** No `overflow: hidden` on it and no `text-box`: the upper and lower marks would go first.
- **Noto Serif Myanmar has the Burmese digits, but no Latin letters, no 0 to 9, no comma, full stop, hyphen or brackets.** ၃၅၀၀ is
  safe; 3,500 is drawn by whatever other font is at hand. Name a partner on purpose (`font-family: "Noto Serif Myanmar", Vollkorn`)
  or take Noto Sans Myanmar, which has them.
- Letter spacing stays 0 also when a Burmese word stands in a spaced English line.
- Beside Latin of the same size Padauk looks small: set it at about 120%.
- Weight: the round letters fill up quickly. 900 is for a few large words; under 14 px as seen use 500 or 600, light on dark 600.
- Pyidaungsu is widely used in offices. Take it from the official source; its licence (OFL) stands only inside the font file, so keep
  that text with the job.
- A PDF from the browser looks right, but words copied out of it contain stray spaces. Do not promise a searchable Burmese PDF.

```bash
node <this skill>/scripts/type-sheet.mjs --words "မနက် ၆ နာရီကတည်းက / Since 6 am" --get "Noto Sans Myanmar:900, Padauk:700, Noto Serif Myanmar:900"
```

## Fonts into the work

`type-sheet.mjs --get` puts static `.ttf` files with their licence and a `fonts.css` into `fonts/`. Link that file, not one single
font: Fontsource cuts a family into parts (latin, latin-ext, myanmar …), and one part alone lacks the digits.

```html
<link rel="stylesheet" href="fonts/fonts.css">      <!-- then: font-family: "Noto Sans Myanmar" -->
```

- Fonts from the client: put them into the same folder with an `@font-face` for each weight, and ask where they come from.
- **Watch the line "fonts" in every report.** "(stand-in)" means that the computer replaced a letter silently: another width,
  another face, or boxes. It is a fault even when it looks nice, because the next computer replaces it differently.
- Static files for PDF. Letters of variable fonts and OpenType fonts with CFF outlines become small drawings there (Type 3), and
  some printers refuse them. `preflight.mjs` names them.
- An SVG that is used as a picture loads nothing from outside, no fonts either. Give it outlines.

## Text to outlines

```bash
node <this skill>/scripts/render.mjs logo.svg --type svg,pdf      # artwork/logo.svg and logo.pdf, compared with the original pixel by pixel
```

Outline what leaves the house and must never change: logos, icon layers, SVG for other programs, a line for a cutter. Do **not**
outline what somebody still has to read, copy or correct, and never throw the version with live text away. For printers a PDF with
embedded fonts is better than outlines: small type stays sharper.

## Licences in five lines

Read the licence that belongs to the file. This table says what usually stands there (looked up in December 2026):

| Font from | In logo, print, picture | Hand the file to the client |
| --- | --- | --- |
| SIL Open Font License (Google Fonts, Fontsource) | Yes | Yes, with the licence text. Not sold alone. A changed or cut-down font may not keep a reserved name |
| Adobe Fonts | Yes, while you subscribe, also in logos | No. The client needs a subscription to edit; finished PDFs and outlines stay valid |
| Bought from a foundry or MyFonts | With the desktop licence; read the clause about logos | No, they buy their own. Web, app and e-book are separate licences |
| "Free for personal use" | No | No |
| Came with the computer | Usually in documents and pictures; check for logos | No |

Write down for each font: name, version, where from, licence, what the client must buy. It goes into the hand-over.

## Before you go on

- [ ] The words were read by a person who speaks the language, on the picture.
- [ ] No "(stand-in)" in the report, no faked bold or italic.
- [ ] Line height measured with these words; a tenth of the type size stays free between the marks of two lines.
- [ ] Every line break in every format was made or approved by hand; names and numbers stay whole.
- [ ] Letter spacing is 0 on every script except Latin, Greek and Cyrillic.
- [ ] The licence of each font is in the list.
