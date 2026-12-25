# Work tools: admin, dashboards, front desk, editors

Rules for products people work in for hours, often under time pressure, often sharing a machine: back office, booking
and payment, content management, reports. They add to `product-patterns.md`. Cite the number in a finding or ticket
(`W7`).

The first rule decides most of the others: **a person who is in the middle of a job can finish it from where they are.**

Contents: 1 Joined work · 2 Structure · 3 Lists, filters, reports · 4 Roles and people · 5 Money, records, several
people at once · 6 Time and place · 7 Changing a tool that is in use · 8 Counter and stock. Rules that came later stand
where they belong: W47 and W48 in 6, W49, W50 and W52 in 5, W51 in 1.

## 1. Joined work

- **W1 · Join every chain of screens that belongs to one job.** New product + missing category + opening stock; new
  person + account + branch + services; arrival + bill + payment. If creating a thing always leads to the same next
  step, offer that step in the same form.
  *Check:* write down one real job and count how often the person has to leave a screen and come back.
- **W2 · When work moves on, the receiving screen says what to do now**, or why it cannot be done yet.
- **W3 · Save early, finish later.** The first part of a long job is stored soon, the record is marked "not ready yet",
  and nobody can use it by mistake.
- **W4 · "Save for later" frees the desk.** The screen is empty for the next customer and says where the saved work
  went. "New" puts work aside; "Discard" deletes, after a question.
- **W5 · Never ask for one amount, name or number twice.** The payment starts with the amount due, the branch with the
  current one.
- **W51 · One event, every person.** For whatever can happen (ordered, changed, cancelled, nobody at home, moved,
  delivered, a phone that stays silent) write in one table what each side sees: customer, person on the road, office. No
  cell stays empty. *Check:* note "nobody there" as the driver and read the customer's page. Does it still say "comes
  today"?

## 2. Structure

- **W6 · The menu follows the working day.** The page where a role's work starts is on top and is the landing page of
  that role. What the front desk looks at first stands first.
- **W7 · One group, one audience.** Content for the customers' app does not stand among customer records.
- **W8 · Pick the container by the job.** One short decision: a dialog. Details or a quick edit of a table row: a side
  panel. Several connected parts: a page with its own address. First creation of something with stages: numbered steps,
  one topic each. Later changes: tabs or edit in place, never the wizard again.
- **W9 · View, edit and create share one structure**, so people always work in the same picture. Edit where you look: a
  card has its own Save and Cancel. The form that creates a thing asks for the thing itself (the film, not only its
  title), and editing reaches everything that can be changed about it.
- **W10 · Compare in a quiet list, edit one thing in its own panel.** No stack of open forms.
- **W11 · Lists of the same kind work the same way** and are managed in one place, while their data stays separate.
- **W12 · A big form folds, moves and deletes its blocks**, so ten are as easy as two. One item at a time is the normal
  way, bulk add is an extra. What belongs to the parent (its own items, its files, its add button) stands together
  before the children.
- **W13 · A reused form keeps only the fields that mean something for this object.** What follows from the parts (total
  length, sum) is shown, not asked. A review step for a tiny edit goes.
- **W14 · The work surface gets the window:** full width, one scroll, controls that shrink to a line. Fix the height to
  the window only while it is at least about 600 px high; below that let the page scroll.

## 3. Lists, filters, reports

- **W15 · A list named after a thing has one row for each thing**, and its total counts those things. Extra facts are a
  count and small badges.
- **W16 · Every total opens** down to the people or items behind it. An average alone tells nobody what to do; it says
  how it is worked out and leaves out rows without data.
- **W17 · All filters stand in one bar, live in the address, and say what they do** ("12 branches"). Growing sets use a
  searchable list with a one-line summary ("North, South, +3 more").
- **W18 · Waiting work stands out** in the list, by word and colour, and is first.
- **W19 · Rows are reachable without a mouse:** a real link or button in the row, not only a clickable row. Numbers
  align right, the header stays visible, long names wrap before they are cut.
- **W20 · Design for the tenth branch.** Test with 30 branches, 20 reports, 8 or more columns, 1,000 rows, the longest
  real names.
- **W21 · An export holds exactly what is filtered**, amounts and dates as real values. In CSV, text typed by people
  that begins with `=`, `+`, `-`, `@`, a tab or a line break is made harmless; numbers stay numbers. Exports of personal
  data are limited to roles that need them and are recorded.

## 4. Roles and people

- **W22 · Hiding a button is not a permission.** One small table, role × data and action, confirmed by the owner, is
  checked on the server. Who someone is comes from the session, never from the request. No session: 401. No right: 403.
- **W23 · A right works in every action that belongs to it.** If a person can see and press a button, it works for them.
- **W24 · One person is one record**, however many modules need them. Before a field goes, say which screens used it and
  what happens to the data.
- **W25 · Everyone whose work or pay is recorded can see their own part** and say that it is wrong. An objection never
  changes the record by itself.
- **W26 · A password set by someone else is temporary.** The person changes it at first sign-in. If the owner wants it
  otherwise, record who decided, when, and why: afterwards nobody can prove who did something.
- **W27 · Only people who manage accounts learn whether a name is taken.** Everyone else gets a neutral answer. The live
  check while typing is a courtesy; the unique rule in the database is the guarantee.
- **W28 · Show only the personal data the task needs.** Mask the rest.
- **W29 · A phone number that opens an account is an identity.** Store one form (E.164), accept every way people write
  it, link it only after proof. Numbers change hands: operators give unused ones to somebody new. A code sent to the
  number proves who holds it today, not who opened the account. So before an old account with money, orders or messages
  opens on a new device, ask for a second thing (the PIN, a link by e-mail, a passkey, a fact from the last order), and
  let the new owner of a number start an empty account.

## 5. Money, records, several people at once

- **W30 · Money and history are never rewritten.** Things that records point to are switched off, not deleted. Mistakes
  are corrected with a new entry and a reason. A changed rule counts from now on: say so on the page. The log keeps
  before and after.
- **W31 · The payment screen does the arithmetic.** Every row has a name, the due amount is filled in, "Short by 5,000"
  says what is missing, a chosen method can be un-chosen, quick amounts are the notes people really carry. Whatever
  books money or goods shows the amounts before it is pressed, confirms them and can be undone, also a shortcut such as
  "was delivered".
- **W32 · Expect two people and one nervous finger.** The same request twice gives the first result once more; a
  different request on changed data gives a conflict (409) that says who changed it and when. One transaction, a version
  number, a unique or overlap rule in the database.
  *Check:* open the same record in two windows and save both; press "Pay" twice; pull the network after the first press.
- **W33 · The cart is emptied only after the server has said yes**, or, without a network, after the counter has stored
  the sale (W43). If people pay in another app (bank, wallet), the phone may close your page meanwhile. So the provider
  reports to your server directly, and the page finds its order again by its address: "Waiting for your bank", with a
  way to check now and a way to pay differently. It never asks for the money twice.
- **W49 · Silence is not a yes.** Who has not answered, reported or been counted is "not known", with the time of the
  last word from them, and is never added to those who are there, paid or safe. The number of unknowns stands beside the
  total. Then remind them, and say who gets a call and by when.
- **W52 · The day ends also when nobody closes it.** What is still open stands on the next day's list by itself, with a
  mark since when. One phone that stays silent does not block everybody's evening: what its owner says by telephone can
  be entered for them, and the page says who entered it.
- **W50 · A check that can be passed from the screen checks nothing.** Before what cannot be taken back (a medicine, a
  payout, the wrong patient) ask for a fact that is not on the screen: what the person says, the number on the
  wristband, a scan that the machine compares. A red "Are you sure?" is pressed away from the third time on.

## 6. Time and place

- **W34 · One date control everywhere:** `‹ date ›`, a calendar, typing, keyboard, Esc. "Today" appears only when
  another day is open.
- **W35 · The time zone belongs to the branch**, not to the browser. "Today" and day closing follow it. A personal
  streak follows the day of the person.
- **W36 · Fit the place of use.** Names in both languages, room for tall scripts, a language switch within two taps at
  shift change, scanners that end with Enter, a customer standing opposite, bright light, a weak network.
- **W47 · Every entry of a day board says when, who and what**, also the shortest one: start time, name, short name of
  the job. If the box is too small, change the scale or the columns, not the facts. What stands fixed above the board
  takes less than about 200 px on a phone. Each line in a list of changes opens its entry.
- **W48 · The staff's bad day is a task.** Somebody is ill, the shop closes early. From the name one step leads to the
  customers concerned, with call, give to somebody else, move; the public page stops offering at the same moment, and
  the finished list says where everybody went. And wherever a text says "please call us", the desk has that action:
  cancel, change, add somebody unknown. *Check:* take each such sentence and do it at the desk.

## 7. Changing a tool that is in use

- **W37 · What the live version can do is the minimum of the new one.** Put old and new side by side, page by page,
  before replacing anything.
- **W38 · Write down what works well and protect it** with tests before changing the screens beside it.
- **W39 · A guess looks like a guess until the owner confirms it.** Show the question, the value in use, an "Assumed"
  mark, one line on the effect, and a button that records who confirmed it and when. Look first at guesses that allow
  everything ("no limit" for the lowest role).
- **W40 · A matter of taste becomes a decision before it becomes code:** two options, one recommendation, who decides,
  what happens meanwhile.

## 8. Counter and stock

For shops, pharmacies, clinics, cafés: somebody stands opposite and waits.

- **W41 · The keyboard leads.** After every step the next field has the focus: scan or type, Enter, amount, Enter. A
  number typed after an item was added is its quantity, and the units have keys as well. The five most used actions have
  one key each, and the key stands on the button ("Pay F9"). Leave the browser its own keys (in Chrome F1, F3, F5, F6,
  F7, F10, F11, F12 and Ctrl with T, W, N) and test the others on the shop's machine. A scanner is a fast keyboard that
  ends with Enter: it must work wherever the focus is.
- **W42 · Fit the machine on the counter.** Often 1366 × 768, which leaves about 600 px of height under the bars of
  browser and system. Items, sum and the pay button are visible without scrolling, also with twelve items.
- **W43 · A sale does not wait for the network.** What was sold stands in a visible queue ("3 not sent yet"), each entry
  with its own key, so that sending twice counts once. Every counter has its own series of receipt numbers. What cannot
  be done without a connection says so before the customer has paid.
- **W44 · Units belong to the thing.** Bought by the box, sold by the strip or the piece: one smallest unit, a factor
  and a price for each larger one, and the rest shown as "2 boxes 3 strips", never as 2.3 boxes.
- **W45 · Batches leave by their date.** The one that expires first is proposed, another can be chosen, an expired one
  cannot be sold. What expires soon is a list to act on while it can still be returned.
- **W46 · Stock is a history, not a number.** Each change is an entry with a reason: sale, return, count, damage,
  transfer. A transfer is "on the way" until the other side has received it. If more is asked for than there is, paying
  stops and offers the ways out ("sell 3", "ask shop 2"). Whether stock may go below zero is the owner's decision; if it
  does, it shows up as work. A count is compared with the stock at the moment of counting.

## Short checklist

One real job without leaving the page · the same record in two windows · every role signed in once, also by direct
address · totals against rows · yesterday, today and midnight in another time zone · 30 branches · a refund, a
correction, a cancelled draft · the keyboard alone for one hour's typical work · at a counter: ten sales with a scanner
and without a mouse, one of them without network.
