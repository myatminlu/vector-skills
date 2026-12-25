# From notes to a report that gets things fixed

A report is finished when a designer, a front-end and a back-end developer can each start on Monday without asking what
was meant. `scripts/report.mjs` builds it from `ux-audit/findings.json`: a page, a PDF and Markdown.

Contents: 1 What becomes a finding · 2 Priority · 3 Writing one · 4 Pictures · 5 Splitting the fix · 6 The rest of the
report · 7 findings.json · 8 Hand-off tickets · 9 Retest

## 1. What becomes a finding

- **One cause, one finding.** Five symptoms of one missing rule are one finding with five places. Two teams, one cause:
  still one finding.
- **It hurts somebody in a task.** If you cannot say whom, when and how, it is taste. Put it under "ideas" or leave it
  out.
- **You have seen it, or measured it, or you say that you infer it.** `confidence` is `seen`, `measured` or `inferred`.
  A guess about the cause in the code is marked as a guess: "probably".
- **Checked twice.** Repeat it once in a fresh window. To find the cause of a bug, put the broken item beside one that
  works and list how they differ.
- **Nothing is made up to fill the list.** Eight solid findings are better than thirty with noise.

## 2. Priority

One scale, printed in every report:

| | Name | Meaning |
|---|---|---|
| P0 | critical | People cannot finish the main task, lose money or data, or see data of others. Stop and fix. |
| P1 | high | Many people fail, give up or decide wrongly in an important task; or a Level A or AA barrier blocks somebody. |
| P2 | medium | It costs time or trust; there is a way around. |
| P3 | low | Cosmetic, rare. |

Priority = harm × how many meet it × whether there is a way around. Judge the product as it is now. That building
something is delicate (money, rights, migration) is a **risk** and has its own field: a P2 can carry a big risk. If
everything is high, nothing is: compare the findings with each other before you hand them in.

## 3. Writing one

**Title: what is wrong and what it causes**, with the words from the screen: "'My items' replaces the whole app with the
log-in page", not "Improve login UX".

**Now** – what a person does, what happens, exact words, values, addresses. Several faults get numbers. No opinions
here.

**Why it matters** – one or two sentences about the person or the business. Cite a rule (`P2`, `W22`, WCAG 1.4.3) if one
fits, but never instead of the reason. Quote a store rule or a law only with its number and today's text.

**What to change** – orders with final words, sizes, states, limits: "Button `Log in to continue`, returns to this tab".
One clear recommendation; an accepted alternative in brackets. Say what has to stay as it is. A colour is the target
value of a token, and is measured before you write it down.

**Risks** – what can go wrong while building it: rights, two people at once, old data, side effects of your own advice.

**Done when** – what somebody can do and see. A good line fails today and passes tomorrow: "A guest opens each personal
tab: the sidebar stays." Not "works correctly".

## 4. Pictures

- Every finding you saw has at least one picture. Left the problem, right the good example or the second state.
- The caption tells what to look at, with the time: "02:02 – 'My items' as a guest: no sidebar, no way back".
- Keep the address bar as proof; cut off tabs, bookmarks and other windows.
- `hide` paints over names, faces, addresses, numbers, balances. The script writes a new picture, so what is hidden is
  really gone. Look at every picture in the finished report once more.
- If the only proof is private, draw the arrangement in text instead.

## 5. Splitting the fix

Give each team only what it has to do; a team without work is left out. Typical split:

| Team | Decides or builds |
|---|---|
| UI/UX | what is shown, in which words, order, sizes, states |
| Front-end | component, route, event, state, focus, where it is kept |
| Back-end | data, rights, limits, errors, what happens when two act at once |
| Content | words, translation, pictures, prices |

If you know the code, name the file. If you do not, describe the behaviour and let the developer choose the way. For a
solo developer or one agent one list is enough: put everything under one team name.

## 6. The rest of the report

Order: what this is about and the sum in three sentences → rules that several findings share (three at most) → what
works and must not be broken → table of all findings → the findings → order of work → decisions for the owner → later →
what was not checked.

- **Rules:** if four findings come from one missing decision, write the decision once at the top.
- **What works:** concrete, with the place. It protects good parts and shows that you looked.
- **Order of work:** steps with a goal each ("A guest never gets stuck"). A finding depends only on the same or an
  earlier step. A screen that will be removed is not repaired first.
- **Decisions:** only what the owner has to choose, two options, your recommendation first.
- **Not checked:** screens, roles, devices, screen reader. An honest gap is useful, a hidden one is a trap.
- **Language:** the reader's language in everyday words; names of buttons, routes and code stay as they are on the
  screen, in backticks.
- Put the few most important points into the chat message as well: many people read only that.

## 7. findings.json

`assets/findings.example.json` shows every field. `node <this skill>/scripts/report.mjs ux-audit/findings.json --check`
checks the file without building.

| Field | |
|---|---|
| `title`, `summary`, `about` | `about` is a list of pairs: product, source, date, role, for whom |
| `language` | `en` or `my` have built-in words; `labels` replaces them for any other language |
| `teams` | names in the order in which they appear |
| `rules`, `works`, `later`, `notChecked` | short texts |
| `findings[]` | required: `id`, `title`, `where`, `priority`, `confidence`, `now`, `why`, `fix` (team → list), `accept`. Optional: `time`, `size` (S, M, L), `risks`, `evidence` |
| `evidence[]` | `image`, `caption`, and areas as fractions 0–1 of the whole picture, `[x, y, width, height]`: `crop`, `mark` (list), `hide` (list) |
| `order[]`, `decisions[]` | refer to findings by `id` |

## 8. Hand-off tickets

If the findings go straight into a build, make a ticket from each (or from several that touch the same part): `T-01`,
title, route, priority, size, what it waits for. Contents as in section 3, plus: data model and API if they change,
states and texts in all languages, what must keep working (with tests), and what is not in it. A picture used as a model
names the exact part that counts; where ticket and picture differ, the ticket wins. When a field is removed, say what
happens to its data. A ticket that waits for a decision says for whose, and its text holds for every option.

## 9. Retest

After the fixes go through "Done when" line by line on the same devices, look once at the neighbouring screens, and set
each finding to fixed, partly or open, with a new picture. New problems get new numbers. Never change the old text of a
finding.
