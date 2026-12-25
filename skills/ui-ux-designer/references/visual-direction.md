# Visual direction

How the product should look, why, and how to keep it from looking like every other generated page. Read it when the grey
flow works. The result is a short written direction (`assets/templates/DIRECTION.md`) and a tokens file.

Contents: 1 Where character comes from · 2 Directions · 3 Type · 4 Colour · 5 Space, shape, depth · 6 Pictures and icons
· 7 Movement · 8 The default look · 9 Dark theme · 10 Check

## 1. Where character comes from

- **If there is a brand or a product already, extend it.** Read its colours, fonts, corners, tone and components from
  the code or the brand file. Surprise belongs to a new product, not to screen 41 of an old one.
- **Otherwise take it from the subject.** Look at the things this trade really uses: a boarding pass, a prescription, a
  market price board, a sheet of music, a ledger. Their order, their numbers, their materials give layouts and details
  no trend gives.
- **Match the use.** Eight hours a day at a desk wants calm, dense, exact. Once a year in worry wants large, slow,
  clear. A shop wants the goods to be the loudest thing.
- **Three words with proof.** "Calm: one column, no counters. Exact: every number has a unit. Warm: spoken words, no
  icons in boxes." A word without proof is decoration.

## 2. Directions

Write two or three directions, five lines each, before opening the tokens:

```
Name          Market board
Type          one sturdy sans, very large prices, tabular figures
Colour        paper white, near-black, one green used only for "fresh today"
Shape, depth  square corners, thin rules, no shadows; dense lists
Pictures      own photos on plain ground, always the same angle
Remembered by prices that change like on a board
```

They have to differ in structure, not in hue. Choose one with a reason from the brief. If the owner should choose, draw
the **same real screen** in each (not a mood board) and recommend one. Then one person decides; mixing two directions
gives none.

**Then carry one thing from the trade through the whole flow.** The most common weakness of generated designs is a home
page with an idea and a time page that could belong to a clinic. Write down where the idea lives before you draw:

| Place | Example: a nail salon, every stylist is one polish |
|---|---|
| the choice | stylists are painted nails, not grey avatars |
| the steps after it | dates, times and the main button wear the chosen colour and the nail's shape |
| the end | the confirmation is the finished nail, large, with day, time and price on it |
| the other side | the owner's day shows whose booking it is by the same colours |
| what is empty or closed | an unpainted nail |

An idea that has nothing to say in four of five places is decoration: take another one. It helps people as well: here
they recognise the person they chose until the end. The rest stays quiet, so that people can work.

## 3. Type

- **One family is enough**, two if they have different jobs (reading, display). The system font is a good choice for a
  tool and the native one for an app. A characteristic font is worth it when the subject asks for it, and when its
  licence, weights, figures and scripts fit.
- **Few sizes, clear steps.** The starter scale of `scripts/tokens.mjs` has nine. Hierarchy comes from size, weight and
  space together; two neighbouring steps that look nearly alike are one too many.
- Body 16 or 17, lines of 45 to 75 characters, line height about 1.5. Large titles tighter, small text looser.
- **Figures** that are compared or change: `font-variant-numeric: tabular-nums`, aligned right.
- **Second script:** check first that the font family has it, or choose a partner of the same weight and tone, and put
  it first for that language (`references/languages.md`). Burmese, Thai, Khmer, Arabic, Hindi: no capitals, no
  letter-spacing, no italics.
- Embed the font files the prototype needs, or the picture you judge is not the one people will see.

## 4. Colour

- **Give the accent one job:** the thing to press, or the state "yours". If headings, icons, borders and links all wear
  it, it says nothing.
- **Neutrals make the mood:** a slight tint towards the accent or the material holds a page together. Pure grey next to
  a warm picture looks dirty.
- **Colours with a meaning are taken:** red for danger and errors, amber for waiting, green for done. Do not use them as
  decoration, and never colour alone. If the brand itself is red, danger needs another sign: the button that destroys is
  the quieter one (`.button.second.danger`) with an icon and a clear verb, errors have an icon and words, or one of the
  two reds moves. The same with a green brand and "done". `tokens.mjs` says when they are too close.
- **Start with `tokens.mjs new --accent`.** It makes both themes and moves whatever must be readable until it passes.
  The brand colour itself stays. A bright one (yellow, orange, light green) works as a fill with dark words on it, and
  gets a darker sister for text and links: yellow text on white cannot pass.
- **A colour of your own** (a taken seat, the ticket, a line in a chart) goes in with `tokens.mjs add`, which wants to
  know what it is for and measures it: `--carries text` if the words of the design stand on it, `--words "#ffffff"` if
  it has words of its own, `--on bg,surface --ratio 3` if it is a shape, `--decorative` if nobody would miss it.
- **Equal lightness is not equal contrast.** Measure pairs, also hover, pressed, selected and disabled.
  `tokens.mjs check` does it for the tokens, `contrast.mjs` for a single pair.
- Charts need their own set, told apart by lightness as well as hue, with labels at the lines.

## 5. Space, shape, depth

- **Distance is the first tool for grouping,** before lines and boxes: small inside a group, clearly larger between
  groups. Multiples of 4 and 8.
- **Choose one way to separate things:** space, a thin line, a change of surface, or a shadow. All four together make a
  dashboard kit.
- **A card is a thing you can pick up or open.** A paragraph is not a card, and no card stands inside a card.
- **Corners** come from one family: small things small radius, large things larger. An inner corner is the outer one
  minus the distance.
- **Alignment:** few edges, kept strictly. Centre only short things; lists, forms and paragraphs start at the edge.
- **Density follows use.** A booking desk needs twenty rows without scrolling, a meditation app one sentence.

## 6. Pictures and icons

- Real pictures of the real thing beat everything. If they do not exist yet, draw the place for them with size and
  content ("the dish from above, plain ground") and list them in the hand-off. `graphic-design` makes the missing ones.
- No strangers from stock photos as customers, no made-up logos, ratings or quotes.
- One icon family, one line weight; `assets/prototype/icons.js` has over 100. An icon alone is enough only for search,
  close, back, menu, share, delete. Others get a word.
- Emoji are not icons: they look different on every device and are read aloud by name.

## 7. Movement

Movement explains where something came from, what changed, that something is working. 150 to 250 ms for small things, up
to 400 ms for a sheet or a page, leaving faster than entering. Nothing moves in a loop beside text. With "reduce motion"
the change stays, the travel goes. Anything bigger belongs to `motion-design`.

If somebody orders a moving background by name, they get it: slow, low in contrast, behind the picture and not behind
the text people read, with a way to stop it (WCAG 2.2.2 wants that from five seconds on), still with "reduce motion".
What it costs in attention and battery is your advice beside it, not a reason to leave it out.

## 8. The default look

Generated designs drift to the same few places. Each of these is fine if the subject asks for it. If you cannot say why
it is there, it came from habit:

- **Whole looks:** cream paper with a serif headline and terracotta; near-black with one neon colour; newspaper
  hairlines everywhere; a page of rounded white cards on light grey with a purple-blue gradient.
- **Details:** the table below, and glass over blobs, a fake browser window, four statistics in a row, "trusted by"
  logos, every block fading in from below.
- **Fonts out of habit:** Inter for everything, Space Grotesk, Playfair Display, Fraunces, DM Sans.
- **Words out of habit:** "seamless", "unlock", "elevate", "effortless", "your journey". A bold word and a dash at the
  start of every line of a list. Every label twice, in two languages.

People see these signs before they read a word, and trust the page less. `prototype.mjs check` counts them.

| Habit | What a designer does |
|---|---|
| A coloured stripe at the left or on top of a box | Says it in words ("Not paid"), sets them in bold, and separates with space or one thin line |
| Boxes tinted pink, green, yellow | Leaves them white. One colour, for the one thing that needs somebody |
| A pill for every status | The word in its column. Only what somebody must act on gets a colour or an icon |
| A small spaced label in capitals above every heading | Leaves it out, or puts what it says into the heading |
| Three equal cards, each with an icon in a tinted square | Shows the thing itself, or says all three in one sentence |
| Gradient behind the title, or in its letters | One flat colour from the trade, or a picture of the real thing |
| Emoji as icons | An icon from the one family, or none |
| Parts numbered 01, 02, 03 | Numbers only where the order matters |
| Cards inside cards, a shadow and round corners on everything | One way to separate things (section 5) |

Taking them out is not enough: a white page with nothing on it is a habit too. What stands in their place comes from
sections 1 and 2.

Two questions uncover the rest. *Could I swap the logo for that of a company in another trade and nobody would notice?
If five other agents got this brief, how many would hand in the same page?*

## 9. Dark theme

Not an inversion. Surfaces get lighter as they come closer, shadows hardly work, large text is soft white, the accent is
lighter and less saturated. Check pictures with white ground, logos, charts, maps, borders of fields, focus ring, text
from an editor. The theme follows the device and can be changed. Receipts, tickets and QR codes stay black on white.

## 10. Check

- **Beside the grey one.** Draw the main screen in the direction first and lay it next to the grey version. If only
  colour and font have changed, the direction is still words. It has to show in the arrangement: the order book as a
  ruled page with today's line marked, the prices as the board on the wall. White, tidy and empty lost our last
  comparison against a page that looked made for this one business.
- **From far away** (the picture at 25 %): what do I see first, second, third? Is that the order of importance?
- **In grey:** does the order survive without colour?
- **Ten screens next to each other** (`states.jpg`, `style.jpg`): one product? Do equal things look equal?
- **The logo question** from section 8, asked of the middle of the flow: cover the first screen, the logo and the name
  in `flow-1.jpg`. Could the time page, the form and the confirmation belong to another trade? Then the idea stopped too
  early.
- **With the real worst content:** the longest name, no picture, a price of eleven digits.
