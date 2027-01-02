# Product patterns

Rules that experienced reviewers come back to in almost every web and app review. They are written so that you can
design for them and check them. This file is for every product; `work-tools.md` adds what counts in tools people work in
all day (admin, dashboards, front desk, editors).

- **Designing:** read the groups your flow touches before you draw, and use the checks as acceptance tests.
- **Auditing:** walk the tasks first. Then choose about ten by their names (the audit skill has a script that prints
  them), do what each asks on the live product, and write down what came out. A rule that was only read finds nothing.
- **A rule is a default with a reason.** If the product has a better reason to do it another way, write that reason
  down.

Contents: 1 Getting in · 2 The frame · 3 Finding · 4 Words and signs are promises · 5 Forms and files · 6 Feedback and
safety of work · 7 Emphasis and looks · 8 Direct manipulation · 9 Sharing and export · 10 Booking, time and price

## 1. Getting in: guest and account

- **P1 · Show the value before asking for an account.** Whatever is marked free, preview, sample or "learn more" opens
  in one click for anybody. Ask at the part that is really locked. App stores also reject apps that force sign-in for
  things that need no account. The server decides what is free, never a flag sent by the browser.
  *Check:* signed out, open everything that carries such a word.
- **P2 · A personal page keeps the frame.** A guest who opens "My orders" keeps the navigation, with the entry marked.
  The content area says what this page will hold for them and has one button to continue. No jump to a full log-in page,
  no locks in the menu. The server still refuses the private data.
  *Check:* signed out, click every menu entry.
- **P3 · An action that needs an account asks in place.** Save, follow, subscribe open a dialog that can be closed.
  After signing in the person is where they were **and the action is done**. If the action leads to another page, open
  that page and let it ask (P2).
  *Check:* as a guest press the heart, sign in, look whether the item is saved.
- **P4 · The same ways in everywhere.** Page, card and dialog use one sign-in component, with at least one way that
  needs no new password. A Google, Apple or similar sign-in is joined to an existing account only when both sides have
  proved the address. The last way into an account cannot be removed. An iPhone app with a Google or Facebook sign-in
  needs an equal, private one beside it, for example Sign in with Apple (App Store guideline 4.8).
- **P5 · Always a way out that says where it leads.** Sign-in, sign-up and reset carry a link such as "← Back to the
  shop". It goes to a page that is open to guests. The page the person wanted is kept in the address (`?next=`, only
  paths of the same site) through log-in, sign-up and reset, and is used after success. The Back button never circles
  between these pages.
  *Check:* personal page → log in → create an account → finish: do you land on it? The same with Back, twice. Then try
  `?next=https://example.org`.
- **P6 · After sign-in every screen knows the person.** Cards show owned, in progress (how far) or finished, with the
  next step that makes sense, not the shop price of something they have. First-time messages disappear when the first
  item exists. People land on the page they wanted, else on the page where their own work starts.
- **P7 · Sign-in reveals nothing; sign-up explains everything.** A failed sign-in says that the e-mail or password is
  wrong and nothing more; a reset says "If this address has an account, we have sent a link". Sign-up states the
  password rule before typing. One rule with one number in every form and on the server: at least 8 characters (NIST
  asks for 15 where the password is the only factor), common and leaked ones refused, long phrases welcome, no forced
  mix of characters. Every password field can show what was typed and takes a paste.
  *Check:* a three-letter password at sign-in must not be answered with the length rule.

## 2. The frame: navigation and place

- **P8 · Content may change, the frame may not.** Search, filters and page edges stay on the same pixel with a hundred
  results, one or none (`scrollbar-gutter: stable` on the web). Menus open inside the window and never widen the page.
  *Check:* filter down to one result while watching the edges; open the last menu on the right at 360 and 1280 px.
- **P9 · A bar that is on every page earns its height on every page.** One logo per screen. A header carries search,
  create, alerts, account, or it becomes slim. No bar for a single icon.
- **P10 · Everything about "me" is behind one entry**, in the same corner on every page: account, settings, theme,
  language, and sign-out last and apart. Closed, it shows a name or picture, not the e-mail address. Pages without the
  menu (sign-in, player) keep language and theme at one other fixed place.
- **P11 · The menu is a map.** Every destination can be seen without opening groups one by one; groups have headings; a
  long menu scrolls by itself. The current section stays marked on all its sub-pages. Shrunk to icons it still shows
  brand, place and current workspace, and each icon gives its name on hover **and** on keyboard focus; on touch use the
  wide menu.
- **P12 · One place, one name.** Menu entry, page title, breadcrumb and tooltip read the same (one list in the code),
  for every role. Words about giving and taking follow the reader: what is "to receive" in the office is "to pay" for
  the customer.
- **P13 · The address remembers the view.** Tab, filters, sorting, date and open record are in the URL (in an app:
  restored state), so that refresh, Back, a bookmark and a shared link show the same thing. A changed filter replaces
  the entry in the history and does not jump to the top.
  *Check:* set two filters and a tab, refresh, then open the address in another window.
- **P14 · Back goes one known step out** and is labelled with its goal. A breadcrumb ends with the current page; every
  other part is a link.
- **P15 · A new page starts at its top, at once; going back returns to the old place in the list.** Single-page apps
  have to do both on purpose, on the element that really scrolls.
- **P16 · Focus for the main task.** Where people do what they came for (watch, read, write, pay), the app's furniture
  steps back: one slim header with a worded way out, side panels that fold away.
- **P17 · A page that needs "jump to" is several pages.** Make tabs with their own address, loading and saving. Tabs and
  pills are for a small fixed set that fits one line in the longest language; anything that grows gets a searchable
  list.

## 3. Finding

- **P18 · Search forgives.** Spaces, punctuation, case, accents, word order and unfinished words must not hide what
  exists: "123" finds "1 2 3". Scripts without spaces between words need this most. "No results" is said only when
  nothing is close, and offers a next step.
  *Check:* search one known item five ways: with a space, without, half a word, a typing mistake, the other script.
- **P19 · Filters take several values** wherever a person could want two at once. Each active choice is a chip with its
  own ✕; the number of results is visible; one action clears all.
- **P20 · What people can filter by is visible on the item**, in the same words.
- **P21 · A growing list offers ways back before it is long:** recent (strictly by time), favourites (one word and one
  icon for it, per person), folders or projects, search.
  *Check:* fill it with 200 items and find the fifth.
- **P22 · Before the click, a card says what it is:** kind, length or size, price, free or "not on sale yet", state for
  this person. Each fact has one fixed place. Picture and title open the item; the "more" menu holds the other actions.
  Without a picture there are initials or a neutral sign, never a stranger's face.
- **P23 · What stands for something opens it.** A summary number opens the list it counts, with exactly that many rows;
  a notification opens the exact item.
- **P24 · Long lists fold by group**, with the group the person is in left open. Empty containers are not shown to the
  audience.

## 4. Words and signs are promises

- **P25 · Every label, icon and preset does what it says.** An outgoing arrow opens a new tab (and says so to a screen
  reader), a chevron leads somewhere, a play sign means a film, an offered amount is accepted. The next step of a task
  stays in the same tab; only something people read beside the task opens a new one.
  *Check:* press every one, including each preset under each setting.
- **P26 · One state, one word, one colour** on card, tab, badge, filter, message and for every role; and one word never
  means two things. A state is named after the action that leads to it (Publish, Published). Colour never stands alone.
  No code words such as `NotStarted`. A usual set: amber waiting, green done or active, red has to be done again, grey
  neutral. These are kept for states; emphasis comes from the brand colour, size and weight.
- **P27 · Titles name exactly the data shown.** Dates say which event ("Updated 3 May") and have one long and one short
  form, with the month as a word. What runs out shows its start and its end. Numbers have separators and a unit, every
  amount has a name.
  *Check:* every counter with 0, 1 and 2, in every language ("1 lessons").
- **P28 · Numbers that stand together add up.** If one follows another rule, for example another period, or includes
  something from before (an old debt, an empty bottle from last time), it says so in words beside it, on that person's
  own screen. No data is not zero: "No ratings yet", not "0.0".
- **P29 · "Published" means the audience finds it now**, in every place that lists it. If a condition still hides it,
  the author sees that condition next to the state.
- **P30 · Progress is earned and true.** One written rule for "done", the same everywhere, triggered by the work and not
  by opening the page: for a film the time really played, not the position. The finished state looks like the most
  rewarding one, never like the faded one.
- **P31 · Off is not disabled.** A usable control looks usable in every state. What a role may never use is not shown;
  what is not possible right now is disabled with the reason beside it, and if it is the main button, with a way out on
  the same screen. A feature that does not work yet is left out.
- **P32 · Permissions carry the name of the screen they open.**

## 5. Forms and files

- **P33 · Ask in the order people know things:** what it is called, then its code and price, then how the system files
  it. One column; short fields that belong together may share a line. Optional fields are marked.
- **P34 · Never ask for what the system knows, and never twice.** A known value is filled in as a proposal and selected
  on focus, so one keystroke replaces it. Whoever moves, changes or buys again starts from what they had: the same seats
  or the nearest free ones, the same names. Apple Pay and Google Pay hand over the e-mail address if the page asks them
  for it.
- **P35 · Say the rule before the mistake, the error after it.** The rule stands beside the field as text that stays,
  not as a placeholder. Nothing turns red before the person has finished a field. After an error, check again while they
  type and clear it at once. On submit check everything, keep what was typed, move to the first error. The sentence
  stands at the field and says what to do. The submit button stays enabled; if it must be disabled, say what is missing.
  (The system's own habit comes first: on iPhone the Done of a sheet with steps stays grey until the last one.) On the
  web `novalidate` keeps the browser's own bubbles away, which speak the language of the browser. A field for a number
  takes the digits of every script people type there, spaces and a country code; what cannot be read is never 0.
  *Check:* send everything empty, then type ၁၅၀၀ and "1 500" into each amount and look at the sum.
- **P36 · One rule in every layer.** Limits, formats and presets come from one source for design, front end and server.
  The server checks again and answers bad input at the field, never with a crash.
- **P37 · A file action first says what it takes:** formats, size, a sample file for imports; then the system's file
  window. Choosing, dropping and pasting end in the same check, preview and ✕. What was added stays listed where it
  belongs, with name, replace and remove: a number on a button is not a list. The browser never opens a dropped file by
  itself.
- **P38 · A missing choice can be added on the spot** and comes back selected, with the form as it was.
- **P39 · Choose the control for the number of options there will be**, not for the demo data. "Select all" is a copy of
  today's list; "all, also new ones" is a rule: say which one it is.
- **P40 · A control is as wide as its longest value**, plus icon and air; a pair of buttons fits its longest labels. Try
  every label with one, two and three lines: only the second line shows a wrong alignment. One fact has one control.
- **P41 · A choice can be undone the way it was made**, and the value in use is always marked, also when it is only the
  default.

## 6. Feedback and safety of work

- **P42 · After success, every place that shows the fact changes at once.** If a refresh changes the picture, the
  picture before was wrong.
- **P43 · A success message is a statement of fact.** Show "Saving…" at once, "Saved" only after the server confirms,
  and then exactly what is stored. Without a connection there are two facts, so two messages: "On this phone, not sent
  yet" as soon as it is safely stored here, "Sent" when the server has it.
  *Check:* save, reload, compare every field, also those you did not touch.
- **P44 · Failure in everyday words:** what happened, what is kept, what to do next, a retry. Raw server texts belong in
  the log. What is taken, refused or over offers the way on in its button ("Take E5 and E6"), not just "OK". If an order
  or a payment went out and no answer came back, nobody knows yet whether it worked: say that, look it up, and let
  sending it again never make a second one.
  *Check:* cut the connection right after sending, send again, count what is stored.
- **P45 · Never lose what someone typed.** Own content saves itself and can be undone. Settings, money and rights use
  Save and Discard. Never both on one page, or nobody knows what is stored. A draft kept in the background is only a
  safety net: it changes nothing until Save is pressed, and is offered again after a crash or refresh. Leaving with
  unsaved work asks.
- **P46 · Buttons say what happens to the data:** "Save draft and start new", "Discard draft"; never a vague "Clear".
  Starting and deleting never share a button.
- **P47 · A short message stays while it is hovered or focused, can be closed**, and is never the only way to reach its
  action.
- **P48 · Saving changes only what the person changed, on their own record.** If someone else's data shows up, that is a
  security incident, not a display fault: report it at once. Changing the e-mail, the password or where money goes asks
  for proof again and sends a message to the old address.

## 7. Emphasis and looks

- **P49 · Space follows importance.** The main content gets the most room; one number does not earn a full-width band.
  Related blocks stand side by side on wide windows and stack on narrow ones.
- **P50 · The action stands where the work ends:** publish under the preview, "Add" at the end of the list it adds to
  (for a group with sub-groups before these, or nobody knows which one gets the new item), the next step named beside
  the result. The dangerous reverse action has a quieter place.
- **P51 · Everything a decision needs is on the screen where it is made:** the question beside the answer, the plan
  beside the price.
- **P52 · When paying, the amount is the strongest thing on the screen**, by size and weight, not by colour alone. What
  people must know before (age limit, "cannot be returned") lies under no fixed panel, also with the largest order. A
  second press that was meant for the page before does not start the payment. In an app from a store, check first which
  ways of paying the store allows for this kind of goods.
- **P53 · Blocks in one column share their left and right edge.** One border around a thing, one scroll bar per page.
- **P54 · Levels show through position and weight, not through smaller text.** Decoration goes at deeper levels; the
  reading size stays.
- **P55 · Text on a picture has its own backdrop** and is measured against it, where it comes closest to the colour of
  the letters: 4.5:1, large text (from 24 px, bold from 18.66 px) 3:1.
- **P56 · A theme reaches everything:** finished states, reply boxes, text from an editor, embeds. Offer light, system
  and dark, all three visible. The first start follows the device. Paper is always black on white.
- **P57 · One component for one kind of control**, with one set of states and a clear focus ring. What can be pressed
  shows it without hover; hover only adds, and keyboard focus shows the same.
- **P58 · Long text:** 65 to 75 characters a line, soft white instead of pure white on dark.
- **P59 · Start media after a deliberate choice, not by surprise:** opening a lesson may start its film, a home page may
  not. Pause and mute are easy to reach by keyboard, the choice is remembered, and reduced motion or data saving
  switches it off.

## 8. Direct manipulation: canvas, board, sorting

- **P60 · The picture is right while dragging.** A group moves with its parent.
- **P61 · Every drag, right-click and double-click has a visible button and a keyboard way** (WCAG 2.5.7, 2.1.1): for
  example "Move up" and "Move down" beside the handle.
- **P62 · Automatic and manual side by side:** things arrange themselves well, people take over by hand, one action
  brings order back.
- **P63 · New things appear where the person is:** as a child of the selection, or, on an empty spot (double-click,
  right-click, a visible button), as an item of its own. The app answers a right-click in its work area, not the
  browser.
- **P64 · Take what is pasted or dropped and do the obvious thing:** a web address becomes a link, a picture becomes a
  picture. One undo gives the plain text back. A tool for authors takes content as a link as well as a file.
- **P65 · If order matters to the reader, every kind of item can be moved,** in one shared sequence.

## 9. Sharing and export

- **P66 · Sharing never depends on the other person's account.** Invite by e-mail with a role; the account question
  comes when they accept, and then they land on the item itself. An invite works once, expires and is bound to the
  address.
- **P67 · A link is off until someone switches it on**, starts with "can view", and can be withdrawn or renewed.
- **P68 · An export is made for the person who receives it.** Too big for a page: an overview first, then the full
  content as numbered, real, selectable text; never shrunk until it cannot be read. It holds what is on the screen with
  the filters that are set.
- **P69 · What can be seen is published.** No real log-in, name or number in demo films, screenshots, sample data.
  Before something opens to everyone, a person looks through all of it. A password that was visible is changed, not only
  hidden.
- **P70 · People know who will see it before they write, answer or upload,** and whether their name stands beside it.

## 10. Booking, time and price

- **P71 · One price, one length.** If price or duration depends on something the person knows (hair length, size, number
  of guests), ask for it in the flow, with a drawing where words are vague. From then on there is one price and one
  length, also in the confirmation and in the calendar. "From 60,000" may stand in a list, a range never in a
  confirmation.
- **P72 · The day and its times belong together.** The month can always be read, the open day is marked, and paging to
  other dates opens a day there or takes the old times away. A day without room says when the next free time is and who
  else is free. When something is moved, its present time carries "your time now".
- **P73 · Everything that is booked can be seen and changed in one place.** If two open bookings are allowed, both stand
  there. Moving may change the day, the time and the person, and the old booking stays until the new one is safe: nobody
  has to cancel in order to change.
- **P74 · A confirmation answers everything somebody will ask it later:** what, which day, from when to when, where,
  with whom, how much, how to change it. It still says so as a screenshot without the page around it. After a change,
  picture, short code and calendar entry are all new, not one of them.
- **P75 · The last button repeats the decision:** "Book Saturday 16 May, 1:30 pm, with Thida". A step that only holds
  "Next" after a single choice is taken out: the choice leads on by itself.
  *Check:* count the presses from the first screen to the confirmation and give a reason for each.

## Short checklist

Sign out and click everything · filter to zero · refresh with filters set · Back from every page · press every icon and
preset · fill lists with 200 long-named items · break the network · save, reload, compare · open it in the longest
language · print or export and read the result as the receiver · book twice, move one, and look for both on the other
side.
