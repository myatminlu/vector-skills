# Components, states and words

How the parts of a screen work. Read the parts your flow uses. Sizes for each platform and the list of states are in
`references/platform-rules.md`; rules with a number (P12, W8) are in `references/product-patterns.md` and
`references/work-tools.md`.

Contents: 1 Buttons · 2 Fields and forms · 3 Lists, cards, tables · 4 Page, sheet, dialog · 5 Feedback · 6 Search and
filter · 7 Numbers and charts · 8 Width · 9 Words · 10 Specification of a component

## 1. Buttons

- **One main button per screen** (or per dialog). Second actions are outlined or plain; dangerous ones are named and
  stand apart.
- **The label is the result:** "Send request", "Pay 12,000 Ks". Pairs answer the question above them: "Delete 3 photos?"
  with "Delete" and "Keep", never "Yes" and "No".
- **Every button has:** normal, hover, pressed, focus, busy, disabled. Busy keeps the width, says what is going on and
  cannot be pressed twice.
- **Disabled needs a reason beside it.** Better: leave it enabled and explain on press.
- On phones the main button sits where the thumb is and stays above the keyboard. Nothing important in the top corner
  only.
- A link goes somewhere, a button does something. Also in the code.

## 2. Fields and forms

| Input | Type and keyboard | Remember |
|---|---|---|
| E-mail | `type="email" autocomplete="email"` | trim spaces; do not ask twice |
| Password | `autocomplete="current-password"` or `new-password` | show button, paste, rule visible |
| Code from a message | `inputmode="numeric" autocomplete="one-time-code"` | one field, takes a pasted code, resend with countdown |
| Phone | `type="tel" autocomplete="tel"` | country first or recognised, spaces allowed; do not rewrite it while people type |
| Name | `autocomplete="name"` | one field; any script; no minimum length |
| Money, amount | `inputmode="decimal"` | currency shown, separators while typing or after |
| Card | `inputmode="numeric" autocomplete="cc-number"` | order as on the card, groups of four |
| Birthday | three number fields, `autocomplete="bday-day"` and so on | month as a word or number; no calendar, no jumping to the next field |
| Date close by | calendar, "today", "tomorrow" | also typed; no past dates if they make no sense |
| Few choices (2 to 5) | visible options | nothing chosen in advance if it costs or commits |
| Many choices | search in the list, recent first | "not in the list" |
| Yes or no, at once | switch | takes effect immediately, no Save |
| Address | one search field, then edit | works without a street number |
| Long text | grows with the text | draft is kept, counter only near the limit |

- Label above the field and always visible; hint under the label; example in the hint, not as the only placeholder.
- One column. Short fields that belong together (month, year) may share a line. The width shows the expected length.
- Mark the optional ones. If most are optional, ask fewer.
- **When to check:** not before the first try is finished; after a mistake while typing, so that the message goes away
  at once; everything on submit. A summary on top for long forms, focus on the first mistake.
- More than about seven questions: steps with one topic each, and a page at the end to check and change.

## 3. Lists, cards, tables

- **List** to find one thing by name. **Cards** when the picture decides, or for things of different kinds. **Table** to
  compare values.
- An item carries what the choice needs, in fixed places: name, the one or two facts that tell it from its neighbours,
  state, price. The whole item opens it; at most one more action is visible, the rest behind "more".
- Decide for each text: wrap or cut, after how many lines, and where the full text is.
- Tables: header stays, numbers right, sort shown, first column stays while scrolling sideways, 44 px rows for touch. On
  a phone each row becomes a small card with the two or three columns that matter.
- Long lists: load more with a number ("40 of 312"), keep the place after Back. Endless scrolling only for browsing
  without a goal.
- Swipe actions and long press are extras. There is always a visible way.

## 4. Page, sheet, dialog

| Use | For | Not for |
|---|---|---|
| Page with an address | anything people return to, share, or that has several parts | a yes or no |
| Side panel, sheet | details or a quick edit with the list still in view | a second sheet on top |
| Dialog | one decision that cannot wait | news, long forms, advertising |
| Popover | a small choice at its place | text that must be read |
| In place | rename, one value, a card with its own Save | several fields that depend on each other |

Closing: ✕, Esc, tap outside, back gesture. If something was typed, ask or keep it. Focus goes into the dialog and back
to where it came from.

## 5. Feedback

- **Answer within a tenth of a second,** even if only the button changes. Under a second no spinner. Up to ten: skeleton
  or spinner at the place. Longer: progress, what is happening, a way to leave and be told.
- **Do it first, confirm later** (optimistic) for small things that can be undone: like, tick, sort. Never for money,
  sending, deleting for good.
- **Choose the quietest signal that is seen:** the thing itself changes → text beside it → short message (toast) →
  banner → dialog. A toast is for results only; an error that needs an action stays.
- **Undo instead of "Are you sure?"** wherever it can be undone. Ask when it cannot, name the thing and the loss, and
  let the safe choice be easy.

## 6. Search and filter

Search field in the content, recent searches, results while typing, the word marked in the result. Nothing found: repeat
the word, offer near results, clear filters. On a phone filters open in a sheet whose button says "Show 24 results"; on
wide windows they stand beside the list. Chosen filters are chips with ✕ above the list, and in the address.

## 7. Numbers and charts

- A number needs a name, a unit, a period and something to compare with: "42 bookings this week, 6 more than last week".
- Choose by the question: over time → line; which is larger → bars, sorted, from zero; parts of a whole → one stacked
  bar or a table, a pie only with two or three parts; exact values → table.
- Labels at the line or bar instead of a legend. Every number opens the list it counts. "No data yet" is a state, zero
  is a value.

## 8. Width

Draw phone and wide window from the start; the middle follows.

| Part | Phone | Wide |
|---|---|---|
| Navigation | bar at the bottom | rail, sidebar or top bar |
| List and detail | two pages | side by side |
| Form | full width | one column, at most about 520 px; summary beside it |
| Table | small cards | table |
| Text | full width | at most 75 characters |
| Dialog | sheet from below | centred, 400 to 560 px |
| Main button | full width, at the bottom | natural width, at the end of its form |

A wide window is not a stretched phone: use the room for what the person would otherwise have to open. A low window
counts too: a laptop at 200 % zoom leaves only 300 to 400 px of height, so bars must not eat it.

## 9. Words

| Instead of | Write |
|---|---|
| Submit | the result: "Book Sunday 14:00" |
| Error 422, Invalid input | "Phone numbers here have 9 to 11 digits." |
| Oops! Something went wrong | "The photo was not saved. You can try again, the text is still here." |
| Are you sure? | "Delete the album with 48 photos? This cannot be undone." |
| No data | "No visits yet. Your first one will show up here." |
| Click here, Learn more | the goal: "How refunds work" |
| Successfully updated | "Saved" or simply the new value |
| Welcome back, champion! | the thing they came for |

Same voice in every state: a product that is friendly on the home page and cold in an error is two products.

## 10. Specification of a component

For each part you invent or change, in the hand-off:

```
Name         Time slot
Does         lets one free time be chosen
Parts        time, price if it differs, "last one"
Size         at least 48 high; grid of 3 on phones, 6 from 720
States       free, chosen, held by you (5:00), taken, loading, focus
Content      24-hour or local format; Burmese digits allowed; never wraps
Behaviour    choosing another one frees the first; taken while looking → stays, crossed out, says so
Keyboard     radio group: arrows move, Space chooses
Spoken       "Sunday 14:00, 25,000 kyat, 2 of 9, chosen"
Tokens       surface, control-border, accent, on-accent, text-faint
```
