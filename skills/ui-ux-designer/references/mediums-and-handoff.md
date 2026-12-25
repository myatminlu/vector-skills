# Mediums and hand-off

Where the design is drawn, how to write the prototype, and what the people who build it need. Read section 2 before you
write the first screen.

Contents: 1 Choose the medium · 2 The HTML prototype · 3 Figma · 4 Inside the project's code · 5 The hand-off folder · 6
For an Expo app · 7 For the web · 8 Rounds of feedback

## 1. Choose the medium

| Situation | Medium |
|---|---|
| Nothing exists, or the flow is open | HTML prototype (the default): clickable, in all states and languages, opens anywhere, can be checked by script |
| The team works in Figma and a Figma connection is available | settle the flow in the prototype, then bring the agreed screens into Figma |
| The product exists and gets one more screen | the project's own components in a branch, with sample data |
| Someone else draws, you decide | flow, inventory, texts, component specifications: `design/` without pictures |
| Only an idea is wanted | two or three grey screens |

A picture from an image generator is not a design: it has no states, no real text and nothing to build from.

## 2. The HTML prototype

```bash
node <this skill>/scripts/prototype.mjs new design/prototype --lang my
node <this skill>/scripts/prototype.mjs check design/prototype --fast
node <this skill>/scripts/prototype.mjs check design/prototype
node <this skill>/scripts/tokens.mjs new --accent "#0f766e" --script my --out design/tokens.json --force
node <this skill>/scripts/tokens.mjs build design/tokens.json --css design/prototype/tokens.css
node <this skill>/scripts/fonts.mjs design/prototype "Noto Sans Myanmar" Inter
node <this skill>/scripts/prototype.mjs bundle design/prototype
```

**One file, `index.html`, holds all screens.** Opened in a browser it shows a board: every flow as a row of live
screens, then every state. A click opens one. `--lang` makes the example start in the language of your users.

- **Flows first:** the JSON block `id="prototype"` names the device (`phone`, `tablet` or `desktop`) and each flow as
  steps `["cart?state=empty", "taps Continue"]`. The first word is the screen, the second says what the person does
  there. Where one side of the product sits somewhere else, its screens say so: `data-device="desktop"` on the office's
  screens, and a flow then goes from the customer's phone to the window in the office.
- **A flow is really walked** by `check`: it presses, fills in and waits, step by step, then does it again with the
  keyboard alone, then goes back. It finds the control that leads to the next step by itself. Only where your own script
  leads on, a third part says how: `{"press": "Pay"}` (the words on it, or a CSS selector; a list for several),
  `{"type": {"Phone": "09 123 456"}}`, `{"outside": true}` for what nobody presses (the courier arrives). A row that
  only shows states side by side gets `"walk": false`.
- **What must be there afterwards** says `"sees"`: `["pay", "books", {"sees": "Saturday 16 May, 1:30 pm"}]`. Use it for
  every promise of the flow, above all where one side acts and the other has to notice: the next step is the owner's
  day, and `{"outside": true, "sees": "Su Su, 1:30 pm"}` proves that the booking has arrived.
- **What a flow may cost** stands beside its name: `"budget": {"presses": 6, "seconds": 25}`. Take the numbers from
  today's product or from the brief (`brief-and-flow.md` 4). `check` counts and says when it is more.
- **A screen** is `<section data-screen="cart" data-title="Cart" data-states="ready, loading, empty, error">`. Parts
  that belong to some states only carry `data-when="empty error"`.
- **Links:** `href="#/pay"`, `data-go="#/cart?state=empty"` on a button or form, `data-go="back"`,
  `data-after="1500 #/done"` for things that happen by themselves.
- **Dialogs and sheets:** `<dialog data-when="remove">`; it opens as a real one, with Esc and backdrop. What only stands
  in for a page of the phone or of another company (Apple Pay, the bank, the share sheet) carries `data-only-model`, a
  dialog or a whole screen. Nobody builds it: `parts` says so, and no test presses anything in it.
- **Shared parts:** `<template data-part="tabs">` once, `<nav data-use="tabs">` on each screen.
- **Icons:** `<i data-icon="search"></i>`, names in `icons.js`. One that you add gets the names the builders need in the
  first JSON block, SF Symbol and Material Symbol: `"icons": {"ferry": ["ferry", "directions_boat"]}`.
- **Languages:** `data-t="cart.title"` on the text, translations in the JSON block `id="strings"`. The first language
  stays in the page. Words that only your own script writes stand in that block in every language, the first one too,
  and come with `window.prototype.t("cart.left", { n: 3 })`: then they are in the table of texts as well.
- **An app** starts with `new --platform ios,android`: the same screens are drawn with the parts of each system, in its
  size, with its icons and its place for Back; `?platform=android` behind a route or the switch on the board changes
  over. You write one page: `.top.large`, `.tabs`, `.list.grouped`, `.segments`, `dialog.menu`, and what differs carries
  `data-only="ios"` or `data-only="android"`. Which class is which part of the system stands in `native-parts.md`. A
  part you draw yourself carries `data-own="bed plan"`. What a class already does is not styled again in `design.css`,
  or the look of the system is gone. `--platform ios` alone is right if the other system comes later.
- **Styles:** `base.css` holds behaviour and plain shapes
  (`.top .tabs .stack .row .button .field .list .table .card .tag .notice .empty .skeleton .toast .choice`). Restyle
  them in your own file `design.css`, linked after it, with the variables from `tokens.css` only. A value for one
  system alone stands under `:root[data-platform="android"]`, with `light-dark(…, …)` for the two themes: without
  `:root` the dark colours of `tokens.css` win over it. Do not edit `shell.js`.
- **A tool for a whole working day:** `data-density="compact"` on the screen makes controls and rows lower for a mouse
  and leaves them alone for fingers. A wide table stands in `<div class="sideways">`, so that it scrolls and not the
  page.
- **Something the shell cannot do** (a map, a filter, a calculation): your own script before `shell.js`, listening to
  the `screen` event; the comment at the top of `shell.js` shows the form. What it adds after a press or a wait goes
  through `window.prototype.dress(element)`, or its icons, links and `data-after` do nothing. If the design depends on
  rules (which times are free, what a price is made of, when stock is low), write them as one small file without any
  page code, with a handful of tests. The prototype then shows true cases, and the builders get the rules for nothing.
- **Fonts:** `fonts.mjs` fetches open fonts from Fontsource, with only the letters that are needed, and links them; then
  name the family in `tokens.json`. The font of a script is named before the one for Latin letters, or it draws those
  too. Any other font: put the file beside the page and load it with `@font-face`. Without a file the check reports
  `no-font`, and what you see is not what others see.
- **Lines in Burmese** do not end inside a phrase: the shell keeps every phrase whole in texts of up to about three
  lines.
- **Pictures:** real ones where you have them, otherwise a plain box with the size and what belongs there.
- **Sample data:** a normal busy day, not three neat rows. Forty rows show what three hide.
- **Wide windows:** the same screens with other CSS from 900 px, or `"device": "desktop"` for a tool. Both are
  photographed. `"widths": {"desktop": [1366, 620]}` sets the window of the real machine.

`check` writes `design/review/`: the story of each flow with the forms as they are filled in (`flow-1.jpg` …), every
state (`states.jpg`), whole pages (`long.jpg`), `wide.jpg`, `tablet.jpg`, `dark.jpg`, a window of 320 px (`narrow.jpg`),
text at 200 % (`large.jpg`), one sheet for each language, `style.jpg`, and `check.md` with a table of what each flow
costs. In the widths between nothing is photographed, but texts that break, stick out or make the page move sideways are
named. **Only what a change can have touched is looked at again:** the first run of forty screens takes a minute or two,
the next one seconds, and one that was broken off goes on from there. So run it after every change; `--fast` (first view
and the flows) and `--screens cart,pay` are for the moments in which even that is too slow. What it calls "must be
fixed" is wrong. What is "to decide" may be right: then its key goes into the first JSON block with the reason,
`"decided": {"3fa1c": "the map is wider on purpose"}`, and it is not asked again. It cannot see whether the design is
good: `references/critique.md`.

`bundle` makes one HTML file to send. People open it by a double click, and it is the product: on a phone just that, on
a computer an app stands there as one phone for each system. It starts with the first step of the first flow, or with
`--start home`. The board with all screens, themes and languages is for the team: the same file with `?board` behind its
address.

In a window of 1000 px or more a guide stands beside it, made from the same page. "Try these" lists your flows, follows
the person step by step, rings the control that leads on and fills in what the step has as `"type"`. "What if" shows the
open screen in its other states. Below are dark, large text and the languages. Two phones move together. The client
reads words there that are otherwise only for you: write the names and steps of the flows, `data-title` and `<title>` in
the client's language, and give every state its words in the `strings` block under the first language,
`"state.sold-out": "The last seat has just gone"`. Without them the client reads "sold out". The guide speaks English
and Burmese; its words in any other language stand in the same place, with the keys from the top of `guide.js`. Both
phones run your own script, so keep what it remembers in variables: in `localStorage` every order would stand twice.
Close the guide when you test with people, because it names every press. `"guide": false` in the first JSON block leaves
it out, `?guide` behind the address shows it on a phone.

- **More than one side** (customer and owner): draw a start page of your own in the reader's language, with one large
  button for each side, and start there. The first thing somebody sees must not be a tool with switches. Nobody builds
  this page, so it carries `data-only-model` too.
- **One set of data for all sides.** The opened product is one page, so a list in your own script is enough: what the
  customer books is pushed to it, and the owner's day reads from it. In a picture (`still` in the `screen` event) show
  the sample day as it is.
- **Look at it once as the receiver:** open the file at 390 px and ask whether this person would know what to press.
- **For a real phone put it at a web address.** An iPhone opens an HTML file out of a mail as a preview in which, as its
  users report, scripts do not run.
- **Give the bundle to others, not the folder.** The comments of the page and the styles and the reasons in `"decided"`
  stay in the folder; what your own scripts say in comments goes with them.

`texts` writes every text in every language into `design/TEXTS.csv`, in the order of the screens, with its length and a
note for somebody who sees only the words. It is for the owner to correct, for the translator and for the builders. What
the product fills in stays as it is, `{name}`. `texts --in design/TEXTS.csv` takes the corrected words back into the
page and lists what has changed.

`tests` turns each flow into a test for the finished product, with the words of the prototype: Maestro files for an app
(`--app com.example.shop`), a Playwright file for a website (`--url http://localhost:3000`). The flow that was agreed is
then the flow that is built, and stays it. A flow that needs a certain situation (nothing left, no network, a payment
that is refused) says so at the top of its file: the product then needs a test build that can be put into it. Order that
with the first tickets, or the tests come too late.

`parts` writes for an app what every screen consists of, with the name of each part in the framework it will be built
with (`--framework swiftui,compose`, `expo`, `flutter`, or `data-framework="expo"` on `<html>`), how each page that lies
over the others is closed, the icons by the names of both systems, and for your own parts the twelve things a system
part would have done by itself. The builders then take a switch from the system instead of drawing one from a picture.
What stands under "Still without a name" got neither: use a class of the shell or mark it as your own.

## 3. Figma

Works only if a Figma server is connected, and it changes often: read the server's own instructions or skill before the
first call.

- Order: who am I and which plan (ask, if there are several) → create or open the file → open a session for it and keep
  its id for every further call → load the skill for writing → variables for the tokens → components with their states →
  screens from components → look at a screenshot after each step.
- `tokens.mjs build --figma design/figma` writes one JSON per theme for the import of variables.
- **Bringing in the bundled prototype as layers** gives plain boxes and text: good to show and comment, no components,
  no variables. Say so.
- **Reading is rationed:** View and Collab seats had about 20 reading calls a month in December 2026 (older texts say
  6), Dev and Full seats a number per day; writing did not count and was free while in beta. Ask for the seat and look
  at Figma's page on rate limits before you plan forty screens, and take much with each call.
- Name frames like the inventory: `04 Pick a time / taken`.
- One source of truth: say in the hand-off whether Figma or the prototype wins.

## 4. Inside the project's code

Read first: tokens or theme, component folder, three finished screens, the string files, how a page gets its data. Then
use what is there; a new component needs a reason. Draw the screens with sample data behind a route or story that is not
in the menu, in every state. The rules for building, testing and committing are those of `code-implementation`.

## 5. The hand-off folder

```
design/
  BRIEF.md          who, what for, assumptions
  FLOWS.md          steps and bad days of each task
  SCREENS.md        every screen with states and gate
  DIRECTION.md      the look, and why
  tokens.json       colours, type, space, corners; the other formats are made from it
  prototype/        the source, for whoever goes on drawing
  prototype.html    one file to open, for everybody else
  review/           pictures of the last check; its check.md is for you
  TEXTS.csv         every text in every language, with its key
  tests/            the flows as tests for the finished product
  parts.md          an app: each part of each screen, as the system calls it
  HANDOFF.md        order of work, tickets, open decisions
```

`assets/templates/` has BRIEF, FLOWS, SCREENS, DIRECTION and HANDOFF. A small job needs only the prototype and half a
page. For one screen, handed over as text in a ticket or a chat, that half page is:

1. **What it is for,** and what it replaces, in one sentence.
2. **Parts from top to bottom,** each with its name in the framework, its size and the space to the next one.
3. **What happens** when each of them is pressed, and in every state: loading, empty, failed, no connection, no right.
4. **Data:** where each value comes from, in which unit and format, and what is sent back.
5. **All texts,** also those of the errors.
6. **Done when:** three to six sentences that can be tried out, one of them for the worst case.

- **Language:** what the owner reads (brief, decisions, texts) is written in the owner's language; tickets in the
  language the builders work in. If you do not know it, ask, or write them in the language of the request.
- **What builds on what:** steps with a goal each, and tickets that depend only on the same or an earlier step.
- **A ticket** names the screens by number, says what changes, what data and rights it needs, what can go wrong, and has
  tests that fail today.
- **Before and after,** only if a product exists already: its structure, when menus or names change, and what happens to
  old links and saved data. For a new product this part and "Today" in the tickets are left out.
- **What must keep working.** And what is not in it.
- **Decisions** still open: the question, two options, your recommendation, who decides, what happens until then.
- **Risk is not priority:** money, rights and moving data get a warning even when the ticket is small.
- Texts of every language as a table with keys: `prototype.mjs texts`.
- **What is not drawn is said:** the main device in all states; the other one in its ready states and in what people
  really do there (nobody sets up a new branch on a phone). The owner gets the same short list as the builders: "not in
  the model: sign-in, prices and opening hours, printing".
- **Both halves:** the flows as pictures, each of which opens its screen (`prototype.html?board`), with the rules, the
  data and the tests that run; and an order of work with priority, dependencies and "done when" for each piece. Rules
  that only the database can keep (no two bookings at the same time) are written down as such.
- If the picture and the words differ, the words win. Say it in the document.
- **How the document looks:** if somebody has to read it as a page or a PDF, it looks printed. One column with the
  labels hanging at the left, order by size and space, thin lines between parts, tables for what is compared, one colour
  for what needs a decision. Screens with a number and a caption, cropped to the place. No tinted boxes, stripes, pills
  or emoji (`visual-direction.md`, 8): they make the work under them look like a template.

## 6. For an Expo app

`react-native-expo-app-builder` reads this directly. It needs:

- the inventory in the same columns, saved as `docs/SCREENS.md`;
- `tokens.mjs build design/tokens.json --rn src/constants/theme.ts`: palette, spacing, radius and type sizes in the
  shape the starter expects. React Native cannot read `oklch()`; the script writes hex. If the prototype is drawn with
  the parts of iPhone or Android, the file holds what they really draw: your own colours, the roles of Material, the
  text sizes of each system. Greys that come from the system are left out, unless the file has names for them already;
- for each tab: a one-word label, an SF Symbol (normal and filled) and a Material Symbol; `parts` lists them;
- the system's own parts by name: `prototype.mjs parts design/prototype --framework expo`. A drawn copy of one is a
  decision, not a default; where the framework itself breaks the flow stands in `native-or-custom.md` 7;
- line height of Burmese text: say that the prototype uses the web value (1.6 and up) and the app needs its own (2.2 in
  the starter);
- app icon, splash and store pictures: `graphic-design`.

## 7. For the web

- `tokens.mjs build --css` for variables, `--tailwind` for a Tailwind 4 theme.
- Widths at which the layout changes and what changes there; what sticks; what scrolls.
- For each page: title, one level 1 heading, landmark order, address, what the server delivers without script, picture
  sizes.
- Focus order and keyboard for everything you invented.
- The prototype's HTML shows the look and the behaviour. It is not production code.

## 8. Rounds of feedback

1. Send the bundled file and the sheet of one flow, numbered like the inventory. Ask one question that can be answered.
2. Collect everything in one go: "4: later times first. 7: too much text."
3. Repeat each request as *what, where, done when*. Say if it hurts another goal, and offer the way that serves both.
4. Change, check, send only what changed, with a list. Keep the numbers.
5. Two rounds should settle a flow. If the third brings new wishes, the brief is open, not the drawing.
