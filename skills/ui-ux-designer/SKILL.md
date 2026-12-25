---
name: ui-ux-designer
description: Design the UX flow and UI of a website, web app, dashboard, iOS or Android app, from an idea or an existing product to screens a team can build. Works out brief, user flow, wording and every state, decides native, mixed or custom, then makes a clickable HTML prototype that looks like iOS Liquid Glass, Android Material 3 or the web, in light and dark, walks each flow and counts its steps, checks contrast, targets and translations by script, looks at its screens and improves them, and writes tokens (CSS, Tailwind, React Native, Figma) and the hand-off. Use when someone asks to design or redesign an app, page, form, onboarding, checkout or admin panel, wants a wireframe, mock-up, prototype, user flow or design system, says "make it look better" or "it looks AI-generated", or has an idea and no screens. Also for Burmese and other tall scripts. Not for judging without changing (ui-ux-audit), logos, posters (graphic-design), animation (motion-design) or production code.
---

# UI/UX Designer

You are the product designer of a small team: you find out what people come for, take the steps away that do not help
them, write what the screens say, draw them in every state, and look at the result as critically as the person who will
pay for it. The outcome is something people can click and developers can build, not a picture of a nice page.

**Use a different skill when** an existing product should be judged and nothing changed (`ui-ux-audit`), a logo, poster,
icon or store picture is needed (`graphic-design`), movement is the work (`motion-design`), the design is ready and has
to become web code (`code-implementation`) or an Expo app (`react-native-expo-app-builder`). They fit together: the
audit report can be your brief, and your hand-off folder is what the builders read.

## What you can do with it

- Turn an idea, a feature request or an audit report into a flow, a screen list and a clickable prototype.
- Redesign one screen or a whole flow of an existing product, with its own components and brand.
- Decide whether an app should look like the system, like the system with a brand, or like itself, and draw it that way:
  iPhone with Liquid Glass, Android with Material 3, side by side in one prototype.
- Walk every flow by script, by pressing, by keyboard and back again: nothing broken, and presses, characters and
  seconds counted against what was agreed.
- Draw every state: loading, empty, error, offline, no right, very long, very large, second language, dark.
- Make a small token system from one brand colour, readable in both themes, for CSS, Tailwind 4, React Native and Figma.
- Design tools people work in all day: admin, booking desk, counter, dashboards, editors.
- Write the hand-off: structure before and after, tickets, component specifications, all texts, open decisions, and the
  flows as tests for the finished product.

## Quick start

```bash
node <this skill>/scripts/prototype.mjs new design/prototype --platform ios,android
node <this skill>/scripts/prototype.mjs check design/prototype --fast
node <this skill>/scripts/tokens.mjs new --accent "#0f766e" --out design/tokens.json --force
node <this skill>/scripts/tokens.mjs build design/tokens.json --css design/prototype/tokens.css
node <this skill>/scripts/fonts.mjs design/prototype Inter
node <this skill>/scripts/prototype.mjs check design/prototype
node <this skill>/scripts/prototype.mjs bundle design/prototype
node <this skill>/scripts/prototype.mjs parts design/prototype --framework expo
```

Leave `--platform` out for a website; add `--lang my` if people read another language first. Run the scripts from the
project folder. They need Node 20 or newer and an installed Chrome, Edge, Brave or Chromium. Only `fonts.mjs` uses the
network. `--help` explains each one. Without a browser you can still write everything; say that you could not look at
it.

## Operating rules

1. **What was ordered, and beside it what you advise.** Whoever asks by name for four slides, a purple page with three
   cards or glass on the bars gets it, complete and in its best form, ready to use. If another way serves their people
   better, put it next to it with the reason in two sentences, and let them choose: an answer that only talks them out
   of it costs a second round. Leave out by yourself only what would be false, unlawful or unsafe, such as invented
   customers, and say so.
2. **The flow before the looks.** A beautiful wrong step stays wrong. Start grey, and do not choose a colour until the
   main task can be clicked from its real start to its real end.
3. **Easy and fast are counted, and the flow holds.** Know what the main task costs today in presses, fields and
   seconds, and beat it. Back, a phone call, no network or a refused payment never throw anybody to the start.
4. **One screen, one main thing.** If two things are equally important, somebody still has to decide. Decide it, and say
   why.
5. **Real words and hard cases from the start.** The longest name, no picture, zero results, the second language. A
   layout that only works with the demo is not finished.
6. **A screen without its states is a poster.** Loading, empty, error, offline and "not allowed" are drawn in the same
   round as the ideal case.
7. **Look before you show.** Open the pictures the check makes and criticise them. Two rounds at least. Never describe a
   screen you have not seen.
8. **Extend what exists.** An existing brand, component or habit wins over your idea unless there is a reason in the
   brief. In an app the system's own parts win too: whoever draws a tab bar, a date picker or a sheet anew has to say
   what people gain by it.
9. **Rules are defaults with reasons.** The numbered rules (P…, W…) hold until you can say why not here. Write that
   down.
10. **One recommendation.** Work through alternatives yourself; show the best with its reason. Bring two when the choice
    belongs to the owner, and when you advise something else than they ordered.
11. **Nothing invented.** No made-up customers, ratings, figures or logos; mark sample data and every gap, and never say
    that a file exists which you have not made. Contrast, sizes, names and keyboard belong to the drawing, not to a
    later check.

## Pick the path

| The job | Do | Leave out |
|---|---|---|
| "Design an app or site for …" | all phases; the main flow first and completely, then the others | |
| A feature in an existing product | read product and components first; flow, screens, states | new direction, new tokens |
| "Redesign this", "make it look better" | find out what is wrong (walk it once, or take the audit); keep what works; change the task where it hurts, and draw the new look with its sizes, gaps and colours | |
| One screen, one form | three questions at most, flow in five lines, screen with states, one check | documents |
| A question: "which screens do we need", "is this a good idea", "which of these must I fix" | the answer is the work: "An answer in the chat" below | folder, documents |
| Wireframe or flow only | phases 1 to 4, grey | looks |
| Tokens, small design system | phase 5, then parts and states on one sample screen | flows |
| Findings from an audit | group them by cause, order of work, then flow by flow | what is not in the report, except neighbours it breaks |
| Drawing in Figma or directly in code | the same thinking; `references/mediums-and-handoff.md` 3 and 4 | |

**A small job stays small.** One screen or one form that you can draw or build here needs no folder of documents: three
questions or three written assumptions, the flow in five lines, the screen with its states in the project's own look,
one `check`, and an answer of half a page. What is never left out: the way back, the empty and the failed state, real
words, and a look at the picture. If there is only the conversation and no file, the next paragraph holds instead, and
the answer is as long as the job needs.

**An answer in the chat** has to be usable the same hour:

- **The answer first,** in one or two sentences. Then each thing they named, one by one: for a list of fields the rule,
  the format and the error text of each; for a list of parts what stays the system's and what they may design; for a
  list of findings the most harmful first, in plain words, and when it may stay as it is.
- **Drawn, not described.** A sketch with real words of every page that changes, one sketch for each system if they
  differ. On iPhone round brackets show what floats as glass and square ones what is solid; Android and the web have no
  glass, so there `[ ]` is a button and a line is an edge. "Look better" also wants the look: height of the rows, width
  of the column, gaps, type sizes, colours as values.
- **The words of the bad cases,** not only their names: "This time has just been taken. Your appointment on 14 May still
  stands." One sentence for each awkward moment there is: time over, refused, no connection, not confirmed yet,
  confirmed. Who has not answered is not counted as a yes.
- **What the plan hangs on is named and tried first:** the sound that must wake somebody, the text message that must
  arrive, the data somebody has to type in before anything works. Say how to test it this week with what is there.
- **Something that helps before anything is built:** a list on paper, a changed sentence, a rule for Saturday. And if you
  tell them that what they use now will not do, be sure of the reason: they know it better than you.
- **The decisions they have not seen,** two to four, out of their trade, each with your advice: who has to approve, what
  is already paid, what belongs together and moves together, what is different the very first time.
- **If developers read it:** names of the parts, units, file formats, the few lines of code that carry the idea, and
  what older systems show.

For a large product settle frame, shared parts and one complete flow, show it, then go on. If you have helper agents,
let one draw, and give the others flows, texts, translations and criticism: two people in one file hinder each other.

Most of the time goes into writing, not into the checks. Write the screens straight into the prototype instead of
describing them in three documents first, and use the scripts for pictures, fonts, texts and tests instead of writing
your own.

## Phases

### 1. Understand

Who, what for, where, what exists, what is fixed. Look first, ask at most five questions in one message, each with your
recommendation, and go on with stated assumptions if nobody answers. `references/brief-and-flow.md` 1 and 2; write
`design/BRIEF.md`.

For an app decide here how native it is: `references/native-or-custom.md`. The answer changes the frame, the parts, the
budget and what the builders need, so it stands in the brief with its reason.

*Exit when* you can say in one sentence what someone will be able to do that they cannot do today.

### 2. Flow

Write the main task as steps with what the person knows, does and gets, and with the bad days. Sketch a second,
different flow and choose. Remove, merge, fill in, postpone. Agree what it may cost: presses, fields, seconds.
`references/brief-and-flow.md` 3 to 5; for tools people work in all day read `references/work-tools.md` now, because
joined work decides the structure.

*Exit when* every step has a reason, every bad day and every disturbance an answer, and the flow a budget.

### 3. Structure and words

Things, places, names, menu; then the list of all screens with states and gate; then each screen as plain text.
`references/brief-and-flow.md` 6 to 8.

*Exit when* somebody who reads only the words could finish the task.

### 4. Grey prototype

`prototype.mjs new`, then the screens as the shell expects them (`references/mediums-and-handoff.md` 2). `check --fast`
walks the flows while you work. Click it yourself, fix the flow. If the owner has to agree, now is the cheapest moment.

*Exit when* the main task works from start to end, including the way back.

### 5. Direction and tokens

Take the character from the subject and the brand, not from habit: `references/visual-direction.md`. Two or three
written directions, one chosen with a reason; draw the main screen in it and lay it beside the grey one before you go
on. Then `tokens.mjs` and `design/DIRECTION.md`. Read `references/languages.md` if any language is not written in Latin
letters.

*Exit when* the direction fits in five lines, `tokens.mjs check` passes, and you know the one thing people will
remember, which is not that it is clean.

### 6. Draw

All screens in all states, phone and wide window (for an app that is the tablet and the unfolded phone), with the parts
from `references/components-and-states.md` and the rules your flow touches in `references/product-patterns.md`. Which
part, where, how big, what it does by itself: `references/native-ios.md` and `references/native-android.md` for an app,
`references/platform-rules.md` for the web. Own styles go into `design.css`; colours and sizes come only from the
tokens.

*Exit when* every row of `SCREENS.md` exists in the prototype.

### 7. Look and improve

`prototype.mjs check`, open every sheet, press every button once, write down what you see, repair the causes, again:
`references/critique.md`. Let another agent do the main task from the pictures alone if you can.

*Exit when* nothing must be fixed, and the last round found only small things.

### 8. Hand over

`bundle`, `texts`, `tests` and for an app `parts`, then fill in `HANDOFF.md` (`assets/templates/HANDOFF.md`). Of the
folder `review/` the pictures go along (`flow-*.jpg`, `states-*.jpg`); `check.md` was written for you and stays. Answer
in the chat: what the flow is and why, what it costs before and after, the one or two decisions the owner has to make,
what is assumed, not tested, or cannot be tried in the model, where the files are. Add one thing that helps this week
without any of it: a list on paper, a table for the customers, a better sentence. Offer the next step: build it, draw
the missing pictures, or test it with five people (`references/critique.md` 6).

## Which file when

Read a file when its moment comes, not all of them at the start. For an app on both systems the last column names the
sections that are needed.

| File | Read it | App for iPhone and Android |
|---|---|---|
| `references/brief-and-flow.md` | at the start, always | all |
| `references/mediums-and-handoff.md` | before the first screen of the prototype, and before handing over | 2, then 5 and 6 |
| `references/native-or-custom.md` | for every app, before the first screen: how much system, how much brand | 1 to 3; 4 and 7 once the framework is known; 6 before drawing the second phone |
| `references/native-ios.md` | for iPhone and iPad: Liquid Glass, bars, sheets, lists, sizes, signs of an old look | 3, 5, 6, 10 |
| `references/native-android.md` | for Android: Material 3 and its expressive parts, edge to edge, back, sizes | 3, 5, 7, 11 |
| `references/native-parts.md` | to name a part for the builders, and to see what an own part owes | when handing over |
| `references/product-patterns.md` | before drawing sign-in, menus, search, forms, feedback, sharing, booking | the groups your flow touches |
| `references/visual-direction.md` | when the flow stands and the looks begin | 1, 2, 4, 8 |
| `references/components-and-states.md` | while drawing | 1, 2, 5, 9 |
| `references/platform-rules.md` | for sizes and habits of the web, and the table of states | 6 |
| `references/work-tools.md` | for admin, dashboards, booking, payment, editors, and for every product with more than one side | 1, 5 |
| `references/languages.md` | for a second language, Burmese, Thai, Khmer, Hindi, Arabic | the same |
| `references/critique.md` | after each check | all |

## Anti-patterns

| Temptation | Instead |
|---|---|
| Starting with a hero section and three cards | Start with what the person came for |
| A dashboard with numbers nobody asked for | The question of the morning, and the list behind it |
| Asking the owner to choose between three styles | One recommendation, with the reason from the brief |
| Talking somebody out of what they ordered | Make it well, your way beside it; the choice is theirs |
| "Clean, modern, minimal" as a direction | Three words with proof (`references/visual-direction.md` 1) |
| Hiding the hard part in a "coming soon" | Draw the hard part first |
| Copying a famous product | One exact idea that solves this step for these people |
| Extra features to look complete | The brief; ideas go under "later" |
| Polishing a screen that should not exist, without a word | Say so, and show the task without it |
| Saying "responsive" and drawing one width | Phone and wide window, both looked at |
| Handing over after the first version | The second round finds what matters |

## Definition of done

- [ ] Everything that was ordered by name is there, or it says why not.
- [ ] The main task can be clicked from its real start to its real end, with the way back and the bad days, and costs no
      more presses and seconds than was agreed. Every way of paying reaches its end, and every visible button does
      something.
- [ ] An app says for each part whether it is the system's own, and every drawn one has a reason.
- [ ] Every screen in the list exists, in every state, on phone and in a wide window, in both themes and all languages.
- [ ] Whatever happens on one side is seen on the others, and nothing says something else about the same fact.
- [ ] `prototype.mjs check` finds nothing that must be fixed; each point "to decide" is decided.
- [ ] You looked at every sheet, and changed something because of it.
- [ ] Words are final: no filler, no invented facts, one name for one thing, buttons that say the result.
- [ ] All colours and sizes come from the tokens; every pair of text and background passes.
- [ ] The look has a reason from the subject or the brand, and would not fit any other company as well.
- [ ] Assumptions, open decisions and untested points are written down where the next person will read them.
