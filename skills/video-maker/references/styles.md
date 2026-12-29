# Twelve styles: how the same sentence can look

One recommendation given every time makes every film look the same. So nobody chooses a style from words: **the user sees pictures.** The pictures in `assets/starter/styles` show each style with the same thing and the same sentence, so that only the style differs. In a film: `python3 tools/film.py style` lists them, `film.py style paper` writes the font and the colours into `film.json`, `styles/paper.js` is the scene of the picture, 4 seconds, to read or to begin with.

## Contents
Choosing · The twelve · What holds for all · Recipes · Ground, hand and paper: `film/styles.js` · A style of their own

## Choosing
1. The style is asked with pictures (questions.md). Put three first that suit these viewers and this subject, **three that are really different**, not three kinds of dark. All twelve can be seen.
2. Two may be mixed when one leads: `night` with `chart` for the numbers, `film` with `plan` for what no camera sees, `paper` with `bold` for the headlines. The second one keeps the colours and the font of the first and has less than a third of the film.
3. Nobody there: take the first that fits from the table, not the one of the last film. `film.py brief` tells when the films beside this one look the same.
4. A brand has its own colours: `film.py style paper font`, and theirs in `film.json`.

## The twelve
| Style | Look in the brief | Good for | Not for | Looks cheap when |
|---|---|---|---|---|
| `night` | real things | money, work, craft, history; people who decide | light and playful subjects | every shot is a thing on a dark table; no other distance, no other place |
| `day` | real things | products, food, health, advice, home | drama | the white burns out, the thing has no shadow |
| `film` | footage | places, people at work, food, travel | what no camera sees | clips do not fit each other |
| `world` | one world | a body, a plant, a machine from inside | opinions, prices, news | the main thing looks like plastic |
| `paper` | real things | stories, history, food, culture, tips | serious money, illness | things glide smoothly, a photo without a torn edge lies among them |
| `print` | real things | announcements, music, sport, a strong opinion, a shop with character | fine details | a third colour, thin letters |
| `ink` | drawn | an idea, a lesson, a plan, a personal story | luxury, exact products | the letters are printed, the lines stand quite still |
| `plan` | drawn | how a thing is built, machines, houses, technology | feelings, people | measures that are not true |
| `story` | drawn | tales, tradition, nature, a gentle brand | numbers, urgent things | a sharp photo stands in it |
| `bold` | words | one strong sentence, an offer, an event, reels without sound | long explanations | more than six words in a picture |
| `chart` | numbers | comparisons, results, reports, news | subjects without checked numbers | decoration, a cut axis, five colours, nothing real from beginning to end |
| `figure` | figure | small children, humour, mascots | money, illness, work, people who must be convinced | it is for grown-ups (brief.md, *The look*) |

## What holds for all
- **Everything in a picture comes from one hand:** the same few colours, the same edge, the same light, the same way to move. One photo as it was, a glow, a soft shadow, a camera that flies, and paper is no paper any more.
- What a film needs does not change with the style: something happens in every shot, another distance than before, few words, a beginning and an end (built-film.md). A style is no excuse for a row of cards.
- **A place and a person.** A film of 45 seconds that was only a chart won against one of clips over the whole screen, clearly, with three of three (blind, 7.4 against 5.7 points): one thing, one idea that the picture proves, words on clean ground. And all three had the same wish: "a diagram for 45 seconds, no hand, no shop, near to a lesson". So a film in `chart`, `plan`, `ink` or `bold` of 20 seconds or more **opens and ends in a real picture of the viewer's own day**: the shelf of such a shop, a hand that puts the thing down. `place()` keeps the upper part free for the words, `full()` is for a calm clip; both in the colours of the style. The drawing grows out of the thing in that picture and goes back into it. Together no more than a third, and the same thing in both: a pot from the shelf is the pot on the bars. `draft` says when it is missing.
- **Numbers that belong together run on one clock.** At every moment the pair has to be true: the price at 9,500 and the profit at 1,500, never the price ready and the profit still on its way. A block leaves while its number changes. A colour keeps its meaning also inside of a change: the red profit never grows into the price.
- **No empty picture between two charts.** What comes is there before the last one has gone, and a calm film changes calmly: no zoom that rushes at the viewer. The names under bars and piles are words too: as large as the small words of the film (`small` in `words`), else a phone does not show them.
- The styles of flat things (`paper` to `chart`) move **by hand**: `twos(t)` for twelve pictures a second, `laid()` for what is put down, `boil()` for a line that lives. The camera hardly moves, there is no `vig` and no `bloom`; `sheetOf()` sees to it.
- The pictures are 16:9. Upright the thing stands above, 60 to 70 % of the width, the words below it, clear of the buttons (design.md).
- The fonts have Latin letters. With another script `film.py style` takes them as the partner of the Noto font; for `ink` and `print` look for a free font of that script with the same temper, else the style is only half there.

## Recipes
| Style | Light and ground | Words | Movement and changes | Sound |
|---|---|---|---|---|
| `night` | `lamps()` with one warm key, a dark `desk()`, `far()` lights | `type()` at the left, one accent | slow `K.view`, hard cuts, the light wanders | quiet, single sounds of the things |
| `day` | `lamps(s, { bg: pale … })`, a pale matt floor, soft shadow | `type(…, { on: 'light' })` | the same, brighter; hands and things come in | light, wooden, airy |
| `film` | the light of the clips, one grade for all | one line low at the left, the hour or the place small above it | hard cuts each 2 to 3 s, `full()` | the place itself |
| `world` | one place, two lamps, depth of field | `type()` where the ground is calm | one flight, `P.fly`, no cuts where the way can be shown | deep, close, inside |
| `paper` | `page('paper')`, torn strips, `treat NAME paper` | `scraps()` | `laid()`, `boil()`, a hand that turns the page: `via: 'wipeL'` | paper, tape, scissors |
| `print` | `page('print')`, `rays()`, `treat NAME print` | heavy and narrow, twice, a little apart | jumps on the beat, `rays` turn | drum, brass, loud and short |
| `ink` | `page('sketch')`, `treat NAME ink`, one flat colour | by hand, underlined with `hand()` | lines are drawn while they are named | pencil, one instrument |
| `plan` | `page('plan')`, `treat NAME plan` | capitals of one width, `measure()` | lines grow, parts come apart, names with fine lines | small clicks, a low hum |
| `story` | `page('wash')`, hills with `snip()`, `treat NAME paint` | a quiet serif | layers glide past each other, birds, a sun that rises | strings, wood, wind |
| `bold` | `page('flat')`, one loud colour, another one for each part | `giant()`, up to three rows | rows push each other away, hard cuts on the word | beat, silence before the last word |
| `chart` | `page('flat')` in cream; a real picture at the beginning and the end | the question at the top, the answer in the bar | `bars()` grow while the number is spoken; the same scale stays, all numbers of a sum on one clock | very little |
| `figure` | `lamps()` in pastel, clay with `mat()` | round letters | `jelly()`, `hop()`, a face that reacts (`cast.js`) | plucked, funny, short |

`night`, `day`, `world` and `figure` need a room (`"rooms"` in film.json); the clock of the pictures is `"models": ["alarm_clock_01"]`, the desk `"grounds": ["smoked_walnut_veneer"]`.

## Ground, hand and paper: `film/styles.js`
- **`sheetOf(kind, async (B, ui, s) => { …; return t => ({ cam, keep }) }, { ground: { color, to } })`** is the shot: a page with things on it. Kinds of `page()`: `paper`, `print`, `sketch`, `plan`, `wash`, `flat`.
- **Photos:** `film.py photo clock FILE` cuts the thing out, `film.py treat clock paper` makes the new one beside it; then `cut('clock-paper', 860)`. Kinds: `paper`, `print`, `ink`, `plan`, `paint`; `--inks "#e4572e,#1d2a44"` for the two colours. A clear shape in even light gives the best drawing, fine hair and glass the worst. The licence of the photo goes along.
- **A real place on the page:** `place('shop', { color, table: '#5b3a26' })`: the photo runs out into the ground at its upper end, where the words stand; before it a plank, the thing of the film stands on it with its feet at `.userData.y`. As large as it would be there (a pot is no barrel), lit from the side from which the photo is lit, a soft shadow under it; and a shop that sells such things: else it looks pasted in, and three judges said so. The way in and out: the thing keeps its place while the photo goes and the drawing comes (`B.each`), so nobody loses it. `find.py "category:Markets in Myanmar" --photo --from commons` finds the shops of a country better than any search. The place is a little out of focus by itself (`blur: .007`), as behind a thing that a camera looks at: the thing then belongs to the picture, and neither labels nor passers-by can be read or known. Single blurred spots in a sharp photo look like censoring (three of three judges); `film.py blur FILE x0,y0,x1,y1` is only for the one face or plate in a photo that has to stay sharp.
- **On the page, not on the glass:** `word(text, px, { color })` for letters, and `{ hdr: true }` for `box`, `line`, `ring`, `disc`: else white becomes grey.
- **Paper:** `torn(w, h, color)`, `snip(points, color)`, `blob(r)` a circle cut by hand, `rays(r0, r1, n, color)`, `tape()`, `scraps(B, [[text, t, color, ink, size], …], { x, y, px })`.
- **Pen and plan:** `hand(points, width, color)` with `.userData.go(p, t)` in each picture, `arrowhead([x, y], angle)`, `measure(x0, y0, x1, y1, '164 mm')`.
- **Letters and numbers:** `giant(B, [[text, t, color], …], { align })`, `bars(ui, [[name, number], …], { unit, hi })`; their axis begins at zero.
- **By hand:** `twos(t)`, `boil(t, seed)`, `...laid(t0, { y: 900 })`.

## A style of their own
A user may say it in their own words or send a picture: "like my grandmother's embroidery". Then `"style": "own: cross-stitch on linen, red and black"`: take the nearest of the twelve as a base, write its ground and its edge anew (`page()` and `treat.py` show how), and make **one still** before anything else; it is shown beside the nearest of the twelve, for "is it this?".

The clock of the pictures: a photograph from rawpixel (CC0), a photograph by ericisinschool on Flickr (public domain) for `film`, a scan from Poly Haven (CC0). The minutes in `chart` and the measures in `plan` are made up.
