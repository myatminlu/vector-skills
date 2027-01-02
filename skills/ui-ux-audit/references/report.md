# From notes to a report that gets things fixed

A report is finished when the person who pays has understood page 1 in two minutes and knows what to answer, and when
everybody who builds can start on Monday without asking what was meant. `scripts/report.mjs` builds it from
`ux-audit/findings.json`: a page for the screen, a PDF to read, Markdown to copy from.

Contents: 1 What becomes a finding · 2 Priority · 3 One paper or two · 4 Writing one · 5 Pictures · 6 Splitting the fix
· 7 Page 1, and a page to be changed · 8 Decisions · 9 A date to meet, and a rehearsal · 10 The other parts · 11
findings.json · 12 The look · 13 Before you send it · 14 Changes beside the report · 15 Tickets · 16 Retest

## 1. What becomes a finding

- **One cause, one finding.** Five symptoms of one missing rule are one finding with five places. Two teams, one cause:
  still one finding. Two causes on one screen: two findings.
- **Faults of one kind are one finding, too.** Five parts copied from an older iPhone, six greys that are too pale:
  `places` makes a table of them, what is there now beside what should be there. Nobody wants to read the same reason
  and the same test five times.
- **It hurts somebody in a task.** If you cannot say whom, when and how, it is taste. Put it under `ideas` or leave it
  out. A number alone is no finding either: a table that scrolls inside its own frame is fine as long as the needed
  column and the button are in view.
- **Say how you know it.** `confidence` is `seen` (it happened in the product before your eyes), `tried` (you made it
  happen: a second tap, a slow line, the page's own code on a test bench), `measured`, `read` (it stands in the source)
  or `inferred`; a list if several hold. `proof` says in one sentence what you did and what came out, or the search that
  found nothing: "Two taps on a slow line: two orders", "No line of the source deletes an account". It takes the place
  of a picture where there is none to take. A guess about the cause in the code is marked as a guess: "probably". "It
  happens on that page too" needs its own look.
- **Checked twice.** Repeat it once in a fresh window. To find the cause of a bug, put the broken item beside one that
  works and list how they differ.
- **No doubtful claim behind a sure one.** If half of a finding is measured and half is opinion, the opinion gets the
  whole thing thrown out. Split them.
- **Nothing is made up to fill the list.** Eight solid findings are better than thirty with noise.

## 2. Priority

One scale, printed in every report:

| `priority` | Meaning |
|---|---|
| `critical` | The main task cannot be finished and there is no other way; money or data is lost, doubled or wrong; people see data of others; a store will refuse a release that is planned. Stop and fix. |
| `high` | Many people fail, give up or decide wrongly in an important task; or a Level A or AA barrier blocks somebody. |
| `medium` | It costs time or trust; there is a way around. Text that somebody typed and then lost is never less than this. |
| `low` | Cosmetic or rare. More than three of them go into `small`, one line each. |

Priority = harm × how many meet it × whether there is a way around. Money and data stand first (paid twice, booked
twice, "saved" and not saved), then the wrong day or place, then the wrong screen, then what is only annoying. Judge the
product as it is now. That building something is delicate (money, rights, migration) is a **risk** and has its own
field: a medium finding can carry a big risk. That it was hard to find, or that nobody else would have seen it, does not
make it heavier. If everything is high, nothing is: compare the findings with each other before you hand them in.

## 3. One paper or two

What they will do on the day after decides what the report holds (`thinking.md` 1). Then: who reads it? Whoever decides
and whoever builds ask different things. The owner of a shop asks what happens to the customers, how it
will be afterwards, what there is to answer and when it can open. File names frighten them, and they stop reading. A
developer asks where it is, how to see it, what to change and how to check it.

- **One paper** if the readers work on the product together: a product team, a developer who decides alone, or a handful
  of findings.
- **Two papers from the same findings** if one person pays and another builds: put `worklist` into `findings.json`.
  `report` then shows every finding as today beside after the change, without paths, code or priorities, with the
  decisions, the plan and a rehearsal. `worklist` holds place, proof, cause, orders and tests. The numbers are the same.
- **In the first paper every sentence is theirs:** customers, bookings, days, money. Not endpoint, state, modal,
  breakpoint, WCAG. `--check` names the places where a word of the workshop has slipped in.

## 4. Writing one

**Title: what is wrong and what it causes**, with the words from the screen: "`My items` replaces the whole app with the
log-in page", not "Improve login UX".

**Now:** what a person does, what happens, exact words, values, addresses. Several steps get numbers. No opinions here.

**Today and after,** for two papers. `today` tells what happens to a person, with the numbers you saw: "I pressed twice:
two bookings for the same seats, 82,000 Ks paid in place of 41,000 Ks." `after` tells what they will meet: "The button
says at once that it is working. A second press does nothing." Neither gives orders to a developer.

**Why:** one or two sentences about the person or the business. Cite WCAG with its number if a success criterion fails,
but never instead of the reason. The numbers of this skill's own rules (P12, W22) mean nothing to the reader: write the
rule as a sentence. Quote a store rule or a law only with its number and today's text.

**Fix:** orders with final words, sizes, states, limits: "Button `Log in to continue`, returns to this tab". One clear
recommendation; an accepted alternative in brackets. Say what has to stay as it is.

- **Try each fix once, and the case beside it.** Change the style, the word or the size in the running page
  (`page-audit.mjs --eval` or `--swap`), or the code in a copy, and run the test. It counts as tried when the fault is
  gone and its neighbours still work: three quick presses, two windows, a refused card and then a good one, the other
  way of paying, the other language, the other role. A new target for a button is reached with the same kind of link,
  and the whole page behind it is looked at. `cases` names those you ran.
- **Never let a text promise more than the program knows, or more than their terms grant.** "No money was taken" may
  stand only where the bank has said so. Otherwise: "We do not know yet whether the payment went through. Please do not
  pay again", and a way to ask. "You keep this price" needs its end, if the terms name one.
- Name a status code, a function, a file or a browser feature only if you have seen that it exists.
- **The largest job** gets its steps in order, each with a sign that it is done, and its smallest version: the least that
  keeps the promise by the date, and what can follow later. If it hangs on another company, write down how to open
  without it, and try that way too.

**Risks:** what can go wrong while building it: rights, two people at once, old data, side effects of your own advice.

**Done when:** what somebody can do and see. A good line fails today and passes tomorrow: "A guest opens each personal
tab: the sidebar stays." Not "works correctly". It stands directly under the change, because the same person reads both.

**Can it wait?** Then its step in `order` gets `"later": true`, and the finding one line, `meanwhile`: what people meet
until it is changed.

**From a recording:** `quote` holds the person's own words with their time, `source` is `said` or `added`. A sentence
that breaks off, or can mean two things, is a question for the owner with the exact words, the time and your guess;
never `said`.

## 5. Pictures

- Every finding you saw has at least one picture, and it proves the point without its caption. The script sets pictures
  of a phone beside the text and larger ones below it. It says so when one comes out narrower than 40 mm on paper; a
  detail that has to prove something needs about 60, so crop closer.
- **Tried the change? Show both:** the same part of the screen today and changed (`"after": true`). In the paper for
  those who decide the two stand side by side.
- `crop` cuts to the place, between lines and words, never through them. `mark` draws a frame, `hide` paints over names,
  faces, addresses, numbers, balances. The script writes a new picture, so what is hidden is really gone.
- Hide real people, not invented ones. Names from the test data stay visible, and `about` says so once: a grey bar over
  the one thing that matters proves nothing.
- **A place is the words that stand there** (`"mark": "Log in"`), if `page-audit.mjs`, `flow-walk.mjs` or `snap` in a
  script of your own (`capture.md`, 3) took the picture: they leave a list of all words beside it. Otherwise
  `[x, y, width, height]`, as parts of the picture or in its pixels.
- The caption tells what to look at: "`My items` as a guest: no sidebar, no way back". Not "Screenshot of the page".
- In screenshots from a browser window keep the address bar as proof; cut off tabs, bookmarks and other windows.
- Two rules, two prices, two times that contradict each other are a `table`, not a picture.
- If the only proof is private, describe the arrangement in words instead.

## 6. Splitting the fix

Give each team only what it has to do; a team without work is left out. Typical split:

| Team | Decides or builds |
|---|---|
| Design | what is shown, in which words, order, sizes, states |
| Front-end | component, route, event, state, focus, where it is kept |
| Back-end | data, rights, limits, errors, what happens when two act at once |
| Content | words, translation, pictures, prices |

If you know the code, name the file. If you do not, describe the behaviour and let the developer choose the way. For a
solo developer or one agent one list is enough: put everything under one team name.

## 7. Page 1, and a page to be changed

Most people read only this page, and the chat message that comes with it. Both say the same.

- **`title`: the answer,** not the kind of paper. "Not ready for the stores yet. The end of January can still be
  reached", not "UX audit report". For whom it is and when it was written stand below, in `subtitle`.
- **`summary`: two or three sentences.** The first names every critical finding with its number. Then what to do first
  and what is good. No method, no praise of the report.
- **`answers`: what they asked, in their words,** each with a straight answer in one to three sentences and the numbers
  of the findings behind it. Take every question, worry and date out of their message: "Will the stores take it?", "It
  feels a few years old", "Can we open on 1 March?". An answer nobody can give yet says what is missing for it. This is
  what they paid for; the findings are its proof.
- **`worst`: at most six lines, in the words of the business,** each with the number of its finding: what goes wrong
  today. "The Burmese ticket for Saturday says Sunday. People come a day late." With `fix` in each line the change
  stands beside it, and page 1 is enough for somebody who only wants to say yes.
- **Somebody has been harmed already?** Then `summary` says what to look up today, without a developer: "Compare the
  payments of the last month with the orders. Whoever paid and has none is waiting for you."
- **`order`: two to four steps**, each with a goal in the reader's words ("A guest never gets stuck") and the findings
  that belong to it. The table then shows each team its own numbers; `teams` adds a sentence for one of them ("start
  with 3: the others wait for it"). A finding depends only on the same or an earlier step. A screen that will be removed
  is not repaired first. Quick repairs in one place may go beside the big ones, not in front of them.
- **`about`:** what was checked, as whom, on which widths and connections, when. Four or five lines.

**They want to change a page?** Then a list of faults is half an answer. `pages` shows it as a whole, after page 1:

- **`evidence`: the page of today beside the page after your repairs** (`"after": true`), its first screen on a phone
  and on a computer. Make the second one from the real page: in a copy of the source, or in the running page with
  `page-audit.mjs --name after --eval "…"`, which can move parts and write other words. It shows your repairs and
  nothing else. A new look is a design, and belongs to `ui-ux-designer`.
- **`parts`: the order of the parts afterwards,** each with its place today and with the reason why it stands there. The
  reason is a question that people bring along: "How much is it? is what they ask first." A part that goes gets
  `"gone": true` and says why.
- **`texts`: every text that is replaced,** where it stands, what is there now, what shall be there, in the final words
  and in every language of the page, so that it can be copied.

## 8. Decisions

Only what the owner has to choose, in one table with room to write the answer in. `today` says how it is, `options`
holds two ways, `advice` the one you would take, with its reason and what it costs. `by` is the day until which it has
to be settled, counted back from the date they named. Two wishes that contradict each other become one decision: name
the goal behind both.

Write the orders for your advice, so that nobody waits for an answer. `otherwise` tells those who build what to change
if the answer is another one, down to the line, or how many days it adds.

## 9. A date to meet, and a rehearsal

Somebody who names a date (a launch, a fair, the end of a contract) wants to know one thing before all others: will it
hold? Answer it in the title or under `answers`, and prove it with `plan`: the date in `to`, and `steps` with `what`,
`who`, `from`, `to`, `wait` for time that others need, and `after` for the steps that must be finished before. The
script draws it and complains when a step begins too early or ends too late.

- **Count backwards, the waiting first,** because nobody can hurry it. For a new app: the check of the store (Apple says
  that nine of ten take less than a day, longer around Christmas; plan for one refusal), and at Google, for a personal
  account opened after 13 November 2023, a closed test with 12 testers for 14 days without a gap and then up to a week
  until Google lets the app out. Before that the accounts themselves: papers of a company or a club take time. These
  numbers are from December 2026. Look them up on the day.
- **Then the work,** in the order of `order`. Say who works how much ("two people, evenings"), and what stays in hand.
- **It does not fit?** Then the title says so, with the earliest date that holds and with what could be left out.
- **Not "all of it, or not at all".** Name the two or three findings without which it has to wait, the evening on which
  that is looked at, and what they do by hand if one of the others is still open then.
- **Money, seats or appointments go through it?** Then real people try it before it opens: `rehearsal`, with people who
  have never seen it, each on their own phone, and nobody helps them. Each step says what to do and what has to happen.
  The dangerous cases are among them: pressed twice, page closed while paying, cancelled, moved, a full house at the
  counter. `stop` settles beforehand which steps must not fail and what is done if one does.

## 10. The other parts

- **`theme`:** above ten findings, group them as the business would: "Money", "The right day", "At the counter". The
  themes stand in the order of the harm they do, the heavy findings first in each.
- **`rules`:** if four findings come from one missing decision, write the decision once at the top. Three at most.
- **`works`:** concrete, with the place, and tried like everything else. It protects good parts. Say how far it was
  tried ("a new size, on an account without a skipped week"), for nobody looks again at what stands here.
- **`small`:** place, what stands there, what should stand there. One line each.
- **`lastCheck`:** five to ten lines for the last hour before it goes live.
- **`texts`:** the words you wrote in a language you did not grow up with, each with its meaning. Somebody who did reads
  them first.
- **`ideas`:** new wishes, without a priority. Look first whether the product already has it in another place.
- **`leftOut`:** what was said and is not in the report, with the reason, so that nobody thinks it was not heard.
- **`notChecked`:** screens, roles, devices, screen reader, text at 200 % on pages you did not open. An honest gap is
  useful, a hidden one is a trap.
- **Language:** the reader's language in everyday words. Names of buttons, routes and code stay as they are on the
  screen, in backticks: words then stand in quotation marks, code in typewriter letters.
- **Numbers:** 0 to 9 everywhere, in every language, because findings, pages and dates are numbered that way: "26 ရက်",
  not "၂၆ ရက်". Only what stands on the screen keeps its own digits, in backticks.

## 11. findings.json

`assets/findings.example.json` shows the fields, `assets/findings.two-papers.json` those of two papers,
`assets/findings.page.json` those of a page to be changed.
`node <this skill>/scripts/report.mjs ux-audit/findings.json --check` checks the file in a moment: missing parts, vague
words, pictures too tall to read, a critical finding that is not in the first step, a plan that does not add up. Words
of the screen and names in the code both stand in backticks: the script sets a path, a command or a value in typewriter
letters and everything else in quotation marks. A name that could be both gets two: ``Switch``.

| Field | |
|---|---|
| `title`, `subtitle`, `summary`, `about` | `summary` is a text or a list of sentences, `about` a list of pairs |
| `answers[]` | `question`, `answer` |
| `worst[]` | texts, or `text`, `finding` and `fix` |
| `pages[]` | a page to be changed, as a whole: `title`, `text`, `evidence`, `parts` (`part`, `today` its place now, `why`, `gone`), `texts` (`where`, `now`, `fix`, `finding`) |
| `worklist` | makes two papers: `title`, `subtitle`, `summary`, `use` (how to work with the list, line by line) |
| `logo` | the picture of the brand for page 1, if there is one |
| `language` | `en` or `my` have built-in words; `labels` changes them ("What has to be changed before you open"), or gives those of any other language (`--labels en` prints all) |
| `teams` | names in the order in which they appear |
| `findings[]` | required: `id`, `title`, `where`, `priority`, `now`, `fix` (team → list), `accept`. Usual: `why`, `confidence`, `proof`, `evidence`. For two papers: `after`, `today` if `now` is for developers, `meanwhile` if it can wait. As needed: `theme`, `cause`, `change` (its patch), `cases`, `places` (a list of `where`, `now`, `fix`), `table` (lines of cells, the head first), `size` (S one place, M several places or teams, L a new part or changed data), `risks`, `time`, `source`, `quote` (a text, or `text` and `time`) |
| `evidence[]` | `image`, `caption`, `crop`, `mark`, `hide`, `after` |
| `order[]` | `name`, `goal`, `findings`, `teams` (team → sentence), `later` |
| `decisions[]` | `id`, `question`, `today`, `options`, `advice`, `by` (2027-01-31), `otherwise`, `findings`, `evidence` |
| `plan` | `to`, `steps` (`what`, `who`, `from`, `to`, `wait`, `after`), `note` |
| `rehearsal` | `text`, `steps` (`who`, `do`, `expect`, `finding`), `stop` |
| `rules`, `works`, `later`, `lastCheck`, `notChecked` | short texts, or `title` and `text` |
| `small[]`, `ideas[]`, `leftOut[]` | texts, or `where`, `text`, `fix` for `small` and `quote`, `time`, `text` for the other two |
| `texts[]` | `finding`, `text`, `means` |
| `sources[]` | rules and pages you rely on: texts, or `title` and `url` |
| `checklists` | `true` prints one list per team at the end, `"full"` with all orders. Off by default: it says everything twice |

## 12. The look

The report looks like a printed one: labels hang at the left, the text stands in one column, thin lines separate, and
one colour means "here is the trouble". It has no tinted boxes, no coloured stripes, no pills, no shadows, no emoji, and
it stays that way in anything you add or make yourself. Pages made of those read as if a machine had filled a template,
and they shout at every finding equally. The same holds for what you propose for the product: no new boxes and bars
there either.

- The words do the work. "Critical" stands there once, in words, not as a badge, a colour and an icon.
- The script turns the pages so that a finding is torn only when much paper would stay empty, and never between its
  title and its picture. A finding that needs more than one page is two findings, or tells the developer what they know.
- No label twice in two languages, no bold word and dash at the start of every line, no heading over a single sentence,
  no column that says the same in every line.
- The PDF is for reading and passing on, the page for clicking, the Markdown for tickets. All three come from one file:
  change `findings.json` and build again, never the HTML. The pictures have the same numbers in all of them, so that a
  text can say "Fig. 4".
- Do they want to edit it in Word? Make that from the Markdown, in their own template if they have one:
  `pandoc -f markdown-implicit_figures-tex_math_dollars report.md -o report.docx --reference-doc their-template.docx`.
  Settle before you build which file they need, with your advice: the PDF.
- `--paper letter` for readers in the United States and Canada; A4 is the normal case.
- The letters of the report are embedded. For a script without built-in choice name a font: `--font "Noto Sans Tamil"`.
- If the owner's brand has a font and a logo, use them (`--font`, `logo`). Nothing else.

## 13. Before you send it

`--pages` writes every page of the PDF into one picture. Look at it, then at three pages at full size:

- Is page 1 enough for somebody who reads nothing else? Lay their message beside it: is every question answered? Can
  they do tomorrow what they wrote to you for?
- Read the paper for those who decide as if you ran that business. Whatever you would have to explain goes.
- Do title, summary, table, plan, worklist and chat message name the same number of things, the same prices and dates?
- Is the name, phone number or address of a real person still readable?
- Does each picture show what its caption says? Are frames on the right place?
- Are the pages filled, or does one hold three lines?
- In Burmese, Thai, Khmer and Arabic: real letters everywhere, no boxes, no marks cut off?

## 14. Changes beside the report

If you have the source, the people who build it are few and a repair is small and certain, a patch beside the report
saves them a day. Make it in a copy; the product itself stays untouched. It is an addition, never the report.

- **One patch for each finding,** with its number in the name (`changes/01-pay-once.patch`), so that it can be taken or
  left alone. If one builds on another, say so. `change` names it under the finding, and the orders say what of them is
  in it and what is not.
- It applies to the version you were given (`git apply --check`), alone and with the others, and the project's own
  checks pass with it. Run the faults again with it: gone, and nothing else is.
- Say in one place what the patches expect of the server, what in them is only half done, and that they have not run on
  a phone, if they have not.
- Report and patch say the same: the same words on the button, the same names, the same limits. Change one, change both.
- Read the branches for failure once more, `catch` above all. That is where a wrong sentence hides, because nobody sees
  it until the day it is needed.

## 15. Tickets

If the findings go straight into a build, make a ticket from each (or from several that touch the same part): `T-01`,
title, route, priority, size, what it waits for. Contents as in section 4, plus: data model and API if they change,
states and texts in all languages, what must keep working (with tests), and what is not in it. A picture used as a model
names the exact part that counts; where ticket and picture differ, the ticket wins. When a field is removed, say what
happens to its data. A ticket that waits for a decision says for whose, and its text holds for every option.

## 16. Retest

After the fixes go through "Done when" line by line on the same devices, look once at the neighbouring screens, and set
each finding to fixed, partly or open, with a new picture. New problems get new numbers. Never change the old text of a
finding.
