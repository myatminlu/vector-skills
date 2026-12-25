# Languages and scripts

A layout that is only tried in English breaks in the language its users read. Read this when the product has a second
language, a script with stacked marks (Burmese, Thai, Khmer, Lao, Hindi, Bengali, Tamil), or runs from right to left.
The line heights and wrapping behaviour below were measured in Chromium in December 2026.

## Every second language

- **Room to grow.** From English to other European languages short words grow most: up to 10 characters to two or three
  times the length, 11 to 20 about 1.8 to 2 times, long text about 1.3 times. A button or tab that fits exactly in
  English is too small. Test with the longest real translation, not with "xxxx".
- **Wrap before you cut.** Labels may take two lines. A cut text needs a way to read it in full.
- **No sentence is glued together from parts** in code, and no text is inside a picture.
- **Dates, numbers, money, names, phone numbers, addresses** follow the reader's country, not the language alone. Many
  people have one name, or none that splits into first and last.
- **The language switch is written in the language itself** (မြန်မာ, ไทย, English) and is reachable without being able to
  read the current one.
- **Mark the language of the text** (`lang="my"`): fonts, line breaks, hyphenation and screen readers depend on it.
- **People also write in it.** A product that shows Burmese gets Burmese in every field: names, notes, search. Lists
  have to sort it, receipts and exports have to print it.
- **Typography that belongs to Latin only:** capitals, letter-spacing, italics, first-letter effects. Switch all of it
  off for other scripts.

## Scripts with stacked marks

Marks above and below need height. If the line is too low they touch the next line, or are cut off in a one-line box
(button, tab, badge, anything with `overflow: hidden`). Line heights as a multiple of the text size, enough for bold
too:

| Script (Noto Sans unless named) | Lines never closer than | One-line box that cuts off | Paragraphs |
|---|---|---|---|
| Burmese | 1.6 | 1.6 | 1.9 |
| Burmese in Padauk or Pyidaungsu | 1.5 | 1.5 | 1.7 |
| Burmese in Noto Serif Myanmar | 1.85 | 2.2 | 2.2 |
| Khmer | 1.65 | 1.95 | 1.9 |
| Lao | 1.6 | 1.6 | 1.8 |
| Thai, Malayalam | 1.5 | 1.5 | 1.7 |
| Hindi, Bengali, Tamil, Telugu, Kannada | 1.4 | 1.4 | 1.65 |
| Arabic, also in Naskh | 1.6; with all vowel signs 1.95 | the same | 1.8 |
| Urdu in Nastaliq | 2.5 | 3 | 3 |
| Tibetan (Noto Serif) | 2.4 | 2.4 | 2.4 |

- **The font for the script stands first in the stack** for that language: the first font that has a space character
  sets the line. With `Inter, "Noto Sans Myanmar"` the marks need 1.85 where 1.6 is enough the other way round. To keep
  the brand's font for Latin letters, put the Myanmar font first all the same and load it with
  `unicode-range: U+0020, U+1000-109F, U+200B-200D, U+A9E0-A9FE, U+AA60-AA7F`. Without `U+0020` the brand's font sets
  the line again and the marks are cut.
- **Fixed heights kill marks.** Buttons, tabs, chips, table rows and inputs use padding and `min-height`.
- **Look at the pictures.** The scripts of these skills measure the drawn letters: marks that are cut, and marks that
  reach into the next line. Most other tools compare the font's box and miss both. Zoom into headings, buttons and
  badges all the same.
- React Native lays text out differently: with Noto Sans Myanmar the app starter of this collection uses 2.2. Say in a
  hand-off which value belongs to which platform.

## Burmese

- **Spaces separate phrases, not words.** A line may break between syllables, but a break inside a word reads badly, and
  browsers do it in names, long words and even in everyday ones such as အကောင့်. The remedy that needs no dictionary is to
  keep every phrase between two spaces whole in headings, buttons, labels and texts of up to about three lines:
  - *web:* an inline block around each phrase, with the spaces between the blocks (`shell.js` of the design prototype
    does it). A number stays with its unit, a Latin word with its particle (ကို, က, မှာ);
  - *app:* the word joiner U+2060 between the syllables of a phrase:
    `text.replace(/(?<=[\u1000-\u109f])(?<!\u1039)(?=[\u1000-\u102a\u103f](?!\u1037?[\u1039\u103a]))/g, '\u2060')`. Do
    it only at the moment of showing, never in what is stored, searched, copied, sent as an SMS or read aloud
    (`accessibilityLabel`), and not together with `overflow-wrap: anywhere`, which would then tear syllables apart.
- **In long paragraphs keep the syllables whole.** Chrome 159 ends lines before the letter that closes one (ဒေါင်းလု / ဒ်),
  and no CSS rule prevents it: seven settings of `word-break` and `line-break` were tried. A word joiner before that letter
  does, `text.replace(/(?<=[\u1000-\u109f])(?=[\u1000-\u1021]\u1037?[\u103a\u1039])/g, '\u2060')`, and changes nothing in
  the look (420 words in four fonts compared). The limits are the same: only while showing, and taken out again when
  somebody copies the text. `shell.js` does both, and `page-audit.mjs` finds the torn ones.
- **Do not split words by program:** automatic word splitting cuts common words in the wrong place. A name that is longer
  than its column needs a decision: smaller, two lines, or a wider column. For one single place, U+200B (zero-width space)
  allows a break.
- **Never** `word-break: break-all` or `line-break: anywhere`: they tear syllables apart and show dotted circles.
  `overflow-wrap: anywhere` is safe as long as the text holds no word joiners; with them use `break-word`.
- **Search has to work without spaces** and with different spellings of the same name; test it with half a word.
- **Sort on the server.** Chrome 159 has no sorting order for Burmese or Khmer (`Intl.Collator.supportedLocalesOf('my')`
  is empty there), and sorting by the codes of the letters gets only the first consonant right. Node has the order
  (`new Intl.Collator('my')`), and so has PostgreSQL (`COLLATE "my-x-icu"`).
- **Unicode only.** Text pasted or imported from old sources can be in the Zawgyi encoding and looks like noise. Detect
  first ([myanmar-tools](https://github.com/google/myanmar-tools) gives a probability: above 0.95 convert, below 0.05
  leave, between them and for very short texts ask), because converting real Unicode destroys it.
- **Fonts:** Noto Sans Myanmar, Noto Serif Myanmar, Padauk and Pyidaungsu may be embedded (SIL Open Font License; check
  the file you use). Phones differ in the font they bring, so ship one.
- **Burmese digits** (၁၂၃) read naturally in counts and dates; prices, codes and phone numbers are usually typed and
  read in Latin digits. Accept both in every input. Inside one table, report or work tool use one system, and inside one
  line always: a column or a sentence with both cannot be read at a glance.
- **Digits have tails** (၂ ၃ ၅ ၆ ၇ ၉). Where a date stands over a word, as in "၂၅ / ပြည့်" in a row of days, leave clear
  space between the two lines and look at 20 to 31 with every word that can stand below them.
- **Narrow columns need a short name.** Under about 100 px (a day board, a table on a phone) give every service, state
  and branch a second, shorter name instead of letting the long one break inside a word.
- **An SMS in Burmese is short.** Letters outside the SMS alphabet leave room for 70 characters, or 67 in each part of a
  longer one; plain English has 160 and 153. One curly apostrophe or long dash moves an English message to the 70 as
  well. Write the message to the limit, with the link in the first part, and count the parts: each one is paid.
- **Register:** pick one polite level for buttons and messages and keep it. Familiar English terms (Login, Wi-Fi) are
  often clearer than an invented translation: ask a native reader, and never let a machine translation go live unread.

## Right to left (Arabic, Hebrew, Urdu, Persian)

- Mirror the layout, back arrows, progress, sliders. Do not mirror logos, check marks, clocks, media controls, or the
  digits of a number.
- Use logical properties (`margin-inline-start`, `text-align: start`), never left and right.
- Text of mixed direction (a Latin product name in Arabic) needs isolation (`<bdi>`), or punctuation jumps.

## Check

Switch to each language and walk one whole task · longest language at 320 px and at the largest text size · every
heading, button, tab and badge looked at closely · search with half a word, with and without the space · paste an old
text · type a name in the other script into every field, save it, and read it wherever it comes back.
