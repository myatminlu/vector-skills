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
node <this skill>/scripts/prototype.mjs new design/prototype
node <this skill>/scripts/prototype.mjs check design/prototype
node <this skill>/scripts/tokens.mjs new --accent "#0f766e" --script my --out design/tokens.json --force
node <this skill>/scripts/tokens.mjs build design/tokens.json --css design/prototype/tokens.css
node <this skill>/scripts/prototype.mjs bundle design/prototype
```

**One file, `index.html`, holds all screens.** Opened in a browser it shows a board: every flow as a row of live
screens, then every state. A click opens one.

- **Flows first:** the JSON block `id="prototype"` names the device (`phone` or `desktop`) and each flow as steps
  `["cart?state=empty", "taps Continue"]`. The first word is the screen, the second says what the person does there.
- **A screen** is `<section data-screen="cart" data-title="Cart" data-states="ready, loading, empty, error">`. Parts
  that belong to some states only carry `data-when="empty error"`.
- **Links:** `href="#/pay"`, `data-go="#/cart?state=empty"` on a button or form, `data-go="back"`,
  `data-after="1500 #/done"` for things that happen by themselves.
- **Dialogs and sheets:** `<dialog data-when="remove">`; it opens as a real one, with Esc and backdrop.
- **Shared parts:** `<template data-part="tabs">` once, `<nav data-use="tabs">` on each screen.
- **Icons:** `<i data-icon="search"></i>`, names in `icons.js`.
- **Languages:** `data-t="cart.title"` on the text, translations in the JSON block `id="strings"`. The first language
  stays in the page.
- **Styles:** `base.css` holds behaviour and plain shapes
  (`.top .tabs .stack .row .button .field .list .card .tag .notice .empty .skeleton .toast .choice`). Restyle them in
  your own file `design.css`, linked after it, with the variables from `tokens.css` only. Do not edit `shell.js`.
- **Something the shell cannot do** (a map, a slider, a calculation): your own script listening to the `screen` event.
- **Fonts:** put the files beside the page, load them with `@font-face`, and set the family in `tokens.json`. Without a
  file the check reports `no-font`, and what you see is not what others see.
- **Pictures:** real ones where you have them, otherwise a plain box with the size and what belongs there.
- **Wide windows:** the same screens with other CSS from 900 px, or `"device": "desktop"` for a tool. Both are
  photographed.

`check` writes `design/review/`: one row for each flow, `states.jpg`, `wide.jpg`, `dark.jpg`, one sheet for each
language, `style.jpg`, and `check.md`. Use `--screens cart,pay` while you work on two screens. What it calls "must be
fixed" is wrong; what is "to decide" may be right. It cannot see whether the design is good: `references/critique.md`.

`bundle` makes one HTML file to send. People open it by a double click.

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
  tokens.json       colours, type, space, corners; the other formats are made from it
  prototype/        the source
  prototype.html    one file to open
  review/           pictures of the last check
  HANDOFF.md        order of work, tickets, open decisions
```

`assets/templates/` has BRIEF, FLOWS, SCREENS and HANDOFF. A small job needs only the prototype and half a page.

- **What builds on what:** steps with a goal each, and tickets that depend only on the same or an earlier step.
- **A ticket** names the screens by number, says what changes, what data and rights it needs, what can go wrong, and has
  tests that fail today.
- **Before and after** for the structure, if menus or names change; and what happens to old links and saved data.
- **What must keep working.** And what is not in it.
- **Decisions** still open: the question, two options, your recommendation, who decides, what happens until then.
- **Risk is not priority:** money, rights and moving data get a warning even when the ticket is small.
- Texts of every language as a table with keys, longest first.
- If the picture and the words differ, the words win. Say it in the document.

## 6. For an Expo app

`react-native-expo-app-builder` reads this directly. It needs:

- the inventory in the same columns, saved as `docs/SCREENS.md`;
- `tokens.mjs build design/tokens.json --rn src/constants/theme.ts`: palette, spacing, radius and type sizes in the
  shape the starter expects. React Native cannot read `oklch()`; the script writes hex;
- for each tab: a one-word label, an SF Symbol (normal and filled) and a Material Symbol;
- the system's own parts named where they are meant: large title, sheet with half and full height, date picker, share
  sheet, action sheet. A drawn copy of them is a decision, not a default;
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
