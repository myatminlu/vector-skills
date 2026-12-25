# Brief and flow

What the design is for, which steps it takes, and which screens follow from that. This is where most of the quality of a
design is decided, and nothing here needs a colour.

Contents: 1 The brief · 2 Learn before you draw · 3 The flow · 4 Making a flow better · 5 Flows people know · 6
Structure · 7 Screen inventory · 8 Words first · 9 The grey version

## 1. The brief

Look for the answers in the request, the project, the existing product and its texts. Ask only what is left, in one
message, at most five questions, each with the answer you would choose. If nobody answers, go on with your choice and
write it down as an assumption.

| Question | Why it changes the design | Default if nobody can say |
|---|---|---|
| Who uses it, where, how often? | once a year on a phone in a queue, or eight hours a day at a desk | phone first, occasional use |
| What do they come for? | the first task gets the first place | the task that brings the money or the reason the product exists |
| What must the business get out of it? | sale, booking, fewer calls | the same task, finished |
| Which platforms? | navigation, sizes, hand-off | web: phone and desktop. App: iPhone and Android |
| What exists already: brand, components, screens, API? | extend it, do not reinvent it | keep what works |
| Which languages? | lengths, line heights, fonts | the language of the request, prepared for a second one |
| Real content: names, prices, pictures, numbers? | invented content hides the hard cases | believable content, marked as sample |
| What is fixed: date, technology, law, store rules? | what cannot be drawn | nothing |

**Then ask what only their trade knows.** It changes the flow, and nobody mentions it unasked. Does something else sell
or count the same thing: a till, a website, a book on the desk? Then who keeps the one list? Without that answer the
same chair is sold twice, so it stands first among the open decisions. Does somebody have to approve? Then the last page
says "requested", not "done". Is something paid, lent or promised already? What belongs together and has to move
together: the lab test with the visit, the empty bottles with the delivery? Who is about to give up at this point
(somebody who presses Cancel), and what could they get instead? What is different the very first time, without a
customer, a category or any history?

Save it as `design/BRIEF.md` (`assets/templates/BRIEF.md`). One page is enough. It ends with a sentence that can turn
out to be wrong: "People can book a second appointment in under a minute without calling."

## 2. Learn before you draw

- **An existing product:** walk its main task once yourself and note where you hesitate (`ui-ux-audit` does this in
  depth). What it can do today is the least the new one must do.
- **Real content:** collect the longest name, the emptiest account, the highest price, the strangest case. The layout
  has to hold these, not the demo.
- **Similar products:** look at how two or three solve the same step, for the same kind of people. Take one exact idea
  with its reason ("keeps the filter after Back"), never a whole screen.
- **What people say:** reviews, support messages, search terms. Their words become your labels.

## 3. The flow

Write the main task as a job: *When* my appointment no longer fits, *I want* to move it, *so that* I do not lose my
place. Then write the steps before any screen, in `design/FLOWS.md`:

| Step | The person knows | Decides or does | The product answers | Can go wrong |
|---|---|---|---|---|
| 1 | "Saturday does not work" | opens the reminder | shows this appointment, not a menu | link opened on another phone |
| 2 | Sunday would be good | picks a time | only free times; the old one stays until the new one is safe | taken by someone else meanwhile |
| 3 | | confirms | "Moved to Sunday 14:00", calendar entry, undo for a while | no connection: says what is true now |

- **Start where the person really starts:** a message, a search result, a QR code, the home screen of the phone. Not on
  "Home".
- **End after the end:** what they get, what they can do next, how they come back or undo it. Then somebody has to
  notice: who receives the order, and where do they see it? If a product has two sides (customer and shop, sender and
  receiver, author and reader), one flow crosses over: the customer books, the owner's day shows it, the customer moves
  it, the owner sees that too. All sides of the prototype use the same data. Then fill in the table of events and people
  (W51): both designs of our last comparison told the customer "comes today" after the driver had noted that nobody was
  at home.
- **Write the bad days too:** wrong input, nothing found, no connection, no permission, payment refused, session
  expired, interrupted in the middle, two people at once, changed their mind. And the quiet one: what happens if nobody
  presses anything until tomorrow (W52)?
- **Sketch two different flows for the main task** and choose one with a reason: account first or last, one page or
  steps, search or list. The first idea is usually the one everybody has.

## 4. Making a flow better

Go through each step and ask:

1. **Who needs this step?** If only the system does, let the system do it.
2. **Can it be known, guessed or asked later?** Fill it in, offer a default, ask when it matters. Accounts, permissions
   and ratings come when the person has already got something.
3. **Does it belong to the step before?** Decisions that depend on each other stand together; unrelated ones are apart.
4. **What must be remembered from another screen?** Show it here.
5. **What is the one thing to do?** One main action, named by its result. If two are equal, the step is two steps.
6. **What is the cheapest way back?** Undo is better than a question, a question is better than an apology.
7. **What happens to the work if they stop here?** It is still there.

**Easy and fast are numbers.** Walk today's product, or the best similar one, and count for the main task: presses,
fields, characters typed, waits, things to remember. That is what the new flow has to beat. Write what you agree beside
the flow in the prototype (`"budget": {"presses": 6, "seconds": 25}`); `prototype.mjs check` walks each version and
counts again. The seconds come from a model of somebody who knows the way: 1.35 s for a decision, 1.2 s for a press,
0.33 s for a character on a phone and 0.28 s on a keyboard. So one field with ten characters costs more than two taps:
take fields away first. The model compares two versions; how long a stranger needs, only a test with people shows.

What was reached in trials, as something to hold your count against: the usual order again, 1 or 2 presses; three seats
with a wallet, 5 and nothing typed; moving them, 4 or 5; giving them back, 3 or 4.

Fewer screens is not the goal: six easy steps beat two hard ones, and the "three click rule" has no evidence behind it.

**The flow holds when it is disturbed.** Every flow has to survive these, and each needs an answer in `FLOWS.md`:

| Disturbance | The flow holds if |
|---|---|
| Back, or the system's swipe | one step back with everything still filled in; never into a payment that is over |
| Sign-in, bank, map or camera in the middle | they come back to the same step, and what they wanted to do is done |
| A phone call, the screen locks, the app is closed | the same place and the same input, today and tomorrow |
| Wrong input, a refusal from the server | nothing is lost, the place is marked, the way on is said |
| No connection | what is true now is said; what can be done later is kept |
| The answer to an order or a payment gets lost | it says that it is finding out, and finds out; sending again never makes a second one |
| They leave while something takes its time: a payment, a refund, an upload | it stands, with its state, where they look for it next, also after the app was closed |
| Somebody else took it meanwhile | the nearest other choice, and not the beginning |
| They come in through a link or a message | straight to the thing, with a way up from there |
| They cannot use a mouse, or not see the screen | the same way with keyboard and screen reader |

`check` finds the mechanical breaks: a step without a way on, a covered button, a form that swallows wrong input, a
dialog without Escape, a dead end, a back button that leads into the finished payment. The rest is your thinking.

## 5. Flows people know

People bring habits from other products. Leave these shapes only for a reason.

| Flow | Shape that works | Where it usually breaks |
|---|---|---|
| First visit, first start | straight into something useful with sample or public content; tips where they are needed | a tour of slides that nobody reads; sign-up as a wall |
| Sign-up | one field or one tap, then back to what they were doing with the action done | profile questions before any value; the password rule shown as an error |
| Sign-in | e-mail or phone with password manager, passkey or code; reset in one step | "user not found"; code field that takes no paste |
| Search to detail | results while typing, filters that stay after Back, facts for the choice on each item | filters lost; an empty result without a way on |
| Checkout | basket with the full price, guest allowed, contact → delivery → pay, summary beside it, wallet pay first on phones | costs appearing at the end; forced account; 11 fields where 8 do |
| Booking | what → who (optional) → when, with only free times shown → contact → confirmation with a way to change it | a calendar full of times that then turn out to be taken |
| Creating something | an empty canvas with one clear start, saved from the first second, details later | a long form before anything can be seen |
| Long application, onboarding of a business | steps with names, saved, one topic each, a list of papers needed at the start, check page at the end | a progress bar without names; losing it all at step six |
| Subscription | what you get, price and period in full, trial end date, restore, cancel as easy as joining | the price in small text; close button hidden |
| Settings | few groups by topic, saved at once or with Save, never both | a drawer for everything nobody could place |
| Dashboard | the question of the morning answered first, then lists of what needs doing; every number opens | twelve equal cards with percentages |
| Chat with an AI | an example of what to ask, answer streaming in, stop, retry, copy, sources, history; says that it can be wrong; report a bad answer | an empty box; losing the question when the answer fails |

## 6. Structure

List the **things** people deal with (appointments, customers, invoices), not the features. Each thing gets one place,
one name, one page of its own. Then choose the frame:

| The product has | Frame |
|---|---|
| Two to five equal areas, on a phone | tab bar at the bottom; on wide windows a rail or top bar |
| One main thing and little else | no tabs: the thing is the start page, the rest behind one entry |
| Many areas that people work in all day | sidebar with groups in the order of the working day |
| One task from start to end | no navigation: steps and a way out |
| Content to browse | top navigation, search, footer with everything |

Test the names: give somebody (or another agent that has not seen your work) five wishes, such as "I want my money
back", and only the menu. If they pick the wrong entry, change the word, not the person.

## 7. Screen inventory

`design/SCREENS.md` lists every screen, sheet and dialog once. The table is the one the Expo builder of this collection
reads:

| # | Screen | Route | Reached from | Shows (endpoint) | Does (endpoint) | States | Gate |
|---|---|---|---|---|---|---|---|
| 4 | Pick a time | `/visits/:id/move` | visit, reminder | free times (`GET /slots`) | hold a time (`POST /holds`) | loading, none free, taken, offline | account |

Gate: *public, account, consent, plan*; on the web also *link* (whoever holds the private link) and *role: …*. If there
is no API yet, write in words what is shown and done.

**Screens nobody draws** and everybody needs: sign-in prompt for guests, permission explained before the system asks (an
app: iPhone and Android want different pages, `native-or-custom.md` 3), no connection, nothing found, session expired,
not allowed, page not found, delete account, consent for personal data (for an AI service in particular), report and
block where people write to each other, notification settings, the messages (e-mail, push, SMS) that bring people back,
and what a receipt or export looks like.

## 8. Words first

Write each screen as plain text from top to bottom before you lay it out: heading, what is needed, main button, what
happens then, the error, the empty state. Read it aloud as a conversation. If it makes sense without a layout, the
layout will be easy.

- Headings say what this screen gives. Buttons say what will happen: "Move to Sunday 14:00".
- Everyday words, one name for one thing, second person, active, short. Numbers as digits. With more than one language
  or more than one side write the list of these names first, each chosen from the side of the person who reads it. In an
  English app every button stands in it twice: iPhone "Move Ticket", Android "Move ticket".
- Errors: what happened, what is kept, what to do now. Never blame, never joke.
- Write the second language now, at least for buttons, tabs and headings: it shows which places are too tight.
- No lorem ipsum. No invented customers, quotes, ratings or figures: use neutral sample data, or mark the gap.

## 9. The grey version

Build the flow with `scripts/prototype.mjs new` without a tokens file: everything is grey. Click it through and run
`check`. Show it now if somebody has to agree to the flow: people discuss the steps while there is nothing to like or
dislike.

*Go on to looks when* the main task can be done from its real start to its real end, every bad day has an answer, and
you could explain why each screen exists.
