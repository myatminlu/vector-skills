# Hand-off: <product or feature>

`prototype.html` is the product to try, on a phone at <web address>. `prototype.html?board` shows every flow and every
screen; a click opens one. Screens are numbered as in `SCREENS.md`. If a picture and these words differ, the words win.

**The rule above all others:** <if there is one, in the owner's words, and what it means for the build>

## What changes, in five lines

## The look, in five lines

<character, colour, type, shape, the one thing people remember; the long version is in `DIRECTION.md`>

## Structure, before and after

<only if there is a product already; for a new one leave out this part, "Today" in the tickets and "Must keep working">

| Level | Today | New | Why |
|---|---|---|---|

Old addresses and saved data: <what happens to them>

## Order of work

| Step | Goal | Tickets |
|---|---|---|
| 1 | <nobody loses a draft any more> | T-01, T-02 |

| Ticket | Title | Screens | Priority | Size | Waits for |
|---|---|---|---|---|---|
| T-01 | | 4, 5 | P1 | S | — |

Priority: P0 stops people or loses money or data · P1 hurts many in an important task · P2 costs time · P3 small.
Tickets that touch money, rights or existing data carry **Risk** as well, whatever their priority. If a file in `tests/`
asks at its top for a test build, that build is one of the first tickets.

## Tickets

### T-01 · <what will be true afterwards>

- **Today:** <only if there is a product already: what happens, with the exact words>
- **Change:** 1. … 2. … · **Stays as it is:** …
- **Data and rights:** <fields, endpoints, who may; checked on the server>
- **States and texts:** <all states; texts in every language, or the keys>
- **Risk:** <two people at once, double tap, answer lost, old records, someone else's id>
- **Done when:** <tests that fail today; for a whole flow the file in `tests/`>
- **Not in it:** …

## Data and rules

| Thing | What the screens need to know about it | A rule that holds whatever happens | Who keeps it |
|---|---|---|---|
| <booking> | <person, service, start, end, state> | <no two for one stylist at the same time> | <database> |
| <payment> | <amount, state: open, paid, refused, not known yet> | <sent twice is one payment: each further try carries the key of the first> | <server> |

## New or changed components

<one block each: name, does, parts, size, states, content, behaviour, keyboard, spoken, tokens>

For an app: `parts.md` names every part of the system on every screen, with the icons. Take those as they are. Drawn by
us are only: <own part, what people gain by it, who keeps it up to date>

## Must keep working

- <only if there is a product already: what is good today, and how to test it>

## Decisions still open

| # | Question | Options (recommended first) | Who | Until then |
|---|---|---|---|---|

## Not drawn, not in the model

<the same list the owner gets: sign-in, prices, opening hours, printing …>

## Later, not now

## Not tested, not sure
